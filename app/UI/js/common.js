// MyHandyBox - developed by Aseem Sharma
// Helpers shared by every page.

// The server writes this run's session token into every page it serves.
const token = document.querySelector('meta[name="app-token"]').content;

// Call the product's API. Throws an Error (with .code when the server sent one) on failure.
async function api(path, body) {
  const options = { headers: { 'X-Auth-Token': token } };
  if (body !== undefined) {
    options.method = 'POST';
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  let response;
  try { response = await fetch(path, options); }
  catch {       // the browser could not talk to the product at all: it stopped, or crashed while handling this request
    throw new Error(`Could not reach ${PRODUCT.name}. It may have stopped: look at its console window for an error message, then start it again with start.bat / start.sh.`);
  }
  const data = await response.json().catch(() => ({ error: 'Unexpected server response' }));
  if (data.code === 'setup-required' && !location.pathname.startsWith('/setup')) {
    location.replace('/setup.html');            // first run: the Welcome page asks a few questions before anything else works
    return new Promise(() => {});               // never resolves: the page is leaving
  }
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.code = data.code;
    throw error;
  }
  return data;
}

// An error nobody handled is written to the product's log (what and which page), so it can be looked at afterwards. It never
// throws and never asks anything: a page that cannot reach the product has nothing more to say.
function reportProblem(message) {
  const token = document.querySelector('meta[name="app-token"]')?.content;
  if (!token) return;
  fetch('/api/log', { method: 'POST', headers: { 'X-Auth-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ page: location.pathname + location.search.replace(/[?&](find|note|id)=[^&]*/g, ''), message: String(message).slice(0, 500) }) })
    .catch(() => {});           // silent-ok: the log is the last resort, there is nowhere else to say it
}
window.addEventListener('error', event => reportProblem(`${event.message} (${(event.filename ?? '').split('/').pop()}:${event.lineno})`));
window.addEventListener('unhandledrejection', event => reportProblem(`Unhandled: ${event.reason?.stack ?? event.reason}`));

// Build a DOM element:  h('div', {class: 'x', onclick: fn}, 'text', childElement)
// Text is always inserted as text (never as HTML), so output can't inject markup.
// Written as attributes: their property has another name (htmlFor, maxLength, tabIndex) or does not exist (data-*, aria-*), and
// setting element[name] for them does nothing at all.
const ATTRIBUTE_ONLY = new Set(['for', 'maxlength', 'tabindex', 'role']);

function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value == null) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (key === 'class') element.className = value;
    else if (ATTRIBUTE_ONLY.has(key) || key.includes('-')) element.setAttribute(key, value);
    else element[key] = value;
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    element.append(child.nodeType ? child : document.createTextNode(child));
  }
  return element;
}

// Sets aria-* attributes on an element and returns it: aria(button, { pressed: on, current: on || null }).
// Unlike h(), it also takes a value away: null or undefined removes the attribute; false is written as "false".
function aria(element, attributes) {
  for (const [name, value] of Object.entries(attributes))
    if (value == null) element.removeAttribute(`aria-${name}`);
    else element.setAttribute(`aria-${name}`, String(value));
  return element;
}

// Every dialog gets a close icon (top right) and closes on Esc. Both are the same as pressing Cancel:
// the dialog's value is "cancel", so nothing is saved or run. A dialog with data-confirm-discard asks first, on all three
// (icon, Esc, its Cancel button), when something was typed or changed in it.
function addCloseControls(dialog) {
  if (dialog.querySelector(':scope > .dialog-close')) return;
  const asks = () => dialog.dataset.confirmDiscard && unsavedDialogs.has(dialog);
  const cancel = async () => {
    if (asks() && !await askYesNo('What you entered has not been saved.', { title: 'Discard your changes?', okLabel: 'Discard', cancelLabel: 'Keep editing', danger: true })) return;
    dialog.close('cancel');
  };
  dialog.prepend(h('button', { type: 'button', class: 'dialog-close', title: 'Close (Esc)', 'aria-label': 'Close', onclick: cancel }, '✕'));
  dialog.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    // in a filled search box Esc empties the box, as on a page (searchShortcuts); the next Esc closes
    const box = event.target;
    if (box.type === 'search' && box.value) { box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); return; }
    cancel();
  });
  dialog.addEventListener('click', event => {
    if (!asks() || !event.target.closest('button[value=cancel]')) return;
    event.preventDefault();
    cancel();
  });
}

// A dialog where something was typed or changed and not saved yet: closing the tab or the browser then asks first.
// (The browser words that question itself; it can only offer "Leave" or "Stay".) Dialogs that only ask a question or
// for a passphrase are not watched: they set data-no-guard, and the run-confirmation dialog is named here.
const unsavedDialogs = new Set();
function watchUnsaved(dialog) {
  if (dialog.id === 'confirm-dialog' || dialog.dataset.noGuard) return;
  const mark = () => unsavedDialogs.add(dialog);
  dialog.addEventListener('input', mark);
  dialog.addEventListener('change', mark);
  dialog.addEventListener('close', () => unsavedDialogs.delete(dialog), { once: true });
}
window.addEventListener('beforeunload', event => {
  if ([...unsavedDialogs].some(dialog => dialog.open)) { event.preventDefault(); event.returnValue = ''; }
});

// Where the cursor starts in a dialog: in what the person came to fill (data-focus, else the first field), and in a
// question with nothing to fill, on the safe answer. Without this the browser picks the close icon.
function focusFirst(dialog) {
  const usable = element => !element.disabled && !element.readOnly && !element.closest('[hidden]');
  const target = [...dialog.querySelectorAll('[data-focus]')].find(usable)
    ?? [...dialog.querySelectorAll('input, select, textarea')].find(usable)
    ?? dialog.querySelector('button[value=cancel]');
  target?.focus();
}

