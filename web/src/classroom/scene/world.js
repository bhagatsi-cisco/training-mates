import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildChair, buildLaptop, buildPodTable, buildSeatMarker, podLayout, LID_OPEN, LID_CLOSED } from './furniture.js';
import { Avatar, Act } from './avatar.js';
import { CodeScreen, lockScreenTexture } from './screens.js';
import { PY_API, TS_REACT, PY_ML, YAML_CI, AGENT, TERMINAL } from '../content.js';
import { TABLE_H, ROOM, colorNum, V3 } from './util.js';
import { el } from '../../lib/ui.js';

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
const CHAIR_COLORS = [0x1f2937, 0x334155, 0x3f3f46];
const LAPTOP_SHELLS = [0xb8bec9, 0x2b2f36, 0x9ca3af];

const removeLabels = (obj) => obj.traverse((o) => o.isCSS2DObject && o.element.remove());

/** Owns all dynamic classroom content: pods, seats, avatars, movement and picking. */
export class World {
  constructor(engine, room, { meId, onPick, onHover }) {
    Object.assign(this, { engine, room, meId, onPick, onHover });
    this.group = new THREE.Group();
    engine.scene.add(this.group);
    this.pods = new Map();
    this.avatars = new Map();
    this.users = new Map();
    this.online = new Set();
    this.screens = [];
    this.screenIdx = 0;
    this.typeAcc = 0;
    this.markersVisible = false;
    this.hovered = null;
    this.messagesToday = 0;
    this.lockMat = new THREE.MeshBasicMaterial({ map: lockScreenTexture(), toneMapped: false });
    this.raycaster = new THREE.Raycaster();
    this.bindPointer();
    engine.onFrame((dt, t) => this.update(dt, t));
  }

  // ------------------------------------------------------------ build
  build({ pods, seats, users, online, stats }) {
    this.clear();
    this.messagesToday = stats?.messagesToday ?? this.messagesToday;
    users.forEach((u) => this.users.set(u.id, u));
    online.forEach((id) => this.online.add(id));
    pods.forEach((pod, i) => this.buildPod(pod, i));

    const seatByUser = new Map(seats.map((s) => [s.userId, s]));
    let instr = 0;
    for (const u of users) {
      if (u.role === 'admin') continue;
      const av = new Avatar(u, { isMe: u.id === this.meId });
      av.setOnline(this.online.has(u.id));
      this.avatars.set(u.id, av);
      this.group.add(av.root);
      const seat = seatByUser.get(u.id);
      if (u.role === 'instructor' && instr < this.room.instructorSpots.length) this.place(av, { kind: 'instructor', slot: instr++ });
      else if (seat && this.pods.has(seat.podId)) this.place(av, { kind: 'seat', podId: seat.podId, seatIndex: seat.seatIndex });
      else this.place(av, { kind: 'lobby', slot: this.freeLobbySlot() });
    }
    this.refreshSeats();
  }

  clear() {
    removeLabels(this.group);
    for (const child of [...this.group.children]) this.group.remove(child);
    this.pods.clear();
    this.avatars.clear();
    this.users.clear();
    this.online.clear();
    this.screens = [this.room.instructorScreen];
    this.screenIdx = 0;
  }

  buildPod(pod, index) {
    const layout = podLayout(pod);
    const { group, holo } = buildPodTable(pod);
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

    const seats = [];
    for (let i = 0; i < pod.capacity; i++) {
      const a = layout.offset + (i / pod.capacity) * Math.PI * 2;
      const out = new V3(Math.cos(a), 0, Math.sin(a));
      const pos = new V3(pod.x, 0, pod.z).addScaledVector(out, layout.chairR);
      const yaw = Math.atan2(-out.x, -out.z);
      const sg = new THREE.Group();
      sg.position.copy(pos);
      sg.rotation.y = yaw;
      this.group.add(sg);

      const chair = buildChair(CHAIR_COLORS[index % 3]);
      const lap = buildLaptop(this.lockMat, LAPTOP_SHELLS[(i + index) % 3]);
      lap.group.position.set(0, TABLE_H, layout.laptopInset);
      lap.group.rotation.y = Math.PI;
      lap.hinge.rotation.x = LID_CLOSED;
      const marker = buildSeatMarker(colorNum(pod.color));
      marker.group.position.z = -0.2;
      marker.hit.userData = { kind: 'seat', podId: pod.id, seatIndex: i };
      sg.add(chair, lap.group, marker.group);

      seats.push({
        index: i, pos, yaw, out, chair, lap, marker,
        chairZ: 0, chairTarget: 0, lid: LID_CLOSED, lidTarget: LID_CLOSED,
        occupant: null, pending: false, codeMat: mats[i % 3],
      });
    }

    const count = el('span', { class: 'count' });
    const labelEl = el('button', { class: 'pod-label', type: 'button', style: { '--c': pod.color }, onclick: () => this.onPick({ kind: 'pod', podId: pod.id }) },
      el('span', { class: 'dot on' }),
      el('div', {}, el('strong', { text: pod.name }), el('small', { text: pod.topic })),
      count);
    const label = new CSS2DObject(labelEl);
    label.position.set(pod.x, 6.8, pod.z);
    this.group.add(label);

    this.pods.set(pod.id, { pod, layout, holo, seats, count });
  }

