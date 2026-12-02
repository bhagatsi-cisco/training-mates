import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { PY_API, TS_REACT, PY_ML, YAML_CI, AGENT, TERMINAL, SLIDES, FEED } from './content.js';

// Deterministic random so the class looks the same on every load.
let seed = 1337;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const V3 = THREE.Vector3;

const ROOM = { w: 40, d: 32, h: 9 };
const TABLE_H = 1.5;

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(window.innerWidth, window.innerHeight);
labelRenderer.domElement.className = 'label-layer';
document.body.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1020);
scene.fog = new THREE.Fog(0x0b1020, 60, 120);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 300);
camera.position.set(0, 24, 34);

const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 1.5, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.8;
controls.maxPolarAngle = Math.PI / 2.05;
controls.minDistance = 4;
controls.maxDistance = 70;

// ---------------------------------------------------------------- lights
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x30364a, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(12, 28, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 80 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);

// ---------------------------------------------------------------- helpers
const matCache = new Map();
function std(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.05, ...opts }));
  }
  return matCache.get(key);
}

function mesh(geo, mat, x = 0, y = 0, z = 0, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

function limb(a, b, r, mat) {
  const dir = new V3().subVectors(b, a);
  const m = mesh(new THREE.CylinderGeometry(r, r * 0.92, dir.length(), 10), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new V3(0, 1, 0), dir.normalize());
  return m;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return { c, ctx, tex };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function wrapText(ctx, text, x, y, maxW, lh) {
  let line = '';
  for (const word of text.split(' ')) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = word;
      y += lh;
    } else line = test;
  }
  ctx.fillText(line, x, y);
  return y + lh;
}

