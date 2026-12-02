import { makeCanvas, wrapText, rand } from './util.js';
import { SLIDES } from '../content.js';

const SANS = '-apple-system, "Segoe UI", sans-serif';

const KW_CTRL = new Set('return import from if else elif for in while try except raise with as await async yield not and or export'.split(' '));
const KW = new Set('def class const let function new public private interface type lambda None True False self this on jobs steps uses run name needs'.split(' '));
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

/** Animated editor / terminal that "types" source code, with AI ghost-text completion. */
export class CodeScreen {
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
    if (this.terminal) {
      if (rand() < 0.35) this.advanceLine();
    } else {
      this.charIdx += this.speed + Math.floor(rand() * 2);
      if (this.charIdx >= this.source[this.srcIdx].length) this.advanceLine();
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
    ctx.font = `${Math.round(font * 0.9)}px ${SANS}`;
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
        ctx.fillStyle = 'rgba(160,160,160,0.45)';
        ctx.fillText(this.source[this.srcIdx].slice(this.charIdx), x, y);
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

export function lockScreenTexture() {
  const { ctx, tex } = makeCanvas(320, 200);
  const g = ctx.createLinearGradient(0, 0, 320, 200);
  g.addColorStop(0, '#111827');
  g.addColorStop(1, '#1e1b4b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 320, 200);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.strokeRect(146, 92, 28, 22);
  ctx.beginPath();
  ctx.arc(160, 92, 10, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = '#94a3b8';
  ctx.font = `14px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('Away', 160, 142);
  return tex;
}

export function standbyTexture(title) {
  const { ctx, tex } = makeCanvas(1024, 580);
  ctx.fillStyle = '#05070d';
  ctx.fillRect(0, 0, 1024, 580);
  ctx.fillStyle = '#1f2a44';
  ctx.font = `bold 64px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(title, 512, 300);
  return tex;
}

export class SlideScreen {
  constructor() {
    Object.assign(this, makeCanvas(1024, 580));
    this.duration = 9;
    this.footer = 'Training-Mates';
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
    ctx.lineWidth = 1;
    for (let x = 0; x < 1024; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 580); ctx.stroke(); }
    for (let y = 0; y < 580; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1024, y); ctx.stroke(); }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#22d3ee';
    ctx.font = `bold 20px ${SANS}`;
    ctx.fillText(s.kicker, 60, 80);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 46px ${SANS}`;
    const y = wrapText(ctx, s.title, 60, 136, 560, 54);
    ctx.font = `24px ${SANS}`;
    s.bullets.forEach((b, i) => {
      ctx.globalAlpha = Math.min(1, Math.max(0, p * 8 - i * 0.6));
      ctx.fillStyle = '#34d399';
      ctx.fillText('\u2713', 64, y + 26 + i * 50);
      ctx.fillStyle = '#dbe4ff';
      ctx.fillText(b, 100, y + 26 + i * 50);
    });
    ctx.globalAlpha = 1;

    const layers = [3, 5, 5, 2];
    const nodes = layers.map((n, li) => Array.from({ length: n }, (_, ni) => [700 + li * 90, 290 + (ni - (n - 1) / 2) * 62]));
    ctx.lineWidth = 1.5;
    for (let li = 0; li < nodes.length - 1; li++) {
      for (const [ax, ay] of nodes[li]) {
        for (const [bx, by] of nodes[li + 1]) {
          const pulse = (Math.sin(t * 3 - li * 1.2 + ay * 0.02 + by * 0.03) + 1) / 2;
          ctx.strokeStyle = `rgba(34,211,238,${0.08 + pulse * 0.35})`;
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
    ctx.font = `16px ${SANS}`;
    ctx.fillText(this.footer, 24, 570);
    ctx.textAlign = 'right';
    ctx.fillText(`${idx + 1} / ${SLIDES.length}`, 1000, 570);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(0, 544, 1024 * p, 4);
    this.tex.needsUpdate = true;
  }
}

/** Live classroom dashboard driven by real state (online users, seats, messages). */
export class DashboardScreen {
  constructor(getStats) {
    Object.assign(this, makeCanvas(1024, 580));
    this.getStats = getStats;
    this.history = Array.from({ length: 40 }, () => 0);
    this.sampleT = 0;
  }

  draw(t) {
    const { ctx } = this;
    const s = this.getStats();
    if (t - this.sampleT > 2) {
      this.sampleT = t;
      this.history.push(s.online);
      this.history.shift();
    }
    ctx.fillStyle = '#0a0f1e';
    ctx.fillRect(0, 0, 1024, 580);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 30px ${SANS}`;
    ctx.fillText('Live Classroom', 40, 58);
    ctx.fillStyle = Math.sin(t * 4) > 0 ? '#ef4444' : '#7f1d1d';
    ctx.beginPath(); ctx.arc(282, 48, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fca5a5';
    ctx.font = `bold 16px ${SANS}`;
    ctx.fillText('LIVE', 297, 54);

    const kpis = [
      ['Online now', String(s.online), '#22d3ee'],
      ['Seated', `${s.seated}/${s.capacity}`, '#818cf8'],
      ['Messages today', String(s.messagesToday), '#34d399'],
      ['Tables', String(s.pods.length), '#f472b6'],
    ];
    kpis.forEach(([label, val, c], i) => {
      const x = 40 + i * 240;
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath(); ctx.roundRect(x, 86, 220, 100, 14); ctx.fill();
      ctx.fillStyle = c; ctx.fillRect(x, 86, 4, 100);
      ctx.fillStyle = '#8c9bc0'; ctx.font = `16px ${SANS}`;
      ctx.fillText(label, x + 20, 118);
      ctx.fillStyle = '#ffffff'; ctx.font = `bold 38px ${SANS}`;
      ctx.fillText(val, x + 20, 166);
    });

    ctx.fillStyle = '#cbd5ff'; ctx.font = `18px ${SANS}`;
    ctx.fillText('Table occupancy', 40, 230);
    s.pods.slice(0, 6).forEach((pod, i) => {
      const y = 250 + i * 50;
      ctx.fillStyle = '#8c9bc0'; ctx.font = `15px ${SANS}`;
      ctx.fillText(pod.name.slice(0, 14), 40, y + 18);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath(); ctx.roundRect(160, y + 2, 280, 22, 11); ctx.fill();
      ctx.fillStyle = pod.color;
      ctx.beginPath(); ctx.roundRect(160, y + 2, Math.max(22, 280 * (pod.members / pod.capacity)), 22, 11); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${pod.members}/${pod.capacity}`, 452, y + 19);
    });

    ctx.fillStyle = '#cbd5ff'; ctx.font = `18px ${SANS}`;
    ctx.fillText('Engineers online', 540, 230);
    const cx = 540, cy = 250, cw = 444, ch = 290;
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    ctx.beginPath(); ctx.roundRect(cx, cy, cw, ch, 12); ctx.fill();
    const max = Math.max(5, s.total);
    const pts = this.history.map((v, i) => [cx + (i / (this.history.length - 1)) * cw, cy + ch - (v / max) * (ch - 20)]);
    const grad = ctx.createLinearGradient(0, cy, 0, cy + ch);
    grad.addColorStop(0, 'rgba(34,211,238,0.35)');
    grad.addColorStop(1, 'rgba(34,211,238,0)');
    ctx.beginPath();
    ctx.moveTo(pts[0][0], cy + ch);
    pts.forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.lineTo(pts.at(-1)[0], cy + ch);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 3; ctx.stroke(); ctx.lineWidth = 1;
    this.tex.needsUpdate = true;
  }
}
