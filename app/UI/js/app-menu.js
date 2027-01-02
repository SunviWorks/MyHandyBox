// MyHandyBox - developed by Aseem Sharma
// The ☰ menu of the top bar, on every page: about, settings, theme, restart and quit, the data folder, and the page links that
// do not fit in the bar (the top bar's fitting, the search hint included, is here). It builds the menu as soon as it loads. Needs common.js, controls.js and dialogs.js.

// ☰ menu: light, dark, another theme, or what the computer uses (theme.js).
function themePicker() {
  const picker = h('div', { class: 'menu-theme' }, h('span', { class: 'muted small' }, 'Theme'));
  const buttons = [['system', 'Auto', 'Follow the computer'], ['light', 'Light', 'Light theme'], ['dark', 'Dark', 'Dark theme'], ['purple', 'Purple', 'Purple theme: light, with violet'],
    ['orange', 'Orange', 'Orange theme: light, with bright orange'], ['midnight', 'Midnight', 'Midnight blue theme: deep blue, for the dark']].map(([key, name, title]) => {
    const button = h('button', { type: 'button', class: 'theme-btn', title, onclick: () => { applyTheme(key); mark(); } }, name);
    button.dataset.themeChoice = key;
    return button;
  });
  const mark = () => buttons.forEach(b => { const on = b.dataset.themeChoice === themeChoice(); b.classList.toggle('on', on); aria(b, { pressed: on }); });
  picker.append(h('span', { class: 'segmented' }, buttons));
  mark();
  return picker;
}

function stoppedScreen(title, ...lines) {
  document.body.replaceChildren(h('main', { class: 'home' }, h('h1', {}, title), lines));
}

async function quitApp() {
  // what a feature wants said before the program stops (features.js: quitNote)
  const notes = await Promise.all(featureParts('quitNote').map(note => note.text().catch(() => null)));     // silent-ok: a note that cannot be read must not stop Quit
  if (!await askYesNo(['These pages will not work until you start it again.', ...notes.filter(Boolean)].join(' '), { title: `Stop ${PRODUCT.name}?`, okLabel: `Stop ${PRODUCT.name}`, danger: true })) return;
  try { await api('/api/shutdown', {}); } catch { /* the server may close before replying */ }
  stoppedScreen(`${PRODUCT.name} has stopped`, h('p', { class: 'muted' }, `You can close this tab. Start ${PRODUCT.name} again with start.bat / start.sh.`));
}

// The server runs on as a new process with a new session token: the page reloads itself once it sees a different one.
async function restartApp() {
  if (!await askYesNo('It takes a few seconds. Secrets will be locked again.', { title: `Restart ${PRODUCT.name} now?`, okLabel: 'Restart now', cancelLabel: 'Later' })) return;
  let url;
  try { url = (await api('/api/restart', {})).url; }
  catch (error) { await showError(error.message, 'Cannot restart'); return; }
  if (new URL(url).port !== location.port) {
    // another address: the browser may not ask it from this page, so the new server opens its own tab
    stoppedScreen(`${PRODUCT.name} is restarting on a new address`,
      h('p', {}, 'It opens in a new tab. If it does not, go to ', h('a', { href: url }, url), '.'),
      h('p', { class: 'muted' }, 'You can close this tab.'));
    return;
  }
  const oldToken = document.querySelector('meta[name="app-token"]').content;
  stoppedScreen(`Restarting ${PRODUCT.name}…`, h('p', { class: 'muted', role: 'status' }, 'This page reloads by itself.'));
  const giveUpAt = Date.now() + 180000;
  const look = async () => {
    try {
      const page = await (await fetch('/index.html', { cache: 'no-store' })).text();
      const token = /name="app-token" content="([0-9A-F]+)"/.exec(page)?.[1];
      if (token && token !== oldToken) { location.reload(); return; }
    } catch { /* silent-ok: not up yet; the time limit below reports it */ }
    if (Date.now() < giveUpAt) { setTimeout(look, 1000); return; }
    stoppedScreen(`${PRODUCT.name} has not come back`, h('p', {}, `Look at its window (or ${PRODUCT.slug}.log when it was started hidden), then start it again.`));
  };
  setTimeout(look, 1000);
}

