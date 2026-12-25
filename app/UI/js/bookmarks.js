// MyHandyBox - developed by Aseem Sharma
// Bookmarks page: cards with links to open (new tab) and values to copy. See server/BookmarkStore.cs.

const $ = id => document.getElementById(id);
let bookmarks = [];
let activeTag = null;
let shown = [];                                              // the bookmarks the current filters let through
let onlyOne = null;                                          // ?id=: the one item picked elsewhere (common.js)
const VIEW_KEY = PRODUCT.key('bookmarks.view');
let view = localStorage.getItem(VIEW_KEY) || 'table';       // table | cards | grouped
const SORT_KEY = PRODUCT.key('bookmarks.sort');
let sort = ['updated', 'added'].includes(localStorage.getItem(SORT_KEY)) ? localStorage.getItem(SORT_KEY) : 'name';     // name (A-Z) | updated | added (newest first); pinned always first
let dateShown = '';                                          // 'created' or 'updated' while the list is sorted or filtered by that date: the cards then show it
const GROUPS_KEY = PRODUCT.key('bookmarks.openGroups');          // the By tag groups the person opened
const openGroups = new Set(JSON.parse(localStorage.getItem(GROUPS_KEY) || '[]'));
let markWords = [];                                          // the words of the search: marked wherever they appear
const selected = new Set();                                  // ids ticked, to open together or to export
let kindFilter = 'all';                                      // the key of the chip chosen in KINDS

const VIEWS = [['table', [drawnIcon('table'), ' Table'], 'Table: one compact row per bookmark'], ['cards', [drawnIcon('cards'), ' Cards'], 'Cards: a card per bookmark'], ['grouped', '# By tag', 'By tag: cards grouped under their tags']];
const KINDS = [['all', 'All', 'Show all bookmarks'],
  ['multi', '2+', 'Only bookmarks with several values']];
// What a value says when it has no text: "no value", and where.
let whereNote = () => '';
const availableKinds = () => KINDS.filter(([key]) => key === 'all' || key === 'multi'
);
const kindMatches = b => kindFilter === 'all'
  || (kindFilter === 'multi' && b.values.length > 1);

(async function start() {
  try {
    // locking or unlocking redraws, so anything shown is hidden again
    await initVaultButton(render);
    $('bm-intro').textContent = 'Lock a field (🔒) to keep a password or other secret encrypted.';
    $('sort').value = sort;
    renderSegments();
    await load();
    const find = takeQuery('find');
    if (find) { $('search').value = find; render(); }
    onlyOne = onlyOneView($('list'), () => render());
    render();
    if (takeQuery('new')) $('new-button').click();
    if (takeQuery('import')) showImportHelp();
  } catch (error) {
    $('list').textContent = `Could not load bookmarks: ${error.message}`;
  }
})();

$('search').addEventListener('input', () => render({ inSteps: true }));
$('sort').addEventListener('change', () => { sort = $('sort').value; localStorage.setItem(SORT_KEY, sort); render(); });
$('when').addEventListener('change', render);
onPinned(() => load());
searchShortcuts($('search'), { onNew: () => $('new-button').click() });      // / search, Alt+N new, Esc clears (common.js)
// the arrows go to a bookmark's first link or value, so Enter opens or copies it
arrowList($('search'), $('list'), 'summary:not(.menu-btn), .bm, .bm-trow', entry => (entry.tagName === 'SUMMARY' ? entry
  : entry.querySelector('.bm-link, .bm-text') ?? entry.querySelector('.bm-value button') ?? entry.querySelector('.bm-head button, button')));
$('import-button').addEventListener('click', () => $('import-file').click());
$('import-file').addEventListener('change', importBookmarks);
$('select-all').addEventListener('change', selectAllShown);
$('open-selected').addEventListener('click', openSelected);
$('delete-selected').addEventListener('click', deleteSelected);
$('export-button').addEventListener('click', exportSelected);
$('clear-selected').addEventListener('click', () => { selected.clear(); render(); });
$('new-button').addEventListener('click', async () => { if (await editBookmark()) await load(); });

