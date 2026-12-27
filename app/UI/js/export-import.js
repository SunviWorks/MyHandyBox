// MyHandyBox
// Developed by Aseem Sharma
//
// The two dialogs every export and import uses, so they look and read the same everywhere:
//   askExport  - which secret values go along (none unless ticked), their sharing password, and a message for the other person.
//   runImport  - the sender's message and the password, then one summary with safe choices already made, then the import.
// It knows nothing about what is in a file: the page says what to list, and the server says what an import would do.

const MAX_MESSAGE = 2000;

const plural = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

const todayStamp = () => {
  const now = new Date(), two = n => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};

// A dialog of this file: titled, not guarded against leaving, removed by whoever opened it.
function transferDialog(title, ...content) {
  const dialog = h('dialog', {}, h('form', { method: 'dialog' }, h('h3', {}, title), h('div', { class: 'transfer' }, ...content)));
  dialog.classList.add('transfer-dialog');
  dialog.dataset.noGuard = '1';
  dialog.setAttribute('aria-label', title);
  document.body.append(dialog);
  return dialog;
}

const transferButtons = (...buttons) => h('div', { class: 'buttons' }, ...buttons, h('button', { class: 'btn', value: 'cancel' }, 'Cancel'));

// A tick box that stands for several: ticked = all of them, a dash = some.
function showSome(box, boxes) {
  const ticked = boxes.filter(b => b.checked).length;
  box.checked = ticked > 0 && ticked === boxes.length;
  box.indeterminate = ticked > 0 && ticked < boxes.length;
}

// Which of the secrets go: a list box that scrolls by itself, so forty secrets leave the dialog its size. All are ticked at
// first. Each thing's secrets stand under its name, with a box that does them all; the top box and the groups' boxes work on
// what Find shows.
// secrets: [{ key, group: { id, name }, label, note }], those of one group next to each other.
function secretChooser(secrets) {
  const alone = secrets.length === 1;       // one secret: one row, nothing to find
  const only = s => secrets.filter(other => other.group.id === s.group.id).length === 1;      // a thing's one secret needs no line of its own above it
  const rows = secrets.map(s => {
    const box = h('input', { type: 'checkbox', checked: true, value: s.key });
    const text = only(s) ? `${s.group.name} – ${s.label}` : s.label;
    const name = h('span', {}, text);
    return { s, box, text, name, row: h('label', { class: only(s) ? 'pick-row pick-item' : 'pick-row pick-item pick-child' }, box, name, s.note ? h('span', { class: 'warn-text' }, s.note) : '') };
  });
  const groups = [];
  for (const row of rows) {
    if (groups.at(-1)?.id !== row.s.group.id) {
      const box = h('input', { type: 'checkbox', checked: true });
      const name = h('span', {}, row.s.group.name);
      groups.push({ id: row.s.group.id, text: row.s.group.name, box, name, rows: [], row: h('label', { class: 'pick-row pick-group' }, box, name) });
    }
    groups.at(-1).rows.push(row);
  }
  const every = h('input', { type: 'checkbox', checked: true, 'aria-label': 'All secrets shown' });
  const count = h('span', { class: 'pick-count' });
  const find = h('input', { type: 'search', autocomplete: 'off', placeholder: 'Find…', 'aria-label': 'Find a secret', title: 'Search the names of the bookmarks and of their secrets' });
  const none = h('p', { class: 'muted small', hidden: true }, 'Nothing matches.');
  const warning = h('p', { class: 'warn-text', hidden: true });
  const chosen = () => rows.filter(r => r.box.checked).map(r => r.box.value);
  const show = () => {
    count.textContent = `${chosen().length} of ${rows.length}`;
    showSome(every, rows.filter(r => !r.row.hidden).map(r => r.box));
    for (const group of groups) showSome(group.box, group.rows.filter(r => !r.row.hidden).map(r => r.box));
    const noted = rows.filter(r => r.box.checked && r.s.note);
    warning.hidden = !noted.length;
    if (noted.length) warning.textContent = `${noted.length} of them ${noted.length === 1 ? 'is' : 'are'} ${noted[0].s.note}.`;
  };
  const set = (some, on) => { for (const r of some) if (!r.row.hidden) r.box.checked = on; };
  every.addEventListener('change', () => { set(rows, every.checked); show(); });
  for (const group of groups) group.box.addEventListener('change', () => { set(group.rows, group.box.checked); show(); });
  for (const row of rows) row.box.addEventListener('change', show);
  find.addEventListener('input', () => {
    const words = searchWords(find.value);
    const mark = (element, text) => element.replaceChildren(...[marked(text, words, true)].flat());
    for (const r of rows) {
      r.row.hidden = !matchesSearch({ name: `${r.s.group.name} ${r.s.label}`, tags: [], text: r.s.note }, words);
      mark(r.name, r.text);
    }
    for (const group of groups) {
      group.row.hidden = group.rows.every(r => r.row.hidden);
      mark(group.name, group.text);
    }
    none.hidden = rows.some(r => !r.row.hidden);
    show();
  });
  find.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });      // Enter must not press Export
  const element = h('div', { class: 'pick-list' },
    alone ? null : h('div', { class: 'pick-head' }, h('label', {}, every, 'Secrets: ', count), find),
    h('div', { class: 'pick-scroll' }, groups.flatMap(g => [g.rows.length > 1 ? g.row : null, ...g.rows.map(r => r.row)]), none));
  show();
  return { element: [element, warning], chosen };
}

