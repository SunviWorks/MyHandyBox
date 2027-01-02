// MyHandyBox - developed by Aseem Sharma
// Small controls used everywhere: our own icons, icon buttons, boxes with buttons inside, the eye of a secret, the ⋯ menu and
// a box the person can drag taller. Needs common.js.

// Our own icons, drawn here as lines (nothing is downloaded or licensed from anyone). Their colours are classes in app.css, so they follow
// the theme. In a page write <span data-icon="export"></span>; in code call drawnIcon('copy').
const DRAWN_ICONS = {
  // export: an arrow leaving the page; import: an arrow going into it
  export: [['M6.5 5.5V2.5a1 1 0 0 1 1-1h4l3 3v9a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V12M11.5 1.5v3h3'], ['M10.5 8.5h-9M4 6 1.5 8.5 4 11', 'ico-blue']],
  import: [['M6.5 5.5V2.5a1 1 0 0 1 1-1h4l3 3v9a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V12M11.5 1.5v3h3'], ['M1.5 8.5h9M8 6l2.5 2.5L8 11', 'ico-green']],
  file: [['M3.5 1.5h6l3 3v10h-9z'], ['M9.5 1.5v3h3', 'ico-blue']],
  folder: [['M1.5 12.5v-9h4l1.5 2h7.5v7z'], ['M1.5 7.5h13', 'ico-blue']],
  copy: [['M3.5 11.5h-1v-10h7v1'], ['M5.5 4.5h5l3 3v7h-8zM10.5 4.5v3h3']],
  duplicate: [['M3.5 11.5h-1v-10h7v1'], ['M5.5 4.5h5l3 3v7h-8zM10.5 4.5v3h3'], ['M9.5 8.5v4M7.5 10.5h4', 'ico-green']],
  delete: [['M2 4h12M6 4V2.5h4V4'], ['M3.5 4l.8 10.5h7.4L12.5 4M6.5 6.5v5.500M9.5 6.5v5.500', 'ico-red']],
  edit: [['M2.5 13.5 3.2 10.4 10.9 2.7a1.4 1.4 0 0 1 2 0l.4.4a1.4 1.4 0 0 1 0 2L5.6 12.8z'], ['M9.5 4.1l2.4 2.4', 'ico-blue']],
  table: [['M1.5 3.5a1 1 0 0 1 1-1h11a1 1 0 0 1 1 1V6h-13z', 'ico-fill-blue'], ['M1.5 3.5v9a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-9M1.5 9.8h13M6 6v7.5M10.5 6v7.5']],
  cards: [['M2 2h5v5H2z', 'ico-fill-blue'], ['M9 2h5v5H9z', 'ico-fill-green'], ['M2 9h5v5H2z', 'ico-fill-amber'], ['M9 9h5v5H9z', 'ico-fill-violet']],
};
function drawnIcon(name) {
  const draw = (tag, attributes) => {
    const element = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    return element;
  };
  const svg = draw('svg', { viewBox: '0 0 16 16', class: `ico ico-${name}`, 'aria-hidden': 'true', focusable: 'false' });
  svg.append(...DRAWN_ICONS[name].map(([d, colour]) => draw('path', colour ? { d, class: colour } : { d })));
  return svg;
}
for (const place of document.querySelectorAll('[data-icon]')) place.replaceWith(drawnIcon(place.dataset.icon));

// A small icon button. The tooltip (title) says what it does; aria-label gives screen readers the same words.
// extraClass 'danger' turns the icon red on hover (delete / remove).
function iconButton(icon, title, onclick, extraClass = '') {
  const button = h('button', { class: `icon-btn ${extraClass}`.trim(), type: 'button', title, onclick }, icon);
  button.setAttribute('aria-label', title);
  return button;
}

// A box with its own small buttons inside, at its right end (show, copy): the one way a box carries buttons. A button about
// the whole field (lock, remove) stays outside the box.
const boxWithTools = (input, ...tools) => h('span', { class: 'box-tools' }, input, ...tools);

