import pptxgen from 'pptxgenjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), 'assets');
const output = path.dirname(fileURLToPath(import.meta.url));
const image = (name) => path.join(assets, name);
const COLORS = {
  ink: '10212B', paper: 'F5F7F4', white: 'FFFFFF', muted: '64747A', line: 'D9E1DE',
  teal: '177E78', aqua: 'B8E5DC', coral: 'E87662', gold: 'E0B45C', dark: '0B1720',
  green: '4A8A67', blue: '5B7FA5', red: 'B94A48', soft: 'E9EFEC',
};
const W = 13.333;
const H = 7.5;
const FONT = 'Aptos';
const HEAD = 'Aptos Display';

function presentation(title, subject) {
  const pptx = new pptxgen();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'Training-Mates';
  pptx.subject = subject;
  pptx.title = title;
  pptx.company = 'Training-Mates';
  pptx.lang = 'en-US';
  pptx.theme = { headFontFace: HEAD, bodyFontFace: FONT, lang: 'en-US' };
  pptx.defineSlideMaster({
    title: 'BASE',
    background: { color: COLORS.paper },
    objects: [
      { rect: { x: 0, y: 0, w: 0.13, h: H, fill: { color: COLORS.teal }, line: { color: COLORS.teal } } },
      { line: { x: 0.58, y: 7.08, w: 12.2, h: 0, line: { color: COLORS.line, width: 0.8 } } },
      { text: { text: 'TRAINING-MATES  /  PRODUCT WORKSPACE', options: { x: 0.6, y: 7.13, w: 6.8, h: 0.17, fontFace: FONT, fontSize: 8, color: COLORS.muted, margin: 0 } } },
      { slideNumber: { x: 12.1, y: 7.12, w: 0.55, h: 0.19, color: COLORS.muted, fontFace: FONT, fontSize: 8, align: 'right', margin: 0 } },
    ],
    slideNumber: { x: 12.1, y: 7.12, w: 0.55, h: 0.19, color: COLORS.muted, fontFace: FONT, fontSize: 8 },
  });
  return pptx;
}

function text(slide, value, x, y, w, h, style = {}) {
  slide.addText(value, {
    x, y, w, h, fontFace: FONT, fontSize: 16, color: COLORS.ink,
    margin: 0, breakLine: false, valign: 'mid', fit: 'shrink',
    ...style,
  });
}

function box(slide, x, y, w, h, fill = COLORS.white, line = COLORS.line, radius = 0.08) {
  slide.addShape('roundRect', {
    x, y, w, h, rectRadius: radius,
    fill: { color: fill }, line: { color: line, width: 0.8 },
  });
}

function heading(slide, eyebrow, title, subtitle = '') {
  text(slide, eyebrow.toUpperCase(), 0.68, 0.35, 10.8, 0.26, { fontSize: 10, bold: true, color: COLORS.teal, charSpacing: 1.1 });
  text(slide, title, 0.68, 0.7, 11.9, 0.58, { fontFace: HEAD, fontSize: 29, bold: true });
  if (subtitle) text(slide, subtitle, 0.7, 1.34, 11.8, 0.38, { fontSize: 13, color: COLORS.muted, valign: 'top' });
}

function addImage(slide, path, x, y, w, h) {
  slide.addImage({ path, x, y, w, h });
}

function tag(slide, label, x, y, w, color = COLORS.teal) {
  box(slide, x, y, w, 0.34, color, color, 0.1);
  text(slide, label, x + 0.1, y + 0.015, w - 0.2, 0.28, { fontSize: 9, bold: true, color: COLORS.white, align: 'center' });
}

function bulletRows(slide, rows, x, y, w, opts = {}) {
  const gap = opts.gap ?? 0.83;
  rows.forEach((row, i) => {
    const top = y + i * gap;
    slide.addShape('ellipse', { x, y: top + 0.08, w: 0.13, h: 0.13, fill: { color: opts.dot ?? COLORS.coral }, line: { color: opts.dot ?? COLORS.coral } });
    text(slide, row, x + 0.27, top, w - 0.27, opts.height ?? 0.55, { fontSize: opts.fontSize ?? 15, valign: 'top' });
  });
}

