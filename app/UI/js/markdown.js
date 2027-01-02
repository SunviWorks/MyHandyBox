// MyHandyBox - developed by Aseem Sharma
// A small Markdown renderer for documentation text. Needs common.js (for h).
//
// It builds page elements directly and never creates HTML from text, so nothing written in a
// README can inject markup or scripts. Links open in a new tab and only http(s) / mailto are kept.
//
// A text can come from anywhere (an imported file, a file someone sent), so no part of reading it may take the square of its
// length: a mark that is opened and never closed is looked at once. That is why the patterns below stop at the next opening
// of their own kind, and why closing lines are found in one walk. `browser` times the awkward cases.
//
// Supported: # headings, paragraphs, **bold**, *italic*, ~~strike~~, `code`, ``` code blocks ```,
// [links](https://...) (also www.example.com), ==highlight==, bullet and numbered lists (nested by indent), - [ ] checklists, > quotes,
// | tables |, --- rules, footnotes[^1], > [!NOTE] callouts, ![pictures](data:image/...;base64,...), and a few HTML tags written
// the usual way: <svg> drawings (shown as a picture), <details> / <summary>, <br>, <kbd>, <sub>, <sup> and <!-- comments -->.
// Every other tag stays text. A ```mermaid block is drawn as a diagram when the person has added the library (markdown-diagrams.js).
//
// renderMarkdown(source, options) - options are used by Quick Notes, which owns its pictures:
//   image(src, alt)        returns the element to show for ![alt](src); without it a picture shows as [alt]
//   onCheck(line, checked) makes the checklist boxes clickable; line = 0-based line of the item in `source`
//   breaks: true           one Enter shows as a new line (notes); without it the lines of a paragraph are joined
//   lightPage: true        diagrams are drawn for a light page whatever the theme (a saved report); see diagramsDrawn()

let markdownOptions = null;        // set while a call with options is running (inline() has no way to be passed them)

let footnotes = null;              // the footnotes of the text being rendered
let footnoteSets = 0;              // so two texts on one page never share an address

function renderMarkdown(source, options = null) {
  const outer = markdownOptions, outerFootnotes = footnotes;
  if (options) markdownOptions = options;
  footnotes = { prefix: `fn${++footnoteSets}`, texts: new Map(), used: [], places: new Map(), marks: 0 };
  try {
    const root = renderBlocks(takeFootnotes(source.replace(/\r\n?/g, '\n').split('\n')).join('\n'));
    if (footnotes.used.length) root.append(footnoteList());
    return root;
  } finally { markdownOptions = outer; footnotes = outerFootnotes; }
}

// Quotes and folding sections inside each other are drawn this deep; anything deeper (no note is written like that, but an
// imported file can be) stays as text instead of running the browser out of room.
const NESTING_MAX = 20;
let nesting = 0;

function renderBlocks(source) {
  if (nesting >= NESTING_MAX) return h('div', { class: 'markdown' }, h('pre', {}, h('code', {}, source)));
  nesting++;
  try { return blocks(source); } finally { nesting--; }
}