// Show a <dialog>, resolve with the value of the button that closed it.
function openDialog(dialog) {
  addCloseControls(dialog);
  watchUnsaved(dialog);
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
    dialog.returnValue = 'cancel';
    dialog.showModal();
    focusFirst(dialog);
  });
}

// Copy text to the clipboard and flash "Copied" on the button that was clicked.
// The one way to the clipboard. A browser, or a company's rules for it, may refuse it: that is said here, once, so no press
// ever does nothing. It never throws; false means nothing was copied.
async function writeClipboard(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (error) {
    showError(`Your browser did not allow copying, so nothing was copied (${error.message}). Check this page’s clipboard permission in the browser.`);
    return false;
  }
}

// Copies, and marks the pressed button for a moment.
async function copyText(text, button) {
  if (!await writeClipboard(text)) return false;
  const original = [...button.childNodes];       // kept as they are: a button may hold a drawn icon
  button.textContent = button.classList.contains('icon-btn') ? '✔' : 'Copied ✔';      // an icon button is too small for the word
  setTimeout(() => { button.replaceChildren(...original); }, 1500);
  return true;
}

// Our own icons, drawn here as lines (nothing is downloaded or licensed from anyone). Their colours are classes in app.css, so they follow
// the theme. In a page write <span data-icon="export"></span>; in code call drawnIcon('copy').
const DRAWN_ICONS = {
  // export: an arrow leaving the page; import: an arrow going into it
  export: [['M6.5 5.5V2.5a1 1 0 0 1 1-1h4l3 3v9a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V12M11.5 1.5v3h3'], ['M10.5 8.5h-9M4 6 1.5 8.5 4 11', 'ico-blue']],
  import: [['M6.5 5.5V2.5a1 1 0 0 1 1-1h4l3 3v9a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V12M11.5 1.5v3h3'], ['M1.5 8.5h9M8 6l2.5 2.5L8 11', 'ico-green']],
  file: [['M3.5 1.5h6l3 3v10h-9z'], ['M9.5 1.5v3h3', 'ico-blue']],
  folder: [['M1.5 12.5v-9h4l1.5 2h7.5v7z'], ['M1.5 7.5h13', 'ico-blue']],
  copy: [['M3.5 11.5h-1v-10h7v1'], ['M5.5 4.5h5l3 3v7h-8zM10.5 4.5v3h3']],
  duplicate: [['M3.5 11.5h-1v-10h7v1'], ['M5.5 4.5h5l3 3v7h-8zM10.5 4.5v3h3'], ['M9.5 8.5v4M7.5 10.5h4', 'ico-green']],
  delete: [['M2 4h12M6 4V2.5h4V4'], ['M3.5 4l.8 10.5h7.4L12.5 4M6.5 6.5v5.500M9.5 6.5v5.500', 'ico-red']],
  edit: [['M2.5 13.5 3.2 10.4 10.9 2.7a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2L5.6 12.8z'], ['M9.5 4.1l2.4 2.4', 'ico-blue']],
  table: [['M1.5 3.5a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1V6h-13z', 'ico-fill-blue'], ['M1.5 3.5v9a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-9M1.5 9.8h13M6 6v7.5M10.5 6v7.5']],
  cards: [['M2 2h5v5H2z', 'ico-fill-blue'], ['M9 2h5v5H9z', 'ico-fill-green'], ['M2 9h5v5H2z', 'ico-fill-amber'], ['M9 9h5v5H9z', 'ico-fill-violet']],
};
function drawnIcon(name) {
  const draw = (tag, attributes) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const svg = draw('svg', { viewBox: '0 0 16 16', class: `ico ico-${name}`, 'aria-hidden': 'true', focusable: 'false' });
  svg.append(...DRAWN_ICONS[name].map(([d, colour]) => draw('path', colour ? { d, class: colour } : { d })));
  return svg;
}
for (const place of document.querySelectorAll('[data-icon]')) place.replaceWith(drawnIcon(place.dataset.icon));

// ☰ menu: light, dark, another theme, or what the computer uses (theme.js).
function themePicker() {
  const picker = h('div', { class: 'menu-theme' }, h('span', { class: 'muted small' }, 'Theme'));
  const buttons = [['system', 'Auto', 'Follow the computer'], ['light', 'Light', 'Light theme'], ['dark', 'Dark', 'Dark theme'], ['purple', 'Purple', 'Purple theme: light, with violet'],
    ['orange', 'Orange', 'Orange theme: light, with bright orange'], ['midnight', 'Midnight', 'Midnight blue theme: deep blue, for the dark']].map(([key, name, title]) => {
    const button = h('button', { type: 'button', class: 'theme-btn', title, onclick: () => { applyTheme(key); mark(); } }, name);
    button.dataset.themeChoice = key;
    return button;
  });
  const mark = () => buttons.forEach(b => { const on = b.dataset.themeChoice === themeChoice(); b.classList.toggle('on', on); aria(b, { pressed: on }); });
  picker.append(h('span', { class: 'segmented' }, buttons));
  mark();
  return picker;
}

// What the address asks this page to do (?find=, ?new=1 ...), read once: it is removed so that a reload does not do it again.
function takeQuery(name) {
  const params = new URLSearchParams(location.search);
  const value = params.get(name);
  if (value !== null) {
    params.delete(name);
    history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : '') + location.hash);
  }
  return value;
}

// A small icon button. The tooltip (title) says what it does; aria-label gives screen readers the same words.
// extraClass 'danger' turns the icon red on hover (delete / remove).
function iconButton(icon, title, onclick, extraClass = '') {
  const button = h('button', { class: `icon-btn ${extraClass}`.trim(), type: 'button', title, onclick }, icon);
  button.setAttribute('aria-label', title);
  return button;
}

// A box with its own small buttons inside, at its right end (show, copy): the one way a box carries buttons. A button about
// the whole field (lock, remove) stays outside the box.
const boxWithTools = (input, ...tools) => h('span', { class: 'box-tools' }, input, ...tools);

