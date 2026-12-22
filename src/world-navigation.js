/**
 * Walkable-area maths for the 3D office, kept free of any renderer imports so
 * it can be reasoned about and tested on its own.
 *
 * The Blender scene is Z-up and the GLB export converts it to Y-up, so a
 * Blender point (x, y, z) arrives in the browser as (x, z, -y). Moving happens
 * on the ground plane, which means only two axes matter: x stays put, and
 * Blender's y becomes depth with its sign flipped.
 */

/** Where the visitor first appears, as (x, depth) in scene coordinates. */
export const AVATAR_START = { x: 0, z: -0.85 };

/** The cat is narrower than he is, and has her favourite places. */
export const CAT_RADIUS = 0.16;
/** Where she likes to sit: the seat, and the floor she jumps from (absent on the floor). */
export const CAT_SPOTS = [
  { name: 'bed', x: -2.42, y: 0.06, z: 0.4, heading: -0.45, from: { x: -1.86, z: 0.4 } },
  { name: 'desk', x: -1.07, y: 0.74, z: -2.32, heading: 0.1, from: { x: -1.12, z: -1.85 } },
  { name: 'coffee', x: -2.62, y: 0.86, z: -0.42, heading: -0.3, from: { x: -2.1, z: -0.4 } },
  { name: 'rug', x: -1.15, y: 0.013, z: 1.2, heading: -0.5 },
  { name: 'sofa', x: 0.82, y: 0.485, z: 2.02, heading: -1.2, from: { x: 0.8, z: 1.61 } },
  { name: 'cabinet', x: -2.03, y: 1.12, z: -2.62, heading: 0, from: { x: -2.0, z: -2.05 } },
];

/**
 * Turn the measured scene report into an obstacle list in scene coordinates.
 *
 * Furniture is grown by the avatar's radius, so keeping the character's centre
 * clear of an obstacle also keeps its body clear of it. The walkable area is
 * shrunk by the same amount for the same reason. `radius` overrides the avatar's,
 * for smaller walkers.
 */
export function navigationFrom(geometry, radius) {
  const { walkable, obstacles, avatarRadius = 0 } = geometry.navigation;
  const pad = radius ?? avatarRadius;
  return {
    minX: walkable.minX + pad,
    maxX: walkable.maxX - pad,
    minZ: -walkable.maxY + pad,
    maxZ: -walkable.minY - pad,
    obstacles: obstacles.map(obstacle => ({
      name: obstacle.name,
      minX: obstacle.min[0] - pad,
      maxX: obstacle.max[0] + pad,
      minZ: -obstacle.max[1] - pad,
      maxZ: -obstacle.min[1] + pad,
    })),
  };
}

/** True when a point lands inside a piece of furniture. */
export function isBlocked(x, z, navigation) {
  return navigation.obstacles.some(obstacle => x > obstacle.minX && x < obstacle.maxX && z > obstacle.minZ && z < obstacle.maxZ);
}

/**
 * Clamp a wanted position to the room, keeping the visitor out of furniture.
 * When the direct route is blocked the move slides along one free axis, so
 * furniture edges feel solid without stopping movement dead.
 */
export function resolveMove(current, wanted, navigation) {
  const clamp = (value, low, high) => Math.min(Math.max(value, low), high);
  const from = {
    x: clamp(current.x, navigation.minX, navigation.maxX),
    z: clamp(current.z, navigation.minZ, navigation.maxZ),
  };
  const target = {
    x: clamp(wanted.x, navigation.minX, navigation.maxX),
    z: clamp(wanted.z, navigation.minZ, navigation.maxZ),
  };
  if (!isBlocked(target.x, target.z, navigation)) return target;
  if (!isBlocked(target.x, from.z, navigation)) return { x: target.x, z: from.z };
  if (!isBlocked(from.x, target.z, navigation)) return { x: from.x, z: target.z };
  return from;
}

/**
 * The shortest walk from one floor point to another around the furniture, as a
 * list of points ending at `to`, or at the closest free floor when `to` is taken;
 * null when there is none. Breadth-first over a grid, with the corners it does not
 * need taken out.
 */
export function findPath(from, to, navigation, step = 0.12) {
  const columns = Math.floor((navigation.maxX - navigation.minX) / step) + 1;
  const rows = Math.floor((navigation.maxZ - navigation.minZ) / step) + 1;
  const pointAt = cell => ({ x: navigation.minX + (cell % columns) * step, z: navigation.minZ + Math.floor(cell / columns) * step });
  const free = Array.from({ length: columns * rows }, (_, cell) => { const { x, z } = pointAt(cell); return !isBlocked(x, z, navigation); });
  // Whether a straight walk between two points stays out of the furniture.
  const clear = (a, b) => !navigation.obstacles.some(box => {
    let enter = 0;
    let leave = 1;
    for (const [axis, low, high] of [['x', box.minX, box.maxX], ['z', box.minZ, box.maxZ]]) {
      const run = b[axis] - a[axis];
      if (Math.abs(run) < 1e-9) {
        if (a[axis] <= low || a[axis] >= high) return false;
        continue;
      }
      const sides = [(low - a[axis]) / run, (high - a[axis]) / run];
      enter = Math.max(enter, Math.min(...sides));
      leave = Math.min(leave, Math.max(...sides));
    }
    return leave - enter > 1e-9;
  });
  // The closest free cell with a straight walk to it (any free cell from inside furniture).
  const nearest = point => {
    const inside = isBlocked(point.x, point.z, navigation);
    let best = -1;
    let gap = Infinity;
    free.forEach((open, cell) => {
      if (!open) return;
      const spot = pointAt(cell);
      const away = Math.hypot(spot.x - point.x, spot.z - point.z);
      if (away < gap && (inside || clear(point, spot))) { gap = away; best = cell; }
    });
    return best;
  };
  const start = nearest(from);
  const goal = nearest(to);
  if (start < 0 || goal < 0) return null;
  const cameFrom = new Map([[start, start]]);
  const queue = [start];
  for (let index = 0; index < queue.length && !cameFrom.has(goal); index += 1) {
    const cell = queue[index];
    const column = cell % columns;
    for (const next of [column > 0 && cell - 1, column < columns - 1 && cell + 1, cell - columns, cell + columns]) {
      if (next === false || !free[next] || cameFrom.has(next)) continue;
      cameFrom.set(next, cell);
      queue.push(next);
    }
  }
  if (!cameFrom.has(goal)) return null;
  const cells = [];
  for (let cell = goal; cell !== start; cell = cameFrom.get(cell)) cells.unshift(pointAt(cell));
  cells.unshift(pointAt(start));
  if (!isBlocked(to.x, to.z, navigation)) cells.push({ x: to.x, z: to.z });
  // Cut every corner that can be walked straight past.
  const path = [];
  let at = from;
  for (let index = 0; index < cells.length;) {
    let far = index;
    for (let next = index + 1; next < cells.length; next += 1) if (clear(at, cells[next])) far = next;
    at = cells[far];
    path.push(at);
    index = far + 1;
  }
  return path;
}
