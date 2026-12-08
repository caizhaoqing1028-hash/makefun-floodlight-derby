// Touching the ball: first touch and possession, the dribble, passes (ground, lofted, through),
// shots that rise with power, standing tackles and slide tackles.
import { BALL, KICK, PITCH, PLAYER } from './config.js';
import { attackGoalX, clamp, inOwnPenaltyArea } from './pitch-math.js';
import { spinTheBall } from './ball-physics.js';

/** Give the ball to a player: it now moves with their dribble. */
export function takePossession(world, p) {
  const ball = world.ball;
  if (ball.owner === p) return;
  const prev = ball.lastTouch;
  ball.owner = p;
  ball.intended = null;
  ball.spin = 0;
  ball.inNet = false;
  p.stats.touches += 1;
  if (prev && prev !== p && world.pendingPass && world.pendingPass.from === prev) {
    if (prev.team === p.team) {
      prev.stats.passesDone += 1;
      world.pendingAssist = prev;
    }
    world.pendingPass = null;
  }
  if (prev && prev.team !== p.team) world.pendingAssist = null;
  if (world.pendingPass && world.pendingPass.from.team !== p.team) world.pendingPass = null;
  ball.lastTouch = p;
  world.emit('touch', { player: p });
}

/** Who, if anyone, controls a free ball this step: the closest player close enough to trap it. */
export function resolveLooseBall(world) {
  const ball = world.ball;
  if (ball.owner || ball.inNet || world.phase !== 'play') return;
  const speed = Math.hypot(ball.vx, ball.vz);
  let best = null;
  let bestD = Infinity;
  for (const p of world.players) {
    if (p.state === 'stumble' || p.blind > 0) continue;
    if (ball.kickLock > 0 && ball.lockedKicker === p) continue;
    const d = Math.hypot(ball.x - p.x, ball.z - p.z);
    const hands = p.isKeeper && inOwnPenaltyArea(world.teams[p.team].dir, p.x, p.z);
    const keeperReach = hands && p.state === 'dive';
    const range = BALL.controlRange + (keeperReach ? 1.0 : hands ? 0.3 : 0) + (p.state === 'slide' ? 0.45 : 0);
    const height = hands ? 2.6 : BALL.controlHeight + (ball.intended === p ? 0.35 : 0);
    if (d > range || ball.y > height) continue;
    // A hard shot runs past an outfield player unless it was meant for them.
    if (!p.isKeeper && speed > 21 && ball.intended !== p && ball.y > 0.5) continue;
    if (d < bestD) { bestD = d; best = p; }
  }
  if (!best) return;
  if (best.state === 'slide') {
    // A slide pokes the ball away rather than winning it cleanly.
    knockLoose(world, best, Math.cos(best.facing), Math.sin(best.facing), 7.5);
    best.stats.tackles += 1;
    world.emit('tackle', { player: best, slide: true });
    return;
  }
  const fromRival = ball.lastTouch && ball.lastTouch.team !== best.team;
  if (best.isKeeper && fromRival && speed > 12) {
    const team = world.teams[best.team];
    best.stats.saves += 1;
    team.stats.saves += 1;
    if (world.lastShot && world.lastShot.team !== best.team) world.lastShot.saved = true;
    if (speed > 19 && world.rng.chance(0.55)) {
      // Too hot to hold: palm it away, wide of the post.
      const side = Math.sign(ball.z) || (world.rng.chance(0.5) ? 1 : -1);
      // Round the post for a corner, or back out into the box for a scramble.
      if (world.rng.chance(0.55)) knockLoose(world, best, -team.dir * 0.45, side, speed * 0.42);
      else knockLoose(world, best, team.dir * 0.7, side * 0.8, speed * 0.36);
      ball.vy = 3.5;
      ball.kickLock = 0.35; ball.lockedKicker = best;
      world.emit('save', { player: best, parried: true });
      return;
    }
    takePossession(world, best);
    world.emit('save', { player: best, parried: false });
    return;
  }
  takePossession(world, best);
}

