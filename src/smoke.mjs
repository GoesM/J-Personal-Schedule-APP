/** Controlled release self-test. Runs only in a temporary profile with --smoke-test. */
import {
  call,
  load,
  records,
  save,
  operations,
  importOps,
  exportBackup,
  importLongHeads,
} from "./store.mjs";

import { localDate } from "./model.mjs";
import { personas } from "./personas.mjs";
const check = (value, message) => {
  if (!value) throw Error("SMOKE_FAIL: " + message);
};
export async function verifyNative() {
  for (const [id] of personas) {
    await call("saveAppearance", id);
    check(
      (await call("appearance")).persona === id,
      "原生图标切换与持久化 " + id,
    );
  }
  await call("saveAppearance", "ISTJ");
  const date = localDate();
  await save({ title: "测试TODO", date, kind: "todo" });
  await save({
    title: "测试课程",
    date,
    kind: "course",
    start: "09:50",
    end: "12:15",
    location: "学院路校区，(三)310",
  });
  let todo = records().find((r) => !r.item.start);
  await save({ ...todo.item, done: true }, todo);
  todo = records().find((r) => r.id === todo.id);
  check(todo.item.done, "编辑完成状态");
  await save(todo.item, todo, true);
  todo = records().find((r) => r.id === todo.id);
  check(todo.deleted, "软删除");
  await save(todo.item, todo, false);
  await load();
  check(records().filter((r) => !r.deleted).length === 2, "恢复与重读");
  await importOps([...operations]);
  check(records().length === 2, "重复导入不增项");
  await save({
    kind: "longtodo",
    title: "测试长期TODO",
    ddl: "",
    notes: "原生文件验证",
    done: false,
  });
  let long = records().find((r) => r.item.kind === "longtodo");
  await save({ ...long.item, done: true }, long);
  await load();
  check(
    records().find((r) => r.item.kind === "longtodo").item.done,
    "长期TODO月归档重读",
  );
  const backup = await exportBackup();
  const config = {
    mode: "cloud",
    url: "https://example.invalid/test",
    code: "js1.ca." + "a".repeat(43),
    instance: crypto.randomUUID(),
  };
  await call("saveSettings", config);
  const view = await call("settings");
  check(view.instance === config.instance && !view.code, "凭据不回显");
  await load();
  check(records().length === 0, "设备数据隔离");
  await importOps(backup.operations);
  await importLongHeads(backup.longTodoHeads);
  await load();
  check(records().length === 3, "本机迁移保留日程和长期TODO");
  return {
    crud: true,
    reload: true,
    backupDedup: true,
    encryptedSettings: true,
    profileSwitch: true,
    cloudProfileIsolation: true,
    longTodoArchive: true,
    nativePersonas: true,
  };
}
