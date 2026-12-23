// MyHandyBox - developed by Aseem Sharma
// The first-run Welcome page. It opens while something is still missing and then shows everything with what is set now, to keep or
// change: your name, where to keep your data, and what a feature asks
// (a feature adds its own: features.js registerSetupPart). See server/Setup.cs.

const $ = id => document.getElementById(id);

(async function start() {
  let status;
  try { status = await api('/api/setup'); }
  catch (error) { $('intro').textContent = `Could not load the setup: ${error.message}`; return; }

  if (!status.needsSetup) { location.replace('/'); return; }
  buildForm(status);
})();

function buildForm(status) {
  const sections = [];            // each: { element, missing, shows(), isReady() }
  const data = { changed: status.needsFolder, existing: false, checking: false };      // about the folder typed: another one? with data already?
  const title = text => { const heading = h('h3', { class: 'setup-title' }, text); heading.dataset.title = text; return heading; };      // numbered by update()

  // ---- 1. your name
  const name = h('input', { maxlength: status.maxNameLength, autocomplete: 'off', value: status.userName ?? status.suggestedName ?? '' });
  const nameCount = h('span', { class: 'muted small' });
  const recount = () => { nameCount.textContent = `${name.value.trim().length} / ${status.maxNameLength} characters (at least ${status.minNameLength})`; };
  name.addEventListener('input', () => { recount(); update(); });
  recount();
  sections.push({
    element: h('section', { class: 'setup-section' }, title('Your name'),
      h('p', { class: 'muted small' }, 'Any name you like. It is recorded against what you create or change, so you can see who did what.'),
      name, nameCount),
    missing: 'your name',
    isReady: () => { const n = name.value.trim().length; return n >= status.minNameLength && n <= status.maxNameLength; },
  });

  // ---- 2. data folder
  const folder = h('input', { name: 'dataFolder', autocomplete: 'off', value: status.dataFolder ?? status.suggestedFolder, readOnly: Boolean(status.folderFromEnvironment) });
  const folderNote = h('p', { class: 'small muted', id: 'setup-folder-note', style: 'margin:0' },
    status.folderFromEnvironment ? 'Fixed by how the app was started, so it cannot be changed here.' : status.dataFolder ? 'This is the folder in use now.' : '');
  let timer;
  const probe = async () => {
    const asked = folder.value;
    try {
      const result = await api(`/api/setup/folder?path=${encodeURIComponent(asked)}`);
      if (asked !== folder.value) return;                  // typed on: a later look answers
      data.changed = status.needsFolder || !result.current;
      data.existing = data.changed && Boolean(result.foundExisting);
      const moved = status.dataFolder && data.changed ? ' Nothing is moved: what is in the folder used now stays there.' : '';
      folderNote.className = 'small ' + (result.problem ? 'error-text' : 'muted');
      folderNote.textContent = result.problem
        ?? (result.current ? 'This is the folder in use now.'
          : result.foundExisting ? `Found existing ${PRODUCT.name} data here: what it holds is used.${moved}`
          : result.fullPath ? `Will be created if it does not exist: ${result.fullPath}${moved}` : '');
    } catch (error) {                                      // not looked at: what was typed is still what is meant
      data.changed = status.needsFolder || asked !== status.dataFolder;
      data.existing = false;
      folderNote.className = 'small error-text';
      folderNote.textContent = `The folder could not be checked: ${error.message}`;
    }
    data.checking = false;
    update();
  };
  folder.addEventListener('input', () => { data.checking = true; clearTimeout(timer); timer = setTimeout(probe, 300); update(); });
  sections.push({
    element: h('section', { class: 'setup-section' }, title(`Where should ${PRODUCT.name} keep your data?`),
      h('p', { class: 'muted small' }, `Everything you create is stored in this folder. Pick any folder you can write to, outside ${PRODUCT.name}’s own folder.`),
      folder, folderNote),
    missing: 'a folder for your data',
    isReady: () => folder.value.trim() !== '' && !data.checking,
  });
  if (status.needsFolder) { data.checking = true; setTimeout(probe, 0); }

  // ---- the features' questions (a part is added by a feature: features.js: registerSetupPart)
  const parts = SETUP_PARTS.filter(part => part.applies(status)).map(part => part.create({ status, title, update: () => update() }));
  parts.forEach(part => sections.push({ element: part.element, missing: part.missing, shows: () => part.shows(data), isReady: part.isReady }));

  // ---- optional: start with the computer, an icon on the desktop, and what a feature offers (features.js: welcome)
  const offers = featureParts('welcome').map(part => part.create(status)).filter(Boolean);
  const atLogin = h('input', { type: 'checkbox', name: 'startAtLogin', checked: Boolean(status.startAtLogin) });
  const onDesktop = h('input', { type: 'checkbox', name: 'desktopShortcut', checked: Boolean(status.desktopShortcut) });
  const extras = h('section', { class: 'setup-section' }, h('h3', { class: 'setup-title' }, 'Optional (you can change these later)'),
    h('label', { class: 'check' }, atLogin, `Start ${PRODUCT.name} when I log in to this computer`),
    h('p', { class: 'muted small' }, 'It starts quietly, without a window.'),
    status.inDownloads ? h('p', { class: 'warn-text' }, `${PRODUCT.name} is running from your Downloads folder, which people often clear out. Before making a desktop icon, stop it, move its folder to ${status.moveTo}, and start it there.`) : null,
    h('label', { class: 'check' }, onDesktop, `Put a ${PRODUCT.name} icon on my desktop`),
    h('p', { class: 'muted small' }, `Double-click it to open ${PRODUCT.name}, starting it first when it is not running.`),
    status.canPin ? h('p', { class: 'muted small' }, 'To pin it to the taskbar: right-click the desktop icon, choose “Show more options”, then “Pin to taskbar”.') : null,
    offers.map(offer => offer.element));

  // ---- save
  const error = h('div', { class: 'error-text' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save and continue');
  const missing = h('span', { class: 'muted small', id: 'setup-missing', role: 'status' });
  function update() {
    let number = 0;
    for (const section of sections) {
      section.element.hidden = section.shows ? !section.shows() : false;
      const heading = section.element.querySelector('[data-title]');
      if (!section.element.hidden) heading.textContent = `${++number}. ${heading.dataset.title}`;
    }
    parts.forEach(part => part.refresh?.());
    const waiting = sections.filter(s => !s.element.hidden && !s.isReady()).map(s => s.missing);
    save.disabled = waiting.length > 0;
    missing.textContent = waiting.length ? `Still needed: ${waiting.join(', ')}.` : '';
  }
  $('setup-form').replaceChildren(...sections.map(s => s.element), extras, error, h('div', { class: 'buttons-left' }, save, missing));
  $('setup-form').hidden = false;
  $('intro').textContent = 'Check what is filled in, change anything you like, then save.';
  update();

  $('setup-form').addEventListener('submit', async event => {
    event.preventDefault();
    error.textContent = '';
    const shown = parts.filter(part => !part.element.hidden);
    for (const part of shown) {                    // a change that deserves a second thought
      const warning = part.warning?.();
      if (warning && !await askYesNo(warning.message, warning)) return;
    }
    save.disabled = true;
    const body = { userName: name.value, startAtLogin: atLogin.checked, desktopShortcut: onDesktop.checked };
    if (data.changed && !status.folderFromEnvironment) body.dataFolder = folder.value;
    [...offers, ...shown].forEach(part => Object.assign(body, part.answer()));
    try {
      await api('/api/setup', body);
      location.replace('/');
    } catch (err) {
      error.textContent = err.message;
      update();
    }
  });
}