async function load() {
  bookmarks = await api('/api/bookmarks');
  for (const id of [...selected]) if (!bookmarks.some(b => b.id === id)) selected.delete(id);
  renderTagChips();
  $('vault-button').hidden = !bookmarks.some(hasSecret);             // only there once there is something to lock
  render();
}

function segment(items, current, onPick) {
  return items.map(([key, text, tip]) => h('button', { class: 'seg-btn' + (key === current ? ' on' : ''), title: tip, onclick: () => onPick(key) }, text));
}

function renderSegments() {
  $('view-switch').replaceChildren(...segment(VIEWS, view, key => { view = key; localStorage.setItem(VIEW_KEY, key); renderSegments(); render(); }));
  if (!availableKinds().some(([key]) => key === kindFilter)) kindFilter = 'all';
  $('kind-filter').replaceChildren(...segment(availableKinds(), kindFilter, key => { kindFilter = key; renderSegments(); render(); }));
}


const tagPicker = tagFilter($('tag-chips'), { onPick: tag => { activeTag = activeTag === tag ? null : tag; renderTagChips(); render(); } });   // the most used tags, the rest behind "N more" (common.js)
function renderTagChips() {
  if (activeTag && !bookmarks.some(b => b.tags.includes(activeTag))) activeTag = null;
  tagPicker.update(tagCounts(bookmarks), activeTag ?? '');
}

// What a value shows: its text; `badge` says which one it is when a value can differ.
function effective(value) {
  return { text: value.value, badge: null };
}

const hasSecret = b => b.values.some(v => v.isSecret);
// What may be searched, shared or opened: never anything of a secret field.
const readable = value => (value.isSecret ? '' : effective(value).text);

function render({ inSteps = false } = {}) {
  stopDrawing($('list'));
  const query = splitSearch($('search').value), when = $('when').value, now = new Date();
  const words = searchWords(query.text);
  dateShown = when ? when.split(':')[0] : query.dates[0]?.field ?? { updated: 'updated', added: 'created' }[sort] ?? '';
  markWords = words;
  const found = sortItems(bookmarks.filter(b => {
    if (activeTag && !b.tags.includes(activeTag)) return false;
    if (!kindMatches(b)) return false;
    return dateMatches(b, query.dates, when, now);
  }), sort);
  let matches = closeLast(found, words, b => ({ name: b.name, tags: b.tags, text: [b.description, ...b.values.flatMap(v => [v.label, readable(v)])].join(' ') }));

  if (onlyOne) matches = onlyOne(matches, bookmarks, [$('search').value, $('when').value, activeTag, kindFilter]);
  shown = matches;
  for (const id of [...selected]) if (!matches.some(b => b.id === id)) selected.delete(id);   // what is ticked is what is shown
  updateSelectBar();
  $('count').textContent = bookmarks.length ? `${matches.length} of ${bookmarks.length}` : '';
  if (bookmarks.length === 0) {
    $('list').replaceChildren(h('div', { class: 'card empty' }, h('div', { class: 'icon' }, '🔖'),
      h('h2', {}, 'No bookmarks yet'), h('p', {}, 'Click “New bookmark” to add your first one, or “Import” to bring in the bookmarks from your browser.')));
    return;
  }
  $('list').className = view === 'table' ? 'bm-table' : view === 'grouped' ? 'bm-groups' : 'bm-grid';
  if (!matches.length) { $('list').replaceChildren(h('p', { class: 'muted' }, 'No bookmarks match.')); return; }
  if (view === 'grouped') $('list').replaceChildren(...groupByTag(matches));
  else drawRows($('list'), $('list'), matches, view === 'table' ? tableRow : card, inSteps);
}

