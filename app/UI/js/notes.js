// MyHandyBox - developed by Aseem Sharma
// Quick Notes page. Needs the shared files (common.js ...) and markdown.js.
//
// The note saves itself a moment after every change (no Save button). A new note is only created on the server when
// there is something to keep: its first text, or its first picture. Pictures are pasted (Ctrl/Cmd+V), dropped or picked;
// they are saved in the note's folder and the text refers to them as ![screenshot](images/<file>).
// The API needs the session token, which an <img> cannot send, so a picture is fetched and shown from a blob URL.

// Embedded in another page (?embed=1: a feature's page shows this one in a frame): the list, search,
// pinning and deleting are not shown (the page around the frame takes a note away with its own button). Where the text comes from and
// goes to is then the SOURCE's business: a feature that embeds the editor says how it differs with registerNoteSource (features.js; the
// notes-<feature>.js files of the features that do). Without a source (the Quick Notes page itself) nothing below differs. A source gives:
//   applies(params)  whether it is the one asked for        and/first(params)  what it adds to every call (?place=<id>, for example)
//   bodyClass, autoStamps, canClean, pictures, footer, emptyPreview, what   how the editor looks and behaves (all optional)
//   startId(params), open(id, params), save(params, { name, tags, text })   where the text is read from and written to
//   inlineImage(file), upload(params, file), noPicturesMessage   pictures kept elsewhere than in the note's folder
//   plainPreview()   show the text as it is, saveAll(editor, params) and init(editor, params)   saving that is its own (a file read again on focus)
const pageParams = new URLSearchParams(location.search);
const EMBED = pageParams.get('embed') === '1';
const source = NOTE_SOURCES.find(candidate => candidate.applies(pageParams)) ?? {};
const wsAnd = source.and?.(pageParams) ?? '';              // after other query parameters
const wsFirst = source.first?.(pageParams) ?? '';          // when it is the only one
if (EMBED) document.body.classList.add('embed');
if (source.bodyClass) document.body.classList.add(source.bodyClass);

const listBox = document.getElementById('list');
const countBox = document.getElementById('list-count');
const tagChips = document.getElementById('tag-chips');
const editorBox = document.getElementById('editor');
const searchBox = document.getElementById('search');

const AUTOSAVE_MS = 800;
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

const sortBox = document.getElementById('sort');
const whenBox = document.getElementById('when');
const picturesChip = document.getElementById('with-pictures');
let activeTag = '';            // the tag chip chosen in the list ('' = all notes)
let note = null;               // the note being edited: { id ('' until saved), name, tags, text }
let mode = 'write';            // 'write' | 'preview'
let knownTags = [];
let ui = null;                 // the editor's elements while a note is open
let saved = '';                // snapshot() as last saved, to tell when something really changed
let saveTimer = null, saving = null, saveAgain = false;
const imageUrls = new Map();   // "<note id>/<file>" -> blob URL

// Automatic timestamps (switch and pause length: myhandybox.settings.json, read from /api/info). When someone starts typing or
// pasting at the very END of the note after a pause, a divider and the date-time are added first. lastEditAt is the time of the
// last edit of the open note: from the note's updatedAt when it is opened, then from every edit made here.
let stampAuto = true, stampPauseMs = 10 * 60 * 1000;
let lastEditAt = 0;
let programmatic = false;      // true while our own code edits the text (toolbar, checkboxes, stamps): those never add a stamp

// ---------- the list ----------

let onlyOne = null;            // ?note=: the one note picked elsewhere (lists.js)
let listRequest = 0;           // number of the newest list request: an older, slower answer must not replace a newer one
let openRequest = 0;           // number of the newest note asked for (or started): a slower answer for an earlier choice is dropped
let revealOpenNote = false;    // a note was just opened: the list, once drawn, brings it into view (never while the person is only searching)
let noNotesAtAll = null;       // null until the list has been asked for; then true when there is not a single note (only judged when no search or filter is on)
const tagPicker = tagFilter(tagChips, { onPick: tag => { activeTag = tag === activeTag ? '' : tag; refreshList(); } });      // the tag area of the left pane (tags.js)

// The list again because what is asked of it changed. A failure is said in the list: rows of an earlier search would pass for its result.
function refreshList(inSteps = false) {
  const mine = listRequest + 1;
  return loadList(inSteps).catch(error => {
    if (mine !== listRequest) return;                  // a newer request is on its way
    listed = [];
    picked.clear();
    updateSelection();
    countBox.textContent = '';
    stopDrawing(listBox);
    listBox.replaceChildren(h('p', { class: 'muted small', role: 'alert' }, `Could not search your notes. ${error.message}`));
  });
}

