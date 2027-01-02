// MyHandyBox - developed by Aseem Sharma
// What the list pages share: the keyboard (search, arrows), marking what a search found, pins, one picked item on its own,
// long lists drawn a piece at a time, and deleting several at once with one Undo. Needs common.js, controls.js and dialogs.js.

// A text with the words of a search marked (<mark>): text nodes and elements, never HTML. Needs text-match.js on the page.
const marked = (text, words, isTitle = false) => highlightParts(text, words, isTitle).map(part => part.hit ? h('mark', {}, part.text) : part.text);

// Deleting several things at once (the list pages): no question, one Undo for all that went, and one that cannot be deleted
// does not stop the rest. remove / restore are called with one item each; refresh(gone) redraws the list.
async function deleteMany(items, { noun, remove, restore, refresh }) {
  const gone = [], failed = [];
  for (const item of items) {
    try { await remove(item); gone.push(item); }
    catch (error) { failed.push(error.message); }
  }
  await Promise.resolve(refresh(gone)).catch(error => showError(error.message));
  if (gone.length) showToast(`Deleted ${gone.length} ${noun}${gone.length === 1 ? '' : 's'}.`, {
    actionLabel: 'Undo', ms: 10000,
    onAction: async () => {
      try { for (const item of gone) await restore(item); }
      catch (error) { showError(error.message); }
      await Promise.resolve(refresh([])).catch(error => showError(error.message));
    },
  });
  if (failed.length) showError(`${failed.length} could not be deleted: ${failed[0]}`);
}

// Scrolls a list that scrolls on its own, and nothing else (scrollIntoView would move the page too), until the item is in view.
function scrollWithin(box, item) {
  if (!item) return;
  const frame = box.getBoundingClientRect(), at = item.getBoundingClientRect();
  if (at.top < frame.top) box.scrollTop -= frame.top - at.top;
  else if (at.bottom > frame.bottom) box.scrollTop += at.bottom - frame.bottom;
}

// Keyboard for a page with a search box: / jumps to it (unless a text box has the focus, or a dialog is open: then it is just a
// character), Alt+N calls onNew (Ctrl+N belongs to the browser: it opens a window and a page cannot change that), Esc in the box clears it.
// Focusing never scrolls the page (a plain focus() scrolled a long note to another place). beforeFocus runs first (leave full screen).
function searchShortcuts(input, { onNew, beforeFocus } = {}) {
  const anyDialog = () => document.querySelector('dialog[open]');
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented) return;
    if (onNew && event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyN' && !anyDialog()) { event.preventDefault(); onNew(); return; }
    if (event.key === '/' && !isTyping(event.target) && !event.ctrlKey && !event.metaKey && !event.altKey && !anyDialog()) {
      event.preventDefault();
      beforeFocus?.();
      input.focus({ preventScroll: true });
    }
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape' && input.value) { event.preventDefault(); input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); }
  });
}

