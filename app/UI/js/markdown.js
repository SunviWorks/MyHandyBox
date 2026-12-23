// MyHandyBox - developed by Aseem Sharma
// A small Markdown renderer for documentation text. Needs common.js (for h).
//
// It builds page elements directly and never creates HTML from text, so nothing written in a
// README can inject markup or scripts. Links open in a new tab and only http(s) / mailto are kept.
//
// Supported: # headings, paragraphs, **bold**, *italic*, ~~strike~~, `code`, ``` code blocks ```,
// [links](https://...) (also www.example.com), ==highlight==, bullet and numbered lists (nested by indent), - [ ] checklists, > quotes,
// | tables |, --- rules.
//
// renderMarkdown(source, options) - options are used by Quick Notes, which owns its pictures:
//   image(src, alt)        returns the element to show for ![alt](src); without it a picture shows as [alt]
//   onCheck(line, checked) makes the checklist boxes clickable; line = 0-based line of the item in `source`
//   breaks: true           one Enter shows as a new line (notes); without it the lines of a paragraph are joined

let markdownOptions = null;        // set while a call with options is running (inline() has no way to be passed them)

function renderMarkdown(source, options = null) {
  const outer = markdownOptions;
  if (options) markdownOptions = options;
  try { return renderBlocks(source); }
  finally { markdownOptions = outer; }
}

function renderBlocks(source) {
  const root = h('div', { class: 'markdown' });
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }

    const fence = line.match(/^\s*(```|~~~)/);
    if (fence) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i++]);
      i++;                                               // the closing fence
      root.append(h('pre', {}, h('code', {}, code.join('\n'))));
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (heading) {
      root.append(h(`h${heading[1].length}`, {}, ...inline(heading[2])));
      i++;
      continue;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { root.append(h('hr')); i++; continue; }

    if (isTableStart(lines, i)) { i = parseTable(lines, i, root); continue; }

    if (/^\s*>/.test(line)) {
      const quoted = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) quoted.push(lines[i++].replace(/^\s*>\s?/, ''));
      // Line numbers inside a quote are not the note's, so its checklist boxes are not clickable.
      const saved = markdownOptions;
      markdownOptions = saved && { image: saved.image, breaks: saved.breaks };
      try { root.append(h('blockquote', {}, renderBlocks(quoted.join('\n')))); }
      finally { markdownOptions = saved; }
      continue;
    }

    if (LIST_ITEM.test(line)) { i = parseList(lines, i, root); continue; }

    // A paragraph: lines up to a blank line or the start of another kind of block.
    const paragraph = [];
    while (i < lines.length && lines[i].trim() !== '' && (paragraph.length === 0 || !startsBlock(lines, i))) paragraph.push(lines[i++].trim());
    root.append(markdownOptions?.breaks ? withBreaks(h('p', {}, ...inline(paragraph.join('\n')))) : h('p', {}, ...inline(paragraph.join(' '))));
  }
  return root;
}

// The new lines left in the text of an element, also inside bold or a link, become line breaks.
function withBreaks(element) {
  for (const node of [...element.childNodes]) {
    if (node.nodeType === 1 && node.tagName !== 'CODE') withBreaks(node);
    else if (node.nodeType === 3 && node.textContent.includes('\n'))
      node.replaceWith(...node.textContent.split('\n').flatMap((part, i) => i ? [h('br'), part] : [part]));
  }
  return element;
}

const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function startsBlock(lines, i) {
  const line = lines[i];
  return /^\s*(```|~~~)/.test(line) || /^#{1,6}\s/.test(line) || /^\s*>/.test(line) || LIST_ITEM.test(line)
    || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line) || isTableStart(lines, i);
}

// ---- lists (nested lists are found by their deeper indent) ----
// Bullets, numbers and checklist items are different lists, also when they follow each other: one list for all of them
// would be drawn as whatever the first one is, and a checklist hides the bullets and numbers.
const listKind = item => /\d/.test(item[2]) ? 'numbers' : /^\[[ xX]\]\s/.test(item[3]) ? 'checks' : 'bullets';

