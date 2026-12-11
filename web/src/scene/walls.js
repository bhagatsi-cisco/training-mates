import * as THREE from 'three';
import { std, mesh, makeCanvas, wrapText, ROOM } from './util.js';
import { TASK_STATUSES, PRIORITIES } from '../shared/constants.js';

const SANS = '-apple-system, "Segoe UI", sans-serif';
const HAND = '"Marker Felt", "Comic Sans MS", sans-serif';

function boardMesh(tex, w, h, board) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
  m.userData = { kind: 'board', board };
  return m;
}

function frame(w, h) {
  const g = new THREE.Group();
  const mat = std(0x3f2a1d, { roughness: 0.6 });
  const t = 0.18;
  g.add(mesh(new THREE.BoxGeometry(w + t * 2, t, 0.12), mat, 0, h / 2 + t / 2, 0, false));
  g.add(mesh(new THREE.BoxGeometry(w + t * 2, t, 0.12), mat, 0, -h / 2 - t / 2, 0, false));
  g.add(mesh(new THREE.BoxGeometry(t, h, 0.12), mat, -w / 2 - t / 2, 0, 0, false));
  g.add(mesh(new THREE.BoxGeometry(t, h, 0.12), mat, w / 2 + t / 2, 0, 0, false));
  return g;
}

/** Mounts a board on a wall. `ry` orients it to face into the room. */
function mount(scene, group, { x, y, z, ry }) {
  group.position.set(x, y, z);
  group.rotation.y = ry;
  scene.add(group);
}

function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

function clampLines(ctx, text, x, y, maxW, lh, maxLines) {
  const words = text.replace(/\s+/g, ' ').split(' ');
  let line = '';
  let lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxW && line) {
      lines++;
      if (lines === maxLines) {
        ctx.fillText(`${line}\u2026`, x, y);
        return y + lh;
      }
      ctx.fillText(line, x, y);
      y += lh;
      line = words[i];
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lh;
}

