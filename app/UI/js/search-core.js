// MyHandyBox - developed by Aseem Sharma
// What a search counts as a match, on every list and in "Search everything", and which match is better. No DOM (unit-tested
// in tests/unit-test.js, and held to tests/search-cases.json together with the server's note search, server/SearchText.cs).
//
// Forgiving, but predictable: accents and upper case do not matter; a word of four letters or more also matches a title or a
// tag that writes it apart ("ordermove" finds "Order Move" and "order-move"); and it matches its singular ("reports").
// Three letters or more also find a title by the first letters of its words ("phc": Production Health Check).
// Words in quotes are an exact phrase: none of the above, only accents and upper case are forgiven.
// A typing slip is forgiven too ("insurence" / "insurance"), in either place and also in the text of a note, but such a
// near-miss always comes after the real matches: one slip in a word of five letters or more, two from ten, none in a number.
//
// A thing is { name, tags, text, pinned, inBody }: text is everything else that may be searched; inBody says that the server
// found it in text the page does not have (a note). No scores: a thing gets the first tier that applies, so every position
// in the list can be explained.

const JOINERS = /[\s\-_./]+/g;                                      // what may stand between the parts of a word written as one
const FORGIVE_FROM = 4;                                             // shorter words are taken exactly: they would join by accident
const foldedTexts = new Map();                                      // lists are matched again at every key press

// The text as it is compared: no accents, lower case.
function foldText(text) {
  const source = String(text ?? '');
  let folded = foldedTexts.get(source);
  if (folded === undefined) {
    folded = source.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/ς/g, 'σ');
    if (foldedTexts.size > 50000) foldedTexts.clear();
    foldedTexts.set(source, folded);
  }
  return folded;
}

const joinText = folded => folded.replace(JOINERS, '');

// A folded word and, for a plural, its singular.
const wordForms = word => (word.length >= FORGIVE_FROM && word.endsWith('s') ? [word, word.slice(0, -1)] : [word]);

// What a word is looked for in: all the text as it is written, and the title and each tag written as one.
function searchable(name, tags = [], text = '') {
  return { name, plain: [name, ...tags, text].map(foldText).join('\n'), joined: [name, ...tags].map(part => joinText(foldText(part))) };
}

// The words of a phrase ('"a b"', see text-match.js searchWords) without the quotes, or null for an ordinary word.
const phraseOf = word => (word.startsWith('"') ? word.replace(/"/g, '') : null);
const bareWord = word => phraseOf(word) ?? word;

const hasWord = (haystack, word) => (phraseOf(word) !== null ? haystack.plain.includes(phraseOf(word)) : wordForms(word).some(form => {
  const joined = joinText(form);
  return haystack.plain.includes(form) || (joined.length >= FORGIVE_FROM && haystack.joined.some(part => part.includes(joined)));
}));

// ---- initials: of the title only, from its first word

const initialsMemo = new Map();
function initialsOf(name) {
  let initials = initialsMemo.get(name);
  if (initials === undefined) {
    initials = titleWords(String(name ?? '')).map(word => word[0]).join('');
    if (initialsMemo.size > 50000) initialsMemo.clear();
    initialsMemo.set(name, initials);
  }
  return initials;
}
const byInitials = (haystack, word) => word.length >= 3 && phraseOf(word) === null && !/\p{N}/u.test(word) && initialsOf(haystack.name).startsWith(word);

// ---- near-misses

const slipsAllowed = word => (phraseOf(word) !== null || /\p{N}/u.test(word) || word.length < 5 ? 0 : word.length < 10 ? 1 : 2);
const WORD_BREAKS = /[^\p{L}\p{N}]+/u;

// Are the two words at most `most` slips apart? A slip is a letter wrong, missing, extra, or two swapped.
function within(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return false;
  let before = null, row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, before[j - 2] + 1);
      next.push(cost);
      best = Math.min(best, cost);
    }
    if (best > most) return false;
    before = row;
    row = next;
  }
  return row[b.length] <= most;
}

const isNear = (word, other) => { const most = slipsAllowed(word); return most > 0 && within(word, other, most); };

