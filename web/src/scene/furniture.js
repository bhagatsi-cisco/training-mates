import * as THREE from 'three';
import { std, mesh, TABLE_H, colorNum } from './util.js';

const GEO = {
  seat: new THREE.BoxGeometry(0.95, 0.14, 0.9),
  back: new THREE.BoxGeometry(0.92, 1.05, 0.12),
  pole: new THREE.CylinderGeometry(0.05, 0.05, 0.7, 8),
  chairLeg: new THREE.BoxGeometry(0.07, 0.05, 0.55),
  wheel: new THREE.SphereGeometry(0.055, 8, 6),
  lapBase: new THREE.BoxGeometry(0.78, 0.04, 0.52),
  lapKeys: new THREE.PlaneGeometry(0.66, 0.24),
  lapLid: new THREE.BoxGeometry(0.78, 0.5, 0.025),
  lapDisp: new THREE.PlaneGeometry(0.72, 0.45),
  lapLogo: new THREE.CircleGeometry(0.05, 20),
};

export function buildChair(color) {
  const g = new THREE.Group();
  const fabric = std(color, { roughness: 0.9 });
  const metal = std(0x2b2f36, { metalness: 0.8, roughness: 0.3 });
  g.add(mesh(GEO.seat, fabric, 0, 0.88, 0));
  const back = mesh(GEO.back, fabric, 0, 1.55, -0.48);
  back.rotation.x = -0.1;
  g.add(back);
  g.add(mesh(GEO.pole, metal, 0, 0.48, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5;
    const leg = mesh(GEO.chairLeg, metal, 0, 0.13, 0);
    leg.rotation.y = a;
    leg.translateZ(0.27);
    g.add(leg, mesh(GEO.wheel, metal, Math.sin(a) * 0.52, 0.055, Math.cos(a) * 0.52));
  }
  return g;
}

export const LID_OPEN = -0.25;
export const LID_CLOSED = 1.5;

/** Laptop whose screen faces local +z. `hinge.rotation.x` opens/closes the lid. */
export function buildLaptop(displayMat, shellColor = 0xb8bec9) {
  const shell = std(shellColor, { metalness: 0.7, roughness: 0.35 });
  const group = new THREE.Group();
  group.add(mesh(GEO.lapBase, shell, 0, 0.02, 0));
  const keys = mesh(GEO.lapKeys, std(0x1a1d24), 0, 0.041, 0.05, false);
  keys.rotation.x = -Math.PI / 2;
  group.add(keys);
  const hinge = new THREE.Group();
  hinge.position.set(0, 0.04, -0.25);
  hinge.rotation.x = LID_OPEN;
  const display = new THREE.Mesh(GEO.lapDisp, displayMat);
  display.position.set(0, 0.25, 0.014);
  const logo = new THREE.Mesh(GEO.lapLogo, new THREE.MeshBasicMaterial({ color: 0xe6f7ff }));
  logo.position.set(0, 0.27, -0.014);
  logo.rotation.y = Math.PI;
  hinge.add(mesh(GEO.lapLid, shell, 0, 0.25, 0), display, logo);
  group.add(hinge);
  return { group, hinge, display };
}

export function podLayout(pod) {
  const tableR = Math.max(3.4, Math.min(pod.capacity, 12) * 0.34);
  const chairR = Math.max(tableR + 0.75, pod.capacity * 0.151);
  return { tableR, chairR, laptopInset: 1.2, offset: pod.id * 0.35 };
}

/** Round table, glowing rim, rug and floating AI hologram. Returns { group, holo }. */
export function buildPodTable(pod) {
  const { tableR, chairR } = podLayout(pod);
  const color = colorNum(pod.color);
  const g = new THREE.Group();
  g.position.set(pod.x, 0, pod.z);

  const rug = mesh(new THREE.CircleGeometry(chairR + 1.25, 64), std(0x232a3b, { roughness: 1 }), 0, 0.01, 0, false);
  rug.rotation.x = -Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(chairR + 1.15, chairR + 1.27, 96), new THREE.MeshBasicMaterial({ color }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  g.add(rug, ring);

  g.add(mesh(new THREE.CylinderGeometry(tableR, tableR, 0.1, 64), std(0xd8cfc4, { roughness: 0.45 }), 0, TABLE_H - 0.05, 0));
  const edge = new THREE.Mesh(new THREE.TorusGeometry(tableR, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color }));
  edge.rotation.x = Math.PI / 2;
  edge.position.y = TABLE_H - 0.05;
  g.add(edge);
  const metal = std(0x2b2f36, { metalness: 0.8, roughness: 0.3 });
  g.add(mesh(new THREE.CylinderGeometry(0.25, 0.35, TABLE_H - 0.1, 20), metal, 0, (TABLE_H - 0.1) / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(1, 1.1, 0.08, 32), metal, 0, 0.04, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.1, 24), std(0x111827, { metalness: 0.6 }), 0, TABLE_H + 0.05, 0));

  const holo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 1), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.9 }));
  holo.position.y = TABLE_H + 1.05;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.08, 0.9, 24, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  beam.position.y = TABLE_H + 0.55;
  g.add(holo, beam);

  const light = new THREE.PointLight(0xfff1dc, 18, 11, 1.6);
  light.position.set(0, 6.5, 0);
  g.add(light);
  return { group: g, holo };
}

const markerRingGeo = new THREE.RingGeometry(0.42, 0.55, 40);
const markerBeamGeo = new THREE.CylinderGeometry(0.5, 0.5, 2.4, 24, 1, true);
const hitGeo = new THREE.CylinderGeometry(0.6, 0.6, 2.4, 12);
const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });

/** Glowing "free seat" marker + invisible pick target. `ghost` = empty slot where a chair can be carried. */
export function buildSeatMarker(color, { ghost = false } = {}) {
  const g = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: ghost ? 0xe2e8f0 : color, transparent: true, opacity: ghost ? 0.35 : 0.9 });
  const ring = new THREE.Mesh(markerRingGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  const beam = new THREE.Mesh(markerBeamGeo, new THREE.MeshBasicMaterial({
    color: ghost ? 0xe2e8f0 : color, transparent: true, opacity: ghost ? 0.04 : 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  beam.position.y = 1.2;
  const hit = new THREE.Mesh(hitGeo, hitMat);
  hit.position.y = 1.2;
  g.add(ring, beam, hit);
  return { group: g, ring, beam, hit, baseOpacity: ghost ? 0.04 : 0.1 };
}

export { hitMat };
