// One machine of computer hardware per AWS service. Y is up; each stands at its own origin, facing +Z.
// size: half width, half depth, height. back: how far behind its middle it hides the floor, if its tall part is not at the back. build(M, node) adds the shapes. notes: the points its notes are attached to, on the open machine.
const UP = [0, 1, 0], FRONT = [0, 0, 1];
const stamp = (M, name, x, y, z, w) => ATLAS.uv[name] && M.plate([x, y, z], FRONT, UP, w, w, ATLAS.uv[name]);
const print = (M, text, x, y, z, h) => { const uv = ATLAS.uv['=' + text]; if (uv) M.plate([x, y, z], FRONT, UP, h * uv[2] / uv[3], h, uv); };
const screen = (M, n, at, w, h, up = UP, face = FRONT) => M.plate(at, face, up, w, h, ATLAS.uv['#' + n.id] || [0, .97, .01, .01], { mat: MAT.screen, same: false });
const lamp = (M, x, y, z) => M.box(.09, .09, .03, { at: [x, y, z], r: .02, ch: .005, lw: .3, mat: MAT.lamp });
const keys = (M, x, z, rows, cols, dx, w, y) => { for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) M.box(w, .04, .2, { at: [x + k * dx, y, z + r * .27], r: .03, ch: .01, lw: .45 }); };

