// MyHandyBox - developed by Aseem Sharma
// First script of every page. Who this product is (the server fills it into <meta> tags, see Product.cs), and the theme.
// The theme is light, dark, or whatever the computer uses. Loaded in <head>, so a page never flashes the wrong one; the choice is kept in
// this browser. The colours themselves are in app.css (light-dark). Chosen from the ☰ menu (common.js).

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
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

function applyTheme(choice) {
  if (choice) localStorage.setItem(THEME_KEY, choice);
  document.documentElement.dataset.theme = themeChoice();
}

applyTheme();
window.addEventListener('storage', event => { if (event.key === THEME_KEY) applyTheme(); });      // other tabs, and editors in a frame
