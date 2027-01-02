// MyHandyBox - developed by Aseem Sharma
// One search over everything, opened on any page with Ctrl+K (Cmd+K), the ☰ menu or the box on Home. What it searches comes from
// the features (features.js: search): each gives a chip and the things it can find. It never looks inside a secret. In the note editor Ctrl+K stays "Link".
// Everything opens in a new tab: one item with a click or Enter, several by ticking them (ticks are kept while you search on).
// A result's menu (right-click, its ⋯, Shift+F10) and the buttons under the list can also open one item in this tab.
// The search stays open, so the person can come back and go on: what was opened is greyed, and can be hidden. That lasts until
// the search is closed. The words and the chosen kinds are kept while the page is, and are there when it is opened again.
// Coming back to the window reads everything again: what was renamed or deleted in another tab is not offered as it was.
// Order and matching: search-core.js. What the page holds is shown at once; what a server search adds joins when it arrives,
// and rows never belong to other words than those in the box, so Enter cannot open something from an earlier search.
// Needs the shared files (common.js ...), features.js, text-match.js and search-core.js.

const QUICK_SEARCH_LIMIT = 12;                                  // shown at first
const QUICK_SEARCH_MORE = 50;                                   // and added by "Show more"
const SERVER_SEARCH_PAUSE = 150;                                // ms a server search waits for the next letter
const RECENT_KEPT = 8;                                          // opened from here, listed again while the box is empty

let keptSearch = null;                                          // { text, kinds } of the search closed last; in memory only, never stored

// What this browser opened from the search, the latest first: the addresses of the items only (no names are kept).
function recentlyOpened() {
  try {
    const list = JSON.parse(localStorage.getItem(PRODUCT.key('recentSearch')) ?? '[]');
    return Array.isArray(list) ? list.filter(url => typeof url === 'string') : [];
  } catch { return []; }                                        // silent-ok: something unreadable there is as good as nothing
}
function rememberOpened(things) {
  const latest = things.map(thing => thing.url);
  const list = [...latest, ...recentlyOpened().filter(url => !latest.includes(url))].slice(0, RECENT_KEPT);
  localStorage.setItem(PRODUCT.key('recentSearch'), JSON.stringify(list));
}