// ------------------------------------------------------------ notice board (left wall)
// Typical team routines shown only in empty slots; real notices always take precedence.
export const TEAM_RHYTHM = [
  { kind: 'rhythm', id: 1, title: 'Daily stand-up · 09:30', body: 'At your team table, 15 minutes: yesterday, today, blockers. Use Team tools for async updates.' },
  { kind: 'rhythm', id: 2, title: 'Code review hours · 14:00', body: 'Keep pull requests small. Every PR gets a first review within one working day.' },
  { kind: 'rhythm', id: 3, title: 'Release train · Thu 16:00', body: 'Merges to main freeze at 15:00. Hotfixes follow the on-call runbook.' },
  { kind: 'rhythm', id: 4, title: 'Sprint demo · Fri 16:00', body: 'Show working software on the centre screen. Two minutes per team.' },
  { kind: 'rhythm', id: 5, title: 'Lunch & learn · Wed 13:00', body: 'Common area. Bring a 20-minute topic: a tool, a bug story or a design idea.' },
  { kind: 'rhythm', id: 6, title: 'Retro · every 2nd Fri', body: 'After the demo: what went well, what to change, one action per team.' },
];
export const TEAM_VALUES = ['Ship small, ship often', 'Review kindly, review fast', 'Leave the code better than you found it', 'Ask early, help often'];
export function buildNoticeBoard(scene) {
  const W = 10;
  const H = 5;
  const c = makeCanvas(1280, 640);
  const group = new THREE.Group();
  const board = boardMesh(c.tex, W, H, 'notice');
  group.add(board, frame(W, H));
  mount(scene, group, { x: -ROOM.w / 2 + 0.08, y: 4.3, z: 1, ry: Math.PI / 2 });

  const PAPER = { system: '#e0f2fe', announcement: '#fef9c3', event: '#fce7f3', rhythm: '#dcfce7' };
  function update(notices, nameOf) {
    const cards = [...notices.slice(0, 6), ...TEAM_RHYTHM.slice(0, Math.max(0, 6 - notices.length))];
    const { ctx } = c;
    ctx.fillStyle = '#b5835a';
    ctx.fillRect(0, 0, 1280, 640);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = `rgba(${Math.random() > 0.5 ? '90,60,30' : '230,190,140'},0.15)`;
      ctx.fillRect(Math.random() * 1280, Math.random() * 640, 3, 3);
    }
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 1280, 64);
    ctx.fillStyle = '#fbbf24';
    ctx.font = `bold 34px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText('NOTICE BOARD', 28, 44);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `20px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText('Click to read · Announcements from your instructor', 1252, 42);
    ctx.textAlign = 'left';

    cards.forEach((n, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 30 + col * 412;
      const y = 86 + row * 274;
      const tilt = ((n.id * 37) % 7 - 3) * 0.006;
      ctx.save();
      ctx.translate(x + 190, y + 125);
      ctx.rotate(tilt);
      ctx.translate(-190, -125);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(6, 8, 380, 250);
      ctx.fillStyle = PAPER[n.kind] ?? PAPER.announcement;
      ctx.fillRect(0, 0, 380, 250);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(190, 14, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 26px ${SANS}`;
      const by = clampLines(ctx, n.title, 18, 52, 344, 30, 2);
      ctx.font = `20px ${SANS}`;
      ctx.fillStyle = '#334155';
      clampLines(ctx, n.body, 18, by + 4, 344, 25, Math.max(2, Math.floor((214 - by) / 25)));
      ctx.fillStyle = '#64748b';
      ctx.font = `16px ${SANS}`;
      const who = n.kind === 'rhythm' ? 'Team rhythm' : n.kind === 'system' ? 'Training-Mates' : (n.authorName ?? nameOf(n.authorId) ?? 'Staff');
      ctx.fillText(n.kind === 'rhythm' ? who : `${who} · ${ago(n.createdAt)}`, 18, 238);
      ctx.restore();
    });
    c.tex.needsUpdate = true;
  }
  update([], () => null);
  return { mesh: board, update };
}

// ------------------------------------------------------------ task board (right wall)
export function buildTaskBoard(scene) {
  const W = 10;
  const H = 5;
  const c = makeCanvas(1280, 640);
  const group = new THREE.Group();
  const board = boardMesh(c.tex, W, H, 'tasks');
  group.add(board, frame(W, H));
  mount(scene, group, { x: ROOM.w / 2 - 0.08, y: 4.3, z: 1, ry: -Math.PI / 2 });

  const NOTE = { high: '#fecaca', medium: '#fef08a', low: '#e2e8f0' };
  function update(tasks, nameOf, podName) {
    const { ctx } = c;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 1280, 640);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 1280, 64);
    ctx.fillStyle = '#22d3ee';
    ctx.font = `bold 34px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText('TASK BOARD', 28, 44);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `20px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${tasks.filter((t) => t.status !== 'done').length} open · click to manage`, 1252, 42);
    ctx.textAlign = 'left';

    Object.entries(TASK_STATUSES).forEach(([key, meta], col) => {
      const x = 16 + col * 316;
      const list = tasks.filter((t) => t.status === key);
      ctx.fillStyle = meta.color;
      ctx.fillRect(x, 78, 300, 6);
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 24px ${SANS}`;
      ctx.fillText(`${meta.label} (${list.length})`, x + 4, 116);
      list.slice(0, 5).forEach((t, i) => {
        const y = 132 + i * 100;
        ctx.fillStyle = NOTE[t.priority] ?? NOTE.medium;
        ctx.fillRect(x, y, 300, 90);
        ctx.fillStyle = PRIORITIES[t.priority]?.color ?? '#94a3b8';
        ctx.fillRect(x, y, 6, 90);
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold 19px ${SANS}`;
        clampLines(ctx, t.title, x + 14, y + 28, 276, 22, 2);
        ctx.fillStyle = '#475569';
        ctx.font = `16px ${SANS}`;
        const who = t.assigneeId ? nameOf(t.assigneeId) : (t.podId ? podName(t.podId) : 'Unassigned');
        ctx.fillText(who ?? 'Unassigned', x + 14, y + 80);
      });
      if (list.length > 5) {
        ctx.fillStyle = '#64748b';
        ctx.font = `18px ${SANS}`;
        ctx.fillText(`+${list.length - 5} more`, x + 6, 640 - 12);
      }
      if (!list.length) {
        ctx.setLineDash([8, 8]);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 4, 136, 292, 84);
        ctx.setLineDash([]);
        ctx.fillStyle = '#94a3b8';
        ctx.font = `17px ${SANS}`;
        ctx.fillText('Nothing here yet · WIP limit 3', x + 18, 184);
      }
    });
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 598, 1280, 42);
    ctx.fillStyle = '#334155';
    ctx.font = `17px ${SANS}`;
    ctx.fillText('Definition of done: reviewed  ·  tests green  ·  deployed to staging  ·  demo-ready', 20, 626);
    c.tex.needsUpdate = true;
  }
  update([], () => null, () => null);
  return { mesh: board, update };
}

// ------------------------------------------------------------ fun / kudos wall (back wall)
const JOKES = [
  'There are 10 kinds of people: those who get binary and those who don\u2019t.',
  'It works on my machine \u2014 now let\u2019s find out why.',
  'A SQL query walks into a bar, sees two tables and asks: can I JOIN you?',
  'git commit -m "fixed it" \u2014 narrator: it was not fixed.',
  'Debugging: being the detective in a crime movie where you are also the murderer.',
];

