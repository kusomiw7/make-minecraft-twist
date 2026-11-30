// Feedback that is not the world: a pooled instanced burst of tiny cubes when a block breaks or
// is set, and a soft full-screen flash for damage and the gravity flip. The pool is fixed, so a
// long session allocates no new mesh per hit.
import * as THREE from 'three';

const MAX = 160;

export function createEffects(scene) {
  const geometry = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  const material = new THREE.MeshBasicMaterial({ toneMapped: false });
  const mesh = new THREE.InstancedMesh(geometry, material, MAX);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < MAX; i += 1) {
    mesh.setMatrixAt(i, hidden);
    mesh.setColorAt(i, new THREE.Color(0xffffff));
  }
  scene.add(mesh);

  const parts = [];
  for (let i = 0; i < MAX; i += 1) {
    parts.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 1 });
  }
  let next = 0;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  const flash = document.getElementById('flash');
  let flashTimer = 0;

  function burst(x, y, z, hex, count = 16, force = 4.6) {
    tint.setHex(hex);
    for (let n = 0; n < count; n += 1) {
      const index = next;
      const p = parts[index];
      next = (next + 1) % MAX;
      p.live = true;
      p.x = x + (Math.random() - 0.5) * 0.7;
      p.y = y + (Math.random() - 0.5) * 0.7;
      p.z = z + (Math.random() - 0.5) * 0.7;
      p.vx = (Math.random() - 0.5) * force;
      p.vy = Math.random() * force * 0.9 + 0.6;
      p.vz = (Math.random() - 0.5) * force;
      p.life = 0.5 + Math.random() * 0.55;
      p.max = p.life;
      p.size = 0.55 + Math.random() * 0.8;
      mesh.setColorAt(index, tint);
    }
    mesh.instanceColor.needsUpdate = true;
  }

  function screenFlash(strength = 0.5) {
    if (!flash) return;
    flash.style.background = strength > 0.7 ? '#ffe3c2' : '#ffffff';
    flash.style.opacity = String(strength);
    flashTimer = 0.09;
  }

  function update(dt) {
    let moved = false;
    for (let i = 0; i < MAX; i += 1) {
      const p = parts[i];
      if (!p.live) continue;
      moved = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.live = false;
        mesh.setMatrixAt(i, hidden);
        continue;
      }
      p.vy -= 19 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const fade = Math.min(1, p.life / p.max);
      p.vx *= 0.985;
      p.vz *= 0.985;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.life * 5, p.life * 4, 0);
      dummy.scale.setScalar(p.size * (0.35 + fade * 0.65));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    if (moved) mesh.instanceMatrix.needsUpdate = true;
    if (flashTimer > 0) {
      flashTimer -= dt;
      if (flashTimer <= 0 && flash) flash.style.opacity = '0';
    }
  }

  return { burst, screenFlash, update };
}