async function openQuickSearch() {
  if (document.querySelector('dialog[open]')) return;
  const SEARCH_KINDS = featureParts('search');                    // one per feature that can be searched: { label, icon, kinds, load, query }
  const input = h('input', { type: 'text', class: 'qs-input', autocomplete: 'off', spellcheck: false, placeholder: `Find ${nounList(SEARCH_KINDS.map(k => k.noun))}…` });
  const list = h('ul', { class: 'qs-list' });
  const status = h('p', { class: 'muted small qs-status', role: 'status' }, 'Type to search.');
  const problem = h('p', { class: 'small qs-problem', role: 'alert' });
  const moreButton = h('button', { type: 'button', class: 'btn small qs-more', hidden: true, onclick: () => { limit += QUICK_SEARCH_MORE; render(); input.focus(); } });
  const pause = () => new Promise(resolve => setTimeout(resolve, SERVER_SEARCH_PAUSE));
  const askOf = new Map(SEARCH_KINDS.filter(k => k.query).map(k => [k, oneAtATime(k.query, pause)]));
  const openButton = h('button', { type: 'button', class: 'btn primary small qs-open', hidden: true, onclick: () => openTicked() });
  const clearButton = h('button', { type: 'button', class: 'btn small', hidden: true, onclick: () => { ticked.clear(); markTicks(); input.focus(); } }, 'Clear ticks');
  const hereButton = h('button', { type: 'button', class: 'btn small qs-here', hidden: true, title: 'Open it in this tab, instead of the page you are on', onclick: () => go(single(), { here: true }) }, 'Open here');
  const tabButton = h('button', { type: 'button', class: 'btn small qs-tab', hidden: true, onclick: () => { go(single(), {}); input.focus(); } }, 'Open in new tab');
  const wanted = new Set();                                        // the kinds to show; none chosen = all of them
  const chip = (label, pick, icon = null) => h('button', { type: 'button', class: 'chip', onclick: () => { pick(); markKinds(); input.focus(); search(); } },
    icon ? h('span', { 'aria-hidden': 'true' }, `${icon} `) : null, label);
  const allChip = chip('All', () => wanted.clear());
  const kindChips = SEARCH_KINDS.map(k => chip(k.label, () => { if (!wanted.delete(k)) wanted.add(k); }, k.icon));
  const markKinds = () => [allChip, ...kindChips].forEach((button, i) => {
    const on = i === 0 ? !wanted.size : wanted.has(SEARCH_KINDS[i - 1]);
    button.setAttribute('aria-pressed', String(on));
    button.classList.toggle('on', on);
  });
  if (keptSearch) {
    input.value = keptSearch.text;
    SEARCH_KINDS.filter(k => keptSearch.kinds.includes(k.label)).forEach(k => wanted.add(k));
  }
  markKinds();
  const kindRow = h('div', { class: 'qs-types chips' }, allChip, kindChips);
  const resetButton = h('button', { type: 'button', class: 'btn small qs-reset', hidden: true, title: 'Show what you opened from this search as not opened again',
    onclick: () => { opened.clear(); hideOpened = false; render(); input.focus(); } }, 'Clear opened marks');
  const clearSearch = h('button', { type: 'button', class: 'qs-clear clear-x', hidden: true, title: 'Clear the search and the ticks',
    onclick: () => { input.value = ''; ticked.clear(); input.focus(); search(); } });
  clearSearch.setAttribute('aria-label', 'Clear the search');
  const hideButton = h('button', { type: 'button', class: 'btn small qs-hide', hidden: true,
    onclick: () => { hideOpened = !hideOpened; render(); input.focus(); } });
  const shiftHint = h('span', { hidden: true }, ' ', h('kbd', {}, 'Shift+Enter'), ' show the item, not its link ');      // only when something found has a link of its own
  const dialog = h('dialog', { class: 'quick-search' }, h('div', { class: 'qs-box' }, input, clearSearch), kindRow, list, status, problem,
    h('div', { class: 'qs-actions' }, moreButton, hereButton, tabButton, openButton, clearButton, hideButton, resetButton),
    h('p', { class: 'muted small qs-help' }, h('kbd', {}, '↑↓'), ' choose ', h('kbd', {}, 'Enter'), ' open ', h('kbd', {}, keyName('Ctrl+Space')), ' tick ',
      h('kbd', {}, keyName('Ctrl+Enter')), ' open all ticked ', h('kbd', {}, keyName('Shift+F10')), ' more ', shiftHint, h('kbd', {}, 'Esc'), ' close'));
  dialog.dataset.noGuard = '1';
  dialog.setAttribute('aria-label', 'Search everything');
  aria(input, { label: 'Search everything', controls: 'qs-results' });
  input.setAttribute('role', 'combobox');
  list.id = 'qs-results';
  list.setAttribute('role', 'listbox');

  let things = [], matches = [], shown = [], chosen = 0, asked = 0, hideOpened = false;
  let limit = QUICK_SEARCH_LIMIT;
  let picked = null;                                               // url of the row the person moved to; null = the best one
  let loading = true;                                              // the lists of the page have not all arrived
  let waiting = [];                                                // names of the server searches still on their way
  let unloaded = [];                                               // names of the lists that did not load
  let unanswered = [];                                             // names of the server searches that failed for these words
  let behindServer = null;                                         // what only a server lists (notes), asked when a recent one is needed
  let found = [];                                                  // what the server searches answered for these words
  let refreshes = 0;                                               // only the newest reading again counts
  let drawn = '';                                                  // what the list was last drawn from, to tell whether it changed
  const listsRead = new Map();                                     // kind -> its list, as last read
  const opened = new Set();                                        // url of the page of what was opened from this search
  const ticked = new Map();                                        // url of the page -> the thing
  // What a thing opens: its link (a bookmark's address), unless the person asked for the thing itself.
  const target = (thing, showIt) => ({ name: thing.name, url: (!showIt && thing.link) || thing.url });
  const openNow = (list, showIt) => {
    const targets = list.map(thing => target(thing, showIt));
    const blocked = openTabs(targets);
    const went = list.filter((thing, i) => !blocked.includes(targets[i]));
    went.forEach(thing => { opened.add(thing.url); ticked.delete(thing.url); });
    rememberOpened(went);
    render();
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
    clearSearch.hidden = !input.value && !ticked.size;
    markButtons();
  };
  // The one thing the single-item buttons act on: the only ticked one, else the chosen row. Several cannot share this tab.
  const single = () => (ticked.size > 1 ? null : ticked.size === 1 ? [...ticked.values()][0] : shown[chosen] ?? null);
  const markButtons = () => {
    hereButton.hidden = !single();
    tabButton.hidden = !single() || ticked.size > 0;                // with a tick, "Open 1 selected" is the new tab
  };

  // One thing, where the person said: what it opens by default, or the item itself or its link when one is named.
  function go(thing, { here = false, url = target(thing, false).url }) {
    if (here) { rememberOpened([thing]); window.open(url, '_self'); return; }
    if (openTabs([{ name: thing.name, url }]).length) return;
    opened.add(thing.url);
    ticked.delete(thing.url);
    rememberOpened([thing]);
    render();
  }

  // Pin or unpin from the menu; only what its feature can pin has `pin`. The order follows, and the row stays chosen.
  async function togglePinned(thing) {
    try { await thing.pin(!thing.pinned); } catch (error) { showError(error.message, 'Not saved'); return; }
    const pinned = !thing.pinned;
    // a row may hold the item as read before the lists were read again: every copy follows
    for (const each of [thing, ...things, ...found, ...(behindServer ?? [])]) if (each.url === thing.url) each.pinned = pinned;
    search();
    picked = thing.url;
    render();
    document.dispatchEvent(new CustomEvent('pinned-changed', { detail: { url: thing.url, pinned: thing.pinned } }));      // (lists.js onPinned)
  }

  // ---- the menu of one result
  let menu = null;
  const closeMenu = () => { menu?.remove(); menu = null; };
  function openMenu(thing, x, y) {
    closeMenu();
    const item = (text, run) => h('button', { type: 'button', role: 'menuitem', class: 'menu-item', tabindex: -1, onclick: () => { closeMenu(); input.focus(); run?.(); } }, text);
    menu = h('div', { class: 'qs-menu', role: 'menu' },
      item('Open item here', () => go(thing, { here: true, url: thing.url })),
      item('Open item in new tab', () => go(thing, { url: thing.url })),
      thing.link ? [item('Open link here', () => go(thing, { here: true, url: thing.link })), item('Open link in new tab', () => go(thing, { url: thing.link }))] : null,
      thing.pin ? item(pinLabelParts(thing.pinned), () => togglePinned(thing)) : null,
      item('Exit'));
    menu.setAttribute('aria-label', thing.name);
    menu.addEventListener('keydown', event => {
      const entries = [...menu.querySelectorAll('[role=menuitem]')], at = entries.indexOf(document.activeElement);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: entries.length - 1 }[event.key];
      if (to !== undefined) entries[(to + entries.length) % entries.length].focus();
      else if (event.key === 'Escape' || event.key === 'Tab') { closeMenu(); input.focus(); }      // the menu closes, the search stays
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    dialog.append(menu);
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`;
    menu.querySelector('[role=menuitem]').focus();
  }
  const openMenuAt = (thing, element) => { const box = element.getBoundingClientRect(); openMenu(thing, box.right - 220, box.bottom); };
  dialog.addEventListener('click', event => { if (menu && !menu.contains(event.target) && !event.target.closest('.qs-more-actions')) closeMenu(); });
  list.addEventListener('wheel', closeMenu, { passive: true });

  const pick = at => { choose(at); picked = shown[chosen]?.url ?? null; };
  const choose = at => {
    chosen = shown.length ? (at + shown.length) % shown.length : 0;
    [...list.children].forEach((row, i) => aria(row, { selected: i === chosen }));
    list.children[chosen]?.scrollIntoView?.({ block: 'nearest' });
    // what a screen reader is told: whether there is a list, and which row is chosen while the cursor stays in the box
    input.setAttribute('aria-expanded', String(shown.length > 0));
    if (shown.length) input.setAttribute('aria-activedescendant', list.children[chosen].id); else input.removeAttribute('aria-activedescendant');
    markButtons();
  };

  // What is being asked for: the words, the dates and the kinds in play.
  function question() {
    const { text, dates } = splitSearch(input.value);              // created: / updated: work here as on the list pages
    const words = searchWords(text).map(word => word.toLowerCase());
    const kinds = SEARCH_KINDS.filter(k => !wanted.size || wanted.has(k));
    const asks = words.length > 0 || dates.length > 0 || wanted.size > 0;
    const askServer = asks ? kinds.filter(k => k.query) : [];      // what a feature's server reads (the text of notes) is asked for every time
    return { text, dates, words, kinds, asks, askServer };
  }
  const fromServer = answers => answers.flat().map(thing => ({ ...thing, inBody: true }));
  function currentMatches() {
    const { dates, words, kinds, asks } = question();
    if (!asks) return recentThings();
    const now = new Date();
    const candidates = [...things.filter(t => kinds.some(k => k.kinds.includes(t.kind))), ...found];
    return rankResults(candidates.filter(t => dateMatches(t, dates, '', now)), words);
  }
  const combine = () => { matches = currentMatches(); render(); };
  const drawnFrom = () => JSON.stringify([matches, unloaded, unanswered]);

  // Called when the words or the chosen kinds change: what the page holds at once, then what the servers add.
  async function search() {
    closeMenu();
    limit = QUICK_SEARCH_LIMIT;
    picked = null;
    chosen = 0;
    const mine = ++asked;
    const { text, asks, askServer } = question();
    found = [];
    waiting = askServer.map(k => k.label);
    unanswered = [];
    combine();
    if (!asks) return askForRecent(mine);
    if (!askServer.length) return;
    const failed = [];
    const answers = await Promise.all(askServer.map(k => askOf.get(k)(text).catch(() => { failed.push(k.label); return []; })));     // silent-ok: said below the list
    if (mine !== asked) return;                                     // more was typed meanwhile
    found = fromServer(answers);
    waiting = [];
    unanswered = failed;
    combine();
  }

  // Every list of the page. One that cannot be read must not stop the others: it is named below the results, and what was
  // read of it before is kept.
  async function readLists() {
    const failed = [];
    const lists = await Promise.all(SEARCH_KINDS.map(k => k.load().catch(() => { failed.push(k.label); return listsRead.get(k) ?? []; })));     // silent-ok: said below the list
    return { lists, failed };
  }
  function takeLists({ lists, failed }) {
    SEARCH_KINDS.forEach((k, i) => listsRead.set(k, lists[i]));
    things = lists.flat();
    unloaded = failed;
    shiftHint.hidden = !things.some(thing => thing.link);
  }

  // Coming back to the window (what was opened is in other tabs): read everything again. The list is drawn again only if
  // that changed something, so a click which brought the window back still lands on the row it was aimed at.
  async function refresh() {
    if (loading) return;
    const mine = ++refreshes, words = asked;
    const { text, askServer } = question();
    const lists = await readLists();
    const failed = [];
    const answers = waiting.length ? null : await Promise.all(askServer.map(k => k.query(text).catch(() => { failed.push(k.label); return []; })));     // silent-ok: said below the list
    // a ticked or recently opened one that no list holds may be one only a server lists (a note)
    const listed = new Set(lists.lists.flat().map(thing => thing.url));
    const needsAll = [...ticked.keys(), ...(question().asks ? [] : recentlyOpened())].some(url => !listed.has(url));
    let everything = null;                                          // stays null when it cannot be told what still exists
    if (needsAll) everything = await Promise.all(SEARCH_KINDS.filter(k => k.query).map(k => k.query(''))).then(all => all.flat(), () => null);     // silent-ok: a failing search is named by the next one typed
    if (mine !== refreshes) return;
    takeLists(lists);
    behindServer = everything;
    if (answers && words === asked) {                               // not overtaken by new words
      if (!failed.length) found = fromServer(answers);
      unanswered = failed;
    }
    const now = new Map([...things, ...(everything ?? [])].map(thing => [thing.url, thing]));
    for (const url of [...ticked.keys()]) {
      if (now.has(url)) ticked.set(url, now.get(url));
      else if (!needsAll || everything) ticked.delete(url);
    }
    matches = currentMatches();
    markTicks();                                                    // a dropped tick shows without drawing the rows again
    if (drawnFrom() === drawn) return;
    closeMenu();                                                    // it may be the menu of what is gone
    render();
  }

  // The recently opened that still exist, under the name they have now.
  function recentThings() {
    const known = [...things, ...(behindServer ?? [])];
    return recentlyOpened().map(url => known.find(thing => thing.url === url)).filter(Boolean);
  }
  async function askForRecent(mine) {
    if (behindServer || loading || recentlyOpened().every(url => things.some(thing => thing.url === url))) return;
    // silent-ok: a recent one that cannot be checked is left out; searching for it would say what is wrong
    behindServer = (await Promise.all(SEARCH_KINDS.filter(k => k.query).map(k => k.query('').catch(() => [])))).flat();
    if (mine !== asked) return;
    matches = recentThings();
    render();
  }

  function statusText(total) {
    if (!input.value.trim() && !wanted.size) return shown.length ? 'Recently opened' : 'Type to search.';
    if (loading) return 'Loading…';
    const still = waiting.length ? `still searching ${waiting.join(', ')}…` : '';
    if (shown.length) return [shown.length < total ? `${shown.length} of ${total} results` : `${total} result${total === 1 ? '' : 's'}`, still].filter(Boolean).join(' · ');
    if (still) return `Searching ${waiting.join(', ')}…`;
    if (matches.length) return 'Everything found has been opened.';
    return input.value.trim() ? `Nothing found for “${input.value.trim()}”. Try fewer words.` : 'Nothing found.';
  }

  function render() {
    const left = matches.filter(t => !hideOpened || !opened.has(t.url));
    shown = left.slice(0, limit);
    moreButton.hidden = shown.length === left.length;
    moreButton.textContent = `Show more (${left.length - shown.length} more)`;
    hideButton.hidden = resetButton.hidden = !opened.size;
    hideButton.textContent = `${hideOpened ? 'Show' : 'Hide'} opened (${opened.size})`;
    const words = searchWords(splitSearch(input.value).text);
    list.replaceChildren(...shown.map((thing, i) => {
      const box = h('input', { type: 'checkbox', tabindex: -1, title: 'Tick to open several', onclick: e => { e.stopPropagation(); tick(thing, box.checked); input.focus(); } });
      box.setAttribute('aria-label', `Select ${thing.name}`);
      const done = opened.has(thing.url);
      const why = whyFound(thing, words);
      const actions = h('button', { type: 'button', class: 'icon-btn qs-more-actions', tabindex: -1, title: 'Ways to open it',
        onclick: e => { e.stopPropagation(); pick(i); openMenuAt(thing, actions); } }, '⋯');
      actions.setAttribute('aria-label', `Ways to open ${thing.name}`);
      const row = h('li', { oncontextmenu: e => { e.preventDefault(); pick(i); openMenu(thing, e.clientX, e.clientY); }, id: `qs-row-${i}`, class: 'qs-row' + (done ? ' opened' : ''), onclick: e => open([thing], e.shiftKey), onmousemove: () => { if (chosen !== i) pick(i); } }, box, typeIcon(thing.kind), thing.pinned ? pinStar() : null,
        h('span', { class: 'qs-main' }, h('span', { class: 'qs-name' }, marked(thing.name, words, true)),
          why ? h('span', { class: 'qs-why' }, why.text ? `${why.label}: ` : why.label, why.text ? marked(why.text, words) : null) : null),
        { 8: h('span', { class: 'qs-note' }, 'initials'), 9: h('span', { class: 'qs-note' }, 'close match') }[rankOf(thing, words)] ?? null,
        thing.link && !done ? h('span', { class: 'qs-note' }, 'opens ↗') : null,
        done ? h('span', { class: 'qs-note' }, '✓ opened') : null,
        actions);
      row.setAttribute('role', 'option');
      return row;
    }));
    status.textContent = statusText(left.length);
    const missing = [...unloaded, ...unanswered];
    problem.textContent = missing.length ? `Could not search: ${missing.join(', ')}. Type again, or reopen the search, to retry.` : '';
    markTicks();
    drawn = drawnFrom();
    const kept = shown.findIndex(t => t.url === picked);           // a row the person chose stays chosen when more arrives
    choose(kept >= 0 ? kept : Math.min(chosen, Math.max(shown.length - 1, 0)));
  }

  input.addEventListener('input', search);
  input.addEventListener('keydown', event => {
    if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      event.preventDefault();
      if (shown[chosen]) openMenuAt(shown[chosen], list.children[chosen]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); pick(chosen + (event.key === 'ArrowDown' ? 1 : -1)); }
    else if (event.key === ' ' && event.ctrlKey) { event.preventDefault(); if (shown[chosen]) tick(shown[chosen]); }
    else if (event.key === 'Enter') {
      event.preventDefault();
      if ((event.ctrlKey || event.metaKey) && ticked.size) openTicked();
      else if (shown[chosen]) open([shown[chosen]], event.shiftKey);
    }
  });

  document.body.append(dialog);
  window.addEventListener('focus', refresh);
  openDialog(dialog).then(() => {
    keptSearch = input.value.trim() ? { text: input.value, kinds: [...wanted].map(k => k.label) } : null;
    window.removeEventListener('focus', refresh);
    dialog.remove();
  });
  input.focus();
  input.select();                                                   // kept words are replaced by what is typed next
  if (input.value) render();                                        // "Loading…" for them, not "Type to search"

  takeLists(await readLists());
  loading = false;
  await search();                                                   // for what was typed before the lists arrived, or the recently opened
}

// The desktop shortcut brought this window up (it left a note: server/Summon.cs): "open search on a quick start" applies
// to a window that was already open too. Asked when the page opens and when its window gets the focus.
async function openSearchIfSummoned() {
  let answer;
  try { answer = await api('/api/summoned', {}); }
  catch { return; }             // silent-ok: nobody asked for anything; a stopped product is said at the next real action
  if (answer.search) openQuickSearch();
}

if (window.self === window.top) {                                   // not in an editor shown inside another page
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'k') return;
    event.preventDefault();                                         // not the browser's own search box
    openQuickSearch();
  });
  window.addEventListener('focus', openSearchIfSummoned);
  openSearchIfSummoned();
}