const MACHINES = {
  // A laptop.
  client: { size: [1.7, 1.25, 2.75], notes: [[1.7, 1.9, -1.9]], build(M, n) {
    M.box(3.4, .17, 2.3, { at: [0, .05, 0], r: .16, ch: .05 }); keys(M, -1.3, -.72, 4, 11, .26, .21, .215);
    M.box(1.0, .012, .56, { at: [0, .216, .72], r: .05, ch: .004, lw: .6 });
    const tilt = [0, 1, -.2];
    M.with({ off: [0, .25, -.5] }, () => { M.box(3.4, 2.25, .1, { at: [0, .2, -1.14], dir: tilt, r: .08 }); screen(M, n, [0, 1.32, -1.31], 3.12, 1.98, UP, [0, .2, 1]); });
  } },
  // A two-row network switch.
  'api-gateway': { size: [2.32, 1.2, 1.45], notes: [[2.02, .9, 1.95]], build(M, n) {
    M.box(4.2, 1.4, 2.4, { at: [0, .05, 0], r: .07 });
    for (const s of [-1, 1]) M.box(.24, 1.3, .1, { at: [s * 2.2, .1, 1.08], r: .03 });
    M.with({ off: [0, 0, .7] }, () => {
      M.box(4.1, 1.28, .08, { at: [0, .11, 1.2], r: .05, ch: .02 }); stamp(M, n.service, -1.36, .75, 1.28, 1.16);
      for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) {
        const x = -.38 + k * .42, y = .27 + r * .54;
        M.box(.34, .36, .03, { at: [x, y, 1.28], r: .025, ch: .008, lw: .6 }); M.box(.24, .2, .02, { at: [x, y + .04, 1.305], r: .01, ch: .004, tone: .12, lw: .4 }); M.box(.11, .07, .02, { at: [x, y + .235, 1.305], r: .01, ch: .004, tone: .12, lw: .2 });
        if ((k + r * 3) % 4 === 0) lamp(M, x, y + .39, 1.28);
      }
    });
    for (let k = 0; k < 9; k++) M.box(.22, .012, 1.1, { at: [-1.4 + k * .35, 1.45, -.1], r: .1, ch: .004, tone: .75, lw: .4 });
  } },
  // A processor under a finned heatsink.
  lambda: { size: [1.4, 1.4, 1.75], notes: [[.9, 2.55, .4]], build(M, n) {
    M.box(2.8, .12, 2.8, { at: [0, .05, 0], r: .1 });
    for (let k = 0; k < 11; k++) for (const s of [-1, 1]) { M.box(.09, .02, .24, { at: [-1.05 + k * .21, .165, s * 1.2], r: .02, ch: .004, lw: .4, tone: .8 }); M.box(.24, .02, .09, { at: [s * 1.2, .165, -1.05 + k * .21], r: .02, ch: .004, lw: .4, tone: .8 }); }
    M.box(2.15, .16, 2.15, { at: [0, .17, 0], r: .06 });
    M.with({ off: [0, .9, 0] }, () => {
      M.box(1.95, .18, 1.95, { at: [0, .34, 0], r: .05 });
      for (let k = 0; k < 9; k++) M.box(.1, 1.2, 1.9, { at: [-.9 + k * .225, .5, 0], r: .02, ch: .012 });
      M.box(1.2, 1.2, .1, { at: [0, .42, 1.0], r: .08, ch: .02 }); stamp(M, n.service, 0, 1.02, 1.1, 1.02);
    });
  } },
  // A ribbon of parallel lanes between two connectors.
  kinesis: { size: [2.5, 1.35, 1.35], notes: [[.6, 2.5, 1.6]], build(M, n) {
    for (const s of [-1, 1]) M.box(.62, .8, 2.7, { at: [s * 2.15, .05, 0], r: .06, off: [s * .3, 0, 0] });
    for (let k = 0; k < 5; k++) {
      const z = -1.0 + k * .5, p = []; for (let j = 0; j <= 28; j++) { const t = j / 28; p.push([-1.86 + 3.72 * t, .45 + Math.sin(t * Math.PI) * .72, z]); }
      M.with({ off: [0, .1 + .28 * k, .3 * (k - 2)] }, () => M.tube(p, .2, { mat: MAT.glass, flow: FLOW.batch, u0: [0, 1.7, .6, 2.6, 1.1][k], seg: 20 }));
    }
    M.with({ off: [0, 0, .9] }, () => { M.box(1.12, 1.12, .1, { at: [-1.78, .06, 1.38], r: .07, ch: .02 }); stamp(M, n.service, -1.78, .62, 1.48, .96); });
  } },
  // A memory bank that fills chip by chip, front stick first.
  firehose: { size: [2.3, 1.75, 2.9], notes: [[-1.93, 2.7, 1.2], [1.93, 4.6, -1.6], [1.5, .5, 1.7]], build(M, n) {
    const sticks = 4, chips = 8, Y = 1.38;
    M.box(4.5, 1.33, 3.4, { at: [0, .05, 0], r: .1 }); stamp(M, n.service, -1.5, .72, 1.7, 1.16); print(M, 'GZIP', 1.5, .5, 1.7, .48);
    for (let s = 0; s < sticks; s++) {
      const z = 1.12 - s * .8;
      M.box(4.1, .16, .3, { at: [0, Y, z], r: .04 }); for (const e of [-1, 1]) M.box(.16, .46, .26, { at: [e * 2.08, Y, z], r: .04 });
      M.with({ off: [0, .55 + s * .62, -.12 * s] }, () => {
        M.box(3.86, 1.3, .1, { at: [0, Y + .09, z], r: .03, ch: .015 });
        for (let k = 0; k < chips; k++) M.box(.36, .62, .07, { at: [-1.64 + k * .469, Y + .57, z + .085], r: .03, ch: .012, lw: .8, mat: MAT.level, v: (s * chips + k + .6) / (sticks * chips) });
      });
    }
  } },
  // A cabinet of drives; the small one has three rows.
  s3: { size: [1.6, 1.3, 4], small: [1.6, 1.3, 2.9], notes: [[1.5, 2.1, 2.9]], smallNotes: [[1.5, 1.05, 2.9]], build(M, n) {
    const rows = n.size === 'small' ? 3 : 5, h = 1.2 + rows * .54; M.box(3.2, h, 2.6, { at: [0, .05, 0], r: .09 });
    M.with({ off: [0, 0, .35] }, () => { stamp(M, n.service, -1.0, h - .5, 1.3, .98); for (let k = 0; k < 4; k++) M.box(1.5, .05, .02, { at: [.62, h - .7 + k * .14, 1.3], r: .02, ch: .004, tone: .6, lw: .4 }); });
    for (let r = 0; r < rows; r++) for (let c = 0; c < 2; c++) {
      const x = -.76 + c * 1.52, y = .2 + r * .54, live = r === rows - 2 && c === 1;
      M.with({ off: [0, 0, live ? 1.5 : .35] }, () => { M.box(1.42, .46, live ? 1.4 : .1, { at: [x, y, live ? .68 : 1.33], r: .04, ch: .015 }); M.box(.62, .1, .05, { at: [x - .22, y + .18, 1.38], r: .03, ch: .01, lw: .6 }); M.box(live ? .34 : .13, .13, .03, { at: [x + (live ? .43 : .52), y + .165, 1.38], r: .03, ch: .008, lw: .5, mat: live ? MAT.drive : 0 }); });
    }
  } },
  // A query terminal.
  athena: { size: [1.65, 1.5, 2.75], back: 4.5, notes: [[-1.48, 1.9, .5]], build(M, n) {
    M.box(2.6, .16, 1.5, { at: [0, .05, -.55], r: .12 }); M.box(1.1, .3, .9, { at: [0, .2, -.6], r: .1 });
    M.box(3.2, 2.15, .7, { at: [0, .48, -.35], r: .14, ch: .06 }); M.box(2.1, 1.5, .7, { at: [0, .75, -.95], r: .14, ch: .08 });
    M.with({ off: [0, 0, .5] }, () => { screen(M, n, [-.42, 1.58, 0], 2.12, 1.78); stamp(M, n.service, 1.1, 2.02, 0, .8); lamp(M, 1.1, .72, 0); });
    M.with({ off: [0, 0, .8] }, () => { M.box(2.7, .13, .92, { at: [-.1, .05, .95], r: .07 }); keys(M, -1.22, .69, 3, 9, .28, .2, .18); });
  } },
  // A small tower computer whose screen lists column names.
  glue: { size: [.95, 1.2, 2.9], notes: [[.9, 2.2, 1.9]], build(M, n) {
    M.box(1.9, 2.85, 2.4, { at: [0, .05, 0], r: .1 });
    M.with({ off: [0, 0, .6] }, () => {
      M.box(1.8, 2.7, .1, { at: [0, .12, 1.2], r: .06, ch: .02 }); screen(M, n, [0, 2.12, 1.3], 1.52, 1.14); stamp(M, n.service, -.32, .94, 1.3, .92); lamp(M, .6, 1.2, 1.3);
      for (let k = 0; k < 3; k++) M.box(.42, .05, .02, { at: [.52, .62 + k * .14, 1.3], r: .02, ch: .004, tone: .6, lw: .4 });
    });
    for (let k = 0; k < 6; k++) M.box(1.1, .012, .12, { at: [0, 2.9, -.8 + k * .3], r: .05, ch: .004, tone: .75, lw: .4 });
  } },
  // A server with its index drives exposed.
  opensearch: { size: [2.75, 1.8, 1.95], notes: [[-1.9, 3, -1]], build(M, n) {
    M.box(5.2, 1.1, 3.6, { at: [0, .05, 0], r: .08 }); M.box(4.7, .06, 2.7, { at: [0, 1.15, -.1], r: .06, tone: .7 }); for (const s of [-1, 1]) M.box(.2, .95, .12, { at: [s * 2.68, .12, 1.72], r: .03 });
    stamp(M, n.service, -1.95, .6, 1.8, .96); for (let r = 0; r < 4; r++) M.box(2.9, .07, .02, { at: [.75, .28 + r * .18, 1.8], r: .03, ch: .005, tone: .45, lw: .4 }); for (let k = 0; k < 2; k++) lamp(M, 2.4, .38 + k * .25, 1.8);
    for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) M.with({ off: [0, .5 + r * .5, 0] }, () => { const x = -1.9 + k * .76, z = .55 - r * 1.25; M.box(.5, .85, 1.05, { at: [x, 1.12, z], r: .05 }); M.box(.26, .02, .5, { at: [x, 1.97, z - .1], r: .04, ch: .005, lw: .5 }); M.box(.26, .02, .1, { at: [x, 1.97, z + .36], r: .03, ch: .005, mat: MAT.lamp, lw: .4 }); });
  } },
  // A scheduler with a clock display.
  eventbridge: { size: [1.35, .6, 1.75], notes: [[-1.22, .6, 1.15]], build(M, n) {
    M.box(2.7, 1.6, 1.1, { at: [0, .05, 0], r: .12, ch: .05 }); M.with({ off: [0, 0, .6] }, () => { screen(M, n, [-.42, .86, .55], 1.6, 1.2); stamp(M, n.service, .84, .9, .55, .82); });
    for (const x of [-.8, .8]) M.box(.5, .1, .4, { at: [x, 1.65, 0], r: .05 });
  } },
};
// Any service without its own machine: a rack unit with its logo and name on the front.
const RACK = { size: [2.18, 1.3, 1.85], notes: [[1.92, 1.4, 2.05]], build(M, n) {
  M.box(4, 1.8, 2.6, { at: [0, .05, 0], r: .08 }); for (const s of [-1, 1]) M.box(.2, 1.6, .12, { at: [s * 2.08, .15, 1.2], r: .03 });
  M.with({ off: [0, 0, .7] }, () => {
    M.box(3.85, 1.62, .08, { at: [0, .13, 1.3], r: .05, ch: .02 }); stamp(M, n.service, -1.12, .94, 1.38, 1.3); print(M, n.name, .66, 1.28, 1.38, .5);
    for (let r = 0; r < 3; r++) M.box(1.5, .08, .02, { at: [.5, .36 + r * .19, 1.38], r: .03, ch: .005, tone: .5, lw: .4 }); lamp(M, 1.6, .38, 1.38); lamp(M, 1.6, .62, 1.38);
  });
  for (let k = 0; k < 7; k++) M.box(.24, .012, 1.3, { at: [-1.2 + k * .4, 1.85, -.1], r: .1, ch: .004, tone: .75, lw: .4 });
} };
const machine = n => MACHINES[n.service] || RACK;
const SMALL = .62;
const size = n => { const m = machine(n); return n.size === 'small' ? (m.small || m.size).map(v => v * SMALL) : m.size; };

