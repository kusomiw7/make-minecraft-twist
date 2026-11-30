// Everything that is feedback rather than world: a fixed pool of instanced debris cubes for blocks
// broken and set, and a soft full-screen flash for damage and for turning gravity over. The pool is
// allocated once, so a long session never builds a mesh per hit.
import * as THREE from 'three';

const CUBES = 160;
const DEBRIS_GRAVITY = 19;
const GRAIN = 0.16; // edge length of one debris cube

export function createEffects(scene) {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(GRAIN, GRAIN, GRAIN),
    new THREE.MeshBasicMaterial({ toneMapped: false }),
    CUBES,
  );
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;

  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  const white = new THREE.Color(0xffffff);
  for (let i = 0; i < CUBES; i += 1) {
    mesh.setMatrixAt(i, hidden);
    mesh.setColorAt(i, white);
  }
  scene.add(mesh);

  // One record per cube; `live` is the only field that must be read every frame.
  const grains = [];
  for (let i = 0; i < CUBES; i += 1) {
    grains.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, span: 1, size: 1 });
  }
  let slot = 0;

  const scratch = new THREE.Object3D();
  const tint = new THREE.Color();

  const flashEl = document.getElementById('flash');
  let flashRemaining = 0;

  /** Spray `count` little cubes out of a world point, coloured like the block that made them. */
  function burst(x, y, z, hex, count = 16, force = 4.6) {
    tint.setHex(hex);
    for (let n = 0; n < count; n += 1) {
      const index = slot;
      const grain = grains[index];
      slot = (slot + 1) % CUBES;
      grain.live = true;
      grain.x = x + (Math.random() - 0.5) * 0.7;
      grain.y = y + (Math.random() - 0.5) * 0.7;
      grain.z = z + (Math.random() - 0.5) * 0.7;
      grain.vx = (Math.random() - 0.5) * force;
      grain.vy = Math.random() * force * 0.9 + 0.6;
      grain.vz = (Math.random() - 0.5) * force;
      grain.life = 0.5 + Math.random() * 0.55;
      grain.span = grain.life;
      grain.size = 0.55 + Math.random() * 0.8;
      mesh.setColorAt(index, tint);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  /** Wipe the screen for a beat; a strong flash is warm rather than plain white. */
  function screenFlash(strength = 0.5) {
    if (!flashEl) return;
    flashEl.style.background = strength > 0.7 ? '#ffe3c2' : '#ffffff';
    flashEl.style.opacity = String(strength);
    flashRemaining = 0.09;
  }

  function update(dt) {
    let moved = false;
    for (let i = 0; i < CUBES; i += 1) {
      const grain = grains[i];
      if (!grain.live) continue;
      moved = true;
      grain.life -= dt;
      if (grain.life <= 0) {
        grain.live = false;
        mesh.setMatrixAt(i, hidden);
        continue;
      }
      grain.vy -= DEBRIS_GRAVITY * dt;
      grain.x += grain.vx * dt;
      grain.y += grain.vy * dt;
      grain.z += grain.vz * dt;
      grain.vx *= 0.985;
      grain.vz *= 0.985;
      const left = Math.min(1, grain.life / grain.span);
      scratch.position.set(grain.x, grain.y, grain.z);
      scratch.rotation.set(grain.life * 5, grain.life * 4, 0);
      scratch.scale.setScalar(grain.size * (0.35 + left * 0.65));
      scratch.updateMatrix();
      mesh.setMatrixAt(i, scratch.matrix);
    }
    if (moved) mesh.instanceMatrix.needsUpdate = true;
    if (flashRemaining > 0) {
      flashRemaining -= dt;
      if (flashRemaining <= 0 && flashEl) flashEl.style.opacity = '0';
    }
  }

  return { burst, screenFlash, update };
}
