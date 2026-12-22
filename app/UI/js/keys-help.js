// MyHandyBox - developed by Aseem Sharma
// Keyboard shortcut help: press ? (when not typing) or use the ☰ menu. It lists the shortcuts that work everywhere and those
// of the page you are on. The shortcuts of a feature's pages are the feature's to list (features.js: keys); a new one goes there.
// Needs common.js and features.js.

const KEYS_EVERYWHERE = [['Ctrl+K', 'Search everything (Cmd+K on a Mac)'], ['?', 'This help'], ['Esc', 'Close a dialog or a menu'], ['Tab / Shift+Tab', 'Move between controls']];

// The shortcuts of every page of the features, by page address.
const keysOfPage = path => FEATURES.map(feature => feature.keys?.[path]).find(Boolean) ?? [];

function showKeysHelp() {
  if (document.querySelector('dialog[open]')) return;
  const table = (title, keys) => keys.length ? h('section', {}, h('h4', {}, title), h('dl', {}, keys.flatMap(([key, does]) => [h('dt', {}, h('kbd', {}, key)), h('dd', {}, does)]))) : null;
  const dialog = h('dialog', { class: 'keys-help' }, h('form', { method: 'dialog' },
    h('h3', {}, 'Keyboard shortcuts'),
    table('On this page', keysOfPage(location.pathname)),
    table('Everywhere', KEYS_EVERYWHERE),
    h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, 'OK'))));
  dialog.dataset.noGuard = '1';
  document.body.append(dialog);
  openDialog(dialog).then(() => dialog.remove());
}

if (window.self === window.top)
  document.addEventListener('keydown', event => {
    const typing = event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName);
    if (event.defaultPrevented || typing || event.key !== '?' || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    showKeysHelp();
  });
