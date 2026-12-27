// MyHandyBox
// Developed by Aseem Sharma
//
// The two dialogs every export and import uses, so they look and read the same everywhere:
//   askExport  - which secret values go along (none unless ticked), their sharing password, and a message for the other person.
//   runImport  - the sender's message and the password, then one summary with safe choices already made (each new item
//                ticked, each different one kept as it is), then the import.
//   runStepImport - the same for a file that holds several kinds: a screen for each, one to check, and only then the import.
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
  // Enter on a box or a tick presses the main button, and does nothing while that one is off: the browser would otherwise
  // press Cancel in its place.
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && dialog.querySelector('button.primary:disabled')) event.preventDefault();
  });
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
  const find = h('input', { type: 'search', autocomplete: 'off', placeholder: 'Find…', 'aria-label': 'Find a secret', title: 'Search the names of the secrets and of what they belong to' });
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

// secrets: [{ key, group, label, note }] - what could go along. notes: lines said at the foot. warning: what the sender
// should think about first.
// send({ secrets, passphrase, message }) returns { file }, a text or a Blob; it is downloaded as fileName.
async function askExport({ title, secrets = [], notes = [], warning = '', send, fileName }) {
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
    warning ? h('p', { class: 'notice' }, warning) : null,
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
        return file instanceof Blob ? downloadBlob(file, fileName) : downloadText(file, fileName);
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

const CHOICES = { keep: 'Keep mine', fill: 'Fill my empty values', update: 'Update mine', copy: 'Add as a copy' };

// The server says which choices do something for an item. A name that is taken by something else: the copy comes first, and
// "update" puts theirs in the place of mine.
function optionsOf({ reason, options }) {
  const replaces = reason === 'name' && options.includes('copy');
  return (replaces ? ['copy', 'update', 'keep'] : options).map(value => [value, replaces && value === 'update' ? 'Replace mine' : CHOICES[value]]);
}

const shortened = text => (text.length > 80 ? `${text.slice(0, 80)}…` : text);

// One thing that would change: where, mine and theirs. A secret value is never shown. removed: the field goes.
// place: what the line is about, where `where` says more than that; `leftOut` holds the places whose values will not arrive.
function changeLine({ where, before, after, usesDefault, removed, place }, leftOut) {
  const mine = usesDefault ? 'your default value' : before === null ? '' : shortened(before) || 'not set';
  const theirs = removed ? 'removed' : after === null ? 'a new secret value' : shortened(after) || 'not set';
  return h('div', { class: 'differ-line' }, h('b', {}, `${where}: `), mine ? `${mine} → ${theirs}` : theirs, leftOut.has(place ?? where) ? ' (left out)' : '');
}

// What the import would do, built from parts: each shows one thing the person decides, redraws itself (draw) and says what it
// adds to the answer. A part that the plan has nothing for shows nothing.

// A list box with a tick for each row, all ticked, and, when there are several, one box for all of them with a count. It
// scrolls by itself, like the one for secrets. rows: [{ value, text }]. note(box): what to say after a row, redrawn with it.
function tickList({ kind, name, allLabel, rows: given, note = () => '' }) {
  const rows = given.map(row => ({ ...row, box: h('input', { type: 'checkbox', name, value: row.value, checked: true }), said: h('span', { class: 'muted' }) }));
  const every = h('input', { type: 'checkbox', 'aria-label': allLabel });
  const count = h('span', { class: 'pick-count' });
  every.addEventListener('change', () => { for (const row of rows) row.box.checked = every.checked; });
  const element = h('div', { class: `pick-list ${kind}` },
    rows.length > 1 ? h('div', { class: 'pick-head' }, h('label', {}, every, 'All of them: ', count)) : null,
    h('div', { class: 'pick-scroll' }, rows.map(row => h('label', { class: 'pick-row pick-item' }, row.box, h('span', {}, row.text), row.said))));
  const draw = () => {
    showSome(every, rows.map(row => row.box));
    count.textContent = `${rows.filter(row => row.box.checked).length} of ${rows.length}`;
    for (const row of rows) row.said.textContent = note(row.box);
  };
  return { rows, element, draw };
}

// The new ones: a tick for each, all ticked.
function newItemsPart(items) {
  const list = tickList({ kind: 'new', name: 'new-item', allLabel: 'All the new ones', rows: items.map(item => ({ value: item.id, text: item.name, item })) });
  const { rows } = list;
  return {
    length: rows.length,
    content: rows.length ? [h('p', {}, `${rows.length} ${rows.length === 1 ? 'is' : 'are'} new:`), list.element] : [],
    taken: () => rows.filter(row => row.box.checked).length,
    // what the left-out ones would have brought (their secrets, their empty values)
    without: key => rows.filter(row => !row.box.checked).reduce((sum, row) => sum + row.item[key], 0),
    draw: list.draw,
    decisions: () => rows.filter(row => !row.box.checked).map(row => [row.value, 'skip']),
  };
}

// The ones that differ: a choice for each, what it would change, and one box that sets them all. leftOut: the places
// whose values the person decided not to take; such a change says so.
function differingPart(conflicts, leftOut) {
  const rows = conflicts.map(conflict => {
    const select = h('select', {}, optionsOf(conflict).map(([value, text]) => h('option', { value }, text)));
    select.value = conflict.choice;
    select.setAttribute('aria-label', `What to do with ${conflict.name}`);
    return { conflict, select, changes: h('div', { class: 'differ-lines' }) };
  });
  const offered = Object.keys(CHOICES).filter(value => conflicts.some(c => c.options.includes(value)));
  const every = h('select', {}, h('option', { value: '' }, 'Choose for each'), offered.map(value => h('option', { value }, CHOICES[value])));
  every.setAttribute('aria-label', 'What to do with all of them');
  // a box that scrolls by itself: forty that differ leave the dialog its size
  const list = h('div', { class: 'pick-list differ' },
    rows.length > 1 ? h('div', { class: 'pick-head' }, h('label', { class: 'transfer-row' }, h('span', {}, 'All of them'), every)) : null,
    h('div', { class: 'pick-scroll' }, rows.flatMap(row => [h('label', { class: 'transfer-row' }, h('span', {}, row.conflict.name), row.select), row.changes])));
  list.addEventListener('change', event => {
    if (event.target !== every) { every.value = ''; return; }          // one chosen by hand: no longer one choice for all
    for (const { select } of rows) if ([...select.options].some(o => o.value === every.value)) select.value = every.value;
  });
  return {
    length: rows.length,
    content: rows.length ? [h('p', {}, `${rows.length} ${rows.length === 1 ? 'differs' : 'differ'} from yours:`), list] : [],
    taken: () => rows.filter(row => row.select.value !== 'keep').length,
    // what the chosen action changes; while mine is kept, what differs
    draw() {
      for (const { conflict, select, changes } of rows) {
        const lines = conflict.changes?.[select.value] ?? conflict.changes?.update ?? [];
        changes.classList.toggle('kept', select.value === 'keep');
        changes.replaceChildren(...lines.map(change => changeLine(change, leftOut)));
      }
    },
    decisions: () => rows.map(row => [row.conflict.id, row.select.value]),
  };
}


// The dialog: what would happen, then the parts. Returns { decisions, ... }, or null when cancelled.
async function confirmImport({ noun, title, plan, emptyNote }) {
  const leftOut = new Set();        // the places whose values the person decided not to take
  const fresh = newItemsPart(plan.newItems ?? []), differing = differingPart(plan.conflicts, leftOut);
  const more = [];                  // what a feature adds: { content, answer }
  const heading = h('p', {});
  const lines = [1, 2, 3].map(() => h('p', { class: 'muted small' }));
  const ok = h('button', { class: 'btn primary', value: 'ok' }, 'Import');
  const show = () => {
    fresh.draw();
    differing.draw();
    const count = fresh.taken() + differing.taken();
    const secrets = plan.secrets - fresh.without('secrets');          // what a left-out one would have brought is not counted
    [secrets ? `With ${plural(secrets, 'secret value')}, saved under your master password.` : '',
      plan.same ? `${plan.same} already here and kept as ${plan.same === 1 ? 'it is' : 'they are'}.` : '',
      emptyNote(plan.empty - fresh.without('empty')),
    ].forEach((text, i) => { lines[i].textContent = text; lines[i].hidden = !text; });
    heading.textContent = count ? `Import ${plural(count, noun)}?` : 'Nothing new to import with these choices.';
    ok.disabled = count === 0;
  };
  const dialog = transferDialog(title,
    heading,
    plan.changedFile ? h('p', { class: 'notice' }, 'This file was changed after it was exported. Check it before you continue.') : null,
    lines,
    more.flatMap(part => part.content),
    fresh.content,
    differing.content,
    transferButtons(ok));
  dialog.classList.add('yes-no-dialog');
  dialog.addEventListener('change', show);              // after the part the change was in has done its own
  show();
  try {
    if ((await openDialog(dialog)) !== 'ok') return null;
    const decisions = Object.fromEntries([...differing.decisions(), ...fresh.decisions()]);
    return Object.assign({ decisions }, ...more.map(part => part.answer()));
  } finally { dialog.remove(); }
}

// The screens of a stepped import, in one dialog: Back and Next move between them (a screen keeps what was chosen on it),
// and the last one says what will happen. Returns what the person chose, or null when cancelled.
// steps: [{ name, content, draw(), answer() }]. review(answers) resolves to { heading, lines, warnings, count } for them.
async function walkSteps(title, steps, review) {
  const stepLine = h('p', { class: 'step-line muted small', 'aria-live': 'polite' });
  const pages = steps.map(step => h('div', { class: 'transfer step' }, step.content));
  const last = h('div', { class: 'transfer step' });
  const screens = [...pages, last], names = [...steps.map(step => step.name), 'Check and import'];
  const error = h('div', { class: 'error-text', role: 'alert' });
  const back = h('button', { class: 'btn', type: 'button' }, 'Back'), next = h('button', { class: 'btn primary', type: 'button' }, 'Next');
  const ok = h('button', { class: 'btn primary', value: 'ok' }, 'Import');
  const dialog = transferDialog(title, stepLine, screens, error, transferButtons(next, ok, back));      // a row drawn from the right: Cancel, Back, Next
  dialog.classList.add('yes-no-dialog', 'step-dialog');
  let at = 0;
  const answers = () => Object.assign({}, ...steps.map(step => step.answer()));
  const show = () => {
    stepLine.textContent = `Step ${at + 1} of ${screens.length}: ${names[at]}`;
    screens.forEach((screen, i) => { screen.hidden = i !== at; });
    back.hidden = at === 0;
    next.hidden = at === screens.length - 1;
    ok.hidden = at !== screens.length - 1;
  };
  const go = async to => {
    error.textContent = '';
    if (to === screens.length - 1) {
      next.disabled = back.disabled = true;                        // one question to the server at a time
      try {
        const { heading, lines, warnings, count } = await review(answers());
        last.replaceChildren(h('p', {}, heading), ...warnings.map(text => h('p', { class: 'notice' }, text)), ...lines.map(text => h('p', { class: 'muted small' }, text)));
        ok.disabled = count === 0;
      } catch (failure) {
        if (failure.code !== 'cancelled') error.textContent = failure.message;
        return;
      } finally { next.disabled = back.disabled = false; }
    } else ok.disabled = true;                                     // Enter must not import from a screen before the last
    at = to;
    show();
    (at === screens.length - 1 ? ok : next).focus();
  };
  back.addEventListener('click', () => go(at - 1));
  next.addEventListener('click', () => go(at + 1));
  dialog.addEventListener('change', () => { for (const step of steps) step.draw(); });
  dialog.addEventListener('keydown', event => {                    // before the last screen the main button is Next
    if (event.key === 'Enter' && event.target.tagName === 'INPUT' && !next.hidden) next.click();
  });
  for (const step of steps) step.draw();
  ok.disabled = true;
  show();
  try {
    return (await openDialog(dialog)) === 'ok' ? answers() : null;
  } finally { dialog.remove(); }
}

// Imports a file that holds several kinds: one screen for each that has something to decide, then one to check; nothing is
// saved until Import is pressed there. stepsFor(plan) gives the screens (one with no content is left out), check(plan, answers)
// says what the last one shows for a dry run with those answers. Resolves to the plan carried out, or null.
async function runStepImport({ title, send, stepsFor, check }) {
  const first = await withUnlock(() => send({ dryRun: true }));
  let opened = { plan: first, passphrase: '' };
  if (first.message || first.needsPassword) {
    opened = await openImportFile(title, send, first);
    if (!opened) return null;
  }
  const { plan, passphrase } = opened;
  const steps = stepsFor(plan).filter(step => step.content.flat().length);
  if (!steps.length) {
    showToast('Nothing to import: what is in this file is already here.');
    return null;
  }
  const ask = (dryRun, answers) => withUnlock(() => send({ dryRun, passphrase, ...answers }));
  const answers = await walkSteps(title, steps, async chosen => check(await ask(true, chosen), chosen));
  return answers ? ask(false, answers) : null;
}

// Imports one export file. send(extra) posts the file with { dryRun, passphrase?, decisions? } and returns the
// server's plan. Resolves to the plan that was carried out, or null when nothing was done.
async function runImport({ noun, title = `Import ${noun}s`, send, emptyNote = () => '' }) {
  const first = await withUnlock(() => send({ dryRun: true }));
  let opened = { plan: first, passphrase: '' };
  if (first.message || first.needsPassword) {
    opened = await openImportFile(title, send, first);
    if (!opened) return null;
  }
  const { plan, passphrase } = opened;
  if (!plan.added && !plan.conflicts.length) {
    showToast('Nothing to import: what is in this file is already here.');
    return null;
  }
  const answer = await confirmImport({ noun, title, plan, emptyNote });
  if (!answer) return null;
  return withUnlock(() => send({ dryRun: false, passphrase, ...answer }));
}
