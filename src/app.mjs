import { localDate, shift, color } from "./model.mjs";
import {
  call,
  load,
  records,
  save,
  importOps,
  importLongHeads,
  exportBackup,
  hasActiveWrites,
  freeze,
} from "./store.mjs";
import { synchronize, remoteChanged, hasPendingChanges, configureCloud } from "./sync.mjs";
import manifest from "../package.json" with { type: "json" };
import { releaseChecker } from "./update-check.mjs";
import { syncQueue } from "./update-sync-queue.mjs";
import { pairingFields, pastedPair, cloudAddress } from "./update-pairing.mjs";
import { createExitController } from "./exit.mjs";
import { installSidebarWidth } from "./sidebar-width.mjs";
import { installAndroidPlanner } from "./android-planner.mjs";
import { completeGroup, toggleBranch, orderedChildren } from './children.mjs';
import { childEditor } from './child-editor.mjs';
import { petSnapshot, executePetCommand } from './pet-model.mjs';
import { itemFromForm } from "./item-form.mjs";
import { longTodoList } from "./long-view.mjs";
import { applyPersona, personaPicker, normalizePersona } from "./personas.mjs";
import { cloudPersona, saveCloudPersona } from './store.mjs';
import { connectPet } from './pet-integration.mjs';
async function refreshCloudPersona(reset=false) {
  const chosen=await cloudPersona();
  const id=chosen || (reset?'ISTJ':appearance.persona);
  if(id!==appearance.persona) appearance=await call('saveAppearance',id);
  applyPersona(id);
}
let appearance = { persona: 'ISTJ' };
import {
  dateStrip,
  agenda,
  overview,
  sidebarSummary,
} from "./planner-view.mjs";
const $ = (id) => document.getElementById(id);
const phone = window.AndroidNative ? installAndroidPlanner() : null;
const appVersion = (phone && window.native.version) || manifest.version;
if (!phone) installSidebarWidth(document.querySelector('.planner-layout'),$('long-width-grip'),$('long-pane'));
function focusToday() {
  if (phone) return;
  const day = document.querySelector(".date-choice.selected");
  if (day)
    day.parentElement.scrollLeft = Math.max(
      0,
      day.offsetLeft -
        day.parentElement.offsetLeft -
        day.parentElement.clientWidth / 2 +
        day.clientWidth / 2,
    );
}
let settings = {},
  center = localDate(),
  selected = center,
  viewPreference = "auto",
  editing = null,
  mode = "item",
  locked = false,
  page = "daily",
  completedOpen = false;
let readChildren;
let initialized = false,
  pendingActions = 0,
  renderedDay = localDate();
