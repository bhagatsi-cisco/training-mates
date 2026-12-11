import { getChairOf, getPod, listPods } from '../classroom/service.js';
import { getUserById } from '../users/service.js';

const STEP = 0.45;
const COMMON_OBSTACLES = [
  { x: -13, z: 30, halfX: 1.5, halfZ: 1.1 },
  { x: -8, z: 30, halfX: 1.5, halfZ: 1.1 },
  { x: -3, z: 30, halfX: 1.5, halfZ: 1.1 },
  { x: 7, z: 30, halfX: 1.15, halfZ: 1.5 },
  { x: 13, z: 30, halfX: 1.15, halfZ: 1.5 },
  { x: 18, z: 25, halfX: 2.8, halfZ: 1.1 },
  { x: -18.6, z: 30, halfX: 3, halfZ: 0.95 },
  ...[-5.2, 0, 5.2].map((x) => ({ x, z: 24, halfX: 1.95, halfZ: 1.6 })),
];
const SPOT_POSITIONS = {
  notice: { x: -20.2, z: 1 }, tasks: { x: 20.2, z: 1 }, fun: { x: 0, z: 15.4 },
  lounge: { x: -15.6, z: -12.6 }, screenLeft: { x: -20.6, z: -11 },
  screenCenter: { x: -4.5, z: -15.6 }, screenRight: { x: 20.6, z: -11 }, commons: { x: 0, z: 25 },
};

export function startingPosition(db, userId, presence) {
  const user = getUserById(db, userId);
  if (!user || user.status === 'outside') return null;
  if (presence?.position) return presence.position;
  if (presence?.spot && SPOT_POSITIONS[presence.spot]) return SPOT_POSITIONS[presence.spot];
  if (user.status === 'break' || user.status === 'lunch') return SPOT_POSITIONS.lounge;
  if (user.role === 'instructor') return { x: 0.7, z: -12.75 };
  const chair = getChairOf(db, userId);
  if (!chair) return { x: -5.6, z: 8 };
  const pod = getPod(db, chair.podId);
  if (!pod) return null;
  const tableRadius = Math.max(3.4, Math.min(pod.capacity, 12) * 0.34);
  const radius = Math.max(tableRadius + 0.75, pod.capacity * 0.151);
  const angle = pod.id * 0.35 + (chair.slot / pod.capacity) * Math.PI * 2;
  return { x: pod.x + Math.cos(angle) * radius, z: pod.z + Math.sin(angle) * radius };
}

export function walkStep(db, position, dx, dz) {
  if (![dx, dz].every((value) => Number.isFinite(value) && Math.abs(value) <= 1)) return null;
  const length = Math.hypot(dx, dz);
  if (length < 0.5) return null;
  const pods = listPods(db);
  // Try the requested direction first, then glance off obstacles instead of stopping dead.
  for (const turn of [0, 0.45, -0.45, 0.9, -0.9]) {
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const ux = (dx * cos + dz * sin) / length;
    const uz = (dz * cos - dx * sin) / length;
    const next = tryStep(pods, position, { x: position.x + ux * STEP, z: position.z + uz * STEP });
    if (next) return next;
  }
  return null;
}

function tryStep(pods, position, next) {
  if (Math.abs(next.x) > 22.4 || next.z < -17.4 || next.z > 32.4) return null;
  if ((position.z < 18 && next.z >= 17.5) || (position.z >= 18 && next.z < 18.5)) {
    if (![9, -9].some((gate) => Math.abs(next.x - gate) < 1.2)) return null;
  }
  for (const pod of pods) {
    const radius = Math.max(3.4, Math.min(pod.capacity, 12) * 0.34) + 0.45;
    const before = Math.hypot(position.x - pod.x, position.z - pod.z);
    const after = Math.hypot(next.x - pod.x, next.z - pod.z);
    if (after < radius && after < before) return null;
  }
  const insideDesk = (point) => Math.abs(point.x) < 3.2 && point.z > -12.1 && point.z < -10.3;
  if (insideDesk(next) && !insideDesk(position)) return null;
  for (const obstacle of COMMON_OBSTACLES) {
    const inside = (point) => Math.abs(point.x - obstacle.x) < obstacle.halfX && Math.abs(point.z - obstacle.z) < obstacle.halfZ;
    if (inside(next) && (!inside(position) || Math.hypot(next.x - obstacle.x, next.z - obstacle.z) < Math.hypot(position.x - obstacle.x, position.z - obstacle.z))) return null;
  }
  return { x: Math.round(next.x * 1000) / 1000, z: Math.round(next.z * 1000) / 1000 };
}