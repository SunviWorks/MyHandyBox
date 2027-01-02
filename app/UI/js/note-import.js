// MyHandyBox - developed by Aseem Sharma
// Quick Notes: import existing Markdown files. Needs the shared files (common.js ...) and notes.js (api, token, loadList, openNote, showToast).
//
//   "Import .md files"  pick one or more files (pick pictures with them and they are matched by name)
//   "Import folder"     pick a folder: every .md / .markdown file in it (and below) becomes a note, and the pictures they refer to
//                       are found by their path inside the folder and added to the note
//   drag and drop       files or a folder dropped on the page do the same
//
// Each file becomes an ordinary note (made through the same /api/notes calls as typing one), tagged "imported", with a title:
//   1. title: in the front matter, else 2. the first "# Heading", else 3. the file name. The text is kept exactly as it was, except
// that picture references now point at the copies saved inside the note. Pictures are checked by the server like every picture
// (PNG, JPEG, GIF, WebP; 15 MB each). An SVG file is never stored (it can carry scripts): it is drawn here and saved as a PNG
// instead (see svgToPng). An SVG embedded in the text, as a "data:" picture or as <svg> markup, stays where it is: Preview draws
// it as it is. Web addresses are left alone (a note never loads anything from the internet).
// It is a COPY: changing the file later does not change the note.

const IMPORT_TAG = 'imported';
const IMPORT_MAX_TEXT = 1_000_000;                 // what a note can hold (NoteStore.MaxTextChars)
const IMPORT_MAX_PICTURE = 15 * 1024 * 1024;       // NoteStore.MaxImageBytes
const IMPORT_MAX_PICTURES = 300;                   // per import, so a huge folder cannot freeze the page
const IMPORT_MAX_BYTES = 150 * 1024 * 1024;
const PICTURE_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const isMarkdownName = name => /\.(md|markdown)$/i.test(name);
const extensionOf = name => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? '').toLowerCase();

// ---------- paths ----------
function cleanPath(path) {                         // "a/./b/../c.png" -> "a/c.png"
  const parts = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop(); else parts.push(part);
  }
  return parts.join('/');
}
const folderOf = path => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const baseName = path => path.slice(path.lastIndexOf('/') + 1);

