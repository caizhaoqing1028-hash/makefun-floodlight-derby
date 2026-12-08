// Thousands of fans on the terraces, drawn as instanced meshes from the Blender-modelled fan
// (body and head, and a separate pair of arms) in club colours, animated on the GPU: an idle
// sway, arms that go up and wave as the ball nears goal, and a leap with both arms high for a goal.
import * as THREE from 'three';
import { modelLibrary } from './model-library.js';

const SHARED = `
attribute vec3 aFan;
uniform float uTime;
uniform vec2 uExcite;
varying float vFanY;
varying float vSkin;
float fanExcite() { return mix(uExcite.x, uExcite.y, aFan.y); }
float fanJump(float excite) { return max(0.0, sin(uTime * (7.0 + aFan.z * 3.0) + aFan.x * 6.283)) * 0.6 * excite; }
`;

function fanMaterial(uniforms, arms) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uExcite = uniforms.uExcite;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${SHARED}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float excite = fanExcite();
        vFanY = position.y;
        vSkin = aFan.z;
        ${arms ? `
        // Arms: swing up about the shoulder, higher and wilder with excitement.
        float s = sign(position.x);
        float wave = sin(uTime * (5.0 + aFan.z * 4.0) + aFan.x * 9.0);
        float raise = 0.12 + excite * (1.9 + 0.6 * wave) + step(0.93, aFan.x) * (1.2 + 0.5 * wave);
        vec2 rel = vec2(transformed.x - s * 0.22, transformed.y - 0.66);
        float a = s * raise;
        transformed.x = s * 0.22 + rel.x * cos(a) - rel.y * sin(a);
        transformed.y = 0.66 + rel.x * sin(a) + rel.y * cos(a);` : ''}
        transformed.y += sin(uTime * (1.3 + aFan.z) + aFan.x * 6.283) * 0.04 + fanJump(excite);
        transformed.x += sin(uTime * 2.0 + aFan.x * 12.0) * 0.04 * (0.4 + excite);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFanY;\nvarying float vSkin;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${arms ? '' : 'if (vFanY > 0.74) diffuseColor.rgb = mix(vec3(0.93, 0.74, 0.6), vec3(0.32, 0.2, 0.13), vSkin);'}`);
  };
  return mat;
}

/**
 * Seat fans on every stand. teams[0]'s fans fill the east end and lean to the east half of the
 * long stands; the away end is to the west.
 */
export function buildCrowd(scene, stadium, teams, random) {
  const uniforms = { uTime: { value: 0 }, uExcite: { value: new THREE.Vector2(0, 0) } };
  const seats = [];
  const spacing = 0.78;
  for (const s of stadium.seats) {
    s.stand.updateMatrixWorld(true);
    const rows = 12;
    const perRow = Math.floor((s.length - 2) / spacing);
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < perRow; i++) {
        if (random.next() < 0.08) continue;
        const lx = -s.length / 2 + 1 + i * spacing + (random.next() - 0.5) * 0.2;
        const ly = (r + 1) * (s.rise / rows);
        const lz = (r + 0.5) * (s.depth / rows);
        const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(s.stand.matrixWorld);
        let side;
        if (s.axis === 'east') side = random.next() < 0.9 ? 0 : 1;
        else if (s.axis === 'west') side = random.next() < 0.9 ? 1 : 0;
        else side = (v.x > 0 ? 0.65 : 0.35) > random.next() ? 0 : 1;
        // Face the pitch: the stand's local +z runs away from it.
        const face = s.stand.rotation.y + Math.PI;
        seats.push({ v, side, face, stand: s });
      }
    }
  }
  const count = seats.length;
  const lib = modelLibrary();
  let bodyGeo = lib && lib.get('fan_body');
  let armGeo = lib && lib.get('fan_arms');
  if (!bodyGeo) {
    bodyGeo = new THREE.CapsuleGeometry(0.21, 0.42, 2, 6);
    bodyGeo.translate(0, 0.43, 0);
  }
  if (!armGeo) {
    const l = new THREE.CapsuleGeometry(0.05, 0.36, 2, 6); l.translate(-0.22, 0.44, 0);
    const r = new THREE.CapsuleGeometry(0.05, 0.36, 2, 6); r.translate(0.22, 0.44, 0);
    armGeo = mergeTwo(l, r);
  }
  bodyGeo = bodyGeo.clone();
  armGeo = armGeo.clone();
  const fan = new Float32Array(count * 3);
  const bodies = new THREE.InstancedMesh(bodyGeo, fanMaterial(uniforms, false), count);
  const arms = new THREE.InstancedMesh(armGeo, fanMaterial(uniforms, true), count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const s = seats[i];
    const k = 0.92 + random.next() * 0.2;
    q.setFromAxisAngle(up, s.face);
    sc.set(k, k, k);
    m.compose(s.v, q, sc);
    bodies.setMatrixAt(i, m);
    arms.setMatrixAt(i, m);
    const palette = teams[s.side].fans;
    const roll = random.next();
    c.set(roll < 0.55 ? palette[0] : roll < 0.75 ? palette[1] : roll < 0.9 ? palette[2] : palette[3]);
    c.multiplyScalar(0.78 + random.next() * 0.3);
    bodies.setColorAt(i, c);
    arms.setColorAt(i, c);
    fan[i * 3] = random.next();
    fan[i * 3 + 1] = s.side;
    fan[i * 3 + 2] = random.next();
  }
  const attr = new THREE.InstancedBufferAttribute(fan, 3);
  bodyGeo.setAttribute('aFan', attr);
  armGeo.setAttribute('aFan', attr);
  scene.add(bodies);
  scene.add(arms);
  return { bodies, arms, uniforms, excite: [0, 0], count, seats };
}

function mergeTwo(a, b) {
  const pa = a.attributes.position.array, pb = b.attributes.position.array;
  const na = a.attributes.normal.array, nb = b.attributes.normal.array;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(pa.length + pb.length); pos.set(pa); pos.set(pb, pa.length);
  const nor = new Float32Array(na.length + nb.length); nor.set(na); nor.set(nb, na.length);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  const ia = a.index.array, ib = b.index.array, off = pa.length / 3;
  const idx = new Uint32Array(ia.length + ib.length);
  idx.set(ia);
  for (let i = 0; i < ib.length; i++) idx[ia.length + i] = ib[i] + off;
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

/** Ease each end's excitement toward its target, and advance the sway. */
export function updateCrowd(crowd, time, dt, targets) {
  for (let t = 0; t < 2; t++) {
    const k = targets[t] > crowd.excite[t] ? 6 : 0.9;
    crowd.excite[t] += (targets[t] - crowd.excite[t]) * Math.min(1, k * dt);
  }
  crowd.uniforms.uTime.value = time;
  crowd.uniforms.uExcite.value.set(crowd.excite[0], crowd.excite[1]);
}