// ---------------------------------------------------------------- syntax highlighting
const KW_CTRL = new Set('return import from if else elif for in while try except raise with as await async yield not and or export'.split(' '));
const KW = new Set('def class const let function new public private interface type lambda None True False self this on jobs steps uses run name with needs'.split(' '));
const TOKEN_RE = /(#.*$|\/\/.*$|"[^"]*"?|'[^']*'?|`[^`]*`?|\b\d+(?:\.\d+)?\b|@\w+|\b\w+\b|\s+|.)/g;

function highlight(line) {
  const out = [];
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(line))) {
    const t = m[0];
    let c = '#d4d4d4';
    if (t.startsWith('#') || t.startsWith('//')) c = '#6a9955';
    else if (/^["'`]/.test(t)) c = '#ce9178';
    else if (/^\d/.test(t)) c = '#b5cea8';
    else if (t[0] === '@') c = '#dcdcaa';
    else if (KW_CTRL.has(t)) c = '#c586c0';
    else if (KW.has(t)) c = '#569cd6';
    else if (/^[A-Z]\w*$/.test(t)) c = '#4ec9b0';
    else if (/^\w+$/.test(t)) c = line[TOKEN_RE.lastIndex] === '(' ? '#dcdcaa' : '#9cdcfe';
    out.push([t, c]);
  }
  return out;
}

function termColor(line) {
  if (line.startsWith('$')) return [['$ ', '#4ade80'], [line.slice(2), '#e5e7eb']];
  if (/passed|Success|Started|"ok"/.test(line)) return [[line, '#4ade80']];
  if (/FAILED|error/i.test(line)) return [[line, '#f87171']];
  if (/WARN/.test(line)) return [[line, '#fbbf24']];
  if (line.startsWith(' ') || line.startsWith('[')) return [[line, '#93c5fd']];
  return [[line, '#d1d5db']];
}

// ---------------------------------------------------------------- animated screens
class CodeScreen {
  constructor({ w = 320, h = 200, font = 11, source, title, terminal = false, speed = 2 }) {
    Object.assign(this, makeCanvas(w, h), { w, h, font, source, title, terminal, speed });
    this.lineH = Math.round(font * 1.45);
    this.top = Math.round(font * 2.3);
    this.maxLines = Math.floor((h - this.top - 4) / this.lineH);
    this.srcIdx = Math.floor(rand() * source.length);
    this.firstNo = this.srcIdx + 1;
    this.charIdx = 0;
    this.blink = 0;
    this.lines = [];
    this.mono = `${font}px Menlo, Consolas, "Courier New", monospace`;
    this.ctx.font = this.mono;
    this.cw = this.ctx.measureText('M').width;
    for (let i = 0; i < this.maxLines - 3; i++) this.advanceLine();
    this.draw();
  }

  advanceLine() {
    this.lines.push(this.source[this.srcIdx]);
    this.srcIdx = (this.srcIdx + 1) % this.source.length;
    this.charIdx = 0;
    if (this.lines.length > this.maxLines - 1) {
      this.lines.shift();
      this.firstNo++;
    }
  }

  step() {
    const target = this.source[this.srcIdx];
    if (this.terminal) {
      if (rand() < 0.35) this.advanceLine();
    } else {
      this.charIdx += this.speed + Math.floor(rand() * 2);
      if (this.charIdx >= target.length) this.advanceLine();
    }
    this.draw();
  }

  draw() {
    const { ctx, w, h, font, lineH, top, cw } = this;
    ctx.fillStyle = this.terminal ? '#0b0f16' : '#1e1e1e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#2d2d30';
    ctx.fillRect(0, 0, w, top - 6);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(font + i * font * 1.1, (top - 6) / 2, font * 0.35, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = '#cfcfcf';
    ctx.font = `${Math.round(font * 0.9)}px -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.title, font * 4.4, (top - 6) / 2);
    ctx.textBaseline = 'alphabetic';
    ctx.font = this.mono;

    const typed = this.terminal ? null : this.source[this.srcIdx].slice(0, this.charIdx);
    const all = typed === null ? this.lines : [...this.lines, typed];
    const gutter = this.terminal ? font * 0.6 : cw * 4.2;

    all.forEach((line, i) => {
      const y = top + i * lineH + font;
      if (!this.terminal) {
        ctx.fillStyle = '#5a5a5a';
        ctx.textAlign = 'right';
        ctx.fillText(String(this.firstNo + i), gutter - cw, y);
        ctx.textAlign = 'left';
      }
      let x = gutter;
      for (const [t, c] of this.terminal ? termColor(line) : highlight(line)) {
        ctx.fillStyle = c;
        ctx.fillText(t, x, y);
        x += t.length * cw;
      }
      if (i === all.length - 1 && !this.terminal) {
        // AI "ghost text" completion for the rest of the line
        const ghost = this.source[this.srcIdx].slice(this.charIdx);
        ctx.fillStyle = 'rgba(160,160,160,0.45)';
        ctx.fillText(ghost, x, y);
        if ((this.blink++ >> 2) % 2 === 0) {
          ctx.fillStyle = '#aeafad';
          ctx.fillRect(x, y - font * 0.85, Math.max(1.5, font * 0.1), font * 1.05);
        }
      }
    });
    if (this.terminal && (this.blink++ >> 2) % 2 === 0) {
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(gutter, top + all.length * lineH + 2, cw, font);
    }
    this.tex.needsUpdate = true;
  }
}

class SlideScreen {
  constructor() {
    Object.assign(this, makeCanvas(1024, 580));
    this.duration = 9;
  }

  draw(t) {
    const { ctx } = this;
    const idx = Math.floor(t / this.duration) % SLIDES.length;
    const s = SLIDES[idx];
    const p = (t % this.duration) / this.duration;
    const g = ctx.createLinearGradient(0, 0, 1024, 580);
    g.addColorStop(0, '#0b1224');
    g.addColorStop(1, '#16224a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 580);
    ctx.strokeStyle = 'rgba(120,160,255,0.06)';
    for (let x = 0; x < 1024; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 580); ctx.stroke(); }
    for (let y = 0; y < 580; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke(); }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#22d3ee';
    ctx.font = 'bold 20px -apple-system, Segoe UI, sans-serif';
    ctx.fillText(s.kicker, 60, 80);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px -apple-system, Segoe UI, sans-serif';
    let y = wrapText(ctx, s.title, 60, 136, 560, 54);
    ctx.font = '24px -apple-system, Segoe UI, sans-serif';
    s.bullets.forEach((b, i) => {
      const appear = Math.min(1, Math.max(0, p * 8 - i * 0.6));
      ctx.globalAlpha = appear;
      ctx.fillStyle = '#34d399';
      ctx.fillText('\u2713', 64, y + 26 + i * 50);
      ctx.fillStyle = '#dbe4ff';
      ctx.fillText(b, 100, y + 26 + i * 50);
    });
    ctx.globalAlpha = 1;

    // Animated neural network illustration
    const layers = [3, 5, 5, 2];
    const nodes = layers.map((n, li) =>
      Array.from({ length: n }, (_, ni) => [700 + li * 90, 290 + (ni - (n - 1) / 2) * 62]));
    for (let li = 0; li < nodes.length - 1; li++) {
      for (const [ax, ay] of nodes[li]) {
        for (const [bx, by] of nodes[li + 1]) {
          const pulse = (Math.sin(t * 3 - li * 1.2 + ay * 0.02 + by * 0.03) + 1) / 2;
          ctx.strokeStyle = `rgba(34,211,238,${0.08 + pulse * 0.35})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
        }
      }
    }
    nodes.flat().forEach(([x, yy], i) => {
      const pulse = (Math.sin(t * 2.5 + i) + 1) / 2;
      ctx.fillStyle = `rgba(129,140,248,${0.6 + pulse * 0.4})`;
      ctx.beginPath(); ctx.arc(x, yy, 11 + pulse * 3, 0, Math.PI * 2); ctx.fill();
    });

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, 548, 1024, 32);
    ctx.fillStyle = '#8c9bc0';
    ctx.font = '16px -apple-system, Segoe UI, sans-serif';
    ctx.fillText('Nexus AI Academy  \u00b7  Enterprise Engineering Bootcamp', 24, 570);
    ctx.textAlign = 'right';
    ctx.fillText(`${idx + 1} / ${SLIDES.length}`, 1000, 570);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(0, 544, 1024 * p, 4);
    this.tex.needsUpdate = true;
  }
}

const stats = { commits: 1284, pass: 97.4, ai: 862, builds: 142, throughput: Array.from({ length: 40 }, () => 40 + rand() * 30) };

class DashboardScreen {
  constructor(pods) {
    Object.assign(this, makeCanvas(1024, 580));
    this.pods = pods;
  }