// ---------- title ----------
function titleFor(text, fileName) {
  const front = /^﻿?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(\r?\n|$)/.exec(text);
  if (front) {
    const named = /^title:[ \t]*(.+)$/mi.exec(front[1]);
    if (named) { const t = named[1].trim().replace(/^(["'])(.*)\1$/, '$2').trim(); if (t) return t.slice(0, 200); }
  }
  const heading = /^#[ \t]+(.*)$/m.exec(front ? text.slice(front[0].length) : text);
  const named = heading ? headingText(heading[1]).trim() : '';
  if (named) return named.slice(0, 200);
  return (baseName(fileName).replace(/\.[^.]*$/, '').replace(/[-_]+/g, ' ').trim() || 'Imported note').slice(0, 200);
}

// ---------- pictures in the text ----------
// Both stop at the next opening of their own kind (see markdown.js: a file full of unclosed ones must not be read for ever).
const MARKDOWN_PICTURE = /!\[([^\[\]]*(?:\[[^\[\]]*\][^\[\]]*)*)\]\(\s*(<[^<>]*>|[^()\s<][^()\s]*(?:\([^()\s]*\)[^()\s]*)*)((?:\s+(?:"[^"]*"|'[^']*'))?)\s*\)/g;
const HTML_PICTURE = /<img\b[^<>]*?\bsrc\s*=\s*["']([^"']+)["'][^<>]*>/gi;

// Runs `change` on the text OUTSIDE fenced code blocks only (code samples must stay as they are).
function outsideCode(text, change) {
  let inFence = false;
  return text.split('\n').map(line => {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; return line; }
    return inFence ? line : change(line);
  }).join('\n');
}

function picturesIn(text) {                        // every distinct reference, as written
  const found = new Set();
  outsideCode(text, line => {
    for (const m of line.matchAll(MARKDOWN_PICTURE)) found.add(m[2]);
    for (const m of line.matchAll(HTML_PICTURE)) found.add(m[1]);
    return line;
  });
  return [...found];
}

function rewritePictures(text, names) {            // names: reference -> "images/<file>" (missing = leave as it was)
  return outsideCode(text, line => line
    .replace(MARKDOWN_PICTURE, (all, alt, ref, title) => (names.has(ref) ? `![${alt}](${names.get(ref)}${title})` : all))
    .replace(HTML_PICTURE, (all, ref) => (names.has(ref) ? `![](${names.get(ref)})` : all)));
}

// ---------- reading what the person gave us ----------
// Every source becomes { file, path }: path is where it sits inside the picked folder ("docs/a.md"), or just its name.
const fromFileList = list => [...list].map(file => ({ file, path: (file.webkitRelativePath || file.name).replace(/\\/g, '/') }));

async function readDropped(dataTransfer) {
  const entries = [...(dataTransfer.items ?? [])].map(item => item.webkitGetAsEntry?.()).filter(Boolean);   // taken now: they expire after the first await
  if (entries.length === 0) return fromFileList(dataTransfer.files);
  const found = [];
  async function walk(entry, prefix) {
    if (entry.isFile) { found.push({ file: await new Promise((ok, no) => entry.file(ok, no)), path: prefix + entry.name }); return; }
    const reader = entry.createReader();
    for (;;) {
      const batch = await new Promise((ok, no) => reader.readEntries(ok, no));
      if (batch.length === 0) break;
      for (const child of batch) await walk(child, `${prefix}${entry.name}/`);
    }
  }
  for (const entry of entries) await walk(entry, '');
  return found;
}

// ---------- the import ----------
// The pictures among the given files, ready to be looked up: by their path inside the picked folder, or (when that fails) by name.
function indexPictures(sources) {
  const pictureFiles = new Map(), byName = new Map();                     // path -> file, name -> [files]
  for (const s of sources) {
    if (!extensionOf(s.path) || isMarkdownName(s.path)) continue;
    pictureFiles.set(cleanPath(s.path).toLowerCase(), s.file);
    const key = baseName(s.path).toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), s.file]);
  }
  return { pictureFiles, byName };
}

// What one import run shares between its notes (and with "Add the missing pictures" afterwards): the limits already used, and
// the SVG files already drawn (the same SVG used in two notes is drawn once).
const newImportSession = () => ({ budget: { pictures: 0, bytes: 0 }, converted: new Map() });

// Saves the pictures that `references` point at into the note and points the note's text at the saved copies. `note` is
// { id, title, path (of the document), text (as saved now), missing }. A reference that is not among the files stays as it was
// written and is listed in note.missing (so a later "Add the missing pictures" can try again). Returns what happened.
async function addPictures(note, references, index, session) {
  const report = { added: 0, svg: 0, missing: [], skipped: [] };
  const names = new Map();
  const uploaded = new Map();                                             // the same picture used twice (even spelled differently) is saved once
  for (const reference of references) {
    let picture = pictureFor(reference, note.path, index.pictureFiles, index.byName);
    if (picture.remote) continue;
    if (picture.embedded) { if (/^[^()\s]+$/.test(reference)) names.set(reference, reference); continue; }    // an <img> becomes ![](...)
    if (!picture.blob) { report.missing.push(reference); continue; }
    if (picture.blob.size > IMPORT_MAX_PICTURE) { report.skipped.push(`${referenceName(reference)} (over 15 MB)`); continue; }
    if (picture.type === 'svg') {                                         // saved as a PNG: from here on it is an ordinary picture
      try {
        if (!session.converted.has(picture.blob)) session.converted.set(picture.blob, await svgToPng(picture.blob));
        picture = { blob: session.converted.get(picture.blob), type: 'png', wasSvg: true };
      } catch (error) { report.skipped.push(`${referenceName(reference)} (SVG could not be converted to PNG: ${error.message})`); continue; }
    }
    if (!PICTURE_TYPES[picture.type]) { report.skipped.push(`${referenceName(reference)} (${picture.type.toUpperCase() || 'unknown type'} is not accepted)`); continue; }
    if (session.budget.pictures >= IMPORT_MAX_PICTURES || session.budget.bytes + picture.blob.size > IMPORT_MAX_BYTES) { report.skipped.push(`${referenceName(reference)} (import limit reached)`); continue; }
    if (uploaded.has(picture.blob)) { names.set(reference, uploaded.get(picture.blob)); continue; }
    try {
      const saved = await uploadPicture(note.id, picture.blob, PICTURE_TYPES[picture.type]);
      names.set(reference, `images/${saved}`);
      uploaded.set(picture.blob, `images/${saved}`);
      session.budget.pictures++; session.budget.bytes += picture.blob.size; report.added++;
      if (picture.wasSvg) report.svg++;
    } catch (error) { report.skipped.push(`${referenceName(reference)} (${error.message})`); }
  }
  if (names.size) {
    note.text = rewritePictures(note.text, names);
    await api('/api/notes', { id: note.id, name: note.title, tags: [IMPORT_TAG], text: note.text });
  }
  note.missing = report.missing;
  return report;
}

// An embedded picture has no name worth printing (its address is the whole picture).
const referenceName = reference => (reference.startsWith('data:') ? 'an embedded picture' : reference);
const picturesSummary = report => report.added ? ` · ${report.added} picture${report.added === 1 ? '' : 's'}${report.svg ? ` (${report.svg} SVG saved as PNG, for safety)` : ''}` : '';
function logProblems(log, report) {
  if (report.missing.length) log('warn', `   not found: ${report.missing.map(referenceName).join(', ')}`);
  if (report.skipped.length) log('warn', `   skipped: ${report.skipped.join(', ')}`);
}

async function importMarkdown(sources, log, session = newImportSession()) {
  const top = sources.filter(s => !s.path.includes('/'));                 // picked one by one (not from inside a folder)
  const documents = sources.filter(s => isMarkdownName(s.path) || (top.includes(s) && /\.txt$/i.test(s.path)));
  const index = indexPictures(sources);
  if (documents.length === 0) { log('warn', 'No .md files were found.'); return []; }
  documents.sort((a, b) => a.path.localeCompare(b.path));

  const made = [];
  for (const { file, path } of documents) {
    const name = baseName(path);
    try {
      const text = await file.text();
      if (text.length > IMPORT_MAX_TEXT) { log('bad', `${name}: too long for a note (more than ${IMPORT_MAX_TEXT.toLocaleString()} characters). Skipped.`); continue; }
      const title = titleFor(text, name);
      const created = await api('/api/notes', { id: '', name: title, tags: [IMPORT_TAG], text });
      const note = { id: created.id, title, path, text, missing: [] };
      const report = await addPictures(note, picturesIn(text), index, session);
      made.push(note);
      log(created.duplicate ? 'warn' : 'ok', `✔ ${title}${created.duplicate ? ' (another note already has this title)' : ''}${picturesSummary(report)}`);
      logProblems(log, report);
    } catch (error) { log('bad', `${name}: ${error.message}`); }
  }
  return made;
}

// The file names (no folders) of the pictures the notes still lack, each once, as written in the documents.
function missingFileNames(made) {
  const names = made.flatMap(note => note.missing).filter(reference => !reference.startsWith('data:')).map(reference => {
    let ref = reference.trim().replace(/^<|>$/g, '').split('#')[0].split('?')[0];
    try { ref = decodeURIComponent(ref); } catch { /* not encoded: use as it is */ }
    return baseName(ref);
  });
  return [...new Set(names)].filter(Boolean);
}

// "Add the missing pictures": the person picked picture files; they are matched (by path when it can be known, else by name) with
// what the notes just imported could not find, and added to those notes.
async function addMissingPictures(made, sources, session, log) {
  const index = indexPictures(sources);
  for (const note of made.filter(n => n.missing.length)) {
    try {
      const report = await addPictures(note, note.missing, index, session);
      if (report.added) log('ok', `✔ ${note.title}${picturesSummary(report)}`);
      else if (!report.skipped.length) log('warn', `${note.title}: none of the chosen files matched`);
      logProblems(log, report);
    } catch (error) { log('bad', `${note.title}: ${error.message}`); }
  }
}

// Where a reference points: { remote } for a web address, { embedded } for an SVG written into the address itself, { blob, type }
// for a picture we have, {} when we do not have it.
function pictureFor(reference, documentPath, pictureFiles, byName) {
  let ref = reference.trim().replace(/^<|>$/g, '');
  if (/^data:image\/svg\+xml[;,]/i.test(ref)) return { embedded: true };
  if (/^data:image\//i.test(ref)) {
    try { const blob = fromDataAddress(ref); return { blob, type: blob.type.split('/')[1] }; }
    catch { return {}; }                                                       // not really a picture: reported as missing
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//')) return { remote: true };       // https://..., file:, mailto: ...
  ref = ref.split('#')[0].split('?')[0];
  try { ref = decodeURIComponent(ref); } catch { /* not encoded: use as it is */ }
  const wanted = ref.startsWith('/') ? cleanPath(ref) : cleanPath(`${folderOf(documentPath)}/${ref}`);
  let file = pictureFiles.get(wanted.toLowerCase());
  if (!file) { const same = byName.get(baseName(wanted).toLowerCase()); if (same?.length === 1) file = same[0]; }     // moved folder: a unique name still matches
  return file ? { blob: file, type: extensionOf(file.name) } : {};
}

// ---------- SVG pictures ----------
// The server never stores an SVG (it can carry scripts), so it is drawn here and saved as a PNG. Drawn through <img>, a browser
// runs no script in it and loads nothing from the internet, so only pixels come out. Things an SVG needs from outside (web
// fonts, linked pictures) are therefore missing, and an animation becomes one still picture. A transparent background becomes white.
// Size: twice the SVG's own size (sharp on a high-density screen), but at least 800 and at most 2400 pixels wide, and at most
// 4000 on the long side. The preview shows a picture at most as wide as the page (and 480 px high), so it looks right at any of these.
const SVG_MIN_WIDTH = 800, SVG_MAX_WIDTH = 2400, SVG_MAX_SIDE = 4000, SVG_DEFAULT_SIZE = [800, 600];

async function svgToPng(blob) {
  const doc = new DOMParser().parseFromString(await blob.text(), 'image/svg+xml');       // read only: never put into the page
  const svg = doc.documentElement;
  if (svg.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('it is not a valid SVG');

  // The SVG's own size: width and height (not percentages), else the viewBox, else a default.
  const length = name => { const value = svg.getAttribute(name) ?? ''; return value.endsWith('%') ? 0 : parseFloat(value) || 0; };
  let [width, height] = [length('width'), length('height')];
  const box = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  const [boxWidth, boxHeight] = box.length === 4 && box[2] > 0 && box[3] > 0 ? [box[2], box[3]] : [0, 0];
  if (!width || !height) {
    const ratio = boxWidth ? boxHeight / boxWidth : 0.75;
    if (width) height = width * ratio;
    else if (height) width = height / ratio;
    else if (boxWidth) [width, height] = [boxWidth, boxHeight];
    else [width, height] = SVG_DEFAULT_SIZE;
  }

  let outWidth = Math.min(SVG_MAX_WIDTH, Math.max(SVG_MIN_WIDTH, width * 2));
  let outHeight = outWidth * height / width;
  const tooBig = Math.max(outWidth, outHeight) / SVG_MAX_SIDE;
  if (tooBig > 1) { outWidth /= tooBig; outHeight /= tooBig; }
  outWidth = Math.max(1, Math.round(outWidth));
  outHeight = Math.max(1, Math.round(outHeight));

  // Give the SVG the final size itself (with a viewBox so it scales), so it is drawn sharp at that size, whatever it declared.
  if (!svg.hasAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('width', outWidth);
  svg.setAttribute('height', outHeight);

  const canvas = document.createElement('canvas');
  canvas.width = outWidth;
  canvas.height = outHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('this browser cannot draw pictures');
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    await new Promise((ok, no) => {
      image.onload = ok;
      image.onerror = () => no(new Error('the browser could not draw it'));
      setTimeout(() => no(new Error('it took too long')), 10000);
      image.src = url;
    });
    context.fillStyle = '#fff';
    context.fillRect(0, 0, outWidth, outHeight);
    context.drawImage(image, 0, 0, outWidth, outHeight);
    return await new Promise((ok, no) => canvas.toBlob(png => (png ? ok(png) : no(new Error('the PNG could not be made'))), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

async function uploadPicture(noteId, blob, type) {
  const response = await fetch(`/api/notes/image?id=${encodeURIComponent(noteId)}`, { method: 'POST', headers: { 'X-Auth-Token': token, 'Content-Type': type }, body: blob });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result.file;
}

// ---------- the progress window ----------
async function runImport(sources) {
  const lines = h('div', { class: 'import-log' }, h('div', { class: 'muted' }, 'Reading the files…'));
  const title = h('h3', {}, 'Importing…');
  const close = h('button', { class: 'btn primary', value: 'ok', disabled: true }, 'Close');
  // Shown when pictures were not found. A browser gives a page only the files it is handed (never the folder around a file),
  // so the person is asked for them here instead.
  // A picker cannot filter by file NAME, only by type: so the names are listed here, the file picker shows only the missing
  // types (.svg ...), and the folder picker lets MyHandyBox find the names itself, also inside sub-folders.
  const picker = h('input', { type: 'file', multiple: true, hidden: true });
  const folderPicker = h('input', { type: 'file', multiple: true, hidden: true, webkitdirectory: true });
  folderPicker.setAttribute('webkitdirectory', '');
  const wanted = h('div', { style: 'margin:0 0 8px' });
  const addMissing = h('button', { class: 'btn', type: 'button', onclick: () => picker.click() }, 'Choose the picture files…');
  const addFolder = h('button', { class: 'btn', type: 'button', onclick: () => folderPicker.click() }, 'Choose the folder that has them…');
  const missingBox = h('div', { class: 'import-missing', hidden: true },
    h('p', { style: 'margin:0 0 8px' }, `Some pictures were not found. A web page cannot look at the files next to a document, so ${PRODUCT.name} only has what you give it. `
      + 'Give it the pictures below (files, or the folder that holds them, also with sub-folders): they are matched by file name and added to the notes just imported.'),
    wanted, h('div', { class: 'buttons', style: 'justify-content:flex-start' }, addMissing, addFolder), picker, folderPicker);
  const dialog = h('dialog', { class: 'wide' }, h('form', { method: 'dialog' }, title, lines, missingBox,
    h('p', { class: 'muted small', style: 'margin:0' }, 'Imported notes are copies: changing the original file later does not change the note. Notes are not encrypted: keep secrets out of them.'),
    h('div', { class: 'buttons' }, close)));
  dialog.dataset.noGuard = '1';
  document.body.append(dialog);
  const closed = openDialog(dialog);
  lines.replaceChildren();
  const log = (kind, text) => lines.append(h('div', { class: kind === 'ok' ? '' : kind }, text));

  let made = [];
  const session = newImportSession();
  const showMissing = () => {
    const names = missingFileNames(made);
    missingBox.hidden = names.length === 0;
    wanted.replaceChildren(...(names.length ? [shortList('Looking for:', names, { className: 'small' })] : []));
    const types = [...new Set(names.map(name => extensionOf(name)).filter(Boolean))];
    picker.accept = types.map(type => `.${type}`).join(',') || '.png,.jpg,.jpeg,.gif,.webp,.svg';      // only the types that are missing
  };
  for (const input of [picker, folderPicker]) input.addEventListener('change', async () => {
    const chosen = fromFileList(input.files);
    input.value = '';
    if (!chosen.length) return;
    addMissing.disabled = addFolder.disabled = true;
    try { await addMissingPictures(made, chosen, session, log); } catch (error) { log('bad', error.message); }
    addMissing.disabled = addFolder.disabled = false;
    showMissing();
    lines.scrollTop = lines.scrollHeight;
  });
  try { made = await importMarkdown(sources, log, session); } catch (error) { log('bad', error.message); }
  showMissing();
  title.textContent = made.length ? `Imported ${made.length} note${made.length === 1 ? '' : 's'}` : 'Nothing was imported';
  close.disabled = false;
  close.focus();
  await closed;
  dialog.remove();
  if (made.length) { await loadList(); await openNote(made[0].id); }
}

// ---------- wiring ----------
if (!EMBED) {
  const filesInput = h('input', { type: 'file', multiple: true, hidden: true, accept: '.md,.markdown,.txt,.png,.jpg,.jpeg,.gif,.webp,.svg' });
  const folderInput = h('input', { type: 'file', hidden: true, webkitdirectory: true, multiple: true });
  folderInput.setAttribute('webkitdirectory', '');
  document.body.append(filesInput, folderInput);
  for (const input of [filesInput, folderInput])
    input.addEventListener('change', () => { const sources = fromFileList(input.files); input.value = ''; if (sources.length) runImport(sources); });
  document.getElementById('import-button').addEventListener('click', () => openDialog(document.getElementById('import-choose')));
  document.getElementById('import-files').addEventListener('click', () => filesInput.click());
  document.getElementById('import-folder').addEventListener('click', () => folderInput.click());

  // Dropping .md files or a folder anywhere on the page. (A dropped PICTURE still goes into the open note: notes.js handles it.)
  const isImportDrop = event => [...(event.dataTransfer?.items ?? [])].some(item =>
    item.kind === 'file' && (item.webkitGetAsEntry?.()?.isDirectory || /\.(md|markdown|txt)$/i.test(item.getAsFile?.()?.name ?? '')));
  let dragDepth = 0;
  document.addEventListener('dragenter', event => { if (event.dataTransfer?.types.includes('Files')) { dragDepth++; if (isImportDrop(event)) document.body.classList.add('importing-drop'); } });
  document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('importing-drop'); } });
  document.addEventListener('dragover', event => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); });
  document.addEventListener('drop', async event => {
    dragDepth = 0;
    document.body.classList.remove('importing-drop');
    if (event.defaultPrevented || !isImportDrop(event)) return;
    event.preventDefault();
    const sources = await readDropped(event.dataTransfer);
    if (sources.length) runImport(sources);
  });
}
