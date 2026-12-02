// Initial classroom roster. Names follow the Webex "Training mates" space spelling.
export const PODS = [
  { slug: 'alpha', name: 'Pod Alpha', topic: 'FastAPI Microservices', color: '#3b82f6', x: -13, z: -6, capacity: 7 },
  { slug: 'beta', name: 'Pod Beta', topic: 'React + TypeScript UI', color: '#a855f7', x: 13, z: -6, capacity: 7 },
  { slug: 'gamma', name: 'Pod Gamma', topic: 'Data & ML Pipelines', color: '#10b981', x: -13, z: 9, capacity: 7 },
  { slug: 'delta', name: 'Pod Delta', topic: 'DevOps & CI/CD', color: '#f59e0b', x: 13, z: 9, capacity: 10 },
  { slug: 'omega', name: 'Pod Omega', topic: 'Agentic AI Systems', color: '#06b6d4', x: 0, z: 2, capacity: 7 },
];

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

export const STAFF = [
  { username: 'admin', name: 'Platform Admin', role: 'admin', title: 'Training-Mates Ops' },
  { username: 'instructor', name: 'Lead Instructor', role: 'instructor', title: 'Principal Engineer' },
];

export function usernameFor(name) {
  const parts = name.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0]}.${parts.at(-1)}` : parts[0];
}