/** Keep the ball at the carrier's feet, a little ahead in the direction they face. */
export function dribble(world, dt) {
  const ball = world.ball;
  const p = ball.owner;
  if (!p) return;
  const speed = Math.hypot(p.vx, p.vz);
  const lead = 0.55 + Math.min(speed, 9) * 0.045;
  const tx = p.x + Math.cos(p.facing) * lead;
  const tz = p.z + Math.sin(p.facing) * lead;
  const k = Math.min(1, dt * 16);
  const nx = ball.x + (tx - ball.x) * k;
  const nz = ball.z + (tz - ball.z) * k;
  ball.vx = (nx - ball.x) / dt; ball.vz = (nz - ball.z) / dt;
  ball.x = nx; ball.z = nz;
  ball.y = BALL.radius; ball.vy = 0;
  spinTheBall(ball, dt);
}

function release(world, p, vx, vy, vz, spin = 0) {
  const ball = world.ball;
  ball.owner = null;
  ball.vx = vx; ball.vy = vy; ball.vz = vz;
  ball.spin = spin;
  ball.kickLock = KICK.receiveLock;
  ball.lockedKicker = p;
  ball.lastTouch = p;
  ball.y = Math.max(ball.y, BALL.radius + 0.01);
  p.kickAnim = 1;
  p.kickFoot = -p.kickFoot;
  p.facing = Math.atan2(vz, vx);
}

/**
 * The strike speed a rolling ball needs to cover `distance` and still arrive at `arrival` m/s,
 * from the rolling law in ball-physics (slowing by a + b*v each second).
 */
export function rollingPassSpeed(distance, arrival = 7) {
  const a = BALL.rollFriction, b = 0.22;
  const f = (v) => v / b - (a / (b * b)) * Math.log(a + b * v);
  const goal = distance + f(arrival);
  let lo = arrival, hi = 40;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < goal) lo = mid; else hi = mid;
  }
  return lo;
}

/** A ground pass to a team-mate, led to where they are running, weighted to arrive at a jog. */
export function passTo(world, p, mate, weight = 1) {
  const ball = world.ball;
  let tx = mate.x, tz = mate.z;
  const d0 = Math.hypot(tx - ball.x, tz - ball.z);
  const t = d0 / ((rollingPassSpeed(d0) + 7) / 2);
  tx += mate.vx * t * 0.85; tz += mate.vz * t * 0.85;
  const d = Math.hypot(tx - ball.x, tz - ball.z);
  const speed = clamp(rollingPassSpeed(d, 6.5 + d * 0.08) * weight, KICK.passMin, KICK.passMax);
  release(world, p, ((tx - ball.x) / d) * speed, 0, ((tz - ball.z) / d) * speed, 0);
  ball.y = BALL.radius;
  ball.intended = mate;
  world.pendingPass = { from: p, to: mate };
  p.stats.passes += 1;
  world.emit('pass', { player: p, to: mate, lofted: false });
}

/** A lofted ball that drops onto a point (crosses, switches of play, through balls over the top). */
export function loftTo(world, p, x, z, mate = null) {
  const ball = world.ball;
  const d = Math.max(4, Math.hypot(x - ball.x, z - ball.z));
  const hSpeed = clamp(KICK.loftPassSpeed + d * 0.16, 12, 26);
  const flight = d / hSpeed;
  const vy = (BALL.gravity * flight) / 2;
  const boost = 1 + BALL.airDrag * flight * 0.55;
  release(world, p, ((x - ball.x) / d) * hSpeed * boost, vy, ((z - ball.z) / d) * hSpeed * boost, 0);
  ball.intended = mate;
  if (mate) world.pendingPass = { from: p, to: mate };
  p.stats.passes += 1;
  world.emit('pass', { player: p, to: mate, lofted: true });
}

/**
 * A shot at a spot in the goal mouth (aimZ across, aimY up). Power (0..1) adds pace and rise; a
 * tired legs, a marker close by and a full-power strike all spread the shot. A finesse shot
 * trades pace for accuracy: it starts outside the post and curls back in.
 */
