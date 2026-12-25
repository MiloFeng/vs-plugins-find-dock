const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const vm = require('node:vm');
const { scan, shift, reconcile, content, workspaceDirectory } = require('../out/search');
const query = { text: '执行中的项目', mask: '', exact: false, word: false, roots: [__dirname] };

test('花括号、插值与量词都作为字面量查找', () => {
  for (const text of [
    '{',
    '}',
    'import { ref }',
    'function foo() {',
    '{{ title }}',
    'a{2}',
    '[a-z]+(foo)',
  ]) {
    const hits = scan('x', 'aa ' + text, { ...query, text });
    assert.deepEqual(
      hits.map((h) => [h.offset, h.length]),
      [[3, text.length]],
    );
  }
  assert.equal(scan('x', 'aa', { ...query, text: 'a{2}' }).length, 0);
});

async function fixture(t) {
  const tmp = await fs.mkdtemp(path.join(__dirname, 'regression-'));
  t.after(() => fs.rm(tmp, { recursive: true, force: true }));
  const project = path.join(tmp, 'workspace'),
    alias = path.join(tmp, 'alias'),
    src = path.join(project, 'src');
  await fs.mkdir(src, { recursive: true });
  const sample = path.join(src, 'app.ts');
  await fs.writeFile(sample, 'const title = 1');
  await fs.symlink(project, alias, 'junction');
  return { tmp, project, alias, src, sample };
}
test('工作区软链允许内部文件与目录，拒绝跳出工作区的链接及同名前缀目录', async (t) => {
  const { tmp, project, alias, src, sample } = await fixture(t);
  const inner = path.join(alias, 'src');
  assert.equal(await workspaceDirectory(inner, [alias]), inner);
  assert.equal(await workspaceDirectory(src, [alias]), inner);
  assert.equal(await content(path.join(inner, 'app.ts'), [alias]), 'const title = 1');
  assert.equal(await content(sample, [alias], 'dirty'), 'dirty');
  const sibling = project + '-external',
    link = path.join(inner, 'outside');
  await fs.mkdir(sibling);
  await fs.writeFile(path.join(sibling, 'secret.ts'), 'outside');
  await fs.symlink(sibling, link, 'junction');
  await assert.rejects(workspaceDirectory(link, [alias]));
  await assert.rejects(content(path.join(link, 'secret.ts'), [alias]));
  await assert.rejects(content(path.join(link, 'secret.ts'), [alias], 'dirty'));
  await assert.rejects(content(path.join(tmp, 'workspace-external', 'secret.ts'), [alias]));
});
test('常驻搜索反复整行删除、撤销，命中 ID、位置与总数保持一致', () => {
  for (const end of ['\n', '\r\n']) {
    const first = 'const title = "执行中的项目"' + end,
      last = '// 执行中的项目';
    let hits = scan('x', first + last, query);
    const expected = structuredClone(hits);
    for (let i = 0; i < 3; i++) {
      shift(hits, [{ rangeOffset: 0, rangeLength: first.length, text: '' }]);
      hits = reconcile(hits, scan('x', last, query), last);
      assert.deepEqual(
        hits.map((h) => [h.id, h.invalid]),
        [
          [expected[0].id, true],
          [expected[1].id, false],
        ],
      );
      shift(hits, [{ rangeOffset: 0, rangeLength: 0, text: first }]);
      hits = reconcile(hits, scan('x', first + last, query), first + last);
      assert.deepEqual(hits, expected);
    }
  }
});
test('删除整段后立即撤销，多个匹配分别回到原偏移', () => {
  const text = '🎉 执行中的项目，执行中的项目\n尾行';
  const hits = scan('x', text, query),
    expected = structuredClone(hits);
  shift(hits, [{ rangeOffset: 0, rangeLength: text.length, text: '' }]);
  shift(hits, [{ rangeOffset: 0, rangeLength: 0, text }]);
  assert.deepEqual(reconcile(hits, scan('x', text, query), text), expected);
});