  draw(t) {
    const { ctx } = this;
    ctx.fillStyle = '#0a0f1e';
    ctx.fillRect(0, 0, 1024, 580);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px -apple-system, Segoe UI, sans-serif';
    ctx.fillText('Live Cohort Dashboard', 40, 58);
    ctx.fillStyle = Math.sin(t * 4) > 0 ? '#ef4444' : '#7f1d1d';
    ctx.beginPath(); ctx.arc(395, 48, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 16px -apple-system, Segoe UI, sans-serif';
    ctx.fillText('LIVE', 410, 54);

    const kpis = [
      ['Engineers online', '36', '#22d3ee'],
      ['Commits today', stats.commits.toLocaleString(), '#818cf8'],
      ['Tests passing', stats.pass.toFixed(1) + '%', '#34d399'],
      ['AI suggestions', stats.ai.toLocaleString(), '#f472b6'],
    ];
    kpis.forEach(([label, val, c], i) => {
      const x = 40 + i * 240;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      roundRect(ctx, x, 86, 220, 100, 14); ctx.fill();
      ctx.fillStyle = c; ctx.fillRect(x, 86, 4, 100);
      ctx.fillStyle = '#8c9bc0'; ctx.font = '16px -apple-system, Segoe UI, sans-serif';
      ctx.fillText(label, x + 20, 118);
      ctx.fillStyle = '#ffffff'; ctx.font = 'bold 38px -apple-system, Segoe UI, sans-serif';
      ctx.fillText(val, x + 20, 166);
    });

    ctx.fillStyle = '#cbd5ff'; ctx.font = '18px -apple-system, Segoe UI, sans-serif';
    ctx.fillText('Lab progress by pod', 40, 230);
    this.pods.forEach((pod, i) => {
      const y = 254 + i * 56;
      ctx.fillStyle = '#8c9bc0'; ctx.font = '15px -apple-system, Segoe UI, sans-serif';
      ctx.fillText(pod.name, 40, y + 18);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      roundRect(ctx, 150, y + 2, 300, 22, 11); ctx.fill();
      ctx.fillStyle = hex(pod.color);
      roundRect(ctx, 150, y + 2, 300 * pod.progress, 22, 11); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(Math.round(pod.progress * 100) + '%', 460, y + 19);
    });

    ctx.fillStyle = '#cbd5ff'; ctx.font = '18px -apple-system, Segoe UI, sans-serif';
    ctx.fillText('Build throughput (per min)', 540, 230);
    const cx = 540, cy = 250, cw = 444, ch = 290;
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    roundRect(ctx, cx, cy, cw, ch, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(cx, cy + (ch / 5) * i); ctx.lineTo(cx + cw, cy + (ch / 5) * i); ctx.stroke(); }
    const pts = stats.throughput.map((v, i) => [cx + (i / (stats.throughput.length - 1)) * cw, cy + ch - (v / 100) * ch]);
    const grad = ctx.createLinearGradient(0, cy, 0, cy + ch);
    grad.addColorStop(0, 'rgba(34,211,238,0.35)');
    grad.addColorStop(1, 'rgba(34,211,238,0)');
    ctx.beginPath();
    ctx.moveTo(pts[0][0], cy + ch);
    pts.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.lineTo(pts.at(-1)[0], cy + ch);
    ctx.fillStyle = grad; ctx.fill();
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 3; ctx.stroke(); ctx.lineWidth = 1;
    this.tex.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- shared geometry
const GEO = {
  thigh: new THREE.BoxGeometry(0.28, 0.26, 0.85),
  shin: new THREE.BoxGeometry(0.24, 0.95, 0.26),
  shoe: new THREE.BoxGeometry(0.26, 0.14, 0.42),
  hips: new THREE.BoxGeometry(0.74, 0.3, 0.5),
  torso: new THREE.CapsuleGeometry(0.36, 0.55, 6, 16),
  torsoStand: new THREE.CapsuleGeometry(0.38, 0.6, 6, 16),
  leg: new THREE.BoxGeometry(0.27, 1.75, 0.3),
  neck: new THREE.CylinderGeometry(0.1, 0.11, 0.24, 12),
  head: new THREE.SphereGeometry(0.27, 24, 18),
  hair: new THREE.SphereGeometry(0.285, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
  longHair: new THREE.BoxGeometry(0.5, 0.5, 0.16),
  eye: new THREE.SphereGeometry(0.03, 8, 6),
  lens: new THREE.TorusGeometry(0.065, 0.012, 6, 18),
  hand: new THREE.BoxGeometry(0.13, 0.06, 0.2),
  joint: new THREE.SphereGeometry(0.095, 12, 10),
  headband: new THREE.TorusGeometry(0.3, 0.03, 8, 24, Math.PI),
  earCup: new THREE.CylinderGeometry(0.1, 0.1, 0.08, 16),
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
  mug: new THREE.CylinderGeometry(0.07, 0.06, 0.16, 14),
};

const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xa86f45];
const HAIR = [0x1b1b1b, 0x3b2716, 0x6a4e2e, 0x9a7b4f, 0x2a2a2a, 0xb5651d, 0x111111];
const SHIRT = [0x1f4e79, 0xf5f5f5, 0x2e7d32, 0x37474f, 0x6a1b9a, 0xb71c1c, 0x0277bd, 0x455a64, 0xf9a825, 0x263238, 0x00838f];
const PANTS = [0x1c2331, 0x263238, 0x3e2723, 0x212121, 0x34495e];

// ---------------------------------------------------------------- builders
function buildChair(color) {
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

const dispMats = new Map();
function buildLaptop(tex, shellColor = 0xb8bec9) {
  if (!dispMats.has(tex)) dispMats.set(tex, new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  const shell = std(shellColor, { metalness: 0.7, roughness: 0.35 });
  const g = new THREE.Group();
  g.add(mesh(GEO.lapBase, shell, 0, 0.02, 0));
  const keys = mesh(GEO.lapKeys, std(0x1a1d24), 0, 0.041, 0.05, false);
  keys.rotation.x = -Math.PI / 2;
  g.add(keys);
  const hinge = new THREE.Group();
  hinge.position.set(0, 0.04, -0.25);
  hinge.rotation.x = -0.25;
  const disp = new THREE.Mesh(GEO.lapDisp, dispMats.get(tex));
  disp.position.set(0, 0.25, 0.014);
  const logo = new THREE.Mesh(GEO.lapLogo, new THREE.MeshBasicMaterial({ color: 0xe6f7ff }));
  logo.position.set(0, 0.27, -0.014);
  logo.rotation.y = Math.PI;
  hinge.add(mesh(GEO.lapLid, shell, 0, 0.25, 0), disp, logo);
  g.add(hinge);
  return g;
}

function buildHead(skin, hairColor) {
  const head = new THREE.Group();
  head.add(mesh(GEO.head, skin));
  const hair = std(hairColor, { roughness: 0.9 });
  head.add(mesh(GEO.hair, hair, 0, 0.035, -0.03));
  if (rand() > 0.6) head.add(mesh(GEO.longHair, hair, 0, -0.2, -0.17));
  const eyeMat = std(0x111111);
  head.add(mesh(GEO.eye, eyeMat, -0.09, 0.02, 0.245, false), mesh(GEO.eye, eyeMat, 0.09, 0.02, 0.245, false));
  if (rand() > 0.7) {
    const frame = std(0x111111, { metalness: 0.5 });
    head.add(mesh(GEO.lens, frame, -0.1, 0.02, 0.27, false), mesh(GEO.lens, frame, 0.1, 0.02, 0.27, false));
  }
  if (rand() > 0.8) {
    const hp = std(0x22252b, { metalness: 0.4, roughness: 0.4 });
    const band = mesh(GEO.headband, hp, 0, 0.02, 0);
    band.rotation.y = Math.PI / 2;
    head.add(band);
    [-1, 1].forEach((s) => {
      const cup = mesh(GEO.earCup, hp, s * 0.29, 0, 0);
      cup.rotation.z = Math.PI / 2;
      head.add(cup);
    });
  }
  return head;
}

function buildSeatedPerson() {
  const skin = std(pick(SKIN), { roughness: 0.6 });
  const shirt = std(pick(SHIRT), { roughness: 0.85 });
  const pants = std(pick(PANTS));
  const shoe = std(0x111111);
  const g = new THREE.Group();
  [-1, 1].forEach((s) => {
    g.add(mesh(GEO.thigh, pants, s * 0.17, 1.08, 0.32));
    g.add(mesh(GEO.shin, pants, s * 0.17, 0.55, 0.72));
    g.add(mesh(GEO.shoe, shoe, s * 0.17, 0.07, 0.82));
  });
  g.add(mesh(GEO.hips, pants, 0, 1.1, -0.05));
  const torso = mesh(GEO.torso, shirt, 0, 1.72, -0.08);
  torso.scale.z = 0.62;
  torso.rotation.x = 0.12;
  g.add(torso, mesh(GEO.neck, skin, 0, 2.27, 0));

  const head = buildHead(skin, pick(HAIR));
  head.position.set(0, 2.52, 0.04);
  head.rotation.x = 0.18;
  g.add(head);

  const hands = [];
  const sleeve = rand() > 0.5 ? shirt : skin;
  [-1, 1].forEach((s) => {
    const sh = new V3(s * 0.42, 2.0, -0.05);
    const el = new V3(s * 0.4, 1.62, 0.38);
    const wr = new V3(s * 0.17, 1.6, 1.02);
    g.add(mesh(GEO.joint, shirt, sh.x, sh.y, sh.z), limb(sh, el, 0.09, shirt), limb(el, wr, 0.075, sleeve));
    const hand = mesh(GEO.hand, skin, wr.x, 1.6, wr.z + 0.07);
    g.add(hand);
    hands.push(hand);
  });
  return { group: g, hands, head, phase: rand() * 10, speed: 14 + rand() * 8, look: rand() * 10 };
}

function buildStandingPerson() {
  const skin = std(SKIN[1], { roughness: 0.6 });
  const blazer = std(0x1e293b, { roughness: 0.7 });
  const pants = std(0x111827);
  const g = new THREE.Group();
  [-1, 1].forEach((s) => {
    g.add(mesh(GEO.leg, pants, s * 0.17, 0.93, 0));
    g.add(mesh(GEO.shoe, std(0x0a0a0a), s * 0.17, 0.07, 0.07));
  });
  g.add(mesh(GEO.hips, pants, 0, 1.9, 0));
  const torso = mesh(GEO.torsoStand, blazer, 0, 2.62, 0);
  torso.scale.z = 0.6;
  g.add(torso);
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.55, 0.02), std(0xf8fafc), 0, 2.95, 0.235, false));
  g.add(mesh(new THREE.BoxGeometry(0.07, 0.45, 0.02), std(0x22d3ee), 0, 2.9, 0.25, false));
  g.add(mesh(GEO.neck, skin, 0, 3.24, 0));
  const head = buildHead(skin, 0x2a2a2a);
  head.position.set(0, 3.5, 0.02);
  g.add(head);

  const ls = new V3(-0.45, 2.95, 0), le = new V3(-0.5, 2.38, 0.18), lw = new V3(-0.3, 2.1, 0.72);
  g.add(mesh(GEO.joint, blazer, ls.x, ls.y, ls.z), limb(ls, le, 0.1, blazer), limb(le, lw, 0.085, blazer), mesh(GEO.hand, skin, lw.x, lw.y, lw.z + 0.08));

  const arm = new THREE.Group();
  arm.position.set(0.45, 2.95, 0);
  const e = new V3(0.06, -0.55, 0.12), w = new V3(0.02, -0.7, 0.62);
  arm.add(mesh(GEO.joint, blazer), limb(new V3(), e, 0.1, blazer), limb(e, w, 0.085, blazer), mesh(GEO.hand, skin, w.x, w.y, w.z + 0.08));
  g.add(arm);
  return { group: g, head, arm };
}

// ---------------------------------------------------------------- room
function makeFloorTexture() {
  const { ctx, tex } = makeCanvas(512, 512);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const v = 52 + ((i + j) % 2) * 5;
      ctx.fillStyle = `rgb(${v - 6},${v},${v + 14})`;
      ctx.fillRect(i * 128, j * 128, 128, 128);
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      for (let k = 0; k < 128; k += 6) {
        ctx.beginPath();
        if ((i + j) % 2) { ctx.moveTo(i * 128 + k, j * 128); ctx.lineTo(i * 128 + k, j * 128 + 128); }
        else { ctx.moveTo(i * 128, j * 128 + k); ctx.lineTo(i * 128 + 128, j * 128 + k); }
        ctx.stroke();
      }
    }
  }
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 4);
  return tex;
}

