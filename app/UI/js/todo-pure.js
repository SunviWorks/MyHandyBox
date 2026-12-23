// MyHandyBox - developed by Aseem Sharma
// To-Do logic that needs no DOM (unit-tested in tests/unit-test.js): the reminder time a choice means, the group of the list an
// item belongs to, and how a reminder time is written. Times are the computer's local time; what is stored is the moment (ISO).

const MORNING = 9;        // the hour meant by "tomorrow", "next week" and a day without a time

// '' = no reminder; null = "pick" with nothing (or nonsense) picked.
function dueFor(choice, now, picked) {
  if (!choice) return '';
  if (choice === 'pick') {
    const at = new Date(picked || NaN);
    return Number.isNaN(at.getTime()) ? null : at.toISOString();
  }
  const minutes = { '5m': 5, '10m': 10, '30m': 30, '1h': 60, '2h': 120 }[choice];
  if (minutes) return new Date(now.getTime() + minutes * 60000).toISOString();
  const days = { tomorrow: 1, week: 7 }[choice];
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, MORNING).toISOString();
}

// 12-hour (true) or 24-hour (false) clock in what is written; undefined = as the computer does.
let clock12;
const setClock = value => { clock12 = value; };

const sameDay = (a, b) => a.toDateString() === b.toDateString();

function groupOf(item, now) {
  if (item.done) return 'done';
  if (!item.due) return 'nodate';
  const due = new Date(item.at ?? item.due);                   // the time of the thing; its reminder may come earlier
  return due <= now ? 'overdue' : sameDay(due, now) ? 'today' : 'upcoming';
}

// "In 25 min", "Today 14:00", "Tomorrow 9:00", "Yesterday 9:00", "15 Jan 9:00" (with the year when it is another one).
function dueText(iso, now) {
  const due = new Date(iso);
  const minutes = Math.ceil((due - now) / 60000);
  if (minutes > 0 && minutes < 60) return `In ${minutes} min`;
  const time = due.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: clock12 });
  const near = [[0, 'Today'], [1, 'Tomorrow'], [-1, 'Yesterday']]
    .find(([days]) => sameDay(due, new Date(now.getFullYear(), now.getMonth(), now.getDate() + days)));
  const day = near ? near[1] : due.toLocaleDateString([], { day: 'numeric', month: 'short', year: due.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  return `${day} ${time}`;
}

const REPEAT_LABELS = { daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' };

// A date as people write it in a field: 2030-03-04, 04/03/2030 (day before month) or 4 Mar 2030. undefined when it is not one.
function parseDay(text) {
  const value = String(text ?? '').trim();
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  let parts, match;
  if ((match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value))) parts = [match[1], match[2], match[3]];
  else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(value))) parts = [match[3], match[2], match[1]];
  else if ((match = /^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{4})$/i.exec(value))) parts = [match[3], months.indexOf(match[2].toLowerCase()) + 1, match[1]];
  else return undefined;
  const [year, month, day] = parts.map(Number);
  const date = new Date(year, month - 1, day);
  return month >= 1 && date.getMonth() === month - 1 && date.getDate() === day ? date : undefined;
}

// When to be reminded of something that expires: three months before, or tomorrow when that has passed.
function beforeExpiry(expiry, now) {
  const early = new Date(expiry.getFullYear(), expiry.getMonth() - 3, expiry.getDate(), MORNING);
  return early > now ? early : new Date(dueFor('tomorrow', now));
}

// ---- the date and time picker, and "alert me before"
const to24 = (hour, pm) => (hour % 12) + (pm ? 12 : 0);

// The days of a month as weeks, Monday first; null where the week has no day of this month.
function monthWeeks(year, month) {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const length = new Date(year, month + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length }, (_, i) => new Date(year, month, i + 1))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

// When to remind and, if that is earlier than the thing itself, the time of the thing.
function leadTimes(when, minutes) {
  return { due: new Date(when.getTime() - minutes * 60000).toISOString(), at: minutes ? when.toISOString() : null };
}

function leadText(minutes) {
  const [size, word] = [[10080, 'week'], [1440, 'day'], [60, 'hour']].find(([length]) => minutes % length === 0) ?? [1, 'min'];
  const count = minutes / size;
  return `${count} ${word}${count > 1 && word !== 'min' ? 's' : ''} before`;
}

// Where the picker starts: today at the next full hour (the last minute of today when that would be tomorrow).
function nextHour(now) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
  return next.getDate() === now.getDate() ? next : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59);
}

// The small reminder window: just big enough for its card (chrome = the height of its title bar), at the bottom right.
function reminderWindowSize(content, chrome, screen) {
  const width = 400;
  const height = Math.min(Math.ceil(content + chrome), Math.round(screen.availHeight * 0.7));
  return { width, height, left: screen.availWidth - width - 12, top: screen.availHeight - height - 12 };
}

// What Quit would cost: the reminders still to come, which cannot ring while the program is stopped. null when there are none.
function quitText(items, now, name) {
  const coming = items.filter(item => !item.done && item.due && new Date(item.due) > now).map(item => item.due).sort();
  if (!coming.length) return null;
  const what = coming.length === 1 ? '1 reminder is still to come' : `${coming.length} reminders are still to come`;
  return `${what} (next: ${dueText(coming[0], now)}). They will not ring while ${name} is stopped.`;
}
