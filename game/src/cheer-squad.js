// The cheer squads: a troupe in each club's colours on the track behind each goal, with skirts
// and pom-poms, dancing a routine that turns into high kicks and leaps when their side scores.
import { PITCH } from './config.js';
import { buildPlayerModel } from './player-model.js';

const PER_SIDE = 6;

export function buildCheerSquads(scene, world, random) {
  const dancers = [];
  for (const team of world.teams) {
    // A side's squad stands behind the goal it attacks in the first half, in front of its own fans.
    const end = Math.sign(team.dir) || 1;
    for (let i = 0; i < PER_SIDE; i++) {
      const flank = i < PER_SIDE / 2 ? -1 : 1;
      const k = i % (PER_SIDE / 2);
      const z = flank * (PITCH.goalWidth / 2 + 2.2 + k * 1.5);
      const x = end * (PITCH.halfLength + 2.9 - k * 0.15);
      const model = buildPlayerModel({ isKeeper: false, number: 0 }, team.def, random, { cheer: true });
      model.position.set(x, 0, z);
      model.rotation.y = end > 0 ? -Math.PI / 2 : Math.PI / 2;
      model.scale.setScalar(0.92);
      scene.add(model);
      dancers.push({ model, team: team.index, offset: k * 0.35 + (flank > 0 ? 0.15 : 0), x });
    }
  }
  return { dancers };
}

/** The routine: arms in a punching rhythm, then high kicks, jumps and spins when excited. */
export function updateCheerSquads(squads, time, excite) {
  for (const d of squads.dancers) {
    const rig = d.model.userData.rig;
    const e = excite[d.team];
    const t = time * (2.4 + e * 1.6) + d.offset * 2;
    const beat = Math.sin(t * Math.PI);
    const up = beat > 0 ? 1 : 0;
    rig.body.position.set(0, Math.max(0, Math.sin(t * Math.PI * 2)) * (0.06 + e * 0.35), 0);
    rig.body.rotation.set(0, e > 0.5 ? Math.sin(t * 0.8) * 0.6 : 0, 0);
    rig.torso.rotation.set(0, beat * 0.15, 0);
    for (const arm of rig.arms) {
      const s = arm.side;
      const high = up ? 2.7 : 0.9 + e;
      arm.shoulder.rotation.set(-0.2 + (up ? 0 : 0.5) * (s > 0 ? 1 : 0), 0, s * (high + Math.sin(t * 4) * 0.15));
      arm.elbow.rotation.set(-0.15, 0, 0);
    }
    const kick = e > 0.35 ? Math.max(0, Math.sin(t * Math.PI + (rig.legs[0].side))) : 0;
    rig.legs[0].hip.rotation.set(-kick * 1.6, 0, -0.05);
    rig.legs[1].hip.rotation.set(-Math.max(0, -Math.sin(t * Math.PI)) * 1.6 * (e > 0.35 ? 1 : 0.15), 0, 0.05);
    rig.legs[0].knee.rotation.set(0.05, 0, 0);
    rig.legs[1].knee.rotation.set(up ? 0.05 : 0.3, 0, 0);
  }
}
