/**
 * Shared WebSocket for `/ws/design/:id`. Presence + Yjs must not open two
 * sockets (that doubles peer badges and splits hello.yjsState).
 */

export type RealtimeMsg = { type?: string; [k: string]: unknown };

type Listener = {
  onMessage: (msg: RealtimeMsg) => void;
  onOpen?: () => void;
  onClose?: () => void;
};

interface Slot {
  url: string;
  ws: WebSocket | null;
  listeners: Set<Listener>;
  lastHello?: RealtimeMsg;
  retry?: ReturnType<typeof setTimeout>;
  failures: number;
}

const slots = new Map<string, Slot>();

export function attachDesignRealtime(
  designId: string,
  url: string,
  listener: Listener
): { send: (payload: unknown) => void; detach: () => void } {
  let slot = slots.get(designId);
  if (!slot) {
    slot = { url, ws: null, listeners: new Set(), failures: 0 };
    slots.set(designId, slot);
  }
  slot.url = url;
  slot.listeners.add(listener);
  ensureOpen(slot);

  if (slot.lastHello) listener.onMessage(slot.lastHello);
  if (slot.ws?.readyState === WebSocket.OPEN) {
    listener.onOpen?.();
  }

  return {
    send: (payload) => {
      const ws = slots.get(designId)?.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
    },
    detach: () => {
      const cur = slots.get(designId);
      if (!cur) return;
      cur.listeners.delete(listener);
      if (cur.listeners.size === 0) {
        clearTimeout(cur.retry);
        cur.ws?.close();
        cur.ws = null;
        slots.delete(designId);
      }
    },
  };
}

function ensureOpen(slot: Slot) {
  if (!slot.listeners.size || slot.retry) return;
  if (slot.ws && (slot.ws.readyState === WebSocket.OPEN || slot.ws.readyState === WebSocket.CONNECTING)) {
    return;
  }
  let ws: WebSocket;
  try {
    ws = new WebSocket(slot.url);
  } catch {
    scheduleReconnect(slot);
    return;
  }
  slot.ws = ws;
  ws.onopen = () => {
    for (const l of slot.listeners) l.onOpen?.();
  };
  ws.onclose = () => {
    if (slot.ws !== ws) return;
    slot.ws = null;
    slot.lastHello = undefined;
    for (const l of slot.listeners) l.onClose?.();
    scheduleReconnect(slot);
  };
  ws.onerror = () => {
    /* onclose follows */
  };
  ws.onmessage = (ev) => {
    let msg: RealtimeMsg;
    try {
      msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '');
    } catch {
      return;
    }
    if (msg.type === 'hello') {
      slot.lastHello = msg;
      slot.failures = 0;
    }
    for (const l of slot.listeners) l.onMessage(msg);
  };
}

function scheduleReconnect(slot: Slot) {
  if (!slot.listeners.size || slot.retry) return;
  const delay = Math.min(1000 * 2 ** slot.failures++, 15000);
  slot.retry = setTimeout(() => {
    slot.retry = undefined;
    ensureOpen(slot);
  }, delay);
}