  // ------------------------------------------------------------ placement
  seat(loc) {
    return loc?.kind === 'seat' ? this.pods.get(loc.podId)?.seats[loc.seatIndex] : null;
  }

  lobbyPos(slot) {
    const row = Math.floor(slot / 9);
    return new V3(-5.6 + (slot % 9) * 1.4, 0, 14.2 - row * 1.4);
  }

  freeLobbySlot() {
    const used = new Set([...this.avatars.values()].filter((a) => a.location?.kind === 'lobby').map((a) => a.location.slot));
    let s = 0;
    while (used.has(s)) s++;
    return s;
  }

  vacate(av) {
    const s = this.seat(av.location);
    if (s && s.occupant === av.user.id) {
      s.occupant = null;
      s.pending = false;
    }
  }

  place(av, loc) {
    this.vacate(av);
    av.location = loc;
    if (loc.kind === 'seat') {
      const s = this.seat(loc);
      s.occupant = av.user.id;
      av.root.position.copy(s.pos);
      av.root.rotation.y = s.yaw;
      av.snapPose('sit');
      av.typing = true;
    } else if (loc.kind === 'instructor') {
      const [x, z] = this.room.instructorSpots[loc.slot];
      av.root.position.set(x, 0, z);
      av.root.rotation.y = 0;
      av.snapPose('present');
    } else {
      av.root.position.copy(this.lobbyPos(loc.slot));
      av.root.rotation.y = Math.PI;
      av.snapPose('stand');
    }
  }

  refreshSeats() {
    for (const { seats, count, pod } of this.pods.values()) {
      let members = 0;
      for (const s of seats) {
        const occupied = s.occupant !== null && !s.pending;
        if (s.occupant !== null) members++;
        s.lidTarget = occupied ? LID_OPEN : LID_CLOSED;
        s.lap.display.material = occupied && this.online.has(s.occupant) ? s.codeMat : this.lockMat;
        s.marker.group.visible = this.markersVisible && s.occupant === null;
      }
      count.textContent = `${members}/${pod.capacity}`;
    }
  }

  setMarkersVisible(on) {
    this.markersVisible = on;
    this.refreshSeats();
  }

  // ------------------------------------------------------------ live updates
  setOnline(userId, online) {
    if (online) this.online.add(userId);
    else this.online.delete(userId);
    this.avatars.get(userId)?.setOnline(online);
    this.refreshSeats();
  }

  updateUser(user) {
    const prev = this.users.get(user.id);
    this.users.set(user.id, user);
    const av = this.avatars.get(user.id);
    if (!av) return;
    av.setUser(user);
    if (JSON.stringify(prev?.avatar) !== JSON.stringify(user.avatar)) av.setLook(user.avatar);
  }

  showBubble(userId, text) {
    this.avatars.get(userId)?.showBubble(text);
  }

  isSeatFree(podId, seatIndex) {
    const s = this.pods.get(podId)?.seats[seatIndex];
    return Boolean(s && s.occupant === null);
  }