for (const eol of ['\n', '\r\n']) {
  test(`连删第 2、1 行，逐次撤销、重做保留原条目和位置（${JSON.stringify(eol)}）`, () => {
    const first = 'export const title = "执行中的项目"' + eol,
      second = '// 执行中的项目' + eol;
    let text = first + second,
      hits = scan('x', text, query);
    const expected = structuredClone(hits);
    function edit(at, remove, insert, invalid) {
      shift(hits, [{ rangeOffset: at, rangeLength: remove, text: insert }]);
      text = text.slice(0, at) + insert + text.slice(at + remove);
      hits = reconcile(hits, scan('x', text, query), text);
      assert.deepEqual(
        hits.map((h) => [h.id, h.invalid]),
        expected.map((h, i) => [h.id, invalid.includes(i)]),
      );
      for (const [i, hit] of hits.entries()) {
        if (!hit.invalid) assert.deepEqual(hit, expected[i]);
      }
    }
    for (let cycle = 0; cycle < 3; cycle++) {
      edit(first.length, second.length, '', [1]);
      edit(0, first.length, '', [0, 1]);
      edit(0, 0, first, [1]);
      edit(first.length, 0, second, []);
    }
  });
}

test('相同行首和同行多处匹配：连续删除、撤销时分别恢复，保留未删除的匹配', () => {
  const line = query.text + ' 🎉 ' + query.text + '\n';
  for (const order of [[2, 1, 0], [0, 0, 0]]) {
    let text = line.repeat(4),
      hits = scan('x', text, query);
    const original = structuredClone(hits);
    const remaining = [0, 1, 2, 3];
    function edit(index, restore) {
      const at = index * line.length;
      shift(hits, [
        { rangeOffset: at, rangeLength: restore ? 0 : line.length, text: restore ? line : '' },
      ]);
      text = line.repeat(remaining.length);
      const fresh = scan('x', text, query);
      hits = reconcile(hits, fresh, text);
      const ids = remaining.flatMap((i) => [original[2 * i].id, original[2 * i + 1].id]);
      assert.equal(hits.length, original.length);
      assert.deepEqual(hits.filter((h) => !h.invalid), fresh.map((h, i) => ({ ...h, id: ids[i] })));
    }
    const deleted = [];
    for (const index of order) {
      deleted.push(remaining.splice(index, 1)[0]);
      edit(index, false);
    }
    for (const index of order.toReversed()) {
      remaining.splice(index, 0, deleted.pop());
      edit(index, true);
    }
    assert.deepEqual(hits, original);
  }
});

test('同一位置两次逐字删除合并为一次撤销，恢复原 ID 而不追加结果', () => {
  let text = query.text.repeat(2);
  let hits = scan('x', text, query);
  const expected = structuredClone(hits);
  for (const [rangeLength, insert] of [[1, ''], [1, ''], [0, query.text.slice(0, 2)]]) {
    shift(hits, [{ rangeOffset: 0, rangeLength, text: insert }]);
    text = insert + text.slice(rangeLength);
    hits = reconcile(hits, scan('x', text, query), text);
  }
  assert.deepEqual(hits, expected);
});

// Replay individual editor events, including a single Undo for a whole typing group.
function replay(initial) {
  let text = initial,
    hits = scan('x', text, query);
  const original = structuredClone(hits);
  return {
    edit(rangeOffset, rangeLength, insert, mode = 'edit') {
      shift(hits, [{ rangeOffset, rangeLength, text: insert }], mode);
      text = text.slice(0, rangeOffset) + insert + text.slice(rangeOffset + rangeLength);
      hits = reconcile(hits, scan('x', text, query), text);
      return hits;
    },
    restored() {
      assert.equal(text, initial);
      assert.deepEqual(hits, original);
    },
  };
}

for (const [prefix, count] of [
  ['// ', 4],
  ['abcdef', 7],
  ['', 12],
]) {
  test(`前向逐字删除 ${count} 个字符后合并撤销，保留同文不同位置的 ID`, () => {
    const head = 'export const title = "执行中的项目"\n';
    const line = prefix + query.text.repeat(prefix ? 1 : 2);
    const { edit, restored } = replay(head + line);
    for (let i = 0; i < count; i++) edit(head.length, 1, '');
    edit(head.length, 0, line.slice(0, count), 'undo');
    restored();
    edit(head.length, count, '', 'redo');
    edit(head.length, 0, line.slice(0, count), 'undo');
    restored();
  });
}