// 1 every word is there, 2 every word is there or nearly, 0 neither. `words` are folded.
function levelOf(haystack, words) {
  let others = null, level = 1;
  for (const word of words) {
    if (hasWord(haystack, word) || byInitials(haystack, word)) continue;
    others ??= haystack.plain.split(WORD_BREAKS);
    if (!others.some(other => isNear(word, other))) return 0;
    level = 2;
  }
  return level;
}

const matchLevel = (thing, words) => levelOf(searchable(thing.name, thing.tags, thing.text), words.map(foldText));

// Does the thing contain every one of the words, or nearly? (What a list page asks.)
function matchesSearch(thing, words) {
  return matchLevel(thing, words) > 0;
}

// A list keeps its own order; what only nearly matches goes after what does. `thingOf` gives { name, tags, text } of an item.
function closeLast(items, words, thingOf) {
  if (!words.length) return [...items];
  const levels = items.map(item => ({ item, level: matchLevel(thingOf(item), words) }));
  return [1, 2].flatMap(level => levels.filter(entry => entry.level === level).map(entry => entry.item));
}

// ---- why a thing is there, when its title does not say so

const AROUND = 90;
function cutAround(text, words) {
  if (text.length <= AROUND) return text;
  const from = Math.max(0, Math.min((foundSpans(text, words)[0]?.[0] ?? 0) - 30, text.length - AROUND));
  return (from > 0 ? '…' : '') + text.slice(from, from + AROUND) + (from + AROUND < text.length ? '…' : '');
}

// { label, text } for the line under a result, or null. A thing gives details: [[label, text]] that may be shown, and `value`:
// what may be searched but is not put on the screen (it may be shared).
function whyFound(thing, words) {
  const has = text => !!text && foundSpans(text, words).length > 0;
  if (!words.length || words.every(word => hasWord(searchable(thing.name), foldText(word)))) return null;
  const tag = (thing.tags ?? []).find(has);
  if (tag) return { label: 'Tag', text: tag };
  const detail = (thing.details ?? []).find(([, text]) => has(text));
  if (detail) return { label: detail[0], text: cutAround(detail[1], words) };
  return has(thing.value) ? { label: 'Found in its value', text: '' } : null;
}

// The words of a title. Spaces, punctuation and CamelCase start a new one: "OrderMove" -> order, move.
function titleWords(name) {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(foldText);
}

// 1 the title is what was typed, 2 starts with it, 3 every word starts a word of the title, 4 every word is in the title,
// 5 in the title or tags, 6 anywhere in its text, 7 only in the body of a note, 8 by initials, 9 only nearly (a typing slip); 0 = no match.
function rankOf(thing, words) {
  if (!words.length) return 1;                                         // a date or a kind alone: all equally good
  const folded = words.map(foldText);
  const name = foldText(thing.name), typed = folded.map(bareWord).join(' ');
  const joinedName = joinText(name), joinedTyped = joinText(typed);
  const joins = joinedTyped.length >= FORGIVE_FROM && folded.every(word => phraseOf(word) === null);
  if (name === typed || (joins && joinedName === joinedTyped)) return 1;
  if (name.startsWith(typed) || (joins && joinedName.startsWith(joinedTyped))) return 2;
  const every = haystack => folded.every(word => hasWord(haystack, word));
  if (every(searchable(thing.name))) {
    const starts = titleWords(thing.name);
    return folded.every(word => wordForms(bareWord(word)).some(form => starts.some(start => start.startsWith(form)))) ? 3 : 4;
  }
  if (every(searchable(thing.name, thing.tags))) return 5;
  if (every(searchable(thing.name, thing.tags, thing.text))) return 6;
  const level = levelOf(searchable(thing.name, thing.tags, thing.text), folded);
  if (level === 1) return 8;                                           // nothing above took it: it is the initials
  if (thing.inBody) return thing.close ? 9 : 7;
  return level ? 9 : 0;
}

// The matching things, best first: by tier. Among equally good matches: the pinned, then the most recently changed (a new
// one counts as just changed), then A-Z.
const changedAt = thing => thing.updatedAt ?? thing.createdAt ?? '';      // ISO times in UTC: they sort as text