// One section per tag (a bookmark with several tags appears under each); untagged ones go last. The sections start folded and build their
// cards only when opened (40 bookmarks under 3 tags each would be 120 cards otherwise); the ones you opened stay open next time. While
// searching or filtering by a tag, the sections are open: a match must never hide inside a folded one.
function groupByTag(matches) {
  const groups = new Map();
  for (const b of matches) for (const tag of b.tags.length ? b.tags : ['(no tag)']) {
    if (!groups.has(tag)) groups.set(tag, []);
    groups.get(tag).push(b);
  }
  const names = [...groups.keys()].sort((a, b) => (a === '(no tag)') - (b === '(no tag)') || a.localeCompare(b));
  const forced = matches.length === 1 || $('search').value.trim() !== '' || $('when').value !== '' || activeTag !== null;
  return names.map(tag => {
    const body = h('div', { class: 'bm-grid' });
    const fill = () => { if (!body.childElementCount) body.replaceChildren(...groups.get(tag).map(card)); };
    const summary = h('summary', {
      onclick: () => {                                         // runs before the browser flips open/closed: section.open is still the old state
        if (!section.open) fill();
        if (forced) return;
        if (section.open) openGroups.delete(tag); else openGroups.add(tag);
        localStorage.setItem(GROUPS_KEY, JSON.stringify([...openGroups]));
      },
    }, h('b', {}, tag), h('span', { class: 'muted small' }, ` ${groups.get(tag).length}`));
    const section = h('details', { class: 'bm-group' }, summary, body);
    section.open = forced || openGroups.has(tag);
    if (section.open) fill();
    return section;
  });
}

// A compact row: one line per bookmark, values side by side, nothing hidden behind a click.
function tableRow(b) {
  return h('div', { class: 'bm-trow' + (b.pinned ? ' pinned' : '') },
    h('div', { class: 'bm-tname' },
      selectBox(b),
      pinButton(b),
      h('div', {}, h('div', { class: 'bm-name' }, marked(b.name, markWords, true)),
        b.description ? h('div', { class: 'muted small bm-clip', title: b.description }, marked(b.description, markWords)) : null,
        dateLine(b), tagBadges(b))),
    h('div', { class: 'bm-values' }, b.values.map(v => valueRow(v, b)),
    ),
    h('div', { class: 'bm-tactions' }, actions(b)));
}

function card(b) {
  return h('div', { class: 'card bm' + (b.pinned ? ' pinned' : '') },
    h('div', { class: 'bm-head' },
      selectBox(b),
      pinButton(b),
      h('h3', { class: 'bm-name' }, marked(b.name, markWords, true)),
      h('span', { class: 'spacer' }),
      actions(b)),
    b.description ? h('p', { class: 'bm-desc muted' }, marked(b.description, markWords)) : null,
    h('div', { class: 'bm-values' }, b.values.map(v => valueRow(v, b))),
    dateLine(b),
    tagBadges(b));
}


const dateLine = b => {
  const label = dateShown ? dateLabel(b, dateShown) : '';
  return label ? h('div', { class: 'bm-date muted small' }, label) : null;
};

const pinButton = b => iconButton(b.pinned ? '★' : '☆', b.pinned ? 'Unpin' : 'Pin to the top', () => pin(b), 'pin' + (b.pinned ? ' on' : ''));
const tagBadges = b => (b.tags.length ? h('div', { class: 'tags' }, itemTags(b.tags, markWords)) : null);

// What you do all the time stays on the card (Edit); the rest sits in one ⋯ menu, which is also far fewer things to tab through.
function actions(b) {
  return [
    iconButton(drawnIcon('edit'), 'Edit this bookmark', () => edit(b)),
    actionMenu('⋯', 'More actions: copy for sharing, duplicate, delete', [
      { text: 'Copy for sharing', title: 'Copy for sharing: the name, description and values as plain text (to paste into a chat or an email)', onclick: () => copyAll(b) },
      { text: [drawnIcon('duplicate'), ' Duplicate'], title: 'Duplicate this bookmark', onclick: () => clone(b) },
      ...itemActions('bookmark', b.id, b.name, { values: b.values }),                        // what other features offer (features.js)
      { text: 'Delete', title: 'Delete this bookmark (you can undo)', onclick: () => remove(b), danger: true },
    ]),
  ];
}

