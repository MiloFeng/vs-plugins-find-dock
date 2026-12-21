import * as path from 'node:path';
import { spawn } from 'node:child_process';
import { realpath, stat, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

export type Query = { text: string; mask: string; exact: boolean; word: boolean; roots: string[] };
export type Hit = {
  id: number;
  file: string;
  offset: number;
  length: number;
  line: number;
  col: number;
  sample: string;
  start: number;
  invalid: boolean;
};
export type Change = { rangeOffset: number; rangeLength: number; text: string };
export const LIMIT = 1500,
  MAX_BYTES = 3 * 1024 * 1024;
let serial = 0;

export function within(root: string, file: string) {
  const rel = path.relative(root, file);
  return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
}

// File masks use * and ? on the basename. Avoid compiling user-provided regular expressions.
function wildcard(pattern: string, name: string) {
  let i = 0,
    j = 0,
    star = -1,
    resume = 0;
  while (j < name.length) {
    if (pattern[i] === '*') {
      star = i++;
      resume = j;
    } else if (pattern[i] === '?' || pattern[i] === name[j]) {
      i++;
      j++;
    } else if (star >= 0) {
      i = star + 1;
      j = ++resume;
    } else return false;
  }
  while (pattern[i] === '*') i++;
  return i === pattern.length;
}

export function accepts(q: Query, file: string) {
  const masks = q.mask
    .toLowerCase()
    .split(/[,;，]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    q.roots.some((r) => within(r, file)) &&
    (!masks.length || masks.some((m) => wildcard(m, path.basename(file).toLowerCase())))
  );
}

export function scan(file: string, text: string, q: Query, limit = LIMIT): Hit[] {
  if (!q.text || text.includes('\0') || limit <= 0) return [];
  const literal = q.text.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
  const regex = new RegExp(
    q.word ? '(?<![\\p{L}\\p{N}_])' + literal + '(?![\\p{L}\\p{N}_])' : literal,
    q.exact ? 'gu' : 'giu',
  );
  const hits: Hit[] = [];
  let from = 0,
    line = 0;
  for (const match of text.matchAll(regex)) {
    const offset = match.index!;
    for (let i = from; i < offset; i++)
      if (text[i] === '\n') {
        line++;
        from = i + 1;
      }
    const begin = Math.max(from, offset - 90);
    const sample = text.slice(begin, offset + match[0].length + 160).split(/\r?\n/, 1)[0];
    hits.push({
      id: ++serial,
      file,
      offset,
      line,
      col: offset - from,
      sample,
      start: offset - begin,
      length: match[0].length,
      invalid: false,
    });
    if (hits.length >= limit) break;
  }
  return hits;
}

type Span = { start: number; removed: number; added: number };
type Batch = { spans: Span[]; before: Int32Array };
// One bounded history per file and search. Keep only edit geometry and ID/position
// pairs, never the document text. A new search (or closing the tab) releases it.
const HISTORY_LIMIT = 256;
const histories = new WeakMap<Hit, Batch[]>();

function undoIndex(history: Batch[], inverse: Span[]) {
  const last = history.length - 1;
  if (last < 0) return -1;
  const spans = history[last].spans;
  if (inverse.length !== 1 || spans.length !== 1) {
    // Multi-cursor undo coordinates include deltas from earlier edits in this batch.
    let delta = 0;
    if (spans.length !== inverse.length) return -1;
    for (let i = spans.length - 1; i >= 0; i--) {
      const { start, removed, added } = spans[i],
        back = inverse[i];
      if (back.start !== start + delta || back.removed !== added || back.added !== removed)
        return -1;
      delta += added - removed;
    }
    return last;
  }

  // VS Code may undo a run of Delete, Backspace or typing with one replacement.
  // Compose touching intervals backwards, including edits before a hit disappeared.
  const back = inverse[0];
  let { start, removed, added } = spans[0];
  for (let i = last; i >= 0; i--) {
    if (start === back.start && removed === back.added && added === back.removed) return i;
    if (!i || history[i - 1].spans.length !== 1) break;
    const prev = history[i - 1].spans[0];
    if (start > prev.start + prev.added || start + removed < prev.start) break;
    const delta = added - removed + prev.added - prev.removed;
    removed =
      prev.removed +
      Math.max(0, prev.start - start) +
      Math.max(0, start + removed - prev.start - prev.added);
    start = Math.min(prev.start, start);
    added = removed + delta;
  }
  return -1;
}

export function shift(
  hits: Hit[],
  changes: readonly Change[],
  mode: 'edit' | 'undo' | 'redo' | 'auto' = 'auto',
) {
  if (!hits.length || !changes.length) return;
  const spans = changes
    .map(({ rangeOffset: start, rangeLength: removed, text }) => ({
      start,
      removed,
      added: text.length,
    }))
    .sort((a, b) => b.start - a.start);
  const history = histories.get(hits[0]) ?? [];
  const index = mode === 'undo' || mode === 'auto' ? undoIndex(history, spans) : -1;
  const restore = new Map<number, number>();
  if (index >= 0) {
    const { before } = history[index];
    for (let i = 0; i < before.length; i += 2) restore.set(before[i], before[i + 1]);
    history.length = index;
  } else if (mode === 'undo') {
    history.length = 0;
  } else {
    // Negative values encode invalid positions, including offset zero (-1).
    const before = new Int32Array(hits.length * 2);
    hits.forEach((h, i) => {
      before[2 * i] = h.id;
      before[2 * i + 1] = h.invalid ? ~h.offset : h.offset;
    });
    if (history.length === HISTORY_LIMIT) history.shift();
    history.push({ spans, before });
  }

  for (const h of hits) {
    histories.set(h, history);
    const position = restore.get(h.id);
    if (position !== undefined) {
      h.invalid = position < 0;
      h.offset = h.invalid ? ~position : position;
      continue;
    }
    for (const { start, removed, added } of spans) {
      const end = start + removed;
      if (end <= h.offset) {
        h.offset += added - removed;
      } else if (start < h.offset + h.length) {
        if (start <= h.offset) h.offset = start + Math.min(h.offset - start, added);
        h.invalid = true;
      }
    }
  }
}

export function reconcile(old: Hit[], fresh: Hit[], text: string) {
  const available = new Map(fresh.map((h) => [h.offset, h]));
  const out: Hit[] = [];
  // A surviving occurrence owns its position before an invalidated neighbour can reclaim it.
  for (const h of [...old].sort((a, b) => Number(a.invalid) - Number(b.invalid))) {
    const next = available.get(h.offset);
    if (next) {
      available.delete(h.offset);
      out.push({ ...next, id: h.id });
    } else {
      const offset = Math.min(h.offset, text.length);
      out.push({ ...h, offset, invalid: true });
    }
  }
  out.push(...available.values());
  const history = histories.get(old[0]);
  if (history) for (const hit of out) histories.set(hit, history);
  return out.sort((a, b) => a.offset - b.offset || a.id - b.id);
}

export function rgPath(app: string) {
  const bin = process.platform === 'win32' ? 'rg.exe' : 'rg';
  for (const modules of ['node_modules.asar.unpacked', 'node_modules']) {
    for (const pkg of [
      'ripgrep-universal/bin/' + process.platform + '-' + process.arch,
      'ripgrep/bin',
      'ripgrep-' + process.platform + '-' + process.arch + '/bin',
    ]) {
      const p = path.join(app, modules, '@vscode', pkg, bin);
      if (existsSync(p)) return p;
    }
  }
}

// Keep editor URIs in workspace spelling, compare boundaries in physical paths.
export async function resolveRoots(roots: string[]) {
  const resolved = await Promise.all(
    roots.map(async (root) => {
      try {
        return { root, actual: await realpath(root) };
      } catch {
        return undefined;
      }
    }),
  );
  return resolved.filter((r) => r !== undefined);
}

export async function workspaceDirectory(dir: string, roots: string[]) {
  const actual = await realpath(dir);
  const choices = (await resolveRoots(roots)).filter((r) => within(r.actual, actual));
  const match = choices.find((r) => within(r.root, dir)) ?? choices[0];
  if (!match || !(await stat(actual)).isDirectory()) throw Error('目录超出工作区或不可用');
  return path.join(match.root, path.relative(match.actual, actual));
}

export async function content(file: string, roots: string[], dirty?: string, physicalRoots?: string[]) {
  const actual = await realpath(file);
  const allowed = physicalRoots ?? (await resolveRoots(roots)).map((r) => r.actual);
  if (!allowed.some((r) => within(r, actual))) throw Error('文件超出搜索范围');
  if (dirty !== undefined) {
    if (Buffer.byteLength(dirty) > MAX_BYTES) throw Error('文件过大');
    return dirty;
  }
  const s = await stat(actual);
  if (!s.isFile() || s.size > MAX_BYTES) throw Error('文件过大或不是常规文件');
  return (await readFile(actual, 'utf8')).replace(/^\uFEFF/, '');
}

// rg only supplies candidate paths. Text, including unsaved buffers, is matched in one place.
export async function* candidates(bin: string, root: string, q: Query, signal: AbortSignal) {
  const args = [
    '--no-config',
    '--files-with-matches',
    '--null',
    '--fixed-strings',
    '--hidden',
    '--max-filesize',
    '3M',
    '-g',
    '!.git',
    '-g',
    '!node_modules',
    q.exact ? '-s' : '-i',
    '--',
    q.text,
    '.',
  ];
  const proc = spawn(bin, args, { cwd: root, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const done = new Promise<number | null>((resolve) => {
    proc.once('error', () => resolve(2));
    proc.once('close', resolve);
  });
  const abort = () => {
    proc.kill();
  };
  signal.addEventListener('abort', abort, { once: true });
  let tail = '';
  try {
    if (signal.aborted) return;
    proc.stdout.setEncoding('utf8');
    for await (const chunk of proc.stdout) {
      const parts = (tail + chunk).split('\0');
      tail = parts.pop()!;
      for (const part of parts) {
        if (signal.aborted) return;
        if (part) yield path.resolve(root, part);
      }
    }
    const code = await done;
    if (!signal.aborted && code !== 0 && code !== 1) throw Error('部分文件不可读或 ripgrep 启动失败');
  } finally {
    signal.removeEventListener('abort', abort);
    if (proc.exitCode === null) proc.kill();
  }
}
