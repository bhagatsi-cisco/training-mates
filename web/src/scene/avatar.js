import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { std, mesh, SKIN, HAIR, SHIRT, PANTS, SHOES, dampAngle } from './util.js';
import { hitMat } from './furniture.js';
import { el, firstName } from '../shared/ui.js';
import { STATUSES } from '../shared/constants.js';

const G = {
  hips: new THREE.BoxGeometry(0.74, 0.3, 0.5),
  hipsF: new THREE.BoxGeometry(0.7, 0.32, 0.48),
  thigh: new THREE.BoxGeometry(0.28, 0.85, 0.28),
  shin: new THREE.BoxGeometry(0.24, 0.9, 0.26),
  shoe: new THREE.BoxGeometry(0.26, 0.14, 0.42),
  torso: new THREE.CapsuleGeometry(0.36, 0.55, 6, 16),
  torsoF: new THREE.CapsuleGeometry(0.32, 0.55, 6, 16),
  neck: new THREE.CylinderGeometry(0.1, 0.11, 0.24, 12),
  head: new THREE.SphereGeometry(0.27, 24, 18),
  ear: new THREE.SphereGeometry(0.065, 12, 8),
  nose: new THREE.ConeGeometry(0.055, 0.16, 8),
  brow: new THREE.BoxGeometry(0.11, 0.035, 0.035),
  hairCap: new THREE.SphereGeometry(0.285, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
  hairFade: new THREE.SphereGeometry(0.278, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.42),
  hairBack: new THREE.SphereGeometry(0.23, 20, 16),
  hairTie: new THREE.TorusGeometry(0.07, 0.017, 8, 16),
  curl: new THREE.SphereGeometry(0.09, 10, 8),
  longHair: new THREE.BoxGeometry(0.52, 0.55, 0.16),
  longHairF: new THREE.BoxGeometry(0.56, 0.75, 0.18),
  bob: new THREE.SphereGeometry(0.31, 24, 14, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.42),
  bun: new THREE.SphereGeometry(0.13, 12, 10),
  tail: new THREE.CapsuleGeometry(0.07, 0.35, 4, 8),
  beard: new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.4),
  eye: new THREE.SphereGeometry(0.03, 8, 6),
  lens: new THREE.TorusGeometry(0.065, 0.012, 6, 18),
  headband: new THREE.TorusGeometry(0.3, 0.03, 8, 24, Math.PI),
  earCup: new THREE.CylinderGeometry(0.1, 0.1, 0.08, 16),
  hood: new THREE.TorusGeometry(0.22, 0.08, 8, 20, Math.PI),
  lapel: new THREE.BoxGeometry(0.12, 0.5, 0.03),
  innerShirt: new THREE.BoxGeometry(0.18, 0.55, 0.02),
  tunic: new THREE.CylinderGeometry(0.32, 0.42, 0.7, 20),
  kurta: new THREE.CylinderGeometry(0.34, 0.43, 1.15, 20),
  dress: new THREE.CylinderGeometry(0.28, 0.58, 1.7, 24),
  shorts: new THREE.BoxGeometry(0.32, 0.38, 0.31),
  drape: new THREE.BoxGeometry(0.22, 1.15, 0.05),
  fringe: new THREE.BoxGeometry(0.42, 0.13, 0.14),
  upperArm: new THREE.CylinderGeometry(0.09, 0.085, 0.55, 10),
  foreArm: new THREE.CylinderGeometry(0.078, 0.07, 0.5, 10),
  hand: new THREE.BoxGeometry(0.13, 0.2, 0.06),
  joint: new THREE.SphereGeometry(0.095, 12, 10),
  hit: new THREE.CylinderGeometry(0.55, 0.55, 2.8, 10),
  ring: new THREE.RingGeometry(0.55, 0.72, 40),
};

function hairPiece(head, hair, style, name, geometry, position, scale = [1, 1, 1], rotation = [0, 0, 0]) {
  const piece = mesh(geometry, hair, ...position, false);
  piece.name = `female-hair-${style}-${name}`;
  piece.userData.appearancePart = piece.name;
  piece.scale.set(...scale);
  piece.rotation.set(...rotation);
  head.add(piece);
  return piece;
}

