/**
 * Khalil's standing and walking motion, written for his own short legs.
 *
 * The KayKit clips in avatar.glb were made for another body: on his, the feet
 * slid, the waist twisted under a stiff chest and he bobbed while standing.
 * These replace Idle and Walking_A at load time, and plant the feet in the
 * one-off clips. Feet follow a ground path and the legs are solved to reach
 * them, so a planted foot never slides.
 *
 * Everything is posed in model space (he faces +Z) as turns away from the
 * first frame of the exported Idle.
 */
import * as THREE from 'three';

const LEGS = ['l', 'r'];
const STANCE = 0.54; // share of the cycle a foot is on the ground
const STEP_FRONT = 0.125; // metres the foot lands ahead of its standing place
const STEP_BACK = 0.15;
const BALL = 0.105; // from the ankle forward to where the sole bends
const HEEL = 0.05; // from the ankle back to the heel
const LIFT = 0.045;
/** The middle of his right fist in the standing pose, in his own space. */
export const FIST = new THREE.Vector3(-0.237, 0.38, -0.02);
const WALK_KEYS = 48;
const POSE_KEYS_PER_SECOND = 15;

/** Metres he covers in one full cycle (two steps); the clip lasts one second. */
export const STRIDE = (STEP_FRONT + STEP_BACK) / STANCE;

/**
 * The Coffee clip, in seconds: he presses the button, the coffee runs, he takes
 * the cup, turns to the room, sips twice and puts it back. src/coffee.js moves
 * the cup by the same times.
 */
export const COFFEE = { press: 0.6, pour: 0.9, poured: 3.5, take: 4.2, turn: 5, sips: [6.1, 8.5], turnBack: 10.2, back: 11, length: 12 };

const rad = THREE.MathUtils.degToRad;
const smooth = (value, from, to) => THREE.MathUtils.smoothstep(value, from, to);
const wave = phase => Math.sin(phase * Math.PI * 2);

function turn(pitch = 0, yaw = 0, roll = 0) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(pitch), rad(yaw), rad(roll), 'YXZ'));
}

/** The value at `time` between keys of [time, value, value...], easing from one to the next. */
function between(keys, time) {
  const next = keys.findIndex(key => key[0] >= time);
  if (next < 1) return keys.at(next).slice(1);
  const [from, to] = [keys[next - 1], keys[next]];
  const share = smooth(time, from[0], to[0]);
  return from.slice(1).map((value, index) => value + (to[index + 1] - value) * share);
}

/** Where a foot is at `phase` of its own cycle: along, height above the ground, and pitch (toes down is positive). */
function footPath(phase) {
  if (phase < STANCE) {
    const s = phase / STANCE;
    return { z: STEP_FRONT - (STEP_FRONT + STEP_BACK) * s, lift: 0, pitch: -16 * (1 - smooth(s, 0, 0.22)) + 36 * smooth(s, 0.55, 1) };
  }
  // The swing leaves and lands at ground speed, so there is no jerk at either end.
  const s = (phase - STANCE) / (1 - STANCE);
  const speed = -STRIDE * (1 - STANCE);
  const z = -STEP_BACK * (2 * s ** 3 - 3 * s ** 2 + 1) + speed * (s ** 3 - 2 * s ** 2 + s) + STEP_FRONT * (3 * s ** 2 - 2 * s ** 3) + speed * (s ** 3 - s ** 2);
  return { z, lift: LIFT * Math.sin(Math.PI * s) ** 2, pitch: 36 - 52 * smooth(s, 0, 0.9) };
}

/**
 * Ties his whole face to the head bone. The export let the lips, cheeks and ears
 * follow the chest and arms a little, while the beard follows only the head, so
 * his mouth wiggled as he walked. The neck and hood below keep their blend.
 * Call it once, before any clip has moved him.
 */
