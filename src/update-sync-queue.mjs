/** Coalesce local edits and resumed-window checks. Never interrupt an open editor. */
export function syncQueue({ enabled, busy, run, failed, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let changes = false, refresh = false, running = false, timer, retry = 0;
  function schedule(delay) {
    clearTimer(timer);
    if (enabled() && !running && (changes || refresh)) timer = setTimer(flush, delay);
  }
  async function flush() {
    if (!enabled() || running || (!changes && !refresh)) return;
    if (busy()) { schedule(1800); return; }
    const push = changes;
    changes = refresh = false;
    running = true;
    let delay = 800;
    try { await run(push); retry = 0; }
    catch (error) {
      failed(error);
      changes ||= push;
      refresh = true;
      retry = Math.min(retry + 1, 6);
      delay = Math.min(300000, 5000 * 2 ** retry);
    } finally {
      running = false;
      schedule(delay);
    }
  }
  return {
    edited() { if (enabled()) { changes = true; schedule(1400); } },
    refresh() { if (enabled()) { refresh = true; schedule(500); } },
    async refreshNow() {
      if (enabled()) { refresh = true; clearTimer(timer); await flush(); }
    },
  };
}
