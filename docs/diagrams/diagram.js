const svg = document.querySelector('.canvas > svg');
const NS = 'http://www.w3.org/2000/svg';
const SPEED = 45; // SVG units per second; illustrative, not measured latency

function make(name, attrs) {
  const el = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
}

// Put moving packets on every arrow. data-packet="batch" draws fewer, larger ones.
for (const edge of svg.querySelectorAll('.edge')) {
  const batch = edge.dataset.packet === 'batch';
  const length = edge.getTotalLength();
  const count = Math.max(1, Math.round(length / (batch ? 90 : 26)));
  const seconds = length / SPEED;
  for (let i = 0; i < count; i++) {
    const kind = edge.classList[1];
    const dot = make('circle', { r: batch ? 4.5 : 2.4 });
    dot.setAttribute('class', `dot ${kind}`);
    dot.dataset.flow = edge.dataset.flow;
    dot.append(make('animateMotion', {
      path: edge.getAttribute('d'), dur: `${seconds}s`, begin: `${-seconds * i / count}s`, repeatCount: 'indefinite',
    }));
    edge.parentNode.append(dot);
  }
}

const press = (group, chosen) => group.forEach((el) => el.setAttribute('aria-pressed', el === chosen));

const flows = [...document.querySelectorAll('button[data-show]')];
for (const button of flows) {
  button.addEventListener('click', () => {
    press(flows, button);
    const show = button.dataset.show;
    for (const el of svg.querySelectorAll('[data-flow]')) {
      el.classList.toggle('dim', show !== 'all' && !el.dataset.flow.split(' ').includes(show));
    }
  });
}

const pause = document.getElementById('pause');
pause.addEventListener('click', () => {
  if (svg.animationsPaused()) svg.unpauseAnimations(); else svg.pauseAnimations();
  pause.textContent = svg.animationsPaused() ? 'Resume' : 'Pause';
  pause.classList.toggle('paused', svg.animationsPaused());
});

const nodes = [...svg.querySelectorAll('.node')];
function select(node) {
  press(nodes, node);
  document.getElementById('readout').textContent = node.dataset.readout;
  for (const detail of document.querySelectorAll('.detail')) detail.hidden = detail.id !== node.dataset.detail;
}
for (const node of nodes) {
  node.addEventListener('click', () => select(node));
  node.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    select(node);
  });
}
const first = document.querySelector('.detail').id;
select(nodes.find((node) => node.dataset.detail === first));