const text = (tag, value, cls) => {
  const e = document.createElement(tag);
  e.textContent = value;
  if (cls) e.className = cls;
  return e;
};
const status = (message) => {
  const node = $("status");
  node.textContent = message;
  node.title = message;
  node.scrollTop = 0;
};
let petDraft=false;
window.native.onPetDraft?.(value=>{petDraft=value;});
const petConnection=connectPet({bridge:window.native,getRows:records,save,
  isBusy:()=>!initialized||locked||pendingActions>0||hasActiveWrites()||document.body.inert,
  getPersona:()=>appearance.persona,render,begin:()=>pendingActions++,end:()=>pendingActions--,
  openItem:id=>{const row=records().find(r=>r.id===id&&!r.deleted);if(row)editor(row.item,row);},
});
if(window.native.onPetCommand){
  const petButton=document.createElement('button');petButton.textContent='桌宠 · 显示 / 隐藏';petButton.id='desktop-pet';
  petButton.onclick=()=>call('petToggle').catch(e=>status(e.message));
  document.querySelector('.tools').prepend(petButton);
}
function dialog(title, type) {
  closeMenu();
  mode = type;
  $("form").querySelector(".editor-switch")?.remove();
  delete $("form").dataset.itemView;
  $("form-error").hidden = true;
  $("formTitle").textContent = title;
  $("fields").replaceChildren();
  $("dialog").showModal();
  $("form").querySelector("button[type=submit]").hidden = false;
  $("form").querySelector("button[type=submit]").textContent = type === 'settings' ? '连接并同步' : '保存';
}
function field(name, label, value, type = "text") {
  const l = text("label", label, "field");
  const i = document.createElement(type === "textarea" ? "textarea" : "input");
  if (type !== "textarea") i.type = type;
  i.name = name;
  if (type === "checkbox") i.checked = !!value;
  else i.value = value ?? "";
  l.append(i);
  $("fields").append(l);
  return i;
}
function persistOrder(record, path, ids) {
  const next = orderedChildren(record.item, path, ids);
  if (next === record.item) return;
  const current = records().find(row => row.id === record.id && !row.deleted);
  if (!current || current.conflict || current.versions.map(v=>v.id).join() !== record.versions.map(v=>v.id).join())
    throw Error("事项版本已变化，请重新打开后排序");
  if (locked || pendingActions) throw Error("正在保存或同步，请稍后再拖动");
  pendingActions++;
  return save(next,current).then(() => {
    const updated = records().find(row=>row.id===record.id);
    render();
    status("子项顺序已保存到本机");
    return updated;
  }).finally(finishAction);
}
document.addEventListener("order-children", async event => {
  const {record,path,ids}=event.detail;
  try {await persistOrder(record,path,ids);}
  catch(error){status(error.message);}
});
function editor(
  item = {
    date: selected,
    kind: "schedule",
    title: "",
    start: "09:00",
    end: "10:00",
    notes: "",
    location: "",
  },
  r = null,
  focusPath = [],
) {
  editing = r;
  dialog(r ? "编辑事项" : "新建事项", "item");
  field("title", "标题", item.title).required = true;
  const date = field("date", "日期", item.date || selected, "date");
  const typeLabel = text("label", "事项类型", "field");
  const entryType = document.createElement("select");
  entryType.name = "entryType";
  for (const [value, label] of [
    ["schedule", "日程"],
    ["todo", "单日 TODO"],
    ["longtodo", "长期 TODO"],
  ]) {
    const option = text("option", label);
    option.value = value;
    // The two stores preserve different causal histories. A copy can choose any
    // category; existing items stay in their original store.
    if (r && (item.kind === "longtodo") !== (value === "longtodo"))
      option.disabled = true;
    entryType.append(option);
  }
  entryType.value =
    item.kind === "longtodo" ? "longtodo" : item.start ? "schedule" : "todo";
  typeLabel.append(entryType);
  $("fields").append(typeLabel);
  const start = field("start", "开始时间", item.start || "09:00", "time");
  const end = field("end", "结束时间", item.end || "10:00", "time");
  const ddl = field("ddl", "DDL / 截止日期（可不填）", item.ddl, "date");
  const location = field("location", "地点", item.location);
  field("notes", "备注", item.notes, "textarea");
  const updateType = () => {
    const scheduled = entryType.value === "schedule";
    const long = entryType.value === "longtodo";
    $("formTitle").textContent =
      (r ? "编辑" : "新建") +
      (long ? "长期 TODO" : scheduled ? "日程" : "单日 TODO");
    $("fields").querySelector(
      '[name="title"]',
    ).parentElement.firstChild.nodeValue = long ? "待办内容" : "标题";
    date.disabled = long;
    date.required = !long;
    date.parentElement.hidden = long;
    ddl.disabled = !long;
    ddl.parentElement.hidden = !long;
    location.disabled = long;
    location.parentElement.hidden = long;
    const repeat = $("fields").querySelector('[name="repeat"]');
    if (repeat) {
      repeat.disabled = long;
      repeat.parentElement.hidden = long;
    }
    for (const input of [start, end]) {
      input.disabled = !scheduled;
      input.parentElement.hidden = !scheduled;
    }
    start.required = end.required = scheduled;
    if (scheduled) {
      start.value ||= "09:00";
      end.value ||= "10:00";
    } else {
      start.value = end.value = "";
    }
  };
  entryType.onchange = () => { updateType();readChildren.refresh(); };
  updateType();
  field("important", "重要", item.important, "checkbox");
  const done = field("done", "已完成", item.done, "checkbox");
  readChildren = childEditor($("fields"), item.children, done, ()=>entryType.value, focusPath, (path,ids)=>{
    if (!r) return;
    return persistOrder(r,path,ids)?.then(updated=>{
      if(editing===r) editing=updated;
      r=updated;item=updated.item;
    });
  });
  if (!r) {
    const repeat = field("repeat", "每周重复次数（1–52）", 1, "number");
    repeat.min = 1;
    repeat.max = 52;
  } else {
    const actions = text("div", "", "actions");
    for (const [label, fn] of [
      [
        "删除",
        () => {
          if (actions.querySelector('.delete-confirm')) return;
          // Keep confirmation inside the editor: native confirm + closing a
          // modal can leave the Windows WebContents without keyboard focus.
          const panel = text('div', '', 'delete-confirm');
          panel.setAttribute('role', 'group');
          panel.setAttribute('aria-label', '确认删除');
          panel.append(text('p', '确认删除此事项？删除后无法在应用内恢复。'));
          const accept = text('button', '确认删除');
          const cancel = text('button', '保留事项');
          accept.type = cancel.type = 'button';
          cancel.onclick = () => { panel.remove(); actions.querySelector('button').focus(); };
          accept.onclick = async () => {
            if (locked || pendingActions) return;
            pendingActions++;
            accept.disabled = cancel.disabled = true;
            try {
              await save(item, r, true);
              $("dialog").close();
              render();
              $("add").focus({preventScroll:true});
              status('已删除');
            } catch (error) {
              status('删除失败：' + error.message);
              accept.disabled = cancel.disabled = false;
              cancel.focus();
            } finally { finishAction(); }
          };
          panel.append(cancel, accept);
          actions.append(panel);
          cancel.focus();
        },
      ],
      [
        "复制",
        () => {
          $("dialog").close();
          editor({ ...item, title: item.title + "（副本）" });
        },
      ],
    ]) {
      const b = text("button", label);
      b.type = "button";
      b.onclick = fn;
      actions.append(b);
    }
    $("fields").append(actions);
    if (r.conflict)
      $("fields").append(
        text(
          "p",
          "存在多端版本冲突：保存当前表单将合并所有版本。请先在“冲突”中查看所有版本。",
        ),
      );
  }
  updateType();
}
const currentView = () => phone ? "agenda" :
  viewPreference === "auto"
    ? window.innerWidth < 760
      ? "agenda"
      : "week"
    : viewPreference;
