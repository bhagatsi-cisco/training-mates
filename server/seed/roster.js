// Initial organisation data. Names follow the Webex "Training mates" space spelling.

export const ORG = {
  company: { name: 'Training-Mates Academy', kind: 'company', color: '#22d3ee' },
  department: { name: 'Engineering Bootcamp', kind: 'department', color: '#818cf8' },
};

// Every pod starts with at least eight chairs; `chairSlots` grows for larger rosters.
export const PODS = [
  { slug: 'alpha', name: 'Pod Gamma', topic: 'FastAPI Microservices', color: '#3b82f6', x: -13, z: -6, chairSlots: 12, chairs: 8 },
  { slug: 'beta', name: 'Pod Beta', topic: 'React + TypeScript UI', color: '#a855f7', x: 13, z: -6, chairSlots: 12, chairs: 8 },
  { slug: 'gamma', name: 'Pod Alpha', topic: 'Data & ML Pipelines', color: '#10b981', x: -13, z: 8, chairSlots: 12, chairs: 8 },
  { slug: 'delta', name: 'Pod Delta', topic: 'DevOps & CI/CD', color: '#f59e0b', x: 13, z: 8, chairSlots: 12, chairs: 8 },
  { slug: 'omega', name: 'Pod Omega', topic: 'Agentic AI Systems', color: '#06b6d4', x: 0, z: 1, chairSlots: 12, chairs: 8 },
];

/** Team membership (home team). Students still pick their own chair on first visit. */
export const MEMBERS = {
  alpha: [
    'Jagannath hari Dayal',
    'Prasanna Reddy Edamakanti',
    'Manoj Pavan Anamdasu',
    'Harika Reddy Kandukuri',
    'Anugraha V V',
    'Naga Sai Nikhilesh Vankayala',
    'Gautam Kumar Mishra',
  ],
  beta: ['Rohan Tathe', 'Velagandula Sheshu', 'Anustha Priya Sahu', 'Adwaith S Niranj'],
  gamma: [
    { name: 'Bhagat Singh', title: 'The Great' },
    'Parul Hardaha',
    'Bindu Baddela',
    'Manvitha Nunna',
    'Silja C R',
    'Selva Karthiga',
  ],
  delta: [
    'Ankit Chauhan',
    'Badrinath Surasetty',
    'Deepak T S',
    'Mohammed Shoaib',
    'Pavan B',
    'Raja sravan kumar Appalashetty',
    'Rohit Mani Kiran Pendem',
    'Sharon Kuratti',
    'Shivakumar Kamate',
    'Vishnu Vardhan Kunde',
  ],
  omega: [
    'Bhumi Zalte',
    'Devika Dumpala',
    'Likitha sai Peddinti',
    'Sharayu Maroti Patil',
    'Falguni Verma',
    'Pranusha Gadegouni',
  ],
};

/** Separate manager account (admin) and the instructor (not an admin). */
export const STAFF = [
  { username: 'admin', name: 'Training-Mates Manager', role: 'admin', title: 'App Manager' },
  { username: 'aakash.kale', name: 'Aakash Kale', role: 'instructor', title: 'Lead Instructor', body: 'male' },
];

export const STARTER_TASKS = {
  alpha: ['Build CRUD endpoints for /devices', 'Add pytest coverage for auth flows'],
  beta: ['Ship the DeviceTable component', 'Accessibility pass on forms'],
  gamma: ['Train latency anomaly model v1', 'Clean telemetry dataset'],
  delta: ['CI pipeline with coverage gate', 'Add API health checks'],
  omega: ['Agent tool-calling demo', 'Write evaluation golden set'],
};

export const SYSTEM_NOTICES = [
  {
    title: 'Welcome to Training-Mates',
    body: 'Your class lives here in 3D. Pick an empty chair to sit, chat with everyone, your table or 1-to-1, and keep your status up to date so mates know what you are up to.',
  },
  {
    title: "What's inside",
    body: 'Notice board (left wall) for announcements. Task board (right wall) for assigned work. Kudos wall (back) to thank a mate. Lounge corner for breaks. Two gates at the back: set status "Out of office" and you walk out.',
  },
  {
    title: 'Move around like real life',
    body: 'Click a glowing chair to sit. Hold your chair and carry it to another table if there is room. Walk up to any board to read it, or click it from your seat.',
  },
  {
    title: 'Be a good mate',
    body: 'Keep chat friendly and professional. Never share passwords or secrets. Give kudos generously.',
  },
];

export function usernameFor(name) {
  const parts = name.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0]}.${parts.at(-1)}` : parts[0];
}
