const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { scan, accepts, shift, reconcile, content, candidates } = require('../out/search');
const file = path.join(__dirname, 'src', 'a.vue');
const q = { text: '执行中的项目', roots: [__dirname], mask: '', word: false, exact: false };

test('目录边界和多个文件掩码', () => {
  const opts = { ...q, roots: [path.dirname(file)], mask: '*.ts, ?.vue' };
  assert.equal(accepts(opts, file), true);
  assert.equal(accepts(opts, file + '.md'), false);
  assert.equal(accepts(opts, file.replace('a.vue', 'A.TS')), true);
  assert.equal(accepts(opts, file.replace('src', 'src2')), false);
});
test('UTF-16 列号、CRLF 和同一行的多个中文匹配', () => {
  const text = 'a\r\n🎉 ' + q.text + q.text;
  assert.deepEqual(
    scan(file, text, q).map((h) => [h.line, h.col, h.offset]),
    [
      [1, 3, 6],
      [1, 9, 12],
    ],
  );
});
test('字面量与全字、大小写、上限和二进制文件', () => {
  assert.equal(scan(file, 'AA aa aab _aa', { ...q, text: 'aa', word: true }).length, 2);
  assert.equal(scan(file, 'AA aa aab _aa', { ...q, text: 'aa', word: true, exact: true }).length, 1);
  assert.equal(scan(file, 'a.* * .*', { ...q, text: '.*' }, 1).length, 1);
  assert.equal(scan(file, '\0' + q.text, q).length, 0);
});
test('删除相邻两次匹配的第一次，保留失效锚点，撤销后恢复', () => {
  const text = q.text.repeat(2),
    old = scan(file, text, q);
  shift(old, [{ rangeOffset: 0, rangeLength: 6, text: '' }]);
  const next = reconcile(old, scan(file, q.text, q), q.text);
  assert.deepEqual(
    next.map((h) => [h.id, h.invalid]),
    [
      [old[0].id, true],
      [old[1].id, false],
    ],
  );
  shift(next, [{ rangeOffset: 0, rangeLength: 0, text: q.text }]);
  assert.deepEqual(
    reconcile(next, scan(file, text, q), text).map((h) => [h.id, h.invalid]),
    old.map((h) => [h.id, false]),
  );
});
test('多处编辑按原始偏移定位，换行移动不产生无效项', () => {
  const old = scan(file, 'a' + q.text + 'b' + q.text, q);
  shift(old, [
    { rangeOffset: 0, rangeLength: 0, text: '\n' },
    { rangeOffset: 7, rangeLength: 1, text: 'xx' },
  ]);
  const text = '\na' + q.text + 'xx' + q.text;
  const result = reconcile(old, scan(file, text, q), text);
  assert.deepEqual(
    result.map((h) => [h.line, h.offset, h.invalid]),
    [
      [1, 2, false],
      [1, 10, false],
    ],
  );
});
test('未保存内容优先，拒绝越界读取', async () => {
  assert.equal(await content(__filename, [__dirname], 'unsaved'), 'unsaved');
  await assert.rejects(content(__filename, [path.dirname(file)]));
});
test('ripgrep 传入字面量，支持空格和中文路径', { skip: !process.env.FINDDOCK_RG }, async (t) => {
  const root = await fs.mkdtemp(path.join(__dirname, 'sample-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const name = path.join(root, '中文 路径.vue');
  await fs.writeFile(name, '-.*(a)');
  await fs.writeFile(path.join(root, 'no.ts'), 'foo');
  const found = [];
  for await (const f of candidates(
    process.env.FINDDOCK_RG,
    root,
    { ...q, text: '-.*(a)' },
    new AbortController().signal,
  ))
    found.push(f);
  assert.deepEqual(found, [name]);
});