function blocks(source) {
  const root = h('div', { class: 'markdown' });
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') { i++; continue; }

    const isDiagram = /^\s*(```|~~~)\s*mermaid\s*$/i.test(line);
    const fence = line.match(/^\s*(```|~~~)/);
    if (fence) {
      const code = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) code.push(lines[i++]);
      i++;                                               // the closing fence
      const block = h('pre', {}, h('code', {}, code.join('\n')));
      root.append(isDiagram ? diagram(code.join('\n'), block, markdownOptions?.lightPage) : block);
      continue;
    }

    const afterComment = /^\s*<!--/.test(line) ? commentEnd(lines, i) : -1;
    if (afterComment >= 0) { i = afterComment; continue; }

    const svgEnd = /^\s*<svg[\s>]/i.test(line) ? closingLine(lines, i, 'svg') : -1;
    if (svgEnd >= 0) { root.append(drawing(lines.slice(i, svgEnd + 1).join('\n').trim())); i = svgEnd + 1; continue; }

    const detailsEnd = /^\s*<details(\s+open)?\s*>/i.test(line) ? closingLine(lines, i, 'details') : -1;
    if (detailsEnd >= 0) { root.append(foldable(lines.slice(i, detailsEnd + 1).join('\n'), i)); i = detailsEnd + 1; continue; }

    const heading = line.match(/^(#{1,6})\s+([\s\S]*)$/);
    if (heading) {
      root.append(h(`h${heading[1].length}`, {}, ...inline(headingText(heading[2]))));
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
      const kind = quoted[0].match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i)?.[1].toLowerCase();
      if (kind) quoted.shift();
      try {
        root.append(h('blockquote', { class: kind ? `callout callout-${kind}` : '' },
          kind ? h('p', { class: 'callout-title' }, kind[0].toUpperCase() + kind.slice(1)) : null, renderBlocks(quoted.join('\n'))));
      } finally { markdownOptions = saved; }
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

// "[\s\S]" and not ".": a Unicode line separator is not a dot, and the pattern would then try every split of the spaces before it.
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+([\s\S]*)$/;
// Tested on the trimmed line: with the spaces around it left to the pattern, a long run of them is read again and again.
const TABLE_SEPARATOR = /^\|?\s*:?-+:?(?:\s*\|\s*:?-+:?)*(?:\s*\|)?$/;
const TABLE_MAX_CELLS = 100_000;      // far beyond a table anyone reads: a hostile one would build millions of elements

// "## Title ##": the closing marks are not part of the title. (One pattern for both would read a line of spaces for ever.)
const headingText = text => text.trimEnd().replace(/(^|\s)#+$/, '').trimEnd();

function startsBlock(lines, i) {
  const line = lines[i];
  return /^\s*(```|~~~)/.test(line) || /^#{1,6}\s/.test(line) || /^\s*>/.test(line) || LIST_ITEM.test(line)
    || /^\s*([-*_])(\s*\1){2,}\s*$/.test(line) || /^\s*(<(svg|details)[\s>]|<!--)/i.test(line) || isTableStart(lines, i);
}

// ---- the HTML that is understood: nothing of it is put into the page, each is rebuilt or shown as a picture ----
// The line after a comment that starts on line `start` and ends a line; -1 when it does not.
const commentCloses = new WeakMap();      // lines -> for each line, the first from it on that has "-->"
function commentEnd(lines, start) {
  let next = commentCloses.get(lines);
  if (!next) {
    next = new Array(lines.length + 1).fill(-1);
    for (let i = lines.length - 1; i >= 0; i--) next[i] = lines[i].includes('-->') ? i : next[i + 1];
    commentCloses.set(lines, next);
  }
  const closes = next[start];
  return closes >= 0 && lines[closes].trim().endsWith('-->') ? closes + 1 : -1;
}

// The line that closes the tag opened on line `start` (the same tag may be inside it); -1 when it is never closed.
// One walk answers for every opening it passes, so thousands that are never closed are not each read to the end.
const tagCloses = new WeakMap();          // lines -> { tag: Map(opening line -> closing line, or -1) }
function closingLine(lines, start, tag) {
  let known = tagCloses.get(lines);
  if (!known) tagCloses.set(lines, known = {});
  const ends = known[tag] ??= new Map();
  if (!ends.has(start)) matchTags(lines, start, tag, ends);
  return ends.get(start);
}

function matchTags(lines, start, tag, ends) {
  const opening = new RegExp(`<${tag}[\\s>]`, 'gi'), closing = new RegExp(`</${tag}>`, 'gi'), atEnd = new RegExp(`</${tag}>\\s*$`, 'i');
  const waiting = [];                     // openings still open: the line, and how many were open before it
  let depth = 0, fence = null;
  for (let i = start; i < lines.length && !ends.has(start); i++) {
    const mark = lines[i].match(/^\s*(```|~~~)/)?.[1];
    if (fence) { if (mark === fence) fence = null; continue; }
    if (mark) { fence = mark; continue; }
    const opened = lines[i].match(opening)?.length ?? 0;
    if (opened) waiting.push({ line: i, depth });
    depth += opened - (lines[i].match(closing)?.length ?? 0);
    while (waiting.length && depth <= waiting.at(-1).depth) ends.set(waiting.pop().line, atEnd.test(lines[i]) ? i : -1);
  }
  for (const { line } of waiting) ends.set(line, -1);
}

// An SVG drawing is shown through <img>: there a browser runs no script in it and loads nothing from outside.
function drawing(source) {
  const namespace = ' xmlns="http://www.w3.org/2000/svg"';       // an image needs exactly this one; a page forgives a wrong one
  const svg = source.replace(/^<svg\b[^>]*>/i, tag => '<svg' + namespace + tag.slice(4).replace(/\sxmlns\s*=\s*("[^"]*"|'[^']*')/i, ''));
  const image = h('img', { class: 'md-img md-svg', alt: 'drawing', src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) });
  image.addEventListener('error', () => image.replaceWith(h('pre', {}, h('code', {}, source))));
  return image;
}

// <details><summary>title</summary> ... </details>; `offset` is its line in the whole text, for the checklist boxes inside.
function foldable(source, offset) {
  const open = /^\s*<details\s+open/i.test(source);
  let title = 'Details';
  const inside = source.replace(/^\s*<details(\s+open)?\s*>/i, '').replace(/<\/details>\s*$/i, '')
    .replace(/^\s*<summary>([\s\S]*?)<\/summary>/i, (all, text) => { title = text.trim(); return all.replace(/[^\n]/g, ''); });
  const saved = markdownOptions;
  if (saved?.onCheck) markdownOptions = { ...saved, onCheck: (line, checked) => saved.onCheck(line + offset, checked) };
  try {
    const section = h('details', {}, h('summary', {}, ...inline(title)), ...renderBlocks(inside).childNodes);
    section.open = open;
    return section;
  } finally { markdownOptions = saved; }
}

// ---- footnotes: "[^name]: text" lines are taken out (left empty, so line numbers stay) and listed at the end ----
function takeFootnotes(lines) {
  let fence = null, name = null;
  return lines.map(line => {
    const mark = line.match(/^\s*(```|~~~)/)?.[1];
    if (fence) { if (mark === fence) fence = null; return line; }
    const definition = line.match(/^ {0,3}\[\^([^\]\[\s]+)\]:\s*([\s\S]*)$/);
    if (definition) { name = definition[1]; footnotes.texts.set(name, definition[2]); return ''; }
    if (name && !mark && /^(\s{2,}|\t)\S/.test(line)) { footnotes.texts.set(name, `${footnotes.texts.get(name)} ${line.trim()}`); return ''; }
    name = null;
    if (mark) fence = mark;
    return line;
  });
}

// A link inside the text itself: it scrolls there and leaves the page's address alone.
const jump = (id, props, label) => h('a', { ...props, href: `#${id}`, onclick: event => {
  event.preventDefault();
  event.target.ownerDocument.getElementById(id)?.scrollIntoView?.({ block: 'center' });
} }, label);

function footnoteMark(name) {
  let at = footnotes.places.get(name);
  if (at === undefined) footnotes.places.set(name, at = footnotes.used.push({ name, back: `${footnotes.prefix}-ref-${++footnotes.marks}` }) - 1);
  const first = footnotes.used[at], isFirst = !first.marked;
  first.marked = true;
  return h('sup', {}, jump(`${footnotes.prefix}-${at + 1}`, isFirst ? { id: first.back } : {}, String(at + 1)));
}

function footnoteList() {
  const list = h('ol');
  for (let n = 0; n < footnotes.used.length; n++) {                 // a footnote may use another: the list can grow
    const { name, back } = footnotes.used[n];
    list.append(h('li', { id: `${footnotes.prefix}-${n + 1}` }, ...inline(footnotes.texts.get(name)), ' ', jump(back, { title: 'Back to the text' }, '↩')));
  }
  return h('div', { class: 'footnotes' }, list);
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
    const task = item[3].match(/^\[([ xX])\]\s+([\s\S]*)$/);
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
// One dash is enough in a row with a "|" (GitHub's tables); without one it takes two, as a lone "-" is a list mark.
function isTableStart(lines, i) {
  if (!lines[i].includes('|') || i + 1 >= lines.length || !lines[i + 1].includes('-')) return false;
  const row = lines[i + 1].trim();
  return (row.includes('|') || row.includes('--')) && TABLE_SEPARATOR.test(row);
}

const splitRow = line => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(cell => cell.trim());

function parseTable(lines, start, parent) {
  const header = splitRow(lines[start]);
  const align = splitRow(lines[start + 1]).map(c => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : ''));
  const body = h('tbody');

  let i = start + 2;
  while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|') && body.childElementCount * header.length < TABLE_MAX_CELLS) {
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
  '(?<!(?<!\\\\)`)(`+)(?!`)(.+?)\\2',                        // 2,3 `code`: the whole run of backticks opens it
  '\\*\\*(.+?)\\*\\*',                                      // 4  **bold**
  '\\b__((?:(?!\\b__).)+?)__\\b',                           // 5  __bold__ (not inside words like __init__ or a.__b)
  '~~(.+?)~~',                                              // 6  ~~strike~~
  '\\*(.+?)\\*',                                            // 7  *italic*
  '\\b_((?:(?!\\b_).)+?)_\\b',                              // 8  _italic_
  // 9,10,11  [text](url) or ![alt](url); the text may hold [one level] of brackets, the address (one level) of parentheses
  '(!?)\\[([^\\[\\]]*(?:\\[[^\\[\\]]*\\][^\\[\\]]*)*)\\]\\(((?=[^\\s)])[^()\\s]*(?:\\([^()\\s]*\\)[^()\\s]*)*)(?:\\s+"[^"]*")?\\)',
  '((?:https?:\\/\\/|www\\.)[^\\s<]+[^\\s<.,;:!?)])',          // 12 bare https://link or www.link
  '==(.+?)==',                                              // 13 ==highlight==
  '(<!--(?:(?!<!--).)*?-->)',                               // 14 a comment: not shown
  '(<br\\s*/?>)',                                            // 15 a line break
  '<(kbd|sub|sup)>((?:(?!<\\16>).)*?)</\\16>',               // 16,17
  '\\[\\^([^\\]\\[\\s]+)\\]',                                // 18 a footnote mark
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
    else if (m[15] !== undefined) nodes.push(h('br'));
    else if (m[16] !== undefined) nodes.push(h(m[16], {}, ...inline(m[17])));
    else if (m[18] !== undefined) nodes.push(footnotes?.texts.has(m[18]) ? footnoteMark(m[18]) : m[0]);

    last = pattern.lastIndex;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

// A picture written into the text itself is always shown. Any other is only drawn when the page that asked for the rendering
// says how (Quick Notes does).
function picture(src, alt) {
  if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(src)) return h('img', { class: /^data:image\/svg/i.test(src) ? 'md-img md-svg' : 'md-img', alt: alt || 'picture', src });
  return markdownOptions?.image?.(src, alt) ?? h('em', {}, `[${alt || 'image'}]`);
}

// Only web and mail links are kept; anything else (javascript:, data: ...) is shown as plain text.
// An address with no scheme (www.example.com, example.com/path) is taken as https.
function link(url, children) {
  if (/^(www\.|[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$))/i.test(url) && !/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
  if (!/^(https?:|mailto:)/i.test(url)) return h('span', {}, ...children);
  return h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, ...children);
}
