import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildChair, buildLaptop, buildPodTable, buildSeatMarker, hitMat, podLayout, LID_OPEN, LID_CLOSED } from './furniture.js';
import { Avatar, Act, POSES } from './avatar.js';
import { CodeScreen, lockScreenTexture } from './screens.js';
import { SPOT_LAYOUT } from './room.js';
import { PY_API, TS_REACT, PY_ML, YAML_CI, AGENT, TERMINAL } from './content.js';
import { TABLE_H, ROOM, colorNum, dampAngle, makeCanvas, V3 } from './util.js';
import { el } from '../shared/ui.js';
import { LOUNGE_STATUSES } from '../shared/constants.js';

const SOURCES = {
  alpha: [PY_API, 'devices.py'],
  beta: [TS_REACT, 'DeviceTable.tsx'],
  gamma: [PY_ML, 'train.py'],
  delta: [YAML_CI, 'ci.yml'],
  omega: [AGENT, 'agent.py'],
};
const FALLBACK = Object.values(SOURCES);
const CHAIR_PULL = 0.7;
const SIDE_STEP = 0.95;
const LOUNGE_CENTER = new V3(-15.6, 0, -12.6);
const CHAIR_COLORS = [0x1f2937, 0x334155, 0x3f3f46];
const LAPTOP_SHELLS = [0xb8bec9, 0x2b2f36, 0x9ca3af];
// Stand points match the server's approach positions; seats face -z (backs toward the wall).
const STATIONS = {
  coffee: { label: 'Coffee break', stand: [-13, 28.35] },
  water: { label: 'Water break', stand: [-8, 28.35] },
  snack: { label: 'Snack break', stand: [-3, 28.35] },
  massageLeft: { label: 'Massage break', stand: [7, 28.2], front: [7, 29.25], seat: [7, 30], yaw: Math.PI, pose: 'recline', hold: 8 },
  massageRight: { label: 'Massage break', stand: [13, 28.2], front: [13, 29.25], seat: [13, 30], yaw: Math.PI, pose: 'recline', hold: 8 },
  sofaLeft: { label: 'Relaxing on the sofa', stand: [16.9, 23.5], front: [16.9, 24.2], seat: [16.9, 25], yaw: Math.PI, pose: 'lounge', hold: 10 },
  sofaRight: { label: 'Relaxing on the sofa', stand: [19.1, 23.5], front: [19.1, 24.2], seat: [19.1, 25], yaw: Math.PI, pose: 'lounge', hold: 10 },
};

const removeLabels = (obj) => obj.traverse((o) => o.isCSS2DObject && o.element.remove());
const sameLoc = (a, b) => a && b && a.kind === b.kind
  && a.chairId === b.chairId && a.spot === b.spot && a.slot === b.slot && a.index === b.index && a.gate === b.gate;

export function rotateSeatedAvatar(avatar, chair, slot, dt) {
  if (!avatar || avatar.busy || !avatar.root.visible || !avatar.lookTarget) return;
  if (chair && (!slot || avatar.location?.kind !== 'chair' || avatar.location.chairId !== chair.id || chair.occupant !== avatar.user.id)) return;
  const dx = avatar.lookTarget.x - avatar.root.position.x;
  const dz = avatar.lookTarget.z - avatar.root.position.z;
  if (Math.hypot(dx, dz) < 0.01) return;
  const amount = 1 - Math.exp(-dt * 8);
  avatar.root.rotation.y = dampAngle(avatar.root.rotation.y, Math.atan2(dx, dz), amount);
  if (chair) chair.mesh.rotation.y = dampAngle(chair.mesh.rotation.y, avatar.root.rotation.y - slot.yaw, amount);
}

/** True when a seated avatar is turned toward its own laptop rather than away from the table. */
export function facesDesk(avatarYaw, slotYaw) {
  const delta = avatarYaw - slotYaw;
  return Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) < 0.6;
}

export function labelFits(rect, occupied, width, height) {
  if (!rect.width || !rect.height || rect.left < 0 || rect.top < 0 || rect.right > width || rect.bottom > height) return false;
  return occupied.every((other) => rect.right + 4 <= other.left || rect.left >= other.right + 4 || rect.bottom + 4 <= other.top || rect.top >= other.bottom + 4);
}

/**
 * Owns all dynamic classroom content: pods, chairs, avatars, movement and picking.
 * Where an avatar should be is derived from data (status, presence spot, chair) by `desired()`;
 * `relocate()` animates the walk there, so every client converges to the same picture.
 */
export class World {
  constructor(engine, room, { meId, onPick, onHover }) {
    Object.assign(this, { engine, room, meId, onPick, onHover });
    this.group = new THREE.Group();
    engine.scene.add(this.group);
    this.lockMat = new THREE.MeshBasicMaterial({ map: lockScreenTexture(), toneMapped: false });
    this.raycaster = new THREE.Raycaster();
    this.markers = { seats: false, slots: false };
    this.messagesToday = 0;
    this.laptopScreens = new Map();
    this.reset();
    this.bindPointer();
    engine.onFrame((dt, t) => this.update(dt, t));
  }

  reset() {
    this.pods = new Map();
    this.chairs = new Map();
    this.avatars = new Map();
    this.users = new Map();
    this.online = new Set();
    this.spots = new Map();
    this.positions = new Map();
    this.order = new Map();
    this.screens = this.room.instructorScreens;
    this.screenIdx = 0;
    this.typeAcc = 0;
    this.labelCullAcc = 0;
  }

