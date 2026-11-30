// Everything you see. Each island is one merged, face-culled mesh, so thousands of cubes cost a
// single draw call; sunstone seams get their own unlit mesh so they glow. Around them: a dusk sky
// dome with stars and a low sun, a few distant islets, a living layer of grass, crystals and
// drifting spores, and the little delver with a lantern. The follow camera understands which way
// gravity points, and a wireframe box marks the block under the crosshair.
import * as THREE from 'three';
import { BLOCK_BY_ID, CAMERA, GEM_TINT, PLAYER } from './config.js';
import { createRandom, createWorld, hash2 } from './world.js';

// Each cube face: its outward normal, how dark it is lit, and its four corners counter-clockwise.
const FACES = [
  { n: [0, 1, 0], shade: 1.0, corners: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]] },
  { n: [0, -1, 0], shade: 0.64, corners: [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]] },
  { n: [1, 0, 0], shade: 0.86, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], shade: 0.76, corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { n: [0, 0, 1], shade: 0.82, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], shade: 0.7, corners: [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]] },
];

const packKey = (x, y, z) => [(x + 64), (y + 64), (z + 64)];

function emptyFaces() {
  return { positions: [], normals: [], colors: [], indices: [] };
}

/** Position, normal and colour arrays for every exposed face of the cells matching predicate. */
function collectFaces(world, predicate) {
  const faces = emptyFaces();
  const color = new THREE.Color();
  let quad = 0;
  for (const [key, id] of world.blocks) {
    const data = BLOCK_BY_ID.get(id);
    if (!data || !data.solid || !predicate(data)) continue;
    // Undo the world's key packing (offset 64, span 512 per axis).
    const z = (key % 512) - 64;
    const y = (Math.floor(key / 512) % 512) - 64;
    const x = Math.floor(key / (512 * 512)) - 64;
    const jitter = 0.95 + ((Math.imul(x * 7 + z * 13 + y * 23, 2654435761) >>> 0) % 100) / 100 * 0.1;
    color.setHex(data.color);
    for (const face of FACES) {
      if (world.isSolid(x + face.n[0], y + face.n[1], z + face.n[2])) continue;
      for (const corner of face.corners) {
        faces.positions.push(x + corner[0], y + corner[1], z + corner[2]);
        faces.normals.push(face.n[0], face.n[1], face.n[2]);
        const shade = face.shade * jitter;
        faces.colors.push(color.r * shade, color.g * shade, color.b * shade);
      }
      faces.indices.push(quad * 4, quad * 4 + 1, quad * 4 + 2, quad * 4, quad * 4 + 2, quad * 4 + 3);
      quad += 1;
    }
  }
  return faces;
}

function geometryFrom(faces) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(faces.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(faces.normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(faces.colors, 3));
  geo.setIndex(faces.indices);
  geo.computeBoundingSphere();
  return geo;
}

/** A soft radial dot drawn to a canvas: sparks, halos, spores, no image file needed. */
function dotTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.45, 'rgba(255,235,200,0.55)');
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** The dusk dome: violet high, ember low, with a warm bank where the sun hangs, plus stars. */
function makeSky(scene) {
  const geo = new THREE.SphereGeometry(300, 32, 20);
  const colors = [];
  const high = new THREE.Color(0x101a44);
  const mid = new THREE.Color(0x533a78);
  const low = new THREE.Color(0xf08a63);
  const abyss = new THREE.Color(0x2a1e45);
  const pos = geo.attributes.position;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const h = pos.getY(i) / 300;
    if (h >= 0) c.copy(mid).lerp(high, Math.min(1, h * 1.5));
    else c.copy(low).lerp(abyss, Math.min(1, -h * 3.4));
    const glow = Math.max(0, 1 - Math.abs(h + 0.06) * 8) * Math.max(0, pos.getX(i) / 300) * 0.28;
    colors.push(c.r + glow, c.g + glow * 0.55, c.b + glow * 0.2);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false }));
  dome.name = 'dusk-dome';
  scene.add(dome);

  const sun = new THREE.Mesh(
    new THREE.CircleGeometry(9.5, 48),
    new THREE.MeshBasicMaterial({ color: 0xffc178, fog: false, transparent: true, opacity: 0.95, toneMapped: false }),
  );
  sun.position.set(150, 34, -190);
  sun.lookAt(0, 12, 0);
  scene.add(sun);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: dotTexture(), color: 0xff9e58, transparent: true, opacity: 0.62,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
  }));
  halo.position.copy(sun.position);
  halo.scale.set(120, 120, 1);
  scene.add(halo);

  const starPos = [];
  for (let i = 0; i < 320; i += 1) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.25 + Math.random() * 0.75);
    const r = 280;
    starPos.push(Math.sin(phi) * Math.cos(theta) * r, Math.cos(phi) * r, Math.sin(phi) * Math.sin(theta) * r);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xfff0d2, size: 1.7, sizeAttenuation: true, transparent: true, opacity: 0.85,
    fog: false, depthWrite: false,
  })));
}

