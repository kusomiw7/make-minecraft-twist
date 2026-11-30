// The whole visible world. Each island is merged into one mesh with hidden faces culled, so many
// thousands of cubes cost a single draw call; sunstone seams get a second, unlit mesh so they read
// as burning rather than lit. Around the voxels: a dusk dome with stars and a low sun, a few far
// islets, a living layer of grass, hanging crystals and drifting spores, and the little delver with
// a lantern. The follow camera knows which way gravity points, and a wireframe box marks the block
// under the crosshair.
import * as THREE from 'three';
import { BLOCK_BY_ID, CAMERA, GEM_TINT, PLAYER } from './config.js';
import { createRandom, createWorld, hash2, unpackKey } from './world.js';

/**
 * One cube face: outward normal, light shade and its four corners wound counter-clockwise when seen
 * from outside. The shades fake a key light from above, so one flat colour per block is enough.
 */
function face(nx, ny, nz, shade, a, b, c, d) {
  return { normal: [nx, ny, nz], shade, corners: [a, b, c, d] };
}

const FACES = [
  face(0, 1, 0, 1.0, [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]),
  face(0, -1, 0, 0.64, [0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]),
  face(1, 0, 0, 0.86, [1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]),
  face(-1, 0, 0, 0.76, [0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]),
  face(0, 0, 1, 0.82, [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]),
  face(0, 0, -1, 0.7, [0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]),
];

/** An empty position/normal/colour/index bundle. */
function emptyMeshData() {
  return { positions: [], normals: [], colors: [], indices: [] };
}

/**
 * Every exposed face of the cells `wanted` accepts, as flat arrays. A face with a solid neighbour is
 * skipped, which is what lets a whole island be one geometry. `world` is the sparse voxel map.
 */
function collectFaces(world, wanted) {
  const data = emptyMeshData();
  const tint = new THREE.Color();
  let quads = 0;
  for (const [cell, id] of world.blocks) {
    const block = BLOCK_BY_ID.get(id);
    if (!block?.solid || !wanted(block)) continue;
    const [x, y, z] = unpackKey(cell);
    // A tiny per-cell brightness step keeps long flat walls from looking printed.
    const grain = 0.95 + ((Math.imul(x * 7 + z * 13 + y * 23, 2654435761) >>> 0) % 100) / 1000;
    tint.setHex(block.color);
    for (const faceDef of FACES) {
      const [nx, ny, nz] = faceDef.normal;
      if (world.isSolid(x + nx, y + ny, z + nz)) continue;
      const light = faceDef.shade * grain;
      for (const corner of faceDef.corners) {
        data.positions.push(x + corner[0], y + corner[1], z + corner[2]);
        data.normals.push(nx, ny, nz);
        data.colors.push(tint.r * light, tint.g * light, tint.b * light);
      }
      data.indices.push(quads * 4, quads * 4 + 1, quads * 4 + 2, quads * 4, quads * 4 + 2, quads * 4 + 3);
      quads += 1;
    }
  }
  return data;
}

/** Turn a bundle of arrays into a drawable BufferGeometry. */
function meshGeometry(data) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3));
  geometry.setIndex(data.indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** A soft radial dot painted on a canvas: sparks, halos and spores, with no image file shipped. */
function radialDot() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const paint = canvas.getContext('2d');
  const halo = paint.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  halo.addColorStop(0, 'rgba(255,255,255,1)');
  halo.addColorStop(0.45, 'rgba(255,235,200,0.55)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  paint.fillStyle = halo;
  paint.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** The dusk dome: violet overhead, ember at the horizon, a sun bank and stars above. */
function addSky(scene, dot) {
  const radius = 300;
  const geometry = new THREE.SphereGeometry(radius, 32, 20);
  const zenith = new THREE.Color(0x101a44);
  const belt = new THREE.Color(0x533a78);
  const ember = new THREE.Color(0xf08a63);
  const abyss = new THREE.Color(0x2a1e45);
  const mix = new THREE.Color();
  const position = geometry.attributes.position;
  const colors = [];
  for (let i = 0; i < position.count; i += 1) {
    const height = position.getY(i) / radius;
    if (height >= 0) mix.copy(belt).lerp(zenith, Math.min(1, height * 1.5));
    else mix.copy(ember).lerp(abyss, Math.min(1, -height * 3.4));
    // Sun glow, strongest just below the horizon toward +x.
    const glow = Math.max(0, 1 - Math.abs(height + 0.06) * 8)
      * Math.max(0, position.getX(i) / radius) * 0.28;
    colors.push(mix.r + glow, mix.g + glow * 0.55, mix.b + glow * 0.2);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false,
  }));
  dome.name = 'dusk-dome';
  scene.add(dome);

  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(9.5, 48),
    new THREE.MeshBasicMaterial({
      color: 0xffc178, fog: false, transparent: true, opacity: 0.95, toneMapped: false,
    }),
  );
  sun.position.set(150, 34, -190);
  sun.lookAt(0, 12, 0);
  scene.add(sun);

  const bank = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dot, color: 0xff9e58, transparent: true, opacity: 0.62,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
  }));
  bank.position.copy(sun.position);
  bank.scale.set(120, 120, 1);
  scene.add(bank);

  const stars = [];
  for (let i = 0; i < 320; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.25 + Math.random() * 0.75);
    stars.push(
      Math.sin(phi) * Math.cos(theta) * radius,
      Math.cos(phi) * radius,
      Math.sin(phi) * Math.sin(theta) * radius,
    );
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
  scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({
    color: 0xfff0d2, size: 1.7, sizeAttenuation: true, transparent: true, opacity: 0.85,
    fog: false, depthWrite: false,
  })));
}

