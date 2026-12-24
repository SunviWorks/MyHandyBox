// MyHandyBox - developed by Aseem Sharma
// The part of To-Do that is on every page: it asks now and then what is due and shows it (a card at the bottom right, a count
// beside "To-Do" in the top bar, a browser notification once the person has allowed them), the dialog that adds or edits a
// to-do, and the names of linked items. reminder.html (the small window the server opens) shows only the card.
// Also the box of to-dos on another page's item, and "Remind before it expires".
// Loaded before common.js: nothing here runs until the page has loaded.

const REMINDER_POLL_MS = 15000;          // a page in the background may be slowed down to once a minute; the server allows for that
const REMINDER_ROWS = 5;                 // the card lists this many; the rest are on the To-Do page

const todoChanged = () => document.dispatchEvent(new Event('todo-changed'));

// The browser asks the person once; only from a click or a key press, when they first set a reminder.
function askToNotify() {
  if (reminders.notify && window.Notification?.permission === 'default') void window.Notification.requestPermission();
}

// When a to-do is for, as written in lists: its time, and how early the reminder comes.
const whenText = item => `${dueText(item.at ?? item.due, new Date())}${item.lead ? ` · 🔔 ${leadText(item.lead)}` : ''}`;

// Saves a to-do. Throws with a message for the person.
async function saveTodo({ id, text, due, at, repeat, link, tags }) {      // tags not given = left as they are
  if (due) askToNotify();
  await api('/api/todo', { id: id ?? '', text, due: due || null, at: at ?? null, repeat: repeat || null, link: link ?? null, tags: tags ?? null });
}

// Add (text, link), edit (item) or duplicate (copyOf) a to-do in a dialog.
async function todoDialog({ item, copyOf, text = '', link, picked, note } = {}) {
  const from = item ?? copyOf;
  const tags = tagInput(from?.tags ?? [], await api('/api/tags').catch(() => []));      // silent-ok: without suggestions, tags can still be typed
  tags.element.querySelector('input').setAttribute('aria-label', 'Tags');
  const what = h('input', { value: from?.text ?? text, autocomplete: 'off', maxLength: 500 });
  // a copy keeps the time only if it is still to come, or the item repeats
  const kept = item || copyOf?.repeat || new Date(copyOf?.at ?? copyOf?.due ?? 0) > new Date() ? from : undefined;
  const when = timeChooser({ kept, repeat: from?.repeat ?? '', picked });
  const error = h('div', { class: 'error-text', role: 'alert' });
  const title = item ? 'Edit to-do' : copyOf ? 'Duplicate to-do' : 'Remind me';
  const form = h('form', { method: 'dialog' }, h('h3', {}, title), note ? h('p', { class: 'muted small' }, note) : null, h('label', {}, 'What', what), when.element, tags.element, error,
    h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, 'Save'), h('button', { class: 'btn', value: 'cancel' }, 'Cancel')));
  const dialog = h('dialog', { class: 'todo-dialog' }, form);
  if (link && !from) void showExisting(dialog, form, link);
  form.addEventListener('input', () => { error.textContent = ''; });
  form.addEventListener('submit', async event => {
    if (event.submitter?.value === 'cancel') return;
    event.preventDefault();
    try {
      await saveTodo({ id: item?.id, text: what.value, ...when.times(), repeat: when.repeat(), link: from ? from.link : link, tags: tags.getTags() });
      dialog.close('ok');
      if (!item) showToast('Added to To-Do.');
      todoChanged();
    } catch (problem) { error.textContent = problem.message; }
  });
  dialog.dataset.confirmDiscard = '1';
  document.body.append(dialog);
  return openDialog(dialog).then(() => dialog.remove());
}

// What is already on the list for the thing a new to-do would be about, so it is not added twice.
async function showExisting(dialog, form, link) {
  let mine;
  try { mine = (await api('/api/todo')).filter(item => !item.done && item.link?.type === link.type && item.link.id === link.id); }
  catch { return; }                                             // silent-ok: only a hint; saving says what is wrong
  if (!mine.length) return;
  form.firstChild.after(h('div', { class: 'todo-existing' }, h('b', { class: 'small' }, 'Already on your list for this:'),
    h('ul', {}, mine.map(item => h('li', {}, h('span', {}, item.text, item.due ? h('span', { class: 'muted small' }, ` · ${whenText(item)}`) : null),
      h('button', { type: 'button', class: 'link small', onclick: () => { dialog.close('cancel'); void todoDialog({ item }); } }, 'Edit'))))));
}