function closeMenu() {
  document.body.classList.remove("menu-open");
  $("menu").setAttribute("aria-expanded", "false");
}
function render() {
  phone?.rememberScroll();
  if (!locked && !pendingActions) publishPanel();
  petConnection.publish();
  renderedDay = localDate();
  const all = records(),
    visible = all.filter((r) => !r.deleted && r.item.kind !== "longtodo"),
    view = currentView();
  document.body.dataset.view = view;
  document.body.dataset.page = page;
  $("center").value = selected;
  $("period-title").textContent =
    (phone || window.innerWidth < 760) && page === "long"
      ? "长期 TODO"
      : Number(selected.slice(0, 4)) +
        "年 " +
        Number(selected.slice(5, 7)) +
        "月";
  $("conflicts").textContent =
    "版本冲突 (" + all.filter((r) => r.conflict).length + ")";
  if (!phone) for (const v of ["week", "agenda"])
    $("view-" + v).setAttribute("aria-pressed", String(view === v));
  $("prev").setAttribute("aria-label", view === "agenda" ? "前一天" : "上一周");
  $("next").setAttribute("aria-label", view === "agenda" ? "后一天" : "下一周");
  const query = $("search").value.toLowerCase();
  const items = visible.filter((r) =>
    JSON.stringify(r.item).toLowerCase().includes(query),
  );
  const onSelect = (d) => {
    selected = d;
    if (d < shift(center, -7) || d > shift(center, 7)) center = d;
    render();
    focusToday();
  };
  $("date-nav").replaceChildren(
    phone ? phone.dateRail(selected, onSelect, visible) : dateStrip(
      view === "week" ? selected : center,
      selected,
      onSelect,
      visible,
      view,
    ),
  );
  $("summary").replaceChildren(sidebarSummary(selected, visible));
  const options = {
    selected,
    view,
    items,
    onSelect,
    onEdit: editor,
    timelineHeight: Math.max(
      280,
      (document.querySelector(".daily-pane").clientHeight ||
        window.innerHeight - 100) - 480,
    ),
    onNew: (date, timed) =>
      editor({
        date,
        title: "",
        kind: timed ? "schedule" : "todo",
        start: timed ? "09:00" : "",
        end: timed ? "10:00" : "",
      }),
    onToggle: async (r, path) => {
      if (locked || pendingActions) return;
      pendingActions++;
      try {
        const current=records().find(row=>row.id===r.id && !row.deleted);
        if(!current || current.versions.map(v=>v.id).join()!==r.versions.map(v=>v.id).join()) throw Error('事项刚刚发生变化，请刷新后再试');
        await save(path ? toggleBranch(r.item,path) : completeGroup(r.item,!r.item.done),r);
        render();
        status("完成状态已保存");
      } catch (e) {
        status(e.message);
      } finally {
        finishAction();
      }
    },
  };
  $("calendar").replaceChildren(
    phone ? phone.day(options) : view === "agenda" ? agenda(options) : overview(options),
  );
  const longItems = all.filter((r) => r.item.kind === "longtodo");
  $("long-badge").textContent = String(
    longItems.filter((r) => !r.deleted && !r.item.done).length,
  );
  for (const p of ["daily", "long"])
    $("page-" + p).setAttribute("aria-pressed", String(page === p));
  $("long-pane").replaceChildren(
    longTodoList({
      items: longItems,
      query,
      onEdit: editor,
      onToggle: options.onToggle,
      onNew: () => editor({ title: "", kind: "longtodo", ddl: "", notes: "" }),
      completedOpen,
      onCompletedToggle: (open) => {
        completedOpen = open;
      },
    }),
  );
  phone?.layoutCards(items, longItems);
  if (query) {
    const results = visible
      .filter((r) => JSON.stringify(r.item).toLowerCase().includes(query))
      .sort((a, b) => a.item.date.localeCompare(b.item.date));
    const panel = text("section", "", "search-panel");
    panel.append(text("h3", "全部日期搜索结果 (" + results.length + ")"));
    for (const r of results.slice(0, 100)) {
      const b = text("button", r.item.date + " · " + r.item.title);
      b.onclick = () => {
        center = r.item.date;
        selected = center;
        render();
        editor(r.item, r);
      };
      panel.append(b);
    }
    if (results.length > 100)
      panel.append(text("p", "仅显示前100条，请缩小搜索范围"));
    $("calendar").prepend(panel);
  }
  phone?.restoreScroll({ page, selected, query });
  focusToday();
}
$("form").onsubmit = async (e) => {
  e.preventDefault();
  if (locked || pendingActions) {
    $("form-error").textContent = '正在保存或同步，请稍后再试';
    $("form-error").hidden = false;
    return;
  }
  pendingActions++;
  try {
    const f = new FormData(e.target);
    if (mode === "appearance") {
      const next = normalizePersona(f.get('persona'));
      await saveCloudPersona(next);
      backgroundSync.edited();
      appearance = await call('saveAppearance', next);
      applyPersona(appearance.persona);
    } else if (mode === "settings") {
      const pair = pairingFields(f.get("url"), f.get("code"), settings);
      const merge = f.has("importLocal");
      $("form").inert = true;
      $("form-error").textContent = '正在验证设备并同步日程…';
      $("form-error").hidden = false;
      settings = await configureCloud(pair, settings, merge);
      await refreshCloudPersona(true);
    } else if (mode === "item") {
      let i;
      try { i = itemFromForm(f); }
      catch (error) { readChildren.showInfo(); throw error; }
      const children=readChildren();
      if(children.length) { i.children=children; i.done=children.every(child=>child.done); }
      const repeat =
        editing || i.kind === "longtodo" ? 1 : Number(f.get("repeat") || 1);
      if (!Number.isInteger(repeat) || repeat < 1 || repeat > 52)
        throw Error("重复次数为1–52");
      for (let n = 0; n < repeat; n++)
        await save(
          i.kind === "longtodo" ? i : { ...i, date: shift(i.date, n * 7) },
          editing,
        );
    }
    $("dialog").close();
    render();
    if (mode === 'settings') status('设备已连接，日程已同步');
    else status(mode === 'appearance' && appearance.shortcutWarning
      ? '图标已保存；快捷方式更新失败：' + appearance.shortcutWarning : "已保存到本机");
  } catch (e) {
    if (mode === 'settings' && e.configured) {
      settings = await call('settings');
      $("dialog").close();
      try { await load(); await refreshCloudPersona(true); render(); }
      catch (error) { status('设备已配对，载入本地记录失败。' + error.message); return; }
      status('设备已配对，同步尚未完成。' + e.message);
      return;
    }
    status(e.message);
    if (["item", "appearance", "settings"].includes(mode)) {
      $("form-error").textContent = e.message;
      $("form-error").hidden = false;
    }
  } finally {
    $("form").inert = false;
    finishAction();
  }
};
$("dialog").addEventListener("cancel", event => { if ($("form").inert) event.preventDefault(); });
$("dialog").addEventListener("close", () => {
  if (phone && !panelBusy()) publishPanel();
  const code = $("fields").querySelector('[name="code"]');
  if (code && !$("dialog").open) code.value = '';
});
$("form").addEventListener("invalid", event => {
  if (mode === "item" && event.target.name && $("form").dataset.itemView === "children")
    readChildren.showInfo();
}, true);
$("form").addEventListener("input", () => { $("form-error").hidden = true; });
$("cancel").onclick = () => $("dialog").close();
$("add").onclick = () =>
  page === "long" && (phone || window.innerWidth < 760)
    ? editor({ title: "", kind: "longtodo", ddl: "", notes: "" })
    : editor();
