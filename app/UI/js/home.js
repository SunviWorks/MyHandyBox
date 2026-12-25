// MyHandyBox - developed by Aseem Sharma
// The Home page: what you pinned, ran, wrote and opened lately, and under it things to start with. It names no feature: each one
// says what it adds (features.js: home): buttons, items for Pinned, a box of its own, a "Get started" card.
// Needs common.js, features.js, quick-search.js and the files of the features.

const byId = id => document.getElementById(id);

// "today 14:05", "yesterday", "3 Dec"
function when(stamp) {
  const at = new Date(stamp);
  if (!stamp || Number.isNaN(at.getTime())) return '';
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return `today ${at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return days === 1 ? 'yesterday' : at.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

const row = (href, name, extra = null) => h('li', {}, h('a', { class: 'home-name', href, title: name }, name), extra);
const whenNote = stamp => (stamp ? h('span', { class: 'home-when' }, when(stamp)) : null);

// A pinned thing is of any kind, so it says which; its last change is in the tooltip. A bookmark also offers its address.
function pinnedRow(item) {
  const open = item.open ? h('a', { class: 'home-open', href: item.open, target: '_blank', rel: 'noopener noreferrer' }, 'Open ↗') : null;
  const li = row(item.href, item.name, open);
  if (item.changed) li.querySelector('.home-name').title = `${item.name} (changed ${when(item.changed)})`;
  li.prepend(typeIcon(item.kind));
  return li;
}

// What a feature lists in its box: the name, and when (or how a run went), or the feature's own words (note).
function boxRow(item) {
  const note = item.note !== undefined ? h('span', { class: 'home-when' }, item.note)
    : item.result
    ? h('span', { class: `home-when ${item.result.ok ? 'ok' : 'bad'}`, title: item.result.ok ? 'It worked' : 'It failed' },
      `${item.result.ok ? '✔' : '✖'} ${item.result.context ? item.result.context + ' · ' : ''}${when(item.at)}`)
    : whenNote(item.at);
  return row(item.href, item.name, note);
}

// At most `limit` rows (Settings: "Items in each Home box"); the box says so when there are more.
function fill(id, rows, empty, limit) {
  byId(id).replaceChildren(...(rows.length ? rows.slice(0, limit) : [h('li', { class: 'muted small' }, empty)]));
  byId(`${id}-more`).textContent = rows.length > limit ? `Showing ${limit} of ${rows.length}` : '';
}

const homeBox = box => h('section', { class: 'card' }, h('h2', {}, box.title), h('ul', { id: `home-${box.id}`, class: 'home-list', tabindex: '0' }), h('p', { id: `home-${box.id}-more`, class: 'muted small home-more' }));

// The shape of the page comes from the features: the buttons, the boxes (Pinned first), the cards.
const pinnable = featureParts('search').filter(part => FEATURES.some(feature => feature.search === part && feature.home?.pinOrder != null)).map(part => part.noun);
const pinnedBox = { id: 'pinned', title: '★ Pinned', empty: `Pin ${pinnable.length ? nounList(pinnable) : 'something'} (☆) to keep it here.` };
const homeParts = featureParts('home', () => 0);
const boxes = [{ box: pinnedBox, order: -1 }, ...featureParts('home', part => part.box?.order).filter(part => part.box).map(part => ({ box: part.box, order: part.box.order }))].map(item => item.box);
byId('new-row').replaceChildren(...homeParts.flatMap(part => part.actions ?? []).map(action => h('a', { class: 'btn', href: action.href }, action.label)));
byId('home-lists').replaceChildren(...boxes.map(homeBox));
const searchHint = `Find ${nounList(featureParts('search').map(part => part.noun))}…`;
byId('home-search').replaceChildren('🔎 ', searchHint, ' ', h('kbd', {}, keyName('Ctrl K')));

async function showHome() {
  const features = FEATURES.filter(feature => feature.home);
  const [info, ...loaded] = await Promise.all([api('/api/info'), ...features.map(feature => (feature.home.load ? feature.home.load() : Promise.resolve({ count: 0, pinned: [], rows: [] })))]);
  const limit = info.homeItems;

  byId('get-started').hidden = false;
  byId('get-started-cards').replaceChildren(...features.map((feature, i) => ({ start: feature.home.start, data: loaded[i] })).filter(item => item.start)
    .sort((a, b) => (a.start.order ?? 1e6) - (b.start.order ?? 1e6)).map(item => startCard(item.start.card(item.data))));
  const nothing = loaded.every(result => !result.count);
  byId('home-lists').hidden = nothing;
  if (nothing) return;

  // one list, the most recently changed first, whatever it is (ISO times sort as text)
  const pinned = loaded.flatMap(result => result.pinned ?? []).sort((a, b) => (b.changed ?? '').localeCompare(a.changed ?? '') || a.name.localeCompare(b.name));
  fill('home-pinned', pinned.map(pinnedRow), pinnedBox.empty, limit);
  features.forEach((feature, i) => { if (feature.home.box) fill(`home-${feature.home.box.id}`, (loaded[i].rows ?? []).map(boxRow), feature.home.box.empty, limit); });
}

// A card of "Get started": a link, or a button that does something (and says so when it cannot).
function startCard(card) {
  const action = card.run
    ? h('button', { id: card.id, class: 'btn small', type: 'button', onclick: async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try { await card.run(); } catch (error) { button.disabled = false; showError(error.message); }
    } }, card.label)
    : h('a', { class: 'btn small', href: card.href }, card.label);
  return h('div', { class: 'card' }, h('h3', {}, card.title), h('p', { class: 'muted small' }, card.text), action);
}

byId('home-search').addEventListener('click', () => openQuickSearch());

// The desktop shortcut opens Home with ?quick=1; Settings says whether the search should then be ready.
async function quickStart() {
  if (!takeQuery('quick')) return;
  const info = await api('/api/info');
  if (info.quickStartSearch) await openQuickSearch();
}

onPinned(showHome);
showHome().catch(error => showError(`Could not load Home: ${error.message}`));
quickStart().catch(error => showError(`Could not open the search: ${error.message}`));