// Ticks or unticks. A repeating item moves to its next time instead, which is said, with Undo.
function completeTodo(item, done) {
  return changeTodo(async () => {
    const reply = await api('/api/todo/done', { id: item.id, done });
    if (reply.next) showToast(`Next: ${dueText(reply.next, new Date())}.`, { actionLabel: 'Undo', onAction: () => changeTodo(() => api('/api/todo/snooze', { id: item.id, due: item.due, at: item.at })) });
  });
}

// "Remind before it expires", for an item that has a field about expiry.
function expiryAction({ type, id, name, values = [] }) {
  const field = values.find(value => /expir/i.test(value.label ?? ''));
  if (!field) return [];
  return [{ text: '📅 Remind before it expires', title: 'Add a to-do some months before the expiry date', run: () => {
    const day = field.isSecret ? undefined : parseDay(field.value);
    const at = day && beforeExpiry(day, new Date());
    return todoDialog({
      text: `Renew: ${name}`, link: { type, id },
      picked: at ? localStamp(at) : '',
      note: day ? `Expires ${day.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })}. Change the time below if you like.`
        : 'The expiry date could not be read. Choose when to be reminded.',
    });
  } }];
}

// The open to-dos of one thing, with a line to add another, for a page that shows that thing.
function todoPanel({ type, id }) {
  const list = h('ul', {});
  const what = h('input', { type: 'text', maxLength: 500, autocomplete: 'off', placeholder: 'Add a to-do, then Enter' });
  aria(what, { label: 'Add a to-do here' });
  const error = h('div', { class: 'error-text small', role: 'alert' });
  const add = async () => {
    try {
      await saveTodo({ text: what.value, link: { type, id } });
      what.value = error.textContent = '';
      todoChanged();
    } catch (problem) { error.textContent = problem.message; }
  };
  what.addEventListener('input', () => { error.textContent = ''; });
  what.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); void add(); } });
  const panel = h('section', { class: 'todo-panel' }, h('h3', {}, 'To-Do'), list, what, error,
    h('button', { type: 'button', class: 'link small', onclick: () => todoDialog({ link: { type, id }, picked: '' }) }, '⏰ Add with a reminder'));
  const draw = async () => {
    const mine = (await api('/api/todo')).filter(item => !item.done && item.link?.type === type && item.link.id === id);
    list.replaceChildren(...mine.map(item => {
      const tick = h('input', { type: 'checkbox', onchange: () => completeTodo(item, true) });
      aria(tick, { label: `Done: ${item.text}` });
      return h('li', {}, tick, h('a', { href: `/todo.html?item=${item.id}` }, item.text), item.due ? h('span', { class: 'muted small' }, whenText(item)) : null);
    }));
  };
  const reload = () => draw().catch(problem => { error.textContent = `Could not load the to-dos: ${problem.message}`; });
  document.addEventListener('todo-changed', reload);
  void reload();
  return panel;
}

// The things to-dos may link to, from the features that have them (`linkable` in features.js):
// Map of type -> [{ id, name, url }], or null for a kind that could not be read just now.
async function linkTargets(items) {
  const wanted = new Set(items.map(item => item.link?.type).filter(Boolean));
  const parts = featureParts('linkable').filter(part => wanted.has(part.type));
  return new Map(await Promise.all(parts.map(async part => [part.type, await part.load().catch(() => null)])));     // silent-ok: the link is then shown without its name
}

// The link of a to-do as the person sees it, or null when it has none.
function linkView(item, targets) {
  if (!item.link) return null;
  const list = targets.get(item.link.type);
  if (list === null) return h('span', { class: 'muted small' }, 'Linked item (could not be read)');
  const target = list?.find(entry => entry.id === item.link.id);
  return target ? h('a', { class: 'todo-link small', href: target.url }, `${TYPE_ICONS[target.kind] ?? '🔗'} ${target.name}`)
    : h('span', { class: 'muted small' }, 'The linked item is no longer there');
}

const SNOOZES = [['5m', '5 min'], ['10m', '10 min'], ['30m', '30 min'], ['1h', '1 hour'], ['tomorrow', 'Tomorrow']];

const snoozeMenu = run => {
  const menu = actionMenu('Snooze ▾', 'Snooze', SNOOZES.map(([key, label]) => ({ text: key === 'tomorrow' ? 'Tomorrow 9:00' : label, onclick: () => run(dueFor(key, new Date())) })));
  menu.querySelector('summary').className = 'btn small';
  return menu;
};

// In the small window a menu would be cut off, so every snooze is a button.
const snoozeChips = run => h('div', { class: 'snooze-chips' }, h('span', { class: 'muted small' }, 'Snooze:'),
  SNOOZES.map(([key, label]) => h('button', { type: 'button', class: 'chip', title: `Remind me again: ${label}`, onclick: () => run(dueFor(key, new Date())) }, label)));