for (const [name, head, remove, insert] of [
  ['原位逐字输入', '', 0, 'const b '],
  ['原位替换', '', 18, 'x'],
  ['跨删除位置替换', 'aaaa\n', 10, 'z'],
]) {
  test(`整行删除后${name}，部分撤销、重做、全撤恢复原 ID`, () => {
    const line = 'const a = "执行中的项目"\n',
      tail = 'const b = "other"\n';
    const { edit, restored } = replay(head + line + tail);
    edit(head.length, line.length, '');
    if (remove) edit(0, remove, insert);
    else for (let i = 0; i < insert.length; i++) edit(i, 0, insert[i]);
    const undo = () => edit(0, insert.length, (head + tail).slice(0, remove), 'undo');
    assert.equal(undo()[0].invalid, true);
    edit(0, remove, insert, 'redo');
    undo();
    edit(head.length, 0, line, 'undo');
    restored();
  });
}

const noop = () => {};
test('中文选词只搜索一次，兼容组合结束后有无普通 input', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const js = await fs.readFile(path.join(__dirname, '../media/ui.js'), 'utf8');
  const q = new EventTarget();
  const stub = { append: noop, getAttribute: noop, classList: { contains: () => false } };
  const searches = [];
  vm.runInNewContext(js, {
    acquireVsCodeApi: () => ({
      postMessage: (m) => {
        if (m.type === 'search') searches.push(m.text);
      },
    }),
    document: {
      body: stub,
      createElement: () => ({}),
      getElementById: (id) => (id === 'q' ? q : stub),
      addEventListener: noop,
    },
    window: { addEventListener: noop },
    setTimeout,
    clearTimeout,
  });
  for (const trailingInput of [false, true]) {
    q.value = 'banben';
    q.oninput({ isComposing: true });
    t.mock.timers.tick(300);
    assert.deepEqual(searches, []);
    q.value = '版本';
    q.oninput({ isComposing: true });
    q.dispatchEvent(new Event('compositionend'));
    if (trailingInput) q.oninput({ isComposing: false });
    t.mock.timers.tick(300);
    assert.deepEqual(searches.splice(0), ['版本']);
  }
});

test('无效消息在任何 DOM 变更之前被丢弃', async () => {
  const js = await fs.readFile(path.join(__dirname, '../media/ui.js'), 'utf8');
  for (const dock of [true, false]) {
    let receive,
      touched = false;
    const stub = {
      append: noop,
      setAttribute: noop,
      addEventListener: noop,
      classList: { contains: () => dock },
    };
    const document = {
      body: stub,
      createElement: () => ({ ...stub }),
      getElementById: () => stub,
      addEventListener: noop,
    };
    vm.runInNewContext(js, {
      acquireVsCodeApi: () => ({ postMessage: noop }),
      document,
      window: {
        addEventListener: (type, fn) => {
          if (type === 'message') receive = fn;
        },
      },
    });
    document.getElementById = () => {
      touched = true;
      return stub;
    };
    for (const data of [
      null,
      5,
      'text',
      [],
      { type: 'results', id: 999 },
      { type: 'results', id: 1, revision: 0, hits: [] },
      { type: 'results', id: 1, revision: 0, hits: [null], tabs: [] },
      { type: 'results', id: 1, revision: 0, hits: [], tabs: [null] },
      { type: 'preview', lines: [null], start: 0 },
    ]) {
      receive({ data });
      assert.equal(touched, false);
    }
  }
});

