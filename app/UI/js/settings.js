// MyHandyBox
// Developed by Aseem Sharma
//
// The Settings page. It draws itself from the list the server sends (server/SettingsCatalog.cs), so a new setting needs
// nothing here. A feature with more than values (a list of its own) adds a part of its own (features.js: registerSettingsPart).
// Nothing is saved until Save; only the values that were changed are sent.

(() => {
  const form = document.getElementById('settings-form');
  const saveButton = document.getElementById('save-settings');
  const status = document.getElementById('settings-status');
  const search = document.getElementById('settings-search');
  const banner = document.getElementById('restart-banner');
  const WHERE = { computer: 'This computer', data: 'Travels with your data' };
  let entries = [], canRestart = false;

  const control = key => document.getElementById(`set-${key}`);
  const shown = entry => entry.type === 'switch' ? Boolean(entry.value) : String(entry.value ?? '');
  const typed = entry => entry.type === 'switch' ? control(entry.key).checked : control(entry.key).value;
  const changed = () => entries.filter(entry => !entry.readOnly && typed(entry) !== shown(entry));

  const parts = SETTINGS_PARTS.map(part => part.create({
    onChange: () => { status.textContent = ''; update(); }, rowOf: key => control(key)?.closest('.setting') ?? null, refresh: () => filter(),
  }));
  const somethingChanged = () => changed().length > 0 || parts.some(part => part.changed());

  function row(entry) {
    const attributes = { id: `set-${entry.key}`, disabled: Boolean(entry.readOnly) };
    const input = entry.type === 'switch' ? h('input', { ...attributes, type: 'checkbox' })
      : entry.type === 'number' ? h('input', { ...attributes, type: 'number', min: entry.min, max: entry.max, inputmode: 'numeric' })
      : entry.type === 'list' ? h('select', attributes, entry.options.map(option => h('option', { value: option.value }, option.label)))
      : h('input', { ...attributes, type: 'text', autocomplete: 'off', spellcheck: 'false' });
    const notes = [entry.readOnly, entry.help, entry.restart ? 'Applies after a restart.' : null].filter(Boolean);
    return h('div', { class: `setting setting-${entry.type}`, id: `row-${entry.key}` },
      h('label', { for: `set-${entry.key}` }, entry.label),
      h('span', { class: 'setting-where' }, WHERE[entry.where]),
      input,
      entry.tryRoute ? h('button', { type: 'button', class: 'btn small setting-try', id: `try-${entry.key}`, onclick: () => tryOut(entry) }, 'Play') : null,
      notes.map(note => h('p', { class: 'muted small' }, note)),
      entry.key === 'dataFolder' && !entry.readOnly ? h('p', { class: 'warn-text', id: 'folder-news', role: 'status', hidden: true }) : null);
  }

  // A choice that can be tried before it is saved (its value "off" has nothing to try).
  async function tryOut(entry) {
    try {
      const answer = await api(entry.tryRoute, { value: control(entry.key).value });
      if (answer?.message) showToast(answer.message);
    }
    catch (error) { showToast(error.message); }
  }

  // What is in a data folder that was typed, said before it is saved: a new one starts empty, and nothing is moved.
  let lookedAt = null, lookTimer;
  function lookAtFolder() {
    const news = document.getElementById('folder-news');
    if (!news) return;
    const typed = control('dataFolder').value.trim();
    if (typed === lookedAt) return;
    lookedAt = typed;
    clearTimeout(lookTimer);
    news.hidden = true;
    if (!typed || typed === shown(entries.find(e => e.key === 'dataFolder'))) return;
    lookTimer = setTimeout(async () => {
      try {
        const result = await api(`/api/setup/folder?path=${encodeURIComponent(typed)}`);
        if (typed !== lookedAt || result.current) return;                  // typed on, or the folder in use under another spelling
        news.textContent = result.problem ?? folderNews(result, true);
        news.hidden = false;
      } catch (error) {
        news.textContent = `The folder could not be checked: ${error.message}`;
        news.hidden = false;
      }
    }, 300);
  }

  function draw() {
    const groups = [...new Set(entries.map(entry => entry.group))];
    const idOf = group => 'group-' + group.toLowerCase().replace(/[^a-z]+/g, '-');
    for (const group of groups)
      form.insertBefore(h('section', { class: 'card', id: idOf(group) }, h('h2', {}, group), entries.filter(e => e.group === group).map(row)), document.getElementById('no-match'));
    const actions = settingsActions();                      // things done at once: settings-actions.js
    document.getElementById(idOf('Security')).append(actions.passphraseRow);
    document.getElementById(idOf('General')).append(actions.shortcutRow);
    const at = groups.indexOf('Advanced');                  // the features' parts, tags and the recycle bin: before the last group
    const last = document.getElementById(idOf(groups[at]));
    for (const part of parts.filter(p => !p.inside)) form.insertBefore(part.section, last);
    form.insertBefore(actions.tagsSection, last);
    form.insertBefore(actions.deletedSection, last);
    groups.splice(at, 0, ...parts.filter(p => !p.inside).map(part => part.name), 'Tags', 'Deleted items');
    for (const part of parts.filter(p => p.inside)) document.getElementById(idOf(part.inside)).append(part.section);     // more of a group that is there
    document.getElementById('settings-groups').append(...groups.map(group => h('a', { href: '#' + idOf(group) }, group)));
  }

  function fill() {
    for (const entry of entries) {
      if (entry.type === 'switch') control(entry.key).checked = shown(entry);
      else control(entry.key).value = shown(entry);
    }
    update();
  }

  // A part may switch a setting off while what it needs is not there (a setting that needs two or more of something).
  function update() {
    parts.forEach(part => part.update?.());
    lookAtFolder();
    for (const entry of entries.filter(e => e.tryRoute)) document.getElementById(`try-${entry.key}`).disabled = control(entry.key).value === 'off';
    saveButton.disabled = !somethingChanged();
  }

  function filter() {
    const words = searchWords(search.value);
    let any = false;
    for (const section of form.querySelectorAll('section')) {
      let inSection = false;
      for (const item of section.querySelectorAll('.setting')) {
        item.hidden = Boolean(item.dataset.off) || !matchesSearch({ name: '', text: item.textContent }, words);      // as forgiving as the lists
        inSection ||= !item.hidden;
      }
      section.hidden = !inSection;
      document.querySelector(`#settings-groups a[href="#${section.id}"]`).hidden = !inSection;
      any ||= inSection;
    }
    document.getElementById('no-match').hidden = any;
  }

  function showRestart(needed, url) {
    banner.hidden = !needed;
    if (!needed) return banner.replaceChildren();
    banner.replaceChildren(
      h('span', {}, canRestart
        ? `Saved. Restart ${PRODUCT.name} to use the new values. It will be at ${url}`
        : `Saved. The new values are used the next time you start ${PRODUCT.name} (quit it, then start it again). It will be at ${url}`),
      canRestart ? h('button', { type: 'button', class: 'btn small primary', onclick: () => restartApp() }, 'Restart now') : '');
  }

  async function load() {
    const reply = await api('/api/settings');
    canRestart = reply.canRestart;
    const first = entries.length === 0;
    entries = reply.settings;
    if (first) draw();
    parts.forEach(part => part.load(reply));
    fill();
    showRestart(reply.restartNeeded, reply.url);
  }

  async function save() {
    for (const warning of parts.map(part => part.warning?.()).filter(Boolean))
      if (!await askYesNo(warning.message, { title: warning.title, okLabel: 'Save', danger: warning.danger })) return;
    const needsRestart = changed().some(entry => entry.restart);
    const values = Object.fromEntries(changed().map(entry => {
      const value = typed(entry);
      return [entry.key, entry.type === 'number' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : value];
    }));
    saveButton.disabled = true;
    try {
      const reply = await api('/api/settings', { values, ...Object.assign({}, ...parts.map(part => part.body())) });
      await load();
      // always say whether the change is in use, and ask before restarting
      status.textContent = reply.restartNeeded ? 'Saved ✓ A restart is needed.' : 'Saved ✓ In use now. No restart needed (reload other open pages).';
      if (needsRestart && reply.restartNeeded && canRestart) await restartApp();
    } catch (error) {
      update();
      await showError(error.message, 'Not saved');
    }
  }

  form.addEventListener('submit', event => { event.preventDefault(); if (somethingChanged()) save(); });
  form.addEventListener('input', () => { status.textContent = ''; update(); });
  form.addEventListener('change', update);
  search.addEventListener('input', filter);
  searchShortcuts(search);
  window.addEventListener('beforeunload', event => { if (somethingChanged()) event.preventDefault(); });

  load().catch(error => showError(error.message));
})();