// A secret an eye has put on screen hides itself again after a while, wherever it is shown.
const SHOWN_FOR_MS = 30000;
const shownSince = new Map();          // what an eye shows -> since when

// The eye of a secret: open while the text is hidden, covered while it shows. The same everywhere.
function setEye(button, shown) {
  button.classList.add('eye');
  button.textContent = shown ? '🙈' : '👁';
  aria(button, { pressed: Boolean(shown) });          // a caller may hand over the shown text itself
  timeEye(button, Boolean(shown));
}

// Starts or stops the time of a shown secret. When it is up the eye is pressed for the person: the page's own code hides the
// value, and nothing else hears that press (an open menu stays open). A page that draws a row again says what its eye shows,
// so that the new button does not give the secret more time.
function timeEye(button, shown) {
  const what = button.shows ?? button;
  clearTimeout(button.hiding);
  if (!shown) { shownSince.delete(what); return; }
  if (!shownSince.has(what)) shownSince.set(what, Date.now());
  button.hiding = setTimeout(() => { if (button.isConnected) button.dispatchEvent(new MouseEvent('click')); },
    Math.max(0, shownSince.get(what) + SHOWN_FOR_MS - Date.now()));
}

// Every eye is made here, so each one says from the start whether the value is shown. what: a name for the value, for an eye
// on a row that is drawn again while the value is shown.
function eyeButton(title, onclick, { shown = false, extraClass = '', what = null } = {}) {
  const button = iconButton('👁', title, onclick, extraClass);
  button.shows = what;
  setEye(button, shown);
  return button;
}

// A password box of a pop-up: its name in grey inside, as in a search box, and the eye at its right end. conceal() hides
// the text again, for a pop-up that is opened more than once.
function passwordBox(name, input) {
  input.placeholder = name;
  aria(input, { label: name });
  const eye = eyeButton('Show or hide the password', () => show(input.type === 'password'));
  const show = shown => { input.type = shown ? 'text' : 'password'; setEye(eye, shown); };
  show(false);
  const box = boxWithTools(input, eye);
  box.conceal = () => show(false);
  return box;
}

// What a saved value is called on screen: a secret, or (when it is not encrypted) config.
const kindWord = item => (item.isSecret ? 'secret' : 'config');

// A tags box: chips plus a text field that suggests tags that already exist.
// Returns { element, getTags(), chosen() }: getTags() also takes what is still typed in the box (use it when saving on request),
// chosen() only reads the tags already added (use it in anything that runs while the person types). Tags are shared by every kind of item.
function tagInput(initial, knownTags) {
  let tags = [...initial];
  const chips = h('span', { class: 'tag-chips' });
  const listId = 'tags-' + Math.random().toString(36).slice(2);
  const input = h('input', { placeholder: 'Add a tag, press Enter', autocomplete: 'off' });
  input.setAttribute('list', listId);

  // Removing a tag is a change like typing is: a dialog with unsaved changes must notice it (watchUnsaved).
  const changed = () => chips.dispatchEvent(new Event('change', { bubbles: true }));
  function render() {
    chips.replaceChildren(...tags.map(tag => h('span', { class: 'badge tag' }, tag,
      h('button', { type: 'button', class: 'x', title: 'Remove', onclick: () => { tags = tags.filter(t => t !== tag); render(); changed(); } }, '×'))));
  }
  function addPending() {
    const tag = input.value.trim().replace(/,+$/, '').trim();
    if (tag && !tags.some(t => t.toLowerCase() === tag.toLowerCase())) { tags.push(tag); render(); }
    input.value = '';
  }
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addPending(); }
    else if (e.key === 'Backspace' && input.value === '' && tags.length) { tags.pop(); render(); changed(); }
  });
  input.addEventListener('blur', addPending);
  render();

  return {
    element: h('div', { class: 'tag-input' }, chips, input, h('datalist', { id: listId }, knownTags.map(t => h('option', { value: t })))),
    getTags: () => { addPending(); return [...tags]; },
    chosen: () => [...tags],
  };
}

// ---------- shared by the list pages (Quick Notes, Bookmarks) ----------

// A text with the words of a search marked (<mark>): text nodes and elements, never HTML. Needs text-match.js on the page.
const marked = (text, words, isTitle = false) => highlightParts(text, words, isTitle).map(part => part.hit ? h('mark', {}, part.text) : part.text);

// The tags of one item in a list: the first few as badges and "+N" for the rest (their names on hover), so an item with many tags
// stays short. A tag that the search found comes first: it is the reason the item is shown. Returns the elements to put in a row.
const TAGS_IN_ITEM = 3;
function itemTags(tags, words) {
  const found = tag => foundSpans(tag, words).length > 0;
  const ordered = [...tags.filter(found), ...tags.filter(tag => !found(tag))];
  const rest = ordered.slice(TAGS_IN_ITEM);
  return [...ordered.slice(0, TAGS_IN_ITEM).map(tag => h('span', { class: 'badge tag' }, marked(tag, words))),
    ...(rest.length ? [h('span', { class: 'muted small more-tags', title: rest.join(', ') }, `+${rest.length}`)] : [])];
}

// How many items carry each tag: Map tag -> count (items have a tags array).
const tagCounts = items => { const counts = new Map(); for (const item of items) for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1); return counts; };

