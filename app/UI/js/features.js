// MyHandyBox - developed by Aseem Sharma
// The registry of the features of this product (server/Feature.cs, server/Features.cs). The server puts this file on every page,
// then js/feature-<id>.js of every feature the product has. Each of those tells the SHARED parts what the feature adds to them:
//
//   icons   { Kind: '🔖' }                            the icon of a kind of thing (typeIcon in lists.js)
//   search  { order, label, noun, icon, kinds, (tags: false when its items carry none)        what the search (Ctrl+K) offers: a chip, and things to find. load() gives every
//             load(), query(text) }                    thing at once ({ kind, name, text, url, link? }), query(text) asks the server
//   home    { actions, box, pinOrder, load(),         what Home shows: buttons, a box, items for Pinned, a "Get started" card
//             start }                                  (home.js says how)
//   keys    { '/page.html': [[key, what], ...] }      the keyboard shortcuts of its pages (keys-help.js)
//
// The Settings page: a feature that has more to set than values (a list of its own) adds a part to it, with
// registerSettingsPart({ create({ onChange, rowOf, refresh }) -> { name, or inside (a group it adds to), section, load(reply), changed(), body(), warning(), update() } }).
const SETTINGS_PARTS = [];
const registerSettingsPart = part => SETTINGS_PARTS.push(part);

// The note editor (notes.js) is also the editor of notes that belong to another feature's page, in a frame of
// another page. A feature that embeds it says how that differs with registerNoteSource({ applies(params), ... }): see the top of notes.js.
const NOTE_SOURCES = [];
const registerNoteSource = source => NOTE_SOURCES.push(source);

// The Welcome page: a feature that has a question for the first start adds a part,
// registerSetupPart({ applies(status), create({ status, title, update }) -> { element, missing, shows({ changed, existing }), isReady(), refresh(),
//   warning(), answer() } }). shows: about the data folder typed (another one than in use; with data already); warning: asked before saving.
const SETUP_PARTS = [];
const registerSetupPart = part => SETUP_PARTS.push(part);

// The shared parts name no feature: a product without one simply has no file for it. A feature file only registers (no top-level
// names, no work at load); what it registers runs when the shared part asks for it.

// What a feature offers to do with one item of a list page (its ⋯ menu): `itemAction: { text, title, run({ type, id, name }) }`,
// with `more(item)` for further entries that only some items have.
// `quitNote: { text() -> Promise of a sentence or null }` is added to the Quit question. `welcome: { create(status) -> { element, answer() } or null }` is an
// optional box on the first-run Welcome page.
// What other features may link to: `linkable: { type, load() -> [{ id, name, url, kind }] }`.
const itemActions = (type, id, name, data = {}) => featureParts('itemAction')
  .flatMap(part => [part, ...(part.more?.({ type, id, name, ...data }) ?? [])])
  .map(part => ({ text: part.text, title: part.title, onclick: () => part.run({ type, id, name }) }));

const FEATURES = [];
const TYPE_ICONS = { Secret: '🔒' };          // a secret can be part of other things too: the lock is everyone's
const KEY_SEARCH = [['/', 'Go to the search box'], ['Esc', 'Clear the search box, or show the whole list again']];
const keyNew = what => ['Alt+N', `New ${what}`];

// "a bookmark or note": the names of what the search finds, for texts that say what can be searched or pinned.
const nounList = nouns => `a ${nouns.join(', ').replace(/, ([^,]*)$/, ' or $1')}`;

// "in bookmarks": where saved secrets are kept, from the features that keep them (`secrets: 'name'`).
const secretPlaces = () => featureParts('secrets', () => undefined);

function registerFeature(feature) {
  FEATURES.push(feature);
  Object.assign(TYPE_ICONS, feature.icons ?? {});
}

// The parts of one kind of contribution, in the order they ask for (a missing order comes last, in registration order).
const featureParts = (name, orderOf = part => part.order) => FEATURES.map(feature => feature[name]).filter(Boolean)
  .map((part, at) => ({ part, at })).sort((a, b) => (orderOf(a.part) ?? 1e6) - (orderOf(b.part) ?? 1e6) || a.at - b.at).map(item => item.part);