/** A lumpy little islet built from its own cell set: depth in the hollow with no collision. */
function outlierGeometry(spec) {
  const faces = emptyFaces();
  const color = new THREE.Color(spec.color);
  const cells = new Set();
  const r = Math.ceil(spec.r);
  for (let x = -r; x <= r; x += 1) {
    for (let z = -r; z <= r; z += 1) {
      const d = Math.hypot(x, z) / spec.r;
      if (d > 1) continue;
      const top = Math.round((1 - d * d) * spec.r * 0.7 + Math.random() * 0.6);
      const bottom = -Math.round((1 - d) * spec.r * 0.8);
      for (let y = bottom; y <= top; y += 1) cells.add(`${x},${y},${z}`);
    }
  }
  let quad = 0;
  for (const key of cells) {
    const [x, y, z] = key.split(',').map(Number);
    for (const face of FACES) {
      if (cells.has(`${x + face.n[0]},${y + face.n[1]},${z + face.n[2]}`)) continue;
      const shade = face.shade * (0.9 + ((Math.abs(x * 13 + y * 7 + z * 3) % 9) / 9) * 0.18);
      for (const corner of face.corners) {
        faces.positions.push(x + corner[0], y + corner[1], z + corner[2]);
        faces.normals.push(face.n[0], face.n[1], face.n[2]);
        faces.colors.push(color.r * shade, color.g * shade, color.b * shade);
      }
      faces.indices.push(quad * 4, quad * 4 + 1, quad * 4 + 2, quad * 4, quad * 4 + 2, quad * 4 + 3);
      quad += 1;
    }
  }
  return geometryFrom(faces);
}

function makeOutliers(scene) {
  const specs = [
    { x: -58, y: 14, z: -44, r: 4.2, color: 0x6f6388 },
    { x: 52, y: 52, z: -38, r: 3.4, color: 0x7c7498 },
    { x: -44, y: 5, z: 52, r: 3.0, color: 0x8a6d63 },
    { x: -46, y: 56, z: 30, r: 2.6, color: 0x6a6489 },
  ];
  for (const spec of specs) {
    const mesh = new THREE.Mesh(outlierGeometry(spec), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
    mesh.position.set(spec.x, spec.y, spec.z);
    scene.add(mesh);
  }
}

/** The delver: a hooded figure of boxes with a glowing visor, a pack and a lantern. */
function makeDelver() {
  const group = new THREE.Group();
  group.name = 'delver';
  const cloak = new THREE.MeshStandardMaterial({ color: 0x3f9aa0, roughness: 0.75, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x27606b, roughness: 0.88 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xffc46b, roughness: 0.45, metalness: 0.3 });
  const glow = new THREE.MeshBasicMaterial({ color: 0x9ffff0 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffcf86 });
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const add = (geo, mat, x, y, z) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };

  add(box(0.46, 0.6, 0.32), cloak, 0, 0.98, 0);
  add(box(0.5, 0.12, 0.36), trim, 0, 0.7, 0);
  add(box(0.44, 0.42, 0.4), dark, 0, 1.44, 0);
  const visor = add(box(0.34, 0.12, 0.05), glow, 0, 1.47, 0.21);
  visor.castShadow = false;
  add(box(0.36, 0.1, 0.34), trim, 0, 1.68, -0.03);
  add(box(0.3, 0.34, 0.18), trim, 0, 1.0, -0.24);
  add(box(0.12, 0.12, 0.12), lamp, 0.2, 0.86, -0.3);

  const legL = add(box(0.17, 0.52, 0.2), dark, -0.13, 0.4, 0);
  const legR = add(box(0.17, 0.52, 0.2), dark, 0.13, 0.4, 0);
  const armL = add(box(0.14, 0.46, 0.18), cloak, -0.31, 1.0, 0.02);
  const armR = add(box(0.14, 0.46, 0.18), cloak, 0.31, 1.0, 0.02);
  const tool = add(box(0.07, 0.42, 0.07), trim, 0.36, 0.86, 0.12);
  tool.rotation.z = -0.25;

  group.userData = { legL, legR, armL, armR, visor };
  return group;
}