// Up / Down move through a page's list. From the box above it Down goes in, and Up from the first entry goes back. `entries` picks the entries
// inside `list`, in order; `focusOf` says which control of an entry takes the keyboard (Enter and Space then do what they always did there).
function arrowList(box, list, entries, focusOf = entry => entry) {
  // what is folded away under a closed section is skipped; the section's own heading stays
  const shown = () => [...list.querySelectorAll(entries)].filter(entry => !entry.parentElement.closest('details:not([open]) > :not(summary)'));
  function go(entry) {
    const control = focusOf(entry);
    control.focus({ preventScroll: true });
    if (list.scrollHeight > list.clientHeight && getComputedStyle(list).overflowY === 'auto') scrollWithin(list, control);      // a list with its own scrollbar: the page stays put
    else control.scrollIntoView?.({ block: 'nearest' });
  }
  const plain = event => ['ArrowDown', 'ArrowUp'].includes(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !event.defaultPrevented;
  box.addEventListener('keydown', event => {
    if (!plain(event) || event.key !== 'ArrowDown' || !shown().length) return;
    event.preventDefault();
    go(shown()[0]);
  });
  list.addEventListener('keydown', event => {
    if (!plain(event) || isTyping(event.target) || event.target.closest('.menu-items')) return;
    const all = shown(), at = all.findIndex(entry => entry.contains(event.target));
    if (at < 0) return;
    event.preventDefault();
    if (event.key === 'ArrowDown') go(all[Math.min(at + 1, all.length - 1)]);
    else if (at === 0) box.focus({ preventScroll: true });
    else go(all[at - 1]);
  });
}

// One icon per kind of thing, the same on Home and in the search (the features say which: features.js).
function typeIcon(kind) {
  const icon = h('span', { class: 'type-icon', title: kind }, TYPE_ICONS[kind]);
  icon.setAttribute('role', 'img');
  icon.setAttribute('aria-label', kind);
  return icon;
}

// Pinned is a gold star everywhere: before the name of a pinned item, and on the Pin / Unpin buttons.
const pinStar = (pinned = true) => h('span', { class: 'pin-star', title: pinned ? 'Pinned' : null }, pinned ? '★' : '☆');
// !!: an item that was never pinned may come with no "pinned" at all, which must not draw the filled star
const pinLabelParts = pinned => [pinStar(!!pinned), pinned ? ' Unpin' : ' Pin'];
// Search everything can pin from any page: the page behind it shows it. `redraw` gets { url, pinned } of what was pinned.
const onPinned = redraw => document.addEventListener('pinned-changed',
  event => Promise.resolve(redraw(event.detail)).catch(error => showError(`Could not show the change: ${error.message}`)));
const pinnedMark = pinned => (pinned ? [pinStar(), ' '] : []);

// ---------- long lists ----------
// Rows drawn a piece at a time, so typing in a search box stays quick. All of them reach the page: "select all", the arrows
// and the browser's own find work as before. `box` is the list being drawn (a newer drawing of it stops the older one),
// `into` where the rows go. Only a search asks for steps; any other redraw is whole, so the page does not jump.
const FIRST_ROWS = 60, NEXT_ROWS = 200;
const drawingRows = new WeakMap();
const stopDrawing = box => clearTimeout(drawingRows.get(box));
function drawRows(box, into, items, row, inSteps = false) {
  stopDrawing(box);
  let drawn = inSteps ? FIRST_ROWS : items.length;
  into.replaceChildren(...items.slice(0, drawn).map(item => row(item)));
  const next = () => {
    into.append(...items.slice(drawn, drawn + NEXT_ROWS).map(item => row(item)));
    drawn += NEXT_ROWS;
    if (drawn < items.length) drawingRows.set(box, setTimeout(next));
  };
  if (drawn < items.length) drawingRows.set(box, setTimeout(next));
}

// ---------- one picked item ----------
// A page opened for one item (a pinned or recent one on Home, or one found with Search everything) shows just that item, under
// a bar that says so and offers all of them again: its button, or Esc. It lasts until then, until the person searches or
// filters, or until something is added (which must not hide behind it). `box` is the list (the bar goes above it), `search`
// takes the keyboard afterwards, `nameOf` names an item. Gives a function for each drawing:
// (what would be shown, all items, the filters as they are) -> what to show.
function onlyOneView(box, redraw, { id = takeQuery('id'), search, nameOf = item => item.name }) {
  let filtersThen = null, known = null;
  const text = h('span', { class: 'only-one-text', role: 'status' });
  const showAll = () => { id = null; redraw(); search.focus({ preventScroll: true }); };
  const button = h('button', { type: 'button', class: 'btn small primary', onclick: showAll });
  const bar = h('div', { class: 'only-one', hidden: true }, text, button, h('span', { class: 'muted small', 'aria-hidden': 'true' }, 'Esc'));
  box.before(bar);
  // not when Esc was used up already (a menu, full screen), and not while a pop-up is open or a box is typed in
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || bar.hidden || isTyping(event.target) || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    showAll();
  });
  return (matches, items, filters) => {
    const now = JSON.stringify(filters);
    filtersThen ??= now;
    known ??= new Set(items.map(item => item.id));
    const one = now === filtersThen && items.every(item => known.has(item.id)) ? items.filter(item => item.id === id) : [];
    if (!one.length) id = null;
    bar.hidden = !one.length || items.length < 2;
    if (!bar.hidden) {
      text.replaceChildren('Showing ', h('b', {}, `1 of ${items.length}`), ': the item you opened, ', h('b', {}, nameOf(one[0])));
      button.textContent = `✕ Show all ${items.length}`;
    }
    return one.length ? one : matches;
  };
}