// Runs a change, says what went wrong, and lets the page and the card read the list again either way.
async function changeTodo(change) {
  try { await change(); } catch (error) { showError(error.message); }
  todoChanged();
}

// ---------- may the browser show notifications? ----------
// The Allow button, or how to undo a refusal; nothing where it is allowed or the browser has none.
function notificationState(changed) {
  const state = window.Notification?.permission;
  if (state === 'default') return h('span', {}, 'Browser notifications are not allowed yet. ',
    h('button', { type: 'button', class: 'btn small', onclick: async () => { await window.Notification.requestPermission(); changed(); } }, 'Allow'));
  if (state === 'denied') return h('span', {}, `Your browser is blocking notifications from ${PRODUCT.name}. To allow them, click the icon at the left of the address bar, set Notifications to Allow, then reload this page.`);
  return null;
}

function showNotificationHint(wanted) {
  const place = document.querySelector('#todo-notify');            // only the To-Do page has it
  if (!place) return;
  const state = wanted ? notificationState(() => showNotificationHint(wanted)) : null;
  const signature = state ? window.Notification.permission : '';
  place.hidden = !state;
  if (place.dataset.shown !== signature) place.replaceChildren(...(state ? [state] : []));      // left alone while it has the focus
  place.dataset.shown = signature;
}

// The choice on the Welcome page: whether pop-ups are wanted (our setting), and under it the browser's permission.
// null where the browser has no notifications. { element, answer() -> what setup.js sends }.
function notificationChoice(status) {
  if (!window.Notification) return null;
  const wanted = h('input', { type: 'checkbox', name: 'browserNotifications', checked: status.browserNotifications !== false });
  const box = h('div', { class: 'small' });
  const draw = () => {
    box.hidden = !wanted.checked;
    box.replaceChildren(...(wanted.checked ? [notificationState(draw) ?? h('span', {}, 'Your browser allows them.')] : []));
  };
  wanted.addEventListener('change', draw);
  draw();
  return {
    element: h('div', {}, h('label', { class: 'check' }, wanted, 'Show browser notifications for due reminders'),
      h('p', { class: 'muted small' }, 'A pop-up while you are on another tab.'), box),
    answer: () => ({ browserNotifications: wanted.checked }),
  };
}

// ---------- the reminders ----------
const reminders = { shown: null, announced: new Set(), notify: true };       // what the card shows now, and what was already notified from this page

function showCount(count) {
  // in the title too, so the tab and the taskbar button say it while the person is elsewhere (not the small window: its title finds it)
  if (document.body.dataset.reminderWindow === undefined) document.title = (count ? `(${count}) ` : '') + document.title.replace(/^\(\d+\) /, '');
  window.showAppBadge?.(count);      // todo-badge.js; not loaded by a program that was not restarted after an update
  for (const link of document.querySelectorAll('.topbar .nav a[href="/todo.html"], .app-menu .menu-link[href="/todo.html"]')) {
    if (count) link.dataset.count = count;
    else delete link.dataset.count;
    aria(link, { label: count ? `To-Do, ${count} due` : null });
  }
}

function notify(reply) {
  for (const item of reply.items) {
    const key = item.id + item.due;
    // already in front of the person (this page is in view), or shown by the small window: no second notice
    if (reminders.announced.has(key) || item.windowed === item.due) continue;
    reminders.announced.add(key);
    if (!reply.notify || window.Notification?.permission !== 'granted') continue;
    const notice = new window.Notification(reply.showText ? item.text : 'You have a reminder', { body: PRODUCT.name, tag: key });      // the tag: one notice for all open pages
    notice.onclick = () => window.focus();
  }
}

function reminderRow(item, targets, inWindow) {
  const snooze = due => changeTodo(() => api('/api/todo/snooze', { id: item.id, due }));
  const link = linkView(item, targets);
  if (link?.tagName === 'A' && link.textContent.endsWith(` ${item.text}`)) link.textContent = link.textContent.replace(item.text, 'Open it');      // not the same words twice
  return h('li', { class: 'reminder-row', 'data-id': item.id },
    h('div', { class: 'reminder-what' }, h('strong', {}, item.text), h('span', { class: 'muted small' }, whenText(item)), link),
    h('div', { class: 'reminder-actions' },
      h('button', { type: 'button', class: 'btn small primary', onclick: () => completeTodo(item, true) }, 'Done'),
      inWindow ? null : snoozeMenu(snooze),
      iconButton('✕', 'Close this reminder', () => changeTodo(() => api('/api/todo/dismiss', { id: item.id })))),
    inWindow ? snoozeChips(snooze) : null);
}