// The tag filter of a list page. Many tags would fill the page, so at first only the most used few are shown (and the chosen one,
// always, so the filter can be seen and cleared); "＋ N more" opens all of them in a small scrolling box with a filter box.
// update(counts, active): counts is a Map tag -> number of items; onPick(tag) is told which chip was clicked (the page toggles it).
function tagFilter(container, { onPick, shown = 8 }) {
  let counts = new Map(), active = '', open = false, filterText = '';

  function draw() {
    const byUse = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b));
    const chip = tag => aria(h('button', { type: 'button', class: 'chip' + (tag === active ? ' on' : ''), title: `${counts.get(tag)} item${counts.get(tag) === 1 ? '' : 's'}`, onclick: () => onPick(tag) }, tag), { pressed: tag === active });
    const hidden = Math.max(0, byUse.length - shown);
    if (!hidden) { open = false; filterText = ''; }
    const toggle = label => {
      const button = h('button', { type: 'button', class: 'chip more', title: open ? 'Show only the most used tags' : 'Show every tag', onclick: () => { open = !open; filterText = ''; draw(); } }, label);
      button.setAttribute('aria-expanded', String(open));
      return button;
    };
    if (!open) {
      const few = byUse.slice(0, shown);
      if (active && !few.includes(active)) few.push(active);
      container.replaceChildren(...few.map(chip), ...(hidden ? [toggle('＋ ' + hidden + ' more')] : []));
      return;
    }
    const filter = h('input', { type: 'search', placeholder: 'Filter tags…', value: filterText, autocomplete: 'off',
      oninput: () => { filterText = filter.value; draw(); filter.focus(); filter.setSelectionRange(filterText.length, filterText.length); } });
    filter.setAttribute('aria-label', 'Filter tags');
    const matching = byUse.filter(t => foldText(t).includes(foldText(filterText.trim())));
    container.replaceChildren(filter,
      h('div', { class: 'tag-scroll' }, matching.length ? matching.map(chip) : h('span', { class: 'muted small' }, 'No tag matches.')),
      toggle('Show fewer'));
  }
  return { update(newCounts, newActive) { counts = newCounts; active = newActive; draw(); } };
}

// Deleting several things at once (the list pages): no question, one Undo for all that went, and one that cannot be deleted
// does not stop the rest. remove / restore are called with one item each; refresh(gone) redraws the list.
async function deleteMany(items, { noun, remove, restore, refresh }) {
  const gone = [], failed = [];
  for (const item of items) {
    try { await remove(item); gone.push(item); }
    catch (error) { failed.push(error.message); }
  }
  await Promise.resolve(refresh(gone)).catch(error => showError(error.message));
  if (gone.length) showToast(`Deleted ${gone.length} ${noun}${gone.length === 1 ? '' : 's'}.`, {
    actionLabel: 'Undo', ms: 10000,
    onAction: async () => {
      try { for (const item of gone) await restore(item); }
      catch (error) { showError(error.message); }
      await Promise.resolve(refresh([])).catch(error => showError(error.message));
    },
  });
  if (failed.length) showError(`${failed.length} could not be deleted: ${failed[0]}`);
}

// What to say about a data folder that was typed (the answer of GET /api/setup/folder). moved: there is one in use now.
function folderNews(result, moved) {
  const stays = moved ? ' Nothing is moved: what you have now stays where it is.' : '';
  if (result.contents === 'data' || result.foundExisting) return `Found existing ${PRODUCT.name} data here: what it holds is used.${stays}`;
  if (result.contents === 'other') return `This folder has other files but no ${PRODUCT.name} data: you start with nothing, and ${PRODUCT.name} adds its files here.${stays}`;
  return `This is a new, empty folder: you start with nothing in it.${stays}`;
}

// Scrolls a list that scrolls on its own, and nothing else (scrollIntoView would move the page too), until the item is in view.
function scrollWithin(box, item) {
  if (!item) return;
  const frame = box.getBoundingClientRect(), at = item.getBoundingClientRect();
  if (at.top < frame.top) box.scrollTop -= frame.top - at.top;
  else if (at.bottom > frame.bottom) box.scrollTop += at.bottom - frame.bottom;
}

// A small menu (a <details>) whose items are buttons: items = [{ text, title, onclick, danger }]. It closes after a choice, on Esc and
// on a click anywhere else (the listeners below serve every menu of the page, including a hand-made <details class="menu">).
function actionMenu(label, ariaLabel, items) {
  const summary = h('summary', { class: 'icon-btn menu-btn', title: ariaLabel }, label);
  summary.setAttribute('aria-label', ariaLabel);
  return h('details', { class: 'menu' }, summary, h('div', { class: 'menu-items' },
    items.map(item => h('button', { type: 'button', class: 'menu-item' + (item.danger ? ' danger' : ''), title: item.title ?? item.text, onclick: item.onclick }, item.text))));
}
document.addEventListener('click', event => {
  for (const menu of document.querySelectorAll('details.menu[open]')) if (!menu.contains(event.target) || event.target.closest('.menu-items button')) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') for (const menu of document.querySelectorAll('details.menu[open]')) menu.open = false;
});

// Is the person typing there? Then "/" and "?" are just characters. A tick box or a button takes no text.
const isTyping = target => target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName)
  || target.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(target.type);

// Keyboard for a page with a search box: / jumps to it (unless a text box has the focus, or a dialog is open: then it is just a
// character), Alt+N calls onNew (Ctrl+N belongs to the browser: it opens a window and a page cannot change that), Esc in the box clears it.
// Focusing never scrolls the page (a plain focus() scrolled a long note to another place). beforeFocus runs first (leave full screen).
function searchShortcuts(input, { onNew, beforeFocus } = {}) {
  const anyDialog = () => document.querySelector('dialog[open]');
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented) return;
    if (onNew && event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyN' && !anyDialog()) { event.preventDefault(); onNew(); return; }
    if (event.key === '/' && !isTyping(event.target) && !event.ctrlKey && !event.metaKey && !event.altKey && !anyDialog()) {
      event.preventDefault();
      beforeFocus?.();
      input.focus({ preventScroll: true });
    }
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape' && input.value) { event.preventDefault(); input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); }
  });
}