$("today").onclick = () => {
  if (phone) $("calendar").scrollTop = 0;
  center = selected = localDate();
  render();
  focusToday();
};
$("prev").onclick = () => {
  const step = currentView() === "agenda" ? 1 : 7;
  selected = shift(selected, -step);
  center = selected;
  render();
  focusToday();
};
$("next").onclick = () => {
  const step = currentView() === "agenda" ? 1 : 7;
  selected = shift(selected, step);
  center = selected;
  render();
  focusToday();
};
$("center").onchange = (e) => {
  if (e.target.value) {
    center = selected = e.target.value;
    render();
    focusToday();
  }
};
$("search").oninput = render;
$("search-toggle").onclick = () => {
  const open = document.body.classList.toggle("search-open");
  $("search-toggle").setAttribute("aria-expanded", String(open));
  if (open) $("search").focus();
  else {
    $("search").value = "";
    render();
  }
};
if (!phone) for (const view of ["week", "agenda"])
  $("view-" + view).onclick = () => {
    viewPreference = view;
    render();
    focusToday();
  };
for (const p of ["daily", "long"])
  $("page-" + p).onclick = () => {
    if (phone && page === p) $(p === "long" ? "long-pane" : "calendar").scrollTop = 0;
    page = p;
    render();
  };
for (const button of document.querySelectorAll(".tools button,.tools label")) {
  button.title = button.textContent.trim();
  button.setAttribute("aria-label", button.textContent.trim());
}
for (const swatch of document.querySelectorAll(".legend span"))
  swatch.title = swatch.textContent;