// Use the compiled extension's actual command, debounce, edit and message handlers.
async function host(t, text, read = content) {
  const { alias } = await fixture(t);
  const file = path.join(alias, 'src/app.ts');
  const uri = { scheme: 'file', fsPath: file };
  const doc = { uri, isDirty: true, getText: () => text };
  const commands = {},
    events = {},
    messages = [],
    subscriptions = [];
  const hook = (name) => (fn) => {
    events[name] = fn;
    return { dispose: noop };
  };
  function view(name) {
    return {
      onDidDispose: hook(name + 'Dispose'),
      dispose: () => events[name + 'Dispose']?.(),
      webview: {
        onDidReceiveMessage: hook(name),
        postMessage: (m) => messages.push(m),
        asWebviewUri: () => '',
      },
    };
  }
  const fake = {
    TextDocumentChangeReason: { Undo: 1, Redo: 2 },
    env: { appRoot: __dirname },
    Uri: { joinPath: () => uri, file: (fsPath) => ({ fsPath }) },
    commands: {
      registerCommand: (key, fn) => {
        commands[key] = fn;
      },
      executeCommand: noop,
    },
    workspace: {
      workspaceFolders: [{ uri: { scheme: 'file', fsPath: alias } }],
      textDocuments: [doc],
      asRelativePath: (u) => u.fsPath,
      findFiles: async () => [uri],
      createFileSystemWatcher: () => ({ onDidChange: noop, onDidDelete: noop, onDidCreate: noop }),
      onDidChangeWorkspaceFolders: noop,
      onDidChangeTextDocument: hook('edit'),
      onDidCloseTextDocument: noop,
    },
    window: {
      createWebviewPanel: () => view('popup'),
      registerWebviewViewProvider: (_, provider) => provider.resolveWebviewView(view('dock')),
      showErrorMessage: assert.fail,
    },
    ViewColumn: { Active: 1 },
    RelativePattern: class {},
    CancellationTokenSource: class {
      dispose() {}
    },
  };
  const exports = {};
  const code = await fs.readFile(path.join(__dirname, '../out/extension.js'), 'utf8');
  vm.runInNewContext(code, {
    exports,
    setTimeout,
    clearTimeout,
    AbortController,
    require: (id) =>
      id === 'vscode'
        ? fake
        : id === './search'
          ? { ...require('../out/search'), content: read }
          : require(id),
  });
  exports.activate({ subscriptions, extensionUri: uri });
  t.after(() => subscriptions.at(-1).dispose());
  await commands['finddock.directory']({ scheme: 'file', fsPath: path.dirname(file) });
  const result = async (trigger, count) => {
    messages.length = 0;
    trigger();
    for (let n = 0; n < 100; n++) {
      const m = messages.find(
        (m) => m.type === 'results' && (count === undefined || m.hits.length === count),
      );
      if (m) return m;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail('缺少结果 ' + count + ' ' + JSON.stringify(messages));
  };
  function change(value, rangeLength, insert, reason, rangeOffset = 0) {
    text = value;
    events.edit({
      document: doc,
      reason,
      contentChanges: [{ rangeOffset, rangeLength, text: insert }],
    });
  }
  return { events, result, change };
}

test('实时搜索归零后仍跟踪文件，撤销后恢复并可固定到查找窗口', async (t) => {
  const { events, result, change } = await host(t, 'const title = 1');
  let m = await result(
    () => events.popup({ type: 'search', text: 'title', mask: '', dir: true, revision: 1 }),
    1,
  );
  for (let n = 0; n < 3; n++) {
    await result(() => change('const  = 1', 5, '', undefined, 6), 0);
    m = await result(() => change('const title = 1', 0, 'title', 1, 6), 1);
    assert.equal(m.hits[0].col, 6);
  }
  const pinned = await result(() => events.popup({ type: 'pin', id: m.id, newTab: true }), 1);
  assert.equal(pinned.tabs[0].total, 1);
  assert.equal(pinned.hits[0].invalid, false);
});

for (const type of ['preview', 'jump']) {
  test(`${type} 读取期间删行，过期读取不得回写，撤销后无重复`, async (t) => {
    const first = 'export const title = "执行中的项目"\n',
      second = '// 执行中的项目\n';
    const held = Promise.withResolvers(),
      release = Promise.withResolvers();
    let delay = false;
    const { events, result, change } = await host(t, first + second, async (...args) => {
      const value = await content(...args);
      if (delay) {
        delay = false;
        held.resolve();
        await release.promise;
      }
      return value;
    });
    const live = await result(
      () => events.popup({ type: 'search', text: query.text, mask: '', dir: true, revision: 1 }),
      2,
    );
    const pinned = await result(() => events.popup({ type: 'pin', id: live.id, newTab: true }), 2);
    delay = true;
    events.dock({ type, id: pinned.id, hit: pinned.hits[1].id });
    await held.promise;
    const after = await result(() => {
      change(second, first.length, '');
      release.resolve();
    });
    const restored = await result(() => change(first + second, 0, first, 1));
    assert.deepEqual(restored.hits, pinned.hits);
    assert.deepEqual(
      Array.from(after.hits, (h) => [h.id, h.invalid, h.line]),
      [
        [pinned.hits[0].id, true, 0],
        [pinned.hits[1].id, false, 0],
      ],
    );
  });
}
