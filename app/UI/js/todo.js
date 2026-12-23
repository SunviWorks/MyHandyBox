// MyHandyBox - developed by Aseem Sharma
// The To-Do page: one line to add (with an optional reminder), and the list grouped by when. See server/TodoStore.cs.
// The dialog, the chips and the link names are in todo-everywhere.js; the times and groups in todo-pure.js.

const $ = id => document.getElementById(id);
const GROUPS = [['overdue', 'Overdue'], ['today', 'Today'], ['upcoming', 'Upcoming'], ['nodate', 'No date'], ['done', 'Done']];
const REDRAW_MS = 60000;              // "In 25 min" and the groups move with the clock
let todos = [];
let targets = new Map();
let doneOpen = false;
let wanted = null;                    // the item a link from Home or the search asked for
let loadNumber = 0;                   // an older, slower answer must not replace a newer one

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
    await saveTodo({ text: box.value, ...chooser.times(), repeat: chooser.repeat() });
    $('todo-error').textContent = '';
    box.value = '';
    chooser.reset();
    box.focus();
    todoChanged();
  } catch (error) { $('todo-error').textContent = error.message; }
});

function row(item, group) {
  const tick = h('input', { type: 'checkbox', checked: item.done, onchange: () => completeTodo(item, tick.checked) });
  aria(tick, { label: `Done: ${item.text}` });
  const remove = () => changeTodo(async () => {
    await api('/api/todo/delete', { id: item.id });
    showToast('Deleted.', { actionLabel: 'Undo', onAction: () => changeTodo(() => api('/api/todo/restore', { id: item.id })) });
  });
  const more = actionMenu('⋯', `Edit, duplicate or delete: ${item.text}`, [{ text: 'Edit', onclick: () => todoDialog({ item }) }, { text: 'Duplicate', onclick: () => todoDialog({ copyOf: item }) }, { text: 'Delete', onclick: remove, danger: true }]);
  const element = h('li', { class: `todo-row ${group}` }, tick,
    h('div', { class: 'todo-main' }, h('span', { class: 'todo-text' }, item.text),
      h('span', { class: 'todo-meta' }, item.due && !item.done ? h('span', { class: 'todo-due small' }, `${group === 'overdue' ? '⚠' : '🔔'} ${whenText(item)}`) : null, item.repeat ? h('span', { class: 'todo-due small' }, `🔁 ${REPEAT_LABELS[item.repeat]}`) : null, linkView(item, targets))),
    group === 'overdue' ? snoozeMenu(due => changeTodo(() => api('/api/todo/snooze', { id: item.id, due }))) : null,
    more);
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
  const sections = GROUPS.map(([key, title]) => {
    const items = todos.filter(item => groupOf(item, now) === key)
      .sort((a, b) => (key === 'done' ? (b.doneAt ?? '').localeCompare(a.doneAt ?? '') : (a.at ?? a.due ?? a.createdAt ?? '').localeCompare(b.at ?? b.due ?? b.createdAt ?? '')));
    if (!items.length) return null;
    const rows = h('ul', {}, items.map(item => row(item, key)));
    if (key !== 'done') return h('section', { class: `todo-group ${key}` }, h('h2', {}, title), rows);
    const done = h('details', { class: 'todo-group done', open: doneOpen || items.some(item => item.id === wanted) }, h('summary', {}, `${title} (${items.length})`), rows, h('button', { type: 'button', class: 'btn small clear-done', onclick: clearDone }, 'Clear done'));
    done.addEventListener('toggle', () => { doneOpen = done.open; });
    return done;
  }).filter(Boolean);
  list.replaceChildren(...(sections.length ? sections : [h('p', { class: 'muted' }, 'Nothing to do yet. Type above and press Enter.')]));
  if (focused) list.querySelector(`.todo-row[data-id="${CSS.escape(focused)}"] input`)?.focus({ preventScroll: true });
}

async function load() {
  const number = ++loadNumber;
  const items = await api('/api/todo');
  const names = await linkTargets(items);
  if (number !== loadNumber) return;
  [todos, targets] = [items, names];
  render();
}

const reload = () => load().catch(error => showError(`Could not load your to-dos: ${error.message}`));

document.addEventListener('todo-changed', reload);
document.addEventListener('keydown', event => {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.code !== 'KeyN' || document.querySelector('dialog[open]')) return;
  event.preventDefault();
  $('todo-text').focus();
});
setInterval(() => { if (!$('todo-list').contains(document.activeElement)) render(); }, REDRAW_MS);

(async () => {
  wanted = takeQuery('item');
  const fresh = takeQuery('new');
  await reload();
  const found = wanted && [...$('todo-list').querySelectorAll('.todo-row')].find(element => element.dataset.id === wanted);
  if (found) {
    found.classList.add('wanted');
    found.scrollIntoView?.({ block: 'center' });
  }
  if (fresh || !found) $('todo-text').focus({ preventScroll: true });
})();