export function shootAt(world, p, aimZ, aimY, power, pressure = 0, finesse = false, kind = finesse ? 'finesse' : 'shot') {
  const ball = world.ball;
  const rng = world.rng;
  const team = world.teams[p.team];
  const gx = attackGoalX(team.dir);
  const tired = 1 - p.stamina / PLAYER.staminaMax;
  const range = Math.hypot(attackGoalX(team.dir) - ball.x, ball.z);
  let spread = 0.42 + range * 0.035 + pressure * 0.9 + tired * 0.7 + Math.max(0, power - 0.85) * 3.2;
  if (finesse) spread *= 0.5;
  const z = aimZ + rng.wobble() * spread;
  const y = clamp(aimY + rng.wobble() * spread * 0.45 + power * 0.25, 0.25, 3.4);
  const dx = gx - ball.x;
  const speed = (KICK.shotMin + (KICK.shotMax - KICK.shotMin) * power) * (finesse ? 0.8 : 1);
  const d0 = Math.hypot(dx, z - ball.z);
  const flight = d0 / (speed * (1 - BALL.airDrag * 0.25 * d0 / speed));
  // Spin that bends the ball back toward the middle of the goal, whichever end it is.
  const inward = -Math.sign(z || 1) * Math.sign(dx);
  const spinSize = finesse ? 1.5 : (0.1 + power * 0.2) * (0.5 + rng.next()) * (d0 > 14 ? 1 : 0.3);
  const spin = inward * spinSize;
  // Start the curler outside the target by about the distance the spin will bend it.
  const bend = 0.5 * spinSize * BALL.spinCurve * speed * 0.12 * flight * flight * 0.85;
  const startZ = z + Math.sign(z || 1) * bend;
  const dz = startZ - ball.z;
  const d = Math.hypot(dx, dz);
  const vy = (y - Math.max(BALL.radius, ball.y)) / flight + (BALL.gravity * flight) / 2;
  release(world, p, (dx / d) * speed, Math.min(vy, 9.5), (dz / d) * speed, spin);
  ball.intended = null;
  p.stats.shots += 1;
  world.teams[p.team].stats.shots += 1;
  const onFrame = Math.abs(z) < PITCH.goalWidth / 2 - 0.1 && y < PITCH.goalHeight - 0.05;
  world.lastShot = { player: p, team: p.team, onFrame, time: world.matchTime, at: world.time, power, saved: false, kind };
  if (onFrame) world.teams[p.team].stats.onTarget += 1;
  world.emit('shot', { player: p, power, kind });
}

const ACROBATIC_POWER = { bicycle: 0.74, volley: 0.86, header: 0.5 };

/**
 * A ball in the air at an attacker in front of goal: a bicycle kick with the back to goal and
 * the ball overhead, a diving header for a ball at head height, else a volley.
 */
export function acrobaticKind(world, p) {
  const ball = world.ball;
  const team = world.teams[p.team];
  const gx = attackGoalX(team.dir);
  const toGoal = Math.atan2(-ball.z, gx - p.x);
  const facingGoal = Math.cos(p.facing - toGoal);
  if (ball.y > 1.35 && facingGoal < -0.1) return 'bicycle';
  if (ball.y > 1.25) return 'header';
  return 'volley';
}

/** Strike a dropping ball first time: the shot leaves from where the ball is, in the air. */
export function acrobaticFinish(world, p, kind) {
  const ball = world.ball;
  const keeper = world.teams[1 - p.team].players[0];
  const side = keeper.z > 0 ? -1 : 1;
  const aimZ = side * (PITCH.goalWidth / 2 - 0.65) * world.rng.range(0.45, 1);
  const aimY = kind === 'header' ? world.rng.range(0.3, 0.9) : world.rng.range(0.5, 1.9);
  ball.owner = null;
  shootAt(world, p, aimZ, aimY, ACROBATIC_POWER[kind], kind === 'bicycle' ? 0.45 : 0.3, false, kind);
  p.kickAnim = 0;
  p.state = kind;
  p.stateTime = 0;
  p.vx *= 0.35; p.vz *= 0.35;
  // An overhead kick is struck facing away from the goal.
  if (kind === 'bicycle') p.facing += Math.PI;
  world.emit('acrobatic', { player: p, kind });
}