  // ------------------------------------------------------------ build
  build({ pods, chairs, users, online, presence = [], stats }) {
    removeLabels(this.group);
    for (const child of [...this.group.children]) this.group.remove(child);
    this.reset();
    this.focusRing = null;
    this.focusId = null;
    this.messagesToday = stats?.messagesToday ?? this.messagesToday;
    users.forEach((u) => this.users.set(u.id, u));
    online.forEach((id) => this.online.add(id));
    presence.forEach((p) => p.spot && this.spots.set(p.userId, p.spot));
    presence.forEach((p) => p.position && this.positions.set(p.userId, p.position));
    pods.forEach((pod, i) => this.buildPod(pod, i));
    chairs.forEach((c) => this.addChair(c));

    let instr = 0;
    for (const u of users) {
      const av = new Avatar(u, { isMe: u.id === this.meId });
      av.instructorSlot = u.role === 'instructor' ? instr++ : null;
      av.setOnline(this.online.has(u.id));
      this.avatars.set(u.id, av);
      this.group.add(av.root);
      this.place(av, this.desired(u));
    }
    presence.forEach((p) => p.activity && this.setActivity(p.userId, p.activity));
    presence.forEach((p) => p.look && this.setLook(p.userId, new V3(p.look.x, p.look.y, p.look.z)));
    this.refresh();
  }

