import { requireRole } from '../../core/guards.js';
import { parse } from '../../core/http.js';
import { audit } from '../../core/audit.js';
import { getSettings, settingsForUser, updateSettings, settingsPatchSchema } from './service.js';

export default async function settingsRoutes(app) {
  const { db, hub } = app;

  app.get('/api/admin/settings', { preHandler: requireRole('admin') }, async () => ({ settings: getSettings(db) }));

  app.patch('/api/admin/settings', { preHandler: requireRole('admin') }, async (req) => {
    const patch = parse(settingsPatchSchema, req.body);
    const settings = updateSettings(db, patch);
    audit(db, { actorId: req.user.id, action: 'settings.update', details: patch, ip: req.ip });
    hub.sendToRoles(['admin'], { type: 'settings.updated', settings });
    hub.sendToRoles(['student', 'instructor'], { type: 'settings.updated', settings: settingsForUser(settings, { role: 'student' }) });
    return { settings };
  });
}
