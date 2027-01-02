// MyHandyBox - developed by Aseem Sharma
// The basics every page and every other shared file builds on: calling the product's API, reporting a problem, building elements
// (h), the clipboard, saving a file, and a few small helpers. Loaded first; the other shared files follow it (static-test.js).

// The server writes this run's session token into every page it serves.
const token = document.querySelector('meta[name="app-token"]').content;

// Call the product's API. Throws an Error (with .code when the server sent one) on failure.
async function api(path, body) {
  const options = { headers: { 'X-Auth-Token': token } };
  if (body !== undefined) {
    options.method = 'POST';
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  let response;
  try { response = await fetch(path, options); }
  catch {       // the browser could not talk to the product at all: it stopped, or crashed while handling this request
    throw new Error(`Could not reach ${PRODUCT.name}. It may have stopped: look at its console window for an error message, then start it again with start.bat / start.sh.`);
  }
  const data = await response.json().catch(() => ({ error: 'Unexpected server response' }));
  if (data.code === 'setup-required' && !location.pathname.startsWith('/setup')) {
    location.replace('/setup.html');            // first run: the Welcome page asks a few questions before anything else works
    return new Promise(() => {});               // never resolves: the page is leaving
  }
  if (!response.ok) {
    const error = new Error(data.error || `Request failed (${response.status})`);
    error.code = data.code;
    throw error;
  }
  return data;
}

// An error nobody handled is written to the product's log (what and which page), so it can be looked at afterwards. It never
// throws and never asks anything: a page that cannot reach the product has nothing more to say.
function reportProblem(message) {
  const token = document.querySelector('meta[name="app-token"]')?.content;
  if (!token) return;
  fetch('/api/log', { method: 'POST', headers: { 'X-Auth-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ page: location.pathname + location.search.replace(/[?&](find|note|id)=[^&]*/g, ''), message: String(message).slice(0, 500) }) })
    .catch(() => {});           // silent-ok: the log is the last resort, there is nowhere else to say it
}
// (capture: a file of the page that does not arrive raises its error on its own element, which never reaches the window otherwise)
window.addEventListener('error', event => {
  if (event.target === window) return reportProblem(`${event.message} (${(event.filename ?? '').split('/').pop()}:${event.lineno})`);
  const address = event.target.tagName === 'SCRIPT' ? event.target.src : event.target.tagName === 'LINK' ? event.target.href : '';
  if (address) reportProblem(`Could not load ${new URL(address).pathname}`);
}, true);
window.addEventListener('unhandledrejection', event => reportProblem(`Unhandled: ${event.reason?.stack ?? event.reason}`));

// Build a DOM element:  h('div', {class: 'x', onclick: fn}, 'text', childElement)
// Text is always inserted as text (never as HTML), so output can't inject markup.
// Written as attributes: their property has another name (htmlFor, maxLength, tabIndex) or does not exist (data-*, aria-*), and
// setting element[name] for them does nothing at all.
const ATTRIBUTE_ONLY = new Set(['for', 'maxlength', 'tabindex', 'role']);

function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === false || value == null) continue;
    if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
    else if (key === 'class') element.className = value;
    else if (ATTRIBUTE_ONLY.has(key) || key.includes('-')) element.setAttribute(key, value);
    else element[key] = value;
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    element.append(child.nodeType ? child : document.createTextNode(child));
  }
  return element;
}

// Sets aria-* attributes on an element and returns it: aria(button, { pressed: on, current: on || null }).
// Unlike h(), it also takes a value away: null or undefined removes the attribute; false is written as "false".
function aria(element, attributes) {
  for (const [name, value] of Object.entries(attributes))
    if (value == null) element.removeAttribute(`aria-${name}`);
    else element.setAttribute(`aria-${name}`, String(value));
  return element;
}

// Copy text to the clipboard and flash "Copied" on the button that was clicked.
// The one way to the clipboard. A browser, or a company's rules for it, may refuse it: that is said here, once, so no press
// ever does nothing. It never throws; false means nothing was copied.
async function writeClipboard(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (error) {
    showError(`Your browser did not allow copying, so nothing was copied (${error.message}). Check this page’s clipboard permission in the browser.`);
    return false;
  }
}

// Copies, and marks the pressed button for a moment.
async function copyText(text, button) {
  if (!await writeClipboard(text)) return false;
  const original = [...button.childNodes];       // kept as they are: a button may hold a drawn icon
  button.textContent = button.classList.contains('icon-btn') ? '✔' : 'Copied ✔';      // an icon button is too small for the word
  setTimeout(() => { button.replaceChildren(...original); }, 1500);
  return true;
}

// What the address asks this page to do (?find=, ?new=1 ...), read once: it is removed so that a reload does not do it again.
function takeQuery(name) {
  const params = new URLSearchParams(location.search);
  const value = params.get(name);
  if (value !== null) {
    params.delete(name);
    history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : '') + location.hash);
  }
  return value;
}

// What a saved value is called on screen: a secret, or (when it is not encrypted) config.
const kindWord = item => (item.isSecret ? 'secret' : 'config');

// What to say about a data folder that was typed (the answer of GET /api/setup/folder). moved: there is one in use now.
function folderNews(result, moved) {
  const stays = moved ? ' Nothing is moved: what you have now stays where it is.' : '';
  if (result.contents === 'data' || result.foundExisting) return `Found existing ${PRODUCT.name} data here: what it holds is used.${stays}`;
  if (result.contents === 'other') return `This folder has other files but no ${PRODUCT.name} data: you start with nothing, and ${PRODUCT.name} adds its files here.${stays}`;
  return `This is a new, empty folder: you start with nothing in it.${stays}`;
}

// Is the person typing there? Then "/" and "?" are just characters. A tick box or a button takes no text.
const isTyping = target => target.isContentEditable || ['TEXTAREA', 'SELECT'].includes(target.tagName)
  || target.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(target.type);

// The picture a data: address holds ("data:image/png;base64,..."), decoded here: the page's security policy lets fetch() reach
// this app only. Base64 is how a picture's bytes are written there; anything else is not one (it throws).
function fromDataAddress(address) {
  const comma = address.indexOf(',');
  const [type, ...options] = address.slice('data:'.length, comma).split(';');
  if (!options.includes('base64')) throw new Error('Not a base64 address.');
  return new Blob([Uint8Array.from(atob(address.slice(comma + 1)), c => c.charCodeAt(0))], { type: type.toLowerCase() });
}

// A picture by itself in a new tab ("full size"). A browser does not open a data: address that way, so it goes as a blob: only
// photo-like pictures, never an SVG, which as a page of its own could hold script.
function openPicture(address) {
  const opened = !address.startsWith('data:') ? address
    : /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(address) ? URL.createObjectURL(fromDataAddress(address)) : null;
  if (opened) window.open(opened, '_blank', 'noopener');
}

// Hands the person a .json file to save: built in the page, nothing goes to the server.
function downloadText(text, fileName, type = 'application/json') {
  downloadBlob(new Blob([text], { type }), fileName);
}

function downloadBlob(blob, fileName) {
  const link = h('a', { href: URL.createObjectURL(blob), download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
}
