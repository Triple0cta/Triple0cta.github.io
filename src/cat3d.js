/**
 * The cat: she sits somewhere for a while, walks to the next spot and jumps up
 * on it. Her GLB (portfolio-world/blender/scripts/build_cat.py) holds two
 * poses: `CatSit`, and `CatWalk` with four legs and a tail to swing. Only one
 * is drawn at a time. She loads after the room, like the avatar.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CAT_SPOTS, findPath } from './world-navigation.js';

const WALK_SPEED = 0.5;
const JUMP_SECONDS = 0.55;
const angle = value => Math.atan2(Math.sin(value), Math.cos(value));

/**
 * `navigation` is the floor for a walker of CAT_RADIUS and `avatar` the node she
 * walks around. Returns `root`, `update(delta)`, `pet()`, `goTo(name)`, `spot()`,
 * `glow(amount)`, `hit(raycaster)`, `ready` and `loaded()`.
 */
export function createCat({ dir, navigation, avatar, onLand = () => {}, onLoad = () => {} }) {
  const root = new THREE.Group();
  root.name = 'Cat';
  let sit = null;
  let walk = null;
  let material = null;
  const parts = {};
  let spot = CAT_SPOTS[0];
  let goal = null;
  let path = null;
  let jump = null;
  let rest = 9;
  let stride = 0;
  let clock = 0;
  let landed = 1;
  root.position.set(spot.x, spot.y, spot.z);
  root.rotation.y = spot.heading;

  const ready = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${dir}cat.glb`).then(gltf => {
    gltf.scene.traverse(object => {
      if (object.name.startsWith('Cat')) parts[object.name] = object;
      if (!object.isMesh) return;
      // Green and blue a little up: the room's orange light would turn her red.
      material ??= new THREE.MeshLambertMaterial({ name: 'Cat', map: object.material.map, color: new THREE.Color(0.92, 1.08, 1.12), emissive: 0xffc83a, emissiveIntensity: 0 });
      object.material = material;
    });
    sit = parts.CatSit;
    walk = parts.CatWalk;
    root.add(gltf.scene);
    pose(false);
    onLoad();
  });

  function pose(walking) {
    sit.visible = !walking;
    walk.visible = walking;
  }

  /** Him as a piece of furniture, so she walks round him. */
  function floor() {
    const { x, z } = avatar.position;
    const gap = 0.36;
    // Too close to plan around: ignore him rather than be stuck.
    if (Math.abs(root.position.x - x) < gap && Math.abs(root.position.z - z) < gap) return navigation;
    return { ...navigation, obstacles: [...navigation.obstacles, { name: 'Avatar', minX: x - gap, maxX: x + gap, minZ: z - gap, maxZ: z + gap }] };
  }

  function startJump(to, done) {
    jump = { age: 0, from: root.position.clone(), to: new THREE.Vector3(to.x, to.y ?? 0, to.z), done };
    pose(true);
  }

  function setOff() {
    path = findPath(root.position, goal.from ?? goal, floor()) ?? findPath(root.position, goal.from ?? goal, navigation);
    if (!path) { goal = null; rest = 5; return; }
    pose(true);
  }

  /** Off to `name`, or anywhere but here. */
  function goTo(name) {
    if (!sit || goal) return false;
    const others = CAT_SPOTS.filter(entry => entry !== spot);
    goal = CAT_SPOTS.find(entry => entry.name === name) ?? others[Math.floor(Math.random() * others.length)];
    if (goal === spot) { goal = null; return false; }
    if (spot.from) startJump(spot.from, setOff);
    else setOff();
    return true;
  }

  function settle() {
    spot = goal;
    goal = null;
    path = null;
    rest = 10 + Math.random() * 12;
    landed = 0;
    root.position.set(spot.x, spot.y, spot.z);
    pose(false);
    onLand(spot.name);
  }

  function turnTo(heading, rate, delta) {
    root.rotation.y += angle(heading - root.rotation.y) * Math.min(1, rate * delta);
  }

  function swing(amount) {
    // Diagonal pairs, as cats walk.
    for (const [name, phase] of [['CatLegFL', 0], ['CatLegBR', 0], ['CatLegFR', Math.PI], ['CatLegBL', Math.PI]]) {
      parts[name].rotation.x = Math.sin(stride + phase) * amount;
    }
    parts.CatBody.position.y = Math.abs(Math.sin(stride)) * 0.006;
    parts.CatTail.rotation.z = Math.sin(clock * 3) * 0.16;
  }

  function update(delta) {
    if (!sit) return;
    clock += delta;
    if (jump) {
      jump.age += delta;
      const share = Math.min(jump.age / JUMP_SECONDS, 1);
      const { from, to } = jump;
      root.position.lerpVectors(from, to, share);
      root.position.y += Math.sin(share * Math.PI) * (0.12 + Math.abs(to.y - from.y) * 0.35);
      turnTo(Math.atan2(to.x - from.x, to.z - from.z), 14, delta);
      parts.CatLegFL.rotation.x = parts.CatLegFR.rotation.x = -0.8 * Math.sin(share * Math.PI);
      parts.CatLegBL.rotation.x = parts.CatLegBR.rotation.x = 0.8 * Math.sin(share * Math.PI);
      if (share === 1) {
        const { done } = jump;
        jump = null;
        done();
      }
      return;
    }
    if (path) {
      const next = path[0];
      const x = next.x - root.position.x;
      const z = next.z - root.position.z;
      const length = Math.hypot(x, z);
      const step = WALK_SPEED * delta;
      if (length <= step) {
        path.shift();
        if (path.length) return;
        path = null;
        if (goal.from) startJump(goal, settle);
        else settle();
        return;
      }
      // He stepped into the way: go round.
      const ahead = Math.hypot(avatar.position.x - root.position.x - (x / length) * 0.25, avatar.position.z - root.position.z - (z / length) * 0.25);
      if (ahead < 0.3 && clock - (path.planned ?? -1) > 0.8) {
        setOff();
        if (path) path.planned = clock;
        return;
      }
      root.position.x += (x / length) * step;
      root.position.z += (z / length) * step;
      root.position.y = 0.013;
      turnTo(Math.atan2(x, z), 9, delta);
      stride += delta * 11;
      swing(0.5);
      return;
    }
    // Sitting: she turns to her favourite side, breathes, and squashes a little on landing.
    turnTo(spot.heading, 7, delta);
    landed = Math.min(1, landed + delta * 4);
    const squash = Math.sin(landed * Math.PI) * 0.10 - Math.sin(clock * 2) * 0.006;
    sit.scale.y = 1 - squash;
    rest -= delta;
    if (rest <= 0) goTo();
  }

  return {
    root,
    update,
    goTo,
    ready,
    /** She stays put a while longer when petted. */
    pet() { rest = Math.max(rest, 8); },
    glow(amount) { if (material) material.emissiveIntensity = amount; },
    loaded: () => sit !== null,
    /** The first hit on the pose being drawn. */
    hit: raycaster => (sit ? raycaster.intersectObject(sit.visible ? sit : walk, true)[0] : undefined),
    spot: () => (goal ? null : spot.name),
  };
}
