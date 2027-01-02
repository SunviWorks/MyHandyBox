// MyHandyBox - developed by Aseem Sharma
// The To-Do page: one line to add (with an optional reminder), and the list grouped by when. See server/TodoStore.cs.
// The dialog, the chips and the link names are in todo-everywhere.js; the times and groups in todo-pure.js.

const $ = id => document.getElementById(id);
const GROUPS = [['pinned', 'Pinned'], ['overdue', 'Overdue'], ['today', 'Today'], ['upcoming', 'Upcoming'], ['nodate', 'No date'], ['done', 'Done']];
const REDRAW_MS = 60000;              // "In 25 min" and the groups move with the clock
let todos = [];
let targets = new Map();
let doneOpen = false;
let wanted = null;                    // the item a link from Home or the search asked for
let onlyOne = null;                   // and the list showing only that one (lists.js)
let loadNumber = 0;                   // an older, slower answer must not replace a newer one
let selecting = false;                // several at once: the box of a row then ticks it for Delete, not as done
const picked = new Set();
let activeTag = '';                   // the chosen chip: only what carries it is listed
const tagPicker = tagFilter($('todo-tags'), { onPick: tag => { activeTag = activeTag === tag ? '' : tag; render(); } });
let knownTags = [], tags = null;      // the tags box of the add form
function freshTagBox() {
  tags = tagInput([], knownTags);
  tags.element.querySelector('input').setAttribute('aria-label', 'Tags');
  $('todo-tag-input').replaceChildren(tags.element);
}

let chooser = null;
chooser = timeChooser({ onChange: () => showChosen() });
$('todo-when').replaceWith(chooser.element);
queueMicrotask(showChosen);
// the button and the line beside it say what will be saved
function showChosen() {
  if (!chooser) return;
  $('todo-submit').textContent = chooser.chosen() ? 'Add with reminder' : 'Add';
  $('todo-summary').textContent = chooser.summary();
}

$('todo-add').addEventListener('input', () => { $('todo-error').textContent = ''; });
$('todo-add').addEventListener('submit', async event => {
  event.preventDefault();
  const box = $('todo-text');
  try {
    await saveTodo({ text: box.value, ...chooser.times(), repeat: chooser.repeat(), tags: tags.getTags() });
    $('todo-error').textContent = '';
    box.value = '';
    chooser.reset();
    freshTagBox();
    box.focus();
    todoChanged();
  } catch (error) { $('todo-error').textContent = error.message; }
});

function row(item, group, words = []) {
  const tick = h('input', { type: 'checkbox', checked: selecting ? picked.has(item.id) : item.done,
    onchange: () => {
      if (!selecting) return completeTodo(item, tick.checked);
      if (tick.checked) picked.add(item.id); else picked.delete(item.id);
      updateSelection();
    } });
  aria(tick, { label: `${selecting ? 'Select' : 'Done'}: ${item.text}` });
  const remove = () => changeTodo(async () => {
    await api('/api/todo/delete', { id: item.id });
    showToast('Deleted.', { actionLabel: 'Undo', onAction: () => changeTodo(() => api('/api/todo/restore', { id: item.id })) });
  });
  const pin = () => changeTodo(() => api('/api/todo/pin', { id: item.id, pinned: !item.pinned }));
  const more = actionMenu('⋯', `Edit, pin, duplicate or delete: ${item.text}`, [{ text: 'Edit', onclick: () => todoDialog({ item }) }, { text: pinLabelParts(item.pinned), title: item.pinned ? 'Unpin' : 'Keep it at the top of the list', onclick: pin }, { text: [drawnIcon('duplicate'), ' Duplicate'], title: 'Duplicate', onclick: () => todoDialog({ copyOf: item }) }, { text: 'Delete', onclick: remove, danger: true }]);
  const element = h('li', { class: `todo-row ${group}` }, tick,
    h('div', { class: 'todo-main' }, h('span', {}, pinnedMark(item.pinned), h('span', { class: 'todo-text' }, marked(item.text, words, true))),
      h('span', { class: 'todo-meta' }, item.due && !item.done ? h('span', { class: 'todo-due small' }, `${group === 'overdue' ? '⚠' : '🔔'} ${whenText(item)}`) : null, item.repeat ? h('span', { class: 'todo-due small' }, `🔁 ${REPEAT_LABELS[item.repeat]}`) : null, linkView(item, targets), itemTags(item.tags ?? [], words))),
    group === 'overdue' && !selecting ? snoozeMenu(due => changeTodo(() => api('/api/todo/snooze', { id: item.id, due }))) : null,
    selecting ? null : more);
  element.dataset.id = item.id;
  return element;
}

const clearDone = () => changeTodo(async () => {
  const { ids } = await api('/api/todo/clear-done', {});
  showToast(`Cleared ${ids.length} done.`, { actionLabel: 'Undo', onAction: () => changeTodo(async () => { for (const id of ids) await api('/api/todo/restore', { id }); }) });
});

$('todo-calendar').addEventListener('click', async () => {
  try { downloadText((await api('/api/todo/calendar')).content, `${PRODUCT.slug}-todo.ics`, 'text/calendar'); }
  catch (error) { showError(`Could not make the calendar file: ${error.message}`); }
});

