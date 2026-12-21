// Renderer calls name an API operation, never an arbitrary HTTP URL or headers.
const https = require("node:https");
const tls = require("node:tls");
const { isIP } = require("node:net");
const { createHash } = require("node:crypto");
const MAX = 3 * 1024 * 1024;
const repository = "GoesM/J-Personal-Schedule-APP";
const releaseURL = "https://github.com/" + repository + "/releases/latest";
const validInstance = (v) =>
  typeof v === "string" &&
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);

function configuration(input, previous = {}, requireInstance = true) {
  const raw = String(input?.url || "")
    .trim()
    .replace(/\/+$/, "");
  if (
    input?.mode !== "cloud" ||
    raw.length > 2048 ||
    !/^https:\/\/(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d{1,5})?(?:\/[\w.~-]+)*$/i.test(
      raw,
    ) ||
    /\/\.{1,2}(?:\/|$)/.test(raw)
  )
    throw Error("请输入完整的 HTTPS 服务地址");
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw Error("请输入有效的 HTTPS 服务地址");
  }
  if (url.port === "0") throw Error("端口无效");
  const normalized = url.href.replace(/\/$/, "");
  const reuse = previous.mode === "cloud" && previous.url === normalized;
  const code = String(input.code || "").trim() || (reuse && previous.code);
  if (!/^js1\.(ca|[a-f0-9]{64})\.[A-Za-z0-9_-]{43}$/.test(code))
    throw Error("请填写完整的设备授权码");
  if (requireInstance && !validInstance(input.instance))
    throw Error("云端空间标识无效");
  return { mode: "cloud", url: normalized, code, instance: input.instance };
}
function publicSettings(settings) {
  const { mode, url, instance } = settings;
  return mode === "cloud"
    ? { mode, url, instance }
    : url
      ? { mode: "legacy" }
      : {};
}

// A private certificate is accepted only on the paired host, for its original
// lifetime and exact DER hash. No HTTP bytes are sent before all checks pass.
function connectPinned(endpoint, pin, signal) {
  const host = endpoint.hostname.replace(/^\[|\]$/g, "");
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host,
      port: Number(endpoint.port || 443),
      servername: isIP(host) ? undefined : host,
      minVersion: "TLSv1.2",
      rejectUnauthorized: false,
      signal,
    });
    socket.once("error", reject);
    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate(),
        now = Date.now();
      if (
        !cert?.raw ||
        createHash("sha256").update(cert.raw).digest("hex") !== pin ||
        !(
          Date.parse(cert.valid_from) <= now && now <= Date.parse(cert.valid_to)
        ) ||
        tls.checkServerIdentity(host, cert)
      ) {
        socket.destroy();
        reject(Error("CERTIFICATE"));
        return;
      }
      resolve(socket);
    });
  });
}

async function request(endpoint, { token, pin, body } = {}) {
  const bytes = body === undefined ? null : Buffer.from(JSON.stringify(body));
  if (bytes?.length > MAX) throw Error("单次同步超过 3 MiB");
  const signal = AbortSignal.timeout(token ? 30000 : 10000);
  let socket, response, value;
  try {
    if (pin && pin !== "ca")
      socket = await connectPinned(endpoint, pin, signal);
    const headers = {
      "User-Agent": "J-Personal-Schedule-APP",
      Accept: "application/json",
      "Cache-Control": "no-store",
    };
    if (token) headers.Authorization = "Bearer " + token;
    if (bytes) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = bytes.length;
    }
    response = await new Promise((resolve, reject) => {
      const req = https.request(
        endpoint,
        {
          method: bytes ? "POST" : "GET",
          headers,
          signal,
          ...(socket
            ? { createConnection: () => socket }
            : { agent: false, rejectUnauthorized: true }),
        },
        resolve,
      );
      req.once("error", reject);
      req.end(bytes);
    });
    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
      if ((size += chunk.length) > MAX) throw Error("SIZE");
      chunks.push(chunk);
    }
    try {
      value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {}
  } catch (e) {
    socket?.destroy();
    if (e.message === "SIZE") throw Error("服务器响应超过 3 MiB");
    if (e.message === "CERTIFICATE" || /CERT|SSL|TLS/.test(e.code || ""))
      throw Error("服务器证书校验失败，请核对地址与设备授权码");
    throw Error(
      token
        ? "云端连接失败，请检查网络与服务地址"
        : "暂时无法检查版本，请稍后重试",
    );
  } finally {
    socket?.destroy();
  }
  const status = response.statusCode;
  if (status === 200) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw Error("服务器未返回有效的 JSON 对象");
    return value;
  }
  if (!token) throw Error("暂时无法获取最新版本，请稍后再试");
  if (status === 401 || status === 403) throw Error("设备未获授权，请重新配对");
  if (status === 409) {
    const reason = ["invalid_cursor", "instance_mismatch", "op_conflict"].find(
      (k) => k === value?.error,
    );
    throw Error(
      "同步进度或数据与云端不一致，请检查服务器和备份 " + (reason || ""),
    );
  }
  if (status === 429) throw Error("请求频繁，请稍后重试");
  throw Error("云服务响应异常（HTTP " + status + "）");
}
async function cloud(saved, { path, body, config }) {
  const status = path === "/v1/status";
  if (
    status
      ? body !== undefined ||
        (config !== undefined &&
          (!config || typeof config !== "object" || Array.isArray(config)))
      : path !== "/v1/sync" ||
        config !== undefined ||
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
  )
    throw Error("云端操作无效");
  const active = configuration(config || saved, saved, !config);
  if (!status && active.instance !== body.instance)
    throw Error("云端空间已切换，请重新加载");
  const [, pin, token] = active.code.split(".");
  return request(new URL(active.url + path), { token, pin, body });
}
async function latestRelease() {
  const response = await request(
    new URL("https://api.github.com/repos/" + repository + "/releases/latest"),
  );
  if (
    typeof response.tag_name !== "string" ||
    !response.tag_name.trim() ||
    response.tag_name.length > 128
  )
    throw Error("GitHub 返回的版本标签无效");
  return { tag_name: response.tag_name };
}
module.exports = {
  configuration,
  publicSettings,
  cloud,
  latestRelease,
  releaseURL,
};
