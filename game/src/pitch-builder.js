// The pitch: a mown grass texture painted on a canvas with every marking (halfway line, centre
// circle, penalty and goal areas, spots, arcs, corner quadrants), and the two goals with posts,
// crossbar, stanchions and a net whose back bulges where the ball strikes it.
import * as THREE from 'three';
import { BALL, PITCH } from './config.js';

const PX_PER_M = 52;

function paintGrass(ctx, w, h, ox, oz) {
  const m = (v) => v * PX_PER_M;
  ctx.fillStyle = '#2a6f2f';
  ctx.fillRect(0, 0, w, h);
  // Mowing: wide stripes along the pitch, a fainter cross-cut, then speckle.
  const stripes = 14;
  const stripeW = PITCH.length / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? '#2f8a37' : '#37993f';
    ctx.fillRect(m(ox + i * stripeW), m(oz), m(stripeW) + 1, m(PITCH.width));
  }
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.035)';
    ctx.fillRect(m(ox), m(oz + (i * PITCH.width) / 8), m(PITCH.length), m(PITCH.width / 8) + 1);
  }
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  let seed = 7;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const n = ((seed >> 8) & 31) - 15;
    data[i] += n * 0.5; data[i + 1] += n; data[i + 2] += n * 0.35;
  }
  ctx.putImageData(img, 0, 0);
  // Worn goalmouths and centre spot.
  for (const [x, z, r] of [[0, 0, 5], [-PITCH.halfLength + 3, 0, 4.5], [PITCH.halfLength - 3, 0, 4.5]]) {
    const g = ctx.createRadialGradient(m(ox + PITCH.halfLength + x), m(oz + PITCH.halfWidth + z), 0, m(ox + PITCH.halfLength + x), m(oz + PITCH.halfWidth + z), m(r));
    g.addColorStop(0, 'rgba(120,110,60,0.28)');
    g.addColorStop(1, 'rgba(120,110,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

function paintMarkings(ctx, ox, oz) {
  const m = (v) => v * PX_PER_M;
  const X = (x) => m(ox + PITCH.halfLength + x);
  const Z = (z) => m(oz + PITCH.halfWidth + z);
  ctx.strokeStyle = 'rgba(248,252,246,0.94)';
  ctx.fillStyle = 'rgba(248,252,246,0.94)';
  ctx.lineWidth = m(PITCH.lineWidth);
  const L = PITCH.halfLength, W = PITCH.halfWidth;
  ctx.strokeRect(X(-L), Z(-W), m(PITCH.length), m(PITCH.width));
  ctx.beginPath(); ctx.moveTo(X(0), Z(-W)); ctx.lineTo(X(0), Z(W)); ctx.stroke();
  ctx.beginPath(); ctx.arc(X(0), Z(0), m(PITCH.centreRadius), 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(X(0), Z(0), m(0.3), 0, Math.PI * 2); ctx.fill();
  for (const s of [-1, 1]) {
    const line = s * L;
    const box = (depth, width) => {
      const x0 = s < 0 ? X(line) : X(line - depth);
      ctx.strokeRect(x0, Z(-width / 2), m(depth), m(width));
    };
    box(PITCH.penaltyDepth, PITCH.penaltyWidth);
    box(PITCH.goalAreaDepth, PITCH.goalAreaWidth);
    const spot = line - s * PITCH.penaltySpot;
    ctx.beginPath(); ctx.arc(X(spot), Z(0), m(0.28), 0, Math.PI * 2); ctx.fill();
    // The arc outside the box: the part of a circle round the spot beyond the box edge.
    const r = 7.2;
    const edge = PITCH.penaltyDepth - PITCH.penaltySpot;
    const a = Math.acos(edge / r);
    ctx.beginPath();
    if (s < 0) ctx.arc(X(spot), Z(0), m(r), -a, a);
    else ctx.arc(X(spot), Z(0), m(r), Math.PI - a, Math.PI + a);
    ctx.stroke();
    for (const t of [-1, 1]) {
      ctx.beginPath();
      const start = s < 0 ? (t < 0 ? 0 : -Math.PI / 2) : (t < 0 ? Math.PI / 2 : Math.PI);
      ctx.arc(X(line), Z(t * W), m(1), start, start + Math.PI / 2);
      ctx.stroke();
    }
  }
}

export function buildPitch(scene, renderer) {
  const totalL = PITCH.length + PITCH.runoff * 2;
  const totalW = PITCH.width + PITCH.runoff * 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(totalL * PX_PER_M);
  canvas.height = Math.round(totalW * PX_PER_M);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  paintGrass(ctx, canvas.width, canvas.height, PITCH.runoff, PITCH.runoff);
  paintMarkings(ctx, PITCH.runoff, PITCH.runoff);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  texture.generateMipmaps = true;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(totalL, totalW),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.92, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  // Track around the grass, under the stands.
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(totalL + 40, totalW + 40),
    new THREE.MeshStandardMaterial({ color: 0x1d2a26, roughness: 1 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  scene.add(apron);
  const goals = [-1, 1].map((side) => buildGoal(scene, side));
  const flags = buildCornerFlags(scene);
  return { ground, goals, flags };
}

function netTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 5;
  for (let i = 0; i <= 128; i += 32) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke();
    g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function buildGoal(scene, side) {
  const group = new THREE.Group();
  const line = side * PITCH.halfLength;
  const half = PITCH.goalWidth / 2;
  const H = PITCH.goalHeight, D = PITCH.goalDepth;
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.1, emissive: 0x333333 });
  const bar = (len, r = 0.075) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), frameMat);
  for (const t of [-1, 1]) {
    const post = bar(H + 0.075);
    post.position.set(line, (H + 0.075) / 2, t * half);
    post.castShadow = true;
    group.add(post);
    const back = bar(H * 0.92, 0.035);
    back.position.set(line + side * D, (H * 0.92) / 2, t * half);
    group.add(back);
    const stay = bar(Math.hypot(D, H * 0.08), 0.035);
    stay.position.set(line + side * D / 2, H * 0.96, t * half);
    stay.rotation.z = Math.PI / 2 - side * Math.atan2(H * 0.08, D);
    group.add(stay);
  }
  const crossbar = bar(PITCH.goalWidth + 0.15);
  crossbar.rotation.x = Math.PI / 2;
  crossbar.position.set(line, H, 0);
  crossbar.castShadow = true;
  group.add(crossbar);

  const tex = netTexture();
  const netMat = new THREE.MeshStandardMaterial({ map: tex, alphaMap: tex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide, color: 0xf2f6ff, roughness: 0.8, depthWrite: false });
  // Back net: a grid we can push out where the ball hits.
  const backGeo = new THREE.PlaneGeometry(PITCH.goalWidth, H * 0.92, 28, 10);
  const backTex = tex.clone(); backTex.needsUpdate = true; backTex.repeat.set(PITCH.goalWidth * 3.4, H * 3.4);
  const backMat = netMat.clone(); backMat.map = backTex; backMat.alphaMap = backTex;
  const backNet = new THREE.Mesh(backGeo, backMat);
  backNet.rotation.y = Math.PI / 2;
  backNet.position.set(line + side * D, (H * 0.92) / 2, 0);
  group.add(backNet);
  const base = backGeo.attributes.position.array.slice();
  for (const t of [-1, 1]) {
    const sideTex = tex.clone(); sideTex.needsUpdate = true; sideTex.repeat.set(D * 3.4, H * 3.4);
    const m = netMat.clone(); m.map = sideTex; m.alphaMap = sideTex;
    const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(D, H), m);
    sideNet.position.set(line + side * D / 2, H / 2, t * half);
    group.add(sideNet);
  }
  const roofTex = tex.clone(); roofTex.needsUpdate = true; roofTex.repeat.set(D * 3.4, PITCH.goalWidth * 3.4);
  const roofMat = netMat.clone(); roofMat.map = roofTex; roofMat.alphaMap = roofTex;
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(D, PITCH.goalWidth), roofMat);
  roof.rotation.x = -Math.PI / 2;
  roof.position.set(line + side * D / 2, H * 0.98, 0);
  group.add(roof);
  scene.add(group);
  return { side, group, backNet, base, line };
}

