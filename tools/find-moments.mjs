// Finds seeds whose computer-vs-computer match holds a given moment, for the screenshot scenes:
// goals by the home side scored with a bicycle kick, volley or diving header.
//   node tools/find-moments.mjs [firstSeed] [count] [kind]
import { createWorld, stepWorld } from '../game/src/match-engine.js';
import { MATCH, STEP } from '../game/src/config.js';

const first = Number(process.argv[2] || 1);
const count = Number(process.argv[3] || 50);
const kind = process.argv[4] || 'bicycle';
MATCH.realSecondsPerHalf = 150;
for (let seed = first; seed < first + count; seed++) {
  const w = createWorld({ seed, humanTeam: 0 });
  w.autopilot = true;
  const hits = [];
  for (let i = 0; i < 60 * 900 && w.phase !== 'fulltime'; i++) {
    stepWorld(w, STEP, null);
    for (const e of w.events) if (e.type === 'goal' && e.record.kind === kind) hits.push(`${e.team ? 'K' : 'L'}:${e.record.name} ${e.record.minute}'`);
    w.events.length = 0;
  }
  if (hits.length) console.log(`seed ${seed}: final ${w.teams[0].score}-${w.teams[1].score} | ${kind}: ${hits.join(', ')}`);
}
