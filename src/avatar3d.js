/**
 * Khalil's avatar: the rigged model from the Blender reconstruction
 * (portfolio-world/blender/avatar-reconstruction/04_BLENDER/rig.py), loaded
 * from its own GLB after the room shows, so the room never waits for him.
 *
 * One skinned mesh, one material, 17 KayKit-named bones and four looping,
 * in-place clips: Idle, Walking_A, Interact, Cheer (avatar-gait.js adds Coffee). He faces +Z, feet on y = 0.
 * The clips are fitted to his legs on load (avatar-gait.js), and the walk runs at
 * the speed he covers ground, so his feet do not slide.
 * Phones keep the 1024 colour map inside the GLB; wider screens swap in the
 * 2048 one. Lit with matte Lambert shading like every other moving piece.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { steadyFace, tuneClips, FIST, STRIDE } from './avatar-gait.js';

const AVATAR_URL = 'avatar.glb';
const WIDE_COLOUR_URL = 'avatar-color-2048.webp';
const FADE = 0.25; // seconds to cross-fade between clips

/**
 * Starts loading the avatar into an empty root. Returns `root`, `update(delta,
 * speed)` (idle or walk from the ground speed in metres per second),
 * `play(name)` for a one-off Interact, Cheer or Coffee, `playing(name)` (seconds into
 * it, or null), `fist(target)` (his right fist in the room), `ready` (a promise) and `dispose()`.
 */
export function createAvatar({ dir, wide = false, onLoad = () => {} }) {
  const root = new THREE.Group();
  root.name = 'AvatarModel';
  let mixer = null;
  const actions = {};
  let current = null;
  let oneOff = null;
  let disposed = false;
  let hand = null;
  const inHand = new THREE.Vector3();

  function fadeTo(name) {
    const next = actions[name];
    if (!next || next === current) return;
    next.reset().setEffectiveWeight(1).fadeIn(FADE).play();
    if (current) current.fadeOut(FADE);
    current = next;
  }

  const ready = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${dir}${AVATAR_URL}`).then(gltf => {
    if (disposed) return;
    const model = gltf.scene;
    model.traverse(object => {
      if (!object.isMesh) return;
      const source = object.material;
      object.material = new THREE.MeshLambertMaterial({ name: source.name, map: source.map, normalMap: source.normalMap });
      // Skinned bounds follow the rest pose; never cull him mid-stride.
      object.frustumCulled = false;
      source.dispose();
    });
    // Before he joins the room: the motion is worked out in his own space.
    steadyFace(model);
    mixer = new THREE.AnimationMixer(model);
    for (const clip of tuneClips(model, gltf.animations)) {
      actions[clip.name] = mixer.clipAction(clip);
    }
    // Only the gesture he is doing now: one that is still fading out may end later.
    mixer.addEventListener('finished', event => { if (event.action === actions[oneOff]) oneOff = null; });
    current = actions.Idle.play(); // no fade: there is nothing to fade from
    // Where the fist sits on its bone, taken from the standing pose.
    mixer.update(0);
    model.updateMatrixWorld(true);
    hand = model.getObjectByName('handr') ?? model.getObjectByName('hand.r');
    hand?.worldToLocal(model.localToWorld(inHand.copy(FIST)));
    root.add(model);
    if (wide) {
      new THREE.TextureLoader().loadAsync(`${dir}${WIDE_COLOUR_URL}`).then(texture => {
        const mesh = model.getObjectByProperty('isSkinnedMesh', true);
        if (disposed || !mesh) return texture.dispose();
        texture.flipY = false;
        texture.colorSpace = THREE.SRGBColorSpace;
        const old = mesh.material.map;
        mesh.material.map = texture;
        mesh.material.needsUpdate = true;
        old?.dispose();
        onLoad();
      }).catch(() => {});
    }
    onLoad();
  });

  function play(name) {
    const action = actions[name];
    if (!action) return;
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = false;
    oneOff = name;
    if (current === action) action.reset().play();
    else fadeTo(name);
  }

  // Seconds since he last moved: a frame or two without movement must not flip the clip.
  let still = 1;
  let pace = 0;
  function update(delta, speed = 0) {
    if (!mixer) return;
    still = speed > 0.05 ? 0 : still + delta;
    if (still === 0) oneOff = null;
    if (!oneOff) {
      fadeTo(still < 0.15 ? 'Walking_A' : 'Idle');
      for (const name of ['Idle', 'Walking_A']) actions[name]?.setLoop(THREE.LoopRepeat, Infinity);
    }
    pace += (speed - pace) * Math.min(1, delta * 18);
    actions.Walking_A.timeScale = Math.max(pace, 0.3) / STRIDE;
    mixer.update(delta);
  }

  const playing = name => (oneOff === name ? actions[name].time : null);
  function fist(target) {
    if (!hand) return target.set(0, 0, 0);
    hand.updateWorldMatrix(true, false);
    return hand.localToWorld(target.copy(inHand));
  }

  function dispose() {
    disposed = true;
    mixer?.stopAllAction();
  }

  return { root, update, play, playing, fist, ready, dispose, clips: () => Object.keys(actions), loaded: () => mixer !== null };
}
