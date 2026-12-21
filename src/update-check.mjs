const DAY = 24 * 60 * 60 * 1000;
const key = 'j-schedule-release-check-v1';

function parts(tag) {
  if (typeof tag !== 'string' || !/^v?\d{1,9}(?:\.\d{1,9}){1,2}$/.test(tag)) return null;
  const [major, minor, patch = 0] = tag.replace(/^v/, '').split('.').map(Number);
  return [major, minor, patch];
}

export function newerRelease(tag, installed) {
  const next = parts(tag), current = parts(installed);
  if (!next || !current) return false;
  for (let i = 0; i < 3; i++) {
    if (next[i] !== current[i]) return next[i] > current[i];
  }
  return false;
}

/** Only version numbers and reminder times are stored on this device. */
export function releaseChecker({ installed, latest, storage, now = Date.now }) {
  let state = {};
  try { state = JSON.parse(storage.getItem(key)) || {}; } catch {}
  let pending;
  const persist = () => { try { storage.setItem(key, JSON.stringify(state)); } catch {} };
  function available(manual = false) {
    if (!newerRelease(state.tag, installed)) return '';
    if (!manual && (state.ignore === state.tag ||
        (state.snoozeTag === state.tag && state.snoozeUntil > now()))) return '';
    return state.tag;
  }
  async function check(manual = false) {
    if (pending) await pending;
    else if (manual || !state.last || state.last > now() || now() - state.last >= DAY) {
      state.last = now();
      persist();
      pending = (async () => {
        const response = await latest();
        if (!parts(response?.tag_name)) throw Error('版本服务返回了无法识别的版本号');
        state.tag = response.tag_name;
        persist();
      })().finally(() => { pending = null; });
      await pending;
    }
    return available(manual);
  }
  function dismiss(tag, ignore) {
    if (ignore) state.ignore = tag;
    else {
      state.snoozeTag = tag;
      state.snoozeUntil = now() + DAY;
    }
    persist();
  }
  return { available, check, dismiss };
}
