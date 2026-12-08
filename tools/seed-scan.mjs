// Lists, for a range of seeds, the story of each computer-vs-computer match (score at the cover
// minute, every goal, the final score), to pick one match whose four screenshots tell one story.
//   node tools/seed-scan.mjs [firstSeed] [count] [coverMinute]
import { createWorld, stepWorld } from '../game/src/match-engine.js';
import { MATCH, STEP } from '../game/src/config.js';
import { matchMinute } from '../game/src/match-rules.js';

const first = Number(process.argv[2] || 1);
const count = Number(process.argv[3] || 20);
const cover = Number(process.argv[4] || 63);
MATCH.realSecondsPerHalf = 150;
for (let seed = first; seed < first + count; seed++) {
  const w = createWorld({ seed, humanTeam: 0 });
  w.autopilot = true;
  let atCover = null;
  for (let i = 0; i < 60 * 900 && w.phase !== 'fulltime'; i++) {
    stepWorld(w, STEP, null);
    w.events.length = 0;
    if (!atCover && matchMinute(w) >= cover) atCover = `${w.teams[0].score}-${w.teams[1].score}`;
  }
  const [a, b] = w.teams;
  const goals = w.goals.map((g) => `${g.team ? 'K' : 'L'}:${g.name}${g.ownGoal ? '(og)' : ''}${g.assist ? '<' + g.assist : ''} ${g.minute}'`).join(', ');
  console.log(`seed ${seed}: @${cover}' ${atCover} final ${a.score}-${b.score} shots ${a.stats.shots}-${b.stats.shots} | ${goals}`);
}
