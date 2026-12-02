import { isSessionValid } from '../services/sessions.js';

const HEARTBEAT_MS = 30_000;

/** Tracks live WebSocket connections per user and fans out server events. */
export class Hub {
  constructor(db, log) {
    this.db = db;
    this.log = log;
    this.byUser = new Map(); // userId -> Set<socket>
    this.timer = setInterval(() => this.heartbeat(), HEARTBEAT_MS);
    this.timer.unref();
  }

  add(user, socket, tokenHash) {
    socket.meta = { userId: user.id, role: user.role, tokenHash, alive: true };
    socket.on('pong', () => { socket.meta.alive = true; });
    let set = this.byUser.get(user.id);
    const first = !set;
    if (!set) this.byUser.set(user.id, (set = new Set()));
    set.add(socket);
    if (first) this.broadcast({ type: 'presence', userId: user.id, online: true });
  }

  remove(socket) {
    const userId = socket.meta?.userId;
    const set = this.byUser.get(userId);
    if (!set) return;
    set.delete(socket);
    if (set.size === 0) {
      this.byUser.delete(userId);
      this.broadcast({ type: 'presence', userId, online: false });
    }
  }

  onlineIds() {
    return [...this.byUser.keys()];
  }

  isOnline(userId) {
    return this.byUser.has(userId);
  }

  send(socket, event) {
    if (socket.readyState === 1) socket.send(JSON.stringify(event));
  }

  sendToUser(userId, event) {
    const payload = JSON.stringify(event);
    for (const s of this.byUser.get(userId) || []) if (s.readyState === 1) s.send(payload);
  }

  sendToUsers(userIds, event) {
    for (const id of new Set(userIds)) this.sendToUser(id, event);
  }

  sendToRoles(roles, event) {
    for (const set of this.byUser.values()) {
      for (const s of set) if (roles.includes(s.meta.role)) this.send(s, event);
    }
  }

  broadcast(event) {
    const payload = JSON.stringify(event);
    for (const set of this.byUser.values()) for (const s of set) if (s.readyState === 1) s.send(payload);
  }

  disconnectUser(userId, code = 4001, reason = 'session_revoked') {
    for (const s of [...(this.byUser.get(userId) || [])]) s.close(code, reason);
  }

  disconnectSession(tokenHash) {
    for (const set of this.byUser.values()) {
      for (const s of [...set]) if (s.meta.tokenHash === tokenHash) s.close(4001, 'logged_out');
    }
  }

  updateRole(userId, role) {
    for (const s of this.byUser.get(userId) || []) s.meta.role = role;
  }

  heartbeat() {
    for (const set of this.byUser.values()) {
      for (const s of [...set]) {
        if (!s.meta.alive || !isSessionValid(this.db, s.meta.tokenHash)) {
          s.terminate();
          this.remove(s);
          continue;
        }
        s.meta.alive = false;
        s.ping();
      }
    }
  }

  close() {
    clearInterval(this.timer);
    for (const set of this.byUser.values()) for (const s of set) s.terminate();
    this.byUser.clear();
  }
}
