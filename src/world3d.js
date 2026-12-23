/**
 * The explorable Three.js office that stands in for the illustrated studio map.
 *
 * The module is deliberately narrow in scope: it renders the exported GLB,
 * walks the avatar around inside the room, and reports which discovery the
 * visitor reached. Opening panels and awarding badges stays in app.js, so the
 * 3D and illustrated versions of the map share one progression system.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { navigationFrom, isBlocked, resolveMove, findPath, AVATAR_START, CAT_RADIUS } from './world-navigation.js';
import { createAvatar } from './avatar3d.js';
import { COFFEE, STRIDE } from './avatar-gait.js';
import { createCat } from './cat3d.js';
import { createSound, createEffects, createBubbles } from './world-fx.js';
import { createCoffee, coffeePlaces } from './coffee.js';

const WORLD_DIR = './portfolio-world/assets/world/';
const WALK_SPEED = 1.15; // his legs are short: faster than this and the steps turn into a blur
const WALK_PICKUP = 4.5; // metres per second, per second
const TURN_RATE = 9;
const INTERACT_SLACK = 0.12;
const TAP_RANGE = 0.9;
// The fixed view the light was baked for: front-left, 30 degrees round and 38
// down, as in the visual target (bake_room.py culls faces turned away from
// it, so keep these in step with VIEW_AZIMUTH and VIEW_ELEVATION there).
const CAMERA_ELEVATION = THREE.MathUtils.degToRad(38);
const CAMERA_AZIMUTH = THREE.MathUtils.degToRad(-30);
const CAMERA_FOV = 28;
// Share of the free screen the room (walls, not the steps outside) may fill.
const FRAME_FILL = 0.97;
// The room's half-width: points beyond it (the steps outside) may leave the frame.
const ROOM_HALF = 3.05;
// Wheel, pinch or +/- zoom towards the avatar, up to this much closer.
const ZOOM_MAX = 2.2;
// Draw for this long after the last input or movement, then let the GPU rest.
const AWAKE_MS = 8000;
const DESKTOP_ATLAS_MIN_WIDTH = 540;
// The room opens this much zoomed in (less on phones, where it is narrower); zoom out shows all of it.
const ZOOM_START = window.innerWidth > DESKTOP_ATLAS_MIN_WIDTH ? 1.4 : 1.15;
// The fly into the laptop: how long each way, and how much of the view the screen fills.
const FLY_IN_MS = 1100;
const FLY_OUT_MS = 900;
// Desktops stop short of the monitor and look a little low, so the desk stays in the picture.
const WIDE = window.innerWidth > DESKTOP_ATLAS_MIN_WIDTH;
const SCREEN_FILL = WIDE ? 0.8 : 0.92;
const SCREEN_DROP = WIDE ? 0.08 : 0;
// The second zoom position: the curved monitor just inside the edges of the view.
const SCREEN_FILL_NEAR = 0.92;
const TANK_FILL = 0.74;
const CAMERA_NEAR = 0.1;
// Room in front of the curved screen that stays in view when the camera gets there.
const SCREEN_CLEARANCE = 0.45;
// Share of the flight over which the aim slides from the room to the screen.
const AIM_SHARE = 0.52;
const easeInOut = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const PARALLAX = 0.18;
const ICONS = {
  info_panel: '<path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12m0-4.5a1.5 1.5 0 0 1 3 0V12m0-3a1.5 1.5 0 0 1 3 0v5a6 6 0 0 1-6 6h-1a5 5 0 0 1-4.2-2.3L3.4 14a1.5 1.5 0 0 1 2.5-1.6L8 15"/>',
  project_list: '<rect x="4" y="5" width="16" height="10" rx="1.5"/><path d="M2 19h20"/>',
  experience_list: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  article_list: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20"/>',
  contact: '<path d="M4 5h16v11H9l-5 4z"/>',
  download_cv: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6"/>',
};

/**
 * Decides whether the 3D world may run at all. Anything that would make the
 * scene expensive, unwanted, or unavailable keeps the illustrated map instead.
 */
export function canRenderWorld() {
  if (new URLSearchParams(window.location.search).get('mode') === '2d') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (!window.WebGLRenderingContext) return false;
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2') || probe.getContext('webgl'));
  } catch {
    return false;
  }
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

function buildRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // The baked atlas already holds display values; tone mapping would shift them.
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.domElement.className = 'world-canvas';
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Explorable studio. Click or tap an object to use it, or Khalil to say hi. Drag to turn the room. Press E to use what Khalil stands next to.');
  container.append(renderer.domElement);
  return renderer;
}

function buildScene() {
  const scene = new THREE.Scene();
  // Night outside: a dark plum surround, so the lamps carry the picture.
  const sky = document.createElement('canvas');
  sky.width = 2;
  sky.height = 256;
  const paint = sky.getContext('2d');
  const gradient = paint.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, '#1d0f22');
  gradient.addColorStop(1, '#10070f');
  paint.fillStyle = gradient;
  paint.fillRect(0, 0, 2, 256);
  scene.background = new THREE.CanvasTexture(sky);
  scene.background.colorSpace = THREE.SRGBColorSpace;
  // Only the pieces that move are lit live; these stand in for the bake's own
  // lights (light_the_room in bake_room.py): warm fill, low window sun, lamps.
  scene.add(new THREE.HemisphereLight(0xffd8b8, 0x5a3226, 1.5));
  const fill = new THREE.DirectionalLight(0xffdcc0, 0.9);
  fill.position.set(-2.8, 4, 4);
  scene.add(fill);
  const sun = new THREE.DirectionalLight(0xff9a4a, 1.1);
  sun.position.set(8.3, 4.7, 3.2);
  scene.add(sun);
  // The magenta bar in the back right corner gives a soft pink edge.
  const rim = new THREE.DirectionalLight(0xff4fa0, 0.9);
  rim.position.set(6, 4, -6);
  scene.add(rim);
  return scene;
}

/** A soft dark disc under the avatar, standing in for a real shadow. */
function blobShadow() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(30, 18, 8, 0.45)');
  gradient.addColorStop(1, 'rgba(30, 18, 8, 0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.7),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.012;
  blob.renderOrder = 1;
  return blob;
}