// One value: [badge] label  text-or-link  icons. A web address is a link; any other text copies itself when clicked.
function valueRow(v, b) {
  const { text, badge } = effective(v);
  const label = v.label ? h('span', { class: 'bm-label' }, marked(v.label, markWords)) : null;
  let badgeEl = null;
  if (v.isSecret) return secretRow(v, b, text, badgeEl, label);
  if (text === '')
    return h('div', { class: 'bm-value' }, badgeEl, label, h('span', { class: 'muted small' }, `no value${whereNote()}`));

  const address = webAddress(text);   // a web address is a link, anything else is text: the kind is never asked for
  const link = address !== '';
  const content = link
    ? h('a', { class: 'bm-link', href: address, target: '_blank', rel: 'noopener noreferrer', title: `Open in a new tab: ${address}` }, marked(text, markWords))
    : h('button', { class: 'bm-text', type: 'button', title: `Click to copy: ${text}`, onclick: e => copy(text, e.currentTarget) }, marked(text, markWords));
  const tools = [iconButton(drawnIcon('copy'), 'Copy this value', e => copy(text, e.currentTarget))];
  if (link) {
    const open = h('a', { class: 'icon-btn', href: address, target: '_blank', rel: 'noopener noreferrer', title: 'Open in a new tab' }, '↗');
    open.setAttribute('aria-label', 'Open in a new tab');
    open.tabIndex = -1;               // the link text beside it is the tab stop; this icon only repeats it for the mouse
    tools.push(open);
  }
  return h('div', { class: 'bm-value' }, badgeEl, label, content, h('span', { class: 'bm-tools' }, tools));
}

// A secret field: dots, with buttons to show it (it hides itself again) and to copy it. The text is only fetched when
// asked for, after the passphrase if the vault is locked.
const SHOWN_FOR_MS = 30000;
function secretRow(v, b, masked, badgeEl, label) {
  if (masked === '') return h('div', { class: 'bm-value secret' }, badgeEl, label, h('span', { class: 'muted small' }, 'not set'));
  const content = h('span', { class: 'bm-secret' }, '••••••••');
  const real = async () => {
    const fetched = await withUnlock(() => api('/api/bookmarks/reveal', { id: b.id, valueId: v.id }));
    return effective({ ...v, value: fetched.value,
    }).text;
  };
  const failed = error => { if (error.code !== 'cancelled') showError(error.message); };
  let timer = null;
  const hide = () => { clearTimeout(timer); timer = null; content.textContent = '••••••••'; content.classList.remove('open'); };
  const show = iconButton('👁', 'Show or hide this secret', async () => {
    if (timer) return hide();
    try {
      const text = await real();
      const row = content.isConnected ? content : document.querySelector(`[data-secret="${b.id} ${v.id}"]`);     // unlocking redraws the list
      if (!row) return;
      row.textContent = text;
      row.classList.add('open');
      const hideThis = () => { row.textContent = '••••••••'; row.classList.remove('open'); };
      if (row === content) timer = setTimeout(hide, SHOWN_FOR_MS); else setTimeout(hideThis, SHOWN_FOR_MS);
    } catch (error) { failed(error); }
  }, 'bm-reveal');
  content.dataset.secret = `${b.id} ${v.id}`;
  const copyIt = iconButton(drawnIcon('copy'), 'Copy this secret', async e => {
    const button = e.currentTarget;
    try { await copyText(await real(), button); showToast('Copied.', { ms: 2000 }); }
    catch (error) { failed(error); }
  }, 'bm-copy-secret');
  return h('div', { class: 'bm-value secret' }, badgeEl, label, content, h('span', { class: 'bm-tools' }, show, copyIt));
}

async function copy(text, button) {
  try {
    if (button.classList.contains('bm-text')) { await navigator.clipboard.writeText(text); showToast('Copied.', { ms: 2000 }); }      // the text is the value itself: no tick over it
    else await copyText(text, button);
  } catch (error) { showError(error.message); }
}

// Plain text for a chat or an email: the name, the description, then each value.
function sharingText(b) {
  const lines = [b.name];
  if (b.description) lines.push(b.description);
  for (const v of b.values) {
    const text = readable(v);
    if (text) lines.push(v.label ? `${v.label}: ${text}` : text);
  }
  return lines.join('\n');
}

async function copyAll(b) {
  try {
    await navigator.clipboard.writeText(sharingText(b));
    showToast(`Copied “${b.name}” for sharing.${hasSecret(b) ? ' Secrets are not included.' : ''}`, { ms: 3000 });
  } catch (error) { showError(error.message); }
}

