import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { std, mesh, makeCanvas, rand, pick, ROOM } from './util.js';
import { buildChair } from './furniture.js';
import { CodeScreen, SlideScreen, DashboardScreen, standbyTexture } from './screens.js';
import { buildNoticeBoard, buildTaskBoard, buildFunWall, buildGates, buildTeamCalendar, GATES, LOUNGE_SPOTS } from './walls.js';
import { AGENT } from './content.js';
import { buildCity, buildWindowFrame, CITY } from './city.js';

const paddedBox = (width, height, depth, radius = 0.05) => new RoundedBoxGeometry(width, height, depth, 4, radius);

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

function whiteboardTexture() {
  const { ctx, tex } = makeCanvas(768, 384);
  ctx.fillStyle = '#dbe7e7';
  ctx.fillRect(0, 0, 768, 384);
  ctx.strokeStyle = '#77969a'; ctx.lineWidth = 12; ctx.strokeRect(0, 0, 768, 384);
  ctx.fillStyle = '#244550'; ctx.font = 'bold 34px sans-serif';
  ctx.fillText('TEAM WORKSPACE', 36, 58);
  ['Learn', 'Build', 'Share'].forEach((label, index) => {
    const x = 36 + index * 240;
    ctx.fillStyle = ['#438986', '#6285a2', '#b58a62'][index];
    ctx.fillRect(x, 104, 210, 180);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 28px sans-serif';
    ctx.fillText(label, x + 20, 148);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    [180, 208, 236].forEach((y, row) => ctx.fillRect(x + 20, y, 150 - row * 20, 7));
  });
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

/** Pantry counter beside the machines: mug rack, glasses, fruit bowl, snack jars and napkins. */
function buildPantry(group) {
  const x = -18.6;
  const z = 30;
  const wood = std(0x8a6a4c, { roughness: 0.55 });
  const top = std(0xe7e2d8, { roughness: 0.35 });
  group.add(mesh(new THREE.BoxGeometry(5.6, 1.7, 1.3), wood, x, 0.85, z), mesh(new THREE.BoxGeometry(5.8, 0.08, 1.4), top, x, 1.74, z));
  [-2, -0.7, 0.6, 1.9].forEach((dx) => group.add(mesh(new THREE.BoxGeometry(1.15, 1.35, 0.02), std(0x76593f, { roughness: 0.6 }), x + dx, 0.85, z - 0.66, false)));
  const ceramic = [0xf4efe6, 0x2f6f73, 0xd98b5f, 0x3a4660];
  for (let i = 0; i < 8; i++) {
    const cup = mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.16, 14), std(ceramic[i % 4], { roughness: 0.35 }), x - 2.4 + (i % 4) * 0.2, 1.86, z - 0.25 + Math.floor(i / 4) * 0.22, false);
    const handle = mesh(new THREE.TorusGeometry(0.045, 0.014, 6, 10), std(ceramic[i % 4]), cup.position.x + 0.09, cup.position.y, cup.position.z, false);
    handle.rotation.y = Math.PI / 2;
    group.add(cup, handle);
  }
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xdff6ff, roughness: 0.05, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) group.add(mesh(new THREE.CylinderGeometry(0.07, 0.058, 0.2, 14, 1, true), glassMat, x - 1.2 + (i % 3) * 0.18, 1.88, z - 0.2 + Math.floor(i / 3) * 0.2, false));
  const bowl = mesh(new THREE.SphereGeometry(0.42, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std(0xf2f2f2, { roughness: 0.3, side: THREE.DoubleSide }), x + 0.15, 2.18, z, false);
  group.add(bowl);
  [[0xe8932c, 0, 0], [0xd23b2e, 0.18, 0.08], [0x8dbb3a, -0.17, 0.06], [0xf2d24b, 0.05, -0.18], [0xe8932c, -0.08, 0.2]].forEach(([color, dx, dz]) => {
    group.add(mesh(new THREE.SphereGeometry(0.11, 12, 10), std(color, { roughness: 0.6 }), x + 0.15 + dx, 1.92, z + dz, false));
  });
  const jarGlass = new THREE.MeshPhysicalMaterial({ color: 0xeaf6f8, roughness: 0.05, transparent: true, opacity: 0.3 });
  [[0xb07a43, 1.25], [0xd8b25c, 1.75], [0x7a4a2a, 2.25]].forEach(([snack, dx]) => {
    group.add(mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 16), jarGlass, x + dx, 1.99, z - 0.15, false),
      mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.26, 16), std(snack, { roughness: 0.9 }), x + dx, 1.91, z - 0.15, false),
      mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.05, 16), std(0x2b2f36), x + dx, 2.22, z - 0.15, false));
  });
  group.add(mesh(new THREE.BoxGeometry(0.3, 0.12, 0.3), std(0xffffff, { roughness: 0.9 }), x + 2.3, 1.84, z + 0.3, false));
  const sign = makeCanvas(512, 128);
  sign.ctx.fillStyle = '#20343a';
  sign.ctx.fillRect(0, 0, 512, 128);
  sign.ctx.fillStyle = '#f2e6c9';
  sign.ctx.font = 'bold 54px sans-serif';
  sign.ctx.textAlign = 'center';
  sign.ctx.fillText('PANTRY', 256, 84);
  sign.tex.needsUpdate = true;
  const signMesh = mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: sign.tex, toneMapped: false }), x, 4.2, 32.9, false);
  signMesh.rotation.y = Math.PI;
  group.add(signMesh);
}