function makeCityTexture() {
  const { ctx, tex } = makeCanvas(512, 340);
  const sky = ctx.createLinearGradient(0, 0, 0, 340);
  sky.addColorStop(0, '#0b1b3f');
  sky.addColorStop(1, '#5b3a7a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 340);
  for (let x = 0; x < 512;) {
    const bw = 30 + rand() * 50, bh = 80 + rand() * 200;
    ctx.fillStyle = `rgb(${12 + rand() * 15},${16 + rand() * 15},${32 + rand() * 20})`;
    ctx.fillRect(x, 340 - bh, bw, bh);
    for (let wy = 340 - bh + 8; wy < 330; wy += 12) {
      for (let wx = x + 5; wx < x + bw - 6; wx += 9) {
        if (rand() > 0.55) { ctx.fillStyle = rand() > 0.3 ? '#ffd27a' : '#9fd8ff'; ctx.fillRect(wx, wy, 4, 6); }
      }
    }
    x += bw + 4;
  }
  ctx.strokeStyle = '#c9d1e0';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 330);
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(256, 0); ctx.lineTo(256, 340); ctx.stroke();
  return tex;
}

function makeWhiteboardTexture() {
  const { ctx, tex } = makeCanvas(768, 384);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 768, 384);
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 12; ctx.strokeRect(0, 0, 768, 384);
  ctx.font = 'bold 30px "Comic Sans MS", "Marker Felt", sans-serif';
  ctx.fillStyle = '#1d4ed8';
  ctx.fillText('System Design: NetPulse', 30, 52);
  const boxes = [['Client', 40, 140, '#16a34a'], ['API Gateway', 220, 140, '#dc2626'], ['Device Svc', 460, 80, '#1d4ed8'], ['Event Svc', 460, 220, '#1d4ed8'], ['Postgres', 640, 150, '#7c3aed']];
  ctx.lineWidth = 4;
  ctx.font = '22px "Comic Sans MS", "Marker Felt", sans-serif';
  boxes.forEach(([t, x, y, c]) => {
    ctx.strokeStyle = c; ctx.strokeRect(x, y, t.length * 12 + 24, 56);
    ctx.fillStyle = c; ctx.fillText(t, x + 12, y + 36);
  });
  ctx.strokeStyle = '#334155';
  [[150, 168, 220, 168], [380, 160, 460, 110], [380, 176, 460, 248], [600, 110, 640, 170], [590, 248, 640, 190]].forEach(([a, b, c, d]) => {
    ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
  });
  ctx.fillStyle = '#dc2626';
  ctx.fillText('p95 < 200ms  |  99.9% SLO', 40, 350);
  return tex;
}