// The small window takes the size of what it shows (a browser already running ignores a size asked for at the start).
// The title bar is measured once, before the first resize: while a resize is taking effect, the window's outer size is
// already the new one and the page's still the old one, and their difference says nothing.
let reminderTitleBar;
function fitReminderWindow() {
  if (typeof ResizeObserver !== 'function') return;
  requestAnimationFrame(() => {
    reminderTitleBar ??= window.outerHeight - window.innerHeight;
    const size = reminderWindowSize(document.querySelector('main').getBoundingClientRect().height, reminderTitleBar, window.screen);
    if (size.width !== window.outerWidth || size.height !== window.outerHeight) window.resizeTo(size.width, size.height);
    window.moveTo(size.left, size.top);
  });
}

async function drawReminders(reply) {
  const inWindow = document.body.dataset.reminderWindow !== undefined;
  const signature = JSON.stringify(reply.items.map(item => [item.id, item.due, item.text, item.link]));
  if (signature === reminders.shown) return;                     // drawn again only on a change, so an open menu stays open
  const had = reminders.shown !== null && reminders.shown !== '[]';
  reminders.shown = signature;
  const targets = await linkTargets(reply.items);
  const old = document.getElementById('reminders');
  const hadFocus = old?.contains(document.activeElement);
  old?.remove();
  const place = inWindow ? document.querySelector('main') : document.body;
  if (inWindow) place.replaceChildren();
  if (!reply.items.length) {
    if (!inWindow) return;
    place.append(h('p', { class: 'muted' }, 'Nothing is due.'));
    fitReminderWindow();
    if (had) setTimeout(() => window.close(), 1500);             // long enough to see that it is all done; only a window the app opened closes
    return;
  }
  const count = reply.items.length;

  const card = h('section', { id: 'reminders', class: 'reminder-card' },
    h('h2', {}, count === 1 ? 'Reminder' : `${count} reminders are due`),
    reply.missed ? h('p', { class: 'muted small' }, `Came due while ${PRODUCT.name} was not running.`) : null,
    h('ul', {}, reply.items.slice(0, REMINDER_ROWS).map(item => reminderRow(item, targets, inWindow))),
    h('a', { class: 'small', href: '/todo.html', target: inWindow ? '_blank' : '' }, count > REMINDER_ROWS ? `and ${count - REMINDER_ROWS} more in To-Do` : 'Open To-Do'));
  aria(card, { label: 'Reminders', live: 'polite' });
  place.append(card);
  if (inWindow) {
    // the window is only the card: a link opens a normal browser window, and this one gets out of the way
    // Following one says the reminder has been seen (the to-do stays), so the page it leads to does not show it again.
    for (const link of card.querySelectorAll('a')) {
      link.target = '_blank';
      const row = link.closest('.reminder-row');
      const seen = row ? [row.dataset.id] : reply.items.map(item => item.id);
      link.addEventListener('click', async () => {
        await Promise.all(seen.map(id => api('/api/todo/dismiss', { id }))).catch(() => {});      // silent-ok: then it is shown once more
        setTimeout(() => window.close(), 300);
      });
    }
    fitReminderWindow();
  }
  if (hadFocus) card.querySelector('button')?.focus();
}

async function checkReminders() {
  // A page nobody is looking at says so: it may then send a notification, and the server opens its own window, on top. A page
  // can count as visible while the person works in another program, so having the keyboard is asked too.
  const away = document.visibilityState === 'hidden' || !document.hasFocus();
  const reply = await api(`/api/todo/due${away ? '?away=1' : ''}`);
  reminders.notify = reply.notify;
  showCount(reply.count);
  notify(reply);
  showNotificationHint(reply.notify);
  await drawReminders(reply);
}

document.addEventListener('DOMContentLoaded', () => {
  if (window.self !== window.top || location.pathname.startsWith('/setup')) return;      // not in a frame, not before the first run is done
  // The browser chooses the size the small window opens at (often a big one): shrink at once, not only when the list has come.
  if (document.body.dataset.reminderWindow !== undefined) {
    document.querySelector('main').append(h('p', { class: 'muted' }, 'Loading…'));
    fitReminderWindow();
  }
  const check = () => checkReminders().catch(() => {});       // silent-ok: asked again shortly; a page that cannot reach the product says so from its own calls
  const poll = async () => { await check(); setTimeout(poll, REMINDER_POLL_MS); };
  document.addEventListener('todo-changed', check);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('blur', check);
  window.addEventListener('focus', check);
  void poll();
});