function buildCommons(scene) {
  const group = new THREE.Group();
  const floor = mesh(new THREE.PlaneGeometry(ROOM.w, 15), std(0x48585c, { roughness: 0.8 }), 0, 0, 25.5, false);
  floor.rotation.x = -Math.PI / 2;
  group.add(floor);
  const wall = std(0xc9d5d4, { roughness: 0.8 });
  const back = mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.h), wall, 0, ROOM.h / 2, 33, false);
  back.rotation.y = Math.PI;
  group.add(back);
  [-1, 1].forEach((side) => {
    const edge = mesh(new THREE.PlaneGeometry(15, ROOM.h), wall, side * ROOM.w / 2, ROOM.h / 2, 25.5, false);
    edge.rotation.y = -side * Math.PI / 2;
    group.add(edge);
  });
  const targets = [];
  const dispensers = new Map();
  const dark = std(0x101b20, { roughness: 0.3, metalness: 0.25 });
  const labels = [['coffee', -13], ['water', -8], ['snack', -3]];
  labels.forEach(([kind, x]) => {
    const shell = std(0x33474b, { roughness: 0.42, metalness: 0.25 });
    const unit = mesh(new THREE.BoxGeometry(2.2, 3, 1.4), shell, x, 1.5, 30);
    unit.userData = { kind: 'amenity', action: kind };
    group.add(unit, mesh(new THREE.BoxGeometry(1.86, 2.56, 0.08), dark, x, 1.62, 29.26, false));
    const label = makeCanvas(256, 96);
    label.ctx.fillStyle = kind === 'water' ? '#3d99ae' : kind === 'coffee' ? '#986c4c' : '#718c5e';
    label.ctx.fillRect(0, 0, 256, 96);
    label.ctx.fillStyle = '#ffffff'; label.ctx.font = 'bold 32px sans-serif'; label.ctx.textAlign = 'center';
    label.ctx.fillText(kind.toUpperCase(), 128, 60);
    label.tex.needsUpdate = true;
    const screen = mesh(new THREE.PlaneGeometry(1.5, 0.48), new THREE.MeshBasicMaterial({ map: label.tex, toneMapped: false }), x, 2.62, 29.2, false);
    screen.rotation.y = Math.PI;
    group.add(screen);
    if (kind === 'water') {
      const jug = new THREE.Group();
      jug.position.set(x, 3.16, 30);
      jug.add(mesh(new THREE.CylinderGeometry(0.44, 0.4, 0.74, 20), new THREE.MeshPhysicalMaterial({ color: 0x80cce0, roughness: 0.12, transmission: 0.55, transparent: true, opacity: 0.7 }), 0, 0.36, 0, false),
        mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.18, 16), std(0x82c9dc), 0, 0.82, 0, false));
      group.add(jug, mesh(new THREE.BoxGeometry(0.18, 0.2, 0.16), std(0xc9d5d4), x, 1.08, 29.06, false),
        mesh(new THREE.BoxGeometry(0.8, 0.08, 0.45), dark, x, 0.86, 29.05, false));
    } else if (kind === 'coffee') {
      group.add(mesh(new THREE.BoxGeometry(0.34, 0.32, 0.13), std(0xe4b95d), x, 1.78, 29.06, false),
        mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.16, 12), std(0xe8e5da), x, 0.95, 29.04, false),
        mesh(new THREE.TorusGeometry(0.055, 0.018, 8, 12), std(0xe8e5da), x + 0.1, 0.96, 29.03, false));
    } else {
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 1.18), new THREE.MeshPhysicalMaterial({ color: 0x9ac4bd, roughness: 0.18, transmission: 0.3, transparent: true, opacity: 0.3, depthWrite: false }));
      glass.position.set(x, 1.78, 29.13);
      glass.rotation.y = Math.PI;
      group.add(glass);
      [1.38, 1.78, 2.18].forEach((y) => group.add(mesh(new THREE.BoxGeometry(1.48, 0.045, 0.06), std(0x7d9191), x, y, 29.1, false)));
      [0xf08a48, 0x67a975, 0xe9c75f, 0xc97483, 0x75a5c4, 0xdda06b].forEach((color, index) => {
        const row = Math.floor(index / 3);
        const column = index % 3;
        group.add(mesh(new THREE.BoxGeometry(0.28, 0.31, 0.2), std(color, { roughness: 0.85 }), x - 0.48 + column * 0.48, 1.58 + row * 0.42, 29.0, false));
      });
    }
    targets.push(unit);
    // A short pour (coffee/water) or a dropping snack shown while someone uses the machine.
    const stream = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 8), new THREE.MeshBasicMaterial({ color: kind === 'coffee' ? 0x5a3418 : kind === 'water' ? 0x8fdcf5 : 0xe8743b, transparent: true, opacity: 0.85 }), x, 1.3, 29.06, false);
    if (kind === 'snack') stream.geometry = new THREE.BoxGeometry(0.16, 0.2, 0.06);
    stream.visible = false;
    group.add(stream);
    dispensers.set(kind, { stream, until: 0, x });
  });
  buildPantry(group);
  const massageChairs = new Map();
  [7, 13].forEach((x) => {
    const chair = new THREE.Group();
    chair.position.set(x, 0, 30);
    chair.rotation.y = Math.PI;
    const shell = std(0x18272b, { roughness: 0.34, metalness: 0.12 });
    const leather = std(0x263b3e, { roughness: 0.62, metalness: 0.02 });
    const cushion = std(0x415b5b, { roughness: 0.72 });
    const seam = std(0x849a91, { roughness: 0.58 });
    const metal = std(0x748386, { roughness: 0.3, metalness: 0.72 });
    const backrest = new THREE.Group();
    backrest.position.set(0, 0.94, -0.34);
    backrest.add(mesh(paddedBox(1.02, 1.42, 0.34, 0.1), shell, 0, 0.57, 0),
      mesh(paddedBox(0.9, 1.28, 0.2, 0.07), leather, 0, 0.58, 0.17),
      mesh(paddedBox(0.72, 0.28, 0.22, 0.1), cushion, 0, 1.22, 0.2),
      mesh(paddedBox(0.77, 0.21, 0.13, 0.055), cushion, 0, 0.98, 0.25),
      mesh(paddedBox(0.8, 0.21, 0.13, 0.055), cushion, 0, 0.69, 0.25),
      mesh(paddedBox(0.77, 0.21, 0.13, 0.055), cushion, 0, 0.4, 0.25),
      mesh(paddedBox(0.72, 0.21, 0.13, 0.055), cushion, 0, 0.12, 0.25),
      mesh(new THREE.BoxGeometry(0.66, 0.035, 0.02), seam, 0, 1.08, 0.32, false),
      mesh(new THREE.BoxGeometry(0.66, 0.035, 0.02), seam, 0, 0.79, 0.32, false),
      mesh(new THREE.BoxGeometry(0.66, 0.035, 0.02), seam, 0, 0.5, 0.32, false));
    const footrest = new THREE.Group();
    footrest.position.set(0, 0.72, 0.48);
    footrest.add(mesh(paddedBox(0.82, 0.23, 0.58, 0.07), shell, 0, 0, 0.22),
      mesh(paddedBox(0.72, 0.18, 0.49, 0.07), cushion, 0, 0.12, 0.22),
      mesh(paddedBox(0.72, 0.16, 0.2, 0.06), cushion, 0, 0.28, 0.43));
    chair.add(mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.16, 28), shell, 0, 0.12, 0),
      mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.42, 20), metal, 0, 0.4, 0),
      mesh(new THREE.CylinderGeometry(0.24, 0.25, 0.09, 24), shell, 0, 0.61, 0),
      mesh(new THREE.BoxGeometry(1.08, 0.34, 0.98), shell, 0, 0.79, 0.04),
      mesh(paddedBox(0.94, 0.2, 0.84, 0.07), leather, 0, 0.98, 0.02),
      mesh(paddedBox(0.84, 0.16, 0.7, 0.06), cushion, 0, 1.07, 0.03),
      mesh(paddedBox(0.18, 0.61, 0.91, 0.06), shell, -0.62, 1.07, -0.02),
      mesh(paddedBox(0.18, 0.61, 0.91, 0.06), shell, 0.62, 1.07, -0.02),
      mesh(paddedBox(0.16, 0.15, 0.72, 0.06), leather, -0.62, 1.4, -0.03),
      mesh(paddedBox(0.16, 0.15, 0.72, 0.06), leather, 0.62, 1.4, -0.03),
      mesh(paddedBox(0.12, 0.08, 0.28, 0.03), shell, 0.66, 1.51, -0.2),
      mesh(paddedBox(0.09, 0.025, 0.17, 0.01), std(0x75b7a4, { roughness: 0.3, emissive: 0x174c3e }), 0.66, 1.56, -0.2, false),
      backrest, footrest);
    [-0.28, 0, 0.28].forEach((dx) => chair.add(mesh(new THREE.SphereGeometry(0.07, 12, 8), seam, dx, 1.48, -0.22, false)));
    for (const side of [-1, 1]) {
      const vent = std(0x111d20, { roughness: 0.55 });
      for (let index = 0; index < 4; index++) {
        chair.add(mesh(new THREE.BoxGeometry(0.012, 0.025, 0.3), vent, side * 0.717, 0.94 + index * 0.055, -0.13, false));
      }
    }
    group.add(chair);
    massageChairs.set(x === 7 ? 'massageLeft' : 'massageRight', { backrest, footrest, until: 0 });
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.8, 12), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    hit.position.set(x, 1.4, 30);
    hit.userData = { kind: 'amenity', action: x === 7 ? 'massageLeft' : 'massageRight' };
    group.add(hit);
    targets.push(hit);
  });
  const sofaMat = std(0x708d87, { roughness: 0.8 });
  group.add(mesh(new THREE.BoxGeometry(5, 0.45, 1.4), sofaMat, 18, 0.66, 25),
    mesh(new THREE.BoxGeometry(5, 1.1, 0.25), sofaMat, 18, 1.15, 25.65));
  [[16.9, 'sofaLeft'], [19.1, 'sofaRight']].forEach(([x, action]) => {
    const hit = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.2, 12), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    hit.position.set(x, 1.1, 25);
    hit.userData = { kind: 'amenity', action };
    group.add(hit);
    targets.push(hit);
  });
  const pieceMaterials = [std(0xf0e9d8, { roughness: 0.32 }), std(0x20292b, { roughness: 0.3 })];
  CHESS_TABLE_POSITIONS.forEach((x, boardIndex) => {
    const top = mesh(new THREE.BoxGeometry(3.2, 0.18, 2.5), std(boardIndex === 1 ? 0x557578 : 0x705b46, { roughness: 0.46 }), x, 1.5, 24);
    top.userData = { kind: 'games' };
    group.add(top, mesh(new THREE.CylinderGeometry(0.18, 0.3, 1.4, 16), std(0x26373d), x, 0.7, 24));
    const boardSize = 1.28;
    const squareSize = boardSize / 8;
    const board = makeCanvas(256, 256);
    for (let row = 0; row < 8; row++) for (let column = 0; column < 8; column++) {
      board.ctx.fillStyle = (row + column) % 2 ? '#527a72' : '#dbe7db';
      board.ctx.fillRect(column * 32, row * 32, 32, 32);
    }
    board.tex.needsUpdate = true;
    const boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(boardSize, boardSize), new THREE.MeshBasicMaterial({ map: board.tex, toneMapped: false }));
    boardMesh.position.set(x, 1.6, 24);
    boardMesh.rotation.x = -Math.PI / 2;
    group.add(boardMesh);
    for (const side of [0, 1]) for (let column = 0; column < 8; column++) {
      const px = x + (column - 3.5) * squareSize;
      const direction = side ? 1 : -1;
      const majorZ = 24 + direction * squareSize * 3.5;
      const pawnZ = 24 + direction * squareSize * 2.5;
      const material = pieceMaterials[side];
      const addLathe = (z, profile) => {
        const geometry = new THREE.LatheGeometry(profile.map(([radius, height]) => new THREE.Vector2(radius, height)), 18);
        group.add(mesh(geometry, material, px, 1.61, z, false));
      };
      if (column === 0 || column === 7) {
        addLathe(majorZ, [[0, 0], [0.035, 0.012], [0.05, 0.025], [0.036, 0.045], [0.032, 0.14], [0.048, 0.16], [0.048, 0.18], [0.036, 0.19], [0, 0.19]]);
        for (let tooth = 0; tooth < 4; tooth++) {
          const angle = tooth * Math.PI / 2 + Math.PI / 4;
          group.add(mesh(new THREE.BoxGeometry(0.024, 0.035, 0.024), material,
            px + Math.cos(angle) * 0.034, 1.815, majorZ + Math.sin(angle) * 0.034, false));
        }
      } else if (column === 1 || column === 6) {
        const shape = new THREE.Shape();
        shape.moveTo(-0.045, 0); shape.lineTo(0.045, 0); shape.lineTo(0.04, 0.045);
        shape.lineTo(0.018, 0.09); shape.lineTo(0.042, 0.14); shape.lineTo(0.012, 0.205);
        shape.lineTo(-0.018, 0.19); shape.lineTo(-0.044, 0.15); shape.lineTo(-0.022, 0.115);
        shape.lineTo(-0.05, 0.07); shape.closePath();
        const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.045, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: 0.008, bevelThickness: 0.008 });
        geometry.translate(0, 0, -0.0225);
        const knight = mesh(geometry, material, px, 1.61, majorZ, false);
        knight.rotation.y = side ? Math.PI : 0;
        group.add(knight);
        group.add(mesh(new THREE.SphereGeometry(0.009, 8, 6), pieceMaterials[1 - side], px, 1.77, majorZ + (side ? -0.026 : 0.026), false));
      } else if (column === 2 || column === 5) {
        addLathe(majorZ, [[0, 0], [0.035, 0.012], [0.05, 0.027], [0.035, 0.048], [0.027, 0.1], [0.04, 0.13], [0.029, 0.16], [0.012, 0.19], [0, 0.19]]);
        const slash = mesh(new THREE.BoxGeometry(0.012, 0.045, 0.012), pieceMaterials[1 - side], px, 1.77, majorZ, false);
        slash.rotation.z = 0.55;
        group.add(slash);
      } else if (column === 3) {
        addLathe(majorZ, [[0, 0], [0.04, 0.012], [0.054, 0.03], [0.036, 0.052], [0.03, 0.13], [0.045, 0.16], [0.035, 0.19], [0.018, 0.22], [0, 0.22]]);
        for (let point = 0; point < 5; point++) {
          const angle = point * Math.PI * 2 / 5;
          group.add(mesh(new THREE.SphereGeometry(0.014, 8, 6), material,
            px + Math.cos(angle) * 0.04, 1.835, majorZ + Math.sin(angle) * 0.04, false));
        }
      } else {
        addLathe(majorZ, [[0, 0], [0.04, 0.012], [0.055, 0.03], [0.038, 0.052], [0.03, 0.13], [0.045, 0.16], [0.035, 0.19], [0.018, 0.22], [0, 0.22]]);
        group.add(mesh(new THREE.BoxGeometry(0.016, 0.07, 0.016), material, px, 1.865, majorZ, false),
          mesh(new THREE.BoxGeometry(0.055, 0.014, 0.016), material, px, 1.88, majorZ, false));
      }
      addLathe(pawnZ, [[0, 0], [0.026, 0.01], [0.04, 0.022], [0.028, 0.038], [0.022, 0.075], [0.032, 0.092], [0.022, 0.11], [0, 0.11]]);
      group.add(mesh(new THREE.SphereGeometry(0.026, 12, 8), material, px, 1.75, pawnZ, false));
    }
    targets.push(top);
  });
  scene.add(group);
  return {
    targets,
    interact(action, ms = 3600) {
      const chair = massageChairs.get(action);
      if (chair) chair.until = performance.now() + ms;
      const dispenser = dispensers.get(action);
      if (dispenser) dispenser.until = performance.now() + 1000;
    },
    update(dt) {
      const now = performance.now();
      for (const chair of massageChairs.values()) {
        const reclining = chair.until > now;
        const factor = 1 - Math.exp(-dt * 4);
        chair.backrest.rotation.x += ((reclining ? -0.32 : -0.08) - chair.backrest.rotation.x) * factor;
        chair.footrest.rotation.x += ((reclining ? -0.48 : 0) - chair.footrest.rotation.x) * factor;
      }
      for (const [kind, dispenser] of dispensers) {
        const left = dispenser.until - now;
        dispenser.stream.visible = left > 0;
        if (left > 0 && kind === 'snack') dispenser.stream.position.y = 1.9 - (1 - left / 1000) * 0.95;
        if (left > 0 && kind !== 'snack') dispenser.stream.scale.x = dispenser.stream.scale.z = 0.8 + Math.sin(now / 40) * 0.2;
      }
    },
  };
}

