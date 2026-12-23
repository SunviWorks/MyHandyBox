// MyHandyBox - developed by Aseem Sharma
// Bookmarks logic that needs no DOM (unit-tested in tests/unit-test.js): a name suggested from an address, and reading
// the bookmarks file that browsers export (Netscape bookmark format: bookmarks.html).

// The ready-made sets of fields the bookmark dialog offers, the most used first. A field with isSecret starts locked (the person
// can unlock it). `example` is shown in the empty box. `keepBlank`: the untouched first box stays, because the address goes there;
// the other sets replace it, as they bring all their own fields. A field left empty is not saved.
const BOOKMARK_SETS = (() => {
  const signIn = [{ label: 'Username', example: 'Name or email you sign in with' }, { label: 'Password', isSecret: true }];
  const day = 'For example 14 Mar 2030';
  return [
    { title: 'Login', keepBlank: true, fields: signIn },
    { title: 'Bank account', fields: [{ label: 'Login page', example: 'https://…' }, ...signIn,
      { label: 'Account name' }, { label: 'BSB' }, { label: 'Account number', isSecret: true }] },
    { title: 'Passport', fields: [{ label: 'Given names' }, { label: 'Family name' }, { label: 'Passport number', isSecret: true },
      { label: 'Date of issue', example: day }, { label: 'Place of issue' }, { label: 'Expiry date', example: day }, { label: 'Address' }] },
    { title: 'Driver licence', fields: [{ label: 'Name' }, { label: 'Card number', isSecret: true }, { label: 'Licence number', isSecret: true },
      { label: 'Expiry date', example: day }, { label: 'Address' }] },
  ];
})();

// What a click on a value opens: the address itself when it is http(s), with https:// added when it starts with "www.";
// '' for anything else (it is text to copy). BookmarkStore.IsOpenable is the server's same rule.
function webAddress(text) {
  const trimmed = (text ?? '').trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return /^www\.[^\s/?#.]+\.[^\s]+$/i.test(trimmed) ? `https://${trimmed}` : '';
}

// "https://www.docs.example.test/a?x=1" -> "docs.example.test". Anything that is not a web address gives ''.
function nameFromUrl(text) {
  const match = /^https?:\/\/(?:[^/@?#]*@)?(?:www\.)?([^/:?#]+)/i.exec(webAddress(text));
  return match ? match[1] : '';
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeEntities = text => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code) => {
  if (code[0] === '#') {
    const number = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isFinite(number) && number > 0 && number < 0x110000 ? String.fromCodePoint(number) : whole;
  }
  return ENTITIES[code.toLowerCase()] ?? whole;
});
const BROWSER_ROOT_FOLDERS = ['bookmarks bar', 'bookmarks toolbar', 'favorites bar', 'favourites bar', 'other bookmarks', 'other favorites', 'bookmarks menu', 'mobile bookmarks', 'bookmarks'];

// Reads the file a browser exports: [{ name, url, folders }]. Only web addresses (http, https) are kept. `folders` is the path the
// bookmark was in, outermost first, without the browser's own top folder ("Bookmarks bar" and the like).
// Plain text scanning (no DOM), so it is the same in every browser and can be tested without one.
function parseBrowserBookmarks(html) {
  const found = [];
  const open = [];                  // one value per open <DL>: the folder name it belongs to, or null
  let nextFolder = null;
  const tag = /<(\/?)(dl|h3|a)\b([^>]*)>([^<]*)/gi;
  for (let match = tag.exec(html ?? ''); match; match = tag.exec(html)) {
    const [, closing, name, attributes, text] = match;
    const kind = name.toLowerCase();
    if (kind === 'dl') { if (closing) open.pop(); else { open.push(nextFolder); nextFolder = null; } }
    else if (kind === 'h3' && !closing) nextFolder = decodeEntities(text).trim();
    else if (kind === 'a' && !closing) {
      const url = decodeEntities(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attributes)?.slice(1).find(Boolean) ?? '').trim();
      if (!/^https?:\/\//i.test(url)) continue;
      const folders = open.filter(Boolean);
      if (folders.length && BROWSER_ROOT_FOLDERS.includes(folders[0].toLowerCase())) folders.shift();      // only at the top: deeper down, that name is the person's own folder
      found.push({ name: decodeEntities(text).trim(), url, folders });
    }
  }
  return found;
}

// A file made by Export "With passwords" (sealed: the format is named inside it, whatever the file is called).
function isProtectedFile(text) {
  try {
    const file = JSON.parse(text);          // the sealed envelope (see ShareFile.cs): a format name, the salt and the encrypted data. A plain file may carry a "format" of its own
    return !!file && typeof file === 'object' && [file.format, file.salt, file.data].every(part => typeof part === 'string');
  }
  catch { return false; }          // silent-ok: not JSON at all, so it is a browser's bookmarks file
}

// ---- MyHandyBox's own export: the same shape as bookmarks.json, with only what a bookmark IS. The id, the pin and who made or
// changed it and when belong to this copy of the app and stay here.
// A secret field keeps its place; its text only with keepSecrets (reading a file, where it is what the person typed).
function portableBookmark(b, { keepSecrets = true } = {}) {
  return {
    name: String(b.name ?? ''),
    description: String(b.description ?? ''),
    tags: (Array.isArray(b.tags) ? b.tags : []).map(String),
    values: b.values.map(v => {
      const hide = !!v?.isSecret && !keepSecrets;
      return { label: String(v?.label ?? ''), value: hide ? '' : String(v?.value ?? ''),
        ...(v?.isSecret ? { isSecret: true } : {}) };
    }),
  };
}

function bookmarksToJson(list) {
  return JSON.stringify({ bookmarks: list.map(b => portableBookmark(b, { keepSecrets: false })) }, null, 2);
}

// The bookmarks in such a file (or in somebody's bookmarks.json). Throws an Error with a message for the person when there are none.
function parseBookmarksJson(text) {
  let data;
  try { data = JSON.parse(text.replace(/^\ufeff/, '')); }
  catch (error) { throw new Error(`This file is not valid JSON (${error.message}).`); }
  const list = (Array.isArray(data?.bookmarks) ? data.bookmarks : []).filter(b => b && b.name && Array.isArray(b.values) && b.values.length);
  if (!list.length) throw new Error('There are no bookmarks in this file. Choose a file made with Export on the Bookmarks page.');
  return list.map(b => portableBookmark(b));
}

// Two bookmarks with the same key are the same bookmark (an import skips it): same name, same values.
function bookmarkKey(b) {
  const { name, values } = portableBookmark(b, { keepSecrets: false });      // secrets cannot be compared without unlocking
  return JSON.stringify([name.trim().toLowerCase(), values.map(v => [v.label.trim(), v.value.trim(),
  ])]);
}

// A value that came without any text: what a file made by another product had for it was meant for something this one does not have.
const hasNoText = v => !v.isSecret && ![v.value,
].some(text => String(text ?? '').trim());
