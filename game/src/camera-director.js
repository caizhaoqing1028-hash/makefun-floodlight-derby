// Where the camera looks: a broadcast gantry that tracks the ball along the touchline, a wide
// tactical view of the whole pitch, a low player cam, a goal cam for celebrations and a slow
// orbit at full time. It eases between them and shakes on thunderous strikes.
import * as THREE from 'three';
import { PITCH } from './config.js';
import { clamp, lerp } from './pitch-math.js';

export const CAMERA_MODES = ['broadcast', 'wide', 'player'];
export const CAMERA_LABELS = { broadcast: 'Broadcast', wide: 'Tactical Wide', player: 'Player Cam' };

export function createCameraDirector(camera) {
  return {
    camera,
    mode: 'broadcast',
    focus: new THREE.Vector3(),
    eye: new THREE.Vector3(0, 30, 60),
    shake: 0,
    fov: 34,
    snap: true,
    override: null,
  };
}

/** The eye and focus a mode wants this frame. */
function framing(dir, world, time) {
  const ball = world.ball;
  const lead = 0.35;
  const bx = ball.x + ball.vx * lead, bz = ball.z + ball.vz * lead;
  if (dir.override) return dir.override(world, time);
  if (world.phase === 'goal') {
    const side = Math.sign(ball.x) || 1;
    const t = world.phaseTime;
    const angle = 0.65 - t * 0.12;
    const gx = side * (PITCH.halfLength - 6);
    return {
      eye: new THREE.Vector3(gx - side * Math.cos(angle) * 15, 5.5 + t * 0.6, Math.sin(angle) * 15 + 4),
      focus: new THREE.Vector3(side * (PITCH.halfLength - 9), 1.2, ball.z * 0.3),
      fov: 42,
    };
  }
  if (world.phase === 'fulltime' || world.phase === 'halftime') {
    const a = time * 0.06;
    return { eye: new THREE.Vector3(Math.sin(a) * 62, 34, Math.cos(a) * 52), focus: new THREE.Vector3(0, 0, 0), fov: 40 };
  }
  if (dir.mode === 'wide') {
    return {
      eye: new THREE.Vector3(clamp(bx * 0.35, -10, 10), 40, PITCH.halfWidth + 40),
      focus: new THREE.Vector3(clamp(bx * 0.4, -12, 12), 0, 1.5),
      fov: 40,
    };
  }
  if (dir.mode === 'player') {
    const c = world.controlled || ball.owner || world.players[6];
    const team = world.teams[c.team];
    return {
      eye: new THREE.Vector3(c.x - team.dir * 13, 7.5, c.z + 7),
      focus: new THREE.Vector3(c.x + team.dir * 9, 0.8, c.z * 0.85),
      fov: 46,
    };
  }
  return {
    eye: new THREE.Vector3(clamp(bx * 0.82, -PITCH.halfLength + 6, PITCH.halfLength - 6), 23, PITCH.halfWidth + 27),
    focus: new THREE.Vector3(clamp(bx * 0.9, -PITCH.halfLength + 4, PITCH.halfLength - 4), 0, clamp(bz * 0.4, -6, 6) + 1),
    fov: 36,
  };
}

export function updateCamera(dir, world, time, dt) {
  const want = framing(dir, world, time);
  const k = dir.snap ? 1 : 1 - Math.exp(-dt * (world.phase === 'play' ? 3.2 : 1.6));
  dir.snap = false;
  dir.eye.lerp(want.eye, k);
  dir.focus.lerp(want.focus, k);
  dir.fov = lerp(dir.fov, want.fov, k);
  const cam = dir.camera;
  cam.position.copy(dir.eye);
  if (dir.shake > 0) {
    const s = dir.shake * 0.25;
    cam.position.x += Math.sin(time * 61) * s;
    cam.position.y += Math.sin(time * 47) * s;
    dir.shake = Math.max(0, dir.shake - dt * 2.5);
  }
  cam.lookAt(dir.focus);
  if (Math.abs(cam.fov - dir.fov) > 0.01) { cam.fov = dir.fov; cam.updateProjectionMatrix(); }
}

/** Where on the grass the mouse points, for aiming. */
export function groundPointUnderMouse(camera, ndcX, ndcY) {
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
  const t = -ray.ray.origin.y / ray.ray.direction.y;
  if (!(t > 0)) return null;
  const p = ray.ray.origin.clone().addScaledVector(ray.ray.direction, t);
  return { x: p.x, z: p.z };
}