// secrets: [{ key, group, label, note }] - what could go along. notes: lines said at the foot.
// send({ secrets, passphrase, message }) returns { file }; it is downloaded as fileName.
async function askExport({ title, secrets = [], notes = [], send, fileName }) {
  const include = h('input', { type: 'checkbox', name: 'include-secrets' });
  const chooser = secretChooser(secrets);
  const pass = h('input', { type: 'password', autocomplete: 'off' }), again = h('input', { type: 'password', autocomplete: 'off' });
  const secretPart = h('div', { class: 'transfer', hidden: true },
    chooser.element,
    h('div', { class: 'pick-passwords' }, passwordBox('Sharing password', pass), passwordBox('Type it again', again)),
    h('p', { class: 'muted small' }, 'At least 10 characters, not your master password. Only secret values are encrypted. Send the password another way than the file.'));
  const message = h('textarea', { rows: 2, maxLength: MAX_MESSAGE });
  const error = h('div', { class: 'error-text', role: 'alert' });
  const dialog = transferDialog(title,
    secrets.length ? h('label', { class: 'check' }, include, `Include secret values (${secrets.length})`) : null,
    secrets.length ? secretPart : null,
    h('label', {}, 'Message for the person importing (optional)', message),
    notes.map(line => h('p', { class: 'muted small' }, line)),
    error, transferButtons(h('button', { class: 'btn primary', value: 'ok' }, 'Export')));
  dialog.classList.add('wide');
  include.addEventListener('change', () => { secretPart.hidden = !include.checked; });
  try {
    while ((await openDialog(dialog)) === 'ok') {
      const chosen = include.checked ? chooser.chosen() : [];
      if (include.checked && !chosen.length) { error.textContent = 'Choose at least one secret, or untick "Include secret values".'; continue; }
      if (chosen.length && pass.value !== again.value) { error.textContent = 'The two passwords do not match.'; continue; }
      try {
        const body = { secrets: chosen, passphrase: chosen.length ? pass.value : '', message: message.value };
        const { file } = await withUnlock(() => send(body));
        return downloadText(file, fileName);
      } catch (failure) {
        // the password question was cancelled: back to this pop-up, with everything as it was
        error.textContent = failure.code === 'cancelled' ? '' : failure.message;
      }
    }
  } finally { dialog.remove(); }
}

// The sender's message and, when the file holds secret values, its password. Returns { plan, passphrase }, or null when the
// person cancelled.
async function openImportFile(title, send, first) {
  const pass = h('input', { type: 'password', autocomplete: 'off' });
  const error = h('div', { class: 'error-text', role: 'alert' });
  const dialog = transferDialog(title,
    first.message ? h('p', { class: 'muted small' }, 'Message from the sender') : null,
    first.message ? h('p', { class: 'message-text' }, first.message) : null,
    first.needsPassword ? passwordBox('Sharing password', pass) : null,
    error,
    transferButtons(h('button', { class: 'btn primary', value: 'ok' }, 'Continue')));
  try {
    for (;;) {
      if ((await openDialog(dialog)) !== 'ok') return null;
      if (!first.needsPassword) return { plan: first, passphrase: '' };
      if (!pass.value) { error.textContent = 'Type the sharing password.'; continue; }
      try {
        const plan = await withUnlock(() => send({ dryRun: true, passphrase: pass.value }));
        return { plan, passphrase: pass.value };
      } catch (failure) {
        error.textContent = failure.code === 'cancelled' ? '' : failure.message;      // as in askExport: the pop-up stays
      }
    }
  } finally { dialog.remove(); }
}