/** Build the stage: renderer, scene, lights, island meshes, avatar, camera, highlight. */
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
  makeSky(scene);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 420);
  camera.position.set(0, 18, 26);

  const hemi = new THREE.HemisphereLight(0xc9dbff, 0x8a5f4a, 2.1);
  scene.add(hemi);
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
  scene.add(key);
  scene.add(key.target);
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
  const islands = new THREE.Mesh(geometryFrom(emptyFaces()), stoneMaterial);
  islands.name = 'loamfall-and-reach';
  islands.castShadow = true;
  islands.receiveShadow = true;
  scene.add(islands);
  const seams = new THREE.Mesh(geometryFrom(emptyFaces()), seamMaterial);
  seams.name = 'sunstone-seams';
  scene.add(seams);

  makeOutliers(scene);

  const delver = makeDelver();
  delver.scale.setScalar(1.05);
  scene.add(delver);

  const highlight = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.005, 1.005, 1.005)),
    new THREE.LineBasicMaterial({ color: 0xffc06a, transparent: true, opacity: 0.95, depthTest: true }),
  );
  highlight.name = 'block-highlight';
  highlight.visible = false;
  scene.add(highlight);

  const markerGeo = new THREE.OctahedronGeometry(0.2, 0);
  const markers = [];
  let markerGroup = new THREE.Group();
  scene.add(markerGroup);

  const sparkTexture = dotTexture();
  let world = null;
  let time = 0;
  let floraGroup = null;
  let spores = null;

  /**
   * The living layer over the voxels: instanced grass blades and blossoms on Loamfall's turf,
   * glowing crystals hanging from the Reach, and slow spores in the hollow. A handful of draw
   * calls, and none of it costs collision.
   */
  function buildFlora(w) {
    floraGroup = new THREE.Group();
    floraGroup.name = 'island-flora';
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const decode = (key) => [Math.floor(key / (512 * 512)) - 64, Math.floor(key / 512) % 512 - 64, (key % 512) - 64];

    const bladeGeo = new THREE.BoxGeometry(0.055, 1, 0.055);
    const blades = new THREE.InstancedMesh(bladeGeo, new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0 }), 900);
    let count = 0;
    for (const [key, id] of w.blocks) {
      if (id !== 1 || count > 880) continue;
      const [x, y, z] = decode(key);
      if (w.isSolid(x, y + 1, z)) continue;
      const roll = hash2(x * 3 + 1, z * 5, 23);
      if (roll > 0.5) continue;
      const tuft = 1 + Math.floor(hash2(x, z, 29) * 3);
      for (let t = 0; t < tuft && count < 900; t += 1) {
        const rx = hash2(x + t * 7, z, 31);
        const rz = hash2(x, z + t * 11, 37);
        const high = 0.12 + hash2(x + t, z + t, 41) * 0.3;
        dummy.position.set(x + 0.16 + rx * 0.68, y + 1 + high / 2, z + 0.16 + rz * 0.68);
        dummy.rotation.set((rx - 0.5) * 0.55, rx * Math.PI * 2, (rz - 0.5) * 0.55);
        dummy.scale.set(1, high, 1);
        dummy.updateMatrix();
        blades.setMatrixAt(count, dummy.matrix);
        tint.setHSL(0.235 + rx * 0.045, 0.66, 0.2 + rz * 0.16);
        blades.setColorAt(count, tint);
        count += 1;
      }
      if (hash2(x, z, 43) > 0.965 && count < 900) {
        dummy.position.set(x + 0.5, y + 1.16, z + 0.5);
        dummy.rotation.set(0, roll * 6, 0);
        dummy.scale.set(1.7, 0.11, 1.7);
        dummy.updateMatrix();
        blades.setMatrixAt(count, dummy.matrix);
        tint.setHex(hash2(x, z, 47) > 0.5 ? 0xffc25e : 0xffb7cf);
        blades.setColorAt(count, tint);
        count += 1;
      }
    }
    blades.count = count;
    blades.instanceMatrix.needsUpdate = true;
    if (blades.instanceColor) blades.instanceColor.needsUpdate = true;
    blades.frustumCulled = false;
    floraGroup.add(blades);

    const crystals = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial({ toneMapped: false, transparent: true, opacity: 0.94 }),
      220,
    );
    let crystalCount = 0;
    const halos = new THREE.Group();
    for (const [key, id] of w.blocks) {
      if (crystalCount > 210) break;
      if (id !== 6 && id !== 10) continue;
      const [x, y, z] = decode(key);
      if (y < 21 || w.isSolid(x, y - 1, z)) continue;
      const pick = hash2(x * 7, z * 3, 53);
      if (pick < 0.9) continue;
      const len = 0.4 + hash2(x, z, 59) * 0.8;
      dummy.position.set(x + 0.5, y - len * 0.6 - 0.15, z + 0.5);
      dummy.rotation.set(0, pick * 9, (hash2(x, z, 61) - 0.5) * 0.5);
      dummy.scale.set(0.14 + hash2(x, z, 67) * 0.11, len, 0.14 + hash2(x, z, 71) * 0.11);
      dummy.updateMatrix();
      crystals.setMatrixAt(crystalCount, dummy.matrix);
      tint.setHex(hash2(x, z, 73) > 0.5 ? 0x8ffff0 : 0x63d9ef);
      crystals.setColorAt(crystalCount, tint);
      crystalCount += 1;
      if (halos.children.length < 14) {
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({
          map: sparkTexture, color: 0x6ff0ff, transparent: true, opacity: 0.5,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        halo.position.copy(dummy.position);
        halo.scale.set(1.4, 1.4, 1);
        halos.add(halo);
      }
    }
    crystals.count = crystalCount;
    crystals.instanceMatrix.needsUpdate = true;
    if (crystals.instanceColor) crystals.instanceColor.needsUpdate = true;
    crystals.frustumCulled = false;
    floraGroup.add(crystals, halos);

    const sporeGeo = new THREE.BufferGeometry();
    const positions = [];
    for (let i = 0; i < 260; i += 1) {
      const angle = hash2(i, 1, 7) * Math.PI * 2;
      const radius = 6 + hash2(i, 2, 11) * 26;
      positions.push(Math.cos(angle) * radius, -4 + hash2(i, 3, 13) * 62, Math.sin(angle) * radius);
    }
    sporeGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    spores = new THREE.Points(sporeGeo, new THREE.PointsMaterial({
      map: sparkTexture, color: 0xffd9a0, size: 0.42, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
    }));
    spores.name = 'spores';
    floraGroup.add(spores);

    scene.add(floraGroup);
  }

  /** Rebuild both island meshes after an edit and re-place a beacon at every uncollected seam. */
  function syncWorld(nextWorld) {
    world = nextWorld;
    islands.geometry.dispose();
    islands.geometry = geometryFrom(collectFaces(world, (data) => !data.gem));
    seams.geometry.dispose();
    seams.geometry = geometryFrom(collectFaces(world, (data) => !!data.gem));

    markerGroup.removeFromParent();
    markerGroup = new THREE.Group();
    markers.length = 0;
    for (const gem of world.gems) {
      if (world.get(gem.x, gem.y, gem.z) !== gem.kind) continue;
      const tint = GEM_TINT[gem.island];
      const isSky = gem.island === 'sky';
      const marker = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: tint.core }));
      marker.position.set(gem.x + 0.5, gem.y + (isSky ? -1.15 : 1.7), gem.z + 0.5);
      const phase = Math.random() * Math.PI * 2;
      marker.userData = { base: marker.position.y, phase, sky: isSky };
      markerGroup.add(marker);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sparkTexture, color: tint.glow, transparent: true, opacity: 0.8,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      halo.scale.set(1.7, 1.7, 1);
      halo.position.copy(marker.position);
      halo.userData = { base: marker.position.y, phase, sky: isSky };
      markerGroup.add(halo);
      markers.push(marker, halo);
    }
    scene.add(markerGroup);
    if (!floraGroup) buildFlora(world);
  }

  /** Third-person camera behind the delver, rotated under them when gravity points up. */
  function placeCamera(player, yaw, pitch, dt) {
    const cos = Math.cos(pitch);
    const offset = new THREE.Vector3(Math.sin(yaw) * cos, Math.sin(pitch) * player.gravity, Math.cos(yaw) * cos)
      .multiplyScalar(CAMERA.distance);
    const target = new THREE.Vector3(player.x, player.y + PLAYER.height * 0.62, player.z);
    const wanted = target.clone().add(offset);
    // Pull in if a block sits between the camera and the delver.
    const dir = wanted.clone().sub(target);
    const len = dir.length();
    dir.normalize();
    const hit = world?.raycast(target, dir, len);
    if (hit) wanted.copy(target).add(dir.multiplyScalar(Math.max(1.6, hit.dist - 0.45)));
    // Frame-rate independent easing: same settle time at 30 or 144 Hz.
    camera.position.lerp(wanted, 1 - Math.exp(-14 * dt));
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
    return target;
  }

  /** Keep the shadow frustum around the delver, animate the limbs, and hang the lantern. */
  function follow(player, dt) {
    key.position.set(player.x + 14, player.y + 26 * player.gravity, player.z + 10);
    key.target.position.set(player.x, player.y, player.z);
    key.target.updateMatrixWorld();

    delver.position.set(player.x, player.y, player.z);
    lantern.position.set(player.x, player.y + PLAYER.height * 0.6, player.z);
    delver.rotation.y = player.facing;
    delver.rotation.z = THREE.MathUtils.lerp(delver.rotation.z, player.gravity < 0 ? Math.PI : 0, Math.min(1, dt * 14));
    const swing = player.moving ? Math.sin(time * 11) * 0.55 : Math.sin(time * 1.8) * 0.06;
    const limbs = delver.userData;
    limbs.legL.rotation.x = swing;
    limbs.legR.rotation.x = -swing;
    limbs.armL.rotation.x = -swing * 0.7;
    limbs.armR.rotation.x = swing * 0.7;
    delver.position.y += player.moving ? Math.abs(Math.sin(time * 11)) * 0.045 : Math.sin(time * 2.2) * 0.02;
  }

  function draw(player, yaw, pitch, dt, freeCamera = null) {
    time += dt;
    for (const marker of markers) {
      const u = marker.userData;
      const bob = Math.sin(time * 2.4 + u.phase) * 0.16;
      marker.position.y = u.base + bob * (u.sky ? -1 : 1);
      marker.rotation.y = time * 1.6 + u.phase;
      marker.rotation.x = time * 0.7;
    }
    if (spores) {
      spores.rotation.y = time * 0.02;
      spores.material.opacity = 0.55 + Math.sin(time * 1.1) * 0.15;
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
    dotTexture: () => sparkTexture,
    getWorld: () => world,
  };
}

/** A preview of a seeded world for tooling: the same mesher over a small throwaway world. */
export function createPreviewMesh(seed) {
  const world = createWorld(createRandom(seed));
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometryFrom(collectFaces(world, (data) => !data.gem)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })));
  group.add(new THREE.Mesh(geometryFrom(collectFaces(world, (data) => !!data.gem)), new THREE.MeshBasicMaterial({ vertexColors: true })));
  return group;
}
