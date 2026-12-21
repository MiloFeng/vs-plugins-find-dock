import * as v from 'vscode';
import { randomBytes } from 'node:crypto';
import {
  accepts,
  candidates,
  content,
  Hit,
  LIMIT,
  Query,
  reconcile,
  resolveRoots,
  workspaceDirectory,
  rgPath,
  scan,
  shift,
  within,
} from './search';

type Session = {
  id: number;
  revision: number;
  q: Query;
  hits: Hit[];
  tracked: Set<string>;
  physicalRoots: string[];
  notice: string;
};
const roots = () =>
  (v.workspace.workspaceFolders ?? []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath);
const display = (file: string) =>
  v.workspace.asRelativePath(v.Uri.file(file), (v.workspace.workspaceFolders?.length ?? 0) > 1);
const buffer = (file: string) =>
  v.workspace.textDocuments
    .find((d) => d.uri.scheme === 'file' && d.uri.fsPath === file && d.isDirty)
    ?.getText();

export function activate(ctx: v.ExtensionContext) {
  let panel: v.WebviewPanel | undefined, dock: v.WebviewView | undefined;
  let live: Session | undefined,
    active = 0,
    sequence = 0,
    directory = '',
    seed = '',
    running: AbortController | undefined;
  const refreshes = new Map<number, AbortController>();
  const tabs: Session[] = [],
    timers = new Map<string, NodeJS.Timeout>();
  const media = v.Uri.joinPath(ctx.extensionUri, 'media'),
    bin = rgPath(v.env.appRoot);
  const selected = () => tabs.find((t) => t.id === active);
  const send = (w: v.Webview | undefined, data: object) => w?.postMessage(data);
  const summarize = (s: Session) => ({
    id: s.id,
    text: s.q.text,
    mask: s.q.mask,
    scope: s.q.roots.join(', '),
    total: s.hits.length,
    invalid: s.hits.filter((h) => h.invalid).length,
  });
  function render(isDock: boolean) {
    const s = isDock ? selected() : live;
    const hits =
      s?.hits.map(({ id, file, line, col, start, length, sample, invalid }) => ({
        id,
        file: display(file),
        line,
        col,
        start,
        length,
        sample,
        invalid,
      })) ?? [];
    send(isDock ? dock?.webview : panel?.webview, {
      type: 'results',
      id: s?.id,
      revision: s?.revision,
      hits,
      notice: s?.notice,
      tabs: isDock ? tabs.map(summarize) : [],
    });
  }
  async function* files(q: Query, signal: AbortSignal) {
    for (const doc of v.workspace.textDocuments) {
      if (
        doc.uri.scheme === 'file' &&
        doc.isDirty &&
        accepts(q, doc.uri.fsPath) &&
        !/(^|[\\/])(\.git|node_modules)([\\/]|$)/.test(doc.uri.fsPath)
      )
        yield doc.uri.fsPath;
    }
    for (const root of q.roots) {
      if (signal.aborted) return;
      if (bin) yield* candidates(bin, root, q, signal);
      else {
        const cancel = new v.CancellationTokenSource();
        const stop = () => cancel.cancel();
        signal.addEventListener('abort', stop, { once: true });
        try {
          const found = await v.workspace.findFiles(
            new v.RelativePattern(root, '**/*'),
            '**/{node_modules,.git}/**',
            undefined,
            cancel.token,
          );
          for (const uri of found) {
            if (signal.aborted) return;
            yield uri.fsPath;
          }
        } finally {
          signal.removeEventListener('abort', stop);
          cancel.dispose();
        }
      }
    }
  }
  async function run(q: Query, target?: Session, revision = 0) {
    const ctrl = new AbortController();
    if (!target) {
      running?.abort();
      running = ctrl;
      live = undefined;
    } else {
      refreshes.get(target.id)?.abort();
      refreshes.set(target.id, ctrl);
    }
    const hits: Hit[] = [],
      seen = new Set<string>();
    let notice = '',
      skipped = 0;
    const physicalRoots: string[] = [];
    try {
      if (!q.roots.length) throw Error('请先打开本地项目');
      const workspace = await resolveRoots(roots());
      const resolved = (await resolveRoots(q.roots)).filter((r) =>
        workspace.some((w) => within(w.actual, r.actual)),
      );
      if (ctrl.signal.aborted) return;
      if (!resolved.length) throw Error('目录超出工作区或不可用');
      physicalRoots.push(...resolved.map((r) => r.actual));
      if (q.text)
        for await (const file of files({ ...q, roots: resolved.map((r) => r.root) }, ctrl.signal)) {
          if (ctrl.signal.aborted) return;
          if (seen.has(file) || !accepts(q, file)) continue;
          seen.add(file);
          try {
            const text = await content(file, q.roots, buffer(file), physicalRoots);
            hits.push(...scan(file, text, q, LIMIT - hits.length));
          } catch {
            skipped++;
          }
          if (hits.length >= LIMIT) {
            notice = '仅显示前 ' + LIMIT + ' 处匹配';
            break;
          }
        }
    } catch (e) {
      notice = e instanceof Error ? e.message : '搜索失败';
    }
    if (ctrl.signal.aborted) return;
    if (skipped) notice += ' 已跳过 ' + skipped + ' 个文件';
    hits.sort((a, b) => a.file.localeCompare(b.file) || a.offset - b.offset);
    // Keep the file in scope even if an edit temporarily removes its last match.
    const tracked = new Set(hits.map((h) => h.file));
    if (target) {
      target.tracked = tracked;
      target.physicalRoots = physicalRoots;
      refreshes.delete(target.id);
      target.hits = hits;
      target.notice = notice;
      render(true);
    } else {
      live = { id: ++sequence, q, hits, tracked, physicalRoots, notice, revision };
      render(false);
    }
  }
  function updateFile(file: string, text: string) {
    for (const s of [...tabs, ...(live ? [live] : [])]) {
      if (!s.tracked.has(file)) continue;
      const old = s.hits.filter((h) => h.file === file);
      const fresh = scan(file, text, s.q, LIMIT - s.hits.length + old.length);
      const group = s === live ? fresh : reconcile(old, fresh, text);
      const at = old.length
        ? s.hits.indexOf(old[0])
        : s.hits.findIndex((h) => h.file.localeCompare(file) > 0);
      s.hits.splice(
        at < 0 ? s.hits.length : at,
        old.length,
        ...group.slice(0, LIMIT - s.hits.length + old.length),
      );
    }
    if (dock && tabs.some((t) => t.tracked.has(file))) render(true);
    if (panel && live?.tracked.has(file)) render(false);
  }
  async function showDock() {
    await v.commands.executeCommand('finddock.results.focus');
    dock?.show?.(false);
    render(true);
  }
  function init() {
    send(panel?.webview, { type: 'init', directory, seed });
  }
  async function choose(folder?: v.Uri) {
    const uri =
      folder ??
      (
        await v.window.showOpenDialog({
          canSelectFiles: false,
          canSelectFolders: true,
          canSelectMany: false,
          defaultUri: v.Uri.file(directory || roots()[0]),
          openLabel: '在此目录查找',
        })
      )?.[0];
    if (!uri || uri.scheme !== 'file') return false;
    try {
      directory = await workspaceDirectory(uri.fsPath, roots());
    } catch {
      void v.window.showWarningMessage('请选择当前工作区内可用的目录');
      return false;
    }
    send(panel?.webview, { type: 'directory', directory });
    return true;
  }
  async function open(folder?: v.Uri) {
    if (!roots().length) {
      void v.window.showInformationMessage('请先打开本地项目文件夹');
      return;
    }
    const ed = v.window.activeTextEditor;
    seed =
      ed && !ed.selection.isEmpty && ed.selection.isSingleLine
        ? ed.document.getText(ed.selection).slice(0, 256)
        : '';
    if (folder && !(await choose(folder))) return;
    if (!folder) directory = '';
    if (panel) {
      panel.reveal();
      init();
      return;
    }
    const p = (panel = v.window.createWebviewPanel(
      'finddock.search',
      'FindDock · 在文件中查找',
      v.ViewColumn.Active,
      { retainContextWhenHidden: true, enableFindWidget: false },
    ));
    attach(p, false);
    p.onDidDispose(() => {
      running?.abort();
      panel = undefined;
      live = undefined;
    });
  }
  function removeTab(index: number) {
    const [tab] = tabs.splice(index, 1);
    refreshes.get(tab.id)?.abort();
    refreshes.delete(tab.id);
  }
  async function message(w: v.Webview, isDock: boolean, m: any) {
    if (!m || typeof m !== 'object' || w !== (isDock ? dock?.webview : panel?.webview)) return;
    const s = isDock ? selected() : live;
    switch (m.type) {
      case 'ready':
        return isDock ? render(true) : init();
      case 'new':
        return open();
      case 'close':
        if (!isDock) panel?.dispose();
        return;
      case 'choose':
        if (!isDock) return choose();
        return;
      case 'search': {
        if (
          isDock ||
          typeof m.text !== 'string' ||
          typeof m.mask !== 'string' ||
          /[\r\n\0]/.test(m.text)
        )
          return;
        const dirs = m.dir
          ? directory && roots().some((r) => within(r, directory))
            ? [directory]
            : []
          : roots();
        return run(
          {
            text: m.text.slice(0, 256),
            mask: m.mask.slice(0, 128),
            exact: !!m.exact,
            word: !!m.word,
            roots: dirs,
          },
          undefined,
          m.revision,
        );
      }
      case 'pin': {
        if (isDock || !s || m.id !== s.id || !s.q.text) return;
        if (!m.newTab && selected()) removeTab(tabs.indexOf(selected()!));
        if (tabs.length >= 10) {
          void v.window.showInformationMessage('已打开 10 个标签，请先关闭一个');
          return;
        }
        tabs.push(s);
        active = s.id;
        live = undefined;
        panel?.dispose();
        return showDock();
      }
      case 'tab':
      case 'remove': {
        const index = tabs.findIndex((t) => t.id === m.id);
        if (!isDock || index < 0) return;
        if (m.type === 'tab') active = m.id;
        else {
          removeTab(index);
          if (active === m.id) active = tabs[Math.min(index, tabs.length - 1)]?.id ?? 0;
        }
        return render(true);
      }
      case 'refresh':
        if (isDock && s) return run(s.q, s);
        return;
      case 'jump':
      case 'preview': {
        const h = s?.hits.find((x) => x.id === m.hit);
        if (!s || !h || h.invalid || m.id !== s.id) return;
        if (!roots().some((r) => within(r, h.file))) return;
        // schedule marks the file pending synchronously. After reconciliation
        // each hit is a new object, so identity also rejects reads finishing later.
        const current = () =>
          !timers.has(h.file) &&
          s === (isDock ? selected() : live) &&
          !h.invalid &&
          s.hits.includes(h);
        if (!current()) return;
        let text: string;
        try {
          text = await content(h.file, s.q.roots, buffer(h.file), s.physicalRoots);
        } catch {
          if (current()) updateFile(h.file, '');
          return;
        }
        if (!current()) return;
        const matched = scan(h.file, text, s.q).find((x) => x.offset === h.offset);
        if (!matched || matched.line !== h.line || matched.col !== h.col) {
          updateFile(h.file, text);
          return;
        }
        if (m.type === 'preview') {
          const start = Math.max(0, h.line - 12);
          const lines = text
            .split(/\r?\n/)
            .slice(start, h.line + 15)
            .map((line, k) => {
              const left = k + start === h.line ? Math.max(0, h.col - 240) : 0;
              return { text: line.slice(left, left + 1500), left };
            });
          send(w, { type: 'preview', id: s.id, hit: h.id, start, lines });
        } else {
          const doc = await v.workspace.openTextDocument(v.Uri.file(h.file));
          if (!current()) return;
          const range = new v.Range(doc.positionAt(h.offset), doc.positionAt(h.offset + h.length));
          if (doc.getText(range) !== text.slice(h.offset, h.offset + h.length)) {
            updateFile(h.file, doc.getText());
            return;
          }
          if (!isDock) panel?.dispose();
          const editor = await v.window.showTextDocument(doc, { selection: range, preview: true });
          editor.revealRange(range, v.TextEditorRevealType.InCenterIfOutsideViewport);
        }
      }
    }
  }
  function attach(owner: v.WebviewView | v.WebviewPanel, isDock: boolean) {
    const w = owner.webview,
      nonce = randomBytes(18).toString('hex');
    w.options = { enableScripts: true, localResourceRoots: [media] };
    const asset = (file: string) => w.asWebviewUri(v.Uri.joinPath(media, file));
    const sub = w.onDidReceiveMessage(
      (m) =>
        void message(w, isDock, m).catch((e) => v.window.showErrorMessage('FindDock · ' + String(e))),
    );
    owner.onDidDispose(() => sub.dispose());
    w.html =
      '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
      '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src ' +
      w.cspSource +
      "; script-src 'nonce-" +
      nonce +
      '\';">' +
      '<link rel="stylesheet" href="' +
      asset('ui.css') +
      '"></head><body class="' +
      (isDock ? 'dock' : 'popup') +
      '">' +
      '<script nonce="' +
      nonce +
      '" src="' +
      asset('ui.js') +
      '"></script></body></html>';
  }
  ctx.subscriptions.push(
    v.workspace.onDidChangeWorkspaceFolders(() => {
      running?.abort();
      panel?.dispose();
      directory = '';
      while (tabs.length) removeTab(0);
      active = 0;
      render(true);
    }),
  );
  const watcher = v.workspace.createFileSystemWatcher('**/*');
  function schedule(uri: v.Uri, immediate = false) {
    if (uri.scheme !== 'file') return;
    const file = uri.fsPath;
    if (!tabs.some((s) => s.tracked.has(file)) && !live?.tracked.has(file)) return;
    clearTimeout(timers.get(file));
    const handle = setTimeout(
      async () => {
        let text = '';
        try {
          text = await content(file, roots(), buffer(file));
        } catch {}
        if (timers.get(file) !== handle) return;
        timers.delete(file);
        updateFile(file, text);
      },
      immediate ? 40 : 160,
    );
    timers.set(file, handle);
  }
  ctx.subscriptions.push(
    v.commands.registerCommand('finddock.search', () => open()),
    v.commands.registerCommand('finddock.directory', async (uri?: v.Uri) => {
      if (uri) return open(uri);
      await open();
      if (panel) await choose();
    }),
    v.commands.registerCommand('finddock.show', showDock),
    v.window.registerWebviewViewProvider(
      'finddock.results',
      {
        resolveWebviewView(view) {
          dock = view;
          attach(view, true);
          view.onDidDispose(() => {
            if (dock === view) dock = undefined;
          });
        },
      },
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
    v.workspace.onDidChangeTextDocument((e) => {
      if (!e.contentChanges.length || e.document.uri.scheme !== 'file') return;
      const mode =
        e.reason === undefined
          ? 'edit'
          : e.reason === v.TextDocumentChangeReason.Undo
            ? 'undo'
            : 'redo';
      for (const s of tabs)
        shift(
          s.hits.filter((h) => h.file === e.document.uri.fsPath),
          e.contentChanges,
          mode,
        );
      schedule(e.document.uri, true);
    }),
    v.workspace.onDidCloseTextDocument((doc) => schedule(doc.uri)),
    watcher,
    watcher.onDidChange((u) => schedule(u)),
    watcher.onDidDelete((u) => schedule(u)),
    watcher.onDidCreate((u) => schedule(u)),
    {
      dispose() {
        running?.abort();
        refreshes.forEach((c) => c.abort());
        panel?.dispose();
        timers.forEach((t) => clearTimeout(t));
        timers.clear();
      },
    },
  );
}
