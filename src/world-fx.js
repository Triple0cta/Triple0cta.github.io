/**
 * Small moments in the 3D studio: sound effects, the fish coming up for food,
 * the watering can over the plant, petting the cat (with its mood shown as an
 * emoji), the glow over furniture you can use, and the bubbles over the avatar.
 * world3d.js owns the scene and the avatar; this module only animates the
 * pieces it is handed and pins page elements to points in the room.
 */
import * as THREE from 'three';

const SOUND_DIR = './assets/sounds/';
const MUTE_KEY = 'khalil-world-muted';

/** Plays the clips listed in docs/SOUNDS.md; silent until the first click or tap, and when muted. The music plays while `container` is on screen. */
export function createSound(container) {
  const cache = new Map();
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* private mode: sound stays on */ }
  // Its low level (20%) is in the file itself: iPhones ignore the volume set here.
  const music = new Audio();
  music.loop = true;
  const updateMusic = () => {
    if (muted || document.hidden || !container.clientWidth) { music.pause(); return; }
    // Browsers allow sound only after a click, tap or key: until then there is nothing to load.
    if (!music.paused || navigator.userActivation?.hasBeenActive === false) return;
    if (!music.src) music.src = `${SOUND_DIR}lofi.mp3`;
    music.play().catch(() => {});
  };
  const cues = [[window, 'pointerup'], [window, 'keydown'], [document, 'visibilitychange']];
  for (const [target, type] of cues) target.addEventListener(type, updateMusic);
  return {
    play(name, volume = 0.6) {
      if (muted) return;
      let clip = cache.get(name);
      if (!clip) {
        clip = new Audio(`${SOUND_DIR}${name}.mp3`);
        clip.preload = 'auto';
        cache.set(name, clip);
      }
      const voice = clip.paused ? clip : clip.cloneNode();
      voice.volume = volume;
      voice.currentTime = 0;
      voice.play().catch(() => {});
    },
    get muted() { return muted; },
    set muted(value) {
      muted = value;
      try { localStorage.setItem(MUTE_KEY, value ? '1' : '0'); } catch { /* not saved */ }
      if (value) for (const clip of cache.values()) clip.pause();
      updateMusic();
    },
    updateMusic,
    get musicPlaying() { return !music.paused; },
    dispose() {
      for (const [target, type] of cues) target.removeEventListener(type, updateMusic);
      music.pause();
    },
  };
}

/** A soft round glow texture, used for the hover highlight and the water drops. */
function glowTexture(inner, outer) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(1, outer);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/** A page element pinned above a point in the room each frame. */
function pin(container, className) {
  const element = document.createElement('div');
  element.className = className;
  element.hidden = true;
  element.setAttribute('aria-hidden', 'true');
  container.append(element);
  return element;
}

const HINT_SECONDS = 2.4;
const CAT_MOODS = ['😺', '😸', '😼', '😾', '😴'];

/**
 * One glow mesh per marker: the triangles of the baked room that sit wholly
 * inside the marker's box, redrawn on top in warm yellow, added to the colour.
 * The room is a single baked mesh, so this is how one piece of it can light up.
 */
