// MyHandyBox - developed by Aseem Sharma
// First script of every page. Who this product is (the server fills it into <meta> tags, see Product.cs), the theme, and
// how keys are named: pages write them as on Windows ("Ctrl+K", "Alt+N") and keyName() turns them into the Mac's (⌘K, ⌥N).
// The theme is light, dark, purple, orange, midnight blue, or whatever the computer uses. Loaded in <head>, so a page never flashes the wrong one; the choice is kept in
// this browser. The colours themselves are in app.css (light-dark). Chosen from the ☰ menu (app-menu.js).

// PRODUCT.name is for people (titles, messages); PRODUCT.slug is for names (storage keys). PRODUCT.key('theme') is this product's own
// browser-storage key, so two products opened on the same address (another port) never share a setting.
const PRODUCT = (() => {
  const meta = name => document.querySelector(`meta[name="product-${name}"]`).content;
  const slug = meta('slug');
  return { name: meta('name'), slug, key: setting => `${slug}.${setting}` };
})();

const THEME_KEY = PRODUCT.key('theme');

function themeChoice() {
  const stored = localStorage.getItem(THEME_KEY);
  return ['light', 'dark', 'purple', 'orange', 'midnight'].includes(stored) ? stored : 'system';
}

function applyTheme(choice) {
  if (choice) localStorage.setItem(THEME_KEY, choice);
  document.documentElement.dataset.theme = themeChoice();
}

const ON_MAC = /Mac|iPhone|iPad/.test(navigator.platform);

// Ticking in the search is Control+Space on a Mac too (Command+Space is Spotlight).
function keyName(text) {
  return ON_MAC ? text.replace(/Ctrl\+Space/g, '⌃Space').replace(/Ctrl ?\+ ?|Ctrl /g, '⌘').replace(/Alt ?\+ ?/g, '⌥').replace(/⌘Shift ?\+ ?/g, '⌘⇧') : text;
}

// The keys written into a page itself (button titles, the line beside Run).
document.addEventListener('DOMContentLoaded', () => {
  if (!ON_MAC) return;
  for (const element of document.querySelectorAll('[title]')) element.title = keyName(element.title);
  for (const element of document.querySelectorAll('.run-keys')) element.textContent = keyName(element.textContent);
});

applyTheme();
window.addEventListener('storage', event => { if (event.key === THEME_KEY) applyTheme(); });      // other tabs, and editors in a frame
