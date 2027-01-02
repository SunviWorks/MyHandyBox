// MyHandyBox - developed by Aseem Sharma
// Tags on the pages: the box to type them in, the few shown on an item, and the filter of a list (one line, then "more").
// Needs common.js, lists.js (marked) and text-match.js (foldText, foundSpans).

// A tags box: chips plus a text field that suggests tags that already exist.
// Returns { element, getTags(), chosen() }: getTags() also takes what is still typed in the box (use it when saving on request),
// chosen() only reads the tags already added (use it in anything that runs while the person types). Tags are shared by every kind of item.
function tagInput(initial, knownTags) {
  let tags = [...initial];
  const chips = h('span', { class: 'tag-chips' });
  const listId = 'tags-' + Math.random().toString(36).slice(2);
  const input = h('input', { placeholder: 'Add a tag, press Enter', autocomplete: 'off' });
  input.setAttribute('list', listId);

  // Removing a tag is a change like typing is: a dialog with unsaved changes must notice it (watchUnsaved).
  const changed = () => chips.dispatchEvent(new Event('change', { bubbles: true }));
  function render() {
    chips.replaceChildren(...tags.map(tag => h('span', { class: 'badge tag' }, tag,
      h('button', { type: 'button', class: 'x', title: 'Remove', onclick: () => { tags = tags.filter(t => t !== tag); render(); changed(); } }, '×'))));
  }
  function addPending() {
    const tag = input.value.trim().replace(/,+$/, '').trim();
    if (tag && !tags.some(t => t.toLowerCase() === tag.toLowerCase())) { tags.push(tag); render(); }
    input.value = '';
  }
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addPending(); }
    else if (e.key === 'Backspace' && input.value === '' && tags.length) { tags.pop(); render(); changed(); }
  });
  input.addEventListener('blur', addPending);
  render();

  return {
    element: h('div', { class: 'tag-input' }, chips, input, h('datalist', { id: listId }, knownTags.map(t => h('option', { value: t })))),
    getTags: () => { addPending(); return [...tags]; },
    chosen: () => [...tags],
  };
}

// The tags of one item in a list: the first few as badges and "+N" for the rest (their names on hover), so an item with many tags
// stays short. A tag that the search found comes first: it is the reason the item is shown. Returns the elements to put in a row.
const TAGS_IN_ITEM = 3;
function itemTags(tags, words) {
  const found = tag => foundSpans(tag, words).length > 0;
  const ordered = [...tags.filter(found), ...tags.filter(tag => !found(tag))];
  const rest = ordered.slice(TAGS_IN_ITEM);
  return [...ordered.slice(0, TAGS_IN_ITEM).map(tag => h('span', { class: 'badge tag' }, marked(tag, words))),
    ...(rest.length ? [h('span', { class: 'muted small more-tags', title: rest.join(', ') }, `+${rest.length}`)] : [])];
}

// How many items carry each tag: Map tag -> count (items have a tags array).
const tagCounts = items => { const counts = new Map(); for (const item of items) for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1); return counts; };