function makeBannerTexture(title, subtitle, w = 1024, h = 256) {
  const { ctx, tex } = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, '#22d3ee');
  g.addColorStop(1, '#818cf8');
  ctx.textAlign = 'center';
  ctx.fillStyle = g;
  ctx.font = `bold ${Math.round(h * 0.38)}px -apple-system, Segoe UI, sans-serif`;
  ctx.fillText(title, w / 2, h * 0.5);
  ctx.fillStyle = '#64748b';
  ctx.font = `${Math.round(h * 0.15)}px -apple-system, Segoe UI, sans-serif`;
  ctx.fillText(subtitle, w / 2, h * 0.8);
  return tex;
}

const frontDecor = new THREE.Group();
scene.add(frontDecor);

function buildRoom() {
  const floor = mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), new THREE.MeshStandardMaterial({ map: makeFloorTexture(), roughness: 0.9 }), 0, 0, 0, false);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Single-sided walls facing inward: the camera sees through any wall it is outside of.
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xdfe4ee, roughness: 0.92 });
  const frontMat = new THREE.MeshStandardMaterial({ color: 0x1a2236, roughness: 0.7 });
  [
    [0, -ROOM.d / 2, 0, ROOM.w, frontMat],
    [0, ROOM.d / 2, Math.PI, ROOM.w, wallMat],
    [-ROOM.w / 2, 0, Math.PI / 2, ROOM.d, wallMat],
    [ROOM.w / 2, 0, -Math.PI / 2, ROOM.d, wallMat],
  ].forEach(([x, z, ry, w, m]) => {
    const wall = mesh(new THREE.PlaneGeometry(w, ROOM.h), m, x, ROOM.h / 2, z, false);
    wall.rotation.y = ry;
    scene.add(wall);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.08), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
    strip.position.set(x * 0.999, ROOM.h - 0.25, z * 0.999);
    strip.rotation.y = ry;
    scene.add(strip);
  });

  const cityTex = makeCityTexture();
  [-9, 0, 9].forEach((z) => {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 4.3), new THREE.MeshBasicMaterial({ map: cityTex }));
    win.position.set(ROOM.w / 2 - 0.02, 4.6, z);
    win.rotation.y = -Math.PI / 2;
    scene.add(win);
  });

  const wb = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), new THREE.MeshStandardMaterial({ map: makeWhiteboardTexture(), roughness: 0.3 }));
  wb.position.set(-ROOM.w / 2 + 0.02, 4.4, 1);
  wb.rotation.y = Math.PI / 2;
  scene.add(wb);

  const door = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.2), std(0x5b4636, { roughness: 0.6 }));
  door.position.set(-ROOM.w / 2 + 0.02, 2.6, 11);
  door.rotation.y = Math.PI / 2;
  scene.add(door);

  const banner = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshBasicMaterial({ map: makeBannerTexture('NEXUS AI ACADEMY', 'Build. Ship. Scale. — Enterprise Engineering Program'), transparent: true }));
  banner.position.set(0, 5.6, ROOM.d / 2 - 0.03);
  banner.rotation.y = Math.PI;
  scene.add(banner);

  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => buildPlant(sx * (ROOM.w / 2 - 1.1), sz * (ROOM.d / 2 - 1.1)));
}

