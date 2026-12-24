// The picture on Home: one machine from the diagrams comes apart and fills with events, once, then stays still.
try {
  const fig = document.querySelector('.hero'), cv = fig.querySelector('canvas'), node = { id: 'hero', service: 'firehose' }, OPEN = 1.6, END = 5;
  makeAtlas([node], () => fig.querySelectorAll('.logo path'));
  const mesh = new Mesh(), eng = new Engine(cv), [w, d] = size(node), col = Object.fromEntries(['paper', 'body', 'shade', 'line', 'red'].map(k => [k, colour(k)])), pts = [];
  place(mesh, node, 0, [0, 0, 0]); eng.load(mesh);
  for (let i = 0; i < mesh.v.length; i += STRIDE) pts.push([0, 1, 2].map(c => mesh.v[i + c] + mesh.v[i + 8 + c])); // every point of the open machine
  let start, W, H;
  const draw = t => {
    const open = ease(.2, OPEN, t), fill = .72 * ease(OPEN - .4, END, t);
    if (open !== eng.A[3] || t === 0 || t >= END) { eng.A[3] = open; eng.drawMachine(V.norm([-.45, .85, .55])); }
    eng.drawFrame({ time: 0, fill, driveOn: 1, dark: 1, ghost: 0, sel: -9, bank: -9, slabs: [0, 0, w, d], ...col, fireP: [0, 2.1, 2.6, .12 + .88 * fill] });
  };
  const tick = now => { start ??= now; const t = Math.min(END, (now - start) / 1000); if (!fig.hidden) draw(t); if (t < END) requestAnimationFrame(tick); };
  new ResizeObserver(() => {
    W = cv.clientWidth; H = cv.clientHeight; if (!W || !H) return; eng.resize(W, H);
    const c = frame(pts, W / 2, H / 2, { l: 6, r: W / 2 - 22, t: 6, b: H / 2 - 34 }); // half size, because frame() stops at the scale of a whole diagram; room on the right and below for the shadow
    eng.camera({ fov: FOV, az: AZ, el: EL, at: c.at, span: c.span, sx: c.sx, sy: c.sy, reach: c.reach });
    if (start === undefined) { draw(reduce.matches ? END : 0); start = reduce.matches ? -1e9 : undefined; requestAnimationFrame(tick); } else { eng.A[3] = -1; draw(Math.min(END, (performance.now() - start) / 1000)); }
  }).observe(cv);
  cv.addEventListener('webglcontextlost', () => { fig.hidden = true; });
} catch (e) { console.warn(e); document.querySelector('.hero').hidden = true; } // no WebGL: the words stand alone
