// MyHandyBox - developed by Aseem Sharma
// Dates in a result: finding them (by their VALUE, never by the field name), showing them as received, in UTC or in
// the user's local time, and the "Dates: Original | UTC | Local" buttons. Used by the JSON viewer, tables and CSV.
//
// A value counts as a date when it is
//   - a text like 2026-10-04T19:00:00Z, 2026-10-04T14:00:00+11:00 or 2026-10-04T14:00:00 (a space instead of T is fine), or
//   - MongoDB Extended JSON: { "$date": "2026-10-04T19:00:00Z" } or { "$date": { "$numberLong": "1759..." } } (always UTC).
// Its time zone is whatever the value says: Z = UTC, +11:00 = that offset, nothing = UNKNOWN. A date with an unknown
// zone is never converted (guessing would be wrong); in UTC / Local view it is shown as received plus "(tz unknown)".
// Everything produced here is plain text (ISO 8601), so what is shown is also what Copy copies.

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/;
const UNKNOWN_TZ = '(tz unknown)';

// Returns null (not a date) or { raw, ms, offset, fraction, extended }:
//   raw = the text as received, ms = the moment (null when the zone is unknown), offset = minutes from UTC (null = unknown),
//   fraction = ".297" etc. kept exactly, extended = it came as { "$date": ... }.
function parseDate(value) {
  if (typeof value === 'string') return parseDateText(value);
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;

  const keys = Object.keys(value);
  if (keys.length !== 1 || keys[0] !== '$date') return null;
  const inner = value.$date;
  if (typeof inner === 'string') {
    const info = parseDateText(inner);
    return info ? { ...info, extended: true } : null;
  }
  if (inner !== null && typeof inner === 'object' && typeof inner.$numberLong === 'string' && /^-?\d+$/.test(inner.$numberLong)) {
    const date = new Date(Number(inner.$numberLong));
    if (Number.isNaN(date.getTime())) return null;
    const raw = date.toISOString();
    return { raw, ms: date.getTime(), offset: 0, fraction: raw.slice(19, 23), extended: true };
  }
  return null;
}

function parseDateText(text) {
  const match = DATE_PATTERN.exec(text.trim());
  if (!match) return null;
  const [, year, month, day, hour, minute, second = '0', fraction = '', zone] = match;
  const [y, mo, d, h24, mi, s] = [year, month, day, hour, minute, second].map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h24 > 23 || mi > 59 || s > 59) return null;

  const moment = new Date(0);
  moment.setUTCFullYear(y, mo - 1, d);              // setUTCFullYear: Date.UTC would turn year 0001 into 1901
  moment.setUTCHours(h24, mi, s, 0);
  if (moment.getUTCMonth() !== mo - 1) return null; // 31 February and the like

  let offset = null;
  if (zone === 'Z') offset = 0;
  else if (zone) {
    const digits = zone.replace(':', '');
    offset = (zone[0] === '-' ? -1 : 1) * (Number(digits.slice(1, 3)) * 60 + Number(digits.slice(3, 5)));
  }
  const wallClock = moment.getTime() + Math.floor(Number('0' + fraction) * 1000);
  return { raw: text.trim(), ms: offset === null ? null : wallClock - offset * 60000, offset, fraction, extended: false };
}

const two = n => String(n).padStart(2, '0');
const stamp = (date, utc) => {
  const get = (inUtc, inLocal) => utc ? date[inUtc]() : date[inLocal]();
  return `${String(get('getUTCFullYear', 'getFullYear')).padStart(4, '0')}-${two(get('getUTCMonth', 'getMonth') + 1)}-${two(get('getUTCDate', 'getDate'))}`
    + `T${two(get('getUTCHours', 'getHours'))}:${two(get('getUTCMinutes', 'getMinutes'))}:${two(get('getUTCSeconds', 'getSeconds'))}`;
};

// mode: 'original' | 'utc' | 'local'. Returns the text to show (and to copy) for a date from parseDate.
function formatDate(info, mode) {
  if (mode === 'original') return info.raw;
  if (info.offset === null) return `${info.raw} ${UNKNOWN_TZ}`;
  const date = new Date(info.ms);
  // Before 1900 zones had odd historical offsets (a "0001-01-01" placeholder would become -04:56), so those stay in UTC.
  if (mode === 'utc' || info.ms < Date.UTC(1900, 0, 1)) return `${stamp(date, true)}${info.fraction}Z`;
  const minutes = -date.getTimezoneOffset();        // local offset at THAT moment (daylight saving included)
  const sign = minutes < 0 ? '-' : '+';
  return `${stamp(date, false)}${info.fraction}${sign}${two(Math.floor(Math.abs(minutes) / 60))}:${two(Math.abs(minutes) % 60)}`;
}

// Hover text for a shown date: what it was, or why it was not converted.
function dateHint(info, mode) {
  if (mode === 'original') return undefined;
  return info.offset === null ? 'This value has no time zone, so it cannot be converted. Shown as received.' : `As received: ${info.raw}`;
}

// How an Extended JSON date / id is drawn when the view is "Original" (like Compass).
const originalDateText = info => info.extended ? `ISODate("${info.raw}")` : JSON.stringify(info.raw);

// How many dates a value holds (anything nested counts).
function countDates(value) {
  if (parseDate(value)) return 1;
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + countDates(item), 0);
  if (value !== null && typeof value === 'object') return Object.values(value).reduce((sum, item) => sum + countDates(item), 0);
  return 0;
}

// A copy of the value with every date replaced by its text in this mode (so Copy copies what is shown).
function convertDates(value, mode) {
  if (mode === 'original') return value;
  const info = parseDate(value);
  if (info) return formatDate(info, mode);
  if (Array.isArray(value)) return value.map(item => convertDates(item, mode));
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convertDates(v, mode)]));
  return value;
}

// The buttons. onChange(mode) is called when the user picks one. Returns the element (or null when there are no dates).
function createDateBar(dateCount, onChange) {
  if (dateCount === 0) return null;
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'this computer';
  const choices = [
    ['original', 'Original', 'Show the dates exactly as they were returned'],
    ['utc', 'UTC', 'Show the dates in UTC. A date with no time zone in its value is left as it is.'],
    ['local', 'Local', `Show the dates in your local time (${zone}). A date with no time zone in its value is left as it is.`],
  ];
  const buttons = choices.map(([mode, label, title]) => h('button', { class: 'btn small', type: 'button', title, onclick: () => pick(mode) }, label));
  const pick = mode => {
    buttons.forEach((button, i) => button.classList.toggle('on', choices[i][0] === mode));
    onChange(mode);
  };
  buttons[0].classList.add('on');
  return h('span', { class: 'date-bar', title: `${dateCount} date${dateCount === 1 ? '' : 's'} found in this result` },
    h('span', { class: 'muted small' }, '🕒 Dates'), buttons);
}
