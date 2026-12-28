// MyHandyBox - developed by Aseem Sharma
// List helpers shared by the lists of every feature that need no DOM (unit-tested in tests/unit-test.js): the order, the words of a search, and the parts of a text to mark.
// What counts as found is search-core.js, loaded before this is used.

// How many names of a list are said in one line: three at most, fewer when they are long, always one.
const SHOWN_NAMES = 3, SHOWN_CHARACTERS = 60;
function fittingNames(names) {
  let count = 0, length = 0;
  while (count < Math.min(SHOWN_NAMES, names.length) && (count === 0 || length + names[count].length <= SHOWN_CHARACTERS)) length += names[count++].length;
  return count;
}

// A list of any length as words: 'a, b, c and 4 more'.
function someOf(names) {
  const few = fittingNames(names);
  return names.slice(0, few).join(', ') + (names.length > few ? ` and ${names.length - few} more` : '');
}

// Pinned first (for the items that can be pinned), then by name ('name'), by the last change ('updated') or by creation ('added'),
// newest first. Items without dates (made before dates were recorded) come last; equal dates fall back to the stored order, where
// the newest is at the end. Shared by the lists that show it.
function sortItems(list, mode) {
  const stamp = x => (mode === 'added' ? x.createdAt : x.updatedAt ?? x.createdAt) ?? '';
  const newestFirst = (a, b) => (stamp(a.item) < stamp(b.item) ? 1 : stamp(a.item) > stamp(b.item) ? -1 : b.stored - a.stored);
  const ranked = list.map((item, stored) => ({ item, stored }));
  ranked.sort((a, b) => (!!b.item.pinned - !!a.item.pinned)
    || (mode === 'name' ? a.item.name.localeCompare(b.item.name, undefined, { sensitivity: 'base' }) : newestFirst(a, b)));
  return ranked.map(entry => entry.item);
}

// "foo  bar" -> ['foo', 'bar'], split at any white space (the server also needs every word to appear). Words in quotes stay
// together as one phrase, '"foo bar"', also before the closing quote is typed.
function searchWords(query) {
  return ((query ?? '').match(/"[^"]*"?|[^\s"]+/g) ?? [])
    .map(word => (word.startsWith('"') ? `"${word.replace(/"/g, '').trim()}"` : word))
    .filter(word => word !== '""');
}

// Cuts `text` into pieces [{ text, hit }] where hit marks the parts that match one of `words` (found as the search finds them; the
// text keeps its own letters). Plain string search, so characters like ( or . are never taken as a pattern. Overlapping matches
// become one piece.
function highlightParts(text, words, isTitle = false) {
  if (!text) return [];
  const spans = foundSpans(text, words, isTitle);
  spans.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]); else merged.push([...span]);
  }
  const parts = [];
  let from = 0;
  for (const [start, end] of merged) {
    if (start > from) parts.push({ text: text.slice(from, start), hit: false });
    parts.push({ text: text.slice(start, end), hit: true });
    from = end;
  }
  if (from < text.length) parts.push({ text: text.slice(from), hit: false });
  return parts;
}

// What to look for INSIDE an open note. The server finds notes that contain every word somewhere; inside the note, words that stand
// together there ("Line 60") are found as that phrase, so the first mark is where the person meant, not the first "Line". When the
// phrase is not in the note, each word is found on its own.
function findTerms(text, words) {
  if (words.length > 1 && foldText(text).includes(foldText(words.join(' ')))) return [words.join(' ')];
  return words;
}

// ---- dates. Items carry createdAt / updatedAt (UTC strings, see server/Audit.cs); everything here thinks in the person's own time zone.

// "vpn updated:2026-12" -> { text: 'vpn', dates: [{ field: 'updated', prefix: '2026-12' }] }. A year, a month or a day can be given.
function splitSearch(query) {
  const words = [], dates = [];
  for (const word of searchWords(query)) {
    const match = /^(created|updated):(\d{4}(?:-\d\d(?:-\d\d)?)?)$/i.exec(word);
    if (match) dates.push({ field: match[1].toLowerCase(), prefix: match[2] }); else words.push(word);
  }
  return { text: words.join(' '), dates };
}

// When the item was created, or last updated (never edited = when it was created). null when it has no readable date.
function dateOf(item, field) {
  const stamp = field === 'created' ? item.createdAt : (item.updatedAt ?? item.createdAt);
  const date = stamp ? new Date(stamp) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

// Does the item pass the date filter ('' or 'updated:7' = updated in the last 7 days, today included; 'created:1' = created today)
// and every date of the search? An item without the date asked about does not.
function dateMatches(item, dates, when, now) {
  if (when) {
    const [field, days] = when.split(':');
    const date = dateOf(item, field);
    if (!date || date < new Date(now.getFullYear(), now.getMonth(), now.getDate() - (Number(days) - 1))) return false;
  }
  return dates.every(({ field, prefix }) => {
    const date = dateOf(item, field);
    if (!date) return false;
    const day = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
    return day.startsWith(prefix);
  });
}

// "Updated 16 Dec 2026", or '' when there is no date to show.
function dateLabel(item, field) {
  const date = dateOf(item, field);
  return date ? (field === 'created' ? 'Created ' : 'Updated ') + date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
}
