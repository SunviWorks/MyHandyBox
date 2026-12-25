// MyHandyBox - developed by Aseem Sharma
// What Bookmarks adds to the shared parts (see features.js). Needs bookmarks-pure.js (webAddress), which the feature loads with it.

registerFeature({
  id: 'bookmarks',
  secrets: 'bookmarks',                                                   // where this feature keeps saved secrets (a text that says where passwords belong)
  icons: { Bookmark: '🔖' },
  linkable: { type: 'bookmark', load: async () => (await api('/api/bookmarks')).map(b => ({ id: b.id, name: b.name, kind: 'Bookmark', url: `/bookmarks.html?id=${b.id}` })) },
  search: {
    order: 2, label: 'Bookmarks', noun: 'bookmark', icon: '🔖', kinds: ['Bookmark'],
    async load() {
      const lower = parts => parts.filter(Boolean).join(' ').toLowerCase();
      const bookmarks = await api('/api/bookmarks');
      let moreValues = () => [];
      return bookmarks.map(b => {
        const readable = b.values.filter(v => !v.isSecret);                    // it never looks inside a secret
        return {
          kind: 'Bookmark', name: b.name, tags: b.tags, pinned: b.pinned, pin: pinned => api('/api/bookmarks/pin', { id: b.id, pinned }), createdAt: b.createdAt, updatedAt: b.updatedAt, url: `/bookmarks.html?id=${b.id}`, link: readable.map(v => webAddress(v.value)).find(Boolean),
          text: lower([b.name, b.description, ...b.tags, ...b.values.map(v => v.label), ...readable.flatMap(v => [v.value, ...moreValues(v)])]),
          details: [['Description', b.description], ['Label', b.values.map(v => v.label).filter(Boolean).join(', ')]],
          value: readable.flatMap(v => [v.value, ...moreValues(v)]).join(' '),
        };
      });
    },
  },
  home: {
    actions: [{ label: '＋ New bookmark', href: '/bookmarks.html?new=1' }],
    pinOrder: 1,
    start: { order: 2, card: () => ({ title: '🔖 Bring your bookmarks', text: 'From your browser; folders become tags.', label: 'Import bookmarks', href: '/bookmarks.html?import=1' }) },
    async load() {
      const bookmarks = await api('/api/bookmarks');
      return {
        count: bookmarks.length,
        pinned: bookmarks.filter(b => b.pinned).map(b => ({
          kind: 'Bookmark', name: b.name, href: `/bookmarks.html?id=${b.id}`, changed: b.updatedAt ?? b.createdAt ?? '',
          open: b.values.filter(v => !v.isSecret).map(v => webAddress(v.value)).find(Boolean),
        })),
        rows: [],
      };
    },
  },
  keys: { '/bookmarks.html': [...KEY_SEARCH, keyNew('bookmark'), ['↑ ↓', 'Move through the bookmarks']] },
});