async function loadList(inSteps = false) {
  if (EMBED) return;
  const request = ++listRequest;
  const query = splitSearch(searchBox.value), when = whenBox.value;                // created: / updated: are matched here, the words by the server
  const all = await api(`/api/notes?q=${encodeURIComponent(query.text)}&sort=${sortBox.value}${picturesChip.classList.contains('on') ? '&pictures=1' : ''}`);
  if (request !== listRequest) return;                 // a newer request was made meanwhile: its answer is the one to show
  const now = new Date();
  const found = all.filter(n => dateMatches(n, query.dates, when, now));
  const filtering = !!(searchBox.value.trim() || when || activeTag || picturesChip.classList.contains('on'));
  if (!filtering) noNotesAtAll = found.length === 0;
  // The tag chips are the tags of the notes the search found; picking one narrows the list to it.
  if (activeTag && !found.some(n => n.tags.includes(activeTag))) activeTag = '';
  tagPicker.update(tagCounts(found), activeTag);
  let notes = activeTag ? found.filter(n => n.tags.includes(activeTag)) : found;
  if (onlyOne) notes = onlyOne(notes, found, [searchBox.value, whenBox.value, activeTag, picturesChip.classList.contains('on')]);
  listed = notes;
  for (const id of picked) if (!notes.some(n => n.id === id)) picked.delete(id);      // only what is in the list can be acted on
  updateSelection();
  const words = searchWords(query.text);             // the words of the request that is being shown, not of whatever has been typed since
  countBox.textContent = !notes.length ? '' : `${notes.length} note${notes.length === 1 ? '' : 's'}${filtering ? (notes.length === 1 ? ' matches' : ' match') : ''}`;
  updateHint();
  const focused = document.activeElement?.closest?.('#list .note-item')?.dataset.id;      // drawing the list again must not lose the keyboard
  const dateField = when ? when.split(':')[0] : query.dates[0]?.field ?? (sortBox.value === 'name' ? '' : sortBox.value);
  if (notes.length) drawRows(listBox, listBox, notes, n => listItem(n, words, dateField), inSteps);
  else {
    stopDrawing(listBox);
    listBox.replaceChildren(h('p', { class: 'muted small' }, filtering ? 'No note matches.' : 'No notes yet.'));
  }
  if (focused) listBox.querySelector(`.note-item[data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  if (revealOpenNote) { revealOpenNote = false; scrollWithin(listBox, listBox.querySelector('.note-item.on')); }
}

function listItem(summary, words = [], dateField = '') {
  const when = dateField ? dateLabel(summary, dateField) : '';
  const content = [h('strong', {}, pinnedMark(summary.pinned), marked(summary.name, words, true)),
    summary.snippet ? h('span', { class: 'muted small note-snippet' }, marked(summary.snippet, words)) : null,
    summary.tags.length || summary.images
      ? h('span', { class: 'note-meta' }, itemTags(summary.tags, words),
        summary.images ? h('span', { class: 'muted small' }, `🖼 ${summary.images}`) : null)
      : null,
    when ? h('span', { class: 'note-when' }, when) : null];
  const classes = 'note-item' + (summary.id === note?.id ? ' on' : '');
  if (!selecting) {
    const button = h('button', { class: classes, type: 'button', onclick: () => { button.focus({ preventScroll: true }); return openNote(summary.id); } }, ...content);      // (a Mac does not focus a clicked button)
    button.dataset.id = summary.id;
    return button;
  }
  const box = h('input', { type: 'checkbox', checked: picked.has(summary.id),
    onchange: () => { if (box.checked) picked.add(summary.id); else picked.delete(summary.id); updateSelection(); } });
  return h('label', { class: classes + ' picking' }, box, ...content);
}

// ---------- several at once ----------

let selecting = false, listed = [];
const picked = new Set();

function updateSelection() {
  const bar = document.getElementById('note-select-bar');
  if (!bar) return;
  bar.hidden = !selecting;
  document.getElementById('note-select-text').textContent = `${picked.size} selected`;
  document.getElementById('delete-notes').disabled = picked.size === 0;
  const toggle = document.getElementById('select-notes');
  toggle.classList.toggle('on', selecting);
  toggle.setAttribute('aria-pressed', String(selecting));
}

function setSelecting(on) {
  selecting = on;
  picked.clear();
  updateSelection();
  loadList().catch(error => showError(error.message));
}

async function deletePicked() {
  const chosen = listed.filter(n => picked.has(n.id));
  if (!chosen.length) return;
  await flush();                                                   // what is being typed is saved before anything goes
  const button = document.getElementById('delete-notes');
  button.disabled = true;
  await deleteMany(chosen, {
    noun: 'note',
    remove: async n => { await api('/api/notes/delete', { id: n.id }); picked.delete(n.id); },
    restore: n => api('/api/notes/restore', { id: n.id }),
    refresh: async gone => {
      if (gone.some(n => n.id === note?.id)) {                    // the open one went: the editor lets it go
        clearTimeout(saveTimer);
        note = null;
        editorBox.replaceChildren();
        await startNote();
      }
      await loadList();
    },
  });
  updateSelection();
}

document.getElementById('select-notes')?.addEventListener('click', () => setSelecting(!selecting));
document.getElementById('done-selecting')?.addEventListener('click', () => setSelecting(false));
document.getElementById('select-all-notes')?.addEventListener('click', () => { listed.forEach(n => picked.add(n.id)); updateSelection(); loadList(); });
document.getElementById('delete-notes')?.addEventListener('click', () => void deletePicked());

sortBox.value = ['created', 'name'].includes(localStorage.getItem(PRODUCT.key('notesSort'))) ? localStorage.getItem(PRODUCT.key('notesSort')) : 'updated';      // remembered
whenBox.addEventListener('change', () => refreshList());
sortBox.addEventListener('change', () => { localStorage.setItem(PRODUCT.key('notesSort'), sortBox.value); refreshList(); });
picturesChip.addEventListener('click', () => { picturesChip.classList.toggle('on'); refreshList(); });

let searchTimer = null;
searchBox.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { refreshList(true); refreshFound(); }, 250); });

// ---------- opening, creating, deleting ----------

async function startNote() {
  openRequest++;
  await flush();
  note = { id: '', name: '', tags: [], text: '', pinned: false };
  lastEditAt = 0;
  mode = 'write';
  showEditor();
  ui.text.focus({ preventScroll: true });   // never let focusing scroll the page: it would push the top of the editor under the sticky header
  loadList();
}

// What was clicked last is what shows: opening takes a moment, and the person may have chosen something else meanwhile.
async function openNote(id) {
  const request = ++openRequest;                     // also when it is the one shown: that cancels a note still on its way
  if (id === note?.id) return;
  await flush();
  const next = source.open ? await source.open(id, pageParams) : await api('/api/notes/get?id=' + encodeURIComponent(id) + wsAnd);
  if (request !== openRequest) return;
  do await flush(); while (saving);                  // what was typed while it loaded is saved before the editor lets the note go
  if (request !== openRequest) return;
  note = next;
  lastEditAt = Date.parse(note.updatedAt) || 0;      // no date (an old note, a result): treated as a long time ago
  mode = 'preview';              // an existing note opens to read; Edit (or a click on Write) changes it
  showEditor();
  revealOpenNote = true;
  loadList();
}

async function deleteNote() {
  const gone = note;
  clearTimeout(saveTimer);
  if (gone.id) await api('/api/notes/delete', { id: gone.id });
  note = null;
  editorBox.replaceChildren();
  await startNote();
  if (gone.id) showToast('Note deleted.', { actionLabel: 'Undo', onAction: async () => { await api('/api/notes/restore', { id: gone.id }); await openNote(gone.id); } });
}

// ---------- the editor ----------

function showEditor() {
  saved = '';
  ui = {};
  // No visible label: it would make the sticky header tall. The name for assistive tech is aria-label; the placeholder says what an empty title does.
  ui.name = h('input', { value: note.name, autocomplete: 'off', placeholder: 'Title (optional: the first line is used when empty)', oninput: changed });
  ui.name.setAttribute('aria-label', 'Title');
  ui.duplicate = h('span', { class: 'warn-text', hidden: true },
    'Another note has this title. Notes with the same title are hard to tell apart when you search; its folder gets a number (-2, -3 ...) to keep them apart.');
  ui.tags = tagInput(note.tags, knownTags);
  ui.tags.element.querySelector('input').setAttribute('aria-label', 'Tags');
  ui.tags.element.addEventListener('focusout', changed);
  ui.tags.element.addEventListener('click', changed);
  ui.tags.element.addEventListener('keyup', changed);

  ui.text = h('textarea', { class: 'note-text', value: note.text, spellcheck: true, oninput: changed, onkeydown: textKeys, onpaste: pasted, onbeforeinput: beforeTextInput });
  ui.text.addEventListener('input', () => paintFind());
  ui.text.addEventListener('scroll', () => { const layer = editorBox.querySelector('.note-find-layer'); if (layer) layer.scrollTop = ui.text.scrollTop; });
  ui.text.addEventListener('mouseup', () => paintFind());             // the box may have been made taller
  editorBox.ondragover = event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); };
  editorBox.ondrop = dropped;
  ui.preview = h('div', { class: 'note-preview' });
  ui.status = h('span', { class: 'note-status' });
  ui.picker = h('input', { type: 'file', accept: IMAGE_TYPES.join(','), multiple: true, hidden: true, onchange: () => { addImages([...ui.picker.files], true); ui.picker.value = ''; } });
  ui.pin = h('button', { class: 'btn small', type: 'button', onclick: togglePin });
  // what other features offer for a note (features.js): for a saved one
  ui.actions = featureParts('itemAction').map(part => h('button', { class: 'btn small', type: 'button', title: part.title, onclick: () => part.run({ type: 'note', id: note.id, name: note.name }) }, part.text));
  ui.copy = h('button', { class: 'btn small', type: 'button', title: 'Copy the note as Markdown (pictures stay as references)', onclick: () => copyText(noteAsMarkdown(), ui.copy) }, 'Copy as Markdown');
  ui.clean = h('button', { class: 'btn small', type: 'button', title: 'Delete pictures that the text no longer uses', onclick: cleanUpPictures }, 'Clean up pictures');
  ui.toolbar = toolbar();
  ui.full = iconButton('⛶', FULL_ON, toggleFull);
  ui.full.setAttribute('aria-pressed', String(isFull()));
  ui.full.title = isFull() ? FULL_OFF : FULL_ON;
  ui.hint = h('div', { class: 'note-hint', hidden: true },
    h('strong', {}, 'Your first note'),
    h('ul', {},
      h('li', {}, 'Just start typing. The note saves itself: there is no Save button.'),
      h('li', {}, keyName('Paste a screenshot (Ctrl+V) or drop a picture anywhere on the page.')),
      h('li', {}, 'Use the toolbar, or type Markdown: # Heading, - [ ] checklist, **bold**.'),
      h('li', {}, keyName('Alt+N starts a new note, / jumps to search, ⛶ shows only the note.'))));
  ui.write = h('button', { class: 'seg-btn', type: 'button', onclick: () => setMode('write') }, 'Write');
  ui.view = h('button', { class: 'seg-btn', type: 'button', onclick: () => setMode('preview') }, 'Preview');

  editorBox.replaceChildren(
    // One sticky header: Title, Tags and the toolbar stay in view while a long note scrolls.
    h('div', { class: 'note-head' },
      // the line above the title: what a note does not protect on its left, the find box on its right (above Tags, so it is not taken for the title)
      h('div', { class: 'note-line' },
        h('span', { class: 'note-secrets', title: 'Notes and pictures are not stored encrypted.' + (secretPlaces().length ? ` Keep passwords and secrets in ${secretPlaces().join(' or ')}.` : '') },
          source.footer ?? 'Not encrypted: keep secrets out of notes.'),
        findRow()),
      h('div', { class: 'note-top' },
        h('div', { class: 'note-title' }, ui.name),
        ui.tags.element),
      h('div', { class: 'note-bar' }, ui.toolbar, h('span', { class: 'spacer' }), ui.status, h('div', { class: 'seg' }, ui.write, ui.view),
        EMBED ? null : ui.full,
        EMBED ? null : iconButton(drawnIcon('delete'), 'Delete this note (you can undo)', deleteNote, 'danger'))),      // also here, so a long note need not be scrolled to its end
    ui.hint,
    ui.duplicate,                                                                                          // outside the sticky header: a rare warning must not make it jump
    ui.text, ui.preview, ui.picker,
    h('div', { class: 'note-foot' },
      EMBED ? null : ui.pin, EMBED ? null : ui.actions, ui.copy, source.canClean === false ? null : ui.clean));
  setMode(mode);
  showPin();
  saved = snapshot();
  setStatus(note.id ? 'Saved ✔' : '');
}

// ---------- full screen ----------
// Full screen hides the top bar, the left pane and the footer so the note fills the window; the browser's own full screen is asked for
// too, when it allows it (it needs this click and may refuse: the page still works without it). Esc leaves it. The note is the same editor
// all along, so nothing is lost, saved twice or reloaded.
const FULL_ON = 'Full screen: just the note, nothing else (Esc leaves)';
const FULL_OFF = 'Leave full screen (Esc)';
const isFull = () => document.body.classList.contains('notes-full');

function setFull(on) {
  document.body.classList.toggle('notes-full', on);
  if (ui?.full) { ui.full.setAttribute('aria-pressed', String(on)); ui.full.title = on ? FULL_OFF : FULL_ON; ui.full.setAttribute('aria-label', ui.full.title); }
  if (on && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => { /* refused by the browser: the window-filling view still works */ });
  } else if (!on && document.fullscreenElement) {
    document.exitFullscreen().catch(() => { /* already out */ });
  }
}
const toggleFull = () => setFull(!isFull());
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && isFull() && !document.querySelector('dialog[open]')) { event.preventDefault(); setFull(false); }       // an open dialog takes the Esc first
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && isFull()) setFull(false); });   // the browser's own Esc

// The first-time hint: only while there is not a single note yet and the one on screen is still empty. It never shows to someone with
// notes (who opens a blank note every day) and it goes away with the first character.
function updateHint() {
  if (ui?.hint) ui.hint.hidden = !(noNotesAtAll === true && !ui.text.value);
}

function setMode(next) {
  mode = next;
  ui.write.classList.toggle('on', mode === 'write');
  ui.view.classList.toggle('on', mode === 'preview');
  ui.toolbar.hidden = mode !== 'write';
  ui.text.hidden = mode !== 'write';
  ui.preview.hidden = mode !== 'preview';
  editorBox.querySelector('.note-find-layer')?.remove();
  if (mode === 'preview') renderPreview(true); else { ui.text.focus({ preventScroll: true }); selectFirstMatch(); }   // never let focusing scroll the page: it would push the top of the editor under the sticky header
  if (findOpen()) { if (mode === 'write') paintFind(true); ui.findInput.focus(); }
}

function renderPreview(scrollToMatch = false) {
  const text = ui.text.value;
  ui.preview.replaceChildren(text.trim() ? (source.plainPreview?.() ? h('pre', { class: 'plain-docs' }, text) : renderMarkdown(text, { image: noteImage, onCheck: toggleCheck, breaks: !source.wrappedText }))
    : h('p', { class: 'muted' }, source.emptyPreview ?? 'Nothing written yet. Choose Write to start.'));
  for (const block of ui.preview.querySelectorAll('pre:not(.plain-docs)')) {        // every code block gets a one-click Copy
    const copy = h('button', { class: 'copy-code', type: 'button', title: 'Copy this code', onclick: () => copyText(block.textContent, copy) }, 'Copy');
    const wrap = h('div', { class: 'code-wrap' });
    block.replaceWith(wrap);
    wrap.append(block, copy);
  }
  ui.foundFor = findWords().join(' ');
  const words = findWords();
  let hits = markFound(ui.preview, findTerms(text, words));
  if (!hits.length) hits = markFound(ui.preview, words);        // the phrase is in the Markdown but not in the shown text (for example Line **60**): try the words
  if (scrollToMatch && hits.length) hits[0].scrollIntoView({ block: 'center' });      // centred: the sticky header covers the top
  if (findOpen()) paintFind();
}

// ---------- find inside the open note ----------
// A box on the line above the title; Ctrl+Shift+F (⌘⇧F) goes to it, Ctrl+F stays the browser's. Exactly the typed text, ignoring case
// and accents. A text box cannot mark words, so in Write a see-through copy of the text lies over it and carries the marks.
let findAt = 0, findHits = [];
const findOpen = () => !!ui?.findInput?.value;                        // something is being looked for

function findRow() {
  ui.findInput = h('input', { type: 'text', class: 'note-find-input', autocomplete: 'off', spellcheck: false, placeholder: 'Find in this note', oninput: () => { findAt = 0; findChanged(); }, onkeydown: findKeys });
  ui.findInput.setAttribute('aria-label', 'Find in this note');
  ui.findCount = h('span', { class: 'note-find-count', role: 'status' });
  ui.findPrevious = iconButton('↑', 'Previous match (Shift+Enter)', () => stepFind(-1));
  ui.findNext = iconButton('↓', 'Next match (Enter)', () => stepFind(1));
  ui.findPrevious.disabled = ui.findNext.disabled = true;
  ui.find = h('div', { class: 'note-find' }, ui.findInput, ui.findCount, ui.findPrevious, ui.findNext, iconButton('', 'Clear and go back to the text (Esc)', closeFind, 'clear-x'));
  return ui.find;
}

function findKeys(event) {
  if (event.key === 'Enter') stepFind(event.shiftKey ? -1 : 1);
  else if (event.key === 'Escape') closeFind();
  else return;
  event.preventDefault();
  event.stopPropagation();                                           // Esc here does not also leave full screen
}

// The box was typed in, filled or emptied.
function findChanged(move = true) {
  ui.find.classList.toggle('has-text', findOpen());
  if (mode === 'preview') renderPreview();                           // drawn again: with these marks, or with the list search's
  if (findOpen()) return paintFind(move);
  clearFind();
  ui.findCount.textContent = '';
}

function openFind() {
  const chosen = mode === 'write' ? ui.text.value.slice(ui.text.selectionStart, ui.text.selectionEnd) : String(window.getSelection() ?? '');
  if (chosen && chosen.length <= 100 && !chosen.includes('\n')) { ui.findInput.value = chosen; findAt = 0; }
  findChanged();
  ui.findInput.focus();
  ui.findInput.select();
}

function clearFind() {
  editorBox.querySelector('.note-find-layer')?.remove();
  for (const mark of ui.preview.querySelectorAll('mark.find-hit')) { const parent = mark.parentNode; mark.replaceWith(mark.textContent); parent.normalize(); }
  findHits = [];
}

// The copy that lies over the text box in Write: same font, padding and width, so each letter is where the box draws it.
function findLayer(text, spans) {
  const parts = [], marks = [];
  let from = 0;
  for (const [start, end] of spans) {
    const mark = h('mark', {}, text.slice(start, end));
    parts.push(text.slice(from, start), mark);
    marks.push(mark);
    from = end;
  }
  const layer = h('div', { class: 'note-find-layer' }, parts, text.slice(from) + '\n');
  layer.setAttribute('aria-hidden', 'true');
  ui.text.after(layer);
  const style = getComputedStyle(ui.text);
  for (const property of ['font', 'lineHeight', 'letterSpacing', 'padding', 'borderWidth', 'tabSize']) layer.style[property] = style[property];
  const borders = (parseFloat(style.borderLeftWidth) || 0) + (parseFloat(style.borderRightWidth) || 0);
  Object.assign(layer.style, { left: `${ui.text.offsetLeft}px`, top: `${ui.text.offsetTop}px`, width: `${ui.text.clientWidth + borders}px`, height: `${ui.text.offsetHeight}px` });
  layer.scrollTop = ui.text.scrollTop;
  return marks;
}

function paintFind(move = false) {
  if (!findOpen()) return;
  clearFind();
  const sought = ui.findInput.value;
  if (mode === 'write') findHits = findLayer(ui.text.value, findAll(ui.text.value, sought));
  else {
    const walker = document.createTreeWalker(ui.preview, NodeFilter.SHOW_TEXT, { acceptNode: node => node.parentElement.closest('button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const text = node.nodeValue, spans = findAll(text, sought), pieces = [];
      if (!spans.length) continue;
      let from = 0;
      for (const [start, end] of spans) {
        const mark = h('mark', { class: 'search-hit find-hit' }, text.slice(start, end));
        pieces.push(text.slice(from, start), mark);
        findHits.push(mark);
        from = end;
      }
      node.replaceWith(...pieces, text.slice(from));
    }
  }
  showFindAt(move);
}

function showFindAt(move) {
  const total = findHits.length;
  findAt = total ? (findAt + total) % total : 0;
  findHits.forEach((mark, i) => mark.classList.toggle('current', i === findAt));
  ui.findCount.textContent = total ? `${findAt + 1} of ${total}` : ui.findInput.value ? 'No matches' : '';
  ui.findPrevious.disabled = ui.findNext.disabled = !total;
  if (!move || !total) return;
  findHits[findAt].scrollIntoView?.({ block: 'center' });
  const layer = editorBox.querySelector('.note-find-layer');
  if (layer) ui.text.scrollTop = layer.scrollTop;
}
const stepFind = by => { findAt += by; showFindAt(true); };

// Emptying leaves the cursor on the match, selected, ready to be typed over or gone on from.
function closeFind() {
  const at = mode === 'write' ? findAll(ui.text.value, ui.findInput.value)[findAt] : null;
  ui.findInput.value = '';
  findChanged();
  if (mode === 'preview') return;
  ui.text.focus({ preventScroll: true });
  if (at) ui.text.setSelectionRange(at[0], at[1]);
}
window.addEventListener('resize', () => paintFind());
document.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey || event.code !== 'KeyF' || !ui?.find || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  openFind();
});

// ---------- finding the searched words inside the open note ----------
// The words of the search box are marked in Preview (and the preview scrolls to the first); Write selects the first one.
const findWords = () => (EMBED || findOpen() ? [] : searchWords(splitSearch(searchBox.value).text));      // the find row has the marks while it is open

// Wraps every match in a text node of `root` in <mark class="search-hit">. Buttons (a code block's Copy) are left alone. Returns the marks.
function markFound(root, words) {
  if (!words.length) return [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: node => node.parentElement.closest('button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  const marks = [];
  for (const node of nodes) {
    const parts = highlightParts(node.nodeValue, words);
    if (!parts.some(part => part.hit)) continue;
    const pieces = parts.map(part => { if (!part.hit) return part.text; const mark = h('mark', { class: 'search-hit' }, part.text); marks.push(mark); return mark; });
    node.replaceWith(...pieces);
  }
  return marks;
}

// The search changed: bring the open note's marks up to date (only while it is shown in Preview; Write is left alone, the person is typing in the search box).
function refreshFound() {
  if (ui && mode === 'preview' && ui.foundFor !== findWords().join(' ')) renderPreview(true);
}

// Write mode: select the first match so it shows in the text box (a text box cannot mark words). The box is scrolled to it.
function selectFirstMatch() {
  const found = foundSpans(ui.text.value, findTerms(ui.text.value, findWords())).sort((a, b) => a[0] - b[0])[0];
  if (!found) return;
  ui.text.focus({ preventScroll: true });
  ui.text.setSelectionRange(found[0], found[1]);
  const mirror = h('div', { class: 'note-mirror' });
  const style = getComputedStyle(ui.text);
  for (const property of ['font', 'lineHeight', 'letterSpacing', 'padding', 'border', 'boxSizing', 'whiteSpace', 'overflowWrap', 'width', 'tabSize']) mirror.style[property] = style[property];
  mirror.style.position = 'absolute'; mirror.style.visibility = 'hidden'; mirror.style.left = '-9999px';
  const marker = h('span', {}, '.');
  mirror.append(ui.text.value.slice(0, found[0]), marker);
  document.body.append(mirror);
  const y = marker.offsetTop;
  mirror.remove();
  ui.text.scrollTop = Math.max(0, y - ui.text.clientHeight / 3);
}

function showPin() {
  ui.pin.replaceChildren(...pinLabelParts(note.pinned));
  ui.pin.classList.toggle('on', !!note.pinned);
  ui.actions?.forEach(button => { button.disabled = !note.id; });
  ui.pin.disabled = !note.id;                                  // a note that is not saved yet has nothing to pin
}

// pinned from Search everything: the list, and the open note's own button, say the same
if (!EMBED) onPinned(({ url, pinned }) => {
  if (note?.id && url === `/notes.html?note=${note.id}`) { note.pinned = pinned; showPin(); }
  return loadList();
});

async function togglePin() {
  try {
    await api('/api/notes/pin', { id: note.id, pinned: !note.pinned });
    note.pinned = !note.pinned;
    showPin();
    loadList();
  } catch (error) { showToast(error.message); }
}

// The text as Markdown for another app: the title (when there is one) as a heading, then the text.
function noteAsMarkdown() {
  const title = ui.name.value.trim(), text = ui.text.value;
  return title && !/^#\s/.test(text) ? `# ${title}\n\n${text}` : text;
}

const sizeText = bytes => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

// Deletes the pictures the text no longer uses. Saves first, asks how many, and only then deletes (it cannot be undone).
async function cleanUpPictures() {
  try {
    await flush();
    if (!note.id) return showToast('This note has no pictures.');
    const request = { id: note.id, text: ui.text.value };
    const unused = await api('/api/notes/cleanup' + wsFirst, request);
    if (!unused.count) return showToast('Nothing to clean up: every picture is used in the text.');
    if (!await askYesNo(`Delete ${unused.count} picture${unused.count === 1 ? '' : 's'} that this note no longer uses (${sizeText(unused.bytes)})?\n\nThis cannot be undone.`, { title: 'Clean up pictures', okLabel: 'Delete', danger: true })) return;
    await api('/api/notes/cleanup' + wsFirst, { ...request, apply: true });
    showToast(`Deleted ${unused.count} unused picture${unused.count === 1 ? '' : 's'}.`);
  } catch (error) { showToast(error.message); }
}

// A box ticked in the preview changes that line of the text, and the note saves as usual.
function toggleCheck(line, checked) {
  const lines = ui.text.value.split('\n');
  lines[line] = lines[line].replace(/\[[ xX]\]/, checked ? '[x]' : '[ ]');
  ui.text.value = lines.join('\n');
  changed();
}

// A picture of this note: fetched with the token, shown from a blob URL. Click opens it full size in a new tab.
function noteImage(src, alt) {
  const file = /^images\/([\w.-]+)$/.exec(src)?.[1];
  if (!file || !note.id) return null;                         // not ours: shown as [alt]
  const image = h('img', { class: 'note-img', alt: alt || 'picture', title: 'Click to open full size' });
  if (source.inlineImage) {                                   // a result keeps its pictures inside itself
    const uri = source.inlineImage(file);
    if (!uri) return null;
    image.src = uri;
    image.onclick = () => openPicture(uri);
    return image;
  }
  imageUrl(note.id, file).then(url => { image.src = url; image.onclick = () => openPicture(url); },
    () => image.replaceWith(h('em', { class: 'error-text' }, `[picture ${file} could not be loaded]`)));
  return image;
}

function imageUrl(id, file) {
  const key = `${id}/${file}`;
  if (!imageUrls.has(key)) {
    imageUrls.set(key, fetch(`/api/notes/image?id=${encodeURIComponent(id)}&file=${encodeURIComponent(file)}${wsAnd}`, { headers: { 'X-Auth-Token': token } })
      .then(response => { if (!response.ok) throw new Error('missing'); return response.blob(); })
      .then(blob => URL.createObjectURL(blob))
      .catch(error => { imageUrls.delete(key); throw error; }));
  }
  return imageUrls.get(key);
}

// ---------- saving ----------

const snapshot = () => JSON.stringify([ui.name.value.trim(), ui.tags.chosen(), ui.text.value]);

function changed() {
  if (!ui) return;
  updateHint();
  if (snapshot() === saved) return;
  setStatus('Typing…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, AUTOSAVE_MS);
}

function setStatus(text, isError = false) {
  ui.status.textContent = text;
  ui.status.dataset.state = !text ? 'none' : isError ? 'error' : text.startsWith('Saved') ? 'saved' : 'busy';      // colours: see .note-status
}

// Saves now. Only one save runs at a time; a change made meanwhile is saved right after. `force` also creates an
// empty new note (needed before the first picture, which needs a folder to go in).
async function save(force = false) {
  clearTimeout(saveTimer);
  if (!ui) return;
  if (source.saveAll) return source.saveAll(editorFacade, pageParams);
  if (saving) { saveAgain = true; return saving; }
  const current = snapshot();
  if (current === saved && !(force && !note.id)) { if (note?.id) setStatus('Saved ✔'); return; }      // changed back to what is saved: nothing to send, but do not stay on "Typing…"
  if (!note.id && !force && ui.name.value.trim() === '' && ui.text.value.trim() === '') return;      // nothing worth keeping yet

  const [name, tags, text] = JSON.parse(current);
  setStatus('Saving…');
  saving = (source.save ? source.save(pageParams, { name, tags, text }) : api('/api/notes' + wsFirst, { id: note.id, name, tags, text }))
    .then(result => {
      const first = !note.id;
      Object.assign(note, { id: result.id, name, tags, text });
      ui.duplicate.hidden = !result.duplicate;
      showPin();
      saved = current;
      setStatus(snapshot() === saved ? 'Saved ✔' : 'Typing…');          // changed while this save was on its way: the next one is due
      if (window.parent !== window) window.parent.postMessage({ type: `${PRODUCT.slug}-note-saved`, noteId: note.id }, window.location.origin);      // the page that shows this one refreshes its list
      loadList();
      if (first) api('/api/tags').then(t => { knownTags = t; }).catch(() => {});
    })
    .catch(error => setStatus(`Not saved: ${error.message}`, true));
  await saving;
  saving = null;
  if (saveAgain) { saveAgain = false; await save(); }
}

const flush = () => { ui?.tags.getTags(); return save(); };      // leaving the note: a tag still in the box counts

// For the page around the frame: '' when everything is saved, otherwise why it is not.
window.appSaveProblem = () => (ui && snapshot() !== saved ? ui.status.textContent.replace(/^Not saved: /, '') || 'it could not be saved' : '');

// What a source that saves in its own way (saveAll) may use of the editor.
const editorFacade = {
  ready: () => Boolean(ui), saving: () => saving, saveAgain: () => { saveAgain = true; }, snapshot: () => snapshot(), saved: () => saved, text: () => ui.text.value,
  setStatus: (text, isError) => setStatus(text, isError), markSaved: current => { saved = current; }, save: () => save(),
  // the text of the file as it is now: shown, and taken as saved
  show(text) { ui.text.value = text; saved = snapshot(); if (mode === 'preview') renderPreview(); setStatus('Saved ✔'); },
  // one save at a time: a change made meanwhile is saved right after
  async track(promise) { saving = promise; await saving; saving = null; if (saveAgain) { saveAgain = false; await save(); } },
};
source.init?.(editorFacade, pageParams);

window.addEventListener('beforeunload', event => {
  if (ui && (saving || snapshot() !== saved)) { save(); event.preventDefault(); }       // the browser asks before leaving
});

// ---------- pictures ----------

// A web address pasted over selected text makes that text a link.
function pasted(event) {
  const box = ui.text, url = event.clipboardData.getData('text/plain').trim();
  if (box.selectionStart === box.selectionEnd || !/^(https?:\/\/|www\.)\S+$/i.test(url)) return;
  if (box.value.slice(0, box.selectionStart).endsWith('](')) return;      // the address of a link is selected (the Link button): just fill it in
  event.preventDefault();
  const { selectionStart: a, selectionEnd: b } = box;
  replaceRange(a, b, `[${box.value.slice(a, b)}](${url})`);
}

// A picture pasted anywhere on the page goes into the open note: at the cursor when the person is typing in the text,
// otherwise at the end of the note.
document.addEventListener('paste', event => {
  if (!ui || document.querySelector('dialog[open]')) return;
  const items = [...event.clipboardData.items];
  const files = items.filter(i => i.kind === 'file' && IMAGE_TYPES.includes(i.type)).map(i => i.getAsFile());
  // Text copied from a spreadsheet or web page can bring a picture too: the text is what the person wants then.
  if (!files.length || items.some(i => i.type === 'text/plain')) return;
  event.preventDefault();
  addImages(files, event.target === ui.text);
});

function dropped(event) {
  const files = [...event.dataTransfer.files].filter(f => IMAGE_TYPES.includes(f.type));
  if (!files.length) return;
  event.preventDefault();
  addImages(files, event.target === ui.text);
}

// The picture goes into the note's own folder; the answer says what it is called there.
async function uploadNotePicture(forNote, file) {
  const response = await fetch('/api/notes/image?id=' + encodeURIComponent(forNote.id) + wsAnd, { method: 'POST', headers: { 'X-Auth-Token': token, 'Content-Type': file.type }, body: file });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result;
}

async function addImages(files, atCursor = true) {
  if (source.pictures === false) return showToast(source.noPicturesMessage ?? 'Pictures cannot be added here.');
  const note0 = note;
  setStatus('Adding picture…');
  try {
    await save(true);                                          // the note needs its folder first
    for (const file of files) {
      const result = source.upload ? await source.upload(pageParams, file) : await uploadNotePicture(note0, file);
      if (note !== note0) return;                              // the person moved to another note meanwhile
      if (!atCursor) ui.text.setSelectionRange(ui.text.value.length, ui.text.value.length);
      insertText(`![screenshot](images/${result.file})\n`, { onOwnLine: true });
    }
    if (mode === 'preview') renderPreview();
    setStatus('Picture added');
  } catch (error) { setStatus(error.message, true); showToast(error.message); }
}

// ---------- the text box: toolbar, shortcuts, lists ----------

// Replace a part of the text the way typing would, so Ctrl/Cmd+Z undoes it.
function replaceRange(start, end, text, selectFrom = start + text.length, selectTo = selectFrom) {
  const box = ui.text;
  box.focus();
  box.setSelectionRange(start, end);
  programmatic = true;
  try {
    if (!document.execCommand?.('insertText', false, text)) { box.setRangeText(text, start, end, 'end'); changed(); }
  } finally { programmatic = false; }
  box.setSelectionRange(selectFrom, selectTo);
}

// ---------- timestamps ----------

// "---", then the date and time in this computer's time zone in bold, then an empty line for the new text. The empty line
// before "---" matters: directly under a line of text, "---" would turn that line into a heading.
function stampBlock(text) {
  const when = new Date().toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  if (text.trim() === '') return `**${when}**\n\n`;           // an empty note: no divider above the first line
  const lead = text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n';
  return `${lead}---\n**${when}**\n\n`;
}

// Puts the stamp at the end of the text (where the next typing goes) as an ordinary edit, so Ctrl/Cmd+Z takes it away.
function addStamp() {
  const box = ui.text, end = box.value.length;
  replaceRange(end, end, stampBlock(box.value));
  lastEditAt = Date.now();
  box.scrollTop = box.scrollHeight;
}

// Runs before the browser applies typing, pasting or deleting. Only typed or pasted text at the end, after a pause, adds a stamp.
// Any edit (also in the middle) counts as activity, so the pause is measured from the last edit of any kind.
function beforeTextInput(event) {
  if (programmatic) return;
  const box = ui.text, now = Date.now(), paused = now - lastEditAt >= stampPauseMs;
  lastEditAt = now;
  if (!stampAuto || !paused || !['insertText', 'insertFromPaste'].includes(event.inputType)) return;
  if (box.selectionStart !== box.selectionEnd || box.selectionStart < box.value.trimEnd().length) return;      // not at the end
  box.setSelectionRange(box.value.length, box.value.length);       // after trailing blank space, so the stamp follows it
  addStamp();
  lastEditAt = now;
}

// A format chosen at the end of the note after a pause starts a new entry, as typing there would, so the date goes in FIRST:
// added by the typing that follows, it would push the text out of the heading or list. A line that already has words is only
// being formatted (wholeLine: headings and lists), and so is a selection: neither gets a date.
function stampFirst({ wholeLine = false } = {}) {
  const box = ui.text, at = box.selectionStart, now = Date.now(), paused = now - lastEditAt >= stampPauseMs;
  lastEditAt = now;
  if (!stampAuto || !paused || at !== box.selectionEnd || at < box.value.trimEnd().length) return;
  if (wholeLine && box.value.slice(box.value.lastIndexOf('\n', at - 1) + 1, at).trim() !== '') return;
  box.setSelectionRange(box.value.length, box.value.length);
  addStamp();
}

function insertText(text, { onOwnLine = false } = {}) {
  const box = ui.text, at = box.selectionEnd, before = box.value.slice(0, at);
  const lead = onOwnLine && before !== '' && !before.endsWith('\n') ? '\n' : '';
  replaceRange(box.selectionStart, at, lead + text);
}

// **bold**, *italic*, ... around the selection; used again on the same selection it takes the marks off.
function wrap(open, close = open, sample = 'text') {
  stampFirst();
  const box = ui.text, { selectionStart: a, selectionEnd: b, value } = box;
  const chosen = value.slice(a, b);
  if (chosen.startsWith(open) && chosen.endsWith(close) && chosen.length >= open.length + close.length) {
    const inner = chosen.slice(open.length, chosen.length - close.length);
    return replaceRange(a, b, inner, a, a + inner.length);
  }
  if (value.slice(a - open.length, a) === open && value.slice(b, b + close.length) === close)
    return replaceRange(a - open.length, b + close.length, chosen, a - open.length, a - open.length + chosen.length);
  const inner = chosen || sample;
  replaceRange(a, b, open + inner + close, a + open.length, a + open.length + inner.length);
}

// A prefix on every selected line (headings, lists). It replaces another prefix of the same family; used again, it removes it.
function linePrefix(prefix, family) {
  stampFirst({ wholeLine: true });
  const box = ui.text, { value } = box;
  const start = value.lastIndexOf('\n', box.selectionStart - 1) + 1;
  let end = value.indexOf('\n', box.selectionEnd);
  if (end < 0) end = value.length;
  const lines = value.slice(start, end).split('\n');
  const all = lines.every(line => line.startsWith(prefix));
  const result = lines.map((line, i) => {
    const plain = line.replace(family, '');
    return all ? plain : (prefix === '1. ' ? `${i + 1}. ` : prefix) + plain;
  }).join('\n');
  // The cursor (or selection) stays on the same words: selecting the changed lines would make the next key press overwrite them.
  const { selectionStart: a, selectionEnd: b } = box;
  const firstMoved = result.split('\n')[0].length - lines[0].length, allMoved = result.length - (end - start);
  const from = Math.max(start, a + firstMoved);
  const to = a === b ? from : Math.max(from, b + (lines.length > 1 ? allMoved : firstMoved));
  replaceRange(start, end, result, from, to);
}

const HEADING = /^#{1,6}\s+/, BULLET = /^[-*+]\s+(\[[ xX]\]\s+)?/, NUMBER = /^\d+[.)]\s+/, TASK_OR_BULLET = /^[-*+]\s+(\[[ xX]\]\s+)?/;

function codeBlock() {
  stampFirst();
  const box = ui.text, { selectionStart: a, selectionEnd: b, value } = box;
  const chosen = value.slice(a, b) || 'code';
  const lead = a > 0 && value[a - 1] !== '\n' ? '\n' : '';
  replaceRange(a, b, `${lead}\`\`\`\n${chosen}\n\`\`\`\n`, a + lead.length + 4, a + lead.length + 4 + chosen.length);
}

function insertLink() {
  stampFirst();
  const box = ui.text, { selectionStart: a, selectionEnd: b, value } = box;
  const label = value.slice(a, b) || 'link text';
  const url = /^https?:\/\//i.test(label) ? label : 'https://';
  const text = /^https?:\/\//i.test(label) ? `[link](${label})` : `[${label}](https://)`;
  const urlStart = a + text.length - (url.length + 1);
  replaceRange(a, b, text, urlStart, urlStart + url.length);
}

// Small icons drawn as SVG so they look the same on Windows, macOS and Linux (emoji do not). They are drawn on a 20 x 20
// grid with every line on a whole pixel and shown at exactly 20 px, so they stay sharp. [path, line width] pairs; they use the button's colour.
const DIGITS = { 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['###', '..#', '###', '#..', '###'], 3: ['###', '..#', '###', '..#', '###'] };
const digitPixels = (digit, top) => DIGITS[digit].flatMap((row, y) => [...row].flatMap((on, x) => on === '#' ? [`M${2 + x} ${top + y + 0.5}h1`] : [])).join('');
const ICONS = {
  bullets: [['M3 5h2M3 10h2M3 15h2', 2], ['M8 5h9M8 10h9M8 15h9', 2]],
  numbers: [[digitPixels(1, 1) + digitPixels(2, 7) + digitPixels(3, 13), 1], ['M8 4h9M8 10h9M8 16h9', 2]],
  checklist: [['M3 3h5v5h-5zM3 12h5v5h-5z', 2], ['M4 5.5l1.5 1.5l3-3.5', 1], ['M12 5h6M12 14h6', 2]],
  link: [['M8.5 11.5l3-3', 2], ['M9 6l2-2a3.5 3.5 0 0 1 5 5l-2 2M11 14l-2 2a3.5 3.5 0 0 1-5-5l2-2', 2]],
  picture: [['M2 3h16v14h-16z', 2], ['M5 6h2', 2], ['M3 15l4-4l3 3l2-2l5 5', 1.5]],
  clock: [['M10 2a8 8 0 1 0 0 16a8 8 0 1 0 0-16', 2], ['M10 5v5l3 2', 2]],
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('class', 'tb-icon');
  svg.setAttribute('aria-hidden', 'true');
  for (const [d, width] of ICONS[name]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    path.setAttribute('stroke-width', width);
    svg.append(path);
  }
  return svg;
}

function toolbar() {
  const button = (label, title, run, extra = '') => {
    const element = h('button', { class: 'tb-btn ' + extra, type: 'button', title, onmousedown: e => e.preventDefault(), onclick: run }, label);
    element.setAttribute('aria-label', title);      // h() sets properties, which would not give the button its name
    return element;
  };
  return h('div', { class: 'note-tools' },
    button('H1', 'Heading 1', () => linePrefix('# ', HEADING)),
    button('H2', 'Heading 2', () => linePrefix('## ', HEADING)),
    button('H3', 'Heading 3', () => linePrefix('### ', HEADING)),
    h('span', { class: 'tb-sep' }),
    button('B', keyName('Bold (Ctrl+B)'), () => wrap('**'), 'bold'),
    button('I', keyName('Italic (Ctrl+I)'), () => wrap('*'), 'italic'),
    button('S', 'Strikethrough', () => wrap('~~'), 'strike'),
    button('▮', 'Highlight', () => wrap('==', '==', 'text'), 'mark-btn'),
    button('</>', 'Inline code', () => wrap('`', '`', 'code')),
    button('{ }', 'Code block', codeBlock),
    h('span', { class: 'tb-sep' }),
    button(icon('bullets'), 'Bulleted list', () => linePrefix('- ', BULLET)),
    button(icon('numbers'), 'Numbered list', () => linePrefix('1. ', NUMBER)),
    button(icon('checklist'), 'Checklist', () => linePrefix('- [ ] ', TASK_OR_BULLET)),
    button(icon('link'), keyName('Link (Ctrl+K)'), insertLink),
    source.pictures === false ? null : [h('span', { class: 'tb-sep' }),
      button(icon('picture'), 'Add a picture (or just paste or drop one anywhere on this page)', () => ui.picker.click()),      // icon only: the toolbar fits on one row
      button(icon('clock'), 'Add a divider and the current date and time at the end of the note', addStamp)]);
}

function textKeys(event) {
  const box = ui.text, command = event.ctrlKey || event.metaKey;
  if (command && !event.altKey && !event.shiftKey) {
    const run = { b: () => wrap('**'), i: () => wrap('*'), k: insertLink, s: () => save() }[event.key.toLowerCase()];
    if (run) { event.preventDefault(); run(); }
    return;
  }
  // Enter inside a list starts the next item; Enter on an empty item ends the list.
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || box.selectionStart !== box.selectionEnd) return;
  const at = box.selectionStart;
  const lineStart = box.value.lastIndexOf('\n', at - 1) + 1;
  const item = /^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)([.)]) )(.*)$/.exec(box.value.slice(lineStart, at));
  if (!item) return;
  event.preventDefault();
  if (item[5].trim() === '') {
    replaceRange(lineStart, at, '');                          // empty item: remove its marker
    return;
  }
  const next = item[3] ? `${Number(item[3]) + 1}${item[4]} ` : item[2].replace(/\[[xX]\]/, '[ ]');
  replaceRange(at, at, `\n${item[1]}${next}`);
}