export function steadyFace(model) {
  model.updateMatrixWorld(true);
  const point = new THREE.Vector3();
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const head = mesh.skeleton.bones.findIndex(bone => bone.name === 'head');
    if (head < 0) return;
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const neck = mesh.skeleton.bones[head].getWorldPosition(new THREE.Vector3()).y;
    const heights = Array.from({ length: skinIndex.count }, (_, index) => mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld).y);
    heights.forEach((height, index) => {
      const hold = smooth(height, neck + 0.08, neck + 0.113); // from the top of the hood to just under the lips
      if (!hold) return;
      const bones = [0, 1, 2, 3].map(slot => skinIndex.getComponent(index, slot));
      const weights = [0, 1, 2, 3].map(slot => skinWeight.getComponent(index, slot));
      let slot = bones.findIndex((bone, at) => bone === head && weights[at] > 0);
      if (slot < 0) slot = weights.indexOf(Math.min(...weights));
      skinIndex.setComponent(index, slot, head);
      weights.forEach((weight, at) => skinWeight.setComponent(index, at, weight * (1 - hold) + (at === slot ? hold : 0)));
    });
    skinIndex.needsUpdate = true;
    skinWeight.needsUpdate = true;
  });
}

export function tuneClips(model, clips) {
  const idle = clips.find(clip => clip.name === 'Idle');
  const bones = {};
  model.traverse(object => { if (object.isBone) bones[object.name.replace('.', '')] = object; });
  if (!idle || !bones.hips || !bones.footl || !bones.footr) return clips;

  const mixer = new THREE.AnimationMixer(model);
  const pose = (clip, time) => {
    mixer.stopAllAction();
    mixer.clipAction(clip).play();
    mixer.setTime(time);
    model.updateMatrixWorld(true);
  };
  const toModel = new THREE.Matrix4();
  const place = bone => bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(toModel);
  const facing = bone => bone.getWorldQuaternion(new THREE.Quaternion());

  pose(idle, 0);
  toModel.copy(model.matrixWorld).invert();
  const names = Object.keys(bones); // parents come before children
  const rest = Object.fromEntries(names.map(name => [name, { at: place(bones[name]), turn: facing(bones[name]) }]));
  const base = facing(bones.hips.parent);
  const basePosition = bones.hips.parent.worldToLocal(bones.hips.getWorldPosition(new THREE.Vector3()));
  const offset = (from, to) => rest[to].at.clone().sub(rest[from].at);

  /** Leg turns that put the ankle at `ankle`, the knee pointing ahead. */
  function solveLeg(side, hipsAt, hipsTurn, ankle, foot) {
    const thigh = offset(`upperleg${side}`, `lowerleg${side}`);
    const shin = offset(`lowerleg${side}`, `foot${side}`);
    const hip = offset('hips', `upperleg${side}`).applyQuaternion(hipsTurn).add(hipsAt);
    const reach = ankle.clone().sub(hip);
    const a = thigh.length();
    const b = shin.length();
    const distance = Math.min(reach.length(), (a + b) * 0.9999);
    const along = reach.normalize();
    const ahead = new THREE.Vector3(0, 0, 1).addScaledVector(along, -along.z).normalize();
    const bend = Math.acos(THREE.MathUtils.clamp((a * a + distance * distance - b * b) / (2 * a * distance), -1, 1));
    const knee = along.clone().multiplyScalar(a * Math.cos(bend)).addScaledVector(ahead, a * Math.sin(bend));
    const lower = along.clone().multiplyScalar(distance).sub(knee);
    return {
      [`upperleg${side}`]: new THREE.Quaternion().setFromUnitVectors(thigh.normalize(), knee.normalize()),
      [`lowerleg${side}`]: new THREE.Quaternion().setFromUnitVectors(shin.normalize(), lower.normalize()),
      [`foot${side}`]: foot,
    };
  }

  /** The middle of his right fist while his arm hangs: the fist sits well outside its own bone. */
  const fist = FIST.clone();

  /** Right arm turns that bring the fist to `target` with the elbow low, the chest turned by `chest`. */
  function solveArm(target, chest) {
    const upper = offset('upperarmr', 'lowerarmr');
    const fore = fist.clone().sub(rest.lowerarmr.at);
    const shoulder = offset('chest', 'upperarmr').applyQuaternion(chest).add(rest.chest.at);
    const reach = target.clone().sub(shoulder);
    const a = upper.length();
    const b = fore.length();
    const distance = Math.min(reach.length(), (a + b) * 0.999);
    const along = reach.normalize();
    const low = new THREE.Vector3(-0.45, -1, -0.1);
    low.addScaledVector(along, -low.dot(along)).normalize();
    const bend = Math.acos(THREE.MathUtils.clamp((a * a + distance * distance - b * b) / (2 * a * distance), -1, 1));
    const elbow = along.clone().multiplyScalar(a * Math.cos(bend)).addScaledVector(low, a * Math.sin(bend));
    const lower = along.clone().multiplyScalar(distance).sub(elbow);
    return {
      upperarmr: new THREE.Quaternion().setFromUnitVectors(upper.normalize(), elbow.normalize()),
      lowerarmr: new THREE.Quaternion().setFromUnitVectors(fore.normalize(), lower.normalize()),
    };
  }

  /** Ankle position for a foot path point; the sole turns about its ball or its heel. */
  function ankleAt(side, { z, lift, pitch }) {
    const ankle = rest[`foot${side}`].at.clone();
    const pivot = new THREE.Vector3(0, -ankle.y, pitch > 0 ? BALL : -HEEL);
    const turned = pivot.clone().applyQuaternion(turn(pitch));
    return ankle.add(pivot).sub(turned).add(new THREE.Vector3(0, lift, z));
  }

  /** A clip from `turnsAt(t)`: model-space turns per bone (missing ones follow their parent) and the hips' shift. */
  function build(name, duration, count, turnsAt) {
    const times = Array.from({ length: count + 1 }, (_, index) => (duration * index) / count);
    const values = Object.fromEntries(names.map(bone => [bone, []]));
    const hips = [];
    for (let index = 0; index <= count; index += 1) {
      const { shift, turns } = turnsAt(index / count, times[index]);
      const world = {};
      for (const bone of names) {
        const parent = bones[bone].parent?.name.replace('.', '');
        world[bone] = turns[bone] ?? world[parent] ?? new THREE.Quaternion();
        const parentTurn = rest[parent] ? world[parent].clone().multiply(rest[parent].turn) : bones[bone].parent.getWorldQuaternion(new THREE.Quaternion());
        const local = parentTurn.invert().multiply(world[bone].clone().multiply(rest[bone].turn));
        const list = values[bone];
        const last = list.slice(-4);
        if (last.length && last[0] * local.x + last[1] * local.y + last[2] * local.z + last[3] * local.w < 0) local.set(-local.x, -local.y, -local.z, -local.w);
        list.push(local.x, local.y, local.z, local.w);
      }
      hips.push(...basePosition.clone().add(shift.clone().applyQuaternion(base.clone().invert())).toArray());
    }
    return new THREE.AnimationClip(name, duration, [
      new THREE.VectorKeyframeTrack(`${bones.hips.name}.position`, times, hips),
      ...names.map(bone => new THREE.QuaternionKeyframeTrack(`${bones[bone].name}.quaternion`, times, values[bone])),
    ]);
  }

  const legs = (shift, hipsTurn, feet) => Object.assign({}, ...LEGS.map(side => {
    const hipsAt = rest.hips.at.clone().add(shift);
    return solveLeg(side, hipsAt, hipsTurn, ankleAt(side, feet[side]), turn(feet[side].pitch));
  }));
  const planted = { l: { z: 0, lift: 0, pitch: 0 }, r: { z: 0, lift: 0, pitch: 0 } };

  // Standing: feet and hips still, a slow breath in the chest, and a small look around.
  const standing = build('Idle', 6.4, 64, t => {
    const breath = wave(t * 2);
    const chest = turn(-0.7 * breath);
    const arm = side => chest.clone().multiply(turn(0, 0, side * 0.9 * breath));
    const shift = new THREE.Vector3();
    return { shift, turns: { hips: turn(), spine: turn(-0.3 * breath), chest, head: turn(0.5 * breath, 3.5 * wave(t)), upperarml: arm(1), upperarmr: arm(-1), ...legs(shift, turn(), planted) } };
  });

  // Walking: one second per cycle, sped up or slowed to match the ground speed.
  const walking = build('Walking_A', 1, WALK_KEYS, t => {
    const feet = { l: footPath(t % 1), r: footPath((t + 0.5) % 1) };
    const swing = Math.cos(t * Math.PI * 2); // 1 when the left foot lands in front
    const hips = turn(0, -4 * swing);
    const chest = turn(3, 4 * swing);
    const shift = new THREE.Vector3(0, -0.02 - 0.006 * Math.cos(t * Math.PI * 4), 0);
    const arms = {};
    for (const [side, sign] of [['l', 1], ['r', -1]]) {
      const upper = chest.clone().multiply(turn(20 * sign * swing - 2));
      arms[`upperarm${side}`] = upper;
      arms[`lowerarm${side}`] = upper.clone().multiply(turn(-14 + 7 * sign * swing));
    }
    return { shift, turns: { hips, spine: turn(1.5), chest, head: turn(1), ...arms, ...legs(shift, hips, feet) } };
  });

  // Making a coffee and drinking it: only the right arm, the chest and the head take part.
  const down = fist.toArray();
  const machine = [-0.13, 0.86, 0.3];
  const hold = [-0.09, 0.66, 0.23];
  const lips = [-0.07, 0.838, 0.262];
  const { press, poured, take, sips, back, length } = COFFEE;
  const handKeys = [[0, ...down], [press, ...machine], [press + 0.2, ...machine], [press + 0.8, ...down], [poured, ...down], [take, ...machine], [take + 0.4, ...machine], [take + 1.1, ...hold],
    ...sips.flatMap(sip => [[sip - 0.5, ...hold], [sip, ...lips], [sip + 0.7, ...lips], [sip + 1.2, ...hold]]),
    [back - 0.5, ...hold], [back, ...machine], [back + 0.3, ...machine], [length, ...down]];
  // Lean of the chest, then nod and turn of the head (towards the machine, or back to drink).
  const bodyKeys = [[0, 0, 0, 0], [press, 7, 2, 0], [press + 0.2, 7, 2, 0], [press + 0.8, 0, 5, -8], [poured, 0, 5, -8], [take, 7, 4, 0], [take + 0.4, 7, 4, 0], [take + 1.1, 0, 3, 0],
    ...sips.flatMap(sip => [[sip - 0.5, 0, 0, 0], [sip, 5, -5, 0], [sip + 0.7, 5, -7, 0], [sip + 1.2, 0, 0, 0]]),
    [back - 0.5, 0, 3, 0], [back, 7, 4, 0], [back + 0.3, 7, 4, 0], [length, 0, 0, 0]];
  const coffee = build('Coffee', length, length * POSE_KEYS_PER_SECOND, (_, time) => {
    const [lean, nod, look] = between(bodyKeys, time);
    const chest = turn(lean - 0.5 * wave(time / 3));
    const shift = new THREE.Vector3();
    return { shift, turns: { hips: turn(), spine: turn(), chest, head: turn(nod, look), ...solveArm(new THREE.Vector3(...between(handKeys, time)), chest), ...legs(shift, turn(), planted) } };
  });

  // One-off gestures keep their own upper body, over feet that stay put.
  const gestures = clips.filter(clip => clip !== idle && clip.name !== 'Walking_A').map(clip => {
    const count = Math.ceil(clip.duration * POSE_KEYS_PER_SECOND);
    return build(clip.name, clip.duration, count, (_, time) => {
      pose(clip, Math.min(time, clip.duration - 1e-4));
      const turns = Object.fromEntries(names.map(bone => [bone, facing(bones[bone]).multiply(rest[bone].turn.clone().invert())]));
      const shift = place(bones.hips).sub(rest.hips.at);
      shift.y = Math.min(shift.y, 0);
      return { shift, turns: { ...turns, ...legs(shift, turns.hips, planted) } };
    });
  });

  mixer.stopAllAction();
  mixer.uncacheRoot(model);
  return [standing, walking, coffee, ...gestures];
}