async function pin(b) {
  try { await api('/api/bookmarks/pin', { id: b.id, pinned: !b.pinned }); await load(); }
  catch (error) { showError(error.message); }
}

async function edit(b) { if (await editBookmark({ bookmark: b })) await load(); }

// A copy to start from (no id, so saving creates a new bookmark; never pinned).
async function clone(b) {
  const preset = { ...structuredClone(b), id: null, copyFrom: b.id, pinned: false, name: `${b.name} (copy)` };      // the server copies the secrets
  if (await editBookmark({ preset })) await load();
}

// No "are you sure": the bookmark waits in the deleted list and the toast offers Undo.
async function remove(b) {
  try {
    await api('/api/bookmarks/delete', { id: b.id });
    await load();
    showToast(`Deleted “${b.name}”.`, {
      actionLabel: 'Undo', ms: 10000,
      onAction: async () => {
        try { await api('/api/bookmarks/restore', { id: b.id }); await load(); }
        catch (error) { showError(error.message); }
      },
    });
  } catch (error) { showError(error.message); }
}

// Every ticked one, the same way: no question, and one Undo for all of them. One that cannot be deleted does not stop the rest.
async function deleteSelected() {
  const picked = shown.filter(b => selected.has(b.id));
  if (!picked.length) return;
  const button = $('delete-selected');
  button.disabled = true;                                          // a second click would delete what is already on its way
  try {
    await deleteMany(picked, {
      noun: 'bookmark',
      remove: async b => { await api('/api/bookmarks/delete', { id: b.id }); selected.delete(b.id); },
      restore: b => api('/api/bookmarks/restore', { id: b.id }),
      refresh: load,
    });
  } finally { button.disabled = false; }
}

// ---- Ticked bookmarks: open all their links in new tabs.

// The links a bookmark has (text-only values are not links).
const linksOf = b => [...new Set(b.values.map(v => webAddress(readable(v))).filter(Boolean))];

function selectBox(b) {
  return h('input', {
    type: 'checkbox', class: 'bm-select', checked: selected.has(b.id),
    title: 'Tick to open, export or delete together with other bookmarks',
    'aria-label': `Select ${b.name}`,
    onchange: e => { if (e.currentTarget.checked) selected.add(b.id); else selected.delete(b.id); updateSelectBar(); },
  });
}

function updateSelectBar() {
  const picked = shown.filter(b => selected.has(b.id));
  const links = new Set(picked.flatMap(linksOf)).size;
  $('select-all').checked = shown.length > 0 && shown.every(b => selected.has(b.id));   // all or nothing: no half state
  $('select-all').disabled = shown.length === 0;
  $('select-bar').hidden = picked.length === 0;
  $('select-bar-text').textContent = `${picked.length} selected`;
  $('open-selected').textContent = `↗ Open ${links} link${links === 1 ? '' : 's'}`;
  $('open-selected').disabled = links === 0;
}

function selectAllShown() {
  const everyOneTicked = shown.length > 0 && shown.every(b => selected.has(b.id));
  shown.forEach(b => (everyOneTicked ? selected.delete(b.id) : selected.add(b.id)));
  render();
}

function openSelected() {
  openTabs([...new Set(shown.filter(b => selected.has(b.id)).flatMap(linksOf))].map(url => ({ url, name: url })));
}

// ---- Export the ticked bookmarks (or all shown), and import: a browser's bookmarks.html or a .json file made with Export. Reading the files is in
// bookmarks-pure.js. What is already here is skipped (never duplicated), and nothing is added before the person says yes.

const today = () => {
  const now = new Date(), two = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};

async function exportSelected() {
  const ticked = shown.filter(b => selected.has(b.id));
  const picked = ticked.length ? ticked : shown;                   // nothing ticked: everything that is shown
  if (!picked.length) return showToast('There are no bookmarks to export.');
  const plain = () => downloadText(bookmarksToJson(picked), `bookmarks-export-${today()}.json`);
  if (!picked.some(hasSecret)) return plain();
  await askHowToExport(picked, plain);
}