async function openDataFolder() {
  try { await api('/api/open-data-folder', {}); }
  catch (error) { await showError(error.message); }
}

// The whole data folder as one zip, saved by the browser wherever downloads go.
async function backUpData() {
  if (!await askYesNo('Everything in your data folder goes into one zip file. Secrets stay encrypted (you still need your master password to read them), but everything else can be read by anyone who has the file. Keep it somewhere safe.',
    { title: 'Back up my data', okLabel: 'Download backup' })) return;
  try {
    const token = document.querySelector('meta[name="app-token"]').content;
    const response = await fetch('/api/backup', { method: 'POST', headers: { 'X-Auth-Token': token } });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `Request failed (${response.status})`);
    const now = new Date(), two = n => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
    downloadBlob(await response.blob(), `${PRODUCT.name}-backup-${stamp}.zip`);
  } catch (error) { await showError(error.message, 'No backup was made'); }
}

// A search hint is read whole, "( / )" included: where the box has no room for it (a narrow window, a system with wider fonts),
// the short one takes its place, and the full one comes back when there is room. The box's title still says what it searches.
const SHORT_HINT = 'Search…   ( / )';
function fitSearchHint(box) {
  if (!box?.clientWidth) return;
  const full = box.dataset.hint ??= box.placeholder;
  const style = getComputedStyle(box), pen = document.createElement('canvas').getContext('2d');
  pen.font = `${style.fontSize} ${style.fontFamily}`;
  const room = box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  box.placeholder = pen.measureText(full).width <= room ? full : SHORT_HINT;
}

// The page links that fit stay in the top bar; the others are listed in the ☰ menu. The search box gives up its width first
// (app.css), and the page you are on is the last to leave the bar.
function fitPageLinks(bar, links, copies, pages) {
  if (!bar) return;
  const leaving = [...links].reverse().sort((a, b) => a.classList.contains('current') - b.classList.contains('current'));
  const last = bar.lastElementChild;
  const spills = () => last.getBoundingClientRect().right > bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight) + 0.5;
  const fit = () => {
    links.forEach(link => { link.hidden = false; });
    bar.classList.remove('tight');
    for (const link of leaving) {
      if (!spills()) break;
      if (link.classList.contains('current')) {                   // before the page you are on leaves, the search box gives more room
        bar.classList.add('tight');
        if (!spills()) break;
      }
      link.hidden = true;
    }
    copies.forEach((copy, i) => { copy.hidden = !links[i].hidden; });
    pages.hidden = copies.every(copy => copy.hidden);
  };
  fit();
  if (typeof ResizeObserver !== 'function') return;              // a browser without it: fitted once
  // the window, the Lock button appearing, a font arriving. One frame later: changing sizes inside the callback makes the browser report a loop.
  const search = bar.querySelector('.search');
  const observer = new ResizeObserver(() => requestAnimationFrame(() => { fit(); fitSearchHint(search); }));
  [bar, ...bar.children].forEach(element => observer.observe(element));      // the links too: a count can widen one
}