/** A lumpy islet built from its own cell set: scenery only, no collision. */
function isletGeometry(spec) {
  const data = emptyMeshData();
  const tint = new THREE.Color(spec.color);
  const cells = new Set();
  const radius = Math.ceil(spec.r);
  for (let x = -radius; x <= radius; x += 1) {
    for (let z = -radius; z <= radius; z += 1) {
      const out = Math.hypot(x, z) / spec.r;
      if (out > 1) continue;
      const cap = Math.round((1 - out ** 2) * spec.r * 0.7 + Math.random() * 0.6);
      const base = -Math.round((1 - out) * spec.r * 0.8);
      for (let y = base; y <= cap; y += 1) cells.add(`${x},${y},${z}`);
    }
  }
  let quads = 0;
  for (const cell of cells) {
    const [x, y, z] = cell.split(',').map(Number);
    for (const faceDef of FACES) {
      const [nx, ny, nz] = faceDef.normal;
      if (cells.has(`${x + nx},${y + ny},${z + nz}`)) continue;
      const shade = faceDef.shade * (0.9 + ((Math.abs(x * 13 + y * 7 + z * 3) % 9) / 9) * 0.18);
      for (const corner of faceDef.corners) {
        data.positions.push(x + corner[0], y + corner[1], z + corner[2]);
        data.normals.push(nx, ny, nz);
        data.colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
      }
      data.indices.push(quads * 4, quads * 4 + 1, quads * 4 + 2, quads * 4, quads * 4 + 2, quads * 4 + 3);
      quads += 1;
    }
  }
  return meshGeometry(data);
}

const ISLET_SPECS = [
  { x: -58, y: 14, z: -44, r: 4.2, color: 0x6f6388 },
  { x: 52, y: 52, z: -38, r: 3.4, color: 0x7c7498 },
  { x: -44, y: 5, z: 52, r: 3.0, color: 0x8a6d63 },
  { x: -46, y: 56, z: 30, r: 2.6, color: 0x6a6489 },
];

function addIslets(scene) {
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  for (const spec of ISLET_SPECS) {
    const mesh = new THREE.Mesh(isletGeometry(spec), stone);
    mesh.position.set(spec.x, spec.y, spec.z);
    scene.add(mesh);
  }
}

/** The delver: a hooded box figure with a glowing visor, a pack and a hand lantern. */
function buildDelver() {
  const group = new THREE.Group();
  group.name = 'delver';
  const cloak = new THREE.MeshStandardMaterial({ color: 0x3f9aa0, roughness: 0.75, metalness: 0.05 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x27606b, roughness: 0.88 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xffc46b, roughness: 0.45, metalness: 0.3 });
  const visor = new THREE.MeshBasicMaterial({ color: 0x9ffff0 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffcf86 });

  function add(w, h, d, material, x, y, z, shadow = true) {
    const piece = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    piece.position.set(x, y, z);
    piece.castShadow = shadow;
    group.add(piece);
    return piece;
  }

  add(0.46, 0.6, 0.32, cloak, 0, 0.98, 0); // torso
  add(0.5, 0.12, 0.36, brass, 0, 0.7, 0); // belt
  add(0.44, 0.42, 0.4, cloth, 0, 1.44, 0); // hood
  add(0.34, 0.12, 0.05, visor, 0, 1.47, 0.21, false);
  add(0.36, 0.1, 0.34, brass, 0, 1.68, -0.03);
  add(0.3, 0.34, 0.18, brass, 0, 1.0, -0.24); // pack
  add(0.12, 0.12, 0.12, lamp, 0.2, 0.86, -0.3);

  const legLeft = add(0.17, 0.52, 0.2, cloth, -0.13, 0.4, 0);
  const legRight = add(0.17, 0.52, 0.2, cloth, 0.13, 0.4, 0);
  const armLeft = add(0.14, 0.46, 0.18, cloak, -0.31, 1.0, 0.02);
  const armRight = add(0.14, 0.46, 0.18, cloak, 0.31, 1.0, 0.02);
  const pick = add(0.07, 0.42, 0.07, brass, 0.36, 0.86, 0.12);
  pick.rotation.z = -0.25;

  group.userData = { legLeft, legRight, armLeft, armRight };
  return group;
}

