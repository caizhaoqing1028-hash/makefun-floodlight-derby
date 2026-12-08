// The screens around a match: the title menu (side, difficulty, match length), pause, and the
// full-time result with the scorers, the match statistics and the player of the match.
import { DIFFICULTY, TEAMS } from './config.js';

export const LENGTHS = [
  { label: '3 min', seconds: 90 },
  { label: '5 min', seconds: 150 },
  { label: '8 min', seconds: 240 },
];

const KEYS = [
  ['WASD / Arrows', 'move — Shift to sprint (watch your stamina)'],
  ['Mouse', 'aim passes and shots'],
  ['Hold Left Click', 'charge a shot — release to strike (power lifts it); with Shift: a finesse curler'],
  ['Right Click', 'pass to the highlighted team-mate'],
  ['Space', 'lofted through ball · without the ball: slide tackle'],
  ['Left Click (no ball)', 'tackle · Right Click: call a press'],
  ['Q · F', 'roulette spin · rainbow flick over a defender'],
  ['E', 'switch player · 1-3 mentality · C camera · P pause'],
];

export function showTitle(root, options, onStart) {
  const pick = (list, key, current) => list.map((v, i) => `<button class="btn ${i === current ? 'on' : ''}" data-${key}="${i}">${v}</button>`).join('');
  const render = () => {
    root.innerHTML = `
      <div class="screen"><div class="panel">
        <div class="title">FLOODLIGHT <span>DERBY</span></div>
        <div class="subtitle">SEVEN-A-SIDE · HARBOUR CUP NIGHT MATCH</div>
        <div class="row"><div class="lbl">YOUR CLUB</div>${pick(TEAMS.map((t) => `<span style="color:${t.shirt}">■</span> ${t.name}`), 'team', options.team)}</div>
        <div class="row"><div class="lbl">DIFFICULTY</div>${pick(Object.values(DIFFICULTY).map((d) => d.label), 'diff', options.difficulty)}</div>
        <div class="row blurb"><div class="lbl"></div><span>${Object.values(DIFFICULTY)[options.difficulty].blurb}</span></div>
        <div class="row"><div class="lbl">MATCH</div>${pick(LENGTHS.map((l) => l.label), 'len', options.length)}</div>
        <button class="btn primary" data-go>KICK OFF ▶</button>
        <div class="keys">${KEYS.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div>
      </div></div>`;
    root.querySelectorAll('[data-team]').forEach((b) => b.addEventListener('click', () => { options.team = +b.dataset.team; render(); }));
    root.querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => { options.difficulty = +b.dataset.diff; render(); }));
    root.querySelectorAll('[data-len]').forEach((b) => b.addEventListener('click', () => { options.length = +b.dataset.len; render(); }));
    root.querySelector('[data-go]').addEventListener('click', () => { root.innerHTML = ''; onStart(options); });
  };
  render();
}

export function showPause(root, onResume, onQuit) {
  root.innerHTML = `<div class="screen"><div class="panel" style="text-align:center">
    <div class="pause-title">PAUSED</div>
    <div class="row" style="justify-content:center;margin-top:18px"><button class="btn primary" data-r>RESUME</button><button class="btn primary" style="background:rgba(255,255,255,0.12);color:#fff" data-q>QUIT TO MENU</button></div>
    <div class="keys" style="text-align:left">${KEYS.map(([k, v]) => `<b>${k}</b><span>${v}</span>`).join('')}</div>
  </div></div>`;
  root.querySelector('[data-r]').addEventListener('click', onResume);
  root.querySelector('[data-q]').addEventListener('click', onQuit);
}

/** The best performer: goals, then assists by completed passes, saves and tackles. */
export function playerOfTheMatch(world) {
  let best = null, bv = -1;
  const [a, b] = world.teams;
  const winner = a.score === b.score ? -1 : a.score > b.score ? 0 : 1;
  for (const p of world.players) {
    const s = p.stats;
    const v = s.goals * 10 + s.passesDone * 0.5 + s.saves * 2.5 + s.tackles * 0.5 + s.shots * 0.6 + (p.team === winner ? 15 : 0);
    if (v > bv) { bv = v; best = p; }
  }
  return best;
}