/**
 * Walk-to spots in front of each wall feature. `anchor` is the centre, `dir` is the axis people line up along,
 * `yaw` is the facing direction (towards the wall).
 */
export const SPOT_LAYOUT = {
  notice: { anchor: [-ROOM.w / 2 + 2.8, 1], dir: [0, 1], yaw: -Math.PI / 2, look: [-ROOM.w / 2, 4.3, 1] },
  tasks: { anchor: [ROOM.w / 2 - 2.8, 1], dir: [0, 1], yaw: Math.PI / 2, look: [ROOM.w / 2, 4.3, 1] },
  fun: { anchor: [0, ROOM.d / 2 - 2.6], dir: [1, 0], yaw: 0, look: [0, 3.3, ROOM.d / 2] },
  screenLeft: { anchor: [-ROOM.w / 2 + 2.4, -11], dir: [0, 1], yaw: -Math.PI / 2, look: [-ROOM.w / 2, 5.2, -11] },
  screenCenter: { anchor: [-4.5, -ROOM.d / 2 + 2.4], dir: [1, 0], yaw: Math.PI, look: [0, 5.2, -ROOM.d / 2] },
  screenRight: { anchor: [ROOM.w / 2 - 2.4, -11], dir: [0, 1], yaw: Math.PI / 2, look: [ROOM.w / 2, 5.2, -11] },
  commons: { anchor: [0, 25], dir: [1, 0], yaw: Math.PI, look: [0, 2, 24] },
};

