// Procedural geometry: every part of the machines is built from these few shapes.
const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, t) => a.map((x, i) => x + (b[i] - x) * t),
};
const MAT = { paint: 0, smooth: 1, glass: 2, level: 3, stamp: 5, hot: 6, lamp: 7, screen: 8, drive: 9 };
const FLOW = { single: 0.05, batch: 0.3, reply: 0.55, lookup: 0.8, query: 0.97 }; // stored in the glass pipe's v channel
const STRIDE = 19;
const TAU = Math.PI * 2;

class Mesh {
  constructor() {
    this.v = []; this.i = []; this.obj = 0; this.n = 0;
    this.s = { asm: 0, to: -1, off: [0, 0, 0], mat: 0, tone: 1, lw: 1, org: [0, 0, 0] };
  }
  // Set defaults (assembly, explode offset...) for everything built inside fn.
  with(s, fn) { const old = this.s; this.s = { ...old, ...s }; fn(); this.s = old; }
  part(o) {
    if (!o.same) this.obj = (this.obj + 1) % 65000;
    return { ...this.s, ...o };
  }
  vert(q, p, n, u = 0, v = 0, w = 0) {
    const to = q.to < 0 ? q.asm : q.to;
    this.v.push(p[0] + q.org[0], p[1] + q.org[1], p[2] + q.org[2], n[0], n[1], n[2], u, v, q.off[0], q.off[1], q.off[2], q.asm, to, w, this.obj, q.mat, q.tone, q.lw, 0);
    return this.n++;
  }
  // An axis frame: Y runs along dir.
  frame(o) {
    const at = o.at || [0, 0, 0], Y = V.norm(o.dir || [0, 1, 0]);
    let X = Math.abs(Y[1]) > 0.99 ? [1, 0, 0] : V.norm(V.cross([0, 1, 0], Y));
    let Z = V.cross(X, Y);
    if (o.spin) { const c = Math.cos(o.spin), s = Math.sin(o.spin), X0 = X, Z0 = Z; X = V.add(V.mul(X0, c), V.mul(Z0, -s)); Z = V.add(V.mul(X0, s), V.mul(Z0, c)); }
    const r = (x, y, z) => [X[0] * x + Y[0] * y + Z[0] * z, X[1] * x + Y[1] * y + Z[1] * z, X[2] * x + Y[2] * y + Z[2] * z];
    return { p: (x, y, z) => V.add(at, r(x, y, z)), n: r };
  }
  // Surface of revolution. prof = [[radius, height], ...]; angle 0 faces +Z.
  lathe(prof, o = {}) {
    const q = this.part(o), f = this.frame(o), seg = o.seg || 48, a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU;
    const segN = [];
    for (let k = 0; k < prof.length - 1; k++) {
      const dr = prof[k + 1][0] - prof[k][0], dy = prof[k + 1][1] - prof[k][1], l = Math.hypot(dr, dy) || 1;
      segN.push([dy / l, -dr / l]);
    }
    const near = (a, b) => a && b && a[0] * b[0] + a[1] * b[1] > (o.sharp ?? 0.8);
    const avg = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
    for (let k = 0; k < segN.length; k++) {
      const nA = near(segN[k - 1], segN[k]) ? avg(segN[k - 1], segN[k]) : segN[k];
      const nB = near(segN[k], segN[k + 1]) ? avg(segN[k], segN[k + 1]) : segN[k];
      const base = this.n;
      for (let j = 0; j <= seg; j++) {
        const a = a0 + (a1 - a0) * j / seg, s = Math.sin(a), c = Math.cos(a);
        for (const [pt, nn] of [[prof[k], nA], [prof[k + 1], nB]]) {
          const vv = o.v != null ? o.v : o.level ? (pt[1] - o.level[0]) / (o.level[1] - o.level[0]) : 0;
          this.vert(q, f.p(pt[0] * s, pt[1], pt[0] * c), f.n(nn[0] * s, nn[1], nn[0] * c), 0, vv);
        }
      }
      for (let j = 0; j < seg; j++) { const b = base + j * 2; this.i.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
  }
  // Rounded, chamfered box. at = centre of the base.
  box(w, h, d, o = {}) {
    const q = this.part(o), f = this.frame({ ...o, spin: o.ry }), r = Math.min(o.r ?? 0.06, w / 2, d / 2), c = Math.min(o.ch ?? 0.035, h / 3, r);
    const ring = inset => {
      const out = [], x = w / 2 - r, z = d / 2 - r, R = r - inset;
      [[x, z, 0], [x, -z, 1], [-x, -z, 2], [-x, z, 3]].forEach(([cx, cz, k]) => {
        for (let j = 0; j <= 3; j++) { const a = (k + j / 3) * Math.PI / 2, s = Math.sin(a), co = Math.cos(a); out.push([cx + R * s, cz + R * co, s, co]); }
      });
      return out;
    };
    const A = ring(0), B = ring(c), N = A.length;
    const strip = (P, y0, Q, y1, ny) => {
      const base = this.n, h1 = Math.sqrt(1 - ny * ny);
      for (let j = 0; j <= N; j++) {
        const a = P[j % N], b = Q[j % N], n = f.n(a[2] * h1, ny, a[3] * h1);
        this.vert(q, f.p(a[0], y0, a[1]), n, 0, o.v || 0); this.vert(q, f.p(b[0], y1, b[1]), n, 0, o.v || 0);
      }
      for (let j = 0; j < N; j++) { const b = base + j * 2; this.i.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    };
    strip(B, 0, A, c, -0.7); strip(A, c, A, h - c, 0); strip(A, h - c, B, h, 0.7);
    for (const [y, ny] of [[0, -1], [h, 1]]) {
      const base = this.n; B.forEach(p => this.vert(q, f.p(p[0], y, p[1]), f.n(0, ny, 0), 0, o.v || 0));
      for (let j = 1; j < N - 1; j++) this.i.push(base, base + j, base + j + 1);
    }
  }
  // Round the corners of a polyline.
  route(pts, bend) {
    const out = [pts[0]];
    for (let k = 1; k < pts.length - 1; k++) {
      const a = pts[k - 1], b = pts[k], c = pts[k + 1], la = V.len(V.sub(a, b)), lc = V.len(V.sub(c, b)), t = Math.min(bend, la * 0.49, lc * 0.49);
      const p = V.mix(b, a, t / la), q = V.mix(b, c, t / lc);
      for (let j = 0; j <= 8; j++) { const s = j / 8; out.push(V.mix(V.mix(p, b, s), V.mix(b, q, s), s)); }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  // Tube along a path. With `to`, one end follows another assembly, so pipes stretch when the machine opens.
  tube(path, r, o = {}) {
    const q = this.part({ mat: MAT.smooth, ...o }), seg = o.seg || (r < 0.05 ? 5 : r < 0.12 ? 10 : 18), N = path.length;
    const lens = [0]; for (let k = 1; k < N; k++) lens.push(lens[k - 1] + V.len(V.sub(path[k], path[k - 1])));
    const total = lens[N - 1]; let ref = null; const base = this.n;
    for (let k = 0; k < N; k++) {
      const T = V.norm(V.sub(path[Math.min(k + 1, N - 1)], path[Math.max(k - 1, 0)]));
      if (!ref) ref = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const S = V.norm(V.cross(T, ref)), U = V.cross(S, T); ref = U;
      for (let j = 0; j <= seg; j++) {
        const a = j / seg * TAU, n = V.add(V.mul(S, Math.cos(a)), V.mul(U, Math.sin(a)));
        this.vert(q, V.add(path[k], V.mul(n, r)), n, (o.u0 || 0) + lens[k], o.flow || 0, q.to < 0 ? 0 : lens[k] / total);
      }
    }
    for (let k = 0; k < N - 1; k++) for (let j = 0; j < seg; j++) { const b = base + k * (seg + 1) + j, c = b + seg + 1; this.i.push(b, c, b + 1, b + 1, c, c + 1); }
    return total;
  }
  // Flat stamped decal, lying just above a surface. n = facing, up = up direction.
  plate(at, n, up, w, h, uv, o = {}) {
    const q = this.part({ mat: MAT.stamp, same: true, ...o }), N = V.norm(n), R = V.norm(V.cross(up, N)), U = V.cross(N, R), b = this.n;
    const c = V.add(at, V.mul(N, o.lift ?? .012));
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => this.vert(q, V.add(c, V.add(V.mul(R, x * w / 2), V.mul(U, y * h / 2))), N, uv[0] + uv[2] * (x + 1) / 2, uv[1] + uv[3] * (1 - y) / 2));
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  data() { return { v: new Float32Array(this.v), i: new Uint32Array(this.i) }; }
}

// Logos, names and screen text live on one texture of 16 x 16 cells.
const ATLAS = { uv: {} };
function makeAtlas(nodes, icon) {
  const S = 2048, C = S / 16, cv = document.createElement('canvas'), uv = {}, g = cv.getContext('2d'); cv.width = cv.height = S;
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.fillStyle = '#fff'; g.textBaseline = 'middle';
  const cell = (name, x, y, w, h) => { uv[name] = [x / 16, y / 16, w / 16, h / 16]; };
  // Rows 0 to 3: logos, two cells each way.
  [...new Set(nodes.map(n => n.service))].filter(icon).forEach((name, k) => {
    const x = k % 8 * 2, y = (k >> 3) * 2; cell(name, x, y, 2, 2); g.save(); g.translate(x * C + 8, y * C + 8); g.scale((2 * C - 16) / 64, (2 * C - 16) / 64);
    icon(name).forEach(p => g.fill(new Path2D(p.getAttribute('d')), p.getAttribute('fill-rule') || 'nonzero')); g.restore();
  });
  // Rows 4 to 7: names, four cells wide.
  ['GZIP', ...new Set(nodes.filter(n => !MACHINES[n.service]).map(n => n.name))].slice(0, 16).forEach((text, k) => {
    const x = k % 4 * 4, y = 4 + (k >> 2), font = px => `700 ${px}px "DIN Alternate","Bahnschrift","Roboto Condensed",sans-serif`;     g.font = font(100); g.font = font(Math.min(104, 100 * (4 * C - 20) / g.measureText(text).width)); g.fillText(text, x * C + 10, (y + .52) * C); cell('=' + text, x, y, (g.measureText(text).width + 20) / C, 1);
  });
  // Rows 8 to 13: screens, four cells wide and three high.
  nodes.filter(n => n.screen).slice(0, 8).forEach((n, k) => {
    const x = k % 4 * 4, y = 8 + (k >> 2) * 3, L = n.screen, px = Math.min(112, 440 / (.602 * Math.max(...L.map(t => t.length))), 320 / (1.34 * L.length)); cell('#' + n.id, x, y, 4, 3);
    g.font = `700 ${px}px ui-monospace,Menlo,Consolas,monospace`; L.forEach((t, i) => g.fillText(t, x * C + 36, y * C + 1.5 * C + (i - (L.length - 1) / 2) * px * 1.34));
  });
  ATLAS.cv = cv; ATLAS.uv = uv;
}
