/** Shared product vocabulary. Server validates the same enums (see server/src/modules/*). */

export const STATUSES = {
  available: { label: 'Available', color: '#34d399', hint: 'Open for questions' },
  focus: { label: 'Deep work', color: '#818cf8', hint: 'Heads-down, async please' },
  meeting: { label: 'In a meeting', color: '#f472b6', hint: 'Back soon' },
  pairing: { label: 'Pair programming', color: '#22d3ee', hint: 'Two heads, one keyboard' },
  debugging: { label: 'Debugging', color: '#f87171', hint: 'Fighting a bug' },
  shipping: { label: 'Shipping', color: '#fbbf24', hint: 'Deploying to prod' },
  learning: { label: 'Learning', color: '#a3e635', hint: 'Docs & tutorials' },
  break: { label: 'On a break', color: '#94a3b8', hint: 'At the lounge' },
  lunch: { label: 'Lunch', color: '#fb923c', hint: 'Refuelling' },
  outside: { label: 'Out of office', color: '#64748b', hint: 'Not in the room' },
};

/** Statuses that move the avatar away from its chair. */
export const LOUNGE_STATUSES = new Set(['break', 'lunch']);

export const TASK_STATUSES = {
  todo: { label: 'To do', color: '#94a3b8' },
  in_progress: { label: 'In progress', color: '#22d3ee' },
  blocked: { label: 'Blocked', color: '#f87171' },
  done: { label: 'Done', color: '#34d399' },
};

export const PRIORITIES = {
  high: { label: 'High', color: '#f87171' },
  medium: { label: 'Medium', color: '#fbbf24' },
  low: { label: 'Low', color: '#94a3b8' },
};

export const SPOTS = {
  notice: 'Notice board',
  tasks: 'Task board',
  fun: 'Kudos wall',
  lounge: 'Lounge',
  screenLeft: 'Left screen',
  screenCenter: 'Center screen',
  screenRight: 'Right screen',
  commons: 'Common area',
};

export const UNIT_KINDS = ['company', 'division', 'department', 'group'];

// Avatar palettes (indexes are stored server-side).
export const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xa86f45];
export const HAIR = [0x1b1b1b, 0x3b2716, 0x6a4e2e, 0x9a7b4f, 0x2a2a2a, 0xb5651d, 0x6b7280];
export const SHIRT = [0x1f4e79, 0xf5f5f5, 0x2e7d32, 0x37474f, 0x6a1b9a, 0xb71c1c, 0x0277bd, 0x455a64, 0xf9a825, 0x263238, 0x00838f];
export const PANTS = [0x1c2331, 0x263238, 0x3e2723, 0x212121, 0x4b5563];
export const SHOES = [0x111111, 0xf1f5f9, 0x57443d, 0x334155, 0x8c2633];
export const HAIR_STYLES = {
  male: ['Short', 'Fade', 'Curly', 'Long', 'Textured', 'Tied back', 'Shoulder length', 'Fringe'],
  female: ['Long', 'Ponytail', 'Bun', 'Bob', 'Textured', 'Tied back', 'Shoulder length', 'Fringe'],
};
export const OUTFITS = ['T-shirt', 'Hoodie', 'Blazer', 'Kurta', 'Sari-inspired drape', 'Shorts', 'Long dress', 'Jacket'];

export const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
export const userColor = (u) => hex(SHIRT[u?.avatar?.shirt] ?? SHIRT[0]);
