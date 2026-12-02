import * as THREE from 'three';
import { std, mesh, makeCanvas, rand, pick, ROOM } from './util.js';
import { buildLaptop } from './furniture.js';
import { CodeScreen, SlideScreen, DashboardScreen, standbyTexture } from './screens.js';
import { AGENT } from '../content.js';

function floorTexture() {
  const { ctx, tex } = makeCanvas(512, 512);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const v = 52 + ((i + j) % 2) * 5;
      ctx.fillStyle = `rgb(${v - 6},${v},${v + 14})`;
      ctx.fillRect(i * 128, j * 128, 128, 128);
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      for (let k = 0; k < 128; k += 6) {
        ctx.beginPath();
        if ((i + j) % 2) { ctx.moveTo(i * 128 + k, j * 128); ctx.lineTo(i * 128 + k, j * 128 + 128); } else { ctx.moveTo(i * 128, j * 128 + k); ctx.lineTo(i * 128 + 128, j * 128 + k); }
        ctx.stroke();
      }
    }
  }
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 4);
  return tex;
}

function cityTexture() {
  const { ctx, tex } = makeCanvas(512, 340);
  const sky = ctx.createLinearGradient(0, 0, 0, 340);
  sky.addColorStop(0, '#0b1b3f');
  sky.addColorStop(1, '#5b3a7a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 340);
  for (let x = 0; x < 512;) {
    const bw = 30 + rand() * 50;
    const bh = 80 + rand() * 200;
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

function whiteboardTexture() {
  const { ctx, tex } = makeCanvas(768, 384);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 768, 384);
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 12; ctx.strokeRect(0, 0, 768, 384);
  const hand = '"Comic Sans MS", "Marker Felt", sans-serif';
  ctx.font = `bold 30px ${hand}`;
  ctx.fillStyle = '#1d4ed8';
  ctx.fillText('System Design: Training-Mates', 30, 52);
  const boxes = [['Browser', 40, 140, '#16a34a'], ['Fastify API', 220, 140, '#dc2626'], ['WebSocket', 460, 80, '#1d4ed8'], ['Auth', 460, 220, '#1d4ed8'], ['SQLite', 640, 150, '#7c3aed']];
  ctx.lineWidth = 4;
  ctx.font = `22px ${hand}`;
  boxes.forEach(([t, x, y, c]) => {
    ctx.strokeStyle = c; ctx.strokeRect(x, y, t.length * 12 + 24, 56);
    ctx.fillStyle = c; ctx.fillText(t, x + 12, y + 36);
  });
  ctx.strokeStyle = '#334155';
  [[160, 168, 220, 168], [380, 160, 460, 110], [380, 176, 460, 248], [600, 110, 640, 170], [560, 248, 640, 190]].forEach(([a, b, c, d]) => {
    ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
  });
  ctx.fillStyle = '#dc2626';
  ctx.fillText('Secure by default: CSP · CSRF · RBAC', 40, 350);
  return tex;
}

function bannerCanvas(w = 1024, h = 256) {
  const canvas = makeCanvas(w, h);
  canvas.draw = (title, subtitle) => {
    const { ctx } = canvas;
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#22d3ee');
    g.addColorStop(1, '#818cf8');
    ctx.textAlign = 'center';
    ctx.fillStyle = g;
    ctx.font = `bold ${Math.round(h * 0.36)}px -apple-system, "Segoe UI", sans-serif`;
    ctx.fillText(title.toUpperCase(), w / 2, h * 0.5, w - 40);
    ctx.fillStyle = '#64748b';
    ctx.font = `${Math.round(h * 0.14)}px -apple-system, "Segoe UI", sans-serif`;
    ctx.fillText(subtitle, w / 2, h * 0.8, w - 40);
    canvas.tex.needsUpdate = true;
  };
  return canvas;
}

function buildPlant(scene, x, z) {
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

/** Static classroom shell: walls, windows, decor, the three front screens and the instructor desk. */
export function buildRoom(engine, getStats) {
  const { scene } = engine;
  const floor = mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.9 }), 0, 0, 0, false);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Single-sided inward-facing walls: when orbiting outside, the near wall is culled automatically.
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

  const cityTex = cityTexture();
  [-9, 0, 9].forEach((z) => {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 4.3), new THREE.MeshBasicMaterial({ map: cityTex }));
    win.position.set(ROOM.w / 2 - 0.02, 4.6, z);
    win.rotation.y = -Math.PI / 2;
    scene.add(win);
  });

  const wb = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), new THREE.MeshStandardMaterial({ map: whiteboardTexture(), roughness: 0.3 }));
  wb.position.set(-ROOM.w / 2 + 0.02, 4.4, 1);
  wb.rotation.y = Math.PI / 2;
  scene.add(wb);

  const door = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.2), std(0x5b4636, { roughness: 0.6 }));
  door.position.set(-ROOM.w / 2 + 0.02, 2.6, 11);
  door.rotation.y = Math.PI / 2;
  scene.add(door);

  const banner = bannerCanvas();
  const bannerMesh = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshBasicMaterial({ map: banner.tex, transparent: true }));
  bannerMesh.position.set(0, 5.6, ROOM.d / 2 - 0.03);
  bannerMesh.rotation.y = Math.PI;
  scene.add(bannerMesh);

  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => buildPlant(scene, sx * (ROOM.w / 2 - 1.1), sz * (ROOM.d / 2 - 1.1)));

  // ---- front screens
  const frontDecor = new THREE.Group();
  scene.add(frontDecor);
  const slide = new SlideScreen();
  const live = new CodeScreen({ w: 1024, h: 580, font: 21, source: AGENT, title: 'agent.py — Live Demo (Instructor)', speed: 1 });
  const dash = new DashboardScreen(getStats);
  const standbyMat = new THREE.MeshBasicMaterial({ map: standbyTexture('Training-Mates'), toneMapped: false });
  const displays = [];
  [[-13, slide.tex], [0, live.tex], [13, dash.tex]].forEach(([x, tex]) => {
    const W = 10.4, H = 5.9, z = -ROOM.d / 2;
    frontDecor.add(mesh(new THREE.BoxGeometry(W + 0.4, H + 0.4, 0.3), std(0x07090f, { roughness: 0.35, metalness: 0.6 }), x, 5.2, z + 0.2));
    const liveMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(W, H), liveMat);
    disp.position.set(x, 5.2, z + 0.36);
    disp.userData.liveMat = liveMat;
    displays.push(disp);
    frontDecor.add(disp);
    const glow = new THREE.PointLight(0x7fb2ff, 12, 12, 1.6);
    glow.position.set(x, 5, z + 2);
    frontDecor.add(glow);
  });

  // ---- instructor desk
  const desk = new THREE.Group();
  desk.position.set(0, 0, -11.2);
  scene.add(desk);
  const wood = std(0x3b2f2a, { roughness: 0.5 });
  const panel = std(0x1a2236, { roughness: 0.6 });
  desk.add(mesh(new THREE.BoxGeometry(6, 0.12, 1.4), wood, 0, 2.0, 0));
  desk.add(mesh(new THREE.BoxGeometry(6, 1.94, 0.08), panel, 0, 0.97, 0.66));
  desk.add(mesh(new THREE.BoxGeometry(0.08, 1.94, 1.4), panel, -2.96, 0.97, 0), mesh(new THREE.BoxGeometry(0.08, 1.94, 1.4), panel, 2.96, 0.97, 0));
  const sign = bannerCanvas(1024, 256);
  sign.draw('Lead Instructor', 'Training-Mates Faculty');
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: sign.tex, transparent: true }));
  signMesh.position.set(0, 1.25, 0.71);
  desk.add(signMesh);
  const led = new THREE.Mesh(new THREE.BoxGeometry(6, 0.04, 0.04), new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
  led.position.set(0, 0.12, 0.72);
  desk.add(led);
  const instructorScreen = new CodeScreen({ source: AGENT, title: 'agent.py', speed: 2 });
  const lap = buildLaptop(new THREE.MeshBasicMaterial({ map: instructorScreen.tex, toneMapped: false }), 0x334155);
  lap.group.position.set(0.4, 2.06, -0.3);
  lap.group.rotation.y = Math.PI;
  desk.add(lap.group);

  let screenAcc = 0;
  let liveAcc = 0;
  let screensOn = true;

  return {
    frontDecor,
    instructorScreen,
    instructorSpots: [[0.7, -12.75], [-1.6, -12.75], [2.9, -12.75]],
    setBanner(title, subtitle) {
      banner.draw(title, subtitle);
      slide.footer = `${title}  ·  ${subtitle}`;
    },
    setScreensEnabled(on) {
      screensOn = on;
      for (const d of displays) d.material = on ? d.userData.liveMat : standbyMat;
    },
    update(dt, t, camera) {
      frontDecor.visible = camera.position.z > -ROOM.d / 2 + 0.3;
      if (!screensOn) return;
      screenAcc += dt;
      if (screenAcc > 0.066) {
        slide.draw(t);
        dash.draw(t);
        screenAcc = 0;
      }
      liveAcc += dt;
      if (liveAcc > 0.09) {
        live.step();
        liveAcc = 0;
      }
    },
  };
}