function productPitch() {
  const pptx = presentation('Training-Mates | Product & Member Guide', 'Non-technical product pitch and member onboarding');
  let slide = pptx.addSlide();
  addImage(slide, image('classroom-overview.png'), 0, 0, W, H);
  slide.addShape('rect', { x: 0, y: 0, w: W, h: H, fill: { color: COLORS.dark, transparency: 24 }, line: { color: COLORS.dark, transparency: 100 } });
  slide.addShape('rect', { x: 0.72, y: 0.72, w: 0.12, h: 1.45, fill: { color: COLORS.coral }, line: { color: COLORS.coral } });
  text(slide, 'TRAINING-MATES', 1.05, 0.76, 8.3, 0.35, { fontSize: 13, bold: true, color: COLORS.aqua, charSpacing: 1.4 });
  text(slide, 'A shared workspace\nfor teams that build together', 1.02, 1.22, 8.4, 1.75, { fontFace: HEAD, fontSize: 34, bold: true, color: COLORS.white, valign: 'top' });
  text(slide, 'Spatial presence, everyday workflows, and a practical path to enterprise collaboration.', 1.05, 3.2, 7.2, 0.76, { fontSize: 18, color: COLORS.white, valign: 'top' });
  tag(slide, 'CURRENT PRODUCT · LOCAL DEMO', 1.05, 4.2, 2.55, COLORS.teal);
  text(slide, 'Product concept and prototype status: December 2026', 1.06, 6.72, 7.6, 0.28, { fontSize: 10, color: COLORS.white });

  slide = pptx.addSlide('BASE');
  heading(slide, 'The opportunity', 'Work tools help teams execute. Shared context helps them connect.', 'A product hypothesis to validate with design partners, not a claim of proven customer outcomes.');
  const gaps = [
    ['Fragmented context', 'Work chat, tasks, team presence and casual coordination live in separate places.'],
    ['Meeting-heavy coordination', 'People need a lightweight way to find the right teammate and unblock work.'],
    ['Manager visibility trade-off', 'Leaders need useful team signals without turning collaboration into surveillance.'],
  ];
  gaps.forEach(([title, detail], i) => {
    const x = 0.72 + i * 4.18;
    box(slide, x, 2.05, 3.76, 2.25, COLORS.white);
    text(slide, `0${i + 1}`, x + 0.22, 2.28, 0.5, 0.4, { fontSize: 13, bold: true, color: COLORS.coral });
    text(slide, title, x + 0.22, 2.84, 3.3, 0.46, { fontFace: HEAD, fontSize: 20, bold: true, valign: 'top' });
    text(slide, detail, x + 0.22, 3.42, 3.27, 0.68, { fontSize: 13, color: COLORS.muted, valign: 'top' });
  });
  text(slide, 'Validation question: does a shared spatial layer improve belonging, speed-to-help and team clarity enough to earn a place in the daily toolset?', 0.85, 5.1, 11.3, 0.8, { fontFace: HEAD, fontSize: 21, bold: true, color: COLORS.teal, align: 'center' });

  slide = pptx.addSlide('BASE');
  heading(slide, 'The product', 'One room. A useful daily loop.', 'Presence is the entry point; the value comes from team work that persists after someone leaves the room.');
  const loop = [
    ['ARRIVE', 'See teammates, status and your team table.'],
    ['COORDINATE', 'Chat, greet, ask for help and share a stand-up.'],
    ['EXECUTE', 'Track tasks, notices, quizzes and decisions.'],
    ['RESET', 'Focus, take a virtual break, then reconnect.'],
  ];
  loop.forEach(([label, detail], i) => {
    const x = 0.72 + i * 3.12;
    box(slide, x, 2.2, 2.76, 2.42, i === 1 ? 'E4F1EC' : COLORS.white);
    slide.addShape('ellipse', { x: x + 0.2, y: 2.45, w: 0.5, h: 0.5, fill: { color: [COLORS.teal, COLORS.coral, COLORS.gold, COLORS.blue][i] }, line: { color: [COLORS.teal, COLORS.coral, COLORS.gold, COLORS.blue][i] } });
    text(slide, String(i + 1), x + 0.2, 2.46, 0.5, 0.48, { fontSize: 13, bold: true, color: COLORS.white, align: 'center' });
    text(slide, label, x + 0.2, 3.2, 2.3, 0.35, { fontSize: 12, bold: true, color: COLORS.teal });
    text(slide, detail, x + 0.2, 3.63, 2.3, 0.7, { fontSize: 14, valign: 'top' });
  });
  text(slide, 'Persistent tools: accounts · teams · tasks · chat · quizzes · polls · stand-ups', 1.3, 5.25, 10.8, 0.42, { fontSize: 16, bold: true, align: 'center', color: COLORS.ink });

  slide = pptx.addSlide('BASE');
  heading(slide, 'Inside the workspace', 'A shared space with recognizable team anchors', 'Room and presence features are working in the local prototype; the city backdrop is a still licensed photograph.');
  addImage(slide, image('classroom-overview.png'), 0.72, 1.95, 7.55, 4.25);
  box(slide, 8.62, 2.0, 3.92, 0.92, 'E4F1EC');
  text(slide, 'TEAM TABLES', 8.88, 2.18, 3.35, 0.24, { fontSize: 10, bold: true, color: COLORS.teal });
  text(slide, 'Find your group and move between seats.', 8.88, 2.46, 3.28, 0.32, { fontSize: 13 });
  box(slide, 8.62, 3.15, 3.92, 0.92, 'FFF0E8');
  text(slide, 'WALL BOARDS', 8.88, 3.32, 3.35, 0.24, { fontSize: 10, bold: true, color: COLORS.coral });
  text(slide, 'Notices, tasks, kudos and team rhythm.', 8.88, 3.6, 3.28, 0.32, { fontSize: 13 });
  box(slide, 8.62, 4.3, 3.92, 0.92, 'F4EEDC');
  text(slide, 'COMMON AREA', 8.88, 4.47, 3.35, 0.24, { fontSize: 10, bold: true, color: '956F1D' });
  text(slide, 'Chess and virtual refreshment breaks.', 8.88, 4.75, 3.28, 0.32, { fontSize: 13 });
  text(slide, 'Characters are stylized procedural geometry, not photorealistic human models.', 8.62, 5.62, 3.75, 0.48, { fontSize: 11, color: COLORS.muted, valign: 'top' });

  slide = pptx.addSlide('BASE');
  heading(slide, 'Work that persists', 'Coordination tools live beside spatial presence', 'Workflows are backed by the local application database; visual terminal output is clearly simulated.');
  addImage(slide, image('laptop-tools.png'), 0.72, 2.08, 3.42, 1.92);
  addImage(slide, image('focus-timer.png'), 4.28, 2.08, 3.42, 1.92);
  text(slide, 'TERMINAL · SIMULATED OUTPUT', 0.76, 4.15, 3.3, 0.25, { fontSize: 9, bold: true, color: COLORS.teal });
  text(slide, 'FOCUS TIMER · 25 MINUTES', 4.32, 4.15, 3.3, 0.25, { fontSize: 9, bold: true, color: COLORS.teal });
  const tools = [
    'Chat: Announcements, Everyone, My table and Direct',
    'Tasks, notices, kudos and team quizzes',
    'Team polls and async daily stand-up',
    'Focus timer and private local-device notes',
  ];
  bulletRows(slide, tools, 8.36, 2.25, 4.05, { gap: 0.78, fontSize: 13, height: 0.56, dot: COLORS.teal });
  tag(slide, 'TERMINAL OUTPUT IS SIMULATED', 8.4, 5.65, 2.73, COLORS.coral);

  slide = pptx.addSlide('BASE');
  heading(slide, 'Roles and reach', 'Different responsibilities, explicit access boundaries');
  const roles = [
    ['MEMBER', 'Find teammates, chat, focus, use team tools and join activities.', COLORS.teal],
    ['TEAM LEAD', 'Coordinate a team, manage its tasks and prepare team quiz drafts.', COLORS.blue],
    ['INSTRUCTOR', 'Guide the room, publish notices and manage learning workflows.', COLORS.coral],
    ['APP ADMIN', 'Provision accounts, manage organisation settings and review authorized audit activity.', '735D91'],
  ];
  roles.forEach(([role, desc, color], i) => {
    const x = 0.72 + (i % 2) * 6.12;
    const y = 2.05 + Math.floor(i / 2) * 1.72;
    box(slide, x, y, 5.62, 1.38, COLORS.white);
    tag(slide, role, x + 0.2, y + 0.2, role === 'APP ADMIN' ? 1.43 : 1.22, color);
    text(slide, desc, x + 1.75, y + 0.22, 3.56, 0.88, { fontSize: 14, valign: 'top' });
  });
  text(slide, 'Admin-created accounts receive a one-time password, change it at first sign-in and complete character setup. Existing user passwords are never placed in these decks.', 0.8, 5.85, 11.4, 0.58, { fontSize: 12, color: COLORS.muted, align: 'center' });

  slide = pptx.addSlide('BASE');
  heading(slide, 'Trust by design', 'Useful team awareness without private-message access', 'The current model is single-organisation and role-based; enterprise identity and tenant isolation are future gates.');
  const trust = [
    ['Private channels stay private', 'Direct messages are readable only by their participants; admins do not read DMs.'],
    ['Mate searches approved help', 'Only reviewed documentation is indexed. Admin articles are filtered server-side by role.'],
    ['External generation is opt-in', 'Local retrieval is default; an external answer shares the question and matched excerpts only after consent.'],
    ['No surveillance claims', 'Visible presence is collaboration context, not a measurement of productivity or work quality.'],
  ];
  trust.forEach(([title, detail], i) => {
    const y = 2.03 + i * 0.98;
    text(slide, title, 0.82, y, 3.2, 0.34, { fontFace: HEAD, fontSize: 17, bold: true, color: COLORS.teal });
    text(slide, detail, 4.1, y, 7.75, 0.52, { fontSize: 14, color: COLORS.ink, valign: 'top' });
    if (i < trust.length - 1) slide.addShape('line', { x: 0.82, y: y + 0.69, w: 11.0, h: 0, line: { color: COLORS.line, width: 0.8 } });
  });

  slide = pptx.addSlide('BASE');
  heading(slide, 'PART II · MEMBER FIRST DAY', 'Start with four familiar controls', 'The app uses icon rails to keep the shared room visible. Hover over an icon for its label.');
  const controls = [
    ['01', 'PROFILE', 'Top-right avatar: status, account, room views and display settings.'],
    ['02', 'LEFT RAIL', 'Arrow pad to walk; Orbit, TPP and FPP to change your view.'],
    ['03', 'RIGHT RAIL', 'My seat, My laptop, Common area, Games, Team tools, Quizzes and boards.'],
    ['04', 'MATE', 'Bottom-left guide: ask about product workflows in your own words.'],
  ];
  controls.forEach(([num, label, detail], i) => {
    const x = 0.72 + (i % 2) * 6.12;
    const y = 2.05 + Math.floor(i / 2) * 1.85;
    box(slide, x, y, 5.66, 1.5, COLORS.white);
    text(slide, num, x + 0.22, y + 0.18, 0.72, 0.45, { fontFace: HEAD, fontSize: 22, bold: true, color: COLORS.coral });
    text(slide, label, x + 1.05, y + 0.21, 3.95, 0.32, { fontSize: 11, bold: true, color: COLORS.teal });
    text(slide, detail, x + 1.05, y + 0.63, 4.14, 0.62, { fontSize: 13, valign: 'top' });
  });
  text(slide, 'Start: sign in → change your one-time password → choose a character → enter the classroom.', 0.9, 6.02, 11.4, 0.34, { fontSize: 13, bold: true, align: 'center' });

  slide = pptx.addSlide('BASE');
  heading(slide, 'Member workflow', 'Find the right person, then get back to work');
  const steps = [
    ['Find your table', 'Your home team and seat are ready after onboarding. Use the camera and arrows to look and move.'],
    ['Connect safely', 'Approach a teammate for Wave, Handshake, Message or Profile. Handshakes can be disabled.'],
    ['Coordinate', 'Use My table for your seated table, Everyone for the room, or Direct for one-to-one chat.'],
    ['Make progress', 'Check Tasks, notices, quizzes, polls and stand-up; use focus mode when you need quiet.'],
  ];
  steps.forEach(([title, detail], i) => {
    const y = 1.9 + i * 1.05;
    slide.addShape('ellipse', { x: 0.88, y: y + 0.06, w: 0.44, h: 0.44, fill: { color: [COLORS.teal, COLORS.coral, COLORS.gold, COLORS.blue][i] }, line: { color: [COLORS.teal, COLORS.coral, COLORS.gold, COLORS.blue][i] } });
    text(slide, String(i + 1), 0.88, y + 0.06, 0.44, 0.42, { fontSize: 11, bold: true, color: COLORS.white, align: 'center' });
    text(slide, title, 1.62, y, 2.75, 0.38, { fontFace: HEAD, fontSize: 17, bold: true });
    text(slide, detail, 4.42, y, 7.65, 0.58, { fontSize: 14, valign: 'top' });
  });
  tag(slide, 'MY NOTES ARE LOCAL TO THIS DEVICE', 1.62, 6.25, 3.05, COLORS.blue);

  slide = pptx.addSlide('BASE');
  heading(slide, 'Use the room', 'Common area, chess and short breaks', 'All amenity interactions are visual simulations, not physical services.');
  addImage(slide, image('common-area.png'), 0.72, 1.95, 7.55, 4.24);
  bulletRows(slide, [
    'Choose Common area or walk through either door.',
    'Use Stations for coffee, water, snack, massage chair or sofa.',
    'Open Games to create, join or watch a chess game.',
    'Return to My seat when you are ready to focus.',
  ], 8.62, 2.1, 3.95, { gap: 0.9, fontSize: 13, height: 0.68, dot: COLORS.coral });

  slide = pptx.addSlide('BASE');
  heading(slide, 'Mate · application guide', 'Ask in ordinary language. Check the source.', 'Local retrieval is the default; answers include source article and section labels.');
  addImage(slide, image('mate-rag.png'), 0.72, 1.92, 7.6, 4.28);
  box(slide, 8.65, 2.18, 3.9, 2.55, COLORS.white);
  text(slide, 'Example questions', 8.94, 2.42, 3.24, 0.35, { fontFace: HEAD, fontSize: 18, bold: true });
  bulletRows(slide, ['How do I focus?', 'Where are team tasks?', 'How do I start a chess game?'], 8.95, 2.98, 3.1, { gap: 0.48, fontSize: 12, height: 0.4, dot: COLORS.teal });
  text(slide, 'Mate will say when approved help does not cover a question. Optional external generation shares the question and matched excerpts only after you opt in.', 8.68, 5.12, 3.7, 0.82, { fontSize: 12, color: COLORS.muted, valign: 'top' });

  slide = pptx.addSlide('BASE');
  heading(slide, 'Member reference', 'What is live, what is a simulation');
  const facts = [
    ['SAVED IN THE APP', 'Accounts, teams, tasks, chat, notices, quiz/poll responses, seats and stand-ups.'],
    ['LOCAL TO YOUR DEVICE', 'Notes are kept in this browser; they do not sync to teammates or other devices.'],
    ['VISUAL SIMULATIONS', 'Laptop terminal output, front-screen effects, city panorama and virtual break amenities.'],
    ['ASK YOUR ADMIN', 'Account access, team assignment, feature availability and organisation-specific policies.'],
  ];
  facts.forEach(([title, detail], i) => {
    const y = 1.95 + i * 1.05;
    tag(slide, title, 0.82, y, 2.35, [COLORS.teal, COLORS.blue, COLORS.coral, '735D91'][i]);
    text(slide, detail, 3.5, y - 0.02, 8.2, 0.54, { fontSize: 14, valign: 'top' });
  });

  slide = pptx.addSlide('BASE');
  heading(slide, 'Funding thesis · to validate', 'Build the trust and integration layer before promising enterprise scale', 'No customer traction, market-size or cost-savings figures are claimed in this prototype deck.');
  const work = [
    ['DESIGN PARTNERS', 'Validate daily workflows with product, engineering, operations and support teams.'],
    ['ENTERPRISE TRUST', 'Fund identity, tenant isolation, privacy, security review and accessibility.'],
    ['INTEGRATIONS', 'Prioritize calendar, issue tracking and workforce directory connectors with permission controls.'],
    ['RELIABILITY', 'Measure concurrency, rendering, network and durable storage before deployment expansion.'],
  ];
  work.forEach(([title, detail], i) => {
    const x = 0.76 + (i % 2) * 6.08;
    const y = 2.05 + Math.floor(i / 2) * 1.7;
    box(slide, x, y, 5.55, 1.4, COLORS.white);
    text(slide, title, x + 0.24, y + 0.2, 4.96, 0.3, { fontSize: 10, bold: true, color: COLORS.teal });
    text(slide, detail, x + 0.24, y + 0.62, 4.96, 0.54, { fontSize: 13, valign: 'top' });
  });
  text(slide, 'The ask: a funded discovery/pilot phase with an enterprise sponsor, a security/privacy owner and agreed success criteria.', 1.0, 5.95, 11.3, 0.6, { fontFace: HEAD, fontSize: 17, bold: true, color: COLORS.ink, align: 'center' });

  slide = pptx.addSlide('BASE');
  heading(slide, 'Pilot proposal · not yet run', 'A gated path from prototype to evidence', 'Proposed stages; dates, cohort size and success thresholds need sponsor agreement.');
  const gates = [
    ['01 · DISCOVER', 'Map roles, workflows, data and current tools.'],
    ['02 · HARDEN', 'SSO, tenant scope, privacy, security and accessibility gates.'],
    ['03 · PILOT', 'One bounded team with support, rollback and opt-in feedback.'],
    ['04 · MEASURE', 'Adoption, help-finding time, coordination quality, safety and performance.'],
  ];
  gates.forEach(([title, detail], i) => {
    const x = 0.74 + i * 3.12;
    box(slide, x, 2.22, 2.77, 2.1, i === 3 ? 'E4F1EC' : COLORS.white);
    text(slide, title, x + 0.18, 2.52, 2.38, 0.36, { fontSize: 10, bold: true, color: i === 3 ? COLORS.teal : COLORS.coral });
    text(slide, detail, x + 0.18, 3.08, 2.35, 0.8, { fontSize: 13, valign: 'top' });
  });
  text(slide, 'Decision point: continue only when users find value and the organization accepts the security, privacy, operational and cost model.', 1.05, 5.12, 11.2, 0.58, { fontSize: 15, bold: true, align: 'center' });
  text(slide, 'Training-Mates · product concept / prototype · December 2026', 1.0, 6.45, 11.2, 0.28, { fontSize: 10, color: COLORS.muted, align: 'center' });
  return pptx.writeFile({ fileName: path.join(output, 'training-mates-product-and-member-guide.pptx') });
}