function place(M, n, asm, pos) {
  const from = M.n; M.with({ asm, org: pos }, () => machine(n).build(M, n)); if (n.size !== 'small') return;
  for (let j = from; j < M.n; j++) for (const c of [0, 1, 2]) { const i = j * STRIDE + c; M.v[i] = pos[c] + (M.v[i] - pos[c]) * SMALL; M.v[i + 8] *= SMALL; }
}
// A cable on the floor, with a plug where it starts and an arrowhead where it arrives, longer when it points at the viewer or away.
function cable(M, asm, pts, kind) {
  const [flow, r] = KINDS[kind], path = M.route(pts, .55), k = path.length;
  M.with({ asm }, () => {
    const d = V.norm(V.sub(path[k - 1], path[k - 2])), down = V.dot(d, DOWN), tip = r * (3.2 + (down > 0 ? 3.4 : 7) * down ** 2), neck = V.sub(path[k - 1], V.mul(d, tip)), red = flow < .4; path[k - 1] = neck; M.tube(path, r, { mat: MAT.glass, flow });
    if (r > .1) M.box(r * 3.4, r * 2.6, r * 3.4, { at: V.sub(pts[0], [0, r * 1.3, 0]), r: .03, ry: Math.atan2(pts[1][0] - pts[0][0], pts[1][2] - pts[0][2]) });
    M.lathe([[0, 0], [r * 2, 0], [r * 2, r * .3], [0, tip]], { at: neck, dir: d, seg: 24, sharp: .95, mat: red ? MAT.hot : 0 });
  });
}
const KINDS = { data: [FLOW.single, .12], batch: [FLOW.batch, .12], query: [FLOW.query, .12], reply: [FLOW.reply, .07], trigger: [FLOW.lookup, .075], lookup: [FLOW.lookup, .075] };