// Up / Down move through a page's list. From the box above it Down goes in, and Up from the first entry goes back. `entries` picks the entries
// inside `list`, in order; `focusOf` says which control of an entry takes the keyboard (Enter and Space then do what they always did there).
function arrowList(box, list, entries, focusOf = entry => entry) {
  // what is folded away under a closed section is skipped; the section's own heading stays
  const shown = () => [...list.querySelectorAll(entries)].filter(entry => !entry.parentElement.closest('details:not([open]) > :not(summary)'));
  function go(entry) {
    const control = focusOf(entry);
    control.focus({ preventScroll: true });
    if (list.scrollHeight > list.clientHeight && getComputedStyle(list).overflowY === 'auto') scrollWithin(list, control);      // a list with its own scrollbar: the page stays put
    else control.scrollIntoView?.({ block: 'nearest' });
  }
  const plain = event => ['ArrowDown', 'ArrowUp'].includes(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !event.defaultPrevented;
  box.addEventListener('keydown', event => {
    if (!plain(event) || event.key !== 'ArrowDown' || !shown().length) return;
    event.preventDefault();
    go(shown()[0]);
  });
  list.addEventListener('keydown', event => {
    if (!plain(event) || isTyping(event.target) || event.target.closest('.menu-items')) return;
    const all = shown(), at = all.findIndex(entry => entry.contains(event.target));
    if (at < 0) return;
    event.preventDefault();
    if (event.key === 'ArrowDown') go(all[Math.min(at + 1, all.length - 1)]);
    else if (at === 0) box.focus({ preventScroll: true });
    else go(all[at - 1]);
  });
}

// One icon per kind of thing, the same on Home and in the search (the features say which: features.js).
function typeIcon(kind) {
  const icon = h('span', { class: 'type-icon', title: kind }, TYPE_ICONS[kind]);
  icon.setAttribute('role', 'img');
  icon.setAttribute('aria-label', kind);
  return icon;
}

// Pinned is a gold star everywhere: before the name of a pinned item, and on the Pin / Unpin buttons.
const pinStar = (pinned = true) => h('span', { class: 'pin-star', title: pinned ? 'Pinned' : null }, pinned ? '★' : '☆');
// !!: an item that was never pinned may come with no "pinned" at all, which must not draw the filled star
const pinLabelParts = pinned => [pinStar(!!pinned), pinned ? ' Unpin' : ' Pin'];
// Search everything can pin from any page: the page behind it shows it. `redraw` gets { url, pinned } of what was pinned.
const onPinned = redraw => document.addEventListener('pinned-changed',
  event => Promise.resolve(redraw(event.detail)).catch(error => showError(`Could not show the change: ${error.message}`)));
const pinnedMark = pinned => (pinned ? [pinStar(), ' '] : []);

// Opens each { url, name } in a tab of its own. Browsers usually let one click open only ONE new tab and block the rest as
// pop-ups; window.open tells us when that happens (it returns null), so the blocked ones are listed to click one at a time.
function openTabs(items) {
  const blocked = [];
  for (const item of items) {
    const tab = window.open(item.url, '_blank');
    if (tab) { try { tab.opener = null; } catch { /* silent-ok: a cross-origin tab has nothing to detach */ } }
    else blocked.push(item);
  }
  if (blocked.length) showBlockedTabs(blocked, items.length);
  return blocked;
}

function showBlockedTabs(blocked, total) {
  const dialog = h('dialog', { class: 'wide' }, h('form', { method: 'dialog' },
    h('div', {}, h('h3', {}, `Your browser opened ${total - blocked.length} of ${total} tabs`),
      h('p', { class: 'muted small', style: 'margin:0' }, 'Browsers block extra tabs opened from a single click. Click a link below to open it.'),
      h('p', { class: 'small', style: 'margin:8px 0 0' }, h('b', {}, 'To open them all at once next time: '),
        `click the pop-up blocked icon at the right of the address bar, choose “Always allow pop-ups from ${location.host}”, then try again. You only need to do this once.`)),
    h('div', { class: 'blocked-links' }, blocked.map(item =>
      h('a', { class: 'bm-link', href: item.url, target: '_blank', rel: 'noopener noreferrer', title: item.url }, item.name))),
    h('div', { class: 'buttons' }, h('button', { class: 'btn', value: 'cancel' }, 'Close'))));
  document.body.append(dialog);
  openDialog(dialog).then(() => dialog.remove());
}

// The picture a data: address holds ("data:image/png;base64,..."), decoded here: the page's security policy lets fetch() reach
// this app only. Base64 is how a picture's bytes are written there; anything else is not one (it throws).
function fromDataAddress(address) {
  const comma = address.indexOf(',');
  const [type, ...options] = address.slice('data:'.length, comma).split(';');
  if (!options.includes('base64')) throw new Error('Not a base64 address.');
  return new Blob([Uint8Array.from(atob(address.slice(comma + 1)), c => c.charCodeAt(0))], { type: type.toLowerCase() });
}

// A picture by itself in a new tab ("full size"). A browser does not open a data: address that way, so it goes as a blob: only
// photo-like pictures, never an SVG, which as a page of its own could hold script.
function openPicture(address) {
  const opened = !address.startsWith('data:') ? address
    : /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(address) ? URL.createObjectURL(fromDataAddress(address)) : null;
  if (opened) window.open(opened, '_blank', 'noopener');
}

// Hands the person a .json file to save: built in the page, nothing goes to the server.
function downloadText(text, fileName, type = 'application/json') {
  downloadBlob(new Blob([text], { type }), fileName);
}

function downloadBlob(blob, fileName) {
  const link = h('a', { href: URL.createObjectURL(blob), download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
}

// ---------- the menu in the top bar (on every page), and which data folder is in use ----------
function stoppedScreen(title, ...lines) {
  document.body.replaceChildren(h('main', { class: 'home' }, h('h1', {}, title), lines));
}

async function quitApp() {
  // what a feature wants said before the program stops (features.js: quitNote)
  const notes = await Promise.all(featureParts('quitNote').map(note => note.text().catch(() => null)));     // silent-ok: a note that cannot be read must not stop Quit
  if (!await askYesNo(['These pages will not work until you start it again.', ...notes.filter(Boolean)].join(' '), { title: `Stop ${PRODUCT.name}?`, okLabel: `Stop ${PRODUCT.name}`, danger: true })) return;
  try { await api('/api/shutdown', {}); } catch { /* the server may close before replying */ }
  stoppedScreen(`${PRODUCT.name} has stopped`, h('p', { class: 'muted' }, `You can close this tab. Start ${PRODUCT.name} again with start.bat / start.sh.`));
}

// The server runs on as a new process with a new session token: the page reloads itself once it sees a different one.
async function restartApp() {
  if (!await askYesNo('It takes a few seconds. Secrets will be locked again.', { title: `Restart ${PRODUCT.name} now?`, okLabel: 'Restart now', cancelLabel: 'Later' })) return;
  let url;
  try { url = (await api('/api/restart', {})).url; }
  catch (error) { await showError(error.message, 'Cannot restart'); return; }
  if (new URL(url).port !== location.port) {
    // another address: the browser may not ask it from this page, so the new server opens its own tab
    stoppedScreen(`${PRODUCT.name} is restarting on a new address`,
      h('p', {}, 'It opens in a new tab. If it does not, go to ', h('a', { href: url }, url), '.'),
      h('p', { class: 'muted' }, 'You can close this tab.'));
    return;
  }
  const oldToken = document.querySelector('meta[name="app-token"]').content;
  stoppedScreen(`Restarting ${PRODUCT.name}…`, h('p', { class: 'muted', role: 'status' }, 'This page reloads by itself.'));
  const giveUpAt = Date.now() + 180000;
  const look = async () => {
    try {
      const page = await (await fetch('/index.html', { cache: 'no-store' })).text();
      const token = /name="app-token" content="([0-9A-F]+)"/.exec(page)?.[1];
      if (token && token !== oldToken) { location.reload(); return; }
    } catch { /* silent-ok: not up yet; the time limit below reports it */ }
    if (Date.now() < giveUpAt) { setTimeout(look, 1000); return; }
    stoppedScreen(`${PRODUCT.name} has not come back`, h('p', {}, `Look at its window (or ${PRODUCT.slug}.log when it was started hidden), then start it again.`));
  };
  setTimeout(look, 1000);
}

async function openDataFolder() {
  try { await api('/api/open-data-folder', {}); }
  catch (error) { await showError(error.message); }
}

// The whole data folder as one zip, saved by the browser wherever downloads go.
async function backUpData() {
  if (!await askYesNo('Everything in your data folder goes into one zip file. Secrets stay encrypted (you still need your master password to read them), but everything else can be read by anyone who has the file. Keep it somewhere safe.',
    { title: 'Back up my data', okLabel: 'Download backup' })) return;
  try {
    const token = document.querySelector('meta[name="app-token"]').content;
    const response = await fetch('/api/backup', { method: 'POST', headers: { 'X-Auth-Token': token } });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `Request failed (${response.status})`);
    const now = new Date(), two = n => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
    downloadBlob(await response.blob(), `${PRODUCT.name}-backup-${stamp}.zip`);
  } catch (error) { await showError(error.message, 'No backup was made'); }
}

// The page links that fit stay in the top bar; the others are listed in the ☰ menu. The search box gives up its width first
// (app.css), and the page you are on is the last to leave the bar.
function fitPageLinks(bar, links, copies, pages) {
  if (!bar) return;
  const leaving = [...links].reverse().sort((a, b) => a.classList.contains('current') - b.classList.contains('current'));
  const last = bar.lastElementChild;
  const spills = () => last.getBoundingClientRect().right > bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight) + 0.5;
  const fit = () => {
    links.forEach(link => { link.hidden = false; });
    bar.classList.remove('tight');
    for (const link of leaving) {
      if (!spills()) break;
      if (link.classList.contains('current')) {                   // before the page you are on leaves, the search box gives more room
        bar.classList.add('tight');
        if (!spills()) break;
      }
      link.hidden = true;
    }
    copies.forEach((copy, i) => { copy.hidden = !links[i].hidden; });
    pages.hidden = copies.every(copy => copy.hidden);
  };
  fit();
  if (typeof ResizeObserver !== 'function') return;              // a browser without it: fitted once
  // the window, the Lock button appearing, a font arriving. One frame later: changing sizes inside the callback makes the browser report a loop.
  const observer = new ResizeObserver(() => requestAnimationFrame(fit));
  [bar, ...bar.children].forEach(element => observer.observe(element));      // the links too: a count can widen one
}

(() => {
  const slot = document.getElementById('app-menu');
  const settingUp = location.pathname.startsWith('/setup');     // before the first-run questions are answered there is only Quit
  let info = {};
  const about = () => {
    const product = info.product ?? {};
    const dialog = h('dialog', { class: 'about-dialog', 'aria-label': `About ${PRODUCT.name}` }, h('form', { method: 'dialog' },
      h('h3', {}, `About ${PRODUCT.name}`),
      h('p', { class: 'about-text' }, `${PRODUCT.name} - ${product.tagline ?? ''}\nVersion ${product.version ?? ''}\nBy ${product.publisher ?? ''}, created by ${product.developer ?? ''}\n`,
        product.supportEmail ? h('a', { href: `mailto:${product.supportEmail}` }, product.supportEmail) : '', '\n',
        product.linkedIn ? h('a', { href: product.linkedIn, target: '_blank', rel: 'noopener noreferrer' }, `LinkedIn: ${product.developer ?? ''}`) : '',
        `\n`),
      h('p', { class: 'about-folder' }, h('b', {}, 'Data folder:'), ' ', h('code', { class: 'about-path' }, info.dataFolder ?? '(not chosen yet)')),
      h('p', { class: 'about-folder' }, h('b', {}, 'Program folder:'), ' ', h('code', { class: `about-path${info.inDownloads ? ' warn-text' : ''}` }, info.appFolder ?? ''),
        info.inDownloads ? h('span', { class: 'warn-text' }, 'In Downloads, which people often clear out.') : null),
      h('p', { class: 'about-text' }, `Port: ${info.port ?? ''}\n.NET ${info.version ?? ''}`),
      h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, 'OK'))));
    dialog.dataset.noGuard = '1';
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    addCloseControls(dialog);
    dialog.showModal();
  };
  const items = settingUp ? [{ text: '⏻ Quit', onclick: quitApp, danger: true }] : [
    { text: ['🔎 Search everything ', h('kbd', {}, keyName('Ctrl+K'))], title: `Find ${nounList(featureParts('search').map(part => part.noun))}`, onclick: () => openQuickSearch() },
    { text: ['⌨ Keyboard shortcuts ', h('kbd', {}, '?')], title: 'What you can do from the keyboard', onclick: () => showKeysHelp() },
    { text: '⚙ Settings', onclick: () => location.assign('/settings.html') },
    { text: '📂 Open data folder', onclick: openDataFolder },
    { text: '💾 Back up my data', title: 'Save everything in your data folder as one zip file', onclick: backUpData },
    { text: 'ℹ About', onclick: about },
    { text: '↻ Restart', onclick: () => restartApp(), title: `Restart ${PRODUCT.name}` },
    { text: '⏻ Quit', onclick: quitApp, title: `Stop ${PRODUCT.name}`, danger: true },
  ];
  const label = h('span', { class: 'menu-label', id: 'menu-about-data' });
  if (slot) {
    const menu = actionMenu('☰', 'Menu: settings, restart, quit', items);
    menu.classList.add('app-menu');
    menu.querySelector('summary').className = 'btn small';
    // in a narrow window the top bar has no room for the page links: the menu carries them (app.css shows one or the other)
    const links = [...document.querySelectorAll('.topbar .nav a')];
    const copies = links.map(a => h('a', { class: 'menu-link' + (a.classList.contains('current') ? ' current' : ''), href: a.getAttribute('href') }, a.textContent));
    const pages = h('div', { class: 'menu-pages' }, copies);
    menu.querySelector('.menu-items').prepend(pages);
    if (!settingUp) menu.querySelector('.menu-items').prepend(label);
    menu.querySelector('.menu-items').append(themePicker());
    slot.append(menu);
    fitPageLinks(slot.closest('.topbar'), links, copies, pages);
  }
  const restart = [...document.querySelectorAll('#app-menu .menu-item')].find(b => b.textContent.includes('Restart'));
  if (restart) restart.disabled = true;                           // until the server says it can

  // The data folder is on the logo's tooltip and in the menu on every page, and in the footer where a page has one.
  api('/api/info')
    .then(reply => {
      info = reply;
      if (info.needsSetup && !settingUp) { location.replace('/setup.html'); return; }
      const folder = info.dataFolder ?? '(not chosen yet)';
      const brand = document.querySelector('.topbar .brand');
      if (brand) brand.title = `Home · Your data folder: ${folder}`;
      const line = document.getElementById('data-folder');
      if (line) line.textContent = folder;
      label.textContent = `Port ${info.port} · ${folder}`;
      if (restart) {
        restart.disabled = !info.canRestart;
        if (!info.canRestart) restart.title = `Only a ${PRODUCT.name} started by a start script can restart itself.`;
      }
    })
    .catch(() => {});              // silent-ok: only labels; a page that cannot reach the product reports it from its own calls
})();