function hairTress(head, hair, style, name, points, radius = 0.042) {
  const key = JSON.stringify([points, radius]);
  let geometry = hairTressGeometry.get(key);
  if (!geometry) {
    const curve = new THREE.CatmullRomCurve3(points.map((point) => new THREE.Vector3(...point)));
    geometry = new THREE.TubeGeometry(curve, 12, radius, 8, false);
    hairTressGeometry.set(key, geometry);
  }
  return hairPiece(head, hair, style, name, geometry, [0, 0, 0]);
}

const hairTressGeometry = new Map();

export const POSES = {
  sit: { py: 1.1, pz: -0.05, hip: -Math.PI / 2, knee: Math.PI / 2, lean: 0.12, shX: -0.6, shY: 0.32, el: -1.05, headX: 0.2 },
  stand: { py: 1.84, pz: 0, hip: 0, knee: 0, lean: 0, shX: 0.05, shY: 0.05, el: -0.15, headX: 0 },
  present: { py: 1.84, pz: 0, hip: 0, knee: 0, lean: 0, shX: -0.5, shY: 0.15, el: -0.9, headX: -0.05 },
  carry: { py: 1.84, pz: 0, hip: 0, knee: 0, lean: -0.05, shX: -1.0, shY: 0.25, el: -0.35, headX: 0 },
  read: { py: 1.84, pz: 0, hip: 0, knee: 0, lean: 0, shX: 0.1, shY: 0.25, el: -1.6, headX: -0.12 },
  lounge: { py: 1.03, pz: -0.1, hip: -1.45, knee: 1.35, lean: -0.18, shX: -0.25, shY: 0.45, el: -0.55, headX: 0.12 },
  recline: { py: 1.2, pz: -0.12, hip: -1.2, knee: 0.55, lean: -0.42, shX: -0.4, shY: 0.5, el: -0.45, headX: 0.32 },
};

const PROP_GEO = {
  mug: new THREE.CylinderGeometry(0.075, 0.065, 0.16, 16),
  mugHandle: new THREE.TorusGeometry(0.045, 0.014, 6, 12),
  coffee: new THREE.CircleGeometry(0.066, 16),
  glass: new THREE.CylinderGeometry(0.07, 0.058, 0.2, 16, 1, true),
  water: new THREE.CylinderGeometry(0.064, 0.054, 0.14, 16),
  bag: new THREE.BoxGeometry(0.16, 0.2, 0.05),
  bar: new THREE.BoxGeometry(0.05, 0.07, 0.16),
};

function buildProp(kind) {
  const group = new THREE.Group();
  if (kind === 'coffee') {
    group.add(mesh(PROP_GEO.mug, std(0xf4efe6, { roughness: 0.35 }), 0, 0, 0, false));
    const handle = mesh(PROP_GEO.mugHandle, std(0xf4efe6, { roughness: 0.35 }), 0.09, 0, 0, false);
    handle.rotation.y = Math.PI / 2;
    const surface = mesh(PROP_GEO.coffee, std(0x4a2c1a, { roughness: 0.2 }), 0, 0.07, 0, false);
    surface.rotation.x = -Math.PI / 2;
    group.add(handle, surface);
  } else if (kind === 'water') {
    group.add(mesh(PROP_GEO.glass, new THREE.MeshPhysicalMaterial({ color: 0xdff6ff, roughness: 0.05, transparent: true, opacity: 0.35, side: THREE.DoubleSide }), 0, 0, 0, false),
      mesh(PROP_GEO.water, new THREE.MeshPhysicalMaterial({ color: 0x5cc8ef, roughness: 0.05, transparent: true, opacity: 0.6 }), 0, -0.025, 0, false));
  } else {
    group.add(mesh(PROP_GEO.bag, std(0xe8743b, { roughness: 0.6 }), 0, 0.02, 0, false),
      mesh(PROP_GEO.bar, std(0x8a5a2b, { roughness: 0.8 }), 0, 0.14, 0.02, false));
  }
  return group;
}