$("menu").onclick = () => {
  document.body.classList.toggle("menu-open");
  $("menu").setAttribute(
    "aria-expanded",
    String(document.body.classList.contains("menu-open")),
  );
};
$("menu-close").onclick = $("menu-backdrop").onclick = closeMenu;
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenu();
});
let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    render();
    focusToday();
  }, 100);
});
function action(label, fn) {
  const button = text('button', label);
  button.type = 'button';
  button.onclick = fn;
  return button;
}
const releases = releaseChecker({ installed: appVersion, latest: () => call('latestRelease'), storage: localStorage });
let announcedTag = '';
function displayUpdate(tag) {
  announcedTag = tag;
  for (const area of document.querySelectorAll('#release-banner, .settings-release')) {
    area.replaceChildren();
    area.hidden = !tag;
    if (!tag) continue;
    const open = action('查看新版', async () => {
      try { await call('openRelease'); } catch { updateStatus('无法打开下载页，请检查系统浏览器后重试'); }
    });
    open.className = 'release-open';
    const dismiss = ignore => { releases.dismiss(tag, ignore); displayUpdate(''); };
    area.append(text('strong', '有新版本 ' + tag), open, action('明天提醒', () => dismiss(false)), action('忽略此版', () => dismiss(true)));
  }
}
function updateStatus(message) {
  const slot = $('dialog').open && mode === 'settings' && $('settings-version-status');
  if (slot) slot.textContent = message;
  else status(message);
}
async function checkVersion(manual = false) {
  if (manual) updateStatus('正在检查应用更新…');
  try {
    const tag = await releases.check(manual);
    displayUpdate(tag);
    if (manual) updateStatus(tag ? '有新版可下载' : '已是最新版 v' + appVersion);
  } catch {
    if (manual) updateStatus('暂时无法检查版本，请检查网络后重试');
  }
}
$("check-update").onclick = () => { closeMenu(); void checkVersion(true); };
$("settings").onclick = () => {
  if (!initialized || locked || pendingActions) { status('正在加载或同步，请稍候'); return; }
  dialog("云端同步设置", "settings");
  const connected = settings.mode === 'cloud';
  const intro = connected ? '此设备已配对。更换服务时，请使用新服务提供的设备授权码。'
    : '将服务地址和设备授权码分别填入，或将两行配置信息一起粘贴到任一输入框。';
  $("fields").append(text('p', intro, 'pairing-intro'));
  const url = field('url', '服务地址', connected ? settings.url : '', 'url');
  url.required = true;
  url.placeholder = 'https://…/jschedule';
  const code = field('code', '设备授权码', '', 'password');
  code.autocomplete = 'new-password';
  code.spellcheck = false;
  function updateCodeHint() {
    let same = false;
    try { same = connected && cloudAddress(url.value) === cloudAddress(settings.url); } catch {}
    code.required = !same;
    code.placeholder = same ? '留空沿用此服务已保存的授权码' : 'js1.…';
  }
  url.addEventListener('input', updateCodeHint);
  updateCodeHint();
  for (const input of [url, code]) {
    input.addEventListener('paste', event => {
      const content = event.clipboardData?.getData('text/plain') || '';
      if (!content.trim().includes('\n')) return;
      event.preventDefault();
      const pair = pastedPair(content);
      if (!pair) {
        $("form-error").textContent = '请依次粘贴服务地址和设备授权码，每项一行';
        $("form-error").hidden = false;
        return;
      }
      url.value = pair.url;
      code.value = pair.code;
      updateCodeHint();
      $("form-error").hidden = true;
    });
  }
  const merge = field('importLocal', '将当前设备的已有日程与云端合并', !connected, 'checkbox');
  merge.closest('label').classList.add('merge-choice');
  $("fields").append(text('p', connected
    ? '切换服务时，勾选后会把当前记录加入新服务。原服务的数据保存在原配置中。'
    : '首次配对会把旧版或离线保存的日程、TODO 和形象合并到云端。取消勾选可仅载入云端日程，原有记录仍保存在本机。'));
  const about = text('section', '', 'settings-version');
  const hint = text('span', '当前版本 v' + appVersion);
  hint.id = 'settings-version-status';
  hint.setAttribute('role', 'status');
  about.append(hint, action('检查应用更新', () => checkVersion(true)));
  $("fields").append(about, text('div', '', 'settings-release release-banner'));
  displayUpdate(announcedTag);
};
$("appearance").onclick = () => {
  dialog('选择 MBTI 图标', 'appearance');
  const picker = personaPicker(appearance.persona);
  const info = document.createElement('details');
  info.className = 'persona-info';
  info.append(text('summary', '图标应用与同步'));
  info.append(text('p', '形象随日程同步，配对到同一服务的设备会在同步后应用。'));
  if (appearance.platform === 'windows') {
    info.append(text('p', '保存或同步形象后，窗口、release 入口和对应的桌面快捷方式都会更新。EXE 文件本身使用默认图标。'));
    const button = text('button', '用已保存的图标创建或修复桌面快捷方式');
    button.type = 'button';
    button.className = 'persona-shortcut';
    button.onclick = async () => {
      button.disabled = true;
      try {
        // A shortcut always uses the saved choice, never an unsaved radio draft.
        const result = await call('personaShortcut');
        button.textContent = result;
      } catch (error) { button.textContent = error.message; }
      finally { button.disabled = false; }
    };
    info.append(button);
  } else if (appearance.platform === 'android') {
    info.append(text('p', '保存后会更新应用内图标和桌面启动图标。手机桌面可能需要几秒钟刷新。'));
  }
  info.append(text('p', '人物素材来自 16Personalities / NERIS Analytics Limited，组合图标来自本地形象设计包。'));
  $("fields").append(picker, info);
  picker.querySelector('input:checked').focus();
};
async function sync(push = true, throwOnFailure = false, silent = false) {
  if (settings.mode !== 'cloud') throw Error('请先在设置中配对此设备');
  if (locked) throw Error("正在同步，请稍候");
  locked = true;
  petConnection.publish();
  $("sync").disabled = true;
  $("sync-overlay").hidden = silent;
  $("sync-progress-title").textContent = push
    ? "正在与云端同步"
    : "正在更新日程";
  $("sync-progress-detail").textContent = push
    ? "正在交换本机与云端的更改"
    : "正在获取云端的新更改";
  document.body.setAttribute("aria-busy", "true");
  status(push ? "正在同步更改…" : "正在刷新云端日程…");
  try {
    const result=await synchronize(settings, push);
    await refreshCloudPersona();
    status(typeof result === 'string' ? result : '已与云端同步');
    render();
  } catch (e) {
    status(e.message);
    if (throwOnFailure) throw e;
  } finally {
    locked = false;
    publishPanel();
    petConnection.publish();
    $("sync").disabled = false;
    $("sync-overlay").hidden = true;
    document.body.removeAttribute("aria-busy");
  }
}
function panelBusy() {
  return !initialized || locked || !!pendingActions || hasActiveWrites() || $("dialog").open || document.body.inert;
}
// A render done during a write still owns its lock. Publish after releasing
// it so that the Android checklist never stays disabled after the write.
function finishAction() {
  pendingActions--;
  if (phone && !pendingActions) publishPanel();
}
const backgroundSync = syncQueue({
  enabled: () => settings.mode === 'cloud',
  busy: () => panelBusy() || petDraft,
  async run(push) {
    if (!push) {
      const binding = settings;
      push = await hasPendingChanges(binding);
      if (!push && !await remoteChanged(binding)) return;
      if (binding !== settings || panelBusy() || petDraft) {
        backgroundSync.refresh();
        return;
      }
    }
    await sync(push, true, true);
  },
  failed: error => status('自动同步稍后重试。' + error.message),
});
window.addEventListener('item-saved', () => backgroundSync.edited());
window.addEventListener('online', () => backgroundSync.refresh());
function publishPanel() {
  if(window.AndroidNative && initialized)
    call('panelSnapshot',petSnapshot(records(),appearance.persona,panelBusy())).catch(e=>status(e.message));
}
if(window.AndroidNative) {
  window.androidPanelRefresh=publishPanel;
  window.androidBackgroundPull=async()=>{
    await backgroundSync.refreshNow();
    publishPanel();
  };
  window.androidPanelToggle=async command=>{
    let error='';
    try {
      if(panelBusy()) throw Error('请先完成当前编辑或同步');
      pendingActions++;
      try { await executePetCommand(command,{getRows:records,save,isBusy:()=>false});render(); }
      finally { pendingActions--; }
    } catch(e) {error=e.message;}
    publishPanel();await call('panelResult',error);
  };
  const panelButton=text('button','通知清单设置');
  panelButton.onclick=()=>call('panelSettings').catch(e=>status(e.message));
  document.querySelector('.tools').append(panelButton);
}
$("sync").onclick = () => {
  if (settings.mode !== 'cloud') { $("settings").click(); return; }
  if (panelBusy()) { status('请先完成当前操作，再同步'); return; }
  void sync().catch(error => status(error.message));
};
window.addEventListener('sync-progress', e => {
  $("sync-progress-detail").textContent=e.detail;
});
const requestExit = createExitController({
  waitForIdle: async () => {
    while (!initialized || locked || pendingActions || hasActiveWrites()) {
      status("正在等待本地保存或同步完成，再检查退出…");
      await new Promise((r) => setTimeout(r, 50));
    }
    freeze(true);
  },
  hasPending: () => settings.mode === 'cloud' && hasPendingChanges(settings),
  synchronize: () => sync(true, true),
  confirm: (message) => window.confirm(message),
  finish: () => call("exit"),
  notify: status,
  hasDraft: () => petDraft || ($("dialog").open && ["item", "settings", "appearance"].includes(mode)),
  suspend: (value) => {
    document.body.inert = value;
    if (!value) freeze(false);
  },
});
window.addEventListener("native-exit-request", requestExit);
window.native.onExitRequest?.(requestExit);
window.jExitReady = true;
if (window.native.exitTesting)
  window.confirm = (message) => {
    window.native
      .invoke("exitTestPrompt", [message])
      .catch((e) => status(e.message));
    return false;
  };
