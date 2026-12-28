// MyHandyBox
// Developed by Aseem Sharma
//
// The two dialogs every export and import uses, so they look and read the same everywhere:
//   askExport  - one list of what goes (tickChooser), whether secret values go along (not unless ticked), their sharing
//                password, and a message for the other person.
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

// One list of what a file will hold, as a tree: each thing with its tick and the icon of its kind (typeIcon), and under it a
// tick for each of its values, so that any one can be left behind. All are ticked at first. Find knows names, kinds, the names
// and places of values and the values that are not secret; the top box works on what is shown.
// things: [{ key, id, name, kind, noun, listed, neededBy, why, keeps, dropsFields, unnamed }]. A thing with listed: false is
// there only for the things that need it (their ids): it leaves the list when none of them is ticked, and says why while one
// is. keeps: it goes whether or not its values are ticked. dropsFields: a field none of whose values is ticked is left out
// altogether. unnamed: what a value is called where it has no name.
// values: [{ owner, field, at, label, place, secret, preview, note }] (the server's OfferedRow). owner: the id of the thing
// that holds it; field and at: what the export is told. A secret one is listed only while secret values are included.
function tickChooser(things, { values = [], changed = () => {} } = {}) {
  let included = false;
  const box = value => h('input', { type: 'checkbox', checked: true, value });
  const entries = things.map(thing => {
    const held = values.filter(value => value.owner === thing.id);
    // one plain value in one place is the thing itself: its own row shows it
    const solo = !thing.keeps && held.length === 1 && !held[0].secret && !held[0].place;
    const rows = held.map(value => {
      const tick = box(`${value.field}@${value.at}`);
      const label = value.label || thing.unnamed || (value.place ? '' : 'Value');
      const name = h('span', { class: 'pick-label' }, label);
      const preview = h('span', { class: 'pick-preview muted' }, value.secret ? '••••••' : value.preview);
      const row = h('label', { class: 'pick-row pick-value', title: value.secret ? null : value.preview }, tick,
        label ? name : '',                                  // a value with no name starts with its place
        h('span', { class: 'pick-place' }, value.place ? h('span', { class: 'pick-chip' }, value.place) : ''),
        h('span', { class: 'pick-lock' }, value.secret ? typeIcon('Secret') : ''),
        preview,
        value.note ? h('span', { class: 'warn-text' }, value.note) : '');
      return { value, label, name, preview, box: tick, row, mine: true };
    });
    const tick = box(thing.key);
    const name = h('span', { class: 'pick-name' }, thing.name), extra = h('span', { class: 'pick-extra muted' }), why = h('span', { class: 'muted' });
    const fold = h('button', { class: 'pick-fold', type: 'button', 'aria-label': `Values of ${thing.name}` });
    const under = h('div', { class: 'pick-values' }, solo ? [] : rows.map(r => r.row));
    const group = h('div', { class: 'pick-group' },
      h('div', { class: 'pick-line' }, fold, h('label', { class: 'pick-row pick-item' }, tick, typeIcon(thing.kind), name, extra, why)), under);
    return { thing, rows, solo, box: tick, name, extra, why, fold, under, group, mine: true, off: false, open: true };
  });

  const visible = entry => entry.rows.filter(r => included || !r.value.secret);
  const goes = entry => !entry.off && entry.mine && (!!entry.thing.keeps || !visible(entry).length || visible(entry).some(r => r.mine));
  const going = () => entries.filter(goes);
  const sending = () => going().flatMap(entry => visible(entry).filter(r => r.mine && r.value.secret));
  const matches = (thing, words, row) => matchesSearch({ name: `${thing.name} ${thing.kind} ${row?.label ?? ''} ${row?.value.place ?? ''}`,
    tags: [], text: row && !row.value.secret ? row.value.preview : '' }, words);
  const foldable = () => entries.filter(e => !e.off && !e.solo && visible(e).length);

  const every = h('input', { type: 'checkbox', checked: true, 'aria-label': 'All items shown' });
  const count = h('span', { class: 'pick-count' });
  const foldAll = h('button', { class: 'link pick-fold-all', type: 'button' });
  const find = h('input', { type: 'search', autocomplete: 'off', placeholder: 'Find…', 'aria-label': 'Find an item', title: 'Search names, kinds, field names and the values that are not secret' });
  const none = h('p', { class: 'muted small', hidden: true }, 'Nothing matches.');

  const show = () => {
    const words = searchWords(find.value);
    for (const e of entries) e.off = false;
    const listed = new Set(entries.filter(e => e.thing.listed !== false && goes(e)).map(e => e.thing.id));
    for (const e of entries) {
      const needed = (e.thing.neededBy ?? []).some(id => listed.has(id));
      e.off = e.thing.listed === false && !needed;
      const on = goes(e), under = visible(e), self = matches(e.thing, words);
      e.why.textContent = needed ? e.thing.why : '';
      e.box.checked = on && under.every(r => r.mine);
      e.box.indeterminate = on && !e.box.checked;
      let found = false;
      for (const r of e.rows) {
        const there = included || !r.value.secret;
        r.row.hidden = !there || !(self || matches(e.thing, words, r));
        r.box.checked = on && r.mine;
        r.name.replaceChildren(...[marked(r.label, words, true)].flat());
        if (!r.value.secret) r.preview.replaceChildren(...[marked(r.value.preview, words, true)].flat());
        found ||= !r.row.hidden;
      }
      e.group.hidden = e.off || !(self || found);
      e.name.replaceChildren(...[marked(e.thing.name, words, true)].flat());
      const open = e.open || words.length > 0;
      e.under.hidden = !open;
      e.fold.classList.toggle('none', e.solo || !under.length);
      e.fold.setAttribute('aria-expanded', String(open));
      // what the line of the thing has to say of its values
      const unsent = e.rows.length - under.length;
      e.extra.replaceChildren(...e.solo ? [marked(e.rows[0].value.preview, words, true)].flat()
        : unsent ? [typeIcon('Secret'), ` ${plural(unsent, 'secret value')} not sent`]
          : !open && under.length ? [plural(under.length, 'value')] : []);
    }
    none.hidden = entries.some(e => !e.group.hidden);
    count.textContent = `${going().length} of ${entries.filter(e => !e.off).length}`;
    const shown = entries.filter(e => !e.group.hidden).flatMap(e => [e.box, ...visible(e).filter(r => !r.row.hidden && !e.solo).map(r => r.box)]);
    every.checked = shown.length > 0 && shown.every(b => b.checked);
    every.indeterminate = !every.checked && shown.some(b => b.checked || b.indeterminate);
    foldAll.hidden = !foldable().length;
    foldAll.textContent = foldable().some(e => e.open) ? 'Collapse all' : 'Expand all';
  };

  every.addEventListener('change', () => {
    const words = searchWords(find.value);
    for (const e of entries.filter(e => !e.group.hidden)) {
      const self = matches(e.thing, words);
      if (every.checked || self) e.mine = every.checked;
      // every value Find lets through, listed or not: with nothing ticked the secret ones leave the list, and still have to follow
      for (const r of e.rows) if (self || matches(e.thing, words, r)) r.mine = every.checked;
    }
    show(); changed();
  });
  for (const e of entries) {
    e.box.addEventListener('change', () => {
      e.mine = e.box.checked;
      for (const r of e.rows) r.mine = e.mine;
      show(); changed();
    });
    for (const r of e.rows) r.box.addEventListener('change', () => {
      if (r.box.checked) {
        if (!goes(e)) for (const other of e.rows) other.mine = false;       // one value of a thing left out: only that one
        e.mine = true;
      }
      r.mine = r.box.checked;
      show(); changed();
    });
    e.fold.addEventListener('click', () => { e.open = !e.open; show(); });
  }
  foldAll.addEventListener('click', () => {
    const open = !foldable().some(e => e.open);
    for (const e of entries) e.open = open;
    show();
  });
  find.addEventListener('input', show);
  find.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });      // Enter must not press Export
  const element = h('div', { class: 'pick-list tree' },
    things.length === 1 && values.length < 2 ? null : h('div', { class: 'pick-head' }, h('label', {}, every, 'Items: ', count), foldAll, find),
    h('div', { class: 'pick-scroll' }, entries.map(e => e.group), none));
  show();
  return {
    element,
    include: on => { included = on; show(); },
    ticked: () => going().map(e => e.thing.key),
    // what the export is told to leave behind: things, whole fields and single values
    without: () => entries.filter(e => !e.off).flatMap(e => {
      if (!goes(e)) return [e.thing.key];
      const under = visible(e);
      const dropped = new Set(e.thing.dropsFields
        ? under.map(r => r.value.field).filter(field => under.every(r => r.value.field !== field || !r.mine)) : []);
      return [...dropped, ...under.filter(r => !r.mine && !dropped.has(r.value.field)).map(r => `${r.value.field}@${r.value.at}`)];
    }),
    // the secret values that could go with what is ticked, the fields of those that do, and what there is to know about them
    available: () => entries.filter(e => !e.off && e.mine).reduce((sum, e) => sum + e.rows.filter(r => r.value.secret).length, 0),
    secrets: () => [...new Set(sending().map(r => r.value.field))],
    noted: () => sending().filter(r => r.value.note).map(r => r.value.note),
    // '2 of 3 bookmarks · 1 note · 2 values left out'
    holds: () => {
      const kinds = new Map();
      for (const e of entries.filter(e => !e.off)) {
        const kind = kinds.get(e.thing.noun) ?? { some: 0, all: 0 };
        kind.all++;
        if (goes(e)) kind.some++;
        kinds.set(e.thing.noun, kind);
      }
      const left = going().reduce((sum, e) => sum + visible(e).filter(r => !r.mine).length, 0);
      return [...[...kinds].map(([noun, { some, all }]) => (some === all ? plural(all, noun) : `${some} of ${plural(all, noun)}`)),
        ...(left ? [`${plural(left, 'value')} left out`] : [])].join(' · ');
    },
  };
}