/** Composable avatar actions; each returns { start?(avatar), step(dt, avatar) -> done }. */
export const Act = {
  pose(name, duration = 0.5) {
    let e = 0;
    return { start(av) { av.target = POSES[name]; av.walking = false; }, step(dt) { return (e += dt) >= duration; } };
  },
  call(fn) {
    return { step() { fn(); return true; } };
  },
  wait(duration) {
    let e = 0;
    return { step(dt) { return (e += dt) >= duration; } };
  },
  slide(to, duration, onProgress) {
    let e = 0;
    let from;
    return {
      start(av) { from = av.root.position.clone(); },
      step(dt, av) {
        e += dt;
        const k = Math.min(1, e / duration);
        const s = k * k * (3 - 2 * k);
        av.root.position.lerpVectors(from, to, s);
        onProgress?.(s);
        return k >= 1;
      },
    };
  },
  turn(yaw, duration = 0.35) {
    let e = 0;
    return {
      step(dt, av) {
        e += dt;
        av.root.rotation.y = dampAngle(av.root.rotation.y, yaw, Math.min(1, dt * 12));
        if (e < duration) return false;
        av.root.rotation.y = yaw;
        return true;
      },
    };
  },
  walk(points, speed = 3.2, pose = 'stand') {
    let i = 0;
    return {
      start(av) { av.target = POSES[pose]; av.walking = true; },
      step(dt, av) {
        const p = av.root.position;
        let budget = speed * dt;
        while (i < points.length && budget > 0) {
          const dx = points[i].x - p.x;
          const dz = points[i].z - p.z;
          const d = Math.hypot(dx, dz);
          if (d < 1e-3) { i++; continue; }
          av.root.rotation.y = dampAngle(av.root.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 10));
          const len = Math.min(d, budget);
          p.x += (dx / d) * len;
          p.z += (dz / d) * len;
          budget -= len;
          if (len === d) i++;
        }
        av.walkPhase += dt * speed * 2.6;
        if (i < points.length) return false;
        av.walking = false;
        return true;
      },
    };
  },
};

const tmp = new THREE.Vector3();

