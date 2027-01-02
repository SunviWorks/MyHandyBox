// MyHandyBox
// Developed by Aseem Sharma
//
// The diagrams part of the Quick Notes group on the Settings page: one card for the optional Mermaid library, in three states.
// Not added: copy a command and run it, or choose a file. On: the file in use and Turn off. Turned off: use that copy again, choose
// another file, or delete MyHandyBox's copy. The app ships and downloads no library (see Diagrams.cs). What is done here is done at
// once: there is nothing for Save.

function diagramSettings({ refresh }) {
  const pill = h('span', { class: 'diagram-state' });
  const content = h('div', { class: 'diagram-content' });
  const problem = h('p', { class: 'error-text', role: 'alert', hidden: true });
  const picker = h('input', { type: 'file', accept: '.js', hidden: true });
  const section = h('div', { id: 'diagram-settings' },
    h('div', { class: 'setting' },
      h('div', { class: 'diagram-head' }, h('span', { class: 'setting-title' }, 'Flowcharts and charts'), pill, h('span', { class: 'setting-where' }, 'This computer')),
      h('div', { class: 'diagram-setup' }, problem, content, picker)));

  const button = (text, onclick, { icon, more = '' } = {}) => h('button', { type: 'button', class: `btn ${more}`, onclick }, icon ? drawnIcon(icon) : null, icon ? ` ${text}` : text);
  const turn = on => act('/api/notes/diagram-switch', { on });
  const lead = text => h('p', { class: 'diagram-lead', role: 'status' }, text);
  const row = (action, text) => h('div', { class: 'diagram-way' }, action, text ? h('span', { class: 'muted small' }, text) : null);
  const or = () => h('p', { class: 'diagram-or' }, 'or');
  const inUse = state => [
    h('input', { type: 'text', class: 'diagram-path', readOnly: true, value: state.path, title: state.path, 'aria-label': 'Mermaid file in use' }),
    state.tested === false ? h('p', { class: 'warn-text' }, `This is not the file ${PRODUCT.name} was tested with (Mermaid ${state.version}).`) : null];

  // another file: for a person at work, where it may come from; at home, just its name
  const choose = (state, words) => row(button('Choose a file…', () => picker.click(), { icon: 'folder' }),
    state.technical ? `${words}, for example from your organisation’s package mirror.` : `${words}.`);

  // the same in every state and for every product: what a bad copy could do, the owner's own words on company policy, and
  // what drawing costs in time (only a page that has a diagram loads the library)
  const policy = () => h('ul', { class: 'warn-text diagram-warning' },
    h('li', {}, 'A malicious copy of Mermaid could leak the text of the diagrams it draws, so add one only from a source you trust.'),
    h('li', {}, `If you use ${PRODUCT.name} at work, please check your organisation’s policies before adding third-party libraries. Ensuring compliance is your responsibility.`),
    h('li', {}, 'Diagrams take a moment to draw: pages with many or large diagrams may feel slower. Pages without diagrams aren’t affected.'));

  function notAdded(state) {
    const copy = button('Copy install command', () => copyText(state.command, copy), { icon: 'copy', more: 'primary' });
    return [
      lead(`Diagrams in your notes show as plain text. To draw them, add the free Mermaid library. ${PRODUCT.name} doesn’t include it, so you add it yourself. Version ${state.version} is tested.`),
      row(copy, `Paste it in ${navigator.platform.startsWith('Win') ? 'PowerShell' : 'a terminal'}, press Enter, then come back.`),
      h('code', { class: 'diagram-command', tabindex: '0', 'aria-label': 'The command' }, state.command),
      or(),
      choose(state, 'If you already have mermaid.min.js'),
      policy()];
  }

  const on = state => [
    lead('Your notes now draw diagrams. Reload any note that is already open.'),
    ...inUse(state),
    row(button('Turn off', () => turn(false))),
    policy()];

  const off = state => [
    lead('Diagrams in your notes show as plain text. Mermaid is already on this computer:'),
    ...inUse(state),
    row(button('Use this copy', () => turn(true), { more: 'primary' })),
    or(),
    choose(state, 'If you have a separate mermaid.min.js'),
    policy(),
    row(button(`Delete ${PRODUCT.name}’s copy`, async () => {
      const yes = await askYesNo(`Your notes and your own files aren’t touched. To draw diagrams again, you’ll need to add Mermaid again.`,
        { title: `Delete ${PRODUCT.name}’s copy of Mermaid?`, okLabel: 'Delete copy', danger: true });
      if (yes) await act('/api/notes/diagram-library-remove', {});
    }, { more: 'small danger-text' }))];

  let shown = null;
  function show(state) {
    problem.hidden = true;
    // drawn only when something differs: this is read again each time the window is returned to, and must not take the focus away
    const now = JSON.stringify(state);
    if (now === shown) return;
    shown = now;
    pill.textContent = state.on ? 'On' : 'Off';
    pill.classList.toggle('on', state.on);
    content.replaceChildren(...(state.on ? on : state.path ? off : notAdded)(state).filter(Boolean));
    refresh();
  }

  async function read() {
    try { show(await api('/api/notes/diagrams')); }
    catch (error) { problem.textContent = `This could not be checked: ${error.message}`; problem.hidden = false; }
  }

  async function act(route, body) {
    try { await api(route, body); }
    catch (error) { await showError(error.message, 'Not added'); }
    await read();
  }

  picker.addEventListener('change', async () => {
    const file = picker.files[0];
    if (!file) return;
    // a file far too big is not even read; the server says what is wrong with anything else
    const content = file.size > 10 * 1024 * 1024 ? '' : await file.text();
    picker.value = '';
    await act('/api/notes/diagram-library', { content });
  });

  // after the command was run in another window, coming back is enough
  window.addEventListener('focus', read);

  let placed = false;
  return {
    inside: 'Quick Notes', section,
    load() {
      read().then(() => {
        // a note's link ends at this card; the rail's own address ends at the group
        if (!placed && location.hash === '#diagram-settings') section.scrollIntoView();
        else if (!placed && location.hash === '#group-quick-notes') section.closest('section').scrollIntoView();
        placed = true;
      });
    },
    changed: () => false, body: () => ({}), update() {},
  };
}

registerSettingsPart({ create: diagramSettings });