// Colour and opacity of the see-through pieces: the tank, and dusk light in the window.
const SEE_THROUGH = { GlassMat: [0x7fe3ea, 0.1], WaterMat: [0x1fa9bd, 0.32], WindowGlassMat: [0xffb070, 0.85] };

/**
 * The room arrives as one mesh, RoomBaked, carrying its baked light in a
 * texture: draw it unlit. Everything else moves or is see-through, so it gets
 * cheap Lambert shading (the GLB ships no normals, so compute them).
 */
function prepareModel(model) {
  const room = model.getObjectByName('RoomBaked');
  let baked = null;
  model.traverse(object => {
    if (!object.isMesh || !object.material) return;
    const source = object.material;
    if (object === room) {
      baked = new THREE.MeshBasicMaterial({ name: 'RoomBakedMat', map: source.map });
      if (baked.map) baked.map.anisotropy = 4;
      object.material = baked;
      source.dispose();
      return;
    }
    if (!object.geometry.attributes.normal) object.geometry.computeVertexNormals();
    // Glass and water glow by themselves: the lamps that would light them are baked.
    const clear = SEE_THROUGH[source.name];
    if (clear) {
      object.material = new THREE.MeshBasicMaterial({ name: source.name, color: clear[0], transparent: true, opacity: clear[1], depthWrite: false, side: source.side });
      source.dispose();
      return;
    }
    object.material = new THREE.MeshLambertMaterial({
      name: source.name,
      color: source.color,
      map: source.map,
      emissive: source.emissive,
      emissiveMap: source.emissiveMap,
      emissiveIntensity: source.emissiveIntensity,
      transparent: source.transparent,
      opacity: source.opacity,
      side: source.side,
    });
    // Drawn after the water, or its blue turns the goldfish brown; a little light of their own on top.
    if (/^Fish(?!Tank)/.test(source.name)) {
      object.material.emissive.copy(source.color).multiplyScalar(0.3);
      object.material.transparent = true;
      object.material.forceSinglePass = true; // or a two-sided see-through mesh is drawn twice
      object.renderOrder = 1;
    }
    source.dispose();
  });
  return { baked };
}

// The scene objects that make up each marker's piece of furniture, by name, for
// its hover glow and click area (names and boxes from office.geometry.json).
const MARKER_PARTS = {
  Interaction_Door: /^OutsideWelcome/,
  Interaction_Bookshelf: /^(Bookshelf|Binder|Book_|Shelf)/,
  Interaction_Whiteboard: /^Whiteboard/,
  Interaction_FilingCabinet: /^(FilingCabinet(?!Short)|CabinetBooks)/,
  Interaction_Computer: /^(Computer|Laptop)/,
  Interaction_Sofa: /^Sofa/,
  Interaction_CV: /^CV/,
  Interaction_Plant: /^Plant$/,
  Interaction_FishTank: /^(FishTank|Tank|Fish)/,
  Interaction_Chess: /^Chess/,
};
// The chess set on the coffee table is baked into the room with no marker of
// its own in the Blender contract, so the web adds one at the board.
const CHESS_MARKER = { name: 'Interaction_Chess', interactionType: 'chess', interactionText: 'Play a chess puzzle', room: 'The coffee table' };

// So is the coffee machine: it is part of the bar.
const COFFEE_MARKER = { name: 'Interaction_Coffee', interactionType: 'coffee', interactionText: 'Make a coffee', room: 'The coffee bar' };

/** The world box (three.js axes) around the objects whose names match `parts`. */
function partsBox(objects, parts) {
  const box = new THREE.Box3();
  for (const object of objects) {
    if (!parts.test(object.name)) continue;
    // Blender is Z-up: (x, y, z) there is (x, z, -y) here.
    box.expandByPoint(new THREE.Vector3(object.min[0], object.min[2], -object.max[1]));
    box.expandByPoint(new THREE.Vector3(object.max[0], object.max[2], -object.min[1]));
  }
  return box.isEmpty() ? null : box;
}

function collectMarkers(model, contract, objects = []) {
  const markers = contract.markers
    .map(entry => {
      const node = model.getObjectByName(entry.name);
      if (!node) return null;
      return { ...entry, id: entry.discoveryId, position: node.getWorldPosition(new THREE.Vector3()) };
    })
    .filter(Boolean);
  const chess = partsBox(objects, MARKER_PARTS.Interaction_Chess);
  if (chess) markers.push({ ...CHESS_MARKER, position: chess.getCenter(new THREE.Vector3()) });
  for (const marker of markers) marker.box = MARKER_PARTS[marker.name] ? partsBox(objects, MARKER_PARTS[marker.name]) : null;
  const bar = partsBox(objects, /^CoffeeBar$/);
  // Its glow is the machine alone; a tap anywhere on the bar works.
  if (bar) markers.push({ ...COFFEE_MARKER, ...coffeePlaces(bar), tapBox: bar });
  return markers;
}

/**
 * How close the visitor must stand before a marker can be inspected.
 *
 * Rather than trusting a fixed number, this samples the walkable floor and
 * measures the distance to the nearest spot the avatar can actually occupy.
 * The furniture layout sets the range, so every marker stays reachable no
 * matter how tightly the scene is packed.
 */
function reachOf(marker, navigation, step = 0.1) {
  let nearest = Infinity;
  // Stop on the last multiple that fits, so a sample is never off the floor.
  const span = (low, high) => Math.floor((high - low) / step) * step + low;
  const lastX = span(navigation.minX, navigation.maxX);
  const lastZ = span(navigation.minZ, navigation.maxZ);
  for (let x = navigation.minX; x <= lastX + 1e-9; x += step) {
    for (let z = navigation.minZ; z <= lastZ + 1e-9; z += step) {
      if (isBlocked(x, z, navigation)) continue;
      const gap = Math.hypot(marker.position.x - x, marker.position.z - z);
      if (gap < nearest) nearest = gap;
    }
  }
  if (!Number.isFinite(nearest)) throw new Error(`nothing reachable about ${marker.name}`);
  return nearest;
}

/** Frame-rate independent damping, so movement feels the same at any refresh rate. */
function damp(current, target, rate, delta) {
  return current + (target - current) * (1 - Math.pow(rate, delta));
}

function angleTowards(current, target, rate, delta) {
  const full = Math.PI * 2;
  const difference = (((target - current + Math.PI) % full) + full) % full - Math.PI;
  return current + difference * Math.min(1, rate * delta);
}

