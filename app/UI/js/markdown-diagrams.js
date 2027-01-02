// MyHandyBox - developed by Aseem Sharma
// The page's side of Mermaid diagrams: what markdown.js shows for a ```mermaid block. Needs common.js (for h and reportProblem).
//
// The drawing library is a file of the person's own, so it runs alone in a sandboxed frame (diagram-frame.html, whose script is
// diagram-frame.js) that cannot reach the page or the app, and whose requests the browser blocks (see Diagrams.cs for what a
// policy does not cover). The frame gets a diagram's text and gives back an SVG, shown as a picture like any other.
//
// One diagram is drawn at a time. Each has its own time limit (sent all at once, the last ones of a long note would run out of it
// while they wait), the first one shows early, and those on the screen go before those of a text that is no longer shown. The same
// diagram asked for twice is drawn once. A drawing has the colours of its theme: when the theme changes, those on the page are drawn
// again, and the old picture stays until the new one is there.
//
// diagram(code, source, lightPage)  the element for one diagram: its text (`source`) until it is drawn
// diagramsDrawn()                   resolves when nothing is waiting to be drawn
const DIAGRAM_FRAME_MS = 10000;         // how long the frame may take to say it is there
const DIAGRAM_DRAW_MS = 15000;          // and one drawing
const DIAGRAMS_KEPT = 200;              // drawings remembered; the one used longest ago is forgotten first
const diagramDrawings = new Map();      // what came of a drawing: { url } or { mistake }, so the same text is there at once
const diagramQueue = new Map();         // asked for and not drawn yet: key -> { code, dark, boxes }
const diagramAsked = new WeakMap();     // what a box on the page asked for last: { code, dark }
let diagramFrame = null;                // the one frame of this page: a promise of { frame, drop } or { problem }
let diagramHeard = null;                // takes what the frame says about the drawing going on
let diagramNumber = 0;
let diagramsDrawing = null;             // the work going through the queue, while there is any

function openDiagramFrame() {
  return diagramFrame ??= new Promise(resolve => {
    const frame = h('iframe', { class: 'diagram-frame', title: 'Diagram drawing', tabindex: '-1', 'aria-hidden': 'true' });
    frame.setAttribute('sandbox', 'allow-scripts');
    let gone = false;
    const drop = () => {                                         // taken away, so the next diagram gets a fresh one
      if (gone) return;                                          // once only: a newer frame may be in use by now
      gone = true;
      clearTimeout(silent);
      window.removeEventListener('message', hear);
      frame.remove();
      diagramFrame = null;
      diagramHeard?.({ stopped: true });                         // what it was drawing will not come
    };
    const close = problem => { drop(); resolve({ problem }); };  // not usable at all
    const hear = event => {
      if (event.source !== frame.contentWindow) return;
      const said = event.data ?? {};
      if (said.type === 'ready') { clearTimeout(silent); resolve({ frame, drop }); }
      else if (said.type === 'missing') close('missing');
      else if (said.id === diagramNumber) diagramHeard?.(said);
    };
    const silent = setTimeout(() => { reportProblem(`Diagrams: the drawing frame did not answer within ${DIAGRAM_FRAME_MS / 1000} seconds`); close('silent'); }, DIAGRAM_FRAME_MS);
    window.addEventListener('message', hear);
    let loads = 0;                                               // a second load: something in it sent the frame elsewhere
    frame.addEventListener('load', () => { if (++loads > 1) { reportProblem('Diagrams: the drawing frame was loaded again and is replaced'); drop(); } });
    frame.src = '/diagram-frame.html';
    document.body.append(frame);
  });
}

// One drawing: { url }, { mistake } (in the diagram itself), { failed } (this time only) or { problem } (there is no frame to draw in).
// What is written to the log never holds the diagram's text.
async function drawDiagram({ code, dark }) {
  const { frame, drop, problem } = await openDiagramFrame();
  if (problem) return { problem };
  if (!frame.isConnected) { drop(); return drawDiagram({ code, dark }); }      // taken off the page by something else
  return new Promise(resolve => {
    const id = ++diagramNumber;
    let over = false;
    const end = outcome => { if (over) return; over = true; clearTimeout(late); diagramHeard = null; resolve(outcome); };
    const late = setTimeout(() => {                                             // the frame may be stuck, so it is not used again
      reportProblem(`Diagrams: a drawing took too long (${code.length} characters of text)`);
      end({ failed: 'The diagram took too long to draw.' });
      drop();
    }, DIAGRAM_DRAW_MS);
    diagramHeard = said => end(said.stopped ? { failed: 'The drawing frame stopped, so the diagram stays as text.' }
      : typeof said.svg === 'string' ? { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(said.svg) }
        : { mistake: String(said.error).split('\n')[0].slice(0, 300) });
    frame.contentWindow.postMessage({ id, code, dark }, '*');                   // '*': a sandboxed frame has no origin to name
  });
}