// Passwords can go along only in a file that is encrypted as a whole; the readable file leaves them empty.
async function askHowToExport(picked, plain) {
  const choice = value => h('input', { type: 'radio', name: 'how', value, checked: value === 'plain' });
  const without = choice('plain'), withSecrets = choice('secret');
  const pass = h('input', { type: 'password', autocomplete: 'off' }), pass2 = h('input', { type: 'password', autocomplete: 'off' });
  const passBox = h('div', { class: 'bm-share', hidden: true },
    h('label', {}, 'Sharing password (at least 10 characters, not your master password)', pass),
    h('label', {}, 'Type it again', pass2),
    h('p', { class: 'muted small' }, 'The receiver needs it to open the file. Send it separately from the file.'));
  const error = h('div', { class: 'error-text', role: 'alert' });
  const form = h('form', { method: 'dialog' },
    h('h3', {}, `Export ${picked.length} bookmark${picked.length === 1 ? '' : 's'}`),
    h('label', { class: 'check' }, without, 'Without passwords: a readable file, secret fields left empty'),
    h('label', { class: 'check' }, withSecrets, 'With passwords: the whole file is encrypted'),
    passBox, error,
    h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, 'Export'), h('button', { class: 'btn', value: 'cancel' }, 'Cancel')));
  form.addEventListener('change', () => { passBox.hidden = !withSecrets.checked; });
  const dialog = h('dialog', {}, form);
  dialog.dataset.noGuard = '1';
  document.body.append(dialog);
  try {
    while ((await openDialog(dialog)) === 'ok') {
      if (!withSecrets.checked) return plain();
      if (pass.value !== pass2.value) { error.textContent = 'The two passwords do not match.'; continue; }
      try {
        const { file } = await withUnlock(() => api('/api/bookmarks/export', { ids: picked.map(b => b.id), passphrase: pass.value }));
        return downloadText(file, `bookmarks-export-${today()}.sunviworks-bookmarks`);
      } catch (failure) {
        if (failure.code === 'cancelled') return;
        error.textContent = failure.message;
      }
    }
  } finally { dialog.remove(); }
}

// A file made with "With passwords": ask for its sharing passphrase, say what would be added, then add it.
async function importProtected(file) {
  const pass = h('input', { type: 'password', autocomplete: 'off' });
  const error = h('div', { class: 'error-text', role: 'alert' });
  const dialog = h('dialog', {}, h('form', { method: 'dialog' },
    h('h3', {}, 'This file is protected'),
    h('label', {}, 'Sharing password', pass), error,
    h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, 'Open'), h('button', { class: 'btn', value: 'cancel' }, 'Cancel'))));
  dialog.dataset.noGuard = '1';
  document.body.append(dialog);
  let counts = null;
  const send = dryRun => api('/api/bookmarks/import', { file, passphrase: pass.value, dryRun });
  try {
    while (!counts && (await openDialog(dialog)) === 'ok') {
      try { counts = await send(true); }
      catch (failure) { error.textContent = failure.message; }
    }
  } finally { dialog.remove(); }
  if (!counts) return;
  const { added, skipped, secrets, empty } = counts;
  if (!added) { showToast('Nothing to import: what is in this file is already here.'); return; }
  const question = `Import ${added} bookmark${added === 1 ? '' : 's'}?` + (secrets ? `\n\nWith ${secrets} secret${secrets === 1 ? '' : 's'}, saved under your master password.` : '')
    + (skipped ? `\n\n${skipped} already here and skipped.` : '') + emptyNote(empty);
  if (!await askYesNo(question, { title: 'Import bookmarks', okLabel: 'Import' })) return;
  await withUnlock(() => send(false));
  await load();
  showToast(`Imported ${added}.` + (empty ? ' Fill in the values that came without text.' : ''), { ms: 10000 });
}

// Said before an import: values that come without any text (a file made by another product).
const emptyNote = count => (count ? `\n\n${count} value${count === 1 ? ' has' : 's have'} no text. ${count === 1 ? 'It comes' : 'They come'} in empty: fill ${count === 1 ? 'it' : 'them'} in afterwards.` : '');