/**
 * Draws the world into `container` and starts walking the avatar around.
 *
 * `onDiscover` receives every interaction the visitor completes; `onHint`
 * receives short messages that are worth saying out loud but are not rewards.
 * Returns a handle with `destroy()`, `focus()` and a few movement helpers.
 */
export async function mountWorld({ container, onDiscover = () => {}, onHint = () => {}, anchors = {}, safeTop = () => 0 }) {
  const [contract, geometry, gltf] = await Promise.all([
    fetchJson(`${WORLD_DIR}office.markers.json`),
    fetchJson(`${WORLD_DIR}office.geometry.json`),
    // The optimised GLB is meshopt-compressed (scripts/optimize-world.mjs).
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${WORLD_DIR}office_scene.glb`),
  ]);

  const navigation = navigationFrom(geometry);
  const model = gltf.scene;
  const renderer = buildRenderer(container);
  const scene = buildScene();
  scene.add(model);
  const { baked } = prepareModel(model);
  // Framed on a sample of the room's own vertices (a bounding box's corners
  // stick out far past the diorama's silhouette). The room never changes shape.
  const roomMesh = model.getObjectByName('RoomBaked');
  model.updateMatrixWorld(true);
  const roomPoints = [];
  if (roomMesh) {
    const positions = roomMesh.geometry.attributes.position;
    for (let index = 0; index < positions.count; index += 16) {
      const point = new THREE.Vector3().fromBufferAttribute(positions, index).applyMatrix4(roomMesh.matrixWorld);
      // The foundation below the floor may run out of frame, as in the target.
      if (Math.abs(point.x) <= ROOM_HALF && Math.abs(point.z) <= ROOM_HALF && point.y >= -0.02) roomPoints.push(point);
    }
  }
  const roomCentre = new THREE.Box3().setFromPoints(roomPoints.length ? roomPoints : [new THREE.Vector3()]).getCenter(new THREE.Vector3());

  const avatar = model.getObjectByName('Avatar');
  if (!avatar) throw new Error('the exported scene does not contain an Avatar node');
  avatar.position.set(AVATAR_START.x, avatar.position.y, AVATAR_START.z);
  // Start turned towards the camera, so the visitor meets the character face on.
  avatar.rotation.y = Math.PI;
  // The exported KayKit body is swapped for the rigged avatar from its own GLB
  // (src/avatar3d.js), loaded after the room; the node keeps its place and heading.
  for (const child of [...avatar.children]) avatar.remove(child);
  const character = createAvatar({
    dir: WORLD_DIR,
    wide: container.clientWidth > DESKTOP_ATLAS_MIN_WIDTH,
    onLoad: () => wake(),
  });
  // He greets the visitor once he arrives.
  character.ready.then(() => { character.play('Cheer'); wake(); }).catch(error => console.warn('avatar failed to load', error));
  const cat = createCat({ dir: WORLD_DIR, navigation: navigationFrom(geometry, CAT_RADIUS), avatar, onLoad: () => wake(), onLand: name => { if (name !== 'rug') sound.play('cushion', 0.2); } });
  cat.ready.catch(error => console.warn('cat failed to load', error));
  scene.add(cat.root);
  character.root.rotation.y = Math.PI; // built facing +Z, the node walks facing -Z
  avatar.add(character.root);
  const blob = blobShadow();
  scene.add(blob);
  const catBlob = blobShadow();
  catBlob.scale.setScalar(0.62);
  scene.add(catBlob);

  let walking = false;

  const markers = collectMarkers(model, contract, geometry.objects);
  for (const marker of markers) marker.reach = reachOf(marker, navigation);
  const catMarker = markers.find(marker => marker.interactionType === 'pet_cat');
  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, 200);
  const clock = new THREE.Clock();
  const focus = new THREE.Vector3(AVATAR_START.x, 0, AVATAR_START.z);
  // Dragging turns the room by `orbit` around its centre. Kept within ORBIT_LIMIT:
  // the bake drops faces the default view never sees, so a wide turn would show holes.
  let orbit = 0;
  const viewDirection = new THREE.Vector3();
  const aimView = () => viewDirection.set(
    Math.sin(CAMERA_AZIMUTH + orbit) * Math.cos(CAMERA_ELEVATION),
    Math.sin(CAMERA_ELEVATION),
    Math.cos(CAMERA_AZIMUTH + orbit) * Math.cos(CAMERA_ELEVATION),
  );
  aimView();
  let walkTarget = null;
  let nearby = null;
  let distance = 14;
  let zoom = ZOOM_START;
  let zoomTarget = ZOOM_START;
  const cameraLook = new THREE.Vector3();
  // The framing applySize settles on, which the flight eases out of and back into.
  const view = { width: 1, height: 1, top: 0, shiftX: 0, shiftY: 0 };
  // progress 0 is the room view, 1 is close up on `kind`: the monitor or the fish tank.
  const flight = { kind: 'screen', progress: 0, path: null, centre: new THREE.Vector3(), up: new THREE.Vector3(), clearance: SCREEN_CLEARANCE, drop: 0, near: 0, tween: null };
  const screenNode = model.getObjectByName('ComputerScreen');
  const tankNode = model.getObjectByName('FishTankOuter');

  const sound = createSound(container);
  const effects = createEffects({ scene, model, camera, container, markers, sound, objects: geometry.objects, cat });
  const bubbles = createBubbles({ container, place: effects.place, sound });
  const coffeeMarker = markers.find(marker => marker.interactionType === 'coffee');
  const coffee = coffeeMarker && createCoffee({ scene, home: coffeeMarker.cup, sound });
  const fist = new THREE.Vector3();
  let wantsCoffee = false; // on his way to the machine
  let coffeeVolume = 1;
  const head = new THREE.Vector3();
  const muteButton = document.createElement('button');
  muteButton.type = 'button';
  muteButton.className = 'world-sound';
  const showMute = () => { muteButton.textContent = sound.muted ? '🔇' : '🔊'; muteButton.setAttribute('aria-label', sound.muted ? 'Turn sound on' : 'Turn sound off'); };
  showMute();
  muteButton.addEventListener('click', () => { sound.muted = !sound.muted; showMute(); });
  container.append(muteButton);
  const tankBar = document.createElement('div');
  tankBar.className = 'world-tank-bar';
  tankBar.hidden = true;
  tankBar.innerHTML = '<button type="button" class="button primary">Feed the fish</button><button type="button" class="button">← Back to the room</button>';
  const [feedButton, backButton] = tankBar.children;
  container.append(tankBar);
  const projected = new THREE.Vector3();
  // Page elements pinned to scene objects, such as the hidden-plant sparkle.
  const pinned = Object.entries(anchors)
    .map(([name, element]) => ({ element, node: model.getObjectByName(name) }))
    .filter(pin => pin.element && pin.node);

  function updateAnchors() {
    for (const { element, node } of pinned) {
      node.getWorldPosition(projected).project(camera);
      element.style.left = `${((projected.x * 0.5 + 0.5) * container.clientWidth - 16).toFixed(1)}px`;
      element.style.top = `${((-projected.y * 0.5 + 0.5) * container.clientHeight - 30).toFixed(1)}px`;
    }
  }

  /** Places the camera at `range` along the fixed view, aimed at the room plus the follow drift. */
  function placeCamera(range, driftX = 0, driftZ = 0) {
    camera.position.copy(roomCentre).addScaledVector(viewDirection, range);
    camera.position.x += driftX;
    camera.position.z += driftZ;
    cameraLook.set(roomCentre.x + driftX, roomCentre.y, roomCentre.z + driftZ);
    camera.lookAt(cameraLook);
    camera.updateMatrixWorld();
  }

  /** The room's on-screen extent, in normalised device coordinates, at `range`. */
  function roomExtent(range) {
    placeCamera(range);
    const extent = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
    for (const point of roomPoints) {
      projected.copy(point).project(camera);
      extent.minX = Math.min(extent.minX, projected.x);
      extent.maxX = Math.max(extent.maxX, projected.x);
      extent.minY = Math.min(extent.minY, projected.y);
      extent.maxY = Math.max(extent.maxY, projected.y);
    }
    return extent;
  }

  function applySize() {
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    renderer.setSize(width, height, false);
    // Frame the room in the free area below the HUD: fit it in a virtual image
    // of that area's shape, then show that image shifted down by the HUD.
    const top = Math.min(Math.max(safeTop(), 0), height * 0.4);
    const free = height - top;
    camera.clearViewOffset();
    camera.aspect = width / free;
    camera.updateProjectionMatrix();
    const fits = extent => extent.maxX - extent.minX <= 2 * FRAME_FILL && extent.maxY - extent.minY <= 2 * FRAME_FILL;
    let near = 1;
    let far = 120;
    view.width = width;
    view.height = height;
    view.top = top;
    for (let pass = 0; pass < 24; pass += 1) {
      const middle = (near + far) / 2;
      if (fits(roomExtent(middle))) far = middle;
      else near = middle;
    }
    distance = far;
    // Centre the room's silhouette rather than its bounding box.
    const extent = roomExtent(distance);
    const shiftX = ((extent.minX + extent.maxX) / 2) * (width / 2);
    const shiftY = -((extent.minY + extent.maxY) / 2) * (free / 2);
    view.shiftX = shiftX;
    view.shiftY = shiftY;
    camera.setViewOffset(width, free, shiftX, shiftY - top, width, height);
    camera.updateProjectionMatrix();
    if (flight.progress > 0) {
      // The close-up distance depends on the canvas shape.
      planFlight();
      applyFlight();
    }
    muteButton.style.top = `${Math.round(top + 10)}px`;
    wake();
  }

  let route = []; // the corners still to come after walkTarget
  let pace = 0;
  let course = null; // the way he last really moved, which differs from the target when he slides along furniture
  /** Walk to a spot, round the furniture; collisions stop him if the spot itself is taken. */
  function goTo(x, z) {
    route = findPath({ x: avatar.position.x, z: avatar.position.z }, { x, z }, navigation) ?? [{ x, z }];
    walkTarget = route.shift();
    course = null;
    wantsCoffee = false;
  }

  /** Off to the machine to make a coffee; anything else asked of him on the way, or while he drinks, comes first. */
  function getCoffee(volume = 1) {
    if (character.playing('Coffee') !== null) return;
    goTo(coffeeMarker.stand.x, coffeeMarker.stand.z);
    errand = null;
    wantsCoffee = true;
    coffeeVolume = volume;
  }

  function updateCoffee(delta) {
    if (!coffee) return;
    if (wantsCoffee && !walkTarget && character.loaded()) {
      wantsCoffee = false;
      const { stand } = coffeeMarker;
      if (Math.hypot(stand.x - avatar.position.x, stand.z - avatar.position.z) < 0.1) character.play('Coffee');
    }
    const time = character.playing('Coffee');
    if (time !== null) {
      idle = 0;
      // He faces the machine to work it, and the visitor to drink.
      const drinking = time > COFFEE.turn && time < COFFEE.turnBack;
      const towards = drinking ? viewDirection : fist.copy(coffeeMarker.position).sub(avatar.position);
      avatar.rotation.y = angleTowards(avatar.rotation.y, Math.atan2(-towards.x, -towards.z), 5, delta);
      const done = COFFEE.sips.at(-1) + 1.2;
      if (time >= done && time - delta < done) bubbles.say('☕ Ahh, much better.');
    }
    coffee.update(delta, time, character.fist(fist), avatar.rotation.y + Math.PI, coffeeVolume);
  }

  function updateMovement(delta) {
    if (!walkTarget) {
      pace = 0;
      return;
    }
    const toX = walkTarget.x - avatar.position.x;
    const toZ = walkTarget.z - avatar.position.z;
    const length = Math.hypot(toX, toZ);
    // Corners are reached exactly: turning even a little early cuts into the furniture and he gets stuck on it.
    if (length < (route.length ? 1e-6 : 0.02)) {
      walkTarget = route.shift() ?? null;
      course = null;
      return;
    }
    // He turns before he strides, picks up speed, and slows into the stop.
    // The avatar node faces -Z, so heading 0 already looks into the room.
    const heading = course ?? Math.atan2(-toX, -toZ);
    avatar.rotation.y = angleTowards(avatar.rotation.y, heading, TURN_RATE, delta);
    const facing = Math.max(0, Math.cos(heading - avatar.rotation.y));
    const braking = route.length ? WALK_SPEED : Math.sqrt(2 * WALK_PICKUP * length);
    pace = Math.max(0.1, Math.min(pace + WALK_PICKUP * delta, WALK_SPEED * facing, braking));
    const step = Math.min(pace * delta, length);
    const wanted = { x: avatar.position.x + (toX / length) * step, z: avatar.position.z + (toZ / length) * step };
    const moved = resolveMove({ x: avatar.position.x, z: avatar.position.z }, wanted, navigation);
    const movedX = moved.x - avatar.position.x;
    const movedZ = moved.z - avatar.position.z;
    avatar.position.x = moved.x;
    avatar.position.z = moved.z;
    // Pressed against furniture he only slides a little and his heading jitters: stop there.
    if (Math.hypot(movedX, movedZ) < step * 0.3) walkTarget = null;
    else course = Math.atan2(-movedX, -movedZ);
  }

  /** The room view: the fitted framing, drifting after the avatar, and pulled towards it when zoomed in. */
  function restPose() {
    const pull = (zoom - 1) / (ZOOM_MAX - 1) * 0.9;
    placeCamera(
      distance / zoom,
      focus.x * PARALLAX + (focus.x - roomCentre.x) * pull,
      focus.z * PARALLAX + (focus.z - roomCentre.z) * pull,
    );
  }

  function updateCamera(delta) {
    focus.x = damp(focus.x, avatar.position.x, 0.02, delta);
    focus.z = damp(focus.z, avatar.position.z, 0.02, delta);
    zoom = damp(zoom, zoomTarget, 0.002, delta);
    if (Math.abs(zoom - zoomTarget) < 1e-3) zoom = zoomTarget;
    restPose();
    return Math.abs(focus.x - avatar.position.x) + Math.abs(focus.z - avatar.position.z) > 1e-3 || zoom !== zoomTarget;
  }

  function zoomBy(factor) {
    if (flight.progress > 0) return;
    zoomTarget = THREE.MathUtils.clamp(zoomTarget * factor, 1, ZOOM_MAX);
    wake();
  }

  /** The monitor's facing: the thinnest axis of its mesh (any one vertex normal may belong to a side face), turned to the room. */
  function screenFacing(centre, start) {
    const geometry = screenNode.geometry;
    geometry.computeBoundingBox();
    const local = geometry.boundingBox.getSize(new THREE.Vector3());
    const thin = ['x', 'y', 'z'].reduce((best, axis) => (local[axis] < local[best] ? axis : best));
    const normal = new THREE.Vector3();
    normal[thin] = 1;
    normal.transformDirection(screenNode.matrixWorld);
    // An upright screen has no lean to go by: face the side the camera is on.
    return normal.dot(start.clone().sub(centre)) < 0 ? normal.negate() : normal;
  }

  /** Where the camera must sit to see `flight.kind` close up, from the room view it starts in. */
  function planFlight() {
    const tank = flight.kind === 'tank';
    const box = new THREE.Box3().setFromObject(tank ? tankNode : screenNode);
    box.getCenter(flight.centre);
    restPose();
    const start = camera.position.clone();
    // The tank stands along the right wall: look in from the room, a little from above.
    const normal = tank ? new THREE.Vector3(-1, 0.22, 0.12).normalize() : screenFacing(flight.centre, start);
    // The target's own up: world up with the normal taken out.
    flight.up.set(0, 1, 0).addScaledVector(normal, -normal.y).normalize();
    const across = new THREE.Vector3().crossVectors(flight.up, normal);
    const corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z).sub(flight.centre));
    const half = axis => Math.max(...corners.map(corner => Math.abs(corner.dot(axis))));
    const tan = Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
    const aspect = view.width / view.height;
    const depth = tank ? half(normal) : 0;
    const range = Math.max(half(flight.up) / tan, half(across) / (tan * aspect)) / (tank ? TANK_FILL : SCREEN_FILL) + depth;
    flight.clearance = tank ? depth + 0.08 : SCREEN_CLEARANCE;
    flight.drop = tank ? 0 : SCREEN_DROP;
    flight.startLook = cameraLook.clone();
    // Swing out in front first, then glide straight in, so it lands with no skew.
    flight.path = new THREE.CatmullRomCurve3([
      start,
      flight.centre.clone().addScaledVector(normal, range * (tank ? 1.6 : 2.5)),
      flight.centre.clone().addScaledVector(normal, range),
    ], false, 'centripetal');
  }

  /** Puts the camera at the current point of the flight. */
  function applyFlight() {
    const progress = flight.progress;
    camera.position.copy(flight.path.getPoint(progress));
    const near = flight.near * progress;
    camera.position.lerp(flight.centre, near * (1 - SCREEN_FILL / SCREEN_FILL_NEAR));
    const share = Math.min(progress / AIM_SHARE, 1);
    const aim = 1 - Math.pow(1 - share, 2.5);
    const look = flight.startLook.clone().lerp(flight.centre, aim);
    const tilt = share * share * (3 - 2 * share);
    camera.up.set(0, 1, 0).lerp(flight.up, tilt).normalize();
    camera.lookAt(look);
    // Ease out of the HUD framing: close up, the view is centred on the canvas.
    const rest = 1 - progress;
    const free = view.height - view.top * rest;
    camera.aspect = view.width / free;
    // The chair stands before the screen, the avatar perhaps before the tank: near the end, cut away what is in between.
    const reach = camera.position.distanceTo(flight.centre) - flight.clearance;
    camera.near = Math.max(CAMERA_NEAR, reach * THREE.MathUtils.smoothstep(progress, 0.45, 0.8));
    camera.setViewOffset(view.width, free, view.shiftX * rest, (view.shiftY - view.top) * rest + flight.drop * view.height * progress * (1 - near), view.width, view.height);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Tweens the flight to `to` (0 or 1); resolves when it lands. */
  function fly(to, duration, kind = flight.kind) {
    if (!(kind === 'tank' ? tankNode : screenNode)) return Promise.resolve();
    if (kind !== flight.kind) flight.progress = 0;
    flight.kind = kind;
    if (flight.progress === 0 && to > 0) planFlight();
    tankBar.hidden = true;
    flight.tween?.resolve();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return new Promise(resolve => {
      flight.tween = { from: flight.progress, to, start: performance.now(), duration: reduce ? 0 : duration, resolve };
      effects.hover(null);
      effects.near(null);
      wake();
    });
  }

  function updateFlight() {
    const tween = flight.tween;
    if (!tween) return false;
    const share = tween.duration ? Math.min((performance.now() - tween.start) / tween.duration, 1) : 1;
    flight.progress = tween.from + (tween.to - tween.from) * easeInOut(share);
    if (share >= 1) {
      flight.progress = tween.to;
      flight.tween = null;
      if (tween.to === 0) {
        flight.near = 0;
        camera.up.set(0, 1, 0);
        camera.near = CAMERA_NEAR;
        applySize();
        nearby = null;
      } else if (flight.kind === 'tank') {
        tankBar.hidden = false;
        feedButton.focus({ preventScroll: true });
      }
      tween.resolve();
    }
    if (flight.progress > 0) applyFlight();
    return true;
  }

  /** The laptop screen's rectangle on the page, in viewport pixels. */
  function screenRect() {
    if (!screenNode) return null;
    const bounds = renderer.domElement.getBoundingClientRect();
    const box = new THREE.Box3().setFromObject(screenNode);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      projected.set(x, y, z).project(camera);
      const px = bounds.left + (projected.x * 0.5 + 0.5) * bounds.width;
      const py = bounds.top + (-projected.y * 0.5 + 0.5) * bounds.height;
      left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); bottom = Math.max(bottom, py);
    }
    // The screen curves away in the middle, so its lower edge sits higher there: by this much.
    const middle = Math.min(...[box.min.z, box.max.z].map(z => {
      projected.set((box.min.x + box.max.x) / 2, box.min.y, z).project(camera);
      return bounds.top + (-projected.y * 0.5 + 0.5) * bounds.height;
    }));
    return { left, top, width: right - left, height: bottom - top, lip: bottom - middle };
  }

  function updateNearby() {
    let closest = null;
    let closestGap = Infinity;
    for (const marker of markers) {
      const gap = Math.hypot(marker.position.x - avatar.position.x, marker.position.z - avatar.position.z);
      if (gap > marker.reach + INTERACT_SLACK) continue;
      if (gap < closestGap) {
        closestGap = gap;
        closest = marker;
      }
    }
    if (closest === nearby) return;
    nearby = closest;
    // No text prompt: what is in reach glows, and E (or a click) uses it.
    effects.near(nearby);
  }

  const SOUNDS = {
    Interaction_Computer: 'typing',
    Interaction_FilingCabinet: 'drawer',
    Interaction_Door: 'step',
    Interaction_Bookshelf: 'page',
    Interaction_Whiteboard: 'marker',
    Interaction_Sofa: 'cushion',
    Interaction_CV: 'paper',
  };
  const atTank = () => flight.kind === 'tank' && flight.progress === 1 && !flight.tween;
  const leaveTank = () => fly(0, FLY_OUT_MS).then(() => renderer.domElement.focus({ preventScroll: true }));
  function trigger(marker) {
    if (!marker) return false;
    // The first use of the tank goes and looks at the fish; feeding them happens there.
    if (marker.interactionType === 'feed_fish' && tankNode && !atTank()) {
      if (flight.progress > 0 || flight.tween) return false;
      walkTarget = null;
      effects.flash(marker);
      sound.play('bubbles', 0.5);
      fly(1, FLY_IN_MS, 'tank');
      return true;
    }
    if (marker === coffeeMarker) {
      effects.flash(marker);
      getCoffee();
      idle = 0;
      wake();
      return true;
    }
    character.play('Interact');
    effects.interact(marker);
    effects.flash(marker);
    if (SOUNDS[marker.name]) sound.play(SOUNDS[marker.name]);
    // He heads over to it; collisions stop him at its edge.
    if (!atTank() && Math.hypot(marker.position.x - avatar.position.x, marker.position.z - avatar.position.z) > marker.reach + INTERACT_SLACK) {
      goTo(marker.position.x, marker.position.z);
    }
    idle = 0;
    wake();
    onDiscover({
      id: marker.discoveryId,
      marker: marker.name,
      interactionType: marker.interactionType,
      interactionText: marker.interactionText,
      room: marker.room,
    });
    return true;
  }

  function inspect() {
    if (trigger(nearby)) return true;
    onHint('Move closer to a marker, or tap it directly.');
    return false;
  }

  // Close up on the tank: feed them, or go back.
  const tankMarker = markers.find(marker => marker.interactionType === 'feed_fish');
  feedButton.addEventListener('click', () => trigger(tankMarker));
  backButton.addEventListener('click', leaveTank);
  const onTankKey = event => {
    if (event.key !== 'Escape' || !atTank() || document.querySelector('dialog[open]')) return;
    event.preventDefault();
    leaveTank();
  };
  window.addEventListener('keydown', onTankKey);

  function onKeyDown(event) {
    wake();
    if (flight.progress > 0) return;
    if (event.key === '+' || event.key === '=') return zoomBy(1.25);
    if (event.key === '-' || event.key === '_') return zoomBy(0.8);
    if (event.key.toLowerCase() === 'e') {
      event.preventDefault();
      inspect();
    }
  }

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  // Click (or touch) and drag turns the whole room; a press that barely moves taps on release.
  const ORBIT_LIMIT = THREE.MathUtils.degToRad(40);
  let press = null;
  function onPointerDown(event) {
    wake();
    if (flight.progress > 0) return;
    press = { x: event.clientX, y: event.clientY, dragged: false, id: event.pointerId };
  }
  function onPointerMove(event) {
    if (!press) {
      if (event.pointerType !== 'touch' && flight.progress === 0) hoverAt(event);
      return;
    }
    if (press.id !== event.pointerId || pinch) return;
    const dx = event.clientX - press.x;
    if (!press.dragged && Math.hypot(dx, event.clientY - press.y) < 8) return;
    press.dragged = true;
    effects.hover(null);
    renderer.domElement.setPointerCapture?.(event.pointerId);
    orbit = THREE.MathUtils.clamp(orbit - dx * 0.006, -ORBIT_LIMIT, ORBIT_LIMIT);
    aimView();
    press.x = event.clientX;
    press.y = event.clientY;
    restPose();
    wake();
  }
  function aimRay(event) {
    const bounds = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
  }
  /** What a screen point lands on: the avatar, a marker near the hit, or open floor. */
  function pick(event) {
    aimRay(event);
    if (character.loaded() && raycaster.intersectObject(character.root, true).length) return { avatar: true };
    const hit = raycaster.intersectObject(model, true)[0];
    const catHit = catMarker && cat.hit(raycaster);
    if (catHit && (!hit || catHit.distance <= hit.distance)) return { marker: catMarker };
    if (!hit) return null;
    // A hit on a marker's own furniture picks it; the smallest box wins where boxes overlap.
    const size = marker => marker.box.getSize(projected).lengthSq();
    const inside = markers
      .filter(marker => (marker.tapBox ?? marker.box)?.clone().expandByScalar(0.03).containsPoint(hit.point))
      .sort((first, second) => size(first) - size(second))[0];
    if (inside) return { marker: inside };
    const closest = markers.filter(marker => marker !== coffeeMarker)
      .map(marker => ({ marker, gap: Math.hypot(marker.position.x - hit.point.x, marker.position.z - hit.point.z) }))
      .sort((first, second) => first.gap - second.gap)[0];
    return closest && closest.gap < TAP_RANGE && closest.marker !== catMarker ? { marker: closest.marker } : { floor: hit.point };
  }
  let lastHover = null;
  function hoverAt(event) {
    const found = pick(event);
    const key = found?.marker?.name ?? (found?.avatar ? 'avatar' : null);
    if (key === lastHover) return;
    lastHover = key;
    renderer.domElement.classList.toggle('is-hovering', Boolean(key));
    effects.hover(found?.marker ?? null);
    wake();
  }
  function greet() {
    character.play('Cheer');
    bubbles.say(GREETINGS[greetings++ % GREETINGS.length]);
    idle = 0;
    wake();
  }
  function onPointerUp(event) {
    const was = press;
    press = null;
    if (was?.dragged) renderer.domElement.releasePointerCapture?.(event.pointerId);
    if (atTank()) return tapTank(event);
    if (!was || was.dragged || was.id !== event.pointerId || pinch || flight.progress > 0) return;
    tapAt(event);
  }
  /** Close up: a tap on the tank feeds the fish, a tap beside it goes back. */
  function tapTank(event) {
    aimRay(event);
    if (raycaster.intersectObject(tankNode, true).length) trigger(tankMarker);
    else leaveTank();
  }
  function tapAt(event) {
    const found = pick(event);
    if (!found) return;
    renderer.domElement.focus({ preventScroll: true });
    if (found.avatar) return greet();
    if (found.marker) return trigger(found.marker);
    goTo(found.floor.x, found.floor.z);
    idle = 0;
  }

  const onWheel = event => {
    event.preventDefault();
    zoomBy(Math.exp(-event.deltaY * 0.0015));
  };
  // Two fingers pinch the zoom; one finger keeps tapping to walk.
  const touches = new Map();
  let pinch = null;
  const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const onTouchDown = event => {
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.size === 2) {
      walkTarget = null;
      press = null;
      pinch = { spread: spread(), zoom: zoomTarget };
    }
  };
  const onTouchMove = event => {
    if (!touches.has(event.pointerId)) return;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch && touches.size === 2) {
      zoomTarget = pinch.zoom;
      zoomBy(spread() / pinch.spread);
    }
  };
  const onTouchUp = event => {
    touches.delete(event.pointerId);
    if (touches.size < 2) pinch = null;
  };
  const onWindowResize = () => applySize();
  // Also fires when the studio is hidden for the Portfolio view: the music stops there.
  const resizeObserver = window.ResizeObserver ? new ResizeObserver(() => { onWindowResize(); sound.updateMusic(); }) : null;
  resizeObserver?.observe(container);

  renderer.domElement.addEventListener('keydown', onKeyDown);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerleave', () => { lastHover = null; effects.hover(null); renderer.domElement.classList.remove('is-hovering'); });
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointerdown', onTouchDown);
  renderer.domElement.addEventListener('pointermove', onTouchMove);
  renderer.domElement.addEventListener('pointerup', onTouchUp);
  renderer.domElement.addEventListener('pointercancel', onTouchUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('resize', onWindowResize);

  // His own life, like a Sim: after a quiet spell he picks something to do,
  // walks over, does it and thinks about it. Any tap of the visitor's comes first.
  const GREETINGS = ['Hi, I\'m Khalil 👋 Have a look around!', 'Click anything in the studio 👀', 'Good to see you! 😄'];
  let greetings = 0;
  const THOUGHTS = {
    feed_fish: '💭 Are the fish hungry again?',
    water_plant: '💭 This plant looks thirsty…',
    pet_cat: '💭 Nap time, cat?',
    computer: '💭 Just one more email…',
    download_cv: '💭 Is my CV up to date?',
    contact: '💭 Who should I call back?',
    experience_list: '💭 Where did I file that?',
    project_list: '💭 How could this process run better?',
    chess: '💭 Mate in two… or three?',
    info_panel: '💭 Hmm…',
  };
  const MUSINGS = ['💭 What process should I fix next?', '💭 Small changes, big results.', '💭 Better things ahead!'];
  let idle = 0;
  let nextErrand = 5;
  let errand = null;
  let stepTimer = 0;
  function live(delta) {
    if (flight.progress > 0 || document.querySelector('dialog[open]')) return;
    if (walkTarget || wantsCoffee || character.playing('Coffee') !== null) return;
    if (errand) {
      // Arrived: do the thing and think about it.
      const marker = errand;
      errand = null;
      avatar.rotation.y = Math.atan2(-(marker.position.x - avatar.position.x), -(marker.position.z - avatar.position.z));
      character.play('Interact');
      bubbles.say(THOUGHTS[marker.interactionType] || THOUGHTS.info_panel, { thought: true });
      if (SOUNDS[marker.name]) sound.play(SOUNDS[marker.name], 0.25);
      idle = 0;
      return;
    }
    idle += delta;
    if (idle < nextErrand) return;
    idle = 0;
    nextErrand = 7 + Math.random() * 7;
    if (Math.random() < 0.25) {
      bubbles.say(MUSINGS[Math.floor(Math.random() * MUSINGS.length)], { thought: true });
      return;
    }
    errand = markers[Math.floor(Math.random() * markers.length)];
    if (errand === coffeeMarker) {
      bubbles.say('💭 Coffee first ☕', { thought: true });
      return getCoffee(0.4);
    }
    goTo(errand.position.x, errand.position.z);
  }

  // The cat's marker goes where she goes: petting works wherever she sits.
  function updateCat(delta) {
    if (flight.progress === 0) cat.update(delta);
    const { x, y, z } = cat.root.position;
    catBlob.visible = cat.loaded();
    catBlob.position.set(x, (cat.spot() ? y : 0.013) + 0.004, z);
    if (!catMarker) return;
    catMarker.position.set(x, y, z);
    cat.glow(lastHover === catMarker.name ? 0.3 : nearby === catMarker ? 0.14 : 0);
  }

  // Draw only while something changes: input, walking, the camera settling, or
  // the idle breathing in the few seconds after. Then hold the last pose.
  let awakeUntil = 0;
  let looping = false;
  function frame() {
    const delta = Math.min(clock.getDelta(), 0.05);
    const fromX = avatar.position.x;
    const fromZ = avatar.position.z;
    const flying = updateFlight();
    if (flight.progress === 0) {
      if (character.loaded()) live(delta);
      updateMovement(delta);
    }
    const moving = Math.hypot(avatar.position.x - fromX, avatar.position.z - fromZ) > 1e-4;
    walking = moving;
    const settling = flight.progress === 0 && !flying ? updateCamera(delta) : flying;
    if (moving || settling || walkTarget) awakeUntil = performance.now() + AWAKE_MS;
    // Once he is loaded he is always alive (idle breathing); the browser pauses hidden tabs itself.
    const sleeping = performance.now() > awakeUntil && !walking && !character.loaded();
    const travelled = Math.hypot(avatar.position.x - fromX, avatar.position.z - fromZ);
    character.update(sleeping ? 0 : delta, delta > 0 ? travelled / delta : 0);
    updateCoffee(sleeping ? 0 : delta);
    updateCat(delta);
    blob.position.x = avatar.position.x;
    blob.position.z = avatar.position.z;
    stepTimer = walking ? stepTimer - delta : 0;
    if (walking && stepTimer <= 0) {
      sound.play('step', 0.12);
      stepTimer = STRIDE / WALK_SPEED; // one footfall per stride; both would patter
    }
    effects.update(delta, flight.progress === 0);
    bubbles.update(delta, head.set(avatar.position.x, 1.85, avatar.position.z));
    if (flight.progress === 0) updateNearby();
    updateAnchors();
    renderer.render(scene, camera);
    if (sleeping) {
      renderer.setAnimationLoop(null);
      looping = false;
    }
  }
  function wake() {
    awakeUntil = performance.now() + AWAKE_MS;
    if (looping) return;
    looping = true;
    clock.getDelta();
    renderer.setAnimationLoop(frame);
  }

  // Phones keep the 2048 atlas that came in the GLB; wider screens swap in the
  // 4096 one after the first frame. If it fails, the 2048 one simply stays.
  if (baked?.map && container.clientWidth > DESKTOP_ATLAS_MIN_WIDTH) {
    new THREE.TextureLoader().loadAsync(`${WORLD_DIR}room-atlas-4096.webp`).then(texture => {
      texture.flipY = false;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const old = baked.map;
      baked.map = texture;
      baked.needsUpdate = true;
      old.dispose();
      wake();
    }).catch(() => {});
  }
  // three.js rebuilds its GPU state on restore; a frame has to be asked for.
  const onContextRestored = () => wake();
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

  applySize();
  updateNearby();
  wake();

  function destroy() {
    renderer.setAnimationLoop(null);
    looping = false;
    character.dispose();
    resizeObserver?.disconnect();
    window.removeEventListener('resize', onWindowResize);
    renderer.domElement.removeEventListener('keydown', onKeyDown);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointermove', onPointerMove);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    renderer.domElement.removeEventListener('pointerdown', onTouchDown);
    renderer.domElement.removeEventListener('pointermove', onTouchMove);
    renderer.domElement.removeEventListener('pointerup', onTouchUp);
    renderer.domElement.removeEventListener('pointercancel', onTouchUp);
    renderer.domElement.removeEventListener('wheel', onWheel);
    renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
    sound.dispose();
    effects.dispose();
    bubbles.dispose();
    muteButton.remove();
    tankBar.remove();
    window.removeEventListener('keydown', onTankKey);
    for (const { element } of pinned) element.style.left = element.style.top = '';
    scene.traverse(object => {
      object.geometry?.dispose();
      const material = object.material;
      if (Array.isArray(material)) material.forEach(item => item.dispose());
      else material?.dispose();
    });
    renderer.dispose();
    renderer.domElement.remove();
  }

  return {
    markers,
    destroy,
    resize: applySize,
    focus: () => renderer.domElement.focus({ preventScroll: true }),
    inspect,
    walkTo: (x, z) => { goTo(x, z); errand = null; idle = 0; wake(); },
    // Uses a marker by name, as a click on it would.
    use: name => trigger(markers.find(marker => marker.name === name)),
    greet,
    zoomBy,
    zoomLevel: () => zoom,
    // For the smoke test's budget checks: the last frame's draw calls and triangles.
    stats: () => {
      let avatarMeshes = 0;
      avatar.traverse(object => { if (object.isMesh) avatarMeshes += 1; });
      return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, avatarMeshes, avatarClips: character.clips() };
    },
    isBaked: () => baked?.isMeshBasicMaterial === true,
    // The computer: fly into the laptop screen and back out to the room view.
    flyToScreen: () => fly(1, FLY_IN_MS, 'screen'),
    flyBack: () => fly(0, FLY_OUT_MS),
    atScreen: () => flight.kind === 'screen' && flight.progress === 1,
    /** 0 shows the monitor on the desk, 1 fills the view with it. */
    screenNear(amount) {
      if (flight.kind !== 'screen' || flight.near === amount) return;
      flight.near = amount;
      applyFlight();
      wake();
    },
    atTank,
    musicPlaying: () => sound.musicPlaying,
    screenRect,
    cat,
    // Seconds into making a coffee, or null.
    coffeeTime: () => character.playing('Coffee'),
    avatarPosition: () => ({ x: avatar.position.x, z: avatar.position.z }),
    nearbyMarker: () => nearby,
  };
}
