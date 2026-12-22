// MyHandyBox - developed by Aseem Sharma
// The first-run Welcome page. It asks only for what is still missing: your name, where to keep your data, and what a feature asks
// (a feature adds its own: features.js registerSetupPart). See server/Setup.cs.

const $ = id => document.getElementById(id);

(async function start() {
  let status;
  try { status = await api('/api/setup'); }
  catch (error) { $('intro').textContent = `Could not load the setup: ${error.message}`; return; }

  if (!status.needsName && !status.needsFolder && !SETUP_PARTS.some(part => part.applies(status))) { location.replace('/'); return; }
  buildForm(status);
})();

function buildForm(status) {
  const sections = [];            // each: { element, isReady() }
  let foundExisting = false;      // the chosen folder already has data: what a feature asked about it is answered already
  let number = 0;
  const title = text => h('h3', { class: 'setup-title' }, `${++number}. ${text}`);

  // ---- 1. your name
  const name = h('input', { maxlength: status.maxNameLength, autocomplete: 'off', value: status.userName ?? status.suggestedName ?? '' });
  const nameCount = h('span', { class: 'muted small' });
  if (status.needsName) {
    const refresh = () => { nameCount.textContent = `${name.value.trim().length} / ${status.maxNameLength} characters (at least ${status.minNameLength})`; };
    name.addEventListener('input', () => { refresh(); update(); });
    refresh();
    sections.push({
      element: h('section', { class: 'setup-section' }, title('Your name'),
        h('p', { class: 'muted small' }, 'Any name you like. It is recorded against what you create or change, so you can see who did what.'),
        name, nameCount),
      missing: 'your name',
      isReady: () => { const n = name.value.trim().length; return n >= status.minNameLength && n <= status.maxNameLength; },
    });
  }

  // ---- 2. data folder
  const folder = h('input', { autocomplete: 'off', value: status.suggestedFolder });
  const folderNote = h('p', { class: 'small', style: 'margin:0' });
  if (status.needsFolder) {
    let timer;
    const probe = async () => {
      try {
        const result = await api(`/api/setup/folder?path=${encodeURIComponent(folder.value)}`);
        foundExisting = !!result.foundExisting;
        folderNote.className = 'small ' + (result.problem ? 'error-text' : 'muted');
        folderNote.textContent = result.problem
          ?? (result.foundExisting ? `Found existing ${PRODUCT.name} data here: what it holds is used.`
            : result.fullPath ? `Will be created if it does not exist: ${result.fullPath}` : '');
      } catch (error) { folderNote.textContent = ''; }
      parts.forEach(part => { part.element.hidden = foundExisting; });
      update();
    };
    folder.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(probe, 300); update(); });
    sections.push({
      element: h('section', { class: 'setup-section' }, title(`Where should ${PRODUCT.name} keep your data?`),
        h('p', { class: 'muted small' }, `Everything you create is stored in this folder. Pick any folder you can write to, outside ${PRODUCT.name}’s own folder.`),
        folder, folderNote),
      missing: 'a folder for your data',
      isReady: () => folder.value.trim() !== '',
    });
    setTimeout(probe, 0);
  }

  // ---- the features' questions (a part is added by a feature: features.js: registerSetupPart)
  const parts = SETUP_PARTS.filter(part => part.applies(status)).map(part => part.create({ status, title, update: () => update() }));
  parts.forEach(part => sections.push({ element: part.element, missing: part.missing, isReady: () => foundExisting || part.isReady() }));

  // ---- save
  const error = h('div', { class: 'error-text' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save and continue');
  const missing = h('span', { class: 'muted small', id: 'setup-missing', role: 'status' });
  function update() {
    parts.forEach(part => part.refresh?.());
    const waiting = sections.filter(s => !s.isReady()).map(s => s.missing);
    save.disabled = waiting.length > 0;
    missing.textContent = waiting.length ? `Still needed: ${waiting.join(', ')}.` : '';
  }
  $('setup-form').replaceChildren(...sections.map(s => s.element), error, h('div', { class: 'buttons-left' }, save, missing));
  $('setup-form').hidden = false;
  $('intro').textContent = sections.length === 1 ? 'One quick question, asked once.' : `${sections.length} quick questions, asked once.`;
  update();

  $('setup-form').addEventListener('submit', async event => {
    event.preventDefault();
    error.textContent = '';
    save.disabled = true;
    const body = {};
    if (status.needsName) body.userName = name.value;
    if (status.needsFolder) body.dataFolder = folder.value;
    parts.filter(part => !part.element.hidden).forEach(part => Object.assign(body, part.answer()));
    try {
      await api('/api/setup', body);
      location.replace('/');
    } catch (err) {
      error.textContent = err.message;
      update();
    }
  });
}
