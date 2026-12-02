import * as THREE from 'three';

export const V3 = THREE.Vector3;
export const TABLE_H = 1.5;
export const ROOM = { w: 40, d: 32, h: 9 };

export const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xa86f45];
export const HAIR = [0x1b1b1b, 0x3b2716, 0x6a4e2e, 0x9a7b4f, 0x2a2a2a, 0xb5651d, 0x6b7280];
export const SHIRT = [0x1f4e79, 0xf5f5f5, 0x2e7d32, 0x37474f, 0x6a1b9a, 0xb71c1c, 0x0277bd, 0x455a64, 0xf9a825, 0x263238, 0x00838f];
export const HAIR_STYLES = ['Short', 'Long', 'Bun'];

export const hex = (c) => '#' + c.toString(16).padStart(6, '0');
export const colorNum = (css) => parseInt(css.replace('#', ''), 16);

const matCache = new Map();
export function std(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05, ...opts }));
  }
  return matCache.get(key);
}

export function mesh(geo, mat, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { c, ctx, tex };
}

export function wrapText(ctx, text, x, y, maxW, lh) {
  let line = '';
  for (const word of text.split(' ')) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = word;
      y += lh;
    } else line = test;
  }
  ctx.fillText(line, x, y);
  return y + lh;
}

// Deterministic pseudo-random for decorative variety.
let seed = 1337;
export const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
export const pick = (arr) => arr[Math.floor(rand() * arr.length)];

export function dampAngle(current, target, k) {
  let d = target - current;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return current + d * k;
}