// Ask for one line of text in a small dialog. Resolves with the text, or null if cancelled.
function askText({ title, label, value = '', help = '', okLabel = 'OK' }) {
  return new Promise(resolve => {
    const input = h('input', { value, autocomplete: 'off' });
    const error = h('div', { class: 'error-text' });
    const ok = h('button', { class: 'btn primary', value: 'ok' }, okLabel);
    const dialog = h('dialog', {}, h('form', { method: 'dialog' },
      h('div', {}, h('h3', {}, title), help ? h('p', { class: 'muted small', style: 'margin:0' }, help) : null),
      h('label', {}, label, input),
      error,
      h('div', { class: 'buttons' }, ok, h('button', { class: 'btn', value: 'cancel' }, 'Cancel'))));
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'ok' && input.value.trim() ? input.value.trim() : null); });
    dialog.dataset.noGuard = '1';                 // one short line: nothing worth a warning
    document.body.append(dialog);
    addCloseControls(dialog);
    dialog.returnValue = 'cancel';
    dialog.showModal();
    input.select();
  });
}

// Tell the person something went wrong (or that an action cannot go ahead) in the app's own dialog.
// Used instead of the browser's alert(): it matches the other dialogs, can be styled and can be tested.
// The message is inserted as text. Resolves when the person closes it.
function showError(message, title = 'Something went wrong') {
  return new Promise(resolve => {
    const dialog = h('dialog', { class: 'message-dialog', role: 'alertdialog', 'aria-label': title },
      h('form', { method: 'dialog' },
        h('h3', {}, title),
        h('p', { class: 'message-text' }, String(message)),
        h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, 'OK'))));
    dialog.dataset.noGuard = '1';                 // nothing typed here: never worth an "unsaved changes" warning
    dialog.addEventListener('close', () => { dialog.remove(); resolve(); });
    document.body.append(dialog);
    addCloseControls(dialog);
    dialog.returnValue = 'cancel';
    dialog.showModal();
    dialog.querySelector('button[value=ok]').focus();
  });
}

