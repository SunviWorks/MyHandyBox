// MyHandyBox - developed by Aseem Sharma
// What To-Do adds to the shared parts (see features.js): its icon, its place in the search, on Home and in the keyboard help, and
// "Remind me" in the menu of other items. Needs todo-pure.js; the dialog and the reminders are in todo-everywhere.js.

registerFeature({
  id: 'todo',
  icons: { 'To-Do': '✅' },
  search: {
    order: 4.5, label: 'To-Do', noun: 'to-do', icon: '✅', kinds: ['To-Do'],
    async load() {
      return (await api('/api/todo')).filter(item => !item.done).map(item => ({ kind: 'To-Do', name: item.text, tags: item.tags, pinned: item.pinned, pin: pinned => api('/api/todo/pin', { id: item.id, pinned }), createdAt: item.createdAt, updatedAt: item.updatedAt, text: [item.text, ...(item.tags ?? [])].join(' ').toLowerCase(), url: `/todo.html?item=${item.id}` }));
    },
  },
  quitNote: { text: async () => quitText(await api('/api/todo'), new Date(), PRODUCT.name) },
  welcome: { create: status => notificationChoice(status) },
  home: {
    actions: [{ label: '＋ New to-do', href: '/todo.html?new=1' }],
    box: { id: 'due', title: '✅ To-Do', empty: 'Nothing to do yet.', order: 0 },
    start: { order: 4, card: () => ({ title: '⏰ Add a to-do', text: 'With a reminder, so you do not forget.', label: 'Add a to-do', href: '/todo.html?new=1' }) },
    async load() {
      const items = await api('/api/todo');
      const now = new Date();
      const order = ['overdue', 'today', 'upcoming', 'nodate'];
      const open = items.filter(item => !item.done && !item.pinned).sort((a, b) => order.indexOf(groupOf(a, now)) - order.indexOf(groupOf(b, now)) || (a.at ?? a.due ?? '').localeCompare(b.at ?? b.due ?? ''));
      return {
        count: items.length,
        pinned: items.filter(item => item.pinned && !item.done).map(item => ({ kind: 'To-Do', name: item.text, href: `/todo.html?item=${item.id}`, changed: item.updatedAt ?? item.createdAt ?? '' })),
        rows: open.map(item => ({ name: item.text, href: `/todo.html?item=${item.id}`, note: item.due ? dueText(item.at ?? item.due, now) : '' })),
      };
    },
  },
  itemAction: { text: '⏰ Remind me', title: 'Add a to-do linked to this', run: ({ type, id, name }) => todoDialog({ text: name, link: { type, id } }), more: item => expiryAction(item) },
  itemPanel: { element: item => todoPanel(item) },
  keys: { '/todo.html': [...KEY_SEARCH, ['Alt+N', 'New to-do'], ['Enter', 'Add it'], ['↑ ↓', 'Move through the to-dos (Space ticks one)']] },
});