function render() {
  const list = $('todo-list');
  const focused = list.contains(document.activeElement) ? document.activeElement.closest('.todo-row')?.dataset.id : null;
  const now = new Date();
  // the chips are the tags in use; the chosen one narrows the list
  if (activeTag && !todos.some(item => item.tags?.includes(activeTag))) activeTag = '';
  tagPicker.update(tagCounts(todos.map(item => ({ tags: item.tags ?? [] }))), activeTag);
  const query = splitSearch($('todo-search').value), words = searchWords(query.text);
  const searching = words.length > 0 || query.dates.length > 0;
  let listed = todos.filter(item => (!activeTag || item.tags?.includes(activeTag))
    && dateMatches(item, query.dates, '', now) && matchesSearch({ name: item.text, tags: item.tags }, words));
  if (onlyOne) listed = onlyOne(listed, todos, [$('todo-search').value, activeTag]);
  for (const id of picked) if (!listed.some(item => item.id === id)) picked.delete(id);      // what is ticked is what is shown
  updateSelection();
  $('todo-count').textContent = searching ? `${listed.length} of ${todos.length}` : '';
  // pinned ones are together at the top, whenever they are due; a done one is under Done
  const sectionOf = item => (item.pinned && !item.done ? 'pinned' : groupOf(item, now));
  const sections = GROUPS.map(([key, title]) => {
    const items = listed.filter(item => sectionOf(item) === key)
      .sort((a, b) => (key === 'done' ? (b.doneAt ?? '').localeCompare(a.doneAt ?? '') : (a.at ?? a.due ?? a.createdAt ?? '').localeCompare(b.at ?? b.due ?? b.createdAt ?? '')));
    if (!items.length) return null;
    const rows = h('ul', {}, items.map(item => row(item, groupOf(item, now), words)));      // looks and snoozes by when it is due
    if (key !== 'done') return h('section', { class: `todo-group ${key}` }, h('h2', {}, title), rows);
    const done = h('details', { class: 'todo-group done', open: doneOpen || searching || items.some(item => item.id === wanted) }, h('summary', {}, `${title} (${items.length})`), rows, selecting ? null : h('button', { type: 'button', class: 'btn small clear-done', onclick: clearDone }, 'Clear done'));
    done.addEventListener('toggle', () => { if (!searching) doneOpen = done.open; });      // opened by a search is not the person's choice
    return done;
  }).filter(Boolean);
  list.replaceChildren(...(sections.length ? sections : [h('p', { class: 'muted' }, todos.length && (searching || activeTag) ? 'No to-do matches.' : 'Nothing to do yet. Type above and press Enter.')]));
  if (focused) list.querySelector(`.todo-row[data-id="${CSS.escape(focused)}"] input`)?.focus({ preventScroll: true });
}

function updateSelection() {
  $('todo-select-bar').hidden = !selecting;
  $('todo-select-text').textContent = `${picked.size} selected`;
  $('delete-todos').disabled = picked.size === 0;
  $('todo-select').setAttribute('aria-pressed', String(selecting));
}

function setSelecting(on) {
  selecting = on;
  picked.clear();
  render();
}

// what is on screen: a row folded away under Done is not ticked behind the person's back
const shownRows = () => [...$('todo-list').querySelectorAll('.todo-row')].filter(row => !row.closest('details:not([open])'));

async function deletePicked() {
  const chosen = todos.filter(item => picked.has(item.id));
  if (!chosen.length) return;
  $('delete-todos').disabled = true;
  await deleteMany(chosen, {
    noun: 'to-do',
    remove: async item => { await api('/api/todo/delete', { id: item.id }); picked.delete(item.id); },
    restore: item => api('/api/todo/restore', { id: item.id }),
    refresh: () => { todoChanged(); return load(); },
  });
  updateSelection();
}

$('todo-select').addEventListener('click', () => setSelecting(!selecting));
$('done-selecting-todos').addEventListener('click', () => setSelecting(false));
$('select-all-todos').addEventListener('click', () => { shownRows().forEach(row => picked.add(row.dataset.id)); render(); });
$('delete-todos').addEventListener('click', () => void deletePicked());

async function load() {
  const number = ++loadNumber;
  const items = await api('/api/todo');
  const names = await linkTargets(items);
  if (number !== loadNumber) return;
  [todos, targets] = [items, names];
  render();
}

const reload = () => load().catch(error => showError(`Could not load your to-dos: ${error.message}`));

// the arrows go to a to-do's tick box (Space ticks it); Down from the box where a new one is typed goes into the list
arrowList($('todo-text'), $('todo-list'), '.todo-row, summary:not(.menu-btn)', entry => (entry.tagName === 'SUMMARY' ? entry : entry.querySelector('input')));
$('todo-search').addEventListener('input', render);
searchShortcuts($('todo-search'));
document.addEventListener('todo-changed', reload);
onPinned(reload);
document.addEventListener('keydown', event => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.code !== 'KeyN' || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  $('todo-text').focus();
});
setInterval(() => { if (!$('todo-list').contains(document.activeElement)) render(); }, REDRAW_MS);

(async () => {
  wanted = takeQuery('item');
  if (wanted) onlyOne = onlyOneView($('todo-list'), render, { id: wanted, search: $('todo-search'), nameOf: item => item.text });
  const fresh = takeQuery('new');
  knownTags = await api('/api/tags').catch(() => []);      // silent-ok: without suggestions, tags can still be typed
  freshTagBox();
  await reload();
  const found = wanted && [...$('todo-list').querySelectorAll('.todo-row')].find(element => element.dataset.id === wanted);
  if (found) {
    found.classList.add('wanted');
    found.scrollIntoView?.({ block: 'center' });
  }
  if (fresh || !found) $('todo-text').focus({ preventScroll: true });
})();
