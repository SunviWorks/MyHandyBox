// MyHandyBox - developed by Aseem Sharma
// What Quick Notes adds to the shared parts (see features.js): its icon, its place in the search, on Home and in the keyboard help.

registerFeature({
  id: 'notes',
  icons: { Note: '📝' },
  // notes are searched by the server: it is the one that reads their text
  linkable: { type: 'note', load: async () => (await api('/api/notes')).map(n => ({ id: n.id, name: n.name, kind: 'Note', url: `/notes.html?note=${n.id}` })) },
  search: {
    order: 4, label: 'Notes', noun: 'note', icon: '📝', kinds: ['Note'],
    load: async () => [],
    query: async text => (await api(`/api/notes?q=${encodeURIComponent(text)}`)).map(n => ({ kind: 'Note', name: n.name, tags: n.tags, pinned: n.pinned, pin: pinned => api('/api/notes/pin', { id: n.id, pinned }), createdAt: n.createdAt, updatedAt: n.updatedAt, close: n.close, details: [['Text', n.snippet]], url: `/notes.html?note=${n.id}` })),
  },
  home: {
    actions: [{ label: '＋ New note', href: '/notes.html?new=1' }],
    pinOrder: 4,
    box: { id: 'notes', title: '📝 Recent notes', empty: 'No notes yet.', order: 2 },
    start: { order: 3, card: () => ({ title: '📝 Write a note', text: 'Text and screenshots; it saves itself.', label: 'Write a note', href: '/notes.html?new=1' }) },
    async load() {
      const notes = await api('/api/notes');
      const changed = note => note.updatedAt ?? note.createdAt ?? '';
      return {
        count: notes.length,
        pinned: notes.filter(n => n.pinned).map(n => ({ kind: 'Note', name: n.name, href: `/notes.html?note=${n.id}`, changed: changed(n) })),
        rows: [...notes].sort((a, b) => changed(b).localeCompare(changed(a))).map(n => ({ name: n.name, href: `/notes.html?note=${n.id}`, at: changed(n) })),
      };
    },
  },
  keys: { '/notes.html': [...KEY_SEARCH, keyNew('note'), ['↑ ↓', 'Move through the list of notes'], ['Ctrl+B', 'Bold'], ['Ctrl+I', 'Italic'], ['Ctrl+K', 'Link (while writing)'], ['Ctrl+S', 'Save now'], ['Ctrl+Shift+F', 'Find in this note'], ['Enter / Shift+Enter', 'Next / previous match, in the find box (Esc empties it)'], ['Esc', 'Leave full screen']] },
});
