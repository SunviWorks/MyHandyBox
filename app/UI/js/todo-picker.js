// MyHandyBox - developed by Aseem Sharma
// Our own date and time picker (the browser's cannot be styled, has no OK and follows the computer's clock style) and the
// "Remind me" chooser built on it: the chips, the picker, how long before to alert, and how it repeats.
// Loaded before common.js: only definitions here; they use common.js (h, aria) when a page calls them.

const TIME_CHOICES = [['', 'No reminder'], ['30m', 'In 30 min'], ['2h', 'In 2 hours'], ['tomorrow', 'Tomorrow 9:00'], ['week', 'Next week'], ['pick', 'Pick date and time']];
const LEADS = [0, 5, 10, 15, 30, 60, 1440, 10080];
const CLOCK_KEY = PRODUCT.key('clock');
if (['12', '24'].includes(localStorage.getItem(CLOCK_KEY))) setClock(localStorage.getItem(CLOCK_KEY) === '12');

const uses12Hours = () => (localStorage.getItem(CLOCK_KEY) ?? (new Intl.DateTimeFormat([], { hour: 'numeric' }).resolvedOptions().hour12 ? '12' : '24')) === '12';
const pad2 = number => String(number).padStart(2, '0');
const localStamp = date => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;

// A boxed month and time, part of the form: there is nothing to confirm, what it shows is what gets saved.
function dateTimePicker(initial, onChange) {
  let value = new Date(initial);
  let shown = new Date(value.getFullYear(), value.getMonth(), 1);
  const title = h('strong', { class: 'dt-title' });
  aria(title, { live: 'polite' });
  const previous = iconButton('‹', 'Previous month', () => turn(-1));
  const next = iconButton('›', 'Next month', () => turn(1));
  const grid = h('div', { class: 'dt-grid', role: 'group' });
  aria(grid, { label: 'Day' });
  const time = h('div', { class: 'dt-time' });
  const warning = h('p', { class: 'muted small dt-warning', hidden: true }, 'That time has passed: you would be reminded at once.');
  const panel = h('div', { class: 'dt-picker', role: 'group' }, h('div', { class: 'dt-cal' }, h('div', { class: 'dt-head' }, previous, title, next), grid),
    h('div', { class: 'dt-side' }, time, warning));
  aria(panel, { label: 'Date and time' });

  function set(date) {
    value = date;
    draw();
    onChange();
  }
  function turn(months) {
    shown = new Date(shown.getFullYear(), shown.getMonth() + months, 1);
    drawMonth();
  }
  function choose(day, focus) {
    shown = new Date(day.getFullYear(), day.getMonth(), 1);
    set(new Date(day.getFullYear(), day.getMonth(), day.getDate(), value.getHours(), value.getMinutes()));
    if (focus) grid.querySelector('[aria-pressed="true"]')?.focus();
  }
  function drawMonth() {
    const today = new Date(new Date().toDateString());
    title.textContent = shown.toLocaleDateString([], { month: 'long', year: 'numeric' });
    previous.disabled = shown <= today;
    const days = monthWeeks(shown.getFullYear(), shown.getMonth()).flat().map(day => {
      if (!day) return h('span', {});
      const chosen = day.toDateString() === value.toDateString();
      const button = h('button', { type: 'button', class: `dt-day${chosen ? ' on' : ''}${day.getTime() === today.getTime() ? ' today' : ''}`, disabled: day < today, onclick: () => choose(day) }, String(day.getDate()));
      aria(button, { label: day.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }), pressed: chosen });
      return button;
    });
    grid.replaceChildren(...['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(name => h('span', { class: 'dt-weekday' }, name)), ...days);
  }
  grid.addEventListener('keydown', event => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!step) return;
    event.preventDefault();
    const day = new Date(value.getFullYear(), value.getMonth(), value.getDate() + step);
    if (day >= new Date(new Date().toDateString())) choose(day, true);
  });
  function drawTime() {
    const short = uses12Hours();
    const select = (label, options, current) => {
      const box = h('select', {}, options.map(([key, text]) => h('option', { value: key }, text)));
      box.value = current;
      aria(box, { label });
      return box;
    };
    const hours = short ? Array.from({ length: 12 }, (_, i) => [String(i + 1), String(i + 1)]) : Array.from({ length: 24 }, (_, i) => [String(i), pad2(i)]);
    const hour = select('Hour', hours, String(short ? value.getHours() % 12 || 12 : value.getHours()));
    const minute = select('Minute', Array.from({ length: 60 }, (_, i) => [String(i), pad2(i)]), String(value.getMinutes()));
    const half = short ? select('AM or PM', [['am', 'AM'], ['pm', 'PM']], value.getHours() < 12 ? 'am' : 'pm') : null;
    const apply = () => {
      const next = new Date(value);
      next.setHours(half ? to24(Number(hour.value), half.value === 'pm') : Number(hour.value), Number(minute.value), 0, 0);
      value = next;
      mark();
      onChange();
    };
    [hour, minute, half].forEach(box => box?.addEventListener('change', apply));
    const mode = (twelve, label) => {
      const button = h('button', { type: 'button', class: `chip${short === twelve ? ' on' : ''}`, onclick: () => {
        localStorage.setItem(CLOCK_KEY, twelve ? '12' : '24');
        setClock(twelve);
        set(value);
      } }, label);
      aria(button, { pressed: short === twelve });
      return button;
    };
    time.replaceChildren(h('span', { class: 'muted small' }, 'Time'), h('div', { class: 'dt-clock' }, hour, ':', minute, ...(half ? [half] : [])), h('div', { class: 'dt-mode' }, mode(true, '12-hour'), mode(false, '24-hour')));
  }
  function mark() {                                             // what follows from the value
    panel.dataset.value = localStamp(value);
    warning.hidden = value > new Date();
  }
  function draw() { drawMonth(); drawTime(); mark(); }
  function open() {
    shown = new Date(value.getFullYear(), value.getMonth(), 1);
    draw();
    panel.scrollIntoView?.({ block: 'nearest' });
  }
  draw();
  return { element: h('div', { class: 'dt-box' }, panel), open, value: () => value, reset: date => { value = new Date(date); draw(); } };
}

