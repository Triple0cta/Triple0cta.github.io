/**
 * The espresso machine on the bar: one live cup, the coffee running into it and
 * its steam. Khalil presses the button, waits, takes the cup, drinks and puts it
 * back; his motion is the Coffee clip in avatar-gait.js, and everything here
 * follows that clip's time (COFFEE), so stopping him halfway sends the cup home.
 * The room itself is baked, so the bake leaves this cup out (build_coffee_bar).
 */
import * as THREE from 'three';
import { COFFEE } from './avatar-gait.js';

// Measured from the bar's back right corner (its box in office.geometry.json).
const CUP_FROM_CORNER = new THREE.Vector3(0.2575, 0.923, 0.3287);
const STAND_FROM_CORNER = new THREE.Vector3(0.79, 0, 0.46); // on free floor, beside the machine
const MACHINE_DEPTH = 0.52; // how much of the bar's length the machine takes
const CUP_HEIGHT = 0.088;
const SPOUT = 0.135; // above the tray the cup stands on
const GLIDE = 0.55; // seconds the cup takes between the machine and his hand
// From the middle of his fist to the cup's foot, as he sees it: towards his other hand, up, ahead.
const GRIP = new THREE.Vector3(0.065, -0.012, 0.02);
const PUFFS = 6;

const share = (time, from, to) => THREE.MathUtils.clamp((time - from) / (to - from), 0, 1);
const smooth = value => value * value * (3 - 2 * value);

function steamTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const paint = canvas.getContext('2d');
  const gradient = paint.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255, 244, 230, 1)');
  gradient.addColorStop(1, 'rgba(255, 244, 230, 0)');
  paint.fillStyle = gradient;
  paint.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** The click area, the machine's middle and where he stands, from the bar's box (three.js axes). */
export function coffeePlaces(bar) {
  const corner = new THREE.Vector3(bar.min.x, 0, bar.min.z);
  const box = new THREE.Box3(corner.clone().setY(CUP_FROM_CORNER.y - 0.06), new THREE.Vector3(bar.max.x, bar.max.y, bar.min.z + MACHINE_DEPTH));
  return { box, position: box.getCenter(new THREE.Vector3()).setY(0), stand: corner.clone().add(STAND_FROM_CORNER), cup: corner.clone().add(CUP_FROM_CORNER) };
}

export function createCoffee({ scene, home, sound }) {
  const cup = new THREE.Group();
  cup.name = 'CoffeeCup';
  const glaze = new THREE.MeshLambertMaterial({ color: 0xce7a28, side: THREE.DoubleSide });
  const wall = [[0, 0], [0.035, 0], [0.042, 0.012], [0.044, CUP_HEIGHT], [0.038, CUP_HEIGHT], [0.036, 0.012], [0, 0.012]].map(([x, y]) => new THREE.Vector2(x, y));
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 12), glaze);
  handle.position.set(-0.05, CUP_HEIGHT * 0.5, 0);
  const drink = new THREE.Mesh(new THREE.CircleGeometry(0.037, 16), new THREE.MeshLambertMaterial({ color: 0x4a2a1a }));
  drink.rotation.x = -Math.PI / 2;
  cup.add(new THREE.Mesh(new THREE.LatheGeometry(wall, 18), glaze), handle, drink);
  const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.003, 1, 6), drink.material);
  stream.visible = false;
  scene.add(cup, stream);
  const map = steamTexture();
  const puffs = Array.from({ length: PUFFS }, (_, index) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false }));
    sprite.renderOrder = 3;
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, age: index / PUFFS, from: new THREE.Vector3() };
  });

  let held = 0; // 0 on the machine, 1 in his hand
  let before = null; // the clip's time last frame
  let level = 0;
  let steam = 0;
  const grip = new THREE.Vector3();
  const between = new THREE.Vector3();
  const upright = new THREE.Quaternion();
  const facing = new THREE.Quaternion();
  const tilt = new THREE.Quaternion();
  const AHEAD = new THREE.Vector3(1, 0, 0);

  /** `time` is where the Coffee clip is (null when he is not making any), `hand` his right fist in the room, `heading` which way he faces. */
  function update(delta, time, hand, heading, volume = 1) {
    const passed = at => time !== null && time >= at && (before === null || before < at);
    if (passed(COFFEE.pour)) sound.play('coffee-brew', 0.5 * volume);
    if (passed(COFFEE.back + GLIDE)) sound.play('cup', 0.4 * volume);
    before = time;

    // The glide is a curve that comes out from under the spout before it turns to him.
    const wanted = time !== null && time >= COFFEE.take && time < COFFEE.back ? 1 : 0;
    held = THREE.MathUtils.clamp(held + (wanted ? delta : -delta) / GLIDE, 0, 1);
    const way = smooth(held);
    facing.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, heading);
    grip.copy(GRIP).applyQuaternion(facing).add(hand);
    between.copy(home).add(new THREE.Vector3(0.12, 0.03, 0.2));
    cup.position.copy(home).multiplyScalar((1 - way) ** 2).addScaledVector(between, 2 * way * (1 - way)).addScaledVector(grip, way ** 2);
    const lean = time === null ? 0 : Math.max(...COFFEE.sips.map(sip => smooth(share(time, sip - 0.35, sip)) * (1 - smooth(share(time, sip + 0.7, sip + 1.05)))));
    tilt.setFromAxisAngle(AHEAD, -0.75 * lean); // the rim comes to his lips
    cup.quaternion.copy(upright.identity()).slerp(facing.multiply(tilt), way);

    const pouring = time !== null && time > COFFEE.pour && time < COFFEE.poured;
    if (time !== null) {
      level = share(time, COFFEE.pour, COFFEE.poured);
      COFFEE.sips.forEach((sip, index) => { if (time > sip + 0.5) level = index === COFFEE.sips.length - 1 ? 0 : 0.55; });
    } else if (held === 0) level = 0;
    drink.visible = level > 0.02;
    drink.position.y = 0.014 + (CUP_HEIGHT - 0.026) * level;
    stream.visible = pouring;
    if (pouring) {
      const bottom = home.y + drink.position.y;
      const top = home.y + SPOUT;
      stream.scale.y = top - bottom;
      stream.position.set(home.x, (top + bottom) / 2, home.z);
    }

    steam += ((level > 0.1 ? 1 : 0) - steam) * Math.min(1, delta * 2);
    for (const puff of puffs) {
      puff.age += delta / 1.6;
      if (puff.age >= 1) {
        puff.age %= 1;
        puff.from.copy(cup.position).add(between.set((Math.random() - 0.5) * 0.04, CUP_HEIGHT, (Math.random() - 0.5) * 0.04));
      }
      const { sprite, age, from } = puff;
      sprite.visible = steam > 0.02 && from.y > 0;
      sprite.position.set(from.x + Math.sin(age * 5 + from.x * 90) * 0.02, from.y + age * 0.24, from.z);
      sprite.scale.setScalar(0.06 + age * 0.12);
      sprite.material.opacity = steam * 0.34 * Math.sin(age * Math.PI);
    }
  }

  return { update, cup, busy: () => held > 0 };
}