function buildPlant(x, z) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.add(mesh(new THREE.CylinderGeometry(0.5, 0.38, 1, 20), std(0xe5e7eb, { roughness: 0.4 }), 0, 0.5, 0));
  const leafGeo = new THREE.IcosahedronGeometry(0.5, 1);
  for (let i = 0; i < 9; i++) {
    const leaf = mesh(leafGeo, std(pick([0x2f7d32, 0x388e3c, 0x1b5e20, 0x43a047]), { roughness: 0.8, flatShading: true }),
      (rand() - 0.5) * 0.9, 1.3 + rand() * 1.3, (rand() - 0.5) * 0.9);
    leaf.scale.setScalar(0.6 + rand() * 0.6);
    g.add(leaf);
  }
  scene.add(g);
}

// ---------------------------------------------------------------- front: screens + instructor
const slideScreen = new SlideScreen();
const liveCode = new CodeScreen({ w: 1024, h: 580, font: 21, source: AGENT, title: 'agent.py — Live Demo (Instructor)', speed: 1 });

function buildScreen(x, tex) {
  const W = 10.4, H = 5.9, z = -ROOM.d / 2;
  frontDecor.add(mesh(new THREE.BoxGeometry(W + 0.4, H + 0.4, 0.3), std(0x07090f, { roughness: 0.35, metalness: 0.6 }), x, 5.2, z + 0.2));
  const disp = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  disp.position.set(x, 5.2, z + 0.36);
  frontDecor.add(disp);
  const glow = new THREE.PointLight(0x7fb2ff, 12, 12, 1.6);
  glow.position.set(x, 5, z + 2);
  frontDecor.add(glow);
}

let instructor;
function buildInstructorArea() {
  const desk = new THREE.Group();
  desk.position.set(0, 0, -11.2);
  scene.add(desk);
  const wood = std(0x3b2f2a, { roughness: 0.5 });
  const panel = std(0x1a2236, { roughness: 0.6 });
  desk.add(mesh(new THREE.BoxGeometry(6, 0.12, 1.4), wood, 0, 2.0, 0));
  desk.add(mesh(new THREE.BoxGeometry(6, 1.94, 0.08), panel, 0, 0.97, 0.66));
  desk.add(mesh(new THREE.BoxGeometry(0.08, 1.94, 1.4), panel, -2.96, 0.97, 0), mesh(new THREE.BoxGeometry(0.08, 1.94, 1.4), panel, 2.96, 0.97, 0));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: makeBannerTexture('LEAD INSTRUCTOR', 'Principal Engineer · AI Platform', 1024, 256), transparent: true }));
  sign.position.set(0, 1.25, 0.71);
  desk.add(sign);
  const led = new THREE.Mesh(new THREE.BoxGeometry(6, 0.04, 0.04), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
  led.position.set(0, 0.12, 0.72);
  desk.add(led);

  const instrScreen = new CodeScreen({ source: AGENT, title: 'agent.py', speed: 2 });
  laptopScreens.push(instrScreen);
  const lap = buildLaptop(instrScreen.tex, 0x334155);
  lap.position.set(0.4, 2.06, -0.3);
  lap.rotation.y = Math.PI;
  desk.add(lap);
  desk.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.45, 14), std(0x38bdf8, { transparent: true, opacity: 0.6, roughness: 0.1 }), -1.6, 2.28, -0.2));

  instructor = buildStandingPerson();
  instructor.group.position.set(0.7, 0, -12.75);
  scene.add(instructor.group);

  const label = makeLabel('Lead Instructor', 'Live demo · Agentic AI', 0xf472b6, () => flyTo(VIEWS.instructor));
  label.position.set(0.7, 4.6, -12.75);
  scene.add(label);
}

// ---------------------------------------------------------------- pods
const PODS = [
  { name: 'Pod Alpha', topic: 'FastAPI Microservices', pos: [-13, -6], color: 0x3b82f6, src: PY_API, file: 'devices.py', progress: 0.72 },
  { name: 'Pod Beta', topic: 'React + TypeScript UI', pos: [13, -6], color: 0xa855f7, src: TS_REACT, file: 'DeviceTable.tsx', progress: 0.64 },
  { name: 'Pod Gamma', topic: 'Data & ML Pipelines', pos: [-13, 9], color: 0x10b981, src: PY_ML, file: 'train.py', progress: 0.58 },
  { name: 'Pod Delta', topic: 'DevOps & CI/CD', pos: [13, 9], color: 0xf59e0b, src: YAML_CI, file: 'ci.yml', progress: 0.81 },
  { name: 'Pod Omega', topic: 'Agentic AI Systems', pos: [0, 2], color: 0x06b6d4, src: AGENT, file: 'agent.py', progress: 0.67 },
];

const laptopScreens = [];
const people = [];
const holograms = [];
const labels = [];

