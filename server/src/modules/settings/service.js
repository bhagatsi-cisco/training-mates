import { z } from 'zod';

export const DEFAULT_SETTINGS = {
  classroomTitle: 'Training-Mates',
  subtitle: 'Enterprise Engineering Bootcamp',
  chatEnabled: true,
  dmEnabled: true,
  announcementsOpenToAll: true,
  seatChangeEnabled: true,
  chairCarryEnabled: true,
  kudosEnabled: true,
  quizzesEnabled: true,
  activityPanelEnabled: true,
  bigScreensEnabled: true,
  autoRotateDefault: false,
  nameTagsDefault: true,
  announcement: '',
};

export const settingsPatchSchema = z.strictObject({
  classroomTitle: z.string().trim().min(1).max(60),
  subtitle: z.string().trim().max(80),
  chatEnabled: z.boolean(),
  dmEnabled: z.boolean(),
  announcementsOpenToAll: z.boolean(),
  seatChangeEnabled: z.boolean(),
  chairCarryEnabled: z.boolean(),
  kudosEnabled: z.boolean(),
  quizzesEnabled: z.boolean(),
  activityPanelEnabled: z.boolean(),
  bigScreensEnabled: z.boolean(),
  autoRotateDefault: z.boolean(),
  nameTagsDefault: z.boolean(),
  announcement: z.string().trim().max(280),
}).partial();

export function getSettings(db) {
  const out = { ...DEFAULT_SETTINGS };
  for (const { key, value } of db.prepare('SELECT key, value FROM settings').all()) {
    if (!(key in DEFAULT_SETTINGS)) continue;
    try {
      const v = JSON.parse(value);
      if (typeof v === typeof DEFAULT_SETTINGS[key]) out[key] = v;
    } catch { /* corrupt value: keep default */ }
  }
  return out;
}

export function settingsForUser(settings, user) {
  if (user.role === 'admin') return settings;
  const { activityPanelEnabled, ...visible } = settings;
  return visible;
}

export function updateSettings(db, patch) {
  const stmt = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  db.transaction(() => {
    for (const [k, v] of Object.entries(patch)) stmt.run(k, JSON.stringify(v));
  })();
  return getSettings(db);
}