/** Bulge the back net around the point the ball struck, rippling back out over a second. */
export function updateGoalNets(goals, ball) {
  for (const goal of goals) {
    const pos = goal.backNet.geometry.attributes.position;
    const hit = ball.netHit && ball.netHit.side === goal.side ? ball.netHit : null;
    const arr = pos.array;
    if (!hit && !goal.dirty) continue;
    goal.dirty = !!hit;
    const age = hit ? hit.age : 9;
    const envelope = hit ? Math.exp(-age * 2.2) * Math.cos(age * 9) : 0;
    const amount = hit ? Math.min(1.3, hit.power * 0.06) * envelope : 0;
    const hy = hit ? hit.y - (PITCH.goalHeight * 0.92) / 2 : 0;
    // The plane is turned a quarter round y: its local x runs across the goal (world -z).
    const hz = hit ? -hit.z * (goal.side > 0 ? 1 : 1) : 0;
    for (let i = 0; i < arr.length; i += 3) {
      const lx = goal.base[i], ly = goal.base[i + 1];
      const d2 = (lx - hz) ** 2 + (ly - hy) ** 2;
      const push = amount * Math.exp(-d2 / 1.1);
      arr[i] = lx; arr[i + 1] = ly;
      arr[i + 2] = goal.base[i + 2] - push * goal.side * -1;
    }
    pos.needsUpdate = true;
    goal.backNet.geometry.computeVertexNormals();
  }
  void BALL;
}

function buildCornerFlags(scene) {
  const flags = [];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.5 });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xffd23f, side: THREE.DoubleSide, emissive: 0x442200, roughness: 0.6 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.6, 6), poleMat);
    pole.position.set(sx * PITCH.halfLength, 0.8, sz * PITCH.halfWidth);
    pole.castShadow = true;
    scene.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.32, 4, 1), flagMat);
    flag.position.set(sx * PITCH.halfLength + 0.23, 1.44, sz * PITCH.halfWidth);
    scene.add(flag);
    flags.push(flag);
  }
  return flags;
}