/** A defender heads a dropping ball away from his own goal, out toward the wings. */
export function headerClearance(world, p) {
  const team = world.teams[p.team];
  const ball = world.ball;
  const side = Math.sign(ball.z) || (world.rng.chance(0.5) ? 1 : -1);
  release(world, p, team.dir * world.rng.range(9, 14), 5.5, side * world.rng.range(3, 8), 0);
  p.kickAnim = 0;
  p.state = 'header';
  p.stateTime = 0;
  p.facing = Math.atan2(world.ball.vz, world.ball.vx);
  world.emit('clearance', { player: p });
}

/**
 * Who meets a ball in the air this step: attackers within reach of goal try an acrobatic finish,
 * defenders head it clear. The human's player only goes for it when the shoot button is down.
 */
export function resolveAerialBall(world) {
  const ball = world.ball;
  if (ball.owner || ball.inNet || world.phase !== 'play') return;
  if (ball.y < 0.85 || ball.y > 2.45 || ball.vy > 3) return;
  for (const p of world.players) {
    if (p.isKeeper || p.state !== 'run') continue;
    if (ball.kickLock > 0 && ball.lockedKicker === p) continue;
    const d = Math.hypot(ball.x - p.x, ball.z - p.z);
    if (d > 1.35) continue;
    const team = world.teams[p.team];
    const goalDist = Math.hypot(attackGoalX(team.dir) - p.x, p.z);
    const human = p === world.controlled && !world.autopilot && team.isHuman;
    if (goalDist < 21) {
      if (human ? !world.humanWantsShot : !world.rng.chance(ball.intended === p ? 0.55 : 0.3)) continue;
      acrobaticFinish(world, p, acrobaticKind(world, p));
      return;
    }
    const ownGoalDist = Math.hypot(-attackGoalX(team.dir) - p.x, p.z);
    if (ownGoalDist < 26 && !human && world.rng.chance(0.4)) {
      headerClearance(world, p);
      return;
    }
  }
}

/** A roulette: a 360-degree spin that shields the ball and rolls past a challenge. */
export function roulette(world, p) {
  if (p.skillCooldown > 0 || world.ball.owner !== p) return false;
  let near = null, nd = 3;
  for (const o of world.teams[1 - p.team].players) {
    const d = Math.hypot(o.x - p.x, o.z - p.z);
    if (d < nd) { nd = d; near = o; }
  }
  // Spin away from the nearest challenger, sideways to the way we are going.
  const fx = Math.cos(p.facing), fz = Math.sin(p.facing);
  let sx = -fz, sz = fx;
  if (near && (near.x - p.x) * sx + (near.z - p.z) * sz > 0) { sx = -sx; sz = -sz; }
  p.vx += sx * 3.2; p.vz += sz * 3.2;
  p.state = 'roulette';
  p.stateTime = 0;
  p.skillCooldown = 2.6;
  world.emit('skill', { player: p, kind: 'roulette' });
  return true;
}

/** A rainbow flick: the ball is flicked up from behind over the head of the man in front. */
export function rainbowFlick(world, p) {
  if (p.skillCooldown > 0 || world.ball.owner !== p) return false;
  const speed = Math.hypot(p.vx, p.vz);
  const fx = Math.cos(p.facing), fz = Math.sin(p.facing);
  release(world, p, fx * (speed + 3.6), 6.4, fz * (speed + 3.6), 0);
  world.ball.intended = p;
  world.ball.kickLock = 0.35;
  p.kickAnim = 0;
  p.state = 'flick';
  p.stateTime = 0;
  p.skillCooldown = 2.2;
  world.emit('skill', { player: p, kind: 'rainbow' });
  return true;
}