/** Build the stage: renderer, scene, lights, island meshes, avatar, camera and highlight box. */
export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.42;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x3b2f57, 80, 230);
  const sparkle = radialDot();
  addSky(scene, sparkle);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 420);
  camera.position.set(0, 18, 26);

  scene.add(new THREE.HemisphereLight(0xc9dbff, 0x8a5f4a, 2.1));

  const key = new THREE.DirectionalLight(0xffe6c4, 3.15);
  key.position.set(14, 26, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 80;
  key.shadow.camera.left = -16;
  key.shadow.camera.right = 16;
  key.shadow.camera.top = 16;
  key.shadow.camera.bottom = -16;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.075;
  scene.add(key, key.target);

  const rim = new THREE.DirectionalLight(0x8fa8ff, 1.1);
  rim.position.set(-18, -6, -16);
  scene.add(rim);

  const bounce = new THREE.DirectionalLight(0xffb27a, 0.5);
  bounce.position.set(-8, -18, 6);
  scene.add(bounce);

  const lantern = new THREE.PointLight(0xffcf9a, 14, 11, 2);
  lantern.name = 'delver-lantern';
  scene.add(lantern);

  const stoneMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0.02 });
  const seamMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const isles = new THREE.Mesh(meshGeometry(emptyMeshData()), stoneMaterial);
  isles.name = 'loamfall-and-reach';
  isles.castShadow = true;
  isles.receiveShadow = true;
  const seams = new THREE.Mesh(meshGeometry(emptyMeshData()), seamMaterial);
  seams.name = 'sunstone-seams';
  scene.add(isles, seams);

  addIslets(scene);

  const delver = buildDelver();
  delver.scale.setScalar(1.05);
  scene.add(delver);

  const highlight = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.005, 1.005, 1.005)),
    new THREE.LineBasicMaterial({ color: 0xffc06a, transparent: true, opacity: 0.95 }),
  );
  highlight.name = 'block-highlight';
  highlight.visible = false;
  scene.add(highlight);

  const beaconGeometry = new THREE.OctahedronGeometry(0.2, 0);
  let beaconGroup = new THREE.Group();
  const beacons = [];
  scene.add(beaconGroup);

  let world = null;
  let clock = 0;
  let flora = null;
  let spores = null;

  /**
   * The living layer over the voxels: instanced grass blades and the odd blossom on Loamfall's turf,
   * glowing crystals hanging off the Reach, and slow spores in the hollow. A handful of draw calls,
   * and none of it costs collision.
   */
  function plantFlora(w) {
    flora = new THREE.Group();
    flora.name = 'isle-flora';
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    const blades = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.055, 1, 0.055),
      new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0 }),
      900,
    );
    let bladeCount = 0;
    for (const [cell, id] of w.blocks) {
      if (id !== 1 || bladeCount > 880) continue;
      const [x, y, z] = unpackKey(cell);
      if (w.isSolid(x, y + 1, z)) continue;
      const roll = hash2(x * 3 + 1, z * 5, 23);
      if (roll > 0.5) continue;
      const tuft = 1 + Math.floor(hash2(x, z, 29) * 3);
      for (let t = 0; t < tuft && bladeCount < 900; t += 1) {
        const rx = hash2(x + t * 7, z, 31);
        const rz = hash2(x, z + t * 11, 37);
        const height = 0.12 + hash2(x + t, z + t, 41) * 0.3;
        dummy.position.set(x + 0.16 + rx * 0.68, y + 1 + height / 2, z + 0.16 + rz * 0.68);
        dummy.rotation.set((rx - 0.5) * 0.55, rx * Math.PI * 2, (rz - 0.5) * 0.55);
        dummy.scale.set(1, height, 1);
        dummy.updateMatrix();
        blades.setMatrixAt(bladeCount, dummy.matrix);
        tint.setHSL(0.235 + rx * 0.045, 0.66, 0.2 + rz * 0.16);
        blades.setColorAt(bladeCount, tint);
        bladeCount += 1;
      }
      if (hash2(x, z, 43) > 0.965 && bladeCount < 900) {
        // A flat blossom floating just over the turf.
        dummy.position.set(x + 0.5, y + 1.16, z + 0.5);
        dummy.rotation.set(0, roll * 6, 0);
        dummy.scale.set(1.7, 0.11, 1.7);
        dummy.updateMatrix();
        blades.setMatrixAt(bladeCount, dummy.matrix);
        tint.setHex(hash2(x, z, 47) > 0.5 ? 0xffc25e : 0xffb7cf);
        blades.setColorAt(bladeCount, tint);
        bladeCount += 1;
      }
    }
    blades.count = bladeCount;
    blades.instanceMatrix.needsUpdate = true;
    if (blades.instanceColor) blades.instanceColor.needsUpdate = true;
    blades.frustumCulled = false;
    flora.add(blades);

    const crystals = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.94 }),
      220,
    );
    let crystalCount = 0;
    const glowSprites = new THREE.Group();
    for (const [cell, id] of w.blocks) {
      if (crystalCount > 210) break;
      if (id !== 6 && id !== 10) continue;
      const [x, y, z] = unpackKey(cell);
      if (y < 21 || w.isSolid(x, y - 1, z)) continue;
      const pick = hash2(x * 7, z * 3, 53);
      if (pick < 0.9) continue;
      const length = 0.4 + hash2(x, z, 59) * 0.8;
      dummy.position.set(x + 0.5, y - length * 0.6 - 0.15, z + 0.5);
      dummy.rotation.set(0, pick * 9, (hash2(x, z, 61) - 0.5) * 0.5);
      dummy.scale.set(0.14 + hash2(x, z, 67) * 0.11, length, 0.14 + hash2(x, z, 71) * 0.11);
      dummy.updateMatrix();
      crystals.setMatrixAt(crystalCount, dummy.matrix);
      tint.setHex(hash2(x, z, 73) > 0.5 ? 0x8ffff0 : 0x63d9ef);
      crystals.setColorAt(crystalCount, tint);
      crystalCount += 1;
      if (glowSprites.children.length < 14) {
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: sparkle, color: 0x6ff0ff, transparent: true, opacity: 0.5,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        glow.position.copy(dummy.position);
        glow.scale.set(1.4, 1.4, 1);
        glowSprites.add(glow);
      }
    }
    crystals.count = crystalCount;
    crystals.instanceMatrix.needsUpdate = true;
    if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;
    crystals.frustumCulled = false;
    flora.add(crystals, glowSprites);

    const sporePositions = [];
    for (let i = 0; i < 260; i += 1) {
      const angle = hash2(i, 1, 7) * Math.PI * 2;
      const radius = 6 + hash2(i, 2, 11) * 26;
      sporePositions.push(Math.cos(angle) * radius, -4 + hash2(i, 3, 13) * 62, Math.sin(angle) * radius);
    }
    const sporeGeometry = new THREE.BufferGeometry();
    sporeGeometry.setAttribute('position', new THREE.Float32BufferAttribute(sporePositions, 3));
    spores = new THREE.Points(sporeGeometry, new THREE.PointsMaterial({
      map: sparkle, color: 0xffd9a0, size: 0.42, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    }));
    spores.name = 'spores';
    flora.add(spores);

    scene.add(flora);
  }

  /** Re-merge both island meshes after an edit and re-place a beacon at every uncollected seam. */
  function syncWorld(nextWorld) {
    world = nextWorld;
    isles.geometry.dispose();
    isles.geometry = meshGeometry(collectFaces(world, (block) => !block.gem));
    seams.geometry.dispose();
    seams.geometry = meshGeometry(collectFaces(world, (block) => !!block.gem));

    beaconGroup.removeFromParent();
    beaconGroup = new THREE.Group();
    beacons.length = 0;
    for (const gem of world.gems) {
      if (world.get(gem.x, gem.y, gem.z) !== gem.kind) continue;
      const tint = GEM_TINT[gem.island];
      const overhead = gem.island === 'sky';
      const spot = new THREE.Vector3(gem.x + 0.5, gem.y + (overhead ? -1.15 : 1.7), gem.z + 0.5);
      const phase = Math.random() * Math.PI * 2;
      const shard = new THREE.Mesh(beaconGeometry, new THREE.MeshBasicMaterial({ color: tint.core }));
      shard.position.copy(spot);
      shard.userData = { base: spot.y, phase, overhead };
      beaconGroup.add(shard);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sparkle, color: tint.glow, transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      glow.scale.set(1.7, 1.7, 1);
      glow.position.copy(spot);
      glow.userData = shard.userData;
      beaconGroup.add(glow);
      beacons.push(shard, glow);
    }
    scene.add(beaconGroup);
    if (!flora) plantFlora(world);
  }

  /** Third-person camera behind the delver, rolled under it when gravity points up. */
  function placeCamera(player, yaw, pitch, dt) {
    const spread = Math.cos(pitch);
    const offset = new THREE.Vector3(
      Math.sin(yaw) * spread,
      Math.sin(pitch) * player.gravity,
      Math.cos(yaw) * spread,
    ).multiplyScalar(CAMERA.distance);
    const focus = new THREE.Vector3(player.x, player.y + PLAYER.height * 0.62, player.z);
    const wanted = focus.clone().add(offset);
    // Pull the camera in when an island sits between it and the delver.
    const ray = wanted.clone().sub(focus);
    const span = ray.length();
    ray.normalize();
    const hit = world?.raycast(focus, ray, span);
    if (hit) wanted.copy(focus).add(ray.multiplyScalar(Math.max(1.6, hit.dist - 0.45)));
    // Frame-rate independent easing: the same settle time at 30 or 144 Hz.
    camera.position.lerp(wanted, 1 - Math.exp(-14 * dt));
    camera.up.set(0, 1, 0);
    camera.lookAt(focus);
    return focus;
  }

  /** Keep the shadow box on the delver, swing the limbs and hang the lantern. */
  function follow(player, dt) {
    key.position.set(player.x + 14, player.y + 26 * player.gravity, player.z + 10);
    key.target.position.set(player.x, player.y, player.z);
    key.target.updateMatrixWorld();

    delver.position.set(player.x, player.y, player.z);
    lantern.position.set(player.x, player.y + PLAYER.height * 0.6, player.z);
    delver.rotation.y = player.facing;
    delver.rotation.z = THREE.MathUtils.lerp(delver.rotation.z, player.gravity < 0 ? Math.PI : 0, Math.min(1, dt * 14));

    const swing = player.moving ? Math.sin(clock * 11) * 0.55 : Math.sin(clock * 1.8) * 0.06;
    const { legLeft, legRight, armLeft, armRight } = delver.userData;
    legLeft.rotation.x = swing;
    legRight.rotation.x = -swing;
    armLeft.rotation.x = -swing * 0.7;
    armRight.rotation.x = swing * 0.7;
    delver.position.y += player.moving ? Math.abs(Math.sin(clock * 11)) * 0.045 : Math.sin(clock * 2.2) * 0.02;
  }

  function draw(player, yaw, pitch, dt, freeCamera = null) {
    clock += dt;
    for (const beacon of beacons) {
      const { base, phase, overhead } = beacon.userData;
      beacon.position.y = base + Math.sin(clock * 2.4 + phase) * 0.16 * (overhead ? -1 : 1);
      beacon.rotation.y = clock * 1.6 + phase;
      beacon.rotation.x = clock * 0.7;
    }
    if (spores) {
      spores.rotation.y = clock * 0.02;
      spores.material.opacity = 0.55 + Math.sin(clock * 1.1) * 0.15;
    }
    if (player) {
      follow(player, dt);
      if (freeCamera) {
        camera.position.set(freeCamera.pos.x, freeCamera.pos.y, freeCamera.pos.z);
        camera.up.set(0, 1, 0);
        camera.lookAt(freeCamera.target.x, freeCamera.target.y, freeCamera.target.z);
      } else {
        placeCamera(player, yaw, pitch, dt);
      }
    }
    renderer.render(scene, camera);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  return {
    renderer,
    scene,
    camera,
    draw,
    syncWorld,
    highlight,
    delver,
    dotTexture: () => sparkle,
    getWorld: () => world,
  };
}

/** A seeded island preview for tooling: the same mesher over a throwaway world. */
export function createPreviewMesh(seed) {
  const preview = createWorld(createRandom(seed));
  const group = new THREE.Group();
  group.add(new THREE.Mesh(
    meshGeometry(collectFaces(preview, (block) => !block.gem)),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
  ));
  group.add(new THREE.Mesh(
    meshGeometry(collectFaces(preview, (block) => !!block.gem)),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  ));
  return group;
}