// Ask a yes / no question in the app's own dialog (instead of the browser's confirm()). Resolves true for the OK button,
// false for Cancel, Esc or the close icon. The message is inserted as text; a blank line starts a new paragraph.
// okLabel says what will happen ("Delete", "Discard"); danger paints it red for something that cannot be undone.
// message: a text, or several parts (texts, and elements such as a shortList).
function askYesNo(message, { title = 'Are you sure?', okLabel = 'OK', cancelLabel = 'Cancel', danger = false } = {}) {
  return new Promise(resolve => {
    const dialog = h('dialog', { class: 'yes-no-dialog', role: 'alertdialog', 'aria-label': title },
      h('form', { method: 'dialog' },
        h('h3', {}, title),
        [message].flat().map(part => (part instanceof Node ? part : h('p', { class: 'message-text' }, String(part)))),
        h('div', { class: 'buttons' },
          h('button', { class: danger ? 'btn danger' : 'btn primary', value: 'ok' }, okLabel),
          h('button', { class: 'btn', value: 'cancel' }, cancelLabel))));
    dialog.dataset.noGuard = '1';                 // a question, nothing typed
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'ok'); });
    document.body.append(dialog);
    addCloseControls(dialog);
    dialog.returnValue = 'cancel';
    dialog.showModal();
    dialog.querySelector('button[value=cancel]').focus();      // the safe answer is the one Enter picks
  });
}