const MIN_SHARING_PASSWORD = 10;       // the server's rule (ExportFile), said here while it is typed

// The two boxes of the sharing password, each with what is wrong with it right under it, where the person is looking.
function sharingPassword() {
  const pass = h('input', { type: 'password', autocomplete: 'off' }), again = h('input', { type: 'password', autocomplete: 'off' });
  const first = h('p', { class: 'field-said', 'aria-live': 'polite' }), second = h('p', { class: 'field-said', 'aria-live': 'polite' });
  let tried = false, refused = '';
  const say = (line, text, wrong) => {
    line.textContent = text;
    line.classList.toggle('wrong', !!text && wrong);
  };
  const check = () => {
    const short = pass.value.length < MIN_SHARING_PASSWORD, started = tried || pass.value !== '';
    say(first, refused || (short ? `At least ${MIN_SHARING_PASSWORD} characters${started ? ` (${pass.value.length} so far)` : ''}.` : ''), !!refused || started);
    // while the second is still on the way to the first, it is not wrong yet
    const differs = again.value !== pass.value && (tried || (again.value !== '' && !pass.value.startsWith(again.value)));
    say(second, differs ? 'The two passwords do not match.' : '', true);
  };
  pass.addEventListener('input', () => { refused = ''; check(); });
  again.addEventListener('input', check);
  check();
  return {
    element: h('div', { class: 'pick-passwords' }, h('div', {}, passwordBox('Sharing password', pass), first), h('div', {}, passwordBox('Type it again', again), second)),
    value: () => pass.value,
    // on Export: says what is wrong and gives the box to go to, or null
    wrong: () => {
      tried = true;
      check();
      return pass.value.length < MIN_SHARING_PASSWORD ? pass : again.value !== pass.value ? again : null;
    },
    refuse: message => { refused = message; check(); return pass; },     // the server will not take it (the master password)
  };
}