  buildPod(pod, index) {
    const layout = podLayout(pod);
    const { group, holo } = buildPodTable(pod);
    const globeHit = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 12), hitMat);
    globeHit.position.copy(holo.position);
    globeHit.userData = { kind: 'pod-globe', podId: pod.id };
    group.add(globeHit);
    this.group.add(group);
    const [src, file] = SOURCES[pod.slug] || FALLBACK[index % FALLBACK.length];
    const mats = [
      new CodeScreen({ source: src, title: file, speed: 2 }),
      new CodeScreen({ source: src, title: file, speed: 3 }),
      new CodeScreen({ source: TERMINAL, title: 'zsh — ~/project', terminal: true }),
    ].map((s) => {
      this.screens.push(s);
      return new THREE.MeshBasicMaterial({ map: s.tex, toneMapped: false });
    });

    const slots = [];
    for (let i = 0; i < pod.capacity; i++) {
      const a = layout.offset + (i / pod.capacity) * Math.PI * 2;
      const out = new V3(Math.cos(a), 0, Math.sin(a));
      const pos = new V3(pod.x, 0, pod.z).addScaledVector(out, layout.chairR);
      const sg = new THREE.Group();
      sg.position.copy(pos);
      sg.rotation.y = Math.atan2(-out.x, -out.z);
      this.group.add(sg);
      const seatMarker = buildSeatMarker(colorNum(pod.color));
      seatMarker.group.position.z = -0.2;
      const ghost = buildSeatMarker(colorNum(pod.color), { ghost: true });
      ghost.group.position.z = -0.2;
      seatMarker.hit.userData = { kind: 'seat', podId: pod.id, slot: i };
      ghost.hit.userData = { kind: 'slot', podId: pod.id, slot: i };
      sg.add(seatMarker.group, ghost.group);
      slots.push({ podId: pod.id, index: i, pos, yaw: sg.rotation.y, out, group: sg, seatMarker, ghost, chair: null, codeMat: mats[i % 3] });
    }

    const count = el('span', { class: 'count' });
    const labelEl = el('button', { class: 'pod-label', type: 'button', style: { '--c': pod.color }, onclick: () => this.onPick({ kind: 'pod', podId: pod.id }) },
      el('span', { class: 'dot on' }),
      el('div', {}, el('strong', { text: pod.name }), el('small', { text: pod.topic })),
      count);
    const label = new CSS2DObject(labelEl);
    label.position.set(pod.x, 6.8, pod.z);
    this.group.add(label);
    this.pods.set(pod.id, { pod, layout, holo, globeHit, labelEl, slots, count, index });
  }

  addChair({ id, podId, slot, occupantId }) {
    const entry = this.pods.get(podId);
    const s = entry?.slots[slot];
    if (!s) return;
    const group = new THREE.Group();
    const mesh = buildChair(CHAIR_COLORS[entry.index % 3]);
    const lap = buildLaptop(this.lockMat, LAPTOP_SHELLS[(slot + entry.index) % 3]);
    lap.group.position.set(0, TABLE_H, entry.layout.laptopInset);
    lap.group.rotation.y = Math.PI;
    lap.hinge.rotation.x = LID_CLOSED;
    group.add(mesh, lap.group);
    s.group.add(group);
    const chair = { id, podId, slot, group, mesh, lap, occupant: occupantId ?? null, pending: false, chairZ: 0, chairTarget: 0, lid: LID_CLOSED, lidTarget: LID_CLOSED };
    lap.display.userData = { kind: 'laptop', chairId: id };
    s.chair = chair;
    this.chairs.set(id, chair);
  }

  slotOf(chair) {
    return this.pods.get(chair.podId)?.slots[chair.slot];
  }

  chairOfUser(userId) {
    for (const c of this.chairs.values()) if (c.occupant === userId) return c;
    return null;
  }

  // ------------------------------------------------------------ desired location
  orderIndex(key, userId) {
    if (!this.order.has(key)) this.order.set(key, []);
    const list = this.order.get(key);
    let i = list.indexOf(userId);
    if (i === -1) {
      i = list.indexOf(null);
      if (i === -1) i = list.push(userId) - 1;
      else list[i] = userId;
    }
    return i;
  }

  releaseOrder(userId, keepKey) {
    for (const [key, list] of this.order) {
      if (key === keepKey) continue;
      const i = list.indexOf(userId);
      if (i !== -1) list[i] = null;
    }
  }

  desired(user) {
    const spot = this.spots.get(user.id);
    if (user.status === 'outside') return { kind: 'outside', gate: 1 };
    // Not connected and no desk to sit at: they're simply not in the building.
    if (user.role === 'student' && !this.online.has(user.id) && !this.chairOfUser(user.id)) return { kind: 'outside', gate: 1 };
    const position = this.positions.get(user.id);
    if (position) return { kind: 'free', ...position };
    if (spot && spot !== 'lounge') return { kind: 'spot', spot, index: this.orderIndex(`spot:${spot}`, user.id) };
    if (spot === 'lounge' || LOUNGE_STATUSES.has(user.status)) return { kind: 'lounge', index: this.orderIndex('lounge', user.id) };
    const chair = this.chairOfUser(user.id);
    if (chair) return { kind: 'chair', chairId: chair.id };
    const av = this.avatars.get(user.id);
    if (user.role === 'instructor' && av?.instructorSlot < this.room.instructorSpots.length) return { kind: 'instructor', slot: av.instructorSlot };
    return { kind: 'lobby', slot: this.orderIndex('lobby', user.id) };
  }

  locKey(loc) {
    if (loc.kind === 'spot') return `spot:${loc.spot}`;
    if (loc.kind === 'lounge' || loc.kind === 'lobby') return loc.kind;
    return null;
  }

  pointFor(loc) {
    switch (loc.kind) {
      case 'free':
        return { pos: new V3(loc.x, 0, loc.z), yaw: 0, pose: 'stand' };
      case 'spot': {
        const L = SPOT_LAYOUT[loc.spot];
        const k = loc.index;
        const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.2;
        return { pos: new V3(L.anchor[0] + L.dir[0] * off, 0, L.anchor[1] + L.dir[1] * off), yaw: L.yaw, pose: 'read', look: L.look };
      }
      case 'lounge': {
        const spots = this.room.loungeSpots;
        const [x, z] = spots[loc.index % spots.length];
        const j = Math.floor(loc.index / spots.length) * 0.6;
        const pos = new V3(x + j, 0, z + j);
        return { pos, yaw: Math.atan2(LOUNGE_CENTER.x - pos.x, LOUNGE_CENTER.z - pos.z), pose: 'stand' };
      }
      case 'lobby':
        return { pos: new V3(-5.6 + (loc.slot % 9) * 1.4, 0, 8 + Math.floor(loc.slot / 9) * 1.4), yaw: Math.PI, pose: 'stand' };
      case 'instructor': {
        const [x, z] = this.room.instructorSpots[loc.slot];
        return { pos: new V3(x, 0, z), yaw: 0, pose: loc.slot === 0 ? 'sit' : 'present' };
      }
      case 'outside': {
        const g = this.room.gates[loc.gate];
        return { pos: new V3(g.x, 0, ROOM.d / 2 + 2.2), inside: new V3(g.x, 0, ROOM.d / 2 - 1.6), yaw: 0, pose: 'stand' };
      }
      default:
        return null;
    }
  }

  /** Snap without animation (initial build). */
  place(av, loc) {
    av.cancel();
    av.carried = null;
    av.location = loc;
    av.setHidden(loc.kind === 'outside');
    this.releaseOrder(av.user.id, this.locKey(loc));
    if (loc.kind === 'chair') {
      const c = this.chairs.get(loc.chairId);
      const s = this.slotOf(c);
      av.root.position.copy(s.pos);
      av.root.rotation.y = s.yaw;
      av.snapPose('sit');
      av.typing = true;
      return;
    }
    const p = this.pointFor(loc);
    av.root.position.copy(p.pos);
    av.root.rotation.y = p.yaw;
    av.snapPose(p.pose);
    av.typing = false;
    if (p.look) av.lookAt(new V3(...p.look), 1e9);
  }

  relocate(userId) {
    const av = this.avatars.get(userId);
    const user = this.users.get(userId);
    if (!av || !user) return;
    const dest = this.desired(user);
    if (sameLoc(av.location, dest)) return;
    this.walkTo(av, dest);
  }

  // ------------------------------------------------------------ movement
  /** Actions to get up from the current chair; returns the point the avatar ends at. */
  leaveChair(av, chair, towards, actions, { carry = false, slot = null } = {}) {
    const s = slot ?? this.slotOf(chair);
    const pulled = s.pos.clone().addScaledVector(s.out, CHAIR_PULL);
    const side = this.sideVector(s, towards);
    const sidePt = pulled.clone().addScaledVector(side, SIDE_STEP);
    const outer = sidePt.clone().addScaledVector(s.out, 0.6);
    actions.push(
      Act.call(() => { av.typing = false; }),
      Act.slide(pulled, 0.5, (k) => { chair.chairZ = chair.chairTarget = -CHAIR_PULL * k; }),
      Act.pose('stand', 0.45),
    );
    if (carry) {
      actions.push(Act.call(() => {
        chair.lap.group.visible = false;
        chair.group.remove(chair.mesh);
        chair.mesh.position.set(0, 0, 0);
        av.holdObject(chair.mesh);
      }), Act.pose('carry', 0.3));
    }
    actions.push(Act.walk([sidePt, outer], 2.2, carry ? 'carry' : 'stand'));
    if (!carry) actions.push(Act.call(() => { chair.chairTarget = 0; }));
    return outer;
  }

  /** Actions to sit down on a chair (optionally placing a carried chair first). */
  sitOnChair(av, chair, start, actions, { carry = false } = {}) {
    const s = this.slotOf(chair);
    const pulled = s.pos.clone().addScaledVector(s.out, CHAIR_PULL);
    const side = this.sideVector(s, start);
    const sidePt = pulled.clone().addScaledVector(side, SIDE_STEP);
    const outer = sidePt.clone().addScaledVector(s.out, 0.6);
    const pose = carry ? 'carry' : 'stand';
    actions.push(Act.walk(this.plan(start, outer).slice(1), 3.2, pose));
    if (carry) {
      actions.push(Act.walk([sidePt], 1.8, pose), Act.call(() => {
        av.holdObject(null);
        s.group.add(chair.group);
        chair.group.add(chair.mesh);
        chair.mesh.rotation.set(0, 0, 0);
        chair.chairZ = chair.chairTarget = -CHAIR_PULL;
        chair.mesh.position.set(0, 0, -CHAIR_PULL);
        chair.lap.group.visible = true;
      }), Act.pose('stand', 0.3), Act.walk([pulled], 1.6));
    } else {
      actions.push(Act.call(() => { chair.chairTarget = -CHAIR_PULL; }), Act.walk([sidePt, pulled], 1.8));
    }
    actions.push(
      Act.turn(s.yaw, 0.35),
      Act.pose('sit', 0.45),
      Act.slide(s.pos.clone(), 0.55, (k) => { chair.chairZ = chair.chairTarget = -CHAIR_PULL * (1 - k); }),
      Act.call(() => {
        chair.pending = false;
        av.typing = true;
        this.refresh();
      }),
    );
  }

  walkTo(av, dest, { carryChair = null, fromSlot = null } = {}) {
    const wasBusy = av.busy;
    const from = av.location;
    if (wasBusy && from?.kind === 'chair') {
      const previousChair = this.chairs.get(from.chairId);
      if (previousChair) previousChair.pending = false;
    }
    if (wasBusy && av.carried) {
      const carried = [...this.chairs.values()].find((chair) => chair.mesh === av.carried);
      av.holdObject(null);
      if (carried) {
        const slot = this.slotOf(carried);
        slot.group.add(carried.group);
        carried.group.add(carried.mesh);
        carried.mesh.position.set(0, 0, 0);
        carried.mesh.rotation.set(0, 0, 0);
        carried.chairZ = carried.chairTarget = 0;
        carried.lap.group.visible = true;
        carried.pending = false;
      }
    }
    av.cancel();
    av.location = dest;
    this.releaseOrder(av.user.id, this.locKey(dest));
    const actions = [];
    let start = av.root.position.clone();
    const target = dest.kind === 'chair' ? this.slotOf(this.chairs.get(dest.chairId)).pos : this.pointFor(dest).pos;

    // ---- leave current place
    const fromChair = from?.kind === 'chair' ? this.chairs.get(from.chairId) : null;
    if (fromChair && !wasBusy && av.root.visible && this.slotOf(fromChair)) {
      start = this.leaveChair(av, fromChair, target, actions, { carry: carryChair === fromChair, slot: carryChair === fromChair ? fromSlot : null });
    } else if (from?.kind === 'outside' && !av.root.visible) {
      const p = this.pointFor({ kind: 'outside', gate: 0 });
      av.root.position.copy(p.pos);
      av.setHidden(false);
      start = p.inside.clone();
      actions.push(Act.walk([start]));
    } else {
      if (fromChair && fromChair !== carryChair) fromChair.chairTarget = 0;
      actions.push(Act.pose(carryChair ? 'carry' : 'stand', 0.25));
    }

    // ---- arrive
    if (dest.kind === 'chair') {
      const chair = this.chairs.get(dest.chairId);
      chair.pending = true;
      this.sitOnChair(av, chair, start, actions, { carry: carryChair === chair });
    } else if (dest.kind === 'outside') {
      const p = this.pointFor(dest);
      actions.push(Act.walk(this.plan(start, p.inside).slice(1)), Act.walk([p.pos], 2.4), Act.call(() => av.setHidden(true)));
    } else {
      const p = this.pointFor(dest);
      actions.push(Act.walk(this.plan(start, p.pos).slice(1)), Act.turn(p.yaw, 0.4), Act.pose(p.pose, 0.3));
      if (p.look) actions.push(Act.call(() => av.lookAt(new V3(...p.look), 1e9)));
    }
    this.refresh();
    return av.run(actions);
  }

  sideVector(slot, towards) {
    const t = new V3(-slot.out.z, 0, slot.out.x);
    const d = new V3().subVectors(towards, slot.pos);
    return d.dot(t) >= 0 ? t : t.negate();
  }

  /** Waypoints from a to b that detour around tables and the instructor desk. */
  plan(a, b) {
    const wall = ROOM.d / 2;
    if ((a.z < wall) !== (b.z < wall)) {
      const gateX = (a.x + b.x) < 0 ? -9 : 9;
      const inside = new V3(gateX, 0, wall - 1.5);
      const outside = new V3(gateX, 0, wall + 1.5);
      const first = a.z < wall ? inside : outside;
      const second = a.z < wall ? outside : inside;
      return [...this.plan(a, first), second, ...this.plan(second, b).slice(1)];
    }
    const obstacles = [...this.pods.values()].map(({ pod, layout }) => ({ c: new V3(pod.x, 0, pod.z), r: layout.chairR + 0.9 }));
    obstacles.push({ c: new V3(0, 0, -11.2), r: 3.4 });
    const relevant = obstacles.filter((o) => o.c.distanceTo(a) > o.r && o.c.distanceTo(b) > o.r);
    const pts = [a.clone(), b.clone()];
    const closest = new V3();
    for (let iter = 0; iter < 32; iter++) {
      let inserted = false;
      for (let i = 0; i < pts.length - 1 && !inserted; i++) {
        const seg = new THREE.Line3(pts[i], pts[i + 1]);
        for (const o of relevant) {
          seg.closestPointToPoint(o.c, true, closest);
          if (closest.distanceTo(o.c) >= o.r - 0.1) continue;
          const dir = new V3().subVectors(closest, o.c);
          if (dir.lengthSq() < 1e-4) {
            const d = new V3().subVectors(pts[i + 1], pts[i]);
            dir.set(-d.z, 0, d.x);
            if (dir.dot(new V3().sub(o.c)) < 0) dir.negate();
          }
          const detour = o.c.clone().addScaledVector(dir.normalize(), o.r + 0.25);
          detour.x = THREE.MathUtils.clamp(detour.x, -ROOM.w / 2 + 1, ROOM.w / 2 - 1);
          detour.z = THREE.MathUtils.clamp(detour.z, -ROOM.d / 2 + 1, ROOM.d / 2 - 1);
          pts.splice(i + 1, 0, detour);
          inserted = true;
          break;
        }
      }
      if (!inserted) break;
    }
    return pts;
  }

  // ------------------------------------------------------------ live updates
  refresh() {
    for (const { slots, count, pod } of this.pods.values()) {
      let seated = 0;
      let chairs = 0;
      for (const s of slots) {
        const c = s.chair;
        s.seatMarker.group.visible = Boolean(this.markers.seats && c && c.occupant === null);
        s.ghost.group.visible = Boolean(this.markers.slots && !c);
        if (!c) continue;
        chairs++;
        if (c.occupant !== null) seated++;
        const sitting = c.occupant !== null && !c.pending;
        c.lidTarget = sitting ? LID_OPEN : LID_CLOSED;
        c.lap.display.material = sitting && this.online.has(c.occupant) ? (this.laptopScreens.get(c.occupant)?.material ?? s.codeMat) : this.lockMat;
      }
      count.textContent = `${seated}/${chairs}`;
      count.title = `${seated} seated · ${chairs} chairs · ${pod.capacity} slots`;
    }
  }

  setMarkers(markers) {
    this.markers = markers;
    this.refresh();
  }

  setOnline(userId, online) {
    if (online) this.online.add(userId);
    else this.online.delete(userId);
    this.avatars.get(userId)?.setOnline(online);
    this.relocate(userId);
    this.refresh();
  }

  updateUser(user) {
    const prev = this.users.get(user.id);
    this.users.set(user.id, user);
    const av = this.avatars.get(user.id);
    if (!av) return;
    av.setUser(user);
    if (JSON.stringify(prev?.avatar) !== JSON.stringify(user.avatar)) av.setLook(user.avatar);
    if (prev?.status !== user.status) this.relocate(user.id);
  }

  setSpot(userId, spot) {
    this.positions.delete(userId);
    if (spot) this.spots.set(userId, spot);
    else this.spots.delete(userId);
    this.relocate(userId);
  }

  setFreePosition(userId, position) {
    this.positions.set(userId, position);
    this.spots.delete(userId);
    const av = this.avatars.get(userId);
    if (!av) return;
    if (av.carried) {
      const chair = [...this.chairs.values()].find((entry) => entry.mesh === av.carried);
      av.holdObject(null);
      if (chair) {
        this.slotOf(chair).group.add(chair.group);
        chair.group.add(chair.mesh);
        chair.mesh.position.set(0, 0, 0);
        chair.mesh.rotation.set(0, 0, 0);
        chair.chairZ = chair.chairTarget = 0;
        chair.lap.group.visible = true;
        chair.pending = false;
      }
    }
    if (av.location?.kind === 'chair') {
      const chair = this.chairs.get(av.location.chairId);
      if (chair) { chair.pending = false; chair.chairTarget = 0; }
    }
    av.cancel();
    av.setHidden(false);
    av.location = { kind: 'free', ...position };
    av.typing = false;
    const target = new V3(position.x, 0, position.z);
    const path = av.root.position.distanceTo(target) > 3 ? this.plan(av.root.position.clone(), target).slice(1) : [target];
    av.run([Act.walk(path, path.length > 1 ? 3.4 : 2.6), Act.pose('stand', 0.1)]);
  }

  /** Mirror a person's laptop terminal onto their desk laptop (local view only). Empty lines restore code. */
  setLaptopScreen(userId, lines) {
    let screen = this.laptopScreens.get(userId);
    if (!lines.length) {
      this.laptopScreens.delete(userId);
      this.refresh();
      return;
    }
    if (!screen) {
      const canvas = makeCanvas(320, 200);
      screen = { ...canvas, material: new THREE.MeshBasicMaterial({ map: canvas.tex, toneMapped: false }) };
      this.laptopScreens.set(userId, screen);
    }
    const { ctx, tex } = screen;
    ctx.fillStyle = '#0b0f16';
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = '#2d2d30';
    ctx.fillRect(0, 0, 320, 18);
    ctx.fillStyle = '#cfcfcf';
    ctx.font = '10px sans-serif';
    ctx.fillText('Terminal (sandbox)', 8, 13);
    ctx.font = '11px Menlo, Consolas, monospace';
    lines.slice(-11).forEach((line, i) => {
      ctx.fillStyle = line.startsWith('$') ? '#4ade80' : /\u2714|\u2713|ready/.test(line) ? '#86efac' : /not found|fail [1-9]/.test(line) ? '#f87171' : '#d1d5db';
      ctx.fillText(line.slice(0, 44), 8, 34 + i * 15);
    });
    tex.needsUpdate = true;
    this.refresh();
  }

  setActivity(userId, activity) {
    this.avatars.get(userId)?.setActivity(activity);
  }

  playHandshake(userId, targetId) {
    this.greet(userId, targetId, 'handshake');
  }

  playWave(userId, targetId) {
    this.greet(userId, targetId, 'wave');
  }

  /** Both people face each other and animate, with a bubble everyone in the room can see. */
  greet(userId, targetId, kind) {
    const from = this.avatars.get(userId);
    const to = this.avatars.get(targetId);
    if (!from || !to) return;
    const fromName = this.users.get(userId)?.displayName?.split(' ')[0] ?? 'Someone';
    const toName = this.users.get(targetId)?.displayName?.split(' ')[0] ?? 'someone';
    if (kind === 'handshake') {
      from.showBubble(`Handshake with ${toName}`);
      to.showBubble(`Handshake with ${fromName}`);
      if (from.carried || to.carried) {
        from.playHandshake();
        to.playHandshake();
        return;
      }
      if (from.busy) from.cancel();
      if (to.busy) to.cancel();
      this.choreographHandshake(from, to);
      return;
    }
    for (const [self, other] of [[from, to], [to, from]]) {
      self.lookAt(other.headPosition(), 2600);
      if (!self.busy && self.location?.kind !== 'chair') {
        const dx = other.root.position.x - self.root.position.x;
        const dz = other.root.position.z - self.root.position.z;
        self.run([Act.turn(Math.atan2(dx, dz), 0.3)]);
      }
    }
    from.playWave();
    from.showBubble(`Hi ${toName}!`);
    setTimeout(() => to.playWave(), 600);
  }

  /** Seated people stand up first; both step to arm's length, shake right hands, then go back. */
  choreographHandshake(a, b) {
    const plan = (av) => {
      const chair = av.location?.kind === 'chair' ? this.chairs.get(av.location.chairId) : null;
      const slot = chair && this.slotOf(chair);
      const stationPose = av.target === POSES.lounge ? 'lounge' : av.target === POSES.recline ? 'recline' : null;
      if (!slot) return { av, home: av.root.position.clone(), homeYaw: av.root.rotation.y, stationPose };
      const pulled = slot.pos.clone().addScaledVector(slot.out, CHAIR_PULL);
      return { av, chair, slot, pulled, home: slot.pos.clone().addScaledVector(slot.out, CHAIR_PULL + 0.45) };
    };
    const pa = plan(a);
    const pb = plan(b);
    const along = pb.home.clone().sub(pa.home).setY(0);
    const distance = along.length();
    const u = distance > 1e-3 ? along.divideScalar(distance) : new V3(0, 0, 1);
    const mid = pa.home.clone().add(pb.home).multiplyScalar(0.5);
    // With the handshake arm pose each right hand reaches ~0.92 forward onto the shared centre line.
    const meet = (sign) => mid.clone().addScaledVector(u, -sign * 0.92);
    const sequence = (p, sign) => {
      const spot = meet(sign);
      const faceYaw = Math.atan2(sign * u.x, sign * u.z);
      const steps = [];
      if (p.chair) {
        const chair = p.chair;
        steps.push(
          Act.call(() => { p.av.typing = false; }),
          Act.slide(p.pulled, 0.4, (k) => { chair.chairZ = chair.chairTarget = -CHAIR_PULL * k; }),
          Act.pose('stand', 0.35),
          Act.walk([p.home], 2),
        );
      } else if (p.stationPose) steps.push(Act.pose('stand', 0.35));
      steps.push(
        Act.walk([spot], 1.6),
        Act.turn(faceYaw, 0.25),
        Act.call(() => p.av.playHandshake()),
        Act.wait(2.2),
        Act.walk([p.home], 1.6),
      );
      if (p.chair) {
        const chair = p.chair;
        steps.push(
          Act.walk([p.pulled], 1.4),
          Act.turn(p.slot.yaw, 0.3),
          Act.pose('sit', 0.4),
          Act.slide(p.slot.pos.clone(), 0.45, (k) => { chair.chairZ = chair.chairTarget = -CHAIR_PULL * (1 - k); }),
          Act.call(() => { chair.chairTarget = 0; }),
        );
      } else if (p.stationPose) steps.push(Act.pose(p.stationPose, 0.35));
      else steps.push(Act.turn(p.homeYaw, 0.3));
      p.av.lookAt((sign > 0 ? b : a).headPosition(), 6000);
      p.av.run(steps);
    };
    sequence(pa, 1);
    sequence(pb, -1);
  }

  /** Highlight the person the local user can currently interact with. */
  setFocus(userId) {
    if (this.focusId === userId) return;
    this.avatars.get(this.focusId)?.tagEl?.classList.remove('focus');
    this.focusId = userId;
    this.avatars.get(userId)?.tagEl?.classList.add('focus');
  }

  updateFocusRing(t) {
    if (!this.focusRing) {
      this.focusRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 40), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
      this.focusRing.rotation.x = -Math.PI / 2;
      this.group.add(this.focusRing);
    }
    const target = this.avatars.get(this.focusId);
    this.focusRing.visible = Boolean(target?.root.visible);
    if (!this.focusRing.visible) return;
    this.focusRing.position.set(target.root.position.x, 0.03, target.root.position.z);
    this.focusRing.scale.setScalar(1 + Math.sin(t * 4) * 0.06);
  }

  playInteraction(userId, action) {
    const av = this.avatars.get(userId);
    if (!av) return;
    const station = STATIONS[action];
    if (!station) return;
    av.showBubble(station.label);
    const stand = new V3(station.stand[0], 0, station.stand[1]);
    const approach = av.root.position.distanceTo(stand) > 3
      ? this.plan(av.root.position.clone(), stand).slice(1)
      : [stand];
    if (station.seat) {
      const front = new V3(station.front[0], 0, station.front[1]);
      const seat = new V3(station.seat[0], 0, station.seat[1]);
      av.run([
        Act.walk(approach, 2.6),
        Act.walk([front], 1.4),
        Act.turn(station.yaw, 0.35),
        Act.pose(station.pose, 0.05),
        Act.slide(seat, 0.6),
        Act.call(() => this.room.playInteraction?.(action, station.hold * 1000)),
        Act.wait(station.hold),
        Act.pose('stand', 0.05),
        Act.slide(front, 0.55),
        Act.walk([stand], 1.4),
      ]);
      return;
    }
    av.run([
      Act.walk(approach, 2.6),
      Act.turn(0, 0.3),
      Act.call(() => { av.playPress(); this.room.playInteraction?.(action); }),
      Act.wait(1.1),
      Act.call(() => av.holdProp(action, 10000)),
      Act.turn(Math.PI, 0.45),
    ]);
  }

  setLook(userId, point) {
    const av = this.avatars.get(userId);
    if (av && av.location?.kind !== 'spot') av.lookAt(point);
  }

  showBubble(userId, text, kind) {
    this.avatars.get(userId)?.showBubble(text, kind);
  }

  applySeatMove(userId, { from, to, carried }) {
    this.positions.delete(userId);
    this.spots.delete(userId);
    if (carried && from && to) {
      const chair = this.chairs.get(from.chairId);
      if (!chair) return;
      const oldSlot = this.slotOf(chair);
      const newSlot = this.pods.get(to.podId)?.slots[to.slot];
      if (!newSlot) return;
      oldSlot.chair = null;
      newSlot.chair = chair;
      chair.podId = to.podId;
      chair.slot = to.slot;
      chair.occupant = userId;
      const av = this.avatars.get(userId);
      const seatedThere = av && av.location?.kind === 'chair' && av.location.chairId === chair.id && !av.busy && av.root.visible;
      if (!seatedThere) {
        newSlot.group.add(chair.group);
        chair.chairZ = chair.chairTarget = 0;
        if (av) this.walkTo(av, { kind: 'chair', chairId: chair.id });
        this.refresh();
        return;
      }
      av.location = { kind: 'chair', chairId: chair.id };
      this.walkTo(av, { kind: 'chair', chairId: chair.id }, { carryChair: chair, fromSlot: oldSlot });
      return;
    }
    if (from) {
      const c = this.chairs.get(from.chairId);
      if (c && c.occupant === userId) {
        c.occupant = null;
        c.pending = false;
      }
    }
    if (to) {
      const c = this.chairs.get(to.chairId);
      if (c) c.occupant = userId;
    }
    this.relocate(userId);
    this.refresh();
  }

  isChairFree(podId, slot) {
    const c = this.pods.get(podId)?.slots[slot]?.chair;
    return Boolean(c && c.occupant === null);
  }

  // ------------------------------------------------------------ camera helpers
  avatarView(userId) {
    const av = this.avatars.get(userId);
    if (!av || !av.root.visible) return null;
    const p = av.root.position;
    const fwd = new V3(Math.sin(av.root.rotation.y), 0, Math.cos(av.root.rotation.y));
    return { pos: [p.x - fwd.x * 2.6, 4, p.z - fwd.z * 2.6], target: [p.x + fwd.x * 3, 1.6, p.z + fwd.z * 3] };
  }

  podView(podId) {
    const entry = this.pods.get(podId);
    if (!entry) return null;
    const { x, z } = entry.pod;
    const n = new V3(x, 0, z);
    if (n.lengthSq() < 1) n.set(0, 0, -1);
    n.normalize();
    const d = entry.layout.chairR + 6;
    return { pos: [x - n.x * d, 8, z - n.z * d], target: [x, 1.6, z] };
  }

  boardView(board) {
    const L = SPOT_LAYOUT[board];
    const [lx, ly, lz] = L.look;
    const back = new V3(-Math.sin(L.yaw), 0, -Math.cos(L.yaw));
    return { pos: [lx + back.x * 9, 4.6, lz + back.z * 9], target: [lx, ly, lz] };
  }

  getStats() {
    let seated = 0;
    let capacity = 0;
    const pods = [];
    for (const { pod, slots } of this.pods.values()) {
      const chairs = slots.filter((s) => s.chair);
      const members = chairs.filter((s) => s.chair.occupant !== null).length;
      seated += members;
      capacity += chairs.length;
      pods.push({ name: pod.name, color: pod.color, members, capacity: Math.max(1, chairs.length) });
    }
    return { online: this.online.size, total: this.users.size, seated, capacity, pods, messagesToday: this.messagesToday };
  }

  // ------------------------------------------------------------ picking
  bindPointer() {
    const canvas = this.engine.canvas;
    let down = null;
    let hoverQueued = false;
    canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    canvas.addEventListener('pointerup', (e) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 6) return;
      const hit = this.pick(e);
      this.onPick(hit ? { ...hit, clientX: e.clientX, clientY: e.clientY } : null);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (e.buttons || hoverQueued) return;
      hoverQueued = true;
      requestAnimationFrame(() => {
        hoverQueued = false;
        this.setHovered(this.pick(e));
      });
    });
  }

  pick(e) {
    const rect = this.engine.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.engine.camera);
    const targets = Object.values(this.room.boards).map((b) => b.mesh);
    if (this.room.frontDecor.visible) targets.push(...this.room.displays);
    targets.push(...this.room.commonTargets);
    for (const { globeHit } of this.pods.values()) targets.push(globeHit);
    for (const av of this.avatars.values()) if (av.root.visible) targets.push(av.hit);
    for (const c of this.chairs.values()) if (c.occupant !== null && c.lid < 1) targets.push(c.lap.display);
    for (const { slots } of this.pods.values()) {
      for (const s of slots) {
        if (s.seatMarker.group.visible) targets.push(s.seatMarker.hit);
        if (s.ghost.group.visible) targets.push(s.ghost.hit);
      }
    }
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits.length ? hits[0].object.userData : null;
  }

  setHovered(hit) {
    if (hit === this.hovered) return;
    if (this.hovered?.kind === 'avatar') this.avatars.get(this.hovered.userId)?.tagEl?.classList.remove('hover');
    this.hovered = hit;
    if (hit?.kind === 'avatar') this.avatars.get(hit.userId)?.tagEl?.classList.add('hover');
    this.engine.canvas.style.cursor = hit ? 'pointer' : '';
    this.onHover?.(hit);
  }

  cullLabels() {
    const occupied = [...this.pods.values()].map(({ labelEl }) => labelEl.getBoundingClientRect()).filter((rect) => rect.width && rect.height);
    for (const selector of ['.control-center', '.rail', '.profile-fab', '.chat-fab', '.help-pet', '.interact-panel']) {
      for (const node of document.querySelectorAll(selector)) {
        const rect = node.getBoundingClientRect();
        if (rect.width && rect.height) occupied.push(rect);
      }
    }
    const avatars = [...this.avatars.values()].filter((avatar) => avatar.root.visible && avatar.tagEl);
    avatars.sort((a, b) => Number(b.isMe) - Number(a.isMe) || Number(b.online) - Number(a.online)
      || a.root.position.distanceToSquared(this.engine.camera.position) - b.root.position.distanceToSquared(this.engine.camera.position));
    for (const avatar of avatars) {
      const rect = avatar.tagEl.getBoundingClientRect();
      const visible = labelFits(rect, occupied, window.innerWidth, window.innerHeight);
      avatar.tagEl.style.visibility = visible ? '' : 'hidden';
      if (visible) occupied.push(rect);
    }
  }

  // ------------------------------------------------------------ frame
  update(dt, t) {
    const k = 1 - Math.exp(-dt * 8);
    for (const av of this.avatars.values()) {
      const chair = av.location?.kind === 'chair' ? this.chairs.get(av.location.chairId) : null;
      const slot = chair ? this.slotOf(chair) : null;
      rotateSeatedAvatar(av, chair, slot, dt);
      if (chair && !av.busy) av.typing = av.online && facesDesk(av.root.rotation.y, slot.yaw);
      else if (!chair) av.typing = false;
      av.update(dt, t);
    }
    this.updateFocusRing(t);
    this.labelCullAcc += dt;
    if (this.labelCullAcc >= 0.3) { this.labelCullAcc = 0; this.cullLabels(); }
    for (const { slots, holo } of this.pods.values()) {
      holo.rotation.y += dt * 0.8;
      holo.rotation.x += dt * 0.3;
      for (const s of slots) {
        const c = s.chair;
        if (c && c.mesh.parent === c.group) {
          c.chairZ += (c.chairTarget - c.chairZ) * k;
          c.mesh.position.z = c.chairZ;
          c.lid += (c.lidTarget - c.lid) * k * 0.6;
          c.lap.hinge.rotation.x = c.lid;
        }
        for (const m of [s.seatMarker, s.ghost]) {
          if (!m.group.visible) continue;
          const hovered = this.hovered === m.hit.userData;
          m.ring.scale.setScalar(hovered ? 1.35 : 1 + Math.sin(t * 3 + s.index) * 0.08);
          m.beam.material.opacity = hovered ? 0.3 : m.baseOpacity;
        }
      }
    }

    this.typeAcc += dt;
    let steps = 0;
    while (this.typeAcc > 0.012 && steps++ < 4 && this.screens.length) {
      this.screens[this.screenIdx % this.screens.length].step();
      this.screenIdx = (this.screenIdx + 1) % this.screens.length;
      this.typeAcc -= 0.012;
    }
    if (steps >= 4) this.typeAcc = 0;
    this.room.update(dt, t, this.engine.camera, [...this.avatars.values()].filter((avatar) => avatar.root.visible).map((avatar) => avatar.root.position));
  }
}
