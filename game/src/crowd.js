// Thousands of fans on the terraces, drawn as two instanced meshes (bodies in club colours, heads)
// and animated on the GPU: an idle sway, a roar that lifts them on a chance, and a leap for a goal.
import * as THREE from 'three';

function fanMaterial(color, uniforms) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uExcite = uniforms.uExcite;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aFan;\nuniform float uTime;\nuniform vec2 uExcite;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float side = aFan.y;
        float excite = mix(uExcite.x, uExcite.y, side);
        float phase = aFan.x;
        float idle = sin(uTime * (1.3 + aFan.z) + phase * 6.283) * 0.05;
        float jump = max(0.0, sin(uTime * (7.0 + aFan.z * 3.0) + phase * 6.283)) * 0.75 * excite;
        transformed.y += idle + jump;
        transformed.x += sin(uTime * 2.0 + phase * 12.0) * 0.04 * (0.4 + excite);`);
  };
  return mat;
}

/**
 * Seat fans on every stand. teams[0] is home: its fans fill the east end and most of the main
 * stand; the away end is to the west.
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
        if (random.next() < 0.1) continue;
        const lx = -s.length / 2 + 1 + i * spacing + (random.next() - 0.5) * 0.2;
        const ly = (r + 1) * (s.rise / rows);
        const lz = (r + 0.5) * (s.depth / rows);
        const v = new THREE.Vector3(lx, ly, lz).applyMatrix4(s.stand.matrixWorld);
        // Which club this fan follows, by end of the ground and a little mixing.
        let side;
        if (s.axis === 'east') side = random.next() < 0.88 ? 0 : 1;
        else if (s.axis === 'west') side = random.next() < 0.88 ? 1 : 0;
        else side = (lx > 0 ? 0.62 : 0.38) > random.next() ? 0 : 1;
        seats.push({ v, side });
      }
    }
  }
  const count = seats.length;
  const bodyGeo = new THREE.CapsuleGeometry(0.21, 0.42, 2, 6);
  bodyGeo.translate(0, 0.43, 0);
  const headGeo = new THREE.SphereGeometry(0.15, 8, 6);
  headGeo.translate(0, 0.98, 0);
  const fan = new Float32Array(count * 3);
  const bodies = new THREE.InstancedMesh(bodyGeo, fanMaterial(0xffffff, uniforms), count);
  const heads = new THREE.InstancedMesh(headGeo, fanMaterial(0xffffff, uniforms), count);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const skins = ['#f1c7a5', '#d9a07b', '#a86b4a', '#7a4a32', '#e8b896', '#5c3826'];
  for (let i = 0; i < count; i++) {
    const s = seats[i];
    const scale = 0.9 + random.next() * 0.22;
    m.makeScale(scale, scale, scale);
    m.setPosition(s.v);
    bodies.setMatrixAt(i, m);
    heads.setMatrixAt(i, m);
    const palette = teams[s.side].fans;
    const roll = random.next();
    c.set(roll < 0.55 ? palette[0] : roll < 0.75 ? palette[1] : roll < 0.9 ? palette[2] : palette[3]);
    c.multiplyScalar(0.75 + random.next() * 0.35);
    bodies.setColorAt(i, c);
    c.set(random.pick(skins));
    heads.setColorAt(i, c);
    fan[i * 3] = random.next();
    fan[i * 3 + 1] = s.side;
    fan[i * 3 + 2] = random.next();
  }
  const attr = new THREE.InstancedBufferAttribute(fan, 3);
  bodyGeo.setAttribute('aFan', attr);
  headGeo.setAttribute('aFan', attr);
  bodies.instanceMatrix.needsUpdate = true;
  scene.add(bodies);
  scene.add(heads);
  return { bodies, heads, uniforms, excite: [0, 0], count };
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
