import * as THREE from 'three';
import { makeCanvas, ROOM } from './util.js';

/**
 * Real view of Manhattan from a high floor: a licensed photograph wrapped on a distant panorama
 * with its horizon at eye level. It is a still photo, not a live feed.
 */
export const CITY = {
  glassZ: -ROOM.d / 2,
  radius: 1500,
  eyeY: 3,
  // Measured from the photo: the horizon is 33% from the top; it spans about 100 x 62 degrees.
  horizonFromTop: 0.33,
  photoWidthDeg: 100,
  photoHeightDeg: 62,
};
// Kept for callers/tests that place things relative to the backdrop.
CITY.backdrop = { x: 0, y: CITY.eyeY, z: -CITY.radius, width: CITY.radius * THREE.MathUtils.degToRad(CITY.photoWidthDeg) };

const deg = THREE.MathUtils.degToRad;

/** Sky dome whose colours continue the photo's sky (deep blue above, haze at the horizon). */
function skyTexture() {
  const { ctx, tex } = makeCanvas(16, 512);
  const gradient = ctx.createLinearGradient(0, 0, 0, 512);
  const stop = (elevation) => (90 - elevation) / 180;
  gradient.addColorStop(0, '#1a66bd');
  gradient.addColorStop(stop(20.5), '#2c9ff1');
  gradient.addColorStop(stop(8), '#a9d0f3');
  gradient.addColorStop(stop(0), '#dde3e8');
  gradient.addColorStop(stop(-8), '#7d858f');
  gradient.addColorStop(1, '#4f545b');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 16, 512);
  return tex;
}

export function buildCity(scene) {
  const city = new THREE.Group();
  city.name = 'city';
  city.position.set(0, CITY.eyeY, 0);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(CITY.radius * 1.15, 48, 24),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  sky.renderOrder = -2;
  city.add(sky);

  const photo = new THREE.TextureLoader().load(new URL('./nyc-skyline.jpg', import.meta.url).href);
  photo.colorSpace = THREE.SRGBColorSpace;
  photo.anisotropy = 8;
  photo.wrapS = photo.wrapT = THREE.MirroredRepeatWrapping;

  // Half-sphere facing the rear window (-z), from the photo's top edge down to 75 degrees below eye level.
  // Sideways and below, the photo continues mirrored so standing at the glass never reveals a border.
  const phiLength = Math.PI;
  const topDeg = CITY.horizonFromTop * CITY.photoHeightDeg;
  const photoBottom = topDeg - CITY.photoHeightDeg;
  const sphereTop = topDeg;
  const sphereBottom = -75;
  const span = sphereTop - sphereBottom;
  // The top few degrees of photo sky fade into the matching sky dome, hiding the edge.
  const fade = makeCanvas(4, 256);
  const fadeGradient = fade.ctx.createLinearGradient(0, 0, 0, 256);
  fadeGradient.addColorStop(0, '#000');
  fadeGradient.addColorStop(7 / span, '#fff');
  fade.ctx.fillStyle = fadeGradient;
  fade.ctx.fillRect(0, 0, 4, 256);
  fade.tex.colorSpace = THREE.NoColorSpace;
  const panorama = new THREE.Mesh(new THREE.SphereGeometry(CITY.radius, 96, 64, Math.PI, phiLength, deg(90 - sphereTop), deg(span)),
    new THREE.MeshBasicMaterial({ map: photo, alphaMap: fade.tex, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  // Horizontal: centre the photo on -z and flip it (the inside of a sphere is seen mirrored).
  const widthShare = CITY.photoWidthDeg / 180;
  photo.repeat.x = -1 / widthShare;
  photo.offset.x = 0.5 + 0.5 / widthShare;
  // Vertical: sphere v runs 0..1 from bottom to top; map so the photo's horizon sits at eye level.
  photo.repeat.y = span / CITY.photoHeightDeg;
  photo.offset.y = (sphereBottom - photoBottom) / CITY.photoHeightDeg;
  panorama.renderOrder = -1;
  city.add(panorama);

  scene.add(city);
  return { group: city, panorama, update() {} };
}

/** Floor-to-ceiling window frame on the rear wall so the glass reads as a real curtain wall. */
export function buildWindowFrame(scene) {
  const frame = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.4, metalness: 0.7 });
  const zz = CITY.glassZ + 0.05;
  for (let i = 0; i <= 10; i++) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, ROOM.h, 0.14), metal);
    mullion.position.set(-ROOM.w / 2 + (ROOM.w / 10) * i, ROOM.h / 2, zz);
    frame.add(mullion);
  }
  [0.08, 8.4, ROOM.h - 0.08].forEach((height) => {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(ROOM.w, height === 8.4 ? 0.06 : 0.16, 0.16), metal);
    rail.position.set(0, height, zz);
    frame.add(rail);
  });
  scene.add(frame);
  return frame;
}