// ---------- start ----------

document.getElementById('new-button').addEventListener('click', startNote);

// Keyboard (lists.js searchShortcuts): / = search, Alt+N = new note, Esc in the search box clears it. In the search box Down goes into the list;
// in the list Up / Down move through it.
// Ctrl+S (⌘S) saves from anywhere in the editor, not only from the text: elsewhere the browser would offer to save the web page.
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 's') return;
  event.preventDefault();
  void save();
});
if (!EMBED) searchShortcuts(searchBox, { onNew: () => { setFull(false); startNote(); }, beforeFocus: () => setFull(false) });      // the left pane is hidden in full screen: come back to the whole page
arrowList(searchBox, listBox, '.note-item');
const fileAsBase64 = file => new Promise((resolve, reject) => {         // a picture added to a result: shown at once from its own bytes
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});
window.appFlush = flush;           // the page that shows this one saves a pending edit through this before it shows something else
(async () => {
  knownTags = await api('/api/tags').catch(() => []);
  const info = await api('/api/info').catch(() => ({}));            // the timestamp switch and pause (the settings file of this computer)
  if (info.noteTimestamps === false || source.autoStamps === false) stampAuto = false;      // a saved result is a record: no automatic stamps
  if (info.noteTimestampPauseMinutes > 0) stampPauseMs = info.noteTimestampPauseMinutes * 60 * 1000;
  const startId = source.startId?.(pageParams) || pageParams.get('note');
  if (EMBED && startId) {
    try {
      await openNote(startId);
      if (pageParams.get('mode') === 'write') setMode('write');      // only when asked for (a new note, or Edit): it opens to READ otherwise
    } catch (error) { editorBox.replaceChildren(h('p', { class: 'error-text' }, `Could not open ${source.what ?? 'this note'}: ${error.message}`)); }
    return;
  }
  // from Home or the search: ?note=<id> opens that note, ?new=1 (or nothing) an empty one
  const asked = EMBED ? null : takeQuery('note');
  takeQuery('new');
  if (asked) {
    onlyOne = onlyOneView(listBox, () => refreshList(), { id: asked, search: searchBox, nameOf: n => n.name || 'Untitled' });
    try { await openNote(asked); return; }
    catch (error) { showError(`Could not open that note: ${error.message}`); }
  }
  await startNote();
})();