/** Knock the ball off its carrier, rolling away in the given direction. */
export function knockLoose(world, by, dirX, dirZ, speed) {
  const ball = world.ball;
  const victim = ball.owner;
  ball.owner = null;
  const len = Math.hypot(dirX, dirZ) || 1;
  ball.vx = (dirX / len) * speed; ball.vz = (dirZ / len) * speed; ball.vy = 1.2;
  ball.kickLock = 0.18;
  ball.lockedKicker = victim || null;
  ball.lastTouch = by;
  ball.intended = null;
  if (victim && victim !== by) { victim.state = 'stumble'; victim.stateTime = 0; }
}

/** A standing tackle: works best close, from the front or side, on a slow or tired dribbler. */
export function tryTackle(world, p) {
  const ball = world.ball;
  if (p.tackleCooldown > 0) return false;
  p.tackleCooldown = PLAYER.tackleCooldown;
  p.state = 'lunge'; p.stateTime = 0;
  const carrier = ball.owner;
  const dx = ball.x - p.x, dz = ball.z - p.z;
  const d = Math.hypot(dx, dz);
  p.facing = Math.atan2(dz, dx);
  p.vx += (dx / (d || 1)) * 4; p.vz += (dz / (d || 1)) * 4;
  if (!carrier || carrier.team === p.team || d > PLAYER.tackleRange) return false;
  if (carrier.state === 'roulette') {
    // Spun past: the tackle meets nothing.
    world.emit('tackle', { player: p, won: false });
    return false;
  }
  const carrierSpeed = Math.hypot(carrier.vx, carrier.vz);
  const behind = Math.cos(carrier.facing - Math.atan2(p.z - carrier.z, p.x - carrier.x)) < -0.4;
  let chance = 0.78 - d * 0.18 - carrierSpeed * 0.025 + (1 - carrier.stamina / 100) * 0.2 + (p.stamina / 100) * 0.08;
  if (behind) chance -= 0.25;
  const won = world.rng.chance(clamp(chance, 0.12, 0.9));
  world.emit('tackle', { player: p, won });
  if (!won) return false;
  p.stats.tackles += 1;
  world.teams[p.team].stats.tackles += 1;
  if (world.rng.chance(0.55)) {
    ball.owner = null;
    carrier.state = 'stumble'; carrier.stateTime = 0;
    takePossession(world, p);
  } else {
    knockLoose(world, p, dx + world.rng.wobble() * 0.6, dz + world.rng.wobble() * 0.6, 5.5);
  }
  return true;
}

/** A slide tackle: a long, committed lunge along the ground that pokes the ball away if it meets it. */
export function startSlide(world, p, dirX, dirZ) {
  if (p.tackleCooldown > 0 || p.state !== 'run') return false;
  const len = Math.hypot(dirX, dirZ) || 1;
  p.state = 'slide'; p.stateTime = 0; p.slideResolved = false;
  p.tackleCooldown = PLAYER.tackleCooldown * 1.6;
  const speed = 10.5;
  p.vx = (dirX / len) * speed; p.vz = (dirZ / len) * speed;
  p.facing = Math.atan2(dirZ, dirX);
  p.stamina = Math.max(0, p.stamina - 8);
  world.emit('slide', { player: p });
  return true;
}

/** While a slide is live, meeting a carried ball pokes it away from the dribbler. */
export function resolveSlideContact(world) {
  const ball = world.ball;
  const carrier = ball.owner;
  if (!carrier || carrier.state === 'roulette') return;
  for (const p of world.players) {
    if (p.state !== 'slide' || p.team === carrier.team || p.stateTime > 0.6 || p.slideResolved) continue;
    const d = Math.hypot(ball.x - p.x, ball.z - p.z);
    if (d > 1.15) continue;
    p.slideResolved = true;
    if (world.rng.chance(0.82)) {
      knockLoose(world, p, Math.cos(p.facing), Math.sin(p.facing), 7);
      p.stats.tackles += 1;
      world.teams[p.team].stats.tackles += 1;
      world.emit('tackle', { player: p, won: true, slide: true });
    }
  }
}