(() => {
  const slot = document.getElementById('app-menu');
  const settingUp = location.pathname.startsWith('/setup');     // before the first-run questions are answered there is only Quit
  let info = {};
  const about = () => {
    const product = info.product ?? {};
    const dialog = h('dialog', { class: 'about-dialog', 'aria-label': `About ${PRODUCT.name}` }, h('form', { method: 'dialog' },
      h('h3', {}, `About ${PRODUCT.name}`),
      h('p', { class: 'about-text' }, `${PRODUCT.name} - ${product.tagline ?? ''}\nVersion ${product.version ?? ''}\nBy ${product.publisher ?? ''}, created by ${product.developer ?? ''}\n`,
        product.supportEmail ? h('a', { href: `mailto:${product.supportEmail}` }, product.supportEmail) : '', '\n',
        product.linkedIn ? h('a', { href: product.linkedIn, target: '_blank', rel: 'noopener noreferrer' }, `LinkedIn: ${product.developer ?? ''}`) : '',
        `\n`),
      h('p', { class: 'about-folder' }, h('b', {}, 'Data folder:'), ' ', h('code', { class: 'about-path' }, info.dataFolder ?? '(not chosen yet)')),
      h('p', { class: 'about-folder' }, h('b', {}, 'Program folder:'), ' ', h('code', { class: `about-path${info.inDownloads ? ' warn-text' : ''}` }, info.appFolder ?? ''),
        info.inDownloads ? h('span', { class: 'warn-text' }, 'In Downloads, which people often clear out.') : null),
      h('p', { class: 'about-text' }, `Port: ${info.port ?? ''}\n.NET ${info.version ?? ''}`),
      h('div', { class: 'buttons' }, h('button', { class: 'btn primary', value: 'ok' }, 'OK'))));
    dialog.dataset.noGuard = '1';
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    addCloseControls(dialog);
    dialog.showModal();
  };
  const items = settingUp ? [{ text: '⏻ Quit', onclick: quitApp, danger: true }] : [
    { text: ['🔎 Search everything ', h('kbd', {}, keyName('Ctrl+K'))], title: `Find ${nounList(featureParts('search').map(part => part.noun))}`, onclick: () => openQuickSearch() },
    { text: ['⌨ Keyboard shortcuts ', h('kbd', {}, '?')], title: 'What you can do from the keyboard', onclick: () => showKeysHelp() },
    { text: '📂 Open data folder', onclick: openDataFolder },
    { text: '💾 Back up my data', title: 'Save everything in your data folder as one zip file', onclick: backUpData },
    { text: '⚙ Settings', onclick: () => location.assign('/settings.html') },
    { text: 'ℹ About', onclick: about },
    { text: '↻ Restart', onclick: () => restartApp(), title: `Restart ${PRODUCT.name}` },
    { text: '⏻ Quit', onclick: quitApp, title: `Stop ${PRODUCT.name}`, danger: true },
  ];
  const label = h('span', { class: 'menu-label', id: 'menu-about-data' });
  if (slot) {
    const menu = actionMenu('☰', 'Menu: settings, restart, quit', items);
    menu.classList.add('app-menu');
    menu.querySelector('summary').className = 'btn small';
    // in a narrow window the top bar has no room for the page links: the menu carries them (app.css shows one or the other)
    const links = [...document.querySelectorAll('.topbar .nav a')];
    const copies = links.map(a => h('a', { class: 'menu-link' + (a.classList.contains('current') ? ' current' : ''), href: a.getAttribute('href') }, a.textContent));
    const pages = h('div', { class: 'menu-pages' }, copies);
    menu.querySelector('.menu-items').prepend(pages);
    if (!settingUp) menu.querySelector('.menu-items').prepend(label);
    menu.querySelector('.menu-items').append(themePicker());
    slot.append(menu);
    fitPageLinks(slot.closest('.topbar'), links, copies, pages);
  }
  const restart = [...document.querySelectorAll('#app-menu .menu-item')].find(b => b.textContent.includes('Restart'));
  if (restart) restart.disabled = true;                           // until the server says it can

  // The data folder is on the logo's tooltip and in the menu on every page, and in the footer where a page has one.
  api('/api/info')
    .then(reply => {
      info = reply;
      if (info.needsSetup && !settingUp) { location.replace('/setup.html'); return; }
      if (info.settingsProblem) {          // the start went on without a file it could not use: said on the page until it is put right
        document.querySelector('.topbar')?.after(h('p', { class: 'warn-text start-warning', role: 'alert' }, info.settingsProblem));
      }
      const folder = info.dataFolder ?? '(not chosen yet)';
      const brand = document.querySelector('.topbar .brand');
      if (brand) brand.title = `Home · Your data folder: ${folder}`;
      const line = document.getElementById('data-folder');
      if (line) line.textContent = folder;
      label.textContent = `Port ${info.port} · ${folder}`;
      if (restart) {
        restart.disabled = !info.canRestart;
        if (!info.canRestart) restart.title = `Only a ${PRODUCT.name} started by a start script can restart itself.`;
      }
    })
    .catch(() => {});              // silent-ok: only labels; a page that cannot reach the product reports it from its own calls
})();