$("quit").onclick = requestExit;
// Refresh fills without rebuilding the view or losing an open editor/scroll position.
function refreshColors() {
  // Crossing midnight also advances the seven-day completed window and today
  // markers. The editor is outside the view containers and keeps its draft.
  if (renderedDay !== localDate()) {
    render();
    return;
  }
  const map = new Map(records().map((r) => [r.id, r.item]));
  for (const card of document.querySelectorAll(".event,.todo,.long-card")) {
    const item = map.get(card.dataset.itemId);
    if (!item) continue;
    card.classList.remove("course", "future", "important", "past", "done");
    card.classList.add(color(item));
  }
}
setInterval(refreshColors, 60000);
function onResume() {
  if (!initialized || document.hidden) return;
  refreshColors();
  backgroundSync.refresh();
  void checkVersion();
}
window.addEventListener("focus", onResume);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) onResume();
});
setInterval(() => { if (initialized && !document.hidden) void checkVersion(); }, 24 * 60 * 60 * 1000);
$("backup").onclick = async () => {
  try {
    const exported = await call(
      "export",
      JSON.stringify(await exportBackup(), null, 2),
    );
    status(exported ? "备份已导出" : "已取消导出");
  } catch (e) {
    status(e.message);
  }
};
$("import").onchange = async (e) => {
  if (panelBusy()) { status('请先完成当前操作，再导入备份'); e.target.value = ''; return; }
  pendingActions++;
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (
      !["j-schedule-v1", "j-schedule-v2"].includes(data.format) ||
      !Array.isArray(data.operations)
    )
      throw Error("不支持的备份格式");
    if (
      confirm("导入 " + data.operations.length + " 条历史记录？同ID不会重复。")
    ) {
      await importOps(data.operations);
      backgroundSync.edited();
      if (data.format === "j-schedule-v2") {
        if (!Array.isArray(data.longTodoHeads))
          throw Error("长期TODO备份格式不正确");
        await importLongHeads(data.longTodoHeads);
      }
      render();
    }
  } catch (err) {
    status(err.message);
  } finally {
    finishAction();
    e.target.value = "";
  }
};
async function list(type) {
  dialog("多端修改冲突", type);
  $("form").querySelector("button[type=submit]").hidden = true;
  const conflicts = records().filter(r => r.conflict);
  if (!conflicts.length) $("fields").append(text('p', '目前没有需要处理的版本冲突。'));
  for (const r of conflicts) {
    const row = text("div", "", "listrow");
    const titleItem = r.versions.find(v => !v.deleted)?.item || r.item;
    row.append(
      text(
        "strong",
        (titleItem.kind === "longtodo" ? "长期TODO · " : titleItem.date + " ") +
          titleItem.title,
      ),
    );
    for (const v of r.versions) {
      row.append(
        text(
          "p",
          JSON.stringify(v.item) +
            "\n修改时间 " +
            v.at +
            (v.deleted ? "（已删除）" : ""),
        ),
      );
      const b = text("button", v.deleted ? "采用删除操作" : "采用此版本");
      b.type = "button";
      b.onclick = async () => {
        if (locked || pendingActions) return;
        pendingActions++;
        try {
          await save(v.item, r, v.deleted);
          $("dialog").close();
          render();
        } catch (error) { status(error.message); }
        finally { finishAction(); }
      };
      row.append(b);
    }
    $("fields").append(row);
  }
}
$("conflicts").onclick = () => list("conflicts");
$("help").onclick = () => {
  dialog("操作指南", "help");
  $("form").querySelector("button[type=submit]").hidden = true;
  for (const p of [
    phone ? "底部切换每日安排与长期 TODO，再点当前页可回到顶部。点年月选择日期，点左右箭头前后移动一天，点今天可回到当天。" :
      "桌面左侧展示每日安排，右侧为长期TODO。手机在“每日安排”和“长期TODO”两个页面间切换。日期视图仅保留七日与单日，箭头分别移动一周或一天。七日日期导航与时间表使用相同的列宽和滚动区域。",
    "长期 TODO 可填写截止日期和备注。有截止日期的事项按到期顺序展示，其余事项单列。已完成事项折叠显示最近七天，更早的记录按月保存，可随备份导出。点击正文可以编辑，点击方框可以切换完成状态。",
    phone ? "向上滑动可以从当天日程继续浏览当日 TODO。日程按开始时间排列，卡片随内容展开。点“＋日程”添加有时间范围的安排，点“＋TODO”添加只指定日期的事项。" :
      "上方为有时间范围的日程，下方为只有日期的TODO。每个日期的“＋日程”和“＋TODO”分别创建对应类型；表单内也可切换。日程必须填写开始与结束时间；TODO没有时间输入框。双击日程空白区域也可新增日程。",
    "已完成的日程和TODO一律浅绿（包括当天及提前完成）。未完成日程按本地日期与结束时间判断，结束时间已到则浅灰；无时间TODO在日期过去后浅灰。其余普通浅黄、重要浅红。不再单独给课程染色。启动、每分钟及切回应用时刷新颜色；日程和TODO前的方框都可直接勾选。",
    "在编辑事项中展开子项，可添加子日程和子 TODO。日期可跟随父项，也可单独指定。所有子项完成后父项自动完成，勾选或取消父项会一起更新子项。",
    "安卓通知栏可以打开今日和长期清单。允许通知后返回桌面，设备会在后台定期检查云端更新。可在通知清单设置关闭，或点退出程序结束。",
    "重复次数按每周一次展开，后续每个实例独立编辑。删除后不提供逐项恢复；同步保留最小删除标记，防止其他设备重新带回已删事项。",
    "在云端同步设置中输入服务地址和本设备的授权码，点击“连接并同步”。旧版日程可以继续离线使用，首次配对时勾选合并，即可把本机已有日程带到云端。",
    "日程会先保存在本机。启动、返回应用和恢复联网时会检查更新，连续修改会合并同步。需要立即同步时请点击“与云端同步”。",
    "桌宠开启时，关闭桌面主窗口会收起界面。通过托盘或侧栏退出时，如有待上传的改动，可选择同步后退出。安卓系统强制结束任务时无法弹窗，请先主动同步。",
    "多端同时编辑同一事项时，可以在“版本冲突”查看不同版本并选择保留的内容。同步失败时可先离线记录，恢复网络后重试。设备授权失效时请更换授权码。",
    "程序每天检查一次新版，也可从侧栏或设置手动检查。选择“查看新版”可打开下载页，“明天提醒”延后一天，“忽略此版”仅跳过当前版本的自动提醒。",
    "定期使用“导出备份”保存日程副本。设备授权码只用于云端配对，请单独保管。",
    "Windows数据在用户应用数据目录，安卓数据在应用内部存储。卸载前导出备份；安卓安装新版本需相同签名。桌面版桌宠运行期间提供无声提醒；安卓未增加系统闹钟。",
  ])
    $("fields").append(text("p", p));
};
(async () => {
  try {
    settings = await call("settings");
    // Older preview/test bridges can omit appearance without blocking calendar data.
    try { appearance = (await call('appearance')) || appearance; } catch {}
    applyPersona(appearance.persona);
    await load();
    await refreshCloudPersona();
    let verification = {};
    if (window.native.testing && !window.native.petTesting) {
      const { verifyNative } = await import("./smoke.mjs");
      verification = await verifyNative();
      if (window.native.exitTesting) settings = await call('settings');
    }
    render();
    focusToday();
    await call("ready", {
      ...verification,
      days: document.querySelectorAll(".date-choice").length,
      items: records().length,
    });
    if (settings.mode !== 'cloud') status(phone ? "本地模式 · 可在设置中配对" : "本地模式 · 在设置中配对此设备，即可同步已有日程");
  } catch (e) {
    status(e.message);
  } finally {
    initialized = true;
    publishPanel();
    petConnection.publish();
  }
  if (window.native.testing) return;
  if (settings.mode === 'cloud') backgroundSync.refresh();
  displayUpdate(releases.available());
  void checkVersion();
})();