function buildGlows(scene, model, markers) {
  const room = model.getObjectByName('RoomBaked');
  if (!room) return [];
  room.updateMatrixWorld(true);
  const source = room.geometry.attributes.position;
  const world = new Float32Array(source.count * 3);
  const point = new THREE.Vector3();
  for (let index = 0; index < source.count; index += 1) {
    point.fromBufferAttribute(source, index).applyMatrix4(room.matrixWorld).toArray(world, index * 3);
  }
  const order = room.geometry.index;
  const corners = order ? order.count : source.count;
  const glows = [];
  for (const marker of markers) {
    if (!marker.box) continue;
    const box = marker.box.clone().expandByScalar(0.02);
    const kept = [];
    for (let corner = 0; corner < corners; corner += 3) {
      let inside = true;
      for (let k = 0; k < 3 && inside; k += 1) {
        const vertex = (order ? order.getX(corner + k) : corner + k) * 3;
        inside = box.containsPoint(point.fromArray(world, vertex));
      }
      if (!inside) continue;
      for (let k = 0; k < 3; k += 1) {
        const vertex = (order ? order.getX(corner + k) : corner + k) * 3;
        kept.push(world[vertex], world[vertex + 1], world[vertex + 2]);
      }
    }
    if (!kept.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: 0xffc83a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, depthFunc: THREE.LessEqualDepth, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
    mesh.visible = false;
    mesh.renderOrder = 2;
    mesh.name = `Glow_${marker.name}`;
    scene.add(mesh);
    glows.push({ marker, mesh, phase: glows.length * 0.9, flash: 0 });
  }
  return glows;
}

// The lamps baked into the room, each given a soft halo: object name (from
// office.geometry.json), colour, width in metres, strength, height share of the
// object, and how it moves: a candle flickers, the PC and light bar pulse.
const LAMPS = [
  ['FloorLamp', 0xff9a48, 1.0, 0.26, 0.92],
  ['TableLamp', 0xff8a3c, 0.75, 0.4, 0.6],
  ['DeskLamp', 0xffa050, 0.5, 0.35, 0.75],
  ['ShelfLampBulb', 0xffc890, 0.4, 0.35, 0.5],
  ['WallLampGlass', 0xffd9a0, 0.6, 0.35, 0.5],
  ['CandleFlame', 0xff9a40, 0.36, 0.5, 0.5, 'flicker'],
  ['PcTower', 0xff2fa0, 0.7, 0.28, 0.5, 'pulse'],
  ['LightBar', 0xff3f9a, 1.1, 0.3, 0.5, 'pulse'],
];

/** Halos over the baked lamps and dust in the window's sun beam; returns their update. */
function buildAmbience(scene, objects) {
  const map = glowTexture('rgba(255, 255, 255, 1)', 'rgba(255, 255, 255, 0)');
  const halos = [];
  for (const [name, color, width, strength, share, motion] of LAMPS) {
    const object = objects.find(entry => entry.name === name);
    if (!object) continue;
    const { min, max } = object;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, opacity: strength, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    // Blender is Z-up: (x, y, z) there is (x, z, -y) here.
    halo.position.set((min[0] + max[0]) / 2, min[2] + (max[2] - min[2]) * share, -(min[1] + max[1]) / 2);
    halo.scale.set(width, name === 'LightBar' ? width * 1.9 : width, 1);
    halo.name = `Halo_${name}`;
    halo.raycast = () => {}; // taps go through to the furniture
    scene.add(halo);
    halos.push({ material: halo.material, strength, motion });
  }
  // Dust drifts along the beam: from the window down to the patch of sun on the rug.
  const count = 26;
  const from = new THREE.Vector3(2.7, 1.7, 0.7);
  const to = new THREE.Vector3(-0.1, 0.15, -0.4);
  const seeds = Array.from({ length: count }, () => [Math.random(), Math.random() * 6.3, Math.random() * 6.3]);
  const places = new Float32Array(count * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
  const dust = new THREE.Points(geometry, new THREE.PointsMaterial({ map, color: 0xffc27a, size: 0.035, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false }));
  dust.frustumCulled = false;
  dust.raycast = () => {};
  scene.add(dust);
  const point = new THREE.Vector3();
  return clock => {
    for (const { material, strength, motion } of halos) {
      if (motion === 'flicker') material.opacity = strength * (0.8 + 0.12 * Math.sin(clock * 11) + 0.08 * Math.sin(clock * 17.3));
      if (motion === 'pulse') material.opacity = strength * (0.85 + 0.15 * Math.sin(clock * 1.3));
    }
    seeds.forEach(([along, a, b], index) => {
      point.lerpVectors(from, to, (along + clock * 0.012) % 1);
      point.x += Math.sin(clock * 0.21 + a) * 0.25;
      point.y += Math.sin(clock * 0.17 + b) * 0.2;
      point.z += Math.cos(clock * 0.19 + a + b) * 0.3;
      point.toArray(places, index * 3);
    });
    geometry.attributes.position.needsUpdate = true;
  };
}

export function createEffects({ scene, model, camera, container, markers, sound, objects = [], cat: roamer }) {
  const node = name => model.getObjectByName(name);
  const marker = type => markers.find(entry => entry.interactionType === type);
  const projected = new THREE.Vector3();
  const place = (element, point, offsetY = 0) => {
    projected.copy(point).project(camera);
    const visible = projected.z < 1;
    element.hidden = !visible;
    if (!visible) return;
    const x = (projected.x * 0.5 + 0.5) * container.clientWidth;
    const y = (-projected.y * 0.5 + 0.5) * container.clientHeight;
    element.style.transform = `translate(${(x - element.offsetWidth / 2).toFixed(1)}px, ${(y - element.offsetHeight - offsetY).toFixed(1)}px)`;
  };
  const tasks = [];
  const run = (duration, step, done) => tasks.push({ age: 0, duration, step, done });

  // Furniture you can use: a faint glow that goes round as a hint, brighter in reach
  // of the avatar, brightest under the pointer, and a flash when used or tapped.
  const glows = buildGlows(scene, model, markers);
  const updateAmbience = buildAmbience(scene, objects);
  let hovered = null;
  let nearby = null;
  let clock = 0;

  // Fish: they idle in slow loops, and swim up to food when it lands.
  const tank = node('FishTankWater');
  const tankBox = tank ? new THREE.Box3().setFromObject(tank) : null;
  const fish = ['Fish', 'Fish2'].map(node).filter(Boolean).map((mesh, index) => ({ mesh, home: mesh.position.clone(), heading: 0, phase: index * 2.1 }));
  // How far from the middle a fish may swim without its nose or tail touching the glass.
  const tankCentre = tankBox?.getCenter(new THREE.Vector3());
  const swim = tankBox?.getSize(new THREE.Vector3()).multiplyScalar(0.5).subScalar(0.11);
  const flakes = [];
  const flakeMaterial = new THREE.MeshLambertMaterial({ color: 0xc8742a });
  const tin = new THREE.Group();
  const tinBody = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 20), new THREE.MeshLambertMaterial({ color: 0xe8b23a }));
  const tinLid = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.064, 0.03, 20), new THREE.MeshLambertMaterial({ color: 0xc0392b }));
  tinLid.position.y = 0.085;
  tin.add(tinBody, tinLid);
  tin.visible = false;
  scene.add(tin);

  function feedFish() {
    if (!tankBox || tin.visible) return;
    const centre = tankBox.getCenter(new THREE.Vector3());
    const top = tankBox.max.y;
    tin.position.set(centre.x, top + 0.35, centre.z);
    tin.rotation.set(0, 0, 0);
    tin.visible = true;
    sound.play('food-shake');
    run(1.6, share => {
      tin.position.y = top + 0.2 + 0.15 * Math.min(share * 4, 1);
      tin.rotation.z = share > 0.25 ? Math.PI * 0.75 + Math.sin(share * 60) * 0.25 : share * 4 * Math.PI * 0.75;
      if (share > 0.3 && flakes.length < 14 && Math.random() < 0.5) {
        const flake = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.004, 0.014), flakeMaterial);
        flake.position.set(centre.x + (Math.random() - 0.5) * 0.12, top + 0.12, centre.z + (Math.random() - 0.5) * 0.12);
        flake.userData.speed = 0.25 + Math.random() * 0.2;
        scene.add(flake);
        flakes.push(flake);
      }
    }, () => {
      tin.visible = false;
      sound.play('bubbles', 0.5);
    });
  }

  function updateFish(delta) {
    const surface = tankBox ? tankBox.max.y - 0.03 : 0;
    const floor = tankBox ? tankBox.min.y + 0.06 : 0;
    for (const flake of flakes) {
      flake.position.y -= flake.userData.speed * delta * (flake.position.y > surface ? 1 : 0.08);
      flake.rotation.y += delta * 2;
      if (flake.position.y < floor) flake.position.y = floor;
    }
    for (const swimmer of fish) {
      swimmer.phase += delta * 0.45;
      const { mesh, home, phase } = swimmer;
      const food = flakes[0];
      // World point of the flake in the fish's parent space, or the next point of a slow lap of the tank.
      const goal = food ? mesh.parent.worldToLocal(food.position.clone()) : home.clone();
      if (!food && tankBox) {
        goal.x = tankCentre.x + Math.sin(phase * 2) * swim.x;
        goal.z = tankCentre.z + Math.cos(phase) * swim.z;
        goal.y += Math.sin(phase * 1.7) * 0.02;
      }
      const step = goal.sub(mesh.position);
      const length = step.length();
      if (length > 1e-4) {
        mesh.position.addScaledVector(step, Math.min(1, ((food ? 0.35 : 0.16) * delta) / length));
        // Turn smoothly towards the heading, with a little wag of the whole body.
        const turn = Math.atan2(step.x, step.z) - swimmer.heading;
        swimmer.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, delta * (food ? 8 : 3));
        mesh.rotation.y = swimmer.heading + Math.sin(clock * (food ? 16 : 8) + phase) * 0.12;
      }
      if (food && length < 0.03) {
        scene.remove(food);
        food.geometry.dispose();
        flakes.shift();
      }
    }
    return flakes.length > 0 || tin.visible;
  }

  // The watering can lifts over the plant, tips, and pours drops into the pot.
  const can = node('WateringCan');
  const canHome = can ? { position: can.position.clone(), rotation: can.rotation.clone() } : null;
  const plant = marker('water_plant');
  const dropMaterial = new THREE.SpriteMaterial({ map: glowTexture('rgba(90, 170, 255, 0.95)', 'rgba(90, 170, 255, 0)'), transparent: true, depthWrite: false });
  const drops = [];
  let pouring = false;

  function waterPlant() {
    if (!can || !plant || pouring) return;
    pouring = true;
    const start = can.position.clone();
    const above = can.parent.worldToLocal(new THREE.Vector3(plant.position.x + 0.25, plant.position.y + 0.75, plant.position.z));
    sound.play('water-pour');
    run(3.2, share => {
      const rise = Math.min(share / 0.25, 1);
      const back = Math.max((share - 0.8) / 0.2, 0);
      const there = rise * (1 - back);
      can.position.lerpVectors(start, above, there * there * (3 - 2 * there));
      // Tip forward while it is over the pot.
      const tip = Math.min(Math.max((share - 0.25) / 0.08, 0), 1) * Math.min(Math.max((0.8 - share) / 0.08, 0), 1);
      can.rotation.z = canHome.rotation.z + 0.7 * tip;
      if (tip > 0.5 && Math.random() < 0.6) {
        const drop = new THREE.Sprite(dropMaterial);
        drop.scale.setScalar(0.05);
        drop.position.set(plant.position.x + (Math.random() - 0.5) * 0.12, plant.position.y + 0.55, plant.position.z + (Math.random() - 0.5) * 0.12);
        drop.userData.velocity = 0;
        scene.add(drop);
        drops.push(drop);
      }
    }, () => {
      can.position.copy(canHome.position);
      can.rotation.copy(canHome.rotation);
      pouring = false;
    });
  }

  function updateDrops(delta) {
    const floor = plant ? plant.position.y - 0.1 : 0;
    for (let index = drops.length - 1; index >= 0; index -= 1) {
      const drop = drops[index];
      drop.userData.velocity += 4 * delta;
      drop.position.y -= drop.userData.velocity * delta;
      if (drop.position.y < floor) {
        scene.remove(drop);
        drops.splice(index, 1);
      }
    }
    return drops.length > 0 || pouring;
  }

  // The cat: a mood emoji floats over it and changes now and then; petting makes it purr.
  const emote = pin(container, 'world-emote');
  const hand = pin(container, 'world-emote');
  hand.textContent = '🖐️';
  let mood = '😺';
  let moodTimer = 12;
  let petting = 0;
  emote.textContent = mood;
  const catPoint = new THREE.Vector3();

  // Three takes of one real cat, in turn, so she never repeats herself.
  const MEOWS = ['meow', 'meow-2', 'meow-3'];
  let meows = 0;
  function petCat() {
    roamer.pet();
    sound.play(MEOWS[meows++ % MEOWS.length], 0.5);
    setTimeout(() => sound.play('purr', 0.5), 700);
    petting = 2.6;
    mood = '😻';
    moodTimer = 10;
  }

  function updateCat(delta) {
    emote.hidden = !roamer.loaded();
    if (!roamer.loaded()) return false;
    catPoint.copy(roamer.root.position).y += 0.5;
    moodTimer -= delta;
    if (moodTimer < 0) {
      mood = CAT_MOODS[Math.floor(Math.random() * CAT_MOODS.length)];
      moodTimer = 14 + Math.random() * 10;
    }
    if (emote.textContent !== mood) emote.textContent = mood;
    place(emote, catPoint, 8 + Math.sin(clock * 2) * 3);
    petting = Math.max(0, petting - delta);
    hand.hidden = petting === 0;
    if (petting) {
      place(hand, catPoint, -18);
      hand.style.transform += ` translateX(${(Math.sin(clock * 9) * 14).toFixed(1)}px) rotate(${(Math.sin(clock * 9) * 12).toFixed(1)}deg)`;
    }
    return petting > 0;
  }

  /** Sets the marker under the pointer, or null. */
  function hover(target) { hovered = target; }
  /** Sets the marker in reach of the avatar, or null. */
  function near(target) { nearby = target; }
  /** Lights a marker up for a moment: the feedback for a click, tap or E. */
  function flash(target) {
    const glow = glows.find(entry => entry.marker === target);
    if (glow) glow.flash = 1;
  }

  function updateGlows(delta, hints) {
    let flashing = false;
    // The hint visits one piece at a time, so the dusk light stays unwashed and
    // only that piece is drawn twice.
    const turn = clock / HINT_SECONDS;
    for (const [index, glow] of glows.entries()) {
      glow.flash = Math.max(0, glow.flash - delta * 1.6);
      flashing ||= glow.flash > 0;
      const breathe = Math.sin(clock * 2.2 + glow.phase) * 0.5 + 0.5;
      let opacity = hints && index === Math.floor(turn) % glows.length ? Math.sin((turn % 1) * Math.PI) * 0.16 : 0;
      if (glow.marker === nearby) opacity = 0.16 + breathe * 0.06;
      if (glow.marker === hovered) opacity = 0.3 + Math.sin(clock * 4) * 0.05;
      opacity = Math.max(opacity, glow.flash * 0.55);
      glow.mesh.material.opacity = opacity;
      glow.mesh.visible = opacity > 0.01;
    }
    return flashing;
  }

  /** Plays the effect a marker's interaction asks for, if it has one. */
  function interact(entry) {
    const effects = { feed_fish: feedFish, water_plant: waterPlant, pet_cat: petCat };
    effects[entry.interactionType]?.();
  }

  /** Advances everything by `delta` seconds (`hints`: let the hint glow go round); true while something is still moving. */
  function update(delta, hints = true) {
    clock += delta;
    updateAmbience(clock);
    for (let index = tasks.length - 1; index >= 0; index -= 1) {
      const task = tasks[index];
      task.age += delta;
      const share = Math.min(task.age / task.duration, 1);
      task.step(share);
      if (share >= 1) {
        tasks.splice(index, 1);
        task.done?.();
      }
    }
    const busy = [updateFish(delta), updateDrops(delta), updateCat(delta), updateGlows(delta, hints)].some(Boolean);
    return busy || tasks.length > 0;
  }

  function dispose() {
    for (const element of [emote, hand]) element.remove();
  }

  return { hover, near, flash, interact, update, dispose, place };
}

/**
 * The avatar's thought and speech bubbles. `say` shows one for a few seconds;
 * world3d.js calls `update` each frame with the point above his head.
 */
export function createBubbles({ container, place, sound }) {
  const bubble = pin(container, 'world-bubble');
  let left = 0;
  return {
    say(text, { thought = false, seconds = 3.5 } = {}) {
      bubble.textContent = text;
      bubble.classList.toggle('is-thought', thought);
      bubble.setAttribute('aria-hidden', 'false');
      bubble.setAttribute('role', 'status');
      left = seconds;
      sound.play('pop', 0.35);
    },
    update(delta, head) {
      left = Math.max(0, left - delta);
      if (!left) {
        bubble.hidden = true;
        return false;
      }
      place(bubble, head, 6);
      return true;
    },
    dispose() { bubble.remove(); },
  };
}
