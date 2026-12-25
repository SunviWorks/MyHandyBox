// MyHandyBox - developed by Aseem Sharma
// One search over everything, opened on any page with Ctrl+K (Cmd+K), the ☰ menu or the box on Home. What it searches comes from
// the features (features.js: search): each gives a chip and the things it can find. It never looks inside a secret. In the note editor Ctrl+K stays "Link".
// Everything opens in a new tab: one item with a click or Enter, several by ticking them (ticks are kept while you search on).
// The search stays open, so the person can come back and go on: what was opened is greyed, and can be hidden. That lasts until
// the search is closed.
// Needs common.js, features.js and text-match.js.

const QUICK_SEARCH_LIMIT = 12;

async function openQuickSearch() {
  if (document.querySelector('dialog[open]')) return;
  const SEARCH_KINDS = featureParts('search');                    // one per feature that can be searched: { label, icon, kinds, load, query }
  const input = h('input', { type: 'text', class: 'qs-input', autocomplete: 'off', spellcheck: false, placeholder: `Find ${nounList(SEARCH_KINDS.map(k => k.noun))}…` });
  const list = h('ul', { class: 'qs-list' });
  const status = h('p', { class: 'muted small qs-status' }, 'Type to search.');
  const openButton = h('button', { type: 'button', class: 'btn primary small qs-open', hidden: true, onclick: () => openTicked() });
  const clearButton = h('button', { type: 'button', class: 'btn small', hidden: true, onclick: () => { ticked.clear(); markTicks(); input.focus(); } }, 'Clear ticks');
  const wanted = new Set();                                        // the kinds to show; none chosen = all of them
  const chip = (label, pick, icon = null) => h('button', { type: 'button', class: 'chip', onclick: () => { pick(); markKinds(); input.focus(); show(); } },
    icon ? h('span', { 'aria-hidden': 'true' }, `${icon} `) : null, label);
  const allChip = chip('All', () => wanted.clear());
  const kindChips = SEARCH_KINDS.map(k => chip(k.label, () => { if (!wanted.delete(k)) wanted.add(k); }, k.icon));
  const markKinds = () => [allChip, ...kindChips].forEach((button, i) => {
    const on = i === 0 ? !wanted.size : wanted.has(SEARCH_KINDS[i - 1]);
    button.setAttribute('aria-pressed', String(on));
    button.classList.toggle('on', on);
  });
  markKinds();
  const kindRow = h('div', { class: 'qs-types chips' }, allChip, kindChips);
  const hideButton = h('button', { type: 'button', class: 'btn small qs-hide', hidden: true,
    onclick: () => { hideOpened = !hideOpened; render(); input.focus(); } });
  const shiftHint = h('span', { hidden: true }, ' ', h('kbd', {}, 'Shift+Enter'), ' show the item, not its link ');      // only when something found has a link of its own
  const dialog = h('dialog', { class: 'quick-search' }, input, kindRow, list, status,
    h('div', { class: 'qs-actions' }, openButton, clearButton, hideButton),
    h('p', { class: 'muted small qs-help' }, h('kbd', {}, '↑↓'), ' choose ', h('kbd', {}, 'Enter'), ' open ', h('kbd', {}, keyName('Ctrl+Space')), ' tick ',
      h('kbd', {}, keyName('Ctrl+Enter')), ' open all ticked ', shiftHint, h('kbd', {}, 'Esc'), ' close'));
  dialog.dataset.noGuard = '1';
  aria(input, { label: 'Search everything', controls: 'qs-results' });
  input.setAttribute('role', 'combobox');
  list.id = 'qs-results';
  list.setAttribute('role', 'listbox');

  let things = [], matches = [], shown = [], chosen = 0, asked = 0, hideOpened = false;
  const opened = new Set();                                        // url of the page of what was opened from this search
  const ticked = new Map();                                        // url of the page -> the thing
  // What a thing opens: its link (a bookmark's address), unless the person asked for the thing itself.
  const target = (thing, showIt) => ({ name: thing.name, url: (!showIt && thing.link) || thing.url });
  const openNow = (list, showIt) => {
    const targets = list.map(thing => target(thing, showIt));
    const blocked = openTabs(targets);
    list.forEach((thing, i) => { if (!blocked.includes(targets[i])) { opened.add(thing.url); ticked.delete(thing.url); } });
    render(chosen);
  };
  // With Shift held (show the item) a browser makes a new WINDOW of what is opened while the key or click is handled: open just
  // after it, which still counts as the person's doing (no pop-up block).
  const open = (list, showIt = false) => (showIt ? setTimeout(() => openNow(list, showIt), 0) : openNow(list, showIt));
  const openTicked = () => open([...ticked.values()]);
  const tick = (thing, on = !ticked.has(thing.url)) => { if (on) ticked.set(thing.url, thing); else ticked.delete(thing.url); markTicks(); };
  const markTicks = () => {
    [...list.children].forEach((row, i) => { row.querySelector('input').checked = ticked.has(shown[i].url); });
    openButton.hidden = clearButton.hidden = ticked.size === 0;
    openButton.textContent = `Open ${ticked.size} selected`;
  };

  const choose = at => {
    chosen = shown.length ? (at + shown.length) % shown.length : 0;
    [...list.children].forEach((row, i) => aria(row, { selected: i === chosen }));
    list.children[chosen]?.scrollIntoView?.({ block: 'nearest' });
  };

  async function show() {
    const words = searchWords(input.value).map(w => w.toLowerCase());
    const mine = ++asked;
    if (!words.length && !wanted.size) { matches = []; render(); return; }
    // what a feature's server reads (the text of notes) is asked for every time
    const fromServer = (await Promise.all(SEARCH_KINDS.filter(k => k.query).map(k => k.query(input.value)))).flat();
    if (mine !== asked) return;                                     // more was typed meanwhile
    const inName = thing => (words.every(w => thing.name.toLowerCase().includes(w)) ? 0 : 1);
    matches = [...things.filter(t => words.every(w => t.text.includes(w))), ...fromServer]
      .filter(t => !wanted.size || [...wanted].some(k => k.kinds.includes(t.kind)))
      .sort((a, b) => inName(a) - inName(b) || a.name.localeCompare(b.name));
    render();
  }

  function render(at = 0) {
    shown = matches.filter(t => !hideOpened || !opened.has(t.url)).slice(0, QUICK_SEARCH_LIMIT);
    hideButton.hidden = !opened.size;
    hideButton.textContent = `${hideOpened ? 'Show' : 'Hide'} opened (${opened.size})`;
    list.replaceChildren(...shown.map((thing, i) => {
      const box = h('input', { type: 'checkbox', tabindex: -1, title: 'Tick to open several', onclick: e => { e.stopPropagation(); tick(thing, box.checked); input.focus(); } });
      box.setAttribute('aria-label', `Select ${thing.name}`);
      const done = opened.has(thing.url);
      const row = h('li', { class: 'qs-row' + (done ? ' opened' : ''), onclick: e => open([thing], e.shiftKey), onmousemove: () => { if (chosen !== i) choose(i); } }, box, typeIcon(thing.kind),
        h('span', { class: 'qs-name' }, thing.name), thing.link && !done ? h('span', { class: 'qs-note' }, 'opens ↗') : null,
        done ? h('span', { class: 'qs-note' }, '✓ opened') : null);
      row.setAttribute('role', 'option');
      return row;
    }));
    const searched = searchWords(input.value).length || wanted.size;
    status.textContent = shown.length ? '' : !searched ? 'Type to search.' : matches.length ? 'Everything found has been opened.' : 'Nothing found.';
    markTicks();
    choose(at);
  }

  input.addEventListener('input', show);
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); choose(chosen + (event.key === 'ArrowDown' ? 1 : -1)); }
    else if (event.key === ' ' && event.ctrlKey) { event.preventDefault(); if (shown[chosen]) tick(shown[chosen]); }
    else if (event.key === 'Enter') {
      event.preventDefault();
      if ((event.ctrlKey || event.metaKey) && ticked.size) openTicked();
      else if (shown[chosen]) open([shown[chosen]], event.shiftKey);
    }
  });

  document.body.append(dialog);
  openDialog(dialog).then(() => dialog.remove());
  input.focus();

  const or = promise => promise.catch(() => []);                    // silent-ok: one list that cannot be read must not stop the others
  things = (await Promise.all(SEARCH_KINDS.map(k => or(k.load())))).flat();
  shiftHint.hidden = !things.some(thing => thing.link);
  if (input.value || wanted.size) await show();                     // typed or chosen before the lists arrived
}

if (window.self === window.top)                                     // not in an editor shown inside another page
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();                                         // not the browser's own search box
    openQuickSearch();
  });
