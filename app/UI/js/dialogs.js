// MyHandyBox - developed by Aseem Sharma
// The app's own dialogs and messages: closing and guarding a dialog, asking a question or for a line of text, saying what went
// wrong, the toast with Undo, and a list of any length shown as one line. Needs common.js and text-match.js (fittingNames).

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
