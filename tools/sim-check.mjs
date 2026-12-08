// Plays whole computer-vs-computer matches in Node (the simulation has no rendering in it) and
// prints what happened: score, scorers, shots, passes, set pieces. Used to tune the AI and to
// pick seeds for the screenshot scenes.
//   node tools/sim-check.mjs [firstSeed] [count] [halfSeconds]
import { createWorld, stepWorld } from '../game/src/match-engine.js';
import { MATCH, STEP } from '../game/src/config.js';

const first = Number(process.argv[2] || 1);
const count = Number(process.argv[3] || 6);
MATCH.realSecondsPerHalf = Number(process.argv[4] || 150);

for (let seed = first; seed < first + count; seed++) {
  const world = createWorld({ seed, humanTeam: 0 });
  world.autopilot = true;
  const tally = {};
  const t0 = performance.now();
  let steps = 0;
  while (world.phase !== 'fulltime' && steps < 60 * 900) {
    stepWorld(world, STEP, null);
    for (const e of world.events) tally[e.type] = (tally[e.type] || 0) + 1;
    world.events.length = 0;
    steps++;
  }
  const ms = performance.now() - t0;
  const [a, b] = world.teams;
  const passes = (t) => t.players.reduce((n, p) => n + p.stats.passes, 0);
  const done = (t) => t.players.reduce((n, p) => n + p.stats.passesDone, 0);
  console.log(`seed ${seed}: ${a.score}-${b.score} in ${(steps / 60).toFixed(0)}s sim, ${ms.toFixed(0)}ms | shots ${a.stats.shots}/${b.stats.shots} on ${a.stats.onTarget}/${b.stats.onTarget} saves ${a.stats.saves}/${b.stats.saves} passes ${done(a)}/${passes(a)} ${done(b)}/${passes(b)} poss ${a.stats.possession.toFixed(0)}/${b.stats.possession.toFixed(0)} tackles ${a.stats.tackles}/${b.stats.tackles} corners ${a.stats.corners}/${b.stats.corners} throws ${a.stats.throws}/${b.stats.throws} gk ${a.stats.goalKicks}/${b.stats.goalKicks}`);
  console.log('   goals:', world.goals.map((g) => `${g.team}:${g.name}${g.ownGoal ? '(og)' : ''} ${g.minute}'`).join(', '), '| events:', JSON.stringify(tally));
}