function makeLabel(title, sub, color, onClick) {
  const el = document.createElement('div');
  el.className = 'label';
  el.style.setProperty('--c', hex(color));
  const dot = document.createElement('span');
  dot.className = 'dot';
  const txt = document.createElement('div');
  const strong = document.createElement('strong');
  strong.textContent = title;
  const small = document.createElement('small');
  small.textContent = sub;
  txt.append(strong, small);
  el.append(dot, txt);
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  el.addEventListener('click', onClick);
  const obj = new CSS2DObject(el);
  labels.push(obj);
  return obj;
}

function buildPod(pod, idx) {
  const [cx, cz] = pod.pos;
  const g = new THREE.Group();
  g.position.set(cx, 0, cz);
  scene.add(g);

  const rug = mesh(new THREE.CircleGeometry(4.4, 64), std(0x232a3b, { roughness: 1 }), 0, 0.01, 0, false);
  rug.rotation.x = -Math.PI / 2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(4.3, 4.42, 96), new THREE.MeshBasicMaterial({ color: pod.color }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  g.add(rug, ring);

  const wood = std(0xd8cfc4, { roughness: 0.45 });
  g.add(mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.1, 64), wood, 0, TABLE_H - 0.05, 0));
  const edge = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.03, 8, 96), new THREE.MeshBasicMaterial({ color: pod.color }));
  edge.rotation.x = Math.PI / 2;
  edge.position.y = TABLE_H - 0.05;
  g.add(edge);
  const metal = std(0x2b2f36, { metalness: 0.8, roughness: 0.3 });
  g.add(mesh(new THREE.CylinderGeometry(0.25, 0.35, TABLE_H - 0.1, 20), metal, 0, (TABLE_H - 0.1) / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(1, 1.1, 0.08, 32), metal, 0, 0.04, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.1, 24), std(0x111827, { metalness: 0.6 }), 0, TABLE_H + 0.05, 0));

  // AI hologram floating above the table hub
  const holo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 1), new THREE.MeshBasicMaterial({ color: pod.color, wireframe: true, transparent: true, opacity: 0.9 }));
  holo.position.y = TABLE_H + 1.05;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.08, 0.9, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: pod.color, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  beam.position.y = TABLE_H + 0.55;
  g.add(holo, beam);
  holograms.push(holo);

  const light = new THREE.PointLight(0xfff1dc, 18, 11, 1.6);
  light.position.set(0, 6.5, 0);
  g.add(light);

  const screens = [
    new CodeScreen({ source: pod.src, title: pod.file, speed: 2 }),
    new CodeScreen({ source: pod.src, title: pod.file, speed: 3 }),
    new CodeScreen({ source: TERMINAL, title: 'zsh — ~/netpulse', terminal: true }),
  ];
  laptopScreens.push(...screens);

  const chairColor = [0x1f2937, 0x334155, 0x3f3f46][idx % 3];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + idx * 0.35;
    const sx = Math.cos(a) * 3.15, sz = Math.sin(a) * 3.15;
    const seat = new THREE.Group();
    seat.position.set(sx, 0, sz);
    seat.rotation.y = Math.atan2(-sx, -sz);
    seat.add(buildChair(chairColor));
    const person = buildSeatedPerson();
    seat.add(person.group);
    people.push(person);

    const lap = buildLaptop(screens[i % 3].tex, pick([0xb8bec9, 0x2b2f36, 0x9ca3af]));
    lap.position.set(0, TABLE_H, 1.28);
    lap.rotation.y = Math.PI;
    seat.add(lap);
    if (rand() > 0.5) seat.add(mesh(GEO.mug, std(pick([0xffffff, 0xef4444, 0x22d3ee, 0xfacc15])), 0.6, TABLE_H + 0.08, 1.05));
    g.add(seat);
  }

  const label = makeLabel(`${pod.name} · 7 engineers`, pod.topic, pod.color, () => flyToPod(pod));
  label.position.set(cx, 5, cz);
  scene.add(label);
}

// ---------------------------------------------------------------- assemble scene
buildRoom();
PODS.forEach(buildPod);
buildInstructorArea();
const dashboard = new DashboardScreen(PODS);
buildScreen(-13, slideScreen.tex);
buildScreen(0, liveCode.tex);
buildScreen(13, dashboard.tex);

// ---------------------------------------------------------------- camera views
const VIEWS = {
  overview: { pos: [0, 24, 34], target: [0, 1.5, 0], rotate: true },
  instructor: { pos: [0.7, 5.6, -14.8], target: [0, 2, 6], rotate: false },
  student: { pos: [0, 4.4, 7.5], target: [0, 4.2, -15], rotate: false },
  top: { pos: [0, 52, 0.01], target: [0, 0, 0], rotate: true },
};

let tween = null;
const state = { rotate: true };

function flyTo(view) {
  tween = {
    fromP: camera.position.clone(), toP: new V3(...view.pos),
    fromT: controls.target.clone(), toT: new V3(...view.target),
    t: 0,
  };
  setRotate(view.rotate);
}

function flyToPod(pod) {
  const [cx, cz] = pod.pos;
  const n = new V3(cx, 0, cz).normalize();
  if (n.lengthSq() === 0) n.set(0, 0, 1);
  flyTo({ pos: [cx - n.x * 9, 8, cz - n.z * 9 + (cz === 2 ? -1 : 0)], target: [cx, 1.6, cz], rotate: true });
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.remove('active'));
}

// ---------------------------------------------------------------- UI wiring
const rotateBtn = document.getElementById('rotateBtn');
function setRotate(on) {
  state.rotate = on;
  controls.autoRotate = on;
  rotateBtn.classList.toggle('on', on);
}
rotateBtn.addEventListener('click', () => setRotate(!state.rotate));
document.getElementById('speed').addEventListener('input', (e) => (controls.autoRotateSpeed = Number(e.target.value)));
document.querySelectorAll('[data-view]').forEach((btn) =>
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b === btn));
    flyTo(VIEWS[btn.dataset.view]);
  }));
