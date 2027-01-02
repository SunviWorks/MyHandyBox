// MyHandyBox - developed by Aseem Sharma
// The one dialog to add or edit a bookmark. editBookmark({ bookmark }) edits, editBookmark({ preset }) starts a new
// bookmark from a copy, editBookmark() starts empty. Resolves true when something was saved. Needs vault.js.
//
// A bookmark is a list of fields. With one unnamed field it looks as simple as a browser bookmark; more fields are added
// only when wanted. A field with the lock on is a secret (a password and the like): the server stores it encrypted and the
// page never receives it unless the person asks to see it. An input that still stands for the stored secret is marked
// data-kept and is sent as null, which means "leave it as it is".
// Whether a value is a link or text is never asked: the server decides from the value (an http(s) or www. address is a link).

const VALUE_HINT = 'https://… or any text to copy';
const KEPT_HINT = 'Saved and hidden. Type to replace it.';

// One field: label, value, lock.
//   initial   what is stored (secrets arrive as a mask), or what a new field starts with
//   reveal    fetches the stored texts of this field: () => { value, values }
function bookmarkFieldEditor(initial, {
  reveal, onRemove, onChange }) {
  let secret = !!initial.isSecret;
  const storedSecret = !!initial.isSecret && !!initial.id;          // there is something encrypted to be careful with
  const stored = { value: initial.value ?? '', values: { ...(initial.values ?? {}) } };
  const preset = initial.preset ?? null;                             // a ready-made field: dropped when left empty

  const textInput = (current, isKept) => {
    const input = h('input', { value: isKept ? '' : current, autocomplete: 'off', spellcheck: false });
    if (isKept) input.dataset.kept = '1';
    input.addEventListener('input', () => { delete input.dataset.kept; });
    return input;
  };
  const kept = text => storedSecret && !!text;                       // a mask: the real text is not here

  // Every box of a secret has its own eye: showing one value shows no other.
  const eyes = [];
  const boxWithEye = (input, what) => {
    const eye = eyeButton(`Show or hide ${what}`, async () => {
      if (input.type === 'text') input.type = 'password';
      else if (await uncover(input)) input.type = 'text';
      setEye(eye, input.type === 'text');
    }, { extraClass: 'bm-show' });
    eyes.push(eye);
    return boxWithTools(input, eye);
  };

  const label = h('input', { class: 'bm-row-label', value: initial.label ?? '', placeholder: 'Label (optional)', autocomplete: 'off' });
  const value = textInput(stored.value, kept(stored.value));
  value.classList.add('bm-row-value');
  const inputs = [value];
  let solo = false;                                                          // the form says so: one unnamed field

  // Fetches the stored texts and puts one in the box asked for, or each in its box when none is named (the lock comes off).
  // A box that was not asked for stays empty, so what is typed into it replaces the saved value instead of adding to it.
  // False when the person did not unlock.
  async function uncover(only) {
    const wanted = only ? [only] : inputs;
    const masked = wanted.some(input => input.dataset.kept)
    ;
    if (!masked) return true;
    let real;
    try { real = await reveal(); }
    catch (error) { if (error.code !== 'cancelled') showError(error.message); return false; }
    stored.value = real.value;
    if (value.dataset.kept && wanted.includes(value)) value.value = real.value;
    return true;
  }

  const valueBox = boxWithEye(value, 'this value');
  valueBox.classList.add('bm-row-box');
  const lock = iconButton('🔒', 'Secret: keep this value encrypted', async () => {
    if (secret) {
      // taking the lock off shows the text and saves it readable, so it is asked about when something was protected
      if (!await uncover()) return;
      if (storedSecret && !await askYesNo('This value will be saved without encryption, readable by anyone who can open your data folder.',
        { title: 'Remove the lock?', okLabel: 'Remove the lock', danger: true })) return;
      inputs.forEach(input => { delete input.dataset.kept; });
    }
    secret = !secret;
    sync();
    onChange();
  }, 'bm-lock');
  const remove = iconButton('✕', 'Remove this field', async () => {
    if (storedSecret && !await askYesNo('The secret in this field is deleted when you press Save.', { title: 'Remove this field?', okLabel: 'Remove', danger: true })) return;
    onRemove();
  }, 'danger bm-remove');

  // Lock and remove stay at the end of the first line: they are for the whole field.
  const line = h('div', { class: 'bm-row-line' }, label, valueBox,
    lock, remove);

  const sync = () => {
    aria(lock, { pressed: secret });
    lock.textContent = secret ? '🔒' : '🔓';
    eyes.forEach(eye => { eye.hidden = !secret; setEye(eye, false); });
    inputs.forEach(input => {
      input.type = secret ? 'password' : 'text';
      input.placeholder = input.dataset.kept ? KEPT_HINT : secret ? 'Type the secret' : initial.example ?? (preset ? '' : VALUE_HINT);
    });
  };
  sync();

  const read = () => {
    const textOf = input => (input.dataset.kept ? null : input.value);
    const shared = { id: initial.id ?? '', label: label.value, isSecret: secret, value: textOf(value) };
    let result = shared;
    return result;
  };

  return {
    element: h('div', { class: 'bm-row' },
      line,
    ),
    label, value, read,
    setSolo: flag => { solo = flag; sync(); },
    isSecret: () => secret,
    // A ready-made field that was never filled in is simply not saved.
    isUnused: () => preset !== null && label.value === preset && !value.dataset.kept && value.value === '' && Object.values(read().values ?? {}).every(text => !text),
    // A field that is not a secret needs some text.
    isEmpty: () => !secret && [read().value, ...Object.values(read().values ?? {})].every(text => !(text ?? '').trim()),
    number: (n, only) => {
      remove.hidden = only;
      aria(label, { label: `Label of field ${n}` });
      aria(value, { label: `Value of field ${n}` });
    },
  };
}