export function buildFunWall(scene) {
  const W = 9;
  const H = 4.2;
  const c = makeCanvas(1152, 540);
  const group = new THREE.Group();
  const board = boardMesh(c.tex, W, H, 'fun');
  group.add(board, frame(W, H));
  mount(scene, group, { x: 0, y: 3.3, z: ROOM.d / 2 - 0.08, ry: Math.PI });

  const NOTES = ['#fde68a', '#bbf7d0', '#bfdbfe', '#fbcfe8', '#ddd6fe', '#fed7aa'];
  function update(kudos, nameOf) {
    const { ctx } = c;
    const g = ctx.createLinearGradient(0, 0, 1152, 540);
    g.addColorStop(0, '#111827');
    g.addColorStop(1, '#1e1b4b');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1152, 540);
    ctx.textAlign = 'left';
    ctx.shadowColor = '#f472b6';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#f9a8d4';
    ctx.font = `bold 44px ${SANS}`;
    ctx.fillText('KUDOS WALL', 28, 58);
    ctx.shadowColor = '#22d3ee';
    ctx.fillStyle = '#67e8f9';
    ctx.textAlign = 'right';
    ctx.fillText('ship it.', 1124, 58);
    ctx.shadowBlur = 0;
    ctx.textAlign = 'left';

    kudos.slice(0, 8).forEach((k, i) => {
      const x = 24 + (i % 4) * 280;
      const y = 86 + Math.floor(i / 4) * 190;
      ctx.save();
      ctx.translate(x + 130, y + 85);
      ctx.rotate(((k.id * 53) % 9 - 4) * 0.01);
      ctx.translate(-130, -85);
      ctx.fillStyle = NOTES[k.id % NOTES.length];
      ctx.fillRect(0, 0, 260, 170);
      ctx.fillStyle = '#0f172a';
      ctx.font = `bold 18px ${SANS}`;
      ctx.fillText(`${nameOf(k.fromId) ?? 'Someone'} \u2192 ${nameOf(k.toId) ?? 'someone'}`.slice(0, 30), 12, 28);
      ctx.font = `21px ${HAND}`;
      clampLines(ctx, k.message, 12, 62, 236, 26, 4);
      ctx.restore();
    });
    if (!kudos.length) {
      TEAM_VALUES.forEach((value, i) => {
        const x = 24 + i * 280;
        ctx.fillStyle = NOTES[i % NOTES.length];
        ctx.fillRect(x, 96, 260, 150);
        ctx.fillStyle = '#0f172a';
        ctx.font = `bold 15px ${SANS}`;
        ctx.fillText('TEAM VALUES', x + 12, 120);
        ctx.font = `24px ${HAND}`;
        clampLines(ctx, value, x + 12, 156, 236, 30, 3);
      });
      ctx.fillStyle = '#e2e8f0';
      ctx.font = `28px ${HAND}`;
      ctx.fillText('Click here to thank a mate - your kudos goes up first!', 40, 330);
    }
    ctx.fillStyle = '#94a3b8';
    ctx.font = `italic 19px ${SANS}`;
    const joke = JOKES[new Date().getDate() % JOKES.length];
    ctx.fillText(`Dev joke of the day: ${joke}`.slice(0, 110), 28, 520);
    c.tex.needsUpdate = true;
  }
  update([], () => null);
  return { mesh: board, update };
}

// ------------------------------------------------------------ team week calendar (right wall)
const WEEK = [
  ['Mon', [[9.5, 'Stand-up'], [11, 'Sprint planning'], [14, 'Review hours']]],
  ['Tue', [[9.5, 'Stand-up'], [11, 'Design review'], [14, 'Review hours'], [16, 'Pairing hour']]],
  ['Wed', [[9.5, 'Stand-up'], [13, 'Lunch & learn'], [14, 'Review hours']]],
  ['Thu', [[9.5, 'Stand-up'], [14, 'Review hours'], [15, 'Merge freeze'], [16, 'Release train']]],
  ['Fri', [[9.5, 'Stand-up'], [14, 'Review hours'], [16, 'Sprint demo'], [16.75, 'Retro (alt. weeks)']]],
];

