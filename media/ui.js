'use strict';
(() => {
  const vscode = acquireVsCodeApi(),
    dock = document.body.classList.contains('dock');
  const send = (type, args = {}) => vscode.postMessage({ type, ...args });
  const $ = (id) => document.getElementById(id);
  function el(tag, cls, text) {
    const item = document.createElement(tag);
    if (cls) item.className = cls;
    if (text !== undefined) item.textContent = text;
    return item;
  }
  function button(label, title, action, cls = '') {
    const b = el('button', cls, label);
    b.title = title;
    b.setAttribute('aria-label', title);
    b.onclick = action;
    return b;
  }
  const box = el('main');
  document.body.append(box);
  // Static markup only. File names, source and search terms are inserted as text nodes.
  box.innerHTML =
    (dock
      ? '<div class="bar"><strong>查找</strong><div id="tabs"></div><div id="actions"></div></div>'
      : '<div class="bar"><strong>在文件中查找</strong><span id="count"></span><label class="mask"><input type="checkbox" id="filter">文件掩码</label>' +
        '<input id="mask" list="types" aria-label="文件掩码" placeholder="*.vue, *.ts" maxlength="128"><datalist id="types"><option>*.vue</option><option>*.ts, *.tsx</option><option>*.js, *.jsx</option><option>*.md</option><option>*.css, *.scss</option></datalist>' +
        '<button id="close" title="关闭 (Esc)" aria-label="关闭">×</button></div>' +
        '<div class="find"><svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" fill="none"><circle cx="6.5" cy="6.5" r="5"/><path d="m10 10 5 5"/></svg>' +
        '<input id="q" aria-label="查找文本" autocomplete="off" spellcheck="false" placeholder="查找文本" maxlength="256">' +
        '<button id="clear" title="清空">×</button><button id="exact" aria-pressed="false" title="区分大小写">Cc</button><button id="word" aria-pressed="false" title="全字匹配">W</button></div>' +
        '<div class="scope"><button id="project" aria-pressed="true">在项目</button><button id="dir" aria-pressed="false">目录</button><button id="path" hidden></button></div>') +
    '<div id="notice" role="status" hidden></div><div class="split"><div id="list" tabindex="0" aria-label="匹配结果"></div>' +
    '<div id="preview"><div id="file"></div><div id="code"></div></div></div>' +
    (dock
      ? ''
      : '<footer><label><input type="checkbox" id="newTab" checked>在新标签打开</label><span>↑ ↓ 预览　↵ 跳转</span><button id="pin" disabled>打开查找窗口</button></footer>');
  let revision = 0,
    hits = [],
    id,
    selection,
    dir = '',
    timer,
    busy = false;
  const state = new Map(),
    folded = new Set();
  const pressed = (b) => b.getAttribute('aria-pressed') === 'true';
  function query() {
    return {
      text: $('q').value,
      mask: $('filter').checked ? $('mask').value : '',
      word: pressed($('word')),
      exact: pressed($('exact')),
      dir: pressed($('dir')),
    };
  }
  function search() {
    clearTimeout(timer);
    busy = true;
    $('pin').disabled = true;
    $('count').textContent = '查找中…';
    const payload = { ...query(), revision: ++revision };
    timer = setTimeout(() => send('search', payload), 140);
  }
  function scope(folder) {
    $('dir').setAttribute('aria-pressed', String(folder));
    $('project').setAttribute('aria-pressed', String(!folder));
    $('path').hidden = !folder;
    $('path').textContent = dir + '  ▾';
    $('path').title = dir;
    search();
  }
  if (dock) {
    $('actions').append(
      button('↑', '上一处', () => move(-1)),
      button('↓', '下一处', () => move(1)),
      button('↻', '重新搜索并清除无效项', () => send('refresh')),
      button('＋', '在文件中查找', () => send('new')),
    );
  } else {
    $('q').oninput = (e) => {
      if (!e.isComposing) search();
    };
    $('q').addEventListener('compositionend', search);
    $('mask').oninput = () => {
      $('filter').checked = !!$('mask').value;
      search();
    };
    $('filter').onchange = () => {
      if ($('filter').checked) $('mask').focus();
      search();
    };
    $('clear').onclick = () => {
      $('q').value = '';
      $('q').focus();
      search();
    };
    $('close').onclick = () => send('close');
    for (const name of ['exact', 'word'])
      $(name).onclick = () => {
        $(name).setAttribute('aria-pressed', String(!pressed($(name))));
        search();
        $('q').focus();
      };
    $('project').onclick = () => scope(false);
    $('dir').onclick = () => (dir ? scope(true) : send('choose'));
    $('path').onclick = () => send('choose');
    $('pin').onclick = () => send('pin', { id, newTab: $('newTab').checked });
  }
  function tokens(parent, text) {
    const parts = text.split(
      /(\/\/.*|\/\*.*|'[^']*'|"[^"]*"|\b(?:const|function|let|import|return|async|await|export|from|type|true|false|if|else|new|class|interface)\b|\b\d+\b)/g,
    );
    parts.forEach((t, i) => {
      if (!t) return;
      if (i % 2 === 0) parent.append(t);
      else
        parent.append(
          el(
            'span',
            t[0] === '/' ? 'comment' : /^['"]/.test(t) ? 'string' : /^\d/.test(t) ? 'number' : 'keyword',
            t,
          ),
        );
    });
  }
  function snippet(node, text, start, n) {
    if (start === undefined) {
      tokens(node, text);
      return;
    }
    tokens(node, text.slice(0, start));
    node.append(el('mark', '', text.slice(start, start + n)));
    tokens(node, text.slice(start + n));
  }
  function current() {
    return hits.find((h) => h.id === selection);
  }
  function jump() {
    if (!busy && current() && !current().invalid) send('jump', { id, hit: selection });
  }
  function select(h, scroll = true) {
    selection = h?.id;
    if (dock && id) state.set(id, selection);
    $('list').querySelector('.hit.selected')?.classList.remove('selected');
    const row = $('hit' + selection);
    if (row) {
      for (let node = row.parentElement; node && node !== $('list'); node = node.parentElement) {
        if (node.tagName === 'DETAILS' && scroll) node.open = true;
      }
      row.classList.add('selected');
      if (scroll) row.scrollIntoView({ block: 'nearest' });
      const mark = row.querySelector('mark');
      if (mark)
        mark.parentElement.scrollLeft = Math.max(
          0,
          mark.offsetLeft - mark.parentElement.clientWidth * 0.45,
        );
    }
    $('file').replaceChildren();
    $('code').replaceChildren();
    if (!h) return;
    const parts = h.file.split(/[\\/]/),
      file = parts.pop();
    $('file').append(
      el('b', '', file),
      el('span', 'path', parts.join('/')),
      el('span', '', String(h.line + 1)),
    );
    if (h.invalid) {
      $('code').append(el('div', 'invalid empty', '无效'));
      return;
    }
    $('file').append(button('↗', '跳转到源码', jump));
    send('preview', { id, hit: h.id });
  }
  function move(step) {
    if (!hits.length || busy) return;
    const i = hits.indexOf(current());
    select(hits[(i + step + hits.length) % hits.length]);
  }
  function renderPreview(data) {
    const h = current();
    if (!h || h.invalid || data.hit !== selection || data.id !== id) return;
    const code = $('code');
    code.replaceChildren();
    data.lines.forEach(({ text, left }, i) => {
      const l = data.start + i,
        focus = h.line === l;
      const line = el('div', focus ? 'line current' : 'line');
      const src = el('span', 'src');
      line.append(el('span', 'num', String(l + 1)), src);
      snippet(src, text, focus ? h.col - left : undefined, h.length);
      code.append(line);
    });
    const mark = code.querySelector('mark');
    if (mark) {
      code.scrollTop = mark.offsetTop - code.clientHeight * 0.4;
      code.scrollLeft = Math.max(0, mark.offsetLeft - code.clientWidth * 0.55);
    }
  }
  function row(h) {
    const b = button(
      '',
      h.file + ':' + (h.line + 1) + ' · ' + (h.invalid ? '无效' : h.sample),
      () => select(h, false),
      'hit',
    );
    b.id = 'hit' + h.id;
    b.tabIndex = -1;
    const src = el('span', 'sample');
    if (h.invalid) src.append(el('span', 'invalid', '无效'));
    else snippet(src, h.sample, h.start, h.length);
    if (dock) b.append(el('span', 'ln', String(h.line + 1)), src);
    else b.append(src, el('span', 'location', h.file + '  ' + (h.line + 1)));
    b.ondblclick = jump;
    return b;
  }
  function group(parent, name, count, key) {
    const d = el('details');
    d.open = !folded.has(key);
    const s = el('summary');
    s.append(el('span', '', name), el('small', '', count + ' 个结果'));
    d.ontoggle = () => {
      if (d.isConnected) {
        if (d.open) folded.delete(key);
        else folded.add(key);
      }
    };
    d.append(s);
    parent.append(d);
    return d;
  }
  function tree(list, tab) {
    const files = new Map();
    for (const h of hits) {
      if (!files.has(h.file)) files.set(h.file, []);
      files.get(h.file).push(h);
    }
    const root = group(list, '「' + tab.text + '」的匹配项', hits.length, id + ':root');
    if (tab.invalid) root.firstElementChild.append(el('small', 'invalid', tab.invalid + ' 处无效'));
    const folders = new Map(),
      counts = new Map();
    for (const [file, rows] of files) {
      const dir = file.slice(0, Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')) + 1);
      counts.set(dir, (counts.get(dir) || 0) + rows.length);
    }
    for (const [file, rows] of files) {
      const index = Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\'));
      const dir = file.slice(0, index + 1);
      if (dir && !folders.has(dir)) {
        const n = counts.get(dir);
        folders.set(dir, group(root, dir, n, id + ':d' + dir));
      }
      const fileNode = group(
        folders.get(dir) || root,
        file.slice(index + 1),
        rows.length,
        id + ':f' + file,
      );
      for (const h of rows) fileNode.append(row(h));
    }
  }
  function draw(m) {
    const list = $('list'),
      same = id === m.id,
      oldScroll = list.scrollTop;
    hits = m.hits;
    id = m.id;
    busy = false;
    $('notice').hidden = !m.notice;
    $('notice').textContent = m.notice || '';
    list.replaceChildren();
    if (dock) {
      const tabs = $('tabs');
      tabs.replaceChildren();
      const openIds = new Set(m.tabs.map((t) => t.id));
      for (const k of state.keys()) if (!openIds.has(k)) state.delete(k);
      for (const k of folded) if (!openIds.has(Number(k.split(':')[0]))) folded.delete(k);
      for (const t of m.tabs) {
        const wrap = el('div', t.id === id ? 'tab active' : 'tab');
        wrap.append(
          button('「' + t.text + '」 ' + t.total, t.scope + ' ' + t.mask, () =>
            send('tab', { id: t.id }),
          ),
          button('×', '关闭标签', () => send('remove', { id: t.id })),
        );
        tabs.append(wrap);
      }
      tabs.querySelector('.active')?.scrollIntoView({ inline: 'nearest' });
      if (id && hits.length)
        tree(
          list,
          m.tabs.find((t) => t.id === id),
        );
    } else {
      $('count').textContent =
        '在 ' + new Set(hits.map((h) => h.file)).size + ' 个文件中有 ' + hits.length + ' 个匹配项';
      $('pin').disabled = !$('q').value;
      for (const h of hits) list.append(row(h));
    }
    if (!hits.length) {
      const empty = el(
        'div',
        'empty',
        dock && !id ? '' : !dock && !$('q').value ? '输入要查找的文本' : '没有匹配项',
      );
      if (dock && !id) empty.append(button('在文件中查找', '在文件中查找', () => send('new')));
      list.append(empty);
    }
    if (same) list.scrollTop = oldScroll;
    select(hits.find((h) => h.id === state.get(id)) || hits[0], !same);
  }
  // Reject incomplete messages before clearing the current results or preview.
  const index = (n) => Number.isSafeInteger(n) && n >= 0;
  function validResults(m) {
    if (!Array.isArray(m.hits) || !Array.isArray(m.tabs)) return false;
    if (m.notice != null && typeof m.notice !== 'string') return false;
    if (
      !m.hits.every(
        (h) =>
          h &&
          index(h.id) &&
          typeof h.file === 'string' &&
          typeof h.sample === 'string' &&
          index(h.line) &&
          index(h.col) &&
          index(h.start) &&
          index(h.length) &&
          typeof h.invalid === 'boolean',
      )
    )
      return false;
    if (!dock) return !m.tabs.length && index(m.id) && revision === m.revision;
    if (!m.tabs.length) return m.id == null && !m.hits.length;
    return (
      m.tabs.every(
        (t) =>
          t &&
          index(t.id) &&
          typeof t.text === 'string' &&
          typeof t.mask === 'string' &&
          typeof t.scope === 'string' &&
          index(t.total) &&
          index(t.invalid),
      ) && m.tabs.some((t) => t.id === m.id)
    );
  }
  window.addEventListener('message', ({ data: m }) => {
    if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    if ((m.type === 'init' || m.type === 'directory') && typeof m.directory !== 'string') return;
    if (m.type === 'init' && typeof m.seed !== 'string') return;
    if (m.type === 'init' && !dock) {
      if (m.seed) $('q').value = m.seed;
      dir = m.directory;
      scope(!!dir);
      $('q').focus();
      $('q').select();
    }
    if (m.type === 'directory' && !dock) {
      dir = m.directory;
      scope(true);
      $('q').focus();
    }
    if (m.type === 'results' && validResults(m)) draw(m);
    if (
      m.type === 'preview' &&
      !busy &&
      index(m.start) &&
      Array.isArray(m.lines) &&
      m.lines.every((l) => l && typeof l.text === 'string' && index(l.left))
    )
      renderPreview(m);
  });
  document.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Escape' && !dock) send('close');
    if (e.target === $('mask')) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      move(e.key === 'ArrowDown' ? 1 : -1);
    }
    if (e.key === 'Enter') {
      if (!dock && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        $('pin').click();
      } else if (e.target.tagName !== 'BUTTON' || e.target.classList.contains('hit')) {
        if (e.target.tagName !== 'SUMMARY') {
          e.preventDefault();
          jump();
        }
      }
    }
  });
  send('ready');
})();
