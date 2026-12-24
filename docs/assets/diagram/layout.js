// Works out where every machine stands and how every cable runs. Pure: takes the design, returns positions and paths.
const AZ = -.42, EL = .56, FOV = .17;
const DOWN = [Math.sin(AZ), 0, Math.cos(AZ)], SIDE = [Math.cos(AZ), 0, -Math.sin(AZ)]; // down and across the screen, along the floor
const HIDES = 1 / Math.tan(EL); // floor hidden behind a machine, per unit of its height
const quiet = kind => kind === 'trigger' || kind === 'lookup';

function layout(design, narrow) {
  const node = Object.fromEntries(design.nodes.map(n => [n.id, n]));
  return (narrow ? column : grid)(design, node);
}
// Which links leave or enter each side of a machine, spread out so that they do not share a hole.
function ports(uses, pos) {
  const at = new Map();
  for (const list of Object.values(Object.groupBy ? Object.groupBy(uses, u => u.id + u.side) : uses.reduce((o, u) => ((o[u.id + u.side] ??= []).push(u), o), {}))) {
    const w = list[0].half; list.sort((a, b) => a.sort - b.sort).forEach((u, i) => at.set(u.link + u.end, (i - (list.length - 1) / 2) * Math.min(.9, 1.5 * w / list.length)));
  }
  return (link, end) => at.get(link + end) || 0;
}
// Wide screens: the grid of the design, one row in front of the other.
function grid(design, node) {
  const N = design.nodes, L = design.links, pos = {}, col = n => n.at[0], row = n => n.at[1], cols = Math.max(...N.map(col)) + 1, rows = Math.max(...N.map(row)) + 1;
  const half = [], gap = Array(cols).fill(1.05); for (let c = 0; c < cols; c++) half[c] = Math.max(.6, ...N.filter(n => col(n) === c).map(n => size(n)[0]));
  const near = (a, b) => row(a) === row(b) && !N.some(n => row(n) === row(a) && (col(n) - col(a)) * (col(n) - col(b)) < 0);
  // Side by side when it can be; round the front for replies and longer links; otherwise from row to row.
  const pairs = new Set(), way = L.map(l => { const a = node[l.from], b = node[l.to], key = [l.from, l.to].sort().join(); if (row(a) !== row(b)) return row(a) < row(b) ? 'down' : 'up'; if (l.kind === 'reply' || !near(a, b) || pairs.has(key)) return 'front'; pairs.add(key); return 'side'; });
  L.forEach((l, i) => { const a = node[l.from], b = node[l.to]; if (way[i] !== 'side') return; const c = Math.min(col(a), col(b)); gap[c] = Math.max(gap[c], a.service === 'firehose' ? 2.2 : col(a) > col(b) ? 1.8 : 1.05); });
  const X = []; let x = 0; for (let c = 0; c < cols; c++) { x += half[c]; X[c] = x; x += half[c] + gap[c]; }
  N.forEach(n => pos[n.id] = [X[col(n)] - row(n) * 2.2, 0, 0]); // rows drift right on the screen, so pull each one back
  const uses = []; L.forEach((l, i) => { if (way[i] === 'side') return; for (const [end, me, other] of [['a', l.from, l.to], ['b', l.to, l.from]]) uses.push({ id: me, link: i, end, side: way[i] === 'front' || row(node[me]) < row(node[other]) ? 'front' : 'back', sort: pos[other][0], half: size(node[me])[0] }); });
  const port = ports(uses, pos), front = {}, lane = {}, corridor = {}, wires = [], z = {}, deep = [0];
  // Lanes in front of a row, and corridors between rows, measured from the middle of the upper row.
  L.forEach((l, i) => { if (way[i] !== 'front') return; const r = row(node[l.from]), k = lane[r] = (lane[r] ?? -1) + 1; z[i] = Math.max(...N.filter(n => row(n) === r && (col(n) - col(node[l.from])) * (col(n) - col(node[l.to])) <= 0).map(n => size(n)[1])) + 1.2 + k * .75; front[r] = Math.max(front[r] || 0, z[i]); });
  L.forEach((l, i) => { if (way[i] !== 'up' && way[i] !== 'down') return; const r = Math.max(row(node[l.from]), row(node[l.to])) - 1, k = corridor[r] = (corridor[r] ?? -1) + 1; z[i] = Math.max(r ? 9 : 4.1, (front[r] || 0) + .8) + k * .6; });
  // A cable coming down to a machine ends where the machine starts to hide it: on its top edge. The rows are far enough apart to show that, clear of the other machines.
  const back = n => machine(n).back || size(n)[1] + size(n)[2] * HIDES * DOWN[2] + .1; // how far behind its middle a machine hides the floor
  const lands = L.map((l, i) => {
    if (way[i] !== 'down') return; const a = node[l.from], b = node[l.to], w = size(b)[0], xa = pos[l.from][0] + port(i, 'a'), mid = pos[l.to][0] - size(b)[2] * HIDES * DOWN[0]; // the view comes from the left, so cables lean left as they come down
    const straight = Math.abs(xa - mid) <= w - .2, passed = N.filter(n => row(n) === row(b) && (col(n) - col(a)) * (col(n) - col(b)) <= 0).map(back);
    return { x: straight ? xa : mid + port(i, 'b') * .5, straight, need: straight ? size(a)[1] + 2 + back(b) : Math.max(z[i] + 1.9 + back(b), z[i] + .3 + Math.max(...passed)) };
  });
  for (let r = 1; r < rows; r++) deep[r] = deep[r - 1] + Math.max(r > 1 ? 12 : 9, ...L.map((l, i) => lands[i] && row(node[l.to]) === r ? lands[i].need : 0));
  N.forEach(n => pos[n.id][2] = deep[row(n)]); for (const r in front) front[r] += deep[r];
  const cables = L.map((l, i) => {
    const a = pos[l.from], b = pos[l.to], A = size(node[l.from]), B = size(node[l.to]), y = KINDS[l.kind][1] > .1 ? .2 : .13, xa = a[0] + port(i, 'a'), xb = b[0] + port(i, 'b'), note = (x, z) => l.label && wires.push([l.label, [x, .1, z]]);
    if (way[i] === 'side') { const s = Math.sign(b[0] - a[0]); /* the view comes from the left, so a machine hides some floor on its right */ return [[a[0] + s * A[0], .3, a[2]], [b[0] - s * (B[0] + (s < 0 ? .1 - B[1] * Math.tan(AZ) : 0)), .3, b[2]]]; }
    const mid = z[i] + (way[i] === 'up' ? deep[row(node[l.from]) - 1] : way[i] === 'down' ? deep[row(node[l.to]) - 1] : a[2]);
    if (way[i] === 'front') { note((xa + xb) / 2, mid); return [[xa, y, a[2] + A[1]], [xa, y, mid], [xb, y, mid], [xb, y, b[2] + B[1] + .05]]; }
    if (way[i] === 'up') {
      const start = [xa, y, a[2] - A[1]], end = [xb, y, b[2] + B[1] + .05], near = Math.abs(xa - xb) < 2.8, x = Math.min(b[0] + B[0] - .5, Math.max(b[0] - B[0] + .5, xa)); note((xa + xb) / 2, near ? (start[2] + end[2]) / 2 : mid);
      return near ? [start, [x, y, end[2]]] : [start, [xa, y, mid], [xb, y, mid], end];
    }
    const { x, straight } = lands[i], start = [xa, y, a[2] + A[1]], end = [x, y, b[2] - back(node[l.to])]; note((xa + x) / 2, straight ? (start[2] + end[2]) / 2 : mid);
    return straight ? [start, end] : [start, [xa, y, mid], [x, y, mid], end];
  });
  const spot = {}; // labels go below a cable round the front, but beside one that leaves for another row
  N.forEach(n => { const low = row(n) > 0, busy = uses.some(u => u.id === n.id && u.side === 'front' && way[u.link] !== 'front'); spot[n.id] = !low ? 'above' : busy ? 'right' : 'below'; });
  return { pos, cables, wires, spot, front: Object.fromEntries(N.map(n => [n.id, front[row(n)]])) };
}
// Phones: one column in the order of the file. A last machine may have a helper beside it.
function column(design, node) {
  const N = design.nodes, L = design.links, pos = {}, spot = {}, of = id => L.filter(l => l.from === id || l.to === id);
  let list = [...N]; const aside = N.find(n => of(n.id).length === 1 && quiet(of(n.id)[0].kind) && of(n.id)[0].from === n.id && list.filter(m => m !== n).findIndex(m => m.id === of(n.id)[0].to) >= list.length - 3);
  if (aside) list = list.filter(n => n !== aside);
  let d = 0, last; for (const n of list) { const [, dep, h] = size(n); d += (last ? size(last)[1] + (L.some(l => l.from === n.id && l.to === last.id) ? 3.6 : 2.5) + h * HIDES : 0) + dep; pos[n.id] = V.mul(DOWN, d); spot[n.id] = 'right'; last = n; }
  if (aside) { pos[aside.id] = V.add(pos[last.id], V.mul(SIDE, size(last)[0] + size(aside)[0] + 1.1)); spot[aside.id] = spot[last.id] = 'below'; }
  const order = Object.fromEntries(list.map((n, i) => [n.id, i])), pairs = new Set();
  const way = L.map(l => { if (aside && (l.from === aside.id || l.to === aside.id)) return 'aside'; const key = [l.from, l.to].sort().join(); if (l.kind === 'reply' || Math.abs(order[l.from] - order[l.to]) > 1 || pairs.has(key)) return 'round'; pairs.add(key); return 'straight'; });
  const uses = []; L.forEach((l, i) => { if (way[i] === 'round') for (const [end, me, other] of [['a', l.from, l.to], ['b', l.to, l.from]]) uses.push({ id: me, link: i, end, side: 'left', sort: order[other], half: size(node[me])[1] }); });
  const port = ports(uses, pos); let k = -1;
  const cables = L.map((l, i) => {
    const a = pos[l.from], b = pos[l.to], A = size(node[l.from]), B = size(node[l.to]);
    const top = (p, s, extra) => V.add(V.sub(p, V.mul(DOWN, s[2] * HIDES + extra)), [0, .18, -s[1]]), foot = (p, s) => V.add(p, [0, .18, s[1]]); // just clear of what the machine hides
    if (way[i] === 'aside') return [V.add(a, [0, .15, -A[1]]), V.add(b, [B[0] + .1, .15, B[1] * .5])];
    if (way[i] === 'straight') { const level = (p, q) => V.add(p, V.mul(SIDE, V.dot(V.sub(q, p), SIDE))), p = foot(a, A), q = V.add(foot(b, B), V.mul(DOWN, .3)); return order[l.from] < order[l.to] ? [p, level(top(b, B, .15), p)] : [level(V.add(a, [0, .18, 0]), q), q]; } // straight down the screen, or up out from behind the source
    k++; const from = Math.min(order[l.from], order[l.to]), to = Math.max(order[l.from], order[l.to]), out = -(Math.max(...list.slice(from, to + 1).map(n => size(n)[0])) + .55 + k * .6);
    const za = port(i, 'a'), zb = port(i, 'b'), side = (p, z) => V.add(V.add(p, V.mul(SIDE, out)), [0, .13, z]);
    return [V.add(a, [-A[0], .13, za]), side(a, za), side(b, zb), V.add(b, [-B[0] - .05, .13, zb])];
  });
  return { pos, cables, wires: [], spot, front: {}, main: list.map(n => n.id), aside };
}
const corners = (p, s) => [-1, 1].flatMap(x => [-1, 1].flatMap(z => [0, 1].map(y => V.add(p, [x * s[0], y * s[2], z * s[1]]))));
// Camera that fits points inside a rectangle of the page (pixels), perspective included. Never closer than 66 px a unit.
function frame(pts, W, H, rect) {
  const d = [Math.sin(AZ) * Math.cos(EL), Math.sin(EL), Math.cos(AZ) * Math.cos(EL)], up = V.cross(d, SIDE), w = rect.r - rect.l, h = rect.b - rect.t;
  let at = pts[0], span = 60, a, b;
  for (let i = 0; i < 14; i++) {
    const dist = span / 2 / Math.tan(FOV / 2); a = [1e9, 1e9]; b = [-1e9, -1e9];
    for (const p of pts) { const q = V.sub(p, at), k = 1 / Math.max(.3, 1 - V.dot(q, d) / dist); [SIDE, up].forEach((ax, j) => { const v = V.dot(q, ax) * k; a[j] = Math.min(a[j], v); b[j] = Math.max(b[j], v); }); }
    const run = (b[1] + a[1]) / 2 / Math.sin(EL); // slide along the floor, so the target stays among the machines
    at = V.add(at, V.add(V.mul(SIDE, (a[0] + b[0]) / 2), V.mul(DOWN, -run))); span = Math.max((b[0] - a[0]) / w, (b[1] - a[1]) / h, 1 / 66) * H;
  }
  return { at, span, tall: (b[1] - a[1]) * H / span, sx: (rect.l + rect.r) / 2 / W - .5, sy: .5 - (rect.t + rect.b) / 2 / H, reach: Math.max(b[0] - a[0], b[1] - a[1]) * .75 };
}
