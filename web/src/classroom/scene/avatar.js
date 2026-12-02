import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { std, mesh, SKIN, HAIR, SHIRT, dampAngle } from './util.js';
import { hitMat } from './furniture.js';
import { el, firstName } from '../../lib/ui.js';

const G = {
  hips: new THREE.BoxGeometry(0.74, 0.3, 0.5),
  thigh: new THREE.BoxGeometry(0.28, 0.85, 0.28),
  shin: new THREE.BoxGeometry(0.24, 0.9, 0.26),
  shoe: new THREE.BoxGeometry(0.26, 0.14, 0.42),
  torso: new THREE.CapsuleGeometry(0.36, 0.55, 6, 16),
  neck: new THREE.CylinderGeometry(0.1, 0.11, 0.24, 12),
  head: new THREE.SphereGeometry(0.27, 24, 18),
  hair: new THREE.SphereGeometry(0.285, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
  longHair: new THREE.BoxGeometry(0.5, 0.5, 0.16),
  bun: new THREE.SphereGeometry(0.13, 12, 10),
  eye: new THREE.SphereGeometry(0.03, 8, 6),
  lens: new THREE.TorusGeometry(0.065, 0.012, 6, 18),
  headband: new THREE.TorusGeometry(0.3, 0.03, 8, 24, Math.PI),
  earCup: new THREE.CylinderGeometry(0.1, 0.1, 0.08, 16),
  upperArm: new THREE.CylinderGeometry(0.09, 0.085, 0.55, 10),
  foreArm: new THREE.CylinderGeometry(0.078, 0.07, 0.5, 10),
  hand: new THREE.BoxGeometry(0.13, 0.2, 0.06),
  joint: new THREE.SphereGeometry(0.095, 12, 10),
  hit: new THREE.CylinderGeometry(0.55, 0.55, 2.8, 10),
  ring: new THREE.RingGeometry(0.55, 0.72, 40),
};

const PANTS = [0x1c2331, 0x263238, 0x3e2723, 0x212121, 0x34495e];

export const POSES = {
  sit: { py: 1.1, pz: -0.05, hip: -Math.PI / 2, knee: Math.PI / 2, lean: 0.12, shX: -0.6, shY: 0.32, el: -1.05, headX: 0.2 },
  stand: { py: 1.84, pz: 0, hip: 0, knee: 0, lean: 0, shX: 0.05, shY: 0.05, el: -0.15, headX: 0 },
  present: { py: 1.84, pz: 0, hip: 0, knee: 0, lean: 0, shX: -0.5, shY: 0.15, el: -0.9, headX: -0.05 },
};

/** Composable avatar actions; each returns { start?(avatar), step(dt, avatar) -> done }. */
export const Act = {
  pose(name, duration = 0.5) {
    let e = 0;
    return { start(av) { av.target = POSES[name]; av.walking = false; }, step(dt) { return (e += dt) >= duration; } };
  },
  call(fn) {
    return { step() { fn(); return true; } };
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
  walk(points, speed = 3.2) {
    let i = 0;
    return {
      start(av) { av.target = POSES.stand; av.walking = true; },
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

export class Avatar {
  constructor(user, { isMe = false } = {}) {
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

    this.tagDot = el('span', { class: 'dot' });
    this.tagName = el('span', { class: 'tag-name' });
    this.tagTitle = el('small');
    this.tagEl = el('div', { class: `nametag${isMe ? ' me' : ''}${user.role === 'instructor' ? ' staff' : ''}` }, this.tagDot, el('div', {}, this.tagName, this.tagTitle));
    this.tag = new CSS2DObject(this.tagEl);
    this.root.add(this.tag);
    this.bubbleEl = el('div', { class: 'bubble' });
    this.bubble = new CSS2DObject(this.bubbleEl);
    this.root.add(this.bubble);
    this.setUser(user);
  }

  setUser(user) {
    this.user = user;
    const name = user.role === 'student' ? firstName(user.displayName) : user.displayName;
    this.tagName.textContent = this.isMe ? `${name} (you)` : name;
    this.tagTitle.textContent = user.title || '';
    this.tagTitle.hidden = !user.title;
  }

  buildBody(look) {
    if (this.body) this.root.remove(this.body);
    const skin = std(SKIN[look.skin] ?? SKIN[0], { roughness: 0.6 });
    const shirt = std(SHIRT[look.shirt] ?? SHIRT[0], { roughness: 0.85 });
    const pants = std(this.user.role === 'instructor' ? 0x111827 : PANTS[this.user.id % PANTS.length]);
    const hair = std(HAIR[look.hair] ?? HAIR[0], { roughness: 0.9 });
    const shoe = std(0x111111);

    const body = new THREE.Group();
    const pelvis = new THREE.Group();
    body.add(pelvis);
    pelvis.add(mesh(G.hips, pants));

    this.legs = [-1, 1].map((s) => {
      const hip = new THREE.Group();
      hip.position.set(s * 0.17, -0.05, 0);
      const knee = new THREE.Group();
      knee.position.y = -0.85;
      knee.add(mesh(G.shin, pants, 0, -0.45, 0), mesh(G.shoe, shoe, 0, -0.88, 0.08));
      hip.add(mesh(G.thigh, pants, 0, -0.425, 0), knee);
      pelvis.add(hip);
      return { hip, knee };
    });

    const spine = new THREE.Group();
    spine.position.y = 0.1;
    pelvis.add(spine);
    const torso = mesh(G.torso, shirt, 0, 0.55, 0);
    torso.scale.z = 0.62;
    spine.add(torso, mesh(G.neck, skin, 0, 1.12, 0));
    if (this.user.role === 'instructor') {
      spine.add(mesh(new THREE.BoxGeometry(0.2, 0.55, 0.02), std(0xf8fafc), 0, 0.78, 0.225, false));
      spine.add(mesh(new THREE.BoxGeometry(0.07, 0.45, 0.02), std(0x22d3ee), 0, 0.74, 0.24, false));
    }

    const head = new THREE.Group();
    head.position.y = 1.38;
    head.add(mesh(G.head, skin), mesh(G.hair, hair, 0, 0.035, -0.03));
    if (look.hairStyle === 1) head.add(mesh(G.longHair, hair, 0, -0.2, -0.17));
    if (look.hairStyle === 2) head.add(mesh(G.bun, hair, 0, 0.2, -0.22));
    const eye = std(0x111111);
    head.add(mesh(G.eye, eye, -0.09, 0.02, 0.245, false), mesh(G.eye, eye, 0.09, 0.02, 0.245, false));
    if (look.glasses) {
      const frame = std(0x111111, { metalness: 0.5 });
      head.add(mesh(G.lens, frame, -0.1, 0.02, 0.27, false), mesh(G.lens, frame, 0.1, 0.02, 0.27, false));
    }
    if (look.headphones) {
      const hp = std(0x22252b, { metalness: 0.4, roughness: 0.4 });
      const band = mesh(G.headband, hp, 0, 0.02, 0);
      band.rotation.y = Math.PI / 2;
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
      sh.position.set(s * 0.42, 0.88, -0.02);
      sh.rotation.order = 'YXZ';
      const elbow = new THREE.Group();
      elbow.position.y = -0.55;
      elbow.add(mesh(G.foreArm, shirt, 0, -0.25, 0), mesh(G.hand, skin, 0, -0.56, 0));
      sh.add(mesh(G.joint, shirt), mesh(G.upperArm, shirt, 0, -0.275, 0), elbow);
      spine.add(sh);
      return { s, sh, elbow };
    });

    Object.assign(this, { body, pelvis, spine, head });
    this.root.add(body);
  }

  setLook(look) {
    this.user = { ...this.user, avatar: look };
    this.buildBody(look);
  }

  setOnline(online) {
    this.online = online;
    this.tagDot.classList.toggle('on', online);
    this.tagEl.classList.toggle('offline', !online);
  }

  showBubble(text) {
    this.bubbleEl.textContent = text.length > 90 ? `${text.slice(0, 87)}\u2026` : text;
    this.bubbleEl.classList.add('show');
    clearTimeout(this.bubbleTimer);
    this.bubbleTimer = setTimeout(() => this.bubbleEl.classList.remove('show'), 6000);
  }

  /** Queue actions; resolves when they've all run. */
  run(actions) {
    return new Promise((resolve) => {
      this.queue.push(...actions, Act.call(resolve));
    });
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

    this.pelvis.position.set(0, p.py + (this.walking ? Math.abs(Math.cos(this.walkPhase)) * 0.05 : 0), p.pz);
    this.spine.rotation.x = p.lean;
    this.head.rotation.x = p.headX;
    this.head.rotation.y = seated ? Math.sin(t * 0.3 + this.phase) * 0.15 : 0;
    this.legs.forEach(({ hip, knee }, i) => {
      const dir = i ? -1 : 1;
      hip.rotation.x = p.hip + swing * 0.55 * dir;
      knee.rotation.x = p.knee + (this.walking ? Math.max(0, -swing * dir) * 0.8 : 0);
    });
    this.arms.forEach(({ s, sh, elbow }, i) => {
      const typing = seated && this.typing ? Math.max(0, Math.sin(t * this.typeSpeed + this.phase + i * 1.7)) * 0.08 : 0;
      const gesture = this.target === POSES.present && i === 1 ? Math.sin(t * 1.3) * 0.35 - 0.2 : 0;
      sh.rotation.x = p.shX + (this.walking ? -swing * 0.45 * (i ? -1 : 1) : 0) + gesture;
      sh.rotation.y = -s * p.shY;
      elbow.rotation.x = p.el - typing;
    });
    const top = p.py + 1.95;
    this.tag.position.y = top + 0.15;
    this.bubble.position.y = top + 0.75;
    if (this.meRing) this.meRing.material.opacity = 0.55 + Math.sin(t * 3) * 0.3;
  }
}