function rankResults(things, words) {
  return things.map(thing => ({ thing, tier: rankOf(thing, words) }))
    .filter(ranked => ranked.tier > 0)
    .sort((a, b) => a.tier - b.tier || !!b.thing.pinned - !!a.thing.pinned || changedAt(b.thing).localeCompare(changedAt(a.thing))
      || a.thing.name.localeCompare(b.thing.name, undefined, { sensitivity: 'base' }))
    .map(ranked => ranked.thing);
}

// ---- where in the text a word was found, for marking it. Folding changes lengths, so each folded letter remembers its place.

function foldWithPlaces(text) {
  const letters = [];                                                 // { letter, from, to } in the original text
  let at = 0;
  for (const character of text) {
    const to = at + character.length;
    const folded = foldText(character);
    if (!folded && letters.length) letters[letters.length - 1].to = to;      // an accent written on its own belongs to the letter before
    for (let i = 0; i < folded.length; i++) letters.push({ letter: folded[i], from: at, to });
    at = to;
  }
  return letters;
}

// Every place of exactly this text (find inside one note): accents and upper case ignored, nothing else; no overlaps.
function findAll(text, sought) {
  const needle = foldText(sought);
  if (!needle) return [];
  const letters = foldWithPlaces(text), whole = letters.map(entry => entry.letter).join(''), spans = [];
  for (let at = whole.indexOf(needle); at >= 0; at = whole.indexOf(needle, at + needle.length)) spans.push([letters[at].from, letters[at + needle.length - 1].to]);
  return spans;
}

// Where the words of a title start, as [from, to] of each first letter: what titleWords cuts.
function wordStarts(title) {
  const starts = [];
  let before = '', at = 0;
  for (const character of title) {
    if (/[\p{L}\p{N}]/u.test(character) && (!/[\p{L}\p{N}]/u.test(before) || (/\p{Lu}/u.test(character) && /[\p{Ll}\p{N}]/u.test(before)))) starts.push([at, at + character.length]);
    if (!/\p{M}/u.test(character)) before = character;
    at += character.length;
  }
  return starts;
}

// [from, to] in `text` of every place one of the words was found, the way matchesSearch finds it. `isTitle`: initials count.
function foundSpans(text, words, isTitle = false) {
  const plain = foldWithPlaces(text);
  const joined = plain.filter(entry => entry.letter.replace(JOINERS, ''));
  const spans = [];
  const mark = (letters, form) => {
    if (!form) return false;
    const whole = letters.map(entry => entry.letter).join('');
    let any = false;
    for (let at = whole.indexOf(form); at >= 0; at = whole.indexOf(form, at + 1)) {
      spans.push([letters[at].from, letters[at + form.length - 1].to]);
      any = true;
    }
    return any;
  };
  for (const word of words.map(foldText)) {
    if (phraseOf(word) !== null) { mark(plain, phraseOf(word)); continue; }
    const found = wordForms(word).some(form => mark(plain, form) || (joinText(form).length >= FORGIVE_FROM && mark(joined, joinText(form))));
    if (found) continue;
    if (isTitle && byInitials({ name: text }, word)) { spans.push(...wordStarts(text).slice(0, word.length)); continue; }
    if (!slipsAllowed(word)) continue;
    let start = 0;                                                     // nearly: mark the words of the text that are near
    for (let at = 0; at <= plain.length; at++) {
      if (at < plain.length && !WORD_BREAKS.test(plain[at].letter)) continue;
      if (at > start && isNear(word, plain.slice(start, at).map(entry => entry.letter).join(''))) spans.push([plain[start].from, plain[at - 1].to]);
      start = at + 1;
    }
  }
  return spans;
}

// For a search that takes a while (a server reads for it): one request at a time, after a short pause, and only the newest
// words wait their turn. A call that newer words overtook before it was sent gives null.
function oneAtATime(ask, pause) {
  let before = Promise.resolve(), newest = 0;
  return text => {
    const mine = ++newest;
    const turn = before.then(pause).then(() => (mine === newest ? ask(text) : null));
    before = turn.catch(() => {});                                    // silent-ok: the caller of this turn is given the failure
    return turn;
  };
}
