/** WebSocket client with exponential back-off reconnect. Server pushes events; client sends presence only. */
export function connectRealtime({ onEvent, onStatus, onAuthLost }) {
  let ws;
  let retry = 0;
  let pingTimer;
  let stopped = false;

  function open() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/ws`);
    ws.addEventListener('open', () => {
      retry = 0;
      onStatus?.('online');
      pingTimer = setInterval(() => ws.readyState === 1 && ws.send('{"type":"ping"}'), 25_000);
    });
    ws.addEventListener('message', (e) => {
      let event;
      try {
        event = JSON.parse(e.data);
      } catch {
        return;
      }
      if (event && typeof event.type === 'string') onEvent(event);
    });
    ws.addEventListener('close', (e) => {
      clearInterval(pingTimer);
      if (stopped) return;
      onStatus?.('offline');
      if (e.code === 4001 || e.code === 4003) {
        onAuthLost?.(e.code);
        return;
      }
      retry++;
      // Handshake failures (e.g. expired session) surface as 1006; let the app verify auth.
      if (retry >= 3) onAuthLost?.(0);
      setTimeout(open, Math.min(15_000, 500 * 2 ** retry));
    });
  }

  open();
  return {
    /** Fire-and-forget presence messages (look, spot, activity). Dropped while disconnected. */
    send(event) {
      if (ws?.readyState === 1) ws.send(JSON.stringify(event));
    },
    close() {
      stopped = true;
      ws?.close();
    },
  };
}