// The line under a pop-up's buttons that says why nothing happened: beside them, so it is seen however small the window.
const errorLine = () => h('div', { class: 'error-text', role: 'alert' });

// things and values: see tickChooser. notes: said at the foot, as one line. warning: what the sender should think about
// first. choice: a question of the page's own about the file, { content, answer() }; what it answers goes to send with the
// rest. allowNone: a file that holds no ticked thing is still worth making.
// send({ secrets, without, passphrase, message }, ticked) returns { file }, a text or a Blob; it is downloaded as fileName.
async function askExport({ title, things, values = [], choice = null, notes = [], warning = '', allowNone = false, send, fileName }) {
  const include = h('input', { type: 'checkbox', name: 'include-secrets' }), includeText = document.createTextNode('');
  const includeRow = h('label', { class: 'check' }, include, includeText);
  const chooser = tickChooser(things, { values, changed: () => settle() });
  const password = sharingPassword();
  const alsoUsed = h('p', { class: 'warn-text', hidden: true });
  const secretPart = h('div', { class: 'transfer', hidden: true }, password.element, alsoUsed,
    h('p', { class: 'notice' }, 'Use a new password, not your master password. Share it with your recipients separately from the file.'));
  const holds = h('p', { class: 'holds-line' });
  // the list stays closed until someone wants to choose; open, it takes the room the window has and scrolls inside itself
  const choose = h('button', { class: 'link choose', type: 'button', 'aria-expanded': 'false', onclick: () => {
    chooser.element.hidden = !chooser.element.hidden;
    choose.setAttribute('aria-expanded', String(!chooser.element.hidden));
  } }, 'Choose what to send');
  chooser.element.hidden = true;
  const message = h('textarea', { rows: 2, maxLength: MAX_MESSAGE });
  const error = errorLine();
  const dialog = transferDialog(title,
    includeRow, secretPart,
    h('div', { class: 'holds' }, holds, things.length ? [choose, chooser.element] : null),
    choice?.content,
    h('label', {}, 'Message for the person importing (optional)', message),
    warning ? h('p', { class: 'notice' }, warning) : null,
    notes.length ? h('p', { class: 'muted small' }, notes.join(' ')) : null,
    transferButtons(error, h('button', { class: 'btn primary', value: 'ok' }, 'Export')));
  dialog.classList.add('wide', 'export');
  const asking = () => include.checked && chooser.available() > 0;
  const settle = () => {
    const available = chooser.available();
    includeText.textContent = `Include secret values (${available})`;
    includeRow.hidden = !available;
    secretPart.hidden = !asking();
    chooser.include(asking());                      // the secret values are listed only while they are included
    const noted = chooser.noted();
    alsoUsed.hidden = !noted.length;
    alsoUsed.textContent = noted.length ? `${plural(noted.length, 'secret value')} being sent ${noted.length === 1 ? 'is' : 'are'} ${noted[0]}.` : '';
    holds.textContent = `Holds ${chooser.holds() || 'no items'}`;
  };
  include.addEventListener('change', settle);
  settle();
  let goTo = null;                                   // the box that needs another look
  try {
    for (;;) {
      const answer = openDialog(dialog);
      goTo?.focus();
      goTo?.scrollIntoView?.({ block: 'center' });
      if ((await answer) !== 'ok') return;
      goTo = null;
      error.textContent = '';
      const going = chooser.secrets();
      if (!allowNone && !chooser.ticked().length) { error.textContent = 'Tick at least one item.'; continue; }
      if (going.length && (goTo = password.wrong())) continue;
      try {
        const body = { secrets: going, without: chooser.without(), passphrase: going.length ? password.value() : '', message: message.value, ...choice?.answer() };
        const ticked = chooser.ticked();
        const { file } = await withUnlock(() => send(body, ticked));
        return file instanceof Blob ? downloadBlob(file, fileName) : downloadText(file, fileName);
      } catch (failure) {
        if (failure.code === 'sharing-password') goTo = password.refuse(failure.message);
        // the password question was cancelled: back to this pop-up, with everything as it was
        else error.textContent = failure.code === 'cancelled' ? '' : failure.message;
      }
    }
  } finally { dialog.remove(); }
}

