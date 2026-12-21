// Two real browser bundles, isolated caches, and the production Python WSGI
// service. Only this in-process native bridge may use HTTP on loopback.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import vm from "node:vm";
import { buildSync } from "esbuild";

const bundle = buildSync({
  entryPoints: ["tests/browser-entry.mjs"],
  bundle: true,
  write: false,
  platform: "browser",
  globalName: "planner",
}).outputFiles[0].text;
const fixture = String.raw`
from wsgiref.simple_server import make_server, WSGIRequestHandler
from contextlib import closing
import manage,app,json
class Quiet(WSGIRequestHandler):
 def log_message(self,*args): pass
manage.initialize()
with closing(app.connect()) as db:
 t=manage.issue(db,'integration')
with make_server('127.0.0.1',0,app.app,handler_class=Quiet) as server:
 print(json.dumps([server.server_port,t]),flush=True)
 server.serve_forever()
`;

async function service(t) {
  const dir = await mkdtemp(join(tmpdir(), "schedule-api-"));
  const proc = spawn(
    process.env.PYTHON || (process.platform === "win32" ? "py" : "python3"),
    ["-B", "-c", fixture],
    {
      cwd: "server",
      env: { ...process.env, JSCHEDULE_DB: join(dir, "fixture.sqlite3") },
      windowsHide: true,
    },
  );
  const exited = new Promise((resolve) => proc.on("exit", resolve));
  t.after(async () => {
    proc.kill();
    await exited;
    await rm(dir, { recursive: true, force: true });
  });
  const lines = createInterface({ input: proc.stdout });
  const [port, token] = await new Promise((resolve, reject) => {
    proc.on("error", reject);
    proc.on("exit", () =>
      reject(Error("本地测试服务启动失败，请检查 Python 3.10+")),
    );
    lines.once("line", (line) => resolve(JSON.parse(line)));
  });
  return async ({ path, config, body }) => {
    const res = await fetch("http://127.0.0.1:" + port + path, {
      method: body ? "POST" : "GET",
      body: body && JSON.stringify(body),
      headers: {
        Authorization: "Bearer " + (config?.code === "bad" ? "invalid" : token),
        "Content-Type": "application/json",
      },
    });
    const json = await res.json();
    if (!res.ok) throw Error(json.error);
    return json;
  };
}
function client(api, writeBatch = false) {
  const profiles = new Map();
  let scope = "offline";
  const fault = {};
  const native = {
    invoke: async (method, [p, v]) => {
      if (!profiles.has(scope)) profiles.set(scope, new Map());
      const files = profiles.get(scope);
      function read(path) {
        if (!files.has(path)) throw Error("ENOENT");
        return files.get(path);
      }
      switch (method) {
        case "capabilities":
          return { readBatch: true, writeBatch };
        case "writeBatch":
          assert.ok(writeBatch && p.length <= 32);
          for (const [path, value] of p) files.set(path, value);
          fault.batches = (fault.batches || 0) + 1;
          return;
        case "readBatch":
          assert.ok(p.length <= 32);
          return Object.fromEntries(p.map((f) => [f, read(f)]));
        case "read":
          return read(p);
        case "write":
          if (fault.checkpoint && p === "/cloud-state.json")
            throw Error("interrupted");
          files.set(p, v);
          return;
        case "mkdir":
          return;
        case "list":
          return [
            ...new Set(
              [...files.keys()]
                .filter((f) => f.startsWith(p + "/"))
                .map((f) => f.slice(p.length + 1).split("/")[0]),
            ),
          ];
        case "appearance":
          return { persona: "ISTJ" };
        case "saveSettings":
          scope = p.url + "#" + p.instance;
          return;
        case "cloud": {
          const result = await api(p);
          if (fault.disconnect && p.body) throw Error("lost response");
          if (fault.malformed && p.body) result.cursor++;
          return result;
        }
        default:
          throw Error(method);
      }
    },
  };
  const ctx = vm.createContext({
    window: { native },
    TextEncoder,
    TextDecoder,
    atob,
    btoa,
    crypto,
    console,
  });
  vm.runInContext(bundle, ctx);
  return { ...ctx.planner, fault };
}
const local = {
  kind: "todo",
  title: "测试",
  date: "2026-10-09",
  children: [{ title: "子项", done: false }],
};
const config = { url: "https://example.invalid/jschedule", code: "dummy" };

test(
  "两端真实增量、显式迁移、多页、冲突合并、归档和断点恢复",
  { timeout: 60000 },
  async (t) => {
    const api = await service(t);
    const a = client(api),
      b = client(api, true);
    await a.load();
    await b.load();
    await a.save(local);
    await a.save({ kind: "longtodo", title: "未完成", ddl: "", done: false });
    await a.saveCloudPersona("INTP");
    await assert.rejects(
      a.configureCloud({ ...config, code: "bad" }, {}, true),
      /unauthorized/,
    );
    assert.equal(a.records().length, 2);
    const x = await a.configureCloud(config, {}, true);
    assert.equal("code" in x, false);
    assert.equal(await a.hasPendingChanges(x), false);
    await b.save({ ...local, title: "不合并" });
    const y = await b.configureCloud(config, {}, false);
    assert.equal(b.records().length, 2);
    assert.equal(await b.cloudPersona(), "INTP");
    assert.equal(b.records()[0].item.children.length, 1);
    const left = a.records()[0],
      right = b.records()[0];
    await a.save({ ...local, title: "甲" }, left);
    await b.save({ ...local, title: "乙" }, right);
    await a.synchronize(x);
    assert.ok(await b.remoteChanged(y));
    await b.synchronize(y);
    assert.ok(b.records()[0].conflict);
    await b.save({ ...local, title: "已选择" }, b.records()[0]);
    const long = b.records().find((r) => r.item.kind === "longtodo");
    await b.save({ ...long.item, done: true }, long);
    await b.synchronize(y);
    await a.synchronize(x, false);
    assert.equal(a.records()[0].item.title, "已选择");
    assert.equal(a.records()[0].conflict, false);
    assert.ok(a.records().some((r) => r.item.completedAt));
    for (let i = 0; i < 131; i++) await a.save({ ...local, title: String(i) });
    a.fault.disconnect = true;
    await assert.rejects(a.synchronize(x), /lost response/);
    assert.ok(await a.hasPendingChanges(x));
    a.fault.disconnect = false;
    await a.synchronize(x);
    assert.equal(await a.hasPendingChanges(x), false);
    b.fault.malformed = true;
    await assert.rejects(b.synchronize(y, false), /响应不完整/);
    b.fault.malformed = false;
    b.fault.checkpoint = true;
    await assert.rejects(b.synchronize(y, false), /interrupted/);
    b.fault.checkpoint = false;
    await b.load();
    await b.synchronize(y);
    assert.equal(b.records().length, 133);
    assert.ok(b.fault.batches >= 5);
    assert.equal(await b.remoteChanged(y), false);
    await b.save(b.records()[0].item, b.records()[0], true);
    await b.synchronize(y);
    await a.synchronize(x, false);
    assert.ok(a.records()[0].deleted);
    const noData = client(api);
    await noData.load();
    await noData.configureCloud(config);
    assert.equal(noData.records().length, 133);
    assert.equal(noData.records().filter((r) => !r.deleted).length, 132);
  },
);