// The "Remind me" part of a form. times() is { due, at } ('' and null for no reminder).
// kept is the item being edited or copied; picked is a date and time to start with (local, like 2030-03-04T09:00).
function timeChooser({ kept, repeat = '', picked, onChange = () => {} } = {}) {
  const current = kept?.due ? kept.at ?? kept.due : '';
  const choices = current ? [['keep', `Keep: ${dueText(current, new Date())}`], ...TIME_CHOICES] : TIME_CHOICES;
  const startWith = () => new Date(picked || current || nextHour(new Date()));
  let chosen = picked !== undefined ? 'pick' : choices[0][0];
  const startLead = current ? kept.lead ?? 0 : 0;
  const picker = dateTimePicker(startWith(), () => said());
  const lead = h('select', { class: 'lead-choice' }, [...new Set([...LEADS, startLead])].map(minutes => h('option', { value: String(minutes) }, minutes ? leadText(minutes) : 'At that time')));
  lead.value = String(startLead);
  const often = h('select', { class: 'repeat-choice' }, h('option', { value: '' }, 'Does not repeat'), Object.entries(REPEAT_LABELS).map(([value, label]) => h('option', { value }, label)));
  often.value = repeat;
  const leadLine = h('label', { class: 'repeat-line muted small' }, 'Alert me:', lead);
  const oftenLine = h('label', { class: 'repeat-line muted small' }, 'Repeat:', often);
  const buttons = choices.map(([key, label]) => h('button', { type: 'button', class: 'chip', onclick: () => { choose(key); if (key === 'pick') picker.open(); } }, label));
  const hasLead = () => ['keep', 'pick', 'tomorrow', 'week'].includes(chosen);      // "in 30 minutes" has nothing to be early for
  function choose(key) {
    chosen = key;
    buttons.forEach((button, i) => { button.classList.toggle('on', choices[i][0] === key); aria(button, { pressed: choices[i][0] === key }); });
    picker.element.hidden = key !== 'pick';
    leadLine.hidden = !hasLead();
    oftenLine.hidden = key === '';
    said();
  }
  function times() {
    if (chosen === '') return { due: '', at: null };
    const minutes = hasLead() ? Number(lead.value) : 0;
    if (chosen === 'keep' && minutes === startLead) return { due: kept.due, at: kept.at ?? null };      // a snoozed one stays as it is
    const when = chosen === 'keep' ? current : chosen === 'pick' ? picker.value() : dueFor(chosen, new Date());
    return leadTimes(new Date(when), minutes);
  }
  function said() { onChange(); }
  function summary() {
    if (chosen === '') return 'No reminder';
    const { due, at } = times();
    return `Reminder: ${dueText(at ?? due, new Date())}${at ? `, ${leadText(Number(lead.value))}` : ''}`;
  }
  lead.addEventListener('change', said);
  const group = h('div', { class: 'time-chips', role: 'group' }, buttons);
  aria(group, { label: 'Remind me' });
  const element = h('div', { class: 'time-chooser' }, h('span', { class: 'muted small' }, 'Remind me:'), group, picker.element, h('div', { class: 'chooser-lines' }, leadLine, oftenLine));
  choose(chosen);
  return {
    element, times, summary,
    chosen: () => chosen !== '',
    repeat: () => (chosen === '' ? '' : often.value),
    reset: () => { often.value = ''; lead.value = '0'; picker.reset(startWith()); choose(choices[0][0]); },
  };
}