function technicalBriefing() {
  const pptx = presentation('Training-Mates | Technical Briefing', 'Current architecture, security boundaries and scale-up plan');
  let slide = pptx.addSlide('BASE');
  slide.background = { color: COLORS.dark };
  slide.addShape('rect', { x: 0, y: 0, w: W, h: 0.14, fill: { color: COLORS.coral }, line: { color: COLORS.coral } });
  text(slide, 'ENGINEERING BRIEFING  /  DECEMBER 2026', 0.85, 0.72, 9.8, 0.32, { fontSize: 11, bold: true, color: COLORS.aqua, charSpacing: 1.0 });
  text(slide, 'Training-Mates\narchitecture and scale path', 0.82, 1.3, 8.6, 1.55, { fontFace: HEAD, fontSize: 34, bold: true, color: COLORS.white, valign: 'top' });
  text(slide, 'Current implementation · security boundaries · enterprise changes still required', 0.86, 3.1, 8.45, 0.62, { fontSize: 17, color: 'D9E1DE', valign: 'top' });
  addImage(slide, image('classroom-overview.png'), 8.85, 0.75, 3.72, 2.1);
  tag(slide, 'MODULAR MONOLITH · SINGLE INSTANCE', 0.86, 4.18, 3.32, COLORS.teal);
  text(slide, 'This briefing does not claim production certification, measured capacity or multi-tenant isolation.', 0.86, 6.27, 10.2, 0.42, { fontSize: 12, color: 'D9E1DE' });

  slide = pptx.addSlide('BASE');
  heading(slide, '01 · Current topology', 'One deployable Fastify application, explicit feature modules', 'The RAG index is an in-process help module, not a deployed microservice.');
  const modules = [
    ['Browser', 'Vite multi-page UI\nDOM helpers + CSRF API client\nThree.js scene + WebSocket client', COLORS.blue],
    ['Fastify app', 'Auth + role guards\nFeature route/service plugins\nREST writes + WebSocket events', COLORS.teal],
    ['Data', 'SQLite (better-sqlite3, WAL)\nVersioned SQL migrations\nIn-memory FTS5 for Mate', COLORS.coral],
  ];
  modules.forEach(([title, detail, color], i) => {
    const x = 0.78 + i * 4.17;
    box(slide, x, 2.3, 3.62, 2.4, COLORS.white);
    tag(slide, title.toUpperCase(), x + 0.22, 2.55, 1.3, color);
    text(slide, detail, x + 0.25, 3.2, 3.1, 1.08, { fontSize: 15, valign: 'top' });
    if (i < 2) {
      slide.addShape('line', { x: x + 3.66, y: 3.43, w: 0.4, h: 0, line: { color: COLORS.teal, width: 2, endArrowType: 'triangle' } });
    }
  });
  text(slide, 'Current deployment target: one Node process on one host. No shared Redis, Postgres cluster or cross-tenant workspace boundary is present.', 0.95, 5.4, 11.25, 0.6, { fontSize: 14, color: COLORS.muted, align: 'center' });

  slide = pptx.addSlide('BASE');
  heading(slide, '02 · Code ownership', 'Keep changes local to a capability', 'Current repository boundaries reduce coupling without forcing premature distributed services.');
  const directory = [
    ['server/src/core', 'Configuration, cryptography, guards, audit, DB migrations and WebSocket hub.'],
    ['server/src/modules', 'Auth, users, classroom, chat, boards, tasks, games, quizzes, collaboration, help, admin.'],
    ['web/src/features', 'User workflows; page composition remains in pages; shared API/DOM helpers in shared.'],
    ['web/src/scene', 'Room geometry, camera, avatars, movement and picking; no API ownership.'],
    ['docs/knowledge', 'Explicitly allowlisted, role-tagged user help; never runtime user data.'],
  ];
  directory.forEach(([dir, detail], i) => {
    const y = 1.9 + i * 0.84;
    text(slide, dir, 0.82, y, 3.0, 0.32, { fontFace: 'Aptos Mono', fontSize: 12, bold: true, color: COLORS.teal });
    text(slide, detail, 4.0, y, 7.85, 0.48, { fontSize: 13, valign: 'top' });
    if (i < directory.length - 1) slide.addShape('line', { x: 0.82, y: y + 0.62, w: 11.0, h: 0, line: { color: COLORS.line, width: 0.7 } });
  });

  slide = pptx.addSlide('BASE');
  heading(slide, '03 · Data model', 'Relational core with team and seat deliberately separate');
  const schema = [
    ['Identity', 'users · sessions · preferences'],
    ['Organisation', 'org_units · pods · chairs · home seat'],
    ['Work', 'tasks · notices · quizzes · answers · kudos'],
    ['Collaboration', 'messages · polls · stand-ups · chess games'],
    ['Governance', 'settings · audit_log'],
  ];
  schema.forEach(([group, tables], i) => {
    const y = 1.92 + i * 0.78;
    box(slide, 0.9, y, 11.2, 0.6, i % 2 ? COLORS.white : 'E8F0EC');
    text(slide, group, 1.15, y + 0.12, 2.4, 0.32, { fontSize: 13, bold: true, color: COLORS.teal });
    text(slide, tables, 3.78, y + 0.12, 7.8, 0.32, { fontFace: 'Aptos Mono', fontSize: 12 });
  });
  text(slide, 'User.team_id is the home team; chair occupancy is mutable room location. The help index is transient memory, not a persistent table.', 1.1, 6.13, 11.0, 0.42, { fontSize: 12, color: COLORS.muted, align: 'center' });

  slide = pptx.addSlide('BASE');
  heading(slide, '04 · Trust boundaries', 'Authorization happens at the server, not in hidden UI');
  const boundaries = [
    ['Student', 'Own profile/tasks; team-scoped content; public room interactions.'],
    ['Instructor / lead', 'Authorized instruction and own-team workflows; scoped task/quiz actions.'],
    ['Admin', 'Account/organisation settings and permitted audit operations; still no DM access.'],
  ];
  boundaries.forEach(([role, detail], i) => {
    const x = 0.82 + i * 4.13;
    box(slide, x, 2.12, 3.55, 1.58, COLORS.white);
    text(slide, role.toUpperCase(), x + 0.22, 2.38, 3.1, 0.3, { fontSize: 11, bold: true, color: [COLORS.teal, COLORS.blue, COLORS.coral][i] });
    text(slide, detail, x + 0.22, 2.84, 3.1, 0.7, { fontSize: 13, valign: 'top' });
  });
  text(slide, 'RAG: authenticated role → allowed article IDs → retrieval/ranking → cited excerpts. The caller cannot supply a role or index scope.', 1.0, 4.3, 11.2, 0.68, { fontFace: HEAD, fontSize: 17, bold: true, color: COLORS.ink, align: 'center' });
  text(slide, 'External LLM is optional and user-consented per answer. Data is limited to the question + already-authorized excerpts. No tools or database access.', 1.05, 5.28, 11.1, 0.52, { fontSize: 13, color: COLORS.muted, align: 'center' });

  slide = pptx.addSlide('BASE');
  heading(slide, '05 · RAG request path', 'Retrieval first, generation only by explicit opt-in', 'The current corpus is five reviewed Markdown articles; it is not continuously crawled or embedded.');
  const rag = [
    ['Question', '2–500 chars; authentication, schema, rate limits and basic refusal checks.'],
    ['Filter', 'Manifest audience intersected with signed-in server role before search.'],
    ['Retrieve', 'FTS5 lexical + bounded edit distance; short queries have a lower match threshold.'],
    ['Respond', 'Source excerpts by default; optional Groq answer needs valid source IDs or falls back.'],
  ];
  rag.forEach(([title, desc], i) => {
    const y = 1.93 + i * 0.96;
    tag(slide, `${i + 1} · ${title.toUpperCase()}`, 0.82, y, 2.05, [COLORS.blue, COLORS.teal, COLORS.gold, COLORS.coral][i]);
    text(slide, desc, 3.15, y + 0.02, 8.55, 0.48, { fontSize: 14, valign: 'top' });
  });
  box(slide, 0.88, 5.95, 11.3, 0.55, 'FFF0E8', 'F3C4B7');
  text(slide, 'Prompt checks and citations reduce risk; they do not guarantee harmless output or eliminate hallucinations. Human review and provider approval remain necessary.', 1.08, 6.06, 10.9, 0.32, { fontSize: 11, bold: true, color: COLORS.red, align: 'center' });

  slide = pptx.addSlide('BASE');
  heading(slide, '06 · Current stack', 'Small, understandable stack; changes stay inspectable');
  const stack = [
    ['Web', 'Vanilla JavaScript ES modules · Vite · Three.js · CSS2DRenderer'],
    ['API', 'Node.js ESM · Fastify 5 · Zod validation · WebSocket plugin'],
    ['Database', 'SQLite · better-sqlite3 · WAL · plain versioned SQL migrations'],
    ['Domain libraries', 'chess.js for legal moves · PptxGenJS only for generated docs'],
    ['Tests', 'node:test · Fastify inject · in-memory isolated databases'],
  ];
  stack.forEach(([layer, content], i) => {
    const y = 1.92 + i * 0.8;
    text(slide, layer.toUpperCase(), 0.9, y, 2.35, 0.3, { fontSize: 10, bold: true, color: COLORS.coral });
    text(slide, content, 3.25, y - 0.02, 8.5, 0.38, { fontSize: 14 });
    if (i < stack.length - 1) slide.addShape('line', { x: 0.9, y: y + 0.51, w: 10.95, h: 0, line: { color: COLORS.line, width: 0.7 } });
  });

  slide = pptx.addSlide('BASE');
  heading(slide, '07 · Verification', 'Current automated gates are useful, not sufficient for release');
  addImage(slide, image('mate-rag.png'), 0.78, 2.0, 6.35, 3.57);
  bulletRows(slide, [
    '91 server tests pass in the current repository snapshot.',
    'Build validates five allowlisted help articles before bundling.',
    'Role retrieval, fuzzy matching, prompt refusal, opt-in and fallback have tests.',
    'No external pen test, WCAG audit, production load/soak or restore drill is claimed.',
  ], 7.55, 2.0, 4.8, { gap: 0.83, fontSize: 12, height: 0.58, dot: COLORS.teal });

  slide = pptx.addSlide('BASE');
  heading(slide, '08 · Scale path', 'Evolve when measured constraints justify each step', 'Do not split into microservices just because the product is expected to grow.');
  const scale = [
    ['Now', 'One Node process · SQLite · local WebSocket hub · in-memory RAG index'],
    ['Prove', 'Baseline room/user capacity, rendering FPS, latency, memory, reconnect and recovery.'],
    ['Then', 'Postgres for shared durable data; Redis or managed pub/sub for presence and rate limits.'],
    ['Before multi-tenant', 'Workspace IDs, query/event/cache scope, tenant-aware authorization, isolation tests and migration plan.'],
  ];
  scale.forEach(([phase, detail], i) => {
    const y = 1.9 + i * 0.99;
    tag(slide, phase.toUpperCase(), 0.82, y, 2.15, [COLORS.teal, COLORS.blue, COLORS.gold, COLORS.coral][i]);
    text(slide, detail, 3.28, y + 0.01, 8.45, 0.52, { fontSize: 13, valign: 'top' });
  });

  slide = pptx.addSlide('BASE');
  heading(slide, '09 · Enterprise fit', 'Extend from software teams to multi-function organizations', 'These are candidate workflows, not existing integrations. Directory, calendar and data permissions need enterprise design.');
  const units = [
    ['Engineering / product', 'Stand-ups, ownership, tasks, review and release coordination.'],
    ['Customer support / success', 'Escalation rooms, service handoffs, customer-safe playbooks.'],
    ['Sales / field teams', 'Account team rooms, regional handoffs, product specialist discovery.'],
    ['Operations / security', 'Controlled incident collaboration with explicit access and retention.'],
    ['Senior managers', 'Cross-team outcomes, blockers and staffing context; never private-message monitoring.'],
  ];
  units.forEach(([title, detail], i) => {
    const y = 1.82 + i * 0.86;
    text(slide, title, 0.82, y, 3.25, 0.33, { fontSize: 13, bold: true, color: i === 4 ? COLORS.coral : COLORS.teal });
    text(slide, detail, 4.15, y, 7.7, 0.46, { fontSize: 13, valign: 'top' });
  });

  slide = pptx.addSlide('BASE');
  heading(slide, '10 · Enterprise readiness gates', 'The work that makes a prototype safe to trust');
  const gates = [
    'Identity: OIDC SSO, MFA, SCIM, just-in-time access and managed offboarding.',
    'Isolation: tenant model, authorization matrix, data retention and privacy review.',
    'Reliability: capacity target, load/soak, monitoring, on-call, backups and restore drill.',
    'Accessibility: keyboard alternatives, screen reader, reduced motion and WCAG 2.2 AA audit.',
    'Governance: model/data processing approval, audit policy, content moderation and incident process.',
  ];
  bulletRows(slide, gates, 0.9, 1.95, 11.4, { gap: 0.84, fontSize: 14, height: 0.52, dot: COLORS.coral });
  text(slide, 'No public rollout until accountable owners accept these gates and the evidence is recorded.', 1.0, 6.25, 11.1, 0.34, { fontFace: HEAD, fontSize: 16, bold: true, color: COLORS.ink, align: 'center' });

  slide = pptx.addSlide('BASE');
  heading(slide, 'References and status', 'Verify the implementation and keep this deck current');
  bulletRows(slide, [
    'Source: repository README, docs/ARCHITECTURE.md, docs/API.md, docs/SECURITY.md and docs/PRODUCT.md.',
    'RAG articles: docs/knowledge/manifest.json; retrieval policy: docs/knowledge/README.md.',
    'Architecture decisions: docs/adr/README.md; update and regenerate with npm run presentations:build.',
    'Prototype status: 91 automated tests pass at preparation time; no external security, accessibility, load or enterprise deployment certification.',
  ], 0.92, 1.95, 11.4, { gap: 0.9, fontSize: 14, height: 0.58, dot: COLORS.teal });
  text(slide, 'Training-Mates · technical briefing · December 2026', 1.0, 6.45, 11.1, 0.28, { fontSize: 10, color: COLORS.muted, align: 'center' });
  return pptx.writeFile({ fileName: path.join(output, 'training-mates-technical-briefing.pptx') });
}

await Promise.all([productPitch(), technicalBriefing()]);
process.stdout.write('Generated product/member and technical briefing presentations.\n');