const labelsBtn = document.getElementById('labelsBtn');
labelsBtn.addEventListener('click', () => {
  labelsBtn.classList.toggle('on');
  labelRenderer.domElement.classList.toggle('labels-off');
});
const panelBtn = document.getElementById('panelBtn');
const panel = document.getElementById('panel');
panelBtn.addEventListener('click', () => {
  panel.classList.toggle('hidden');
  panelBtn.classList.toggle('on', !panel.classList.contains('hidden'));
});
if (window.innerWidth < 680) {
  panel.classList.add('hidden');
  panelBtn.classList.remove('on');
}
document.getElementById('fsBtn').addEventListener('click', () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
});
controls.addEventListener('start', () => (tween = null));

// Live stats + AI feed
const feedEl = document.getElementById('feed');
const typingEl = document.getElementById('typing');
let feedIdx = 0;
function pushFeed() {
  typingEl.classList.add('on');
  setTimeout(() => {
    typingEl.classList.remove('on');
    const [who, msg, color] = FEED[feedIdx++ % FEED.length];
    const li = document.createElement('li');
    li.style.setProperty('--c', color);
    const b = document.createElement('b');
    b.textContent = who;
    li.append(b, document.createTextNode(msg));
    feedEl.prepend(li);
    while (feedEl.children.length > 6) feedEl.lastChild.remove();
  }, 1200);
}
for (let i = 0; i < 3; i++) {
  const [who, msg, color] = FEED[feedIdx++];
  const li = document.createElement('li');
  li.style.setProperty('--c', color);
  const b = document.createElement('b');
  b.textContent = who;
  li.append(b, document.createTextNode(msg));
  feedEl.prepend(li);
}
setInterval(pushFeed, 4200);

let sessionSecs = 1 * 3600 + 12 * 60 + 34;
const timerEl = document.getElementById('timer');
setInterval(() => {
  sessionSecs++;
  const h = String(Math.floor(sessionSecs / 3600)).padStart(2, '0');
  const m = String(Math.floor((sessionSecs % 3600) / 60)).padStart(2, '0');
  const s = String(sessionSecs % 60).padStart(2, '0');
  timerEl.textContent = `${h}:${m}:${s}`;
}, 1000);

setInterval(() => {
  stats.commits += Math.floor(rand() * 3);
  stats.ai += Math.floor(rand() * 4);
  if (rand() > 0.6) stats.builds++;
  stats.pass = Math.min(99.9, Math.max(95, stats.pass + (rand() - 0.45) * 0.3));
  stats.throughput.push(Math.max(15, Math.min(95, stats.throughput.at(-1) + (rand() - 0.5) * 18)));
  stats.throughput.shift();
  PODS.forEach((p) => (p.progress = Math.min(1, p.progress + rand() * 0.004)));
  document.getElementById('sCommits').textContent = stats.commits.toLocaleString();
  document.getElementById('sTests').textContent = stats.pass.toFixed(1) + '%';
  document.getElementById('sAi').textContent = stats.ai.toLocaleString();
  document.getElementById('sBuilds').textContent = stats.builds;
}, 1500);

// ---------------------------------------------------------------- render loop
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  labelRenderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
let typeAcc = 0, screenAcc = 0, liveAcc = 0, screenIdx = 0;
const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;

  if (tween) {
    tween.t = Math.min(1, tween.t + dt / 1.6);
    const k = ease(tween.t);
    camera.position.lerpVectors(tween.fromP, tween.toP, k);
    controls.target.lerpVectors(tween.fromT, tween.toT, k);
    if (tween.t >= 1) tween = null;
  }
  controls.update(dt);

  for (const p of people) {
    p.hands.forEach((h, i) => (h.position.y = 1.6 + Math.max(0, Math.sin(t * p.speed + p.phase + i * 1.7)) * 0.035));
    p.head.rotation.y = Math.sin(t * 0.3 + p.look) * 0.15;
    p.head.rotation.x = 0.18 + Math.sin(t * 0.2 + p.look) * 0.06;
  }
  instructor.arm.rotation.x = -0.35 - 0.55 * (Math.sin(t * 1.3) * 0.5 + 0.5);
  instructor.arm.rotation.z = 0.15 + 0.2 * Math.sin(t * 0.9);
  instructor.head.rotation.y = Math.sin(t * 0.4) * 0.6;
  holograms.forEach((h, i) => {
    h.rotation.y += dt * 0.8;
    h.rotation.x += dt * 0.3;
    h.position.y = TABLE_H + 1.05 + Math.sin(t * 1.5 + i) * 0.08;
  });

  typeAcc += dt;
  let steps = 0;
  while (typeAcc > 0.012 && steps++ < 4) {
    laptopScreens[screenIdx].step();
    screenIdx = (screenIdx + 1) % laptopScreens.length;
    typeAcc -= 0.012;
  }
  if (steps >= 4) typeAcc = 0;

  screenAcc += dt;
  if (screenAcc > 0.066) {
    slideScreen.draw(t);
    dashboard.draw(t);
    screenAcc = 0;
  }
  liveAcc += dt;
  if (liveAcc > 0.09) {
    liveCode.step();
    liveAcc = 0;
  }

  // Hide the screen wall when orbiting behind it so it doesn't block the view.
  frontDecor.visible = camera.position.z > -ROOM.d / 2 + 0.3;

  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

slideScreen.draw(0);
dashboard.draw(0);
animate();
requestAnimationFrame(() => document.getElementById('loader').classList.add('hide'));
