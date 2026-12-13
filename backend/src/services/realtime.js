// Real-time Server-Sent Events (SSE) hub for instant multi-device sync
const clients = new Set();

export function addSseClient(res, user) {
  const client = { res, userId: user.userId, role: user.role };
  clients.add(client);

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, timestamp: new Date().toISOString() })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(`event: ping\ndata: ${JSON.stringify({ t: Date.now() })}\n\n`);
    } catch {
      clearInterval(heartbeat);
      clients.delete(client);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(client);
  });
}

export function broadcastEvent(eventType, payload = {}) {
  const data = JSON.stringify({
    type: eventType,
    payload,
    timestamp: new Date().toISOString(),
  });
  for (const client of clients) {
    try {
      client.res.write(`event: update\ndata: ${data}\n\n`);
    } catch {
      clients.delete(client);
    }
  }
}
