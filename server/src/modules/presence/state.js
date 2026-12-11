/** Ephemeral, in-memory presence (where people stand and what they're doing). Not persisted. */
export const SPOTS = ['notice', 'tasks', 'fun', 'lounge', 'screenLeft', 'screenCenter', 'screenRight', 'commons'];
export const ACTIVITIES = ['typing', 'reading'];

export class PresenceState {
  constructor() {
    this.byUser = new Map();
    this.lastWalk = new Map();
    this.lastHandshake = new Map();
    this.lastWave = new Map();
    this.lastInteraction = new Map();
    this.amenityLocks = new Map();
  }

  set(userId, patch) {
    const next = { spot: null, activity: null, look: null, position: null, ...this.byUser.get(userId), ...patch };
    if (!next.spot && !next.activity && !next.look && !next.position) this.byUser.delete(userId);
    else this.byUser.set(userId, next);
  }

  clear(userId) {
    this.byUser.delete(userId);
    this.lastWalk.delete(userId);
    this.lastHandshake.delete(userId);
    this.lastWave.delete(userId);
    this.lastInteraction.delete(userId);
  }

  snapshot() {
    return [...this.byUser].map(([userId, p]) => ({ userId, ...p }));
  }
}
