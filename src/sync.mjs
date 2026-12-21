// The cursor acknowledges *downloaded* operations. A successful upload does
// not imply that the response includes that operation (other devices may be
// many pages ahead). Idempotent IDs make retries safe at every write boundary.
import {
  call,
  fs,
  load,
  pending,
  cloudChanges,
  applyPage,
  freeze,
  hasActiveWrites,
} from "./store.mjs";

const stateFile = "/cloud-state.json";
const validInstance = (value) =>
  typeof value === "string" &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);
const validCursor = (v) => Number.isSafeInteger(v) && v >= 0;
const key = ({ kind, op }) => kind + ":" + op.id;
const canonical = (value) =>
  JSON.stringify(value, (_, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
let busy = false;
async function exclusive(work) {
  if (busy || hasActiveWrites()) throw Error("正在保存或同步，请稍后再试");
  busy = true;
  freeze(true);
  try {
    return await work();
  } finally {
    freeze(false);
    busy = false;
  }
}
async function stateOf(settings) {
  if (settings?.mode !== "cloud" || !validInstance(settings.instance))
    throw Error("请先在设置中连接私有云服务");
  let state;
  try {
    state = JSON.parse(await fs.promises.readFile(stateFile, "utf8"));
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  if (!state) return { cursor: 0, known: new Set() };
  if (
    state.instance !== settings.instance ||
    !validCursor(state.cursor) ||
    !Array.isArray(state.known)
  )
    throw Error("本地同步进度异常，已停止同步");
  return { cursor: state.cursor, known: new Set(state.known) };
}
async function status(config) {
  const result = await call("cloud", {
    path: "/v1/status",
    ...(config ? { config } : {}),
  });
  if (!validInstance(result?.instance) || !validCursor(result.cursor))
    throw Error("云服务返回的空间信息异常");
  return result;
}
export async function hasPendingChanges(settings) {
  if (settings?.mode !== "cloud") return false;
  return pending((await stateOf(settings)).known);
}
export async function remoteChanged(settings) {
  const { cursor } = await stateOf(settings);
  const remote = await status();
  if (remote.instance !== settings.instance)
    throw Error("服务器已切换数据空间，请重新配对");
  if (remote.cursor < cursor)
    throw Error("云端数据已回退，请检查备份后重新配对");
  return remote.cursor > cursor;
}
function batch(changes, offset) {
  const list = [];
  let bytes = 128;
  const encoder = new TextEncoder();
  for (const change of changes.slice(offset, offset + 128)) {
    const size = encoder.encode(JSON.stringify(change)).length + 1;
    if (bytes + size > 3 * 1024 * 1024) {
      if (!list.length) throw Error("单项数据超过 3 MiB，无法上传");
      break;
    }
    bytes += size;
    list.push(change);
  }
  return list;
}
function verifyPage(page, instance, cursor) {
  if (
    page?.instance !== instance ||
    !validCursor(page.cursor) ||
    !Array.isArray(page.changes) ||
    page.changes.length > 128 ||
    typeof page.more !== "boolean" ||
    page.cursor !== cursor + page.changes.length ||
    (page.more && !page.changes.length) ||
    page.changes.some(
      (c) =>
        !["daily", "long", "appearance"].includes(c?.kind) ||
        typeof c?.op?.id !== "string" ||
        !/^[a-zA-Z0-9-]{1,240}$/.test(c.op.id),
    )
  )
    throw Error("同步响应不完整，已保留上次进度");
}
async function exchange(settings, push) {
  const { instance } = settings;
  let { cursor, known } = await stateOf(settings);
  const unsent = await cloudChanges(known);
  const pendingById = new Map(unsent.map((c) => [key(c), c]));
  const outgoing = push ? unsent : [];
  let offset = 0,
    more = true,
    received = 0;
  while (more || offset < outgoing.length) {
    const changes = batch(outgoing, offset);
    const page = await call("cloud", {
      path: "/v1/sync",
      body: { instance, cursor, changes },
    });
    verifyPage(page, instance, cursor);
    const fresh = [];
    for (const change of page.changes) {
      const id = key(change),
        existing = pendingById.get(id);
      if (existing && canonical(existing.op) !== canonical(change.op))
        throw Error("同一版本的内容不一致，已中止同步");
      if (!existing && !known.has(id)) fresh.push(change);
    }
    if (fresh.length) await applyPage(fresh);
    // Commit the checkpoint last. A crash after applying the page just replays it.
    for (const change of page.changes) known.add(key(change));
    if (cursor !== page.cursor)
      await fs.promises.writeFile(
        stateFile,
        JSON.stringify({ instance, cursor: page.cursor, known: [...known] }),
      );
    received += fresh.length;
    offset += changes.length;
    cursor = page.cursor;
    more = page.more;
  }
  return received
    ? "已同步云端更新（" + received + " 条）"
    : push
      ? "已与云端同步"
      : "云端暂无更新";
}
export function synchronize(settings, push = true) {
  return exclusive(() => exchange(settings, push));
}

export function configureCloud(
  { url, code },
  previous = {},
  importLocal = false,
) {
  return exclusive(async () => {
    const config = { mode: "cloud", url, code };
    const { instance, cursor } = await status(config);
    const same =
      previous.mode === "cloud" &&
      previous.url === url &&
      previous.instance === instance;
    const copy = importLocal && !same ? await cloudChanges() : [];
    const appearance =
      importLocal && !same && !copy.some((c) => c.kind === "appearance")
        ? await call("appearance")
        : null;
    // Native storage derives the profile from the validated URL AND instance.
    // Switching addresses without an explicit import never copies existing data.
    await call("saveSettings", { ...config, instance });
    const settings = { mode: "cloud", url, instance };
    try {
      await load();
      if (same && (await stateOf(settings)).cursor > cursor)
        await fs.promises.writeFile(
          stateFile,
          JSON.stringify({ instance, cursor: 0, known: [] }),
        );
      if (copy.length) await applyPage(copy);
      if (
        appearance?.persona &&
        !cursor &&
        !(await cloudChanges()).some((c) => c.kind === "appearance")
      ) {
        const persona = appearance.persona;
        const fallback = persona.endsWith("P")
          ? { persona: "ISTJ", mbti: persona }
          : { persona };
        await applyPage([
          {
            kind: "appearance",
            op: { ...fallback, id: crypto.randomUUID(), revision: 1 },
          },
        ]);
      }
      await exchange(settings, true);
      return settings;
    } catch (e) {
      e.configured = true;
      throw e;
    }
  });
}
