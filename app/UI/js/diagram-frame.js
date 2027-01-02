// MyHandyBox
// Developed by Aseem Sharma
//
// Runs inside the isolated diagram frame (diagram-frame.html), beside the person's Mermaid library: it gets a diagram's text from
// the page that holds the frame and gives back an SVG drawing. Nothing else goes in or out (markdown.js is the other side).

(() => {
  const say = message => parent.postMessage(message, '*');           // '*': the frame has no origin, and the drawing holds only the text
  if (!window.mermaid) { say({ type: 'missing' }); return; }

  async function draw({ id, code, dark }) {
    try {
      window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'default', htmlLabels: false, flowchart: { htmlLabels: false } });
      const { svg } = await window.mermaid.render(`diagram${id}`, code);
      const drawing = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg');
      const box = (drawing.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number);
      if (box.length === 4) {                                         // as a picture it needs a size of its own
        drawing.setAttribute('width', Math.ceil(box[2]));
        drawing.setAttribute('height', Math.ceil(box[3]));
      }
      say({ id, svg: new XMLSerializer().serializeToString(drawing) });
    } catch (error) { say({ id, error: String(error?.message ?? error) }); }
  }

  let queue = Promise.resolve();                                      // one drawing at a time
  window.addEventListener('message', event => { if (event.source === parent) queue = queue.then(() => draw(event.data)); });
  say({ type: 'ready' });
})();
