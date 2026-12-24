// Runs the diagram on a project page: camera, animation clock, labels, opening a machine. Reads the design from the page.
const CYCLE = 12, FULL = 10.2, STILL_AT = 10.75, LAND = 2.6, BLOCK = 23; // the memory bank fills for FULL seconds, faster than in real life; its block lands LAND seconds later
const phone = matchMedia('(max-width: 899px), (max-aspect-ratio: 95/100)');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const along = (path, s) => { for (let k = 1; k < path.length; k++) { const l = V.len(V.sub(path[k], path[k - 1])); if (s <= l || k === path.length - 1) return V.mix(path[k - 1], path[k], s / l); s -= l; } };

class Stage {
  constructor(root, design) {
    const $ = s => root.querySelector(s); this.root = root; this.design = design; this.node = Object.fromEntries(design.nodes.map(n => [n.id, n])); this.asm = Object.fromEntries(design.nodes.map((n, i) => [n.id, i]));
    this.cv = $('canvas'); this.lead = $('.leads'); this.tags = $('.tags'); this.sheet = $('.sheet'); this.play = $('.play'); this.next = $('.next'); this.back = $('.back'); this.ask = document.getElementById('questions'); this.shut = $('.close');
    this.eng = new Engine(this.cv); this.cur = new Float32Array(96); this.sel = this.last = null; this.ghost = this.zoom = 0; this.visible = true; this.notes = []; this.slow = 16; this.frames = 0;
    const still = new URLSearchParams(location.search).get('still'); this.clock = still ? +still || 0 : reduce.matches ? STILL_AT : FULL - 2.2; this.running = !still && !reduce.matches; // ?still=SECONDS holds one moment, for screenshots
    this.colours(); this.labels(); this.arrange(); this.controls();
    new ResizeObserver(() => { this.size(); this.wake(); }).observe(this.cv);
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.wake(); }).observe(this.cv);
    document.addEventListener('visibilitychange', () => this.wake()); phone.addEventListener('change', () => { this.open(null); this.arrange(); this.wake(); });
    reduce.addEventListener('change', () => reduce.matches && this.run(false, STILL_AT));
    this.cv.addEventListener('webglcontextlost', () => { this.lost = true; this.root.classList.remove('open'); document.documentElement.classList.remove('js'); });
  }
  colours() { this.col = Object.fromEntries(['paper', 'body', 'shade', 'line', 'red'].map(k => [k, colour(k)])); }
  // Build the machines and cables for this kind of screen.
  arrange() {
    this.narrow = phone.matches; const D = this.design, plan = this.plan = layout(D, this.narrow), M = new Mesh(); this.root.classList.toggle('narrow', this.narrow);
    D.nodes.forEach(n => place(M, n, this.asm[n.id], plan.pos[n.id])); D.links.forEach((l, i) => cable(M, this.asm[l.from], plan.cables[i], l.kind));
    // shortcut: only the first Firehose sends out a block; give each its own once a design has two.
    const i = D.links.findIndex(l => l.kind === 'batch' && this.node[l.from].service === 'firehose'); this.bank = i < 0 ? null : { id: D.links[i].from, path: plan.cables[i], long: plan.cables[i].reduce((s, p, k, a) => k ? s + V.len(V.sub(p, a[k - 1])) : 0, 0) };
    if (this.bank) M.with({ asm: BLOCK }, () => M.box(.95, .72, .95, { at: [0, .22, 0], r: .07, mat: MAT.hot }));
    this.wires?.forEach(w => w.remove()); this.wires = plan.wires.map(([text, at]) => { const w = el('span', 'wire', text); w.at = at; this.tags.append(w); return w; });
    this.eng.load(M); this.slabs = D.nodes.flatMap(n => [plan.pos[n.id][0], plan.pos[n.id][2], size(n)[0], size(n)[1]]); this.size();
  }
  size() {
    const r = this.cv.getBoundingClientRect(); if (!r.width || this.lost) return; this.root.style.setProperty('--top', this.cv.offsetTop + 'px'); let H = r.height; const W = this.W = r.width, plan = this.plan, all = this.design.nodes.flatMap(n => corners(plan.pos[n.id], size(n))).concat(plan.cables.flat());
    if (this.narrow) {
      // The column sets its own height: as large as the width allows, with room for labels on the right.
      const box = plan.main.flatMap(id => corners(plan.pos[id], size(this.node[id]))), aside = plan.aside ? corners(plan.pos[plan.aside.id], size(plan.aside)).map(p => V.add(p, V.mul(SIDE, .5))) : [], label = 130, foot = this.plan.spot[plan.main.at(-1)] === 'below' ? 92 : 20;
      let tall = 1200, unit = W / 9; const fit = b => { this.cam = frame([...box, ...plan.cables.flat(), ...aside, ...box.map(p => V.add(p, V.mul(SIDE, label / unit)))], W, tall, { l: 12, r: W - 12, t: 12, b }); unit = tall / this.cam.span; };
      for (let k = 0; k < 6; k++) { fit(1e6); tall = Math.ceil(this.cam.tall + 12 + foot); }
      fit(tall - foot + 1); this.root.style.setProperty('--tall', tall + 'px'); H = this.cv.getBoundingClientRect().height;
    }
    this.H = H; this.eng.resize(W, H); this.dirty = true; this.settled = false; if (this.narrow) return this.draw();
    // Lower the top edge until no label leaves the drawing.
    const low = this.design.nodes.some(n => n.at[1] > 0);
    for (let k = 0; k < 12; k++) {
      this.cam = frame(all, W, H, { l: 24, r: W - 36, t: 120 + k * 12, b: H - (low ? 118 : 90) }); this.camera(); this.eng.A.set(this.cur); this.labelsAt();
      if (![...this.btn.values()].some(b => b.y < 60)) break;
    }
    this.draw();
  }
  camera() {
    const c = this.cam, z = this.zoom, W = this.W, H = this.H; let { at, span } = c;
    if (this.last) { const n = this.node[this.last], p = this.plan.pos[this.last], near = this.narrow ? Math.max(8, 11 * H / W) : Math.max(10.5, 12.5 * H / W); at = V.mix(at, [p[0], size(n)[2] * .62, p[2]], z); span += (near - span) * z; }
    this.eng.camera({ fov: FOV, az: AZ, el: EL, at, span, sx: c.sx * (1 - z), sy: c.sy * (1 - z), reach: c.reach }); this.ppu = H / span;
  }
  project(p) { const q = M4.pt(this.eng.VP, p); return [(q[0] * .5 + .5) * this.W, (.5 - q[1] * .5) * this.H]; }
  labels() {
    this.btn = new Map();
    for (const n of this.design.nodes) {
      const b = el('button', 'tag'), t = el('span', 't'); b.type = 'button'; if (n.number) b.append(el('span', 'n', n.number)); t.append(el('b', '', n.name), ' ', el('i', '', n.role)); b.append(t);
      b.addEventListener('click', () => this.open(n.id)); this.tags.append(b); this.btn.set(n.id, b);
    }
  }
  labelsAt() {
    for (const [id, b] of this.btn) {
      const p = this.plan.pos[id], s = size(this.node[id]), spot = this.plan.spot[id], w = b.w = b.offsetWidth, h = b.h = b.offsetHeight; b.dataset.spot = spot; let x, y;
      if (spot === 'right') { const a = corners(p, s).map(q => this.project(q)); x = Math.max(...a.map(q => q[0])) + 12; y = (Math.min(...a.map(q => q[1])) + Math.max(...a.map(q => q[1]))) / 2 - h / 2; }
      else { const up = spot === 'above', f = this.plan.front[id], c = [-1, 1].flatMap(i => [-1, 1].map(j => this.project(V.add(p, [i * s[0], up ? s[2] : 0, j > 0 && !up && f ? f - p[2] : j * s[1]])))), X = c.map(q => q[0]), Y = c.map(q => q[1]); x = (Math.min(...X) + Math.max(...X)) / 2 - w / 2; y = up ? Math.min(...Y) - h - 8 : Math.max(...Y) + 10; }
      b.x = Math.min(this.W - w - 8, Math.max(8, x)); b.y = y; b.style.transform = `translate(${b.x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }
    for (const w of this.wires) { const a = this.project(w.at); w.style.transform = `translate(${(a[0] - w.offsetWidth / 2).toFixed(1)}px,${(a[1] + 20).toFixed(1)}px)`; }
  }
  // Notes point at parts of the open machine. The phone layout leaves them out: the panel below says the same.
  annotate(id) {
    this.settled = false; this.root.classList.remove('settled'); this.notes.forEach(n => { n.remove(); n.line.remove(); }); this.notes = []; if (!id || this.narrow) return; const s = 'http://www.w3.org/2000/svg', n = this.node[id];
    const m = machine(n), small = n.size === 'small'; (small && m.smallNotes || m.notes).forEach((p, i) => { if (!n.notes?.[i]) return; const e = el('span', 'note', n.notes[i]), g = document.createElementNS(s, 'g'); g.append(document.createElementNS(s, 'path'), document.createElementNS(s, 'circle')); g.lastChild.setAttribute('r', 2.2); e.at = V.add(this.plan.pos[id], small ? V.mul(p, SMALL) : p); e.line = g; this.lead.append(g); this.tags.append(e); this.notes.push(e); });
  }
  // Put each note in the nearest empty spot, with a line that crosses as little as possible. Without a spot it stays hidden: the panel says the same.
  settle() {
    this.settled = true; this.root.classList.add('settled'); const at = this.eng.map(), busy = (x, y) => at(x, y) >= 0, right = this.W - 10, done = [], f = v => v.toFixed(1);
    for (const e of this.notes) {
      const [ax, ay] = this.project(e.at), w = e.offsetWidth, h = e.offsetHeight; let best, low = Infinity;
      for (let g = 0; g < 360; g += 15) for (let d = 36, over = 0, seen = 6; d < 400; d += 12) {
        const c = Math.cos(g * Math.PI / 180), s = Math.sin(g * Math.PI / 180), s1 = c < -.01 ? -1 : 1, tx = ax + c * d, ty = ay + s * d, x = s1 > 0 ? tx + 17 : tx - 17 - w, y = ty - h / 2;
        for (; seen < d; seen += 3) if (busy(ax + c * seen, ay + s * seen)) over += 3;
        const cost = d + over * 4; if (cost >= low) break;
        if (x < 10 || x + w > right || y < 64 || y + h > this.H - 10 || done.some(o => x < o.x + o.w + 12 && o.x < x + w + 12 && y < o.y + o.h + 12 && o.y < y + h + 12)) continue;
        let clear = true; for (let u = -10; clear && u <= w + 10; u += 5) for (let v = -8; v <= h + 8; v += 5) if (busy(x + u, y + v)) { clear = false; break; }
        if (clear) { low = cost; best = { x, y, w, h, tx, ty, s1 }; }
      }
      e.hidden = !best; e.line.style.display = best ? '' : 'none'; if (!best) continue; done.push(best);
      e.style.transform = `translate(${f(best.x)}px,${f(best.y)}px)`; e.style.textAlign = best.s1 < 0 ? 'right' : 'left'; e.line.firstChild.setAttribute('d', `M${f(ax)} ${f(ay)}L${f(best.tx)} ${f(best.ty)}h${best.s1 * 10}`); e.line.lastChild.setAttribute('cx', ax); e.line.lastChild.setAttribute('cy', ay);
    }
  }
  open(id) {
    const was = this.sel; if (id === was) return; this.sel = id; if (id) this.last = id; this.root.classList.toggle('open', !!id); this.shut.hidden = !id;
    const ids = this.design.nodes.map(n => n.id), at = ids.indexOf(id); this.end = at === ids.length - 1; this.next.textContent = !id ? 'Walk through' : !this.end ? 'Next' : this.ask ? 'Check yourself' : 'Start again'; this.back.hidden = !id; this.back.disabled = at < 1; // disabled, not hidden: the buttons must not move between steps
    if (id) {
      const n = this.node[id], s = this.sheet; s.querySelector('.count').textContent = `Part ${at + 1} of ${ids.length}`; s.querySelector('h2').textContent = n.name; s.querySelector('.role').textContent = n.role; s.querySelector('.say').textContent = n.text; s.scrollTop = 0;
      s.querySelector('dl').replaceChildren(...Object.entries(n.settings || {}).flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]));
    }
    this.annotate(id); if (this.narrow) { this.zoom = +!!id; if (!was !== !id) this.size(); }
    if (id) { if (!was || this.back.disabled) this.next.focus({ preventScroll: true }); if (!was && (this.narrow || this.root.getBoundingClientRect().top < -40)) this.root.scrollIntoView(); }
    else if (was) { const b = this.btn.get(was); b.focus({ preventScroll: true }); if (this.narrow) b.scrollIntoView({ block: 'center' }); }
    this.wake();
  }
  controls() {
    const ids = this.design.nodes.map(n => n.id); this.run(this.running); this.play.addEventListener('click', () => this.run(!this.running)); this.shut.addEventListener('click', () => this.open(null));
    this.next.addEventListener('click', () => { if (this.sel && this.end && this.ask) { this.open(null); this.ask.scrollIntoView(); this.ask.querySelector('summary').focus({ preventScroll: true }); } else this.open(ids[(ids.indexOf(this.sel) + 1) % ids.length]); });
    this.back.addEventListener('click', () => this.open(ids[ids.indexOf(this.sel) - 1]));
    document.querySelectorAll('[data-part]').forEach(a => a.addEventListener('click', e => { if (this.lost) return; e.preventDefault(); this.root.scrollIntoView(); this.open(a.dataset.part); }));
    this.root.addEventListener('keydown', e => { if (e.key === 'Escape') this.open(null); });
    const hit = e => { const r = this.cv.getBoundingClientRect(); return ids[this.eng.pick(e.clientX - r.left, e.clientY - r.top)]; };
    this.cv.addEventListener('click', e => { const id = hit(e); if (id) this.open(id); });
    this.cv.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || this.wait) return; this.wait = requestAnimationFrame(() => { this.wait = 0; const id = hit(e); this.cv.style.cursor = id ? 'pointer' : ''; this.point(id); }); });
    this.cv.addEventListener('pointerleave', () => this.point());
  }
  point(id) { this.btn.forEach((b, k) => b.classList.toggle('hot', k === id)); }
  run(on, at) { this.running = on; if (at != null) this.clock = at; this.play.textContent = on ? 'Pause' : 'Play'; this.wake(); }
  wake() { if (!this.raf && this.visible && !document.hidden && !this.lost) { this.then = 0; this.raf = requestAnimationFrame(t => this.tick(t)); } }
  tick(t) {
    this.raf = 0; const raw = this.then ? t - this.then : 0, dt = raw ? Math.min(.05, raw / 1000) : .016; this.then = t; if (this.running) this.clock += dt;
    // Drop resolution on slow machines.
    if (raw && raw < 400 && this.running) { this.slow = this.slow * .95 + raw * .05; if (++this.frames > 45 && this.slow > 26 && this.eng.quality > .5) { this.eng.quality *= .8; this.frames = 0; this.slow = 16; this.eng.resize(this.W, this.H); this.dirty = true; } }
    const snap = reduce.matches ? 1 : 1 - Math.exp(-dt * 7.5), to = (v, goal) => { const d = goal - v; if (Math.abs(d) < .002) return goal; this.dirty = true; return v + d * snap; };
    this.design.nodes.forEach((n, i) => this.cur[i * 4 + 3] = to(this.cur[i * 4 + 3], +(n.id === this.sel))); this.ghost = to(this.ghost, +!!this.sel); this.zoom = to(this.zoom, +!!this.sel);
    const moving = this.dirty; this.draw(); if ((this.running || moving) && this.visible && !document.hidden && !this.lost) this.raf = requestAnimationFrame(t => this.tick(t));
  }
  draw() {
    if (!this.cam) return; const p = ((this.clock % CYCLE) + CYCLE) % CYCLE, B = this.bank, fill = p < FULL ? p / FULL : 1 - ease(11, 11.9, p), c = this.cur, k = BLOCK * 4;
    if (B) { // the compressed block slides out of the bank, then along the cable
      const out = ease(FULL + .1, FULL + .5, p), at = p > FULL ? V.sub(along(B.path, .85), V.mul(V.norm(V.sub(B.path[1], B.path[0])), 1 - out)) : along(B.path, .85 + (B.long - .6) * ease(0, LAND, p)), q = p > FULL + .25 || p < LAND ? [at[0], 0, at[2]] : [0, -900, 0];
      if (q.some((v, i) => v !== c[k + i])) { c.set(q, k); this.dirty = true; }
    }
    if (this.dirty) { this.dirty = false; this.camera(); this.eng.A.set(c); this.eng.drawMachine(V.norm([-.45, .85, .55])); if (!this.sel) this.labelsAt(); }
    if (this.sel && !this.settled && this.zoom === 1 && c[this.asm[this.sel] * 4 + 3] === 1) this.settle();
    this.eng.drawFrame({ time: this.clock, fill, driveOn: B ? ease(LAND - .1, LAND + .2, p) : 1, dark: 1, ghost: this.ghost, sel: this.ghost > .01 ? this.asm[this.last] : -9, bank: B ? this.asm[B.id] : -9, slabs: this.slabs, ...this.col, fireP: B ? [...V.add(this.plan.pos[B.id], [0, 2.1, 2.6]), .12 + .88 * fill] : [0, 0, 0, 0] });
  }
}
try {
  const data = JSON.parse(document.getElementById('design').textContent), stage = document.getElementById('diagram');
  makeAtlas(data.nodes, name => document.querySelectorAll(`.parts [data-icon="${name}"] path`)); window.stage = new Stage(stage, data); stage.classList.add('ready');
} catch (e) { console.warn(e); document.documentElement.classList.remove('js'); } // no WebGL: the plain list of parts shows instead