function rememberDiagram(key, outcome) {
  diagramDrawings.delete(key);                                   // to the end: a Map forgets in the order things were put in
  diagramDrawings.set(key, outcome);
  if (diagramDrawings.size > DIAGRAMS_KEPT) diagramDrawings.delete(diagramDrawings.keys().next().value);
}

const diagramImage = url => h('img', { class: 'md-img', alt: 'diagram', src: url });

// `dark` is what this outcome was drawn for: one that comes late, after the theme has changed, is not shown.
// In a saved report (data-report) a diagram that cannot be drawn just stays as its text.
function showDiagram(box, { url, mistake, failed, problem }, dark) {
  if (diagramAsked.get(box).dark !== dark) return;
  if (url) box.replaceChildren(diagramImage(url));
  else if (box.dataset.report !== undefined || box.querySelector('img')) return;      // a picture in the old colours beats none
  else if (problem === 'missing') box.append(h('p', { class: 'muted small' }, 'To draw this diagram, add the Mermaid library, or turn it on, in ', h('a', { href: '/settings.html#diagram-settings', target: '_blank' }, 'Settings → Quick Notes → Flowcharts and charts'), '.'));
  else box.append(h('p', { class: 'error-text' }, mistake !== undefined ? `This diagram could not be drawn: ${mistake}` : failed ?? 'This browser did not run the drawing frame, so the diagram stays as text.'));
}

// The first one asked for that is on the screen; with none there, the first one asked for.
function nextDiagram() {
  for (const [key, job] of diagramQueue) if (job.boxes.some(box => box.isConnected)) return [key, job];
  return diagramQueue.entries().next().value;
}

async function drawQueuedDiagrams() {
  try {
    while (diagramQueue.size) {
      const [key, job] = nextDiagram();
      const outcome = await drawDiagram(job);
      if (outcome.url || outcome.mistake !== undefined) rememberDiagram(key, outcome);
      // with no frame to draw in, everything waiting would learn the same, one after another
      for (const each of outcome.problem ? [...diagramQueue.keys()] : [key]) {
        for (const box of diagramQueue.get(each).boxes) showDiagram(box, outcome, diagramQueue.get(each).dark);
        diagramQueue.delete(each);
      }
    }
  } finally { diagramsDrawing = null; }
}

// Resolves when nothing is waiting to be drawn (a saved report waits for its pictures).
function diagramsDrawn() {
  return diagramsDrawing ??= diagramQueue.size ? drawQueuedDiagrams() : null;
}

// Light text means a dark page, whatever the theme is called.
function isDarkPage() {
  const [r = 0, g = 0, b = 0] = (getComputedStyle(document.body).color.match(/\d+/g) ?? []).map(Number);
  return r + g + b > 382;
}

// `lightPage`: drawn for a light page whatever the theme, and for a file of its own (a saved report).
function diagram(code, source, lightPage = false) {
  const box = h('div', { class: 'md-diagram' }, source);
  if (lightPage) box.dataset.report = '';
  askForDiagram(box, code, !lightPage && isDarkPage());
  return box;
}

// Puts the drawing of `code` into the box: at once when it is known, else when its turn comes.
function askForDiagram(box, code, dark) {
  diagramAsked.set(box, { code, dark });
  const key = `${dark}\n${code}`, known = diagramDrawings.get(key);
  if (known) { rememberDiagram(key, known); showDiagram(box, known, dark); return; }
  const waiting = diagramQueue.get(key);
  if (waiting) waiting.boxes.push(box);
  else diagramQueue.set(key, { code, dark, boxes: [box] });
  diagramsDrawn();
}

// The diagrams on the page are drawn again for the theme it has now. A box that says why there is no drawing is left as it is.
function redrawDiagrams() {
  const boxes = [...document.querySelectorAll('.md-diagram:not([data-report])')].filter(box => !box.querySelector(':scope > p'));
  if (!boxes.length) return;
  const dark = isDarkPage();
  for (const box of boxes) if (diagramAsked.get(box).dark !== dark) askForDiagram(box, diagramAsked.get(box).code, dark);
}

// The theme is on <html> (theme.js: the ☰ menu and other tabs); with "system" it is the computer's.
new MutationObserver(redrawDiagrams).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener('change', redrawDiagrams);