export class Avatar {
  constructor(user, { isMe = false, labels = true } = {}) {
    this.user = user;
    this.isMe = isMe;
    this.root = new THREE.Group();
    this.pose = { ...POSES.stand };
    this.target = POSES.stand;
    this.queue = [];
    this.action = null;
    this.walking = false;
    this.walkPhase = 0;
    this.typing = false;
    this.phase = Math.random() * 10;
    this.typeSpeed = 14 + Math.random() * 8;
    this.location = null;
    this.online = false;
    this.lookTarget = null;
    this.lookUntil = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.spineYaw = 0;
    this.carried = null;
    this.handshakeUntil = 0;
    this.waveUntil = 0;
    this.pressUntil = 0;
    this.prop = null;
    this.propUntil = 0;
    this.deskBlend = 0;

    this.buildBody(user.avatar);

    this.hit = new THREE.Mesh(G.hit, hitMat);
    this.hit.position.y = 1.4;
    this.hit.userData = { kind: 'avatar', userId: user.id };
    this.root.add(this.hit);

    if (isMe) {
      this.meRing = new THREE.Mesh(G.ring, new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.85 }));
      this.meRing.rotation.x = -Math.PI / 2;
      this.meRing.position.y = 0.04;
      this.root.add(this.meRing);
    }
    if (labels) this.buildLabels();
    this.setUser(user);
  }

  buildLabels() {
    this.tagDot = el('span', { class: 'dot' });
    this.tagName = el('span', { class: 'tag-name' });
    this.tagTitle = el('small', { class: 'tag-title' });
    this.tagStatus = el('span', { class: 'tag-status' });
    this.tagActivity = el('span', { class: 'tag-activity', hidden: true });
    const roleCls = this.user.role === 'instructor' ? ' staff' : '';
    this.tagEl = el('div', { class: `nametag${this.isMe ? ' me' : ''}${roleCls}` },
      this.tagDot, el('div', {}, el('div', { class: 'tag-line' }, this.tagName, this.tagActivity), this.tagTitle, this.tagStatus));
    this.tag = new CSS2DObject(this.tagEl);
    this.root.add(this.tag);
    this.bubbleEl = el('div', { class: 'bubble' });
    this.bubble = new CSS2DObject(this.bubbleEl);
    this.root.add(this.bubble);
  }

  setUser(user) {
    this.user = user;
    if (!this.tagEl) return;
    const name = user.role === 'student' ? firstName(user.displayName) : user.displayName;
    this.tagName.textContent = this.isMe ? `${name} (you)` : name;
    this.tagTitle.textContent = user.title || '';
    this.tagTitle.hidden = !user.title;
    const st = STATUSES[user.status] ?? STATUSES.available;
    this.tagStatus.textContent = user.statusText || st.label;
    this.tagStatus.style.setProperty('--c', st.color);
    this.tagStatus.hidden = false;
  }

  setActivity(activity) {
    if (!this.tagActivity) return;
    this.activity = activity;
    this.tagActivity.hidden = !activity;
    this.tagActivity.textContent = activity === 'typing' ? 'typing…' : activity === 'reading' ? 'reading' : '';
  }

  playHandshake() {
    this.handshakeUntil = performance.now() + 2200;
  }

  playWave() {
    this.waveUntil = performance.now() + 2200;
  }

  playPress() {
    this.pressUntil = performance.now() + 900;
  }

  /** Put a drink or snack in the right hand for `ms`, after which it is finished and disappears. */
  holdProp(kind, ms = 8000) {
    if (this.prop) {
      this.prop.removeFromParent();
      this.prop = null;
    }
    if (!kind) return;
    this.prop = buildProp(kind);
    this.prop.position.set(0, -0.66, 0.08);
    this.prop.rotation.x = Math.PI / 2;
    this.prop.userData.kind = kind;
    this.arms[0].elbow.add(this.prop);
    this.propUntil = performance.now() + ms;
  }

  headPosition(target = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.head.getWorldPosition(target);
  }

  buildBody(look) {
    if (this.body) this.root.remove(this.body);
    const female = look.body === 'female';
    const skin = std(SKIN[look.skin] ?? SKIN[0], { roughness: 0.6 });
    const shirtColor = SHIRT[look.shirt] ?? SHIRT[0];
    const shirt = std(shirtColor, { roughness: look.outfit === 2 ? 0.55 : 0.85 });
    const pants = std(PANTS[look.pants] ?? PANTS[0]);
    const hair = std(HAIR[look.hair] ?? HAIR[0], { roughness: 0.9 });
    const shoe = std(SHOES[look.shoes] ?? SHOES[0]);
    const sleeve = look.outfit === 0 || look.outfit === 5 ? skin : shirt;
    const shoulderX = female ? 0.37 : 0.42;

    const body = new THREE.Group();
    const pelvis = new THREE.Group();
    pelvis.scale.x = [0.9, 1, 1.1][look.fit ?? 1];
    body.add(pelvis);
    pelvis.add(mesh(female ? G.hipsF : G.hips, pants));
    if (look.outfit === 3) pelvis.add(mesh(G.kurta, shirt, 0, 0.25, 0));
    if (look.outfit === 6) pelvis.add(mesh(G.dress, shirt, 0, 0.05, 0));

    this.legs = [-1, 1].map((s) => {
      const hip = new THREE.Group();
      hip.position.set(s * 0.17, -0.05, 0);
      const knee = new THREE.Group();
      knee.position.y = -0.85;
      knee.add(mesh(G.shin, look.outfit === 5 ? skin : pants, 0, -0.45, 0), mesh(G.shoe, shoe, 0, -0.88, 0.08));
      if (look.outfit === 5) {
        hip.add(mesh(G.thigh, skin, 0, -0.425, 0), mesh(G.shorts, pants, 0, -0.17, 0), knee);
      } else hip.add(mesh(G.thigh, pants, 0, -0.425, 0), knee);
      pelvis.add(hip);
      return { hip, knee };
    });

    const spine = new THREE.Group();
    spine.position.y = 0.1;
    spine.rotation.order = 'YXZ';
    pelvis.add(spine);
    const torso = mesh(female ? G.torsoF : G.torso, shirt, 0, 0.55, 0);
    torso.scale.set(1, female ? 0.97 : 1, 0.62);
    spine.add(torso, mesh(G.neck, skin, 0, 1.12, 0));
    if (look.outfit === 1) {
      const hood = mesh(G.hood, shirt, 0, 1.0, -0.12);
      hood.rotation.x = Math.PI / 2 + 0.3;
      spine.add(hood);
    }
    if (look.outfit === 2 || look.outfit === 7) {
      spine.add(mesh(G.innerShirt, std(0xf8fafc), 0, 0.78, 0.215, false));
      [-1, 1].forEach((s) => {
        const lapel = mesh(G.lapel, std(shirtColor, { roughness: 0.4 }), s * 0.1, 0.8, 0.22, false);
        lapel.rotation.z = s * 0.25;
        spine.add(lapel);
      });
    }
    if (look.outfit === 4) {
      const drape = mesh(G.drape, pants, 0, 0.62, 0.24, false);
      drape.rotation.z = -0.4;
      spine.add(drape);
    }

    const head = new THREE.Group();
    head.position.y = 1.38;
    head.rotation.order = 'YXZ';
    head.add(mesh(G.head, skin));
    this.addHair(head, hair, look);
    if (look.beard && !female) head.add(mesh(G.beard, hair, 0, -0.07, 0.14));
    const eye = std(0x111111);
    head.add(mesh(G.eye, eye, -0.09, 0.02, 0.245, false), mesh(G.eye, eye, 0.09, 0.02, 0.245, false));
    const facialDetail = std(0x392c28, { roughness: 0.9 });
    [-1, 1].forEach((side) => {
      head.add(mesh(G.ear, skin, side * 0.265, -0.025, 0));
      const brow = mesh(G.brow, facialDetail, side * 0.09, 0.095, 0.25, false);
      brow.rotation.z = side * -0.08;
      head.add(brow);
    });
    const nose = mesh(G.nose, skin, 0, -0.04, 0.27, false);
    nose.rotation.x = Math.PI / 2;
    head.add(nose);
    if (look.glasses) {
      const frame = std(0x111111, { metalness: 0.5 });
      head.add(mesh(G.lens, frame, -0.1, 0.02, 0.27, false), mesh(G.lens, frame, 0.1, 0.02, 0.27, false));
    }
    if (look.headphones) {
      const hp = std(0x22252b, { metalness: 0.4, roughness: 0.4 });
      const band = mesh(G.headband, hp, 0, 0.02, 0);
      head.add(band);
      [-1, 1].forEach((s) => {
        const cup = mesh(G.earCup, hp, s * 0.29, 0, 0);
        cup.rotation.z = Math.PI / 2;
        head.add(cup);
      });
    }
    spine.add(head);

    this.arms = [-1, 1].map((s) => {
      const sh = new THREE.Group();
      sh.position.set(s * shoulderX, 0.88, -0.02);
      sh.rotation.order = 'YXZ';
      const elbow = new THREE.Group();
      elbow.position.y = -0.55;
      elbow.add(mesh(G.foreArm, sleeve, 0, -0.25, 0), mesh(G.hand, skin, 0, -0.56, 0));
      sh.add(mesh(G.joint, shirt), mesh(G.upperArm, shirt, 0, -0.275, 0), elbow);
      spine.add(sh);
      return { s, sh, elbow };
    });

    Object.assign(this, { body, pelvis, spine, head });
    this.root.add(body);
  }

  addHair(head, hair, look) {
    const female = look.body === 'female';
    const style = look.hairStyle ?? 0;
    if (!female) {
      if (style >= 4) {
        head.add(mesh(G.hairCap, hair, 0, 0.035, -0.03));
        if (style === 4) [[-0.12, 0.2, 0.05], [0.12, 0.2, 0.05], [0, 0.25, 0], [-0.08, 0.22, -0.12], [0.08, 0.22, -0.12]].forEach(([x, y, z]) => head.add(mesh(G.curl, hair, x, y, z)));
        if (style === 5) head.add(mesh(G.bun, hair, 0, 0.12, -0.26));
        if (style === 6) head.add(mesh(G.longHairF, hair, 0, -0.3, -0.16));
        if (style === 7) head.add(mesh(G.fringe, hair, 0, 0.15, 0.2));
        return;
      }
      if (style === 1) {
        head.add(mesh(G.hairFade, hair, 0, 0.04, -0.02));
        return;
      }
      head.add(mesh(G.hairCap, hair, 0, 0.035, -0.03));
      if (style === 2) [[-0.12, 0.2, 0.05], [0.12, 0.2, 0.05], [0, 0.25, 0], [-0.08, 0.22, -0.12], [0.08, 0.22, -0.12]].forEach(([x, y, z]) => head.add(mesh(G.curl, hair, x, y, z)));
      if (style === 3) head.add(mesh(G.longHair, hair, 0, -0.18, -0.17));
      return;
    }
    this.addFemaleHair(head, hair, style);
  }

  addFemaleHair(head, hair, style) {
    const piece = (name, geometry, position, scale, rotation) => hairPiece(head, hair, style, name, geometry, position, scale, rotation);
    const tress = (name, points, radius) => hairTress(head, hair, style, name, points, radius);
    const cap = () => piece('scalp', G.hairCap, [0, 0.035, -0.03]);
    const backVolume = (length = 0.56) => piece('back-volume', G.hairBack, [0, -0.18, -0.14], [1.12, length / 0.46, 0.76]);
    const sideLocks = (endY, radius = 0.044) => [-1, 1].forEach((side) => tress(`side-lock-${side}`, [
      [side * 0.16, 0.14, 0.06], [side * 0.25, 0.02, 0.075], [side * 0.27, -0.17, 0.035], [side * 0.24, endY, -0.015],
    ], radius));
    const backLocks = (endY, radius = 0.04) => [-0.12, 0, 0.12].forEach((offset, index) => tress(`back-lock-${index}`, [
      [offset * 0.55, 0.02, -0.27], [offset, -0.15, -0.32], [offset * 1.2, -0.34, -0.34], [offset * 1.35, endY, -0.28],
    ], radius));
    const fringe = () => [-1, 0, 1].forEach((side) => tress(`fringe-${side}`, [
      [side * 0.17, 0.19, 0.14], [side * 0.13, 0.12, 0.215], [side * 0.1, 0.045, 0.245],
    ], 0.035));

    cap();
    if (style === 0) {
      backVolume(0.76);
      sideLocks(-0.67, 0.048);
      backLocks(-0.66, 0.047);
    } else if (style === 1) {
      sideLocks(-0.3, 0.037);
      piece('ponytail-gather', G.bun, [0, 0.015, -0.29], [0.86, 0.75, 0.86]);
      piece('ponytail-tie', G.hairTie, [0, -0.035, -0.355], [0.78, 0.78, 0.78], [Math.PI / 2, 0, 0]);
      tress('ponytail', [[0, 0.02, -0.31], [0.035, -0.13, -0.38], [0.015, -0.34, -0.43], [0.07, -0.58, -0.37]], 0.074);
      tress('ponytail-end', [[0.07, -0.43, -0.39], [0.08, -0.58, -0.38], [0.03, -0.7, -0.35]], 0.045);
    } else if (style === 2) {
      sideLocks(-0.29, 0.038);
      piece('bun', G.bun, [0, 0.15, -0.27], [1.18, 1.05, 1.08]);
      piece('bun-tie', G.hairTie, [0, 0.115, -0.36], [0.68, 0.68, 0.68], [Math.PI / 2, 0, 0]);
      backLocks(-0.34, 0.03);
    } else if (style === 3) {
      backVolume(0.4);
      sideLocks(-0.34, 0.045);
      backLocks(-0.36, 0.037);
    } else if (style === 4) {
      backVolume(0.48);
      sideLocks(-0.39, 0.046);
      const curls = [
        [-0.18, 0.18, 0.04], [-0.09, 0.24, 0.03], [0, 0.26, 0], [0.09, 0.24, 0.03], [0.18, 0.18, 0.04],
        [-0.19, 0.13, -0.08], [-0.1, 0.19, -0.1], [0, 0.21, -0.12], [0.1, 0.19, -0.1], [0.19, 0.13, -0.08],
        [-0.13, 0.08, 0.16], [0, 0.12, 0.18], [0.13, 0.08, 0.16],
      ];
      curls.forEach((position, index) => piece(`curl-${index}`, G.curl, position, [0.76, 0.82, 0.76]));
    } else if (style === 5) {
      sideLocks(-0.39, 0.04);
      tress('swept-back-left', [[-0.2, 0.12, 0.06], [-0.18, 0.08, -0.12], [-0.08, 0.04, -0.25], [0, 0.04, -0.3]], 0.052);
      tress('swept-back-right', [[0.2, 0.12, 0.06], [0.18, 0.08, -0.12], [0.08, 0.04, -0.25], [0, 0.04, -0.3]], 0.052);
      piece('tie-bun', G.bun, [0, 0.035, -0.3], [0.8, 0.75, 0.8]);
      piece('tie-band', G.hairTie, [0, 0.005, -0.36], [0.62, 0.62, 0.62], [Math.PI / 2, 0, 0]);
      tress('tied-tail', [[0, 0.04, -0.31], [0, -0.1, -0.39], [-0.04, -0.32, -0.42], [0.02, -0.53, -0.35]], 0.06);
    } else if (style === 6) {
      backVolume(0.58);
      sideLocks(-0.5, 0.047);
      backLocks(-0.49, 0.04);
    } else if (style === 7) {
      backVolume(0.48);
      sideLocks(-0.39, 0.043);
      backLocks(-0.4, 0.037);
      fringe();
    }
  }

  setLook(look) {
    this.user = { ...this.user, avatar: look };
    this.buildBody(look);
  }

  setOnline(online) {
    this.online = online;
    if (!this.tagEl) return;
    this.tagDot.classList.toggle('on', online);
    this.tagEl.classList.toggle('offline', !online);
  }

  /** Point the head (and, past a threshold, the upper body) toward a world position. */
  lookAt(point, holdMs = 8000) {
    this.lookTarget = this.lookTarget || new THREE.Vector3();
    this.lookTarget.copy(point);
    this.lookUntil = performance.now() + holdMs;
  }

  showBubble(text, kind = '') {
    if (!this.bubbleEl) return;
    this.bubbleEl.textContent = text.length > 90 ? `${text.slice(0, 87)}\u2026` : text;
    this.bubbleEl.className = `bubble show ${kind}`;
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = setTimeout(() => this.bubbleEl.classList.remove('show'), 6000);
  }

  /** Hold an object (e.g. a chair) in front of the body while walking. */
  holdObject(obj) {
    this.carried = obj;
    if (obj) {
      this.root.add(obj);
      obj.position.set(0, 0, 1.45);
      obj.rotation.set(0, 0, 0);
    }
  }

  setHidden(hidden) {
    this.root.visible = !hidden;
    if (this.tagEl) this.tagEl.classList.toggle('gone', hidden);
  }

  run(actions) {
    return new Promise((resolve) => {
      this.queue.push(...actions, Act.call(resolve));
    });
  }

  cancel() {
    this.queue = [];
    this.action = null;
    this.walking = false;
  }

  get busy() {
    return Boolean(this.action || this.queue.length);
  }

  snapPose(name) {
    this.target = POSES[name];
    Object.assign(this.pose, POSES[name]);
  }

  update(dt, t) {
    if (!this.action && this.queue.length) {
      this.action = this.queue.shift();
      this.action.start?.(this);
    }
    if (this.action && this.action.step(dt, this)) this.action = null;

    const k = 1 - Math.exp(-dt * 7);
    for (const key in this.pose) this.pose[key] += (this.target[key] - this.pose[key]) * k;
    const p = this.pose;
    const swing = this.walking ? Math.sin(this.walkPhase) : 0;
    const seated = this.target === POSES.sit && Math.abs(p.py - POSES.sit.py) < 0.05;

    // ---- gaze: head first, then shoulders follow for large angles
    let yaw = seated ? Math.sin(t * 0.3 + this.phase) * 0.15 : 0;
    let pitch = 0;
    const looking = this.lookTarget && performance.now() < this.lookUntil && !this.walking;
    if (looking) {
      this.root.updateMatrixWorld();
      const local = this.root.worldToLocal(tmp.copy(this.lookTarget));
      const headY = p.py + 1.48;
      yaw = Math.atan2(local.x, local.z);
      pitch = -Math.atan2(local.y - headY, Math.hypot(local.x, local.z) || 1);
      yaw = THREE.MathUtils.clamp(yaw, -1.9, 1.9);
      pitch = THREE.MathUtils.clamp(pitch, -0.6, 0.5);
    }
    const spineTarget = Math.sign(yaw) * Math.min(0.6, Math.max(0, Math.abs(yaw) - 0.9));
    this.spineYaw += (spineTarget - this.spineYaw) * k;
    this.lookYaw += (THREE.MathUtils.clamp(yaw - spineTarget, -1, 1) - this.lookYaw) * k;
    this.lookPitch += (pitch - this.lookPitch) * k;

    this.pelvis.position.set(0, p.py + (this.walking ? Math.abs(Math.cos(this.walkPhase)) * 0.05 : 0), p.pz);
    this.spine.rotation.x = p.lean;
    this.spine.rotation.y = this.spineYaw;
    this.head.rotation.y = this.lookYaw;
    this.head.rotation.x = looking ? this.lookPitch : p.headX;
    this.legs.forEach(({ hip, knee }, i) => {
      const dir = i ? -1 : 1;
      hip.rotation.x = p.hip + swing * 0.55 * dir;
      knee.rotation.x = p.knee + (this.walking ? Math.max(0, -swing * dir) * 0.8 : 0);
    });
    const carrying = Boolean(this.carried);
    // Seated but not at the keyboard: hands rest on the lap instead of the typing posture.
    this.deskBlend += ((seated && this.typing ? 1 : 0) - this.deskBlend) * k;
    const rest = seated ? 1 - this.deskBlend : 0;
    const now = performance.now();
    if (this.prop && now > this.propUntil) this.holdProp(null);
    // Sip/bite every few seconds: the hand comes up to the mouth and the head tips back slightly.
    const sipWave = this.prop ? Math.max(0, Math.sin(t * 2.1 + this.phase)) : 0;
    const sip = sipWave > 0.55 ? (sipWave - 0.55) / 0.45 : 0;
    this.arms.forEach(({ s, sh, elbow }, i) => {
      const typing = seated && this.typing ? Math.max(0, Math.sin(t * this.typeSpeed + this.phase + i * 1.7)) * 0.08 : 0;
      const gesture = this.target === POSES.present && i === 1 ? Math.sin(t * 1.3) * 0.35 - 0.2 : 0;
      const armSwing = this.walking && !carrying ? -swing * 0.45 * (i ? -1 : 1) : 0;
      sh.rotation.x = p.shX + armSwing + gesture + rest * 0.38;
      sh.rotation.y = -s * p.shY * (1 - rest * 0.6);
      sh.rotation.z = 0;
      elbow.rotation.x = p.el - typing + rest * 0.15;
      if (i !== 0) return;
      // Arm 0 sits on the -x side, which is the character's right hand.
      if (now < this.handshakeUntil) {
        sh.rotation.x = -1.05 + Math.sin(t * 11) * 0.09;
        sh.rotation.y = 0.42;
        elbow.rotation.x = -0.45;
      } else if (now < this.waveUntil) {
        sh.rotation.x = -2.75;
        sh.rotation.y = 0;
        sh.rotation.z = s * (0.25 + Math.sin(t * 9) * 0.3);
        elbow.rotation.x = -0.35;
      } else if (now < this.pressUntil) {
        sh.rotation.x = -1.25;
        sh.rotation.y = 0.15;
        elbow.rotation.x = -0.25 - Math.max(0, Math.sin(t * 8)) * 0.2;
      } else if (this.prop) {
        sh.rotation.x = -0.3 - sip * 0.35;
        sh.rotation.y = 0.38 + sip * 0.25;
        elbow.rotation.x = -1.5 - sip * 0.85;
      }
    });
    if (this.prop && sip > 0) this.head.rotation.x -= sip * 0.25;
    const top = p.py + 1.95;
    if (this.tag) {
      this.tag.position.y = top + 0.15;
      this.bubble.position.y = top + 0.85;
    }
    if (this.meRing) this.meRing.material.opacity = 0.55 + Math.sin(t * 3) * 0.3;
  }
}