// A scrolling box that starts at 70% of its maximum height (see .resizable in app.css) and that the user can drag
// taller or shorter with the grip in its bottom-right corner, between a minimum and the full maximum.
// The browser's own drag handle writes a height into the box's style; that is the moment the 70% start cap is
// lifted (data-sized), so the drag can go all the way up to the maximum.
function makeResizable(box) {
  box.classList.add('resizable');
  new MutationObserver((_, observer) => {
    if (!box.style.height) return;
    box.dataset.sized = '1';
    observer.disconnect();
  }).observe(box, { attributes: true, attributeFilter: ['style'] });
  return box;
}

// A small message at the bottom of the page that goes away by itself. With actionLabel / onAction it offers one
// button (used for Undo). Only one toast shows at a time.
function showToast(message, { actionLabel, onAction, ms = 8000 } = {}) {
  document.querySelector('.toast')?.remove();
  const close = h('button', { class: 'toast-close', type: 'button', title: 'Dismiss', onclick: () => toast.remove() }, '✕');
  close.setAttribute('aria-label', 'Dismiss');
  const toast = h('div', { class: 'toast' }, h('span', {}, message),
    actionLabel ? h('button', { class: 'toast-action', type: 'button', onclick: () => { toast.remove(); onAction(); } }, actionLabel) : null, close);
  toast.setAttribute('role', 'status');
  document.body.append(toast);
  setTimeout(() => toast.remove(), ms);
}

// A list that can be of any length, in a pop-up, as one line: the first few, then "and 4 more", which opens all of them in a
// box that scrolls by itself, so the pop-up keeps its size (after whole sentences the button says "Show 4 more", as "and"
// would not follow a full stop). lead: what is said before them; join and end: what stands between them and after them. (How many fit: fittingNames in text-match.js.)
function shortList(lead, items, { join = ', ', end = '', className = 'muted small' } = {}) {
  const few = fittingNames(items);
  const line = h('p', { class: className });
  const element = h('div', { class: 'short-list' }, line);
  let open = false;
  const toggle = h('button', { type: 'button', class: 'link', onclick: () => { open = !open; draw(); } });
  const draw = () => {
    const rest = items.length - few;
    aria(toggle, { expanded: open });
    toggle.textContent = open ? 'Show fewer' : items[few - 1].endsWith('.') ? `Show ${rest} more` : `and ${rest} more`;
    line.replaceChildren(lead, ' ', ...(open ? [] : [items.slice(0, few).join(join), rest ? ' ' : end]), ...(rest ? [toggle] : []));
    element.querySelector('.pick-list')?.remove();
    if (open) element.append(h('div', { class: 'pick-list' }, h('div', { class: 'pick-scroll' }, items.map(item => h('div', { class: 'pick-row' }, item)))));
  };
  draw();
  return element;
}

// ---------- long lists ----------
// Rows drawn a piece at a time, so typing in a search box stays quick. All of them reach the page: "select all", the arrows
// and the browser's own find work as before. `box` is the list being drawn (a newer drawing of it stops the older one),
// `into` where the rows go. Only a search asks for steps; any other redraw is whole, so the page does not jump.
const FIRST_ROWS = 60, NEXT_ROWS = 200;
const drawingRows = new WeakMap();
const stopDrawing = box => clearTimeout(drawingRows.get(box));
function drawRows(box, into, items, row, inSteps = false) {
  stopDrawing(box);
  let drawn = inSteps ? FIRST_ROWS : items.length;
  into.replaceChildren(...items.slice(0, drawn).map(item => row(item)));
  const next = () => {
    into.append(...items.slice(drawn, drawn + NEXT_ROWS).map(item => row(item)));
    drawn += NEXT_ROWS;
    if (drawn < items.length) drawingRows.set(box, setTimeout(next));
  };
  if (drawn < items.length) drawingRows.set(box, setTimeout(next));
}

// ---------- one picked item ----------
// A page opened for one item (?id=, from Search everything and Home) shows just that item, with the way back to all. It
// lasts until the person searches or filters. `box` is the list (the note goes above it). Gives a function for each drawing:
// (what would be shown, all items, the filters as they are) -> what to show.
function onlyOneView(box, redraw) {
  let id = takeQuery('id'), filtersThen = null;
  const note = h('p', { class: 'muted small only-one', hidden: true }, 'Showing the item you picked. ',
    h('button', { type: 'button', class: 'link', onclick: () => { id = null; redraw(); } }, 'Show all'));
  box.before(note);
  return (matches, items, filters) => {
    const now = JSON.stringify(filters);
    filtersThen ??= now;
    const one = now === filtersThen ? items.filter(item => item.id === id) : [];
    if (!one.length) id = null;
    note.hidden = !one.length;
    return one.length ? one : matches;
  };
}