const CHOICES = {
  changed: [['keep', 'Keep mine'], ['update', 'Update mine'], ['copy', 'Add as a copy']],
  name: [['copy', 'Add as a copy'], ['update', 'Replace mine'], ['keep', 'Keep mine']],
};

// What the import would do, with a choice for each item that differs. Returns { choices }, or null when cancelled.
async function confirmImport(noun, plan, emptyNote) {
  const selects = plan.conflicts.map(c => {
    const select = h('select', {}, CHOICES[c.reason].map(([value, text]) => h('option', { value }, text)));
    select.value = c.choice;
    select.setAttribute('aria-label', `What to do with ${c.name}`);
    return select;
  });
  const heading = h('p', {});
  // many that differ: one box sets them all, and each can still be changed by itself
  const every = h('select', {}, h('option', { value: '' }, 'Choose for each'), CHOICES.changed.map(([value, text]) => h('option', { value }, text)));
  every.setAttribute('aria-label', 'What to do with all of them');
  every.addEventListener('change', () => { if (every.value) for (const select of selects) select.value = every.value; });
  const ok = h('button', { class: 'btn primary', value: 'ok' }, 'Import');
  const show = () => {
    const count = plan.added + selects.filter(s => s.value !== 'keep').length;
    heading.textContent = count ? `Import ${plural(count, noun)}?` : 'Nothing new to import with these choices.';
    ok.disabled = count === 0;
  };
  const lines = [
    plan.secrets ? `With ${plural(plan.secrets, 'secret value')}, saved under your master password.` : '',
    plan.same ? `${plan.same} already here and kept as ${plan.same === 1 ? 'it is' : 'they are'}.` : '',
    emptyNote(plan.empty),
  ].filter(Boolean);
  const dialog = transferDialog(`Import ${noun}s`,
    heading,
    plan.changedFile ? h('p', { class: 'notice' }, 'This file was changed after it was exported. Check it before you continue.') : null,
    lines.map(line => h('p', { class: 'muted small' }, line)),
    selects.length ? h('p', {}, `${selects.length} ${selects.length === 1 ? 'differs' : 'differ'} from yours:`) : null,
    // a box that scrolls by itself, like the list of secrets: forty that differ leave the dialog its size
    selects.length ? h('div', { class: 'pick-list differ' },
      selects.length > 1 ? h('div', { class: 'pick-head' }, h('label', { class: 'transfer-row' }, h('b', {}, 'All of them'), every)) : null,
      h('div', { class: 'pick-scroll' }, plan.conflicts.map((c, i) => h('label', { class: 'transfer-row' }, h('span', {}, c.name), selects[i])))) : null,
    transferButtons(ok));
  dialog.classList.add('yes-no-dialog');
  dialog.addEventListener('change', event => { if (event.target !== every) every.value = ''; show(); });
  show();
  try {
    if ((await openDialog(dialog)) !== 'ok') return null;
    return { decisions: Object.fromEntries(plan.conflicts.map((c, i) => [c.id, selects[i].value])) };
  } finally { dialog.remove(); }
}

// Imports one export file. send(extra) posts the file with { dryRun, passphrase?, decisions? } and returns the
// server's plan. Resolves to the plan that was carried out, or null when nothing was done.
async function runImport({ noun, send, emptyNote = () => '' }) {
  const first = await withUnlock(() => send({ dryRun: true }));
  let opened = { plan: first, passphrase: '' };
  if (first.message || first.needsPassword) {
    opened = await openImportFile(`Import ${noun}s`, send, first);
    if (!opened) return null;
  }
  const { plan, passphrase } = opened;
  if (!plan.added && !plan.conflicts.length) {
    showToast('Nothing to import: what is in this file is already here.');
    return null;
  }
  const answer = await confirmImport(noun, plan, emptyNote);
  if (!answer) return null;
  return withUnlock(() => send({ dryRun: false, passphrase, decisions: answer.decisions }));
}