export function buildTeamCalendar(scene) {
  const W = 8;
  const H = 4.4;
  const c = makeCanvas(1024, 564);
  const group = new THREE.Group();
  group.add(boardMesh(c.tex, W, H, 'calendar'), frame(W, H));
  mount(scene, group, { x: ROOM.w / 2 - 0.08, y: 4.3, z: 11.5, ry: -Math.PI / 2 });
  let lastMinute = -1;
  function draw(now = new Date()) {
    const { ctx } = c;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 1024, 564);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 1024, 60);
    ctx.fillStyle = '#a5f3fc';
    ctx.font = `bold 30px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText('TEAM WEEK', 24, 41);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `20px ${SANS}`;
    ctx.textAlign = 'right';
    ctx.fillText(now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' }), 1000, 40);
    ctx.textAlign = 'left';
    const today = now.getDay() - 1;
    const hours = now.getHours() + now.getMinutes() / 60;
    WEEK.forEach(([day, events], col) => {
      const x = 16 + col * 200;
      const isToday = col === today;
      ctx.fillStyle = isToday ? '#cffafe' : '#eef2f7';
      ctx.fillRect(x, 74, 192, 474);
      ctx.fillStyle = isToday ? '#0e7490' : '#334155';
      ctx.font = `bold 22px ${SANS}`;
      ctx.fillText(isToday ? `${day} \u00b7 today` : day, x + 12, 104);
      events.forEach(([at, label], i) => {
        const y = 122 + i * 96;
        const past = isToday && hours > at + 0.75;
        const live = isToday && hours >= at && hours <= at + 0.75;
        ctx.fillStyle = live ? '#22d3ee' : past ? '#e2e8f0' : '#ffffff';
        ctx.fillRect(x + 8, y, 176, 82);
        ctx.fillStyle = past && !live ? '#94a3b8' : '#0f172a';
        ctx.font = `bold 17px ${SANS}`;
        const hh = Math.floor(at);
        ctx.fillText(`${String(hh).padStart(2, '0')}:${String(Math.round((at - hh) * 60)).padStart(2, '0')}${live ? '  NOW' : ''}`, x + 18, y + 30);
        ctx.font = `19px ${SANS}`;
        clampLines(ctx, label, x + 18, y + 58, 158, 22, 1);
      });
    });
    c.tex.needsUpdate = true;
  }
  draw();
  return {
    update() {
      const now = new Date();
      if (now.getMinutes() === lastMinute) return;
      lastMinute = now.getMinutes();
      draw(now);
    },
  };
}

// ------------------------------------------------------------ gates (back wall)
function signTexture(text, color) {
  const c = makeCanvas(512, 128);
  c.ctx.fillStyle = '#0b1020';
  c.ctx.fillRect(0, 0, 512, 128);
  c.ctx.shadowColor = color;
  c.ctx.shadowBlur = 24;
  c.ctx.fillStyle = color;
  c.ctx.font = `bold 72px ${SANS}`;
  c.ctx.textAlign = 'center';
  c.ctx.fillText(text, 256, 92);
  return c.tex;
}

export const GATES = [
  { x: -9, label: 'ENTRY', color: '#34d399' },
  { x: 9, label: 'EXIT', color: '#f87171' },
];

export function buildGates(scene) {
  const z = ROOM.d / 2;
  const doors = [];
  for (const g of GATES) {
    const group = new THREE.Group();
    group.position.set(g.x, 0, z - 0.05);
    group.rotation.y = Math.PI;
    const hinges = [-1, 1].map((side) => {
      const hinge = new THREE.Group();
      hinge.position.set(side * 1.5, 0, 0);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 5), std(0x243b45, { roughness: 0.3, metalness: 0.4, side: THREE.DoubleSide }));
      door.position.set(-side * 0.75, 2.5, 0);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 3.6), new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
      glass.position.set(-side * 0.75, 2.7, 0.01);
      hinge.add(door, glass);
      return hinge;
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), new THREE.MeshBasicMaterial({ map: signTexture(g.label, g.color), toneMapped: false }));
    sign.position.set(0, 5.5, 0.01);
    const mat = new THREE.MeshBasicMaterial({ color: g.color, transparent: true, opacity: 0.25 });
    const mat2 = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.4), mat);
    mat2.rotation.x = -Math.PI / 2;
    mat2.position.set(0, 0.02, 0.8);
    group.add(...hinges, sign, mat2);
    scene.add(group);
    doors.push({ x: g.x, hinges });
  }
  return {
    update(dt, positions) {
      for (const door of doors) {
        const open = positions.some((position) => Math.hypot(position.x - door.x, position.z - z) < 3);
        door.hinges.forEach((hinge, index) => {
          const target = open ? (index === 0 ? -1.3 : 1.3) : 0;
          hinge.rotation.y += (target - hinge.rotation.y) * (1 - Math.exp(-dt * 5));
        });
      }
    },
  };
}

// ------------------------------------------------------------ lounge presence positions
export const LOUNGE_SPOTS = [[-16.2, -13.4, 2.4], [-14.6, -12.4, 3.6], [-17.6, -11.8, 2.0], [-15.4, -11, 2.9], [-13.4, -13.8, 4.4], [-18.2, -13.6, 1.4], [-12.6, -11.6, 4.0], [-16.8, -10, 2.6]];