export function matchStats(world) {
  const [a, b] = world.teams;
  const passes = (t) => t.players.reduce((n, p) => n + p.stats.passes, 0);
  const done = (t) => t.players.reduce((n, p) => n + p.stats.passesDone, 0);
  const pa = a.stats.possession, pb = b.stats.possession;
  const share = pa + pb > 0 ? Math.round((pa / (pa + pb)) * 100) : 50;
  return [
    ['POSSESSION', `${share}%`, `${100 - share}%`, share, 100 - share],
    ['SHOTS', a.stats.shots, b.stats.shots],
    ['ON TARGET', a.stats.onTarget, b.stats.onTarget],
    ['PASSES COMPLETED', `${done(a)}/${passes(a)}`, `${done(b)}/${passes(b)}`, done(a), done(b)],
    ['TACKLES WON', a.stats.tackles, b.stats.tackles],
    ['SAVES', a.stats.saves, b.stats.saves],
    ['CORNERS', a.stats.corners, b.stats.corners],
  ];
}

export function showFullTime(root, world, onRematch, onMenu) {
  const [a, b] = world.teams;
  const how = { bicycle: 'bicycle kick', volley: 'volley', header: 'diving header', finesse: 'curler' };
  const goalsOf = (i) => world.goals.filter((g) => g.team === i).map((g) => `⚽ ${g.name}${g.ownGoal ? ' (OG)' : ''} ${g.minute}'${how[g.kind] ? ` <i style="color:#7dfcff">${how[g.kind]}</i>` : ''}`).join('<br>');
  const stats = matchStats(world).map(([name, va, vb, na, nb]) => {
    const x = na ?? va, y = nb ?? vb;
    const total = (x + y) || 1;
    return `<div class="stat"><span>${va}</span><div><div class="name">${name}</div><div class="bars"><div style="width:${(x / total) * 100}%;background:${a.def.shirt}"></div><div style="flex:1;background:${b.def.shirt}"></div></div></div><span class="v2">${vb}</span></div>`;
  }).join('');
  const motm = playerOfTheMatch(world);
  const winner = a.score === b.score ? 'HONOURS EVEN' : `${(a.score > b.score ? a : b).def.name.toUpperCase()} WIN`;
  root.innerHTML = `<div class="screen" style="background:radial-gradient(ellipse at center, rgba(8,12,30,0.15), rgba(4,6,16,0.45))"><div class="panel result">
    <div class="ft">FULL TIME</div>
    <div class="final">
      <div class="fteam"><i style="background:${a.def.shirt}"></i>${a.def.display}</div>
      <div class="fscore">${a.score} – ${b.score}</div>
      <div class="fteam"><i style="background:${b.def.shirt}"></i>${b.def.display}</div>
    </div>
    <div style="text-align:center;color:#9fb3d9;letter-spacing:3px;font-weight:800;margin-bottom:8px">${winner}</div>
    <div class="goals"><div>${goalsOf(0)}</div><div>${goalsOf(1)}</div></div>
    ${stats}
    <div class="motm">PLAYER OF THE MATCH · <b>${motm.name.toUpperCase()}</b> (${world.teams[motm.team].def.display}) — ${motm.isKeeper ? `${motm.stats.saves} saves` : `${motm.stats.goals} goals, ${motm.stats.shots} shots, ${motm.stats.passesDone} passes completed`}</div>
    <div class="row" style="justify-content:center"><button class="btn primary" data-re>REMATCH</button><button class="btn primary" style="background:rgba(255,255,255,0.12);color:#fff" data-menu>MAIN MENU</button></div>
  </div></div>`;
  root.querySelector('[data-re]').addEventListener('click', onRematch);
  root.querySelector('[data-menu]').addEventListener('click', onMenu);
}