const sameAddress = url => url.trim().replace(/^(https?:\/\/[^/]+)/i, m => m.toLowerCase()).replace(/\/+$/, '');

// From a browser file: a bookmark per address not here yet. Every folder on its path becomes a tag; an address that the file has in
// several folders is one bookmark with the tags of all of them.
function fromBrowserFile(html) {
  const parsed = parseBrowserBookmarks(html);
  if (!parsed.length) throw new Error('No web bookmarks found in this file. In your browser, export your bookmarks as an HTML file (bookmarks.html) and choose that file.');
  const have = new Set(bookmarks.flatMap(b => b.values.flatMap(v => [v.value,
  ])).filter(Boolean).map(sameAddress));
  const byAddress = new Map();
  for (const item of parsed) {
    const key = sameAddress(item.url);
    if (!byAddress.has(key)) byAddress.set(key, { name: item.name || nameFromUrl(item.url) || item.url, description: '', tags: [], values: [{ label: '', value: item.url }] });
    const tags = byAddress.get(key).tags;
    for (const folder of item.folders) if (!tags.some(t => t.toLowerCase() === folder.toLowerCase())) tags.push(folder);
  }
  return { fresh: [...byAddress].filter(([key]) => !have.has(key)).map(([, b]) => b), total: byAddress.size, note: 'Folder names become tags.' };
}

function fromJsonFile(text) {
  const have = new Set(bookmarks.map(bookmarkKey));
  const unique = new Map(parseBookmarksJson(text).map(b => [bookmarkKey(b), b]));
  return { fresh: [...unique].filter(([key]) => !have.has(key)).map(([, b]) => b), total: unique.size, note: '' };
}

// From Home's "Import bookmarks": a browser only opens its file chooser after a click, so this says what to choose and offers it.
function showImportHelp() {
  const dialog = h('dialog', {}, h('form', { method: 'dialog' },
    h('h3', {}, 'Import your browser bookmarks'),
    h('p', {}, 'In your browser, export the bookmarks to a file (usually named bookmarks.html): look for “Export bookmarks” in its bookmark manager. Then choose that file here.'),
    h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, 'Choose file…'), h('button', { class: 'btn', value: 'cancel' }, 'Cancel'))));
  dialog.dataset.noGuard = '1';
  document.body.append(dialog);
  openDialog(dialog).then(answer => { dialog.remove(); if (answer === 'ok') $('import-file').click(); });
}

async function importBookmarks() {
  const input = $('import-file');
  const file = input.files[0];
  input.value = '';                                        // so the same file can be chosen again
  if (!file) return;
  try {
    const text = await file.text();
    if (isProtectedFile(text)) return await importProtected(text);       // told by what is in the file: it may have been renamed
    const { fresh, total, note } = /\.json$/i.test(file.name) ? fromJsonFile(text) : fromBrowserFile(text);
    if (!fresh.length) { showToast(`Nothing to import: ${total === 1 ? 'the bookmark in this file is' : `all ${total} bookmarks in this file are`} already here.`); return; }
    const skipped = total - fresh.length;
    const empty = fresh.reduce((sum, b) => sum + b.values.filter(hasNoText).length, 0);
    const question = `Import ${fresh.length} bookmark${fresh.length === 1 ? '' : 's'}?` + (skipped ? `\n\n${skipped} already here and skipped.` : '') + (note ? `\n\n${note}` : '') + emptyNote(empty);
    if (!await askYesNo(question, { title: 'Import bookmarks', okLabel: 'Import' })) return;

    $('import-button').disabled = true;
    let done = 0;
    const failed = [];
    for (const bookmark of fresh) {
      try { await withUnlock(() => api('/api/bookmarks', { id: null, pinned: false, imported: true, ...bookmark })); done++; }
      catch (error) { failed.push(error.message); }
    }
    await load();
    showToast(`Imported ${done}.` + (empty ? ' Fill in the values that came without text.' : '') + (failed.length ? ` ${failed.length} could not be imported (${failed[0]}).` : ''), { ms: 10000 });
  } catch (error) {
    if (error.code !== 'cancelled') showError(error.message);
  } finally {
    $('import-button').disabled = false;
  }
}