async function editBookmark(options = {}) {
  const [knownTags] = await Promise.all([api('/api/tags'), refreshVault()]);
  const existing = options.bookmark ?? null;
  const start = existing ?? options.preset ?? null;
  const sourceId = existing?.id ?? options.preset?.copyFrom ?? null;     // where stored secrets come from

  const name = h('input', { value: start?.name ?? '', autocomplete: 'off' });
  const description = h('input', { value: start?.description ?? '', autocomplete: 'off' });
  const tagsBox = tagInput(start?.tags ?? [], knownTags);
  const error = h('div', { class: 'error-text', role: 'alert' });
  const caption = h('span', { class: 'label-text' });
  const list = h('div', { class: 'bm-fields' });
  const editors = [];

  const form = h('form', { method: 'dialog' });
  const changed = () => form.dispatchEvent(new Event('change', { bubbles: true }));       // counts as something not saved

  // With one unnamed, readable field the form is as plain as a browser bookmark: no label box, no frame.
  const refresh = () => {
    const solo = editors.length === 1 && !editors[0].label.value && !editors[0].isSecret();
    list.classList.toggle('solo', solo);
    editors.forEach((editor, i) => { editor.number(i + 1, editors.length === 1); editor.setSolo(solo); });
    caption.textContent = solo ? 'Website or text' : `Fields (${editors.length})`;
  };
  const addField = initial => {
    const editor = bookmarkFieldEditor(initial, {
      reveal: () => withUnlock(() => api('/api/bookmarks/reveal', { id: sourceId, valueId: initial.id })),
      onRemove: () => {
        const at = editors.indexOf(editor);
        editors.splice(at, 1);
        editor.element.remove();
        refresh();
        editors[Math.min(at, editors.length - 1)].value.focus();         // stay where the person was
        changed();
      },
      onChange: () => { refresh(); changed(); },
    });
    editors.push(editor);
    list.append(editor.element);
    refresh();
    return editor;
  };
  (start?.values?.length ? start.values : [{ preset: '' }]).forEach(addField);      // the first blank box may stay empty

  const goTo = input => { input.scrollIntoView?.({ block: 'nearest' }); input.focus(); };
  const addBlank = () => { const editor = addField({}); changed(); goTo(editor.label); };
  const addSet = set => {
    if (!set.keepBlank && editors.length === 1 && editors[0].isUnused()) editors.pop().element.remove();
    const [first] = set.fields.map(field => addField({ ...field, preset: field.label }));
    changed();
    goTo(first.value);
  };

  // An empty name suggests the host of the first address ("docs.example.test"): shown as the placeholder and used when it is left empty.
  const suggestedName = () => editors.filter(e => !e.isSecret())
    .flatMap(e => { const read = e.read(); return [read.value, ...Object.values(read.values ?? {})]; }).map(v => nameFromUrl(v ?? '')).find(Boolean) ?? '';
  const showSuggestion = () => { name.placeholder = suggestedName(); };

  // It sits at the bottom of the scrolling part: opening it by hand brings the whole of it into view.
  const more = h('details', { class: 'bm-more', open: !!(start?.description || start?.tags?.length) },
    h('summary', {
      onclick: () => {
        if (more.open) return;                                   // being closed
        setTimeout(() => { description.focus({ preventScroll: true }); more.scrollIntoView?.({ block: 'end' }); });   // once it is open
      },
    }, 'Description and tags'),
    h('label', {}, 'Description', description),
    h('div', {}, h('span', { class: 'label-text' }, 'Tags'), tagsBox.element));

  const save = h('button', { class: 'btn primary', value: 'ok' }, 'Save');
  form.append(
    h('div', { class: 'bm-dialog-head' }, h('h3', {}, `${existing ? 'Edit' : 'New'} bookmark`)),
    h('div', { class: 'bm-dialog-body' },
      h('label', {}, 'Name', name),
      h('div', {}, caption, list,
        h('div', { class: 'bm-add' },
          h('button', { type: 'button', class: 'btn small', onclick: addBlank }, '＋ Add a field'),
          BOOKMARK_SETS.map(set => h('button', { type: 'button', class: 'btn small', onclick: () => addSet(set) }, `＋ ${set.title}`)))),
      more),
    h('div', { class: 'bm-dialog-foot' }, error,
      h('div', { class: 'buttons' }, save, h('button', { class: 'btn', value: 'cancel' }, 'Cancel'))));

  const dialog = h('dialog', { class: 'wide bm-dialog' }, form);
  form.addEventListener('input', showSuggestion);
  form.addEventListener('change', showSuggestion);
  showSuggestion();

  let saved = false;
  form.addEventListener('submit', async event => {
    if (event.submitter?.value === 'cancel') return;      // let the dialog close
    event.preventDefault();
    if (save.disabled) return;
    const refuse = (message, input) => { error.textContent = message; editors.forEach(e => e.element.classList.remove('invalid')); if (input) goTo(input); };
    const used = editors.filter(e => editors.length === 1 || !e.isUnused());
    const typedName = name.value.trim() ? name.value : suggestedName();
    if (!typedName) return refuse('Name is required.', name);
    if (!used.length) return refuse('Fill in at least one field.', editors[0].value);
    const empty = used.findIndex(e => e.isEmpty());
    if (empty >= 0) {
      refuse(`${used.length === 1 ? 'The value' : `Field ${editors.indexOf(used[empty]) + 1}`} is empty. Type it, or remove this field.`, used[empty].value);
      used[empty].element.classList.add('invalid');
      return;
    }
    refuse('');
    save.disabled = true;
    try {
      const body = {
        id: existing?.id ?? null, name: typedName, description: description.value, tags: tagsBox.getTags(),
        pinned: existing?.pinned ?? false, values: used.map(e => e.read()), ...(options.preset?.copyFrom ? { copyFrom: options.preset.copyFrom } : {}),
      };
      const reply = await withUnlock(() => api('/api/bookmarks', body));
      saved = true;
      dialog.close('ok');
      if (reply.warnings?.length) showToast(reply.warnings.join(' '), { ms: 15000 });
    } catch (err) {
      error.textContent = err.code === 'cancelled' ? 'Not saved yet: your master password is needed to encrypt the secret.' : err.message;
    } finally {
      save.disabled = false;
    }
  });

  dialog.dataset.confirmDiscard = '1';                  // closing it with something typed or changed asks first (dialogs.js)
  document.body.append(dialog);
  const closed = openDialog(dialog);
  (start ? editors[0].value : name).focus();
  await closed;
  dialog.remove();
  return saved;
}