  /** Animate a user getting up, walking around the furniture and sitting at the new seat. */
  applySeatMove(userId, to) {
    const av = this.avatars.get(userId);
    if (!av) return Promise.resolve();
    const dest = to ? { kind: 'seat', podId: to.podId, seatIndex: to.seatIndex } : { kind: 'lobby', slot: this.freeLobbySlot() };
    const destSeat = this.seat(dest);
    if (to && !destSeat) return Promise.resolve();
    if (av.location?.kind === dest.kind && av.location.podId === dest.podId && av.location.seatIndex === dest.seatIndex) return Promise.resolve();

    const wasBusy = av.busy;
    av.queue = [];
    av.action = null;
    av.walking = false;
    const fromSeat = this.seat(av.location);
    this.vacate(av);
    av.location = dest;
    if (destSeat) {
      destSeat.occupant = userId;
      destSeat.pending = true;
    }
    this.refreshSeats();

    const actions = [];
    let start = av.root.position.clone();
    if (fromSeat && !wasBusy) {
      const pulled = fromSeat.pos.clone().addScaledVector(fromSeat.out, CHAIR_PULL);
      const destPoint = destSeat ? destSeat.pos : this.lobbyPos(dest.slot);
      const side = this.sideVector(fromSeat, destPoint);
      const sidePt = pulled.clone().addScaledVector(side, SIDE_STEP);
      start = sidePt.clone().addScaledVector(fromSeat.out, 0.6);
      actions.push(
        Act.call(() => { av.typing = false; }),
        Act.slide(pulled, 0.5, (s) => { fromSeat.chairZ = fromSeat.chairTarget = -CHAIR_PULL * s; }),
        Act.pose('stand', 0.45),
        Act.walk([sidePt, start], 2.2),
        Act.call(() => { fromSeat.chairTarget = 0; }),
      );
    } else {
      if (fromSeat) fromSeat.chairTarget = 0;
      actions.push(Act.pose('stand', 0.25));
    }

    if (destSeat) {
      const pulled = destSeat.pos.clone().addScaledVector(destSeat.out, CHAIR_PULL);
      const side = this.sideVector(destSeat, start);
      const sidePt = pulled.clone().addScaledVector(side, SIDE_STEP);
      const outer = sidePt.clone().addScaledVector(destSeat.out, 0.6);
      actions.push(
        Act.walk(this.plan(start, outer).slice(1)),
        Act.call(() => { destSeat.chairTarget = -CHAIR_PULL; }),
        Act.walk([sidePt, pulled], 1.8),
        Act.turn(destSeat.yaw, 0.35),
        Act.pose('sit', 0.45),
        Act.slide(destSeat.pos.clone(), 0.55, (s) => { destSeat.chairZ = destSeat.chairTarget = -CHAIR_PULL * (1 - s); }),
        Act.call(() => {
          destSeat.pending = false;
          av.typing = true;
          this.refreshSeats();
        }),
      );
    } else {
      const target = this.lobbyPos(dest.slot);
      actions.push(Act.walk(this.plan(start, target).slice(1)), Act.turn(Math.PI, 0.4));
    }
    return av.run(actions);
  }

  sideVector(seat, towards) {
    const t = new V3(-seat.out.z, 0, seat.out.x);
    const d = new V3().subVectors(towards, seat.pos);
    return d.dot(t) >= 0 ? t : t.negate();
  }

  /** Waypoints from a to b that detour around tables and the instructor desk. */
  plan(a, b) {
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

  // ------------------------------------------------------------ camera helpers
  avatarView(userId) {
    const av = this.avatars.get(userId);
    if (!av) return null;
    const p = av.root.position;
    const fwd = new V3(Math.sin(av.root.rotation.y), 0, Math.cos(av.root.rotation.y));
    return {
      pos: [p.x - fwd.x * 2.6, 4, p.z - fwd.z * 2.6],
      target: [p.x + fwd.x * 3, 1.6, p.z + fwd.z * 3],
    };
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

  getStats() {
    let seated = 0;
    let capacity = 0;
    const pods = [];
    for (const { pod, seats } of this.pods.values()) {
      const members = seats.filter((s) => s.occupant !== null).length;
      seated += members;
      capacity += pod.capacity;
      pods.push({ name: pod.name, color: pod.color, members, capacity: pod.capacity });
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
    const targets = [];
    for (const av of this.avatars.values()) targets.push(av.hit);
    if (this.markersVisible) {
      for (const { seats } of this.pods.values()) for (const s of seats) if (s.occupant === null) targets.push(s.marker.hit);
    }
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits.length ? hits[0].object.userData : null;
  }

  setHovered(hit) {
    const key = hit ? `${hit.kind}:${hit.userId ?? `${hit.podId}:${hit.seatIndex}`}` : null;
    if (key === this.hoverKey) return;
    if (this.hovered?.kind === 'avatar') this.avatars.get(this.hovered.userId)?.tagEl.classList.remove('hover');
    this.hovered = hit;
    this.hoverKey = key;
    if (hit?.kind === 'avatar') this.avatars.get(hit.userId)?.tagEl.classList.add('hover');
    this.engine.canvas.style.cursor = hit ? 'pointer' : '';
    this.onHover?.(hit);
  }

  // ------------------------------------------------------------ frame
  update(dt, t) {
    const k = 1 - Math.exp(-dt * 8);
    for (const av of this.avatars.values()) av.update(dt, t);
    for (const { seats, holo } of this.pods.values()) {
      holo.rotation.y += dt * 0.8;
      holo.rotation.x += dt * 0.3;
      for (const s of seats) {
        s.chairZ += (s.chairTarget - s.chairZ) * k;
        s.chair.position.z = s.chairZ;
        s.lid += (s.lidTarget - s.lid) * k * 0.6;
        s.lap.hinge.rotation.x = s.lid;
        if (s.marker.group.visible) {
          const hovered = this.hovered?.kind === 'seat' && this.hovered.podId !== undefined && s.marker.hit.userData === this.hovered;
          const pulse = 1 + Math.sin(t * 3 + s.index) * 0.08;
          s.marker.ring.scale.setScalar(hovered ? 1.35 : pulse);
          s.marker.beam.material.opacity = hovered ? 0.3 : 0.1;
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
    this.room.update(dt, t, this.engine.camera);
  }
}