// The sender's message and, when the file holds secret values, its password. Returns { plan, passphrase }, or null when the
// person cancelled.
async function openImportFile(title, send, first) {
  const pass = h('input', { type: 'password', autocomplete: 'off' });
  const error = errorLine();
  const dialog = transferDialog(title,
    first.message ? h('p', { class: 'muted small' }, 'Message from the sender') : null,
    first.message ? h('p', { class: 'message-text' }, first.message) : null,
    first.needsPassword ? passwordBox('Sharing password', pass) : null,
    transferButtons(error, h('button', { class: 'btn primary', value: 'ok' }, 'Continue')));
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
// steps: [{ name, content, draw(), answer() }]. review(answers) resolves to { heading, lines, warnings, count } for them;
// a line is a text, or an element such as a shortList.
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
        last.replaceChildren(h('p', {}, heading), ...warnings.map(text => h('p', { class: 'notice' }, text)),
          ...lines.map(line => (line instanceof Node ? line : h('p', { class: 'muted small' }, line))));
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
  if (!steps.length) void go(0);                                   // nothing to decide: straight to the check
  try {
    return (await openDialog(dialog)) === 'ok' ? answers() : null;
  } finally { dialog.remove(); }
}

// Imports a file that holds several kinds: one screen for each that has something to decide, then one to check; nothing is
// saved until Import is pressed there. stepsFor(plan) gives the screens (one with no content is left out), check(plan, answers)
// says what the last one shows for a dry run with those answers. waiting(plan): something comes in without anything to decide,
// so the check screen is shown by itself. Resolves to the plan carried out, or null.
async function runStepImport({ title, send, stepsFor, check, waiting = () => false }) {
  const first = await withUnlock(() => send({ dryRun: true }));
  let opened = { plan: first, passphrase: '' };
  if (first.message || first.needsPassword) {
    opened = await openImportFile(title, send, first);
    if (!opened) return null;
  }
  const { plan, passphrase } = opened;
  const steps = stepsFor(plan).filter(step => step.content.flat().length);
  if (!steps.length && !waiting(plan)) {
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