function parseList(lines, start, parent) {
  const first = lines[start].match(LIST_ITEM);
  const baseIndent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const list = h(ordered ? 'ol' : 'ul');
  if (ordered && Number.parseInt(first[2], 10) !== 1) list.start = Number.parseInt(first[2], 10);

  let i = start;
  while (i < lines.length) {
    if (lines[i].trim() === '') {                         // a blank line only ends the list if no more items follow
      let next = i;
      while (next < lines.length && lines[next].trim() === '') next++;
      const following = lines[next]?.match(LIST_ITEM);
      if (following && following[1].length >= baseIndent) { i = next; continue; }
      break;
    }

    const item = lines[i].match(LIST_ITEM);
    if (!item || item[1].length < baseIndent) break;
    if (item[1].length === baseIndent && listKind(item) !== listKind(first)) break;

    if (item[1].length > baseIndent) {                    // a nested list belongs to the item above
      if (!list.lastElementChild) break;
      i = parseList(lines, i, list.lastElementChild);
      continue;
    }

    const li = h('li', {}, ...inline(item[3]));
    const task = item[3].match(/^\[([ xX])\]\s+(.*)$/);
    if (task) {
      const line = i, onCheck = markdownOptions?.onCheck;
      const box = h('input', { type: 'checkbox', checked: task[1] !== ' ', disabled: !onCheck, class: 'task-box' });
      if (onCheck) box.addEventListener('change', () => onCheck(line, box.checked));
      li.replaceChildren(box, ' ', ...inline(task[2]));
      li.classList.add('task');
      list.classList.add('task-list');
    }
    i++;
    while (i < lines.length && lines[i].trim() !== '' && !LIST_ITEM.test(lines[i]) && /^\s+/.test(lines[i]))
      li.append(' ', ...inline(lines[i++].trim()));       // a wrapped line of the same item
    list.append(li);
  }
  parent.append(list);
  return i;
}

// ---- tables ----
function isTableStart(lines, i) {
  return lines[i].includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_SEPARATOR.test(lines[i + 1]);
}

const splitRow = line => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());

function parseTable(lines, start, parent) {
  const header = splitRow(lines[start]);
  const align = splitRow(lines[start + 1]).map(c => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : ''));
  const body = h('tbody');

  let i = start + 2;
  while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
    const cells = splitRow(lines[i++]);
    body.append(h('tr', {}, header.map((_, c) => h('td', { style: align[c] ? `text-align:${align[c]}` : '' }, ...inline(cells[c] ?? '')))));
  }
  parent.append(h('table', {},
    h('thead', {}, h('tr', {}, header.map((cell, c) => h('th', { style: align[c] ? `text-align:${align[c]}` : '' }, ...inline(cell))))),
    body));
  return i;
}

// ---- text inside a block: code, bold, italic, links ----
const INLINE = new RegExp([
  '\\\\([\\\\`*_{}\\[\\]()#+\\-.!|~])',                    // 1  \* escaped character
  '(`+)(.+?)\\2',                                           // 2,3 `code`
  '\\*\\*(.+?)\\*\\*',                                      // 4  **bold**
  '\\b__(.+?)__\\b',                                        // 5  __bold__ (not inside words like __init__ or a.__b)
  '~~(.+?)~~',                                              // 6  ~~strike~~
  '\\*(.+?)\\*',                                            // 7  *italic*
  '\\b_(.+?)_\\b',                                          // 8  _italic_
  '(!?)\\[([^\\]]*)\\]\\(([^)\\s]+)(?:\\s+"[^"]*")?\\)',    // 9,10,11  [text](url) or ![alt](url)
  '((?:https?:\\/\\/|www\\.)[^\\s<]+[^\\s<.,;:!?)])',          // 12 bare https://link or www.link
  '==(.+?)==',                                              // 13 ==highlight==
].join('|'), 'g');

function inline(text) {
  const nodes = [];
  let last = 0;
  // A fresh expression for every call: it remembers its position, and inline() calls itself for
  // text inside **bold** or [links](...), which must not disturb the position of the outer call.
  const pattern = new RegExp(INLINE.source, 'gs');      // s: a pair of marks may be on two lines of a paragraph

  for (let m; (m = pattern.exec(text));) {
    if (m.index > last) nodes.push(text.slice(last, m.index));

    if (m[1] !== undefined) nodes.push(m[1]);
    else if (m[3] !== undefined) nodes.push(h('code', {}, m[3]));
    else if (m[4] !== undefined || m[5] !== undefined) nodes.push(h('strong', {}, ...inline(m[4] ?? m[5])));
    else if (m[6] !== undefined) nodes.push(h('del', {}, ...inline(m[6])));
    else if (m[7] !== undefined || m[8] !== undefined) nodes.push(h('em', {}, ...inline(m[7] ?? m[8])));
    else if (m[11] !== undefined) nodes.push(m[9] ? picture(m[11], m[10]) : link(m[11], inline(m[10])));
    else if (m[13] !== undefined) nodes.push(h('mark', {}, ...inline(m[13])));
    else if (m[12] !== undefined) nodes.push(link(m[12], [m[12]]));

    last = pattern.lastIndex;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

// A picture is only drawn when the page that asked for the rendering says how (Quick Notes does).
function picture(src, alt) {
  return markdownOptions?.image?.(src, alt) ?? h('em', {}, `[${alt || 'image'}]`);
}

// Only web and mail links are kept; anything else (javascript:, data: ...) is shown as plain text.
// An address with no scheme (www.example.com, example.com/path) is taken as https.
function link(url, children) {
  if (/^(www\.|[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$))/i.test(url) && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
  if (!/^(https?:|mailto:)/i.test(url)) return h('span', {}, ...children);
  return h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, ...children);
}