export const CITY_BACKDROP_POSITION = { x: CITY.backdrop.x, y: CITY.backdrop.y, z: CITY.backdrop.z };
export const CHESS_TABLE_POSITIONS = [-5.2, 0, 5.2];

/** Static classroom shell: walls, boards, gates, lounge, front screens and instructor desk. */
export function buildRoom(engine, getStats) {
  const { scene } = engine;
  const city = buildCity(scene);
  buildWindowFrame(scene);
  const floor = mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.9 }), 0, 0, 0, false);
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // Single-sided inward-facing walls: when orbiting outside, the near wall is culled automatically.
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xdfe4ee, roughness: 0.92 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfe6ee, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.08, depthWrite: false });
  [
    [0, -ROOM.d / 2, 0, ROOM.w, glassMat],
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

  [[-ROOM.w / 2, -10.5], [-7.5, 7.5], [10.5, ROOM.w / 2]].forEach(([start, end]) => {
    const wall = mesh(new THREE.PlaneGeometry(end - start, ROOM.h), wallMat, (start + end) / 2, ROOM.h / 2, ROOM.d / 2, false);
    wall.rotation.y = Math.PI;
    scene.add(wall);
  });
  [-9, 9].forEach((x) => {
    const header = mesh(new THREE.PlaneGeometry(3, ROOM.h - 5), wallMat, x, (ROOM.h + 5) / 2, ROOM.d / 2, false);
    header.rotation.y = Math.PI;
    scene.add(header);
  });

  const wb = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), new THREE.MeshStandardMaterial({ map: whiteboardTexture(), roughness: 0.3 }));
  wb.position.set(-ROOM.w / 2 + 0.02, 4.6, 11);
  wb.rotation.y = Math.PI / 2;
  scene.add(wb);

  const banner = bannerCanvas();
  const bannerMesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ map: banner.tex, transparent: true }));
  bannerMesh.position.set(0, 7.3, ROOM.d / 2 - 0.03);
  bannerMesh.rotation.y = Math.PI;
  scene.add(bannerMesh);

  [[1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => buildPlant(scene, sx * (ROOM.w / 2 - 1.1), sz * (ROOM.d / 2 - 1.1)));

  const boards = {
    notice: buildNoticeBoard(scene),
    tasks: buildTaskBoard(scene),
    fun: buildFunWall(scene),
  };
  const doors = buildGates(scene);
  const calendar = buildTeamCalendar(scene);
  const commons = buildCommons(scene);

  // ---- front screens
  const frontDecor = new THREE.Group();
  scene.add(frontDecor);
  const slide = new SlideScreen();
  const live = new CodeScreen({ w: 1024, h: 580, font: 21, source: AGENT, title: 'agent.py', speed: 1 });
  const dash = new DashboardScreen();
  const standbyMat = new THREE.MeshBasicMaterial({ map: standbyTexture('Training-Mates'), toneMapped: false });
  const displays = [];
  [[-ROOM.w / 2, -11, Math.PI / 2, slide.tex, 'screenLeft'],
    [0, -ROOM.d / 2, 0, live.tex, 'screenCenter'],
    [ROOM.w / 2, -11, -Math.PI / 2, dash.tex, 'screenRight']].forEach(([x, z, yaw, tex, spot]) => {
    const W = 10.4;
    const H = 5.9;
    const mount = new THREE.Group();
    mount.position.set(x, 0, z);
    mount.rotation.y = yaw;
    frontDecor.add(mount);
    mount.add(mesh(new THREE.BoxGeometry(W + 0.4, H + 0.4, 0.3), std(0x07090f, { roughness: 0.35, metalness: 0.6 }), 0, 5.2, 0.2));
    const liveMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const disp = new THREE.Mesh(new THREE.PlaneGeometry(W, H), liveMat);
    disp.position.set(0, 5.2, 0.36);
    disp.userData.kind = 'screen';
    disp.userData.spot = spot;
    disp.userData.liveMat = liveMat;
    displays.push(disp);
    mount.add(disp);
    const glow = new THREE.PointLight(0x7fb2ff, 12, 12, 1.6);
    glow.position.set(0, 5, 2);
    mount.add(glow);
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
  const instructorScreen2 = new CodeScreen({ source: AGENT, title: 'workspace.py', speed: 1 });
  [instructorScreen, instructorScreen2].forEach((screen, index) => {
    const monitor = new THREE.Group();
    monitor.position.set(index === 0 ? -1.3 : 1.75, 2.06, -0.15);
    monitor.add(mesh(new THREE.BoxGeometry(0.42, 0.05, 0.3), std(0x273342), 0, 0.025, 0));
    monitor.add(mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), std(0x273342), 0, 0.24, 0));
    monitor.add(mesh(new THREE.BoxGeometry(1.15, 0.68, 0.06), std(0x111827), 0, 0.62, 0));
    const display = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.57), new THREE.MeshBasicMaterial({ map: screen.tex, toneMapped: false }));
    display.position.set(0, 0.62, -0.035);
    display.rotation.y = Math.PI;
    monitor.add(display);
    desk.add(monitor);
  });
  const instructorChair = buildChair(0x334155);
  instructorChair.position.set(0.7, 0, -1.55);
  desk.add(instructorChair);

  let screenAcc = 0;
  let liveAcc = 0;
  let screensOn = true;

  return {
    frontDecor,
    displays,
    commonTargets: commons.targets,
    playInteraction(action, ms) {
      commons.interact(action, ms);
    },
    boards,
    gates: GATES,
    loungeSpots: LOUNGE_SPOTS,
    instructorScreen,
    instructorScreens: [instructorScreen, instructorScreen2],
    instructorSpots: [[0.7, -12.75], [-1.6, -12.75], [2.9, -12.75]],
    setInstructorName(name) {
      sign.draw(name || 'Lead Instructor', 'Lead Instructor · Training-Mates');
    },
    setBanner(title, subtitle) {
      banner.draw(title, subtitle);
      slide.footer = `${title}  ·  ${subtitle}`;
    },
    setScreensEnabled(on) {
      screensOn = on;
      for (const d of displays) d.material = on ? d.userData.liveMat : standbyMat;
    },
    update(dt, t, camera, positions) {
      city.update(dt);
      calendar.update();
      commons.update(dt);
      doors.update(dt, positions);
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