// The tag filter of a list page: its name ("Tags") and, on ONE line, as many of the most used tags as fit, then "＋ N more",
// which opens all of them in a small scrolling box with a filter box. The chosen tag is always on the line, so the filter can be
// seen and cleared; a tag too long for the line is cut with "…". update(counts, active): counts is a Map tag -> number of items;
// onPick(tag) is told which chip was clicked (the page toggles it). label: false where the row around it is already named.
function tagFilter(container, { onPick, label = true }) {
  let counts = new Map(), active = '', open = false;
  let line = null;                                            // the parts of the one-line row, while it is the one shown
  // the box and the list of the opened filter are made once, so that the cursor stays in the box while the person types
  const filter = h('input', { type: 'search', placeholder: 'Filter tags…', autocomplete: 'off', oninput: () => redraw() });
  filter.setAttribute('aria-label', 'Filter tags');
  const scroll = h('div', { class: 'tag-scroll' });

  // Every chip is in the row; those that do not fit are hidden. Runs again when the room changes (a narrower window, the
  // list coming on screen).
  function fit() {
    if (!line) return;
    const { name, chips, more } = line;
    const show = (element, shown) => { element.hidden = !shown; };
    for (const chip of chips) { show(chip, true); chip.classList.remove('cut'); chip.title = chip.dataset.uses; }
    show(more, true);
    more.textContent = `＋ ${chips.length} more`;             // as wide as it can get
    if (!container.clientWidth) { show(more, false); return; }                    // not on screen yet: fitted when it is
    line.width = container.clientWidth;
    const gap = parseFloat(getComputedStyle(container).columnGap) || 0;
    const size = element => element.getBoundingClientRect().width + gap;
    const sizes = chips.map(size), moreSize = size(more), nameSize = name ? size(name) : 0;
    for (const chip of chips) if (chip.scrollWidth > chip.clientWidth) chip.title = `${chip.textContent} (${chip.dataset.uses})`;    // cut: the whole name on hover
    for (const element of [...chips, more]) show(element, false);                 // so that the room is not widened by them
    const room = container.clientWidth + gap - nameSize;
    if (sizes.reduce((all, one) => all + one, 0) <= room) { for (const chip of chips) show(chip, true); return; }
    const keep = new Set(chips.filter(chip => chip.classList.contains('on')));
    let used = [...keep].reduce((all, chip) => all + sizes[chips.indexOf(chip)], 0);
    for (const [i, chip] of chips.entries()) {
      if (keep.has(chip)) continue;
      if (used + sizes[i] > room - moreSize) break;
      keep.add(chip);
      used += sizes[i];
    }
    if (!keep.size) keep.add(chips[0]);
    const tooLong = !used || used > room - moreSize;          // one tag on its own that is wider than the line
    for (const chip of keep) {
      show(chip, true);
      if (!tooLong) continue;
      chip.classList.add('cut');                              // may shrink below its own width
      chip.title = `${chip.textContent} (${chip.dataset.uses})`;
    }
    more.textContent = `＋ ${chips.length - keep.size} more`;
    show(more, true);
  }

  // Fits the row if it has not been fitted at the width it has now. One frame later: changing sizes inside an observer's
  // callback makes the browser report a loop.
  const refit = () => requestAnimationFrame(() => { if (line && line.width !== container.clientWidth) fit(); });

  function draw() {
    const byUse = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a.localeCompare(b));
    const chip = tag => {
      const uses = `${counts.get(tag)} item${counts.get(tag) === 1 ? '' : 's'}`;
      const button = aria(h('button', { type: 'button', class: 'chip' + (tag === active ? ' on' : ''), title: uses, onclick: () => onPick(tag) }, tag), { pressed: tag === active });
      button.dataset.uses = uses;
      return button;
    };
    const toggle = text => {
      const button = h('button', { type: 'button', class: 'chip more', title: open ? 'Show only one line of tags' : 'Show every tag', onclick: () => { open = !open; filter.value = ''; redraw(); } }, text);
      button.setAttribute('aria-expanded', String(open));
      return button;
    };
    if (!byUse.length) open = false;
    container.classList.toggle('tag-line', !open);
    line = null;
    if (!open) {
      if (!byUse.length) { container.replaceChildren(); return; }
      line = { name: label ? h('span', { class: 'tb-title' }, 'Tags') : null, chips: byUse.map(chip), more: toggle('') };
      container.replaceChildren(...(line.name ? [line.name] : []), ...line.chips, line.more);
      fit();
      refit();                                                // a page may put the row on screen only after this
      return;
    }
    const matching = byUse.filter(t => foldText(t).includes(foldText(filter.value.trim())));
    scroll.replaceChildren(...(matching.length ? matching.map(chip) : [h('span', { class: 'muted small' }, 'No tag matches.')]));
    if (filter.parentElement !== container) container.replaceChildren(filter, scroll, toggle('Show fewer'));
  }

  // Drawing replaces the chips: the keyboard stays on the one it was on, or on "more" when that one is now among the hidden.
  function redraw() {
    const held = container.contains(document.activeElement) ? document.activeElement.closest('.chip') : null;
    const wasMore = held?.classList.contains('more'), name = held?.textContent;
    draw();
    if (!held) return;
    const shown = [...container.querySelectorAll('.chip')].filter(c => !c.hidden);
    const more = shown.find(c => c.classList.contains('more'));
    (wasMore ? more : shown.find(c => c !== more && c.textContent === name) ?? more)?.focus();
  }

  // A narrower window changes the size; opening the folded part the row is in only makes it come into view.
  for (const Watcher of [globalThis.ResizeObserver, globalThis.IntersectionObserver]) if (typeof Watcher === 'function') new Watcher(refit).observe(container);
  return { update(newCounts, newActive) { counts = newCounts; active = newActive; redraw(); } };
}