// A secret an eye has put on screen hides itself again after a while, wherever it is shown.
const SHOWN_FOR_MS = 30000;
const shownSince = new Map();          // what an eye shows -> since when

// The eye of a secret: open while the text is hidden, covered while it shows. The same everywhere.
function setEye(button, shown) {
  button.classList.add('eye');
  button.textContent = shown ? '🙈' : '👁';
  aria(button, { pressed: Boolean(shown) });          // a caller may hand over the shown text itself
  timeEye(button, Boolean(shown));
}

// Starts or stops the time of a shown secret. When it is up the eye is pressed for the person: the page's own code hides the
// value, and nothing else hears that press (an open menu stays open). A page that draws a row again says what its eye shows,
// so that the new button does not give the secret more time.
function timeEye(button, shown) {
  const what = button.shows ?? button;
  clearTimeout(button.hiding);
  if (!shown) { shownSince.delete(what); return; }
  if (!shownSince.has(what)) shownSince.set(what, Date.now());
  button.hiding = setTimeout(() => { if (button.isConnected) button.dispatchEvent(new MouseEvent('click')); },
    Math.max(0, shownSince.get(what) + SHOWN_FOR_MS - Date.now()));
}

// Every eye is made here, so each one says from the start whether the value is shown. what: a name for the value, for an eye
// on a row that is drawn again while the value is shown.
function eyeButton(title, onclick, { shown = false, extraClass = '', what = null } = {}) {
  const button = iconButton('👁', title, onclick, extraClass);
  button.shows = what;
  setEye(button, shown);
  return button;
}

// A password box of a pop-up: its name in grey inside, as in a search box, and the eye at its right end. conceal() hides
// the text again, for a pop-up that is opened more than once.
function passwordBox(name, input) {
  input.placeholder = name;
  aria(input, { label: name });
  const eye = eyeButton('Show or hide the password', () => show(input.type === 'password'));
  const show = shown => { input.type = shown ? 'text' : 'password'; setEye(eye, shown); };
  show(false);
  const box = boxWithTools(input, eye);
  box.conceal = () => show(false);
  return box;
}

// A small menu (a <details>) whose items are buttons: items = [{ text, title, onclick, danger }]. It closes after a choice, on Esc and
// on a click anywhere else (the listeners below serve every menu of the page, including a hand-made <details class="menu">).
function actionMenu(label, ariaLabel, items) {
  const summary = h('summary', { class: 'icon-btn menu-btn', title: ariaLabel }, label);
  summary.setAttribute('aria-label', ariaLabel);
  return h('details', { class: 'menu' }, summary, h('div', { class: 'menu-items' },
    items.map(item => h('button', { type: 'button', class: 'menu-item' + (item.danger ? ' danger' : ''), title: item.title ?? item.text, onclick: item.onclick }, item.text))));
}
document.addEventListener('click', event => {
  for (const menu of document.querySelectorAll('details.menu[open]')) if (!menu.contains(event.target) || event.target.closest('.menu-items button')) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  for (const menu of document.querySelectorAll('details.menu[open]')) { menu.open = false; event.preventDefault(); }      // this Esc is used up
});

// A scrolling box that starts at 70% of its maximum height (see .resizable in app.css) and that the user can drag
// taller or shorter with the grip in its bottom-right corner, between a minimum and the full maximum.
// The browser's own drag handle writes a height into the box's style; that is the moment the 70% start cap is
// lifted (data-sized), so the drag can go all the way up to the maximum.
function makeResizable(box) {
  box.classList.add('resizable');
  new MutationObserver((_, observer) => {
    if (!box.style.height) return;
    box.dataset.sized = '1';
    observer.disconnect();
  }).observe(box, { attributes: true, attributeFilter: ['style'] });
  return box;
}
