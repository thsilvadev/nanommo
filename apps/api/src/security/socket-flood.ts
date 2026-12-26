/** Events one socket may send in a window. The game sends a few per second at most. */
export const SOCKET_WINDOW_MS = 10_000;
export const SOCKET_MAX_EVENTS = 200;

/** 'ok', 'drop' (over the limit) or 'first-drop' (the one worth a log line) for each event of one socket. */
export function socketFloodMeter(now: () => number = Date.now): () => 'ok' | 'drop' | 'first-drop' {
  let startedAt = now(), count = 0;
  return () => {
    const at = now();
    if (at - startedAt >= SOCKET_WINDOW_MS) { startedAt = at; count = 0; }
    count += 1;
    return count <= SOCKET_MAX_EVENTS ? 'ok' : count === SOCKET_MAX_EVENTS + 1 ? 'first-drop' : 'drop';
  };
}
