import {orderGrip} from "./order-grip.mjs";
// This component owns the unsaved child controls for one open item form.
// Switching views or closing a branch keeps those controls and their drafts alive.
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}
function button(text, className, click) {
  const node = element("button", className, text);
  node.type = "button";
  node.onclick = click;
  return node;
}
function input(type, label, value) {
  const node = element("input");
  node.type = type;
  node.setAttribute("aria-label", label);
  if (type === "checkbox") node.checked = !!value;
  else node.value = value || "";
  return node;
}
function field(label, control) {
  const node = element("label", "sub-field", label);
  node.append(control);
  return node;
}

export function childEditor(host, initial, parentCheck, rootType, focusPath = [], onOrder) {
  const form = host.closest("form");
  const switcher = element("div", "editor-switch");
  const info = button("事项信息", "", () => view(false));
  const tasks = button("子项清单", "", () => view(true));
  const count = element("span", "sub-count");
  tasks.append(count);
  switcher.append(info, tasks);
  host.before(switcher);
  const panel = element("section", "child-group");
  panel.setAttribute("aria-label", "子项清单");
  const head = element("div", "sub-head");
  const context = element("h3");
  const progress = element("span", "sub-progress");
  const heading = element("div");
  heading.append(context, progress);
  const list = element("div", "sub-list");
  const roots = [];
  let active = null;
  let sorting = false;
  const sort = button("排序", "sub-sort", () => {
    sorting = !sorting;
    if (sorting) edit(null);
    refresh();
  });
  const announcement = element("span", "sub-announcement");
  announcement.setAttribute("role", "status");
  const add = button("＋ 添加子项", "sub-add", () => insertNew(null));
  const empty = element("p", "sub-empty", "还没有子项");
  const tools = element("div", "sub-tools");
  tools.append(sort, add);
  head.append(heading, tools);
  panel.append(head, empty, list, announcement);
  host.append(panel);

  function view(children) {
    form.dataset.itemView = children ? "children" : "info";
    info.setAttribute("aria-pressed", String(!children));
    tasks.setAttribute("aria-pressed", String(children));
    context.textContent = host.querySelector('[name="title"]').value.trim() || "新事项";
    host.scrollTop = 0;
  }
  function setOpen(row, open) {
    row.branch.hidden = !open;
    row.fold.setAttribute("aria-expanded", String(open));
    row.fold.textContent = open ? "▾" : "▸";
    row.fold.setAttribute("aria-label", (open ? "收起 " : "展开 ") + (row.title.value || "子项"));
  }
  function edit(row) {
    if (active) {
      active.settings.hidden = true;
      active.details.setAttribute("aria-expanded", "false");
      active.details.textContent = "详情";
    }
    active = row;
    if (!row) return;
    for (let p = row.parent; p; p = p.parent) setOpen(p, true);
    row.settings.hidden = false;
    row.details.setAttribute("aria-expanded", "true");
    row.details.textContent = "收起详情";
  }
  function refresh() {
    let canSort = false;
    function roll(row, index, siblings) {
      row.children.forEach(roll);
      if (siblings.length > 1) canSort = true;
      row.grip.hidden = sorting || siblings.length < 2;
      row.moves.hidden = !sorting || siblings.length < 2;
      row.up.disabled = index === 0;
      row.down.disabled = index === siblings.length - 1;
      row.details.hidden = sorting;
      if (row.children.length) row.check.checked = row.children.every(c => c.check.checked);
      row.check.indeterminate = !row.check.checked && row.children.some(c => c.check.checked || c.check.indeterminate);
      row.node.classList.toggle("sub-done", row.check.checked);
      row.fold.hidden = !row.children.length;
      row.kind.disabled = !!row.children.length;
      row.add.hidden = rootType() !== "longtodo" || row.kind.value !== "todo";
      const timed = row.kind.value === "schedule";
      row.times.hidden = !timed;
      row.meta.textContent = [row.important.checked ? "重要" : "", timed ? "日程" : "",
        row.date.value, timed ? row.start.value + "–" + row.end.value : "",
        row.children.length ? row.children.filter(c=>c.check.checked).length + "/" + row.children.length + " 子项" : ""].filter(Boolean).join(" · ");
      row.meta.hidden = !row.meta.textContent;
    }
    roots.forEach(roll);
    sort.hidden = !canSort && !sorting;
    sort.textContent = sorting ? "结束排序" : "排序";
    sort.setAttribute("aria-pressed", String(sorting));
    add.hidden = sorting;
    const done = roots.filter(r => r.check.checked).length;
    if (roots.length) parentCheck.checked = done === roots.length;
    parentCheck.indeterminate = !parentCheck.checked && roots.some(r => r.check.checked || r.check.indeterminate);
    progress.textContent = roots.length ? "直属子项已完成 " + done + " / " + roots.length : "";
    count.textContent = String(roots.length);
    empty.hidden = !!roots.length;
  }
  function mark(row, done) {
    row.check.checked = done;
    row.children.forEach(c => mark(c, done));
  }
  // The array is serialized by readRow; move the same DOM subtree to retain all drafts.
  async function move(row, offset) {
    const siblings = row.parent ? row.parent.children : roots;
    const from = siblings.indexOf(row);
    const to = from + offset;
    if (to < 0 || to >= siblings.length) return;
    const focused = document.activeElement;
    const ids = siblings.map(c=>c.id);
    ids.splice(from,1);ids.splice(to,0,row.id);
    const path=[];
    for(let p=row.parent;p;p=p.parent) path.unshift(p.id);
    let pending;
    try {
      pending=onOrder?.(path,ids);
      if(pending) {form.inert=true;await pending;}
    } catch(error) {
      const message=form.querySelector("#form-error");
      message.textContent=error.message;message.hidden=false;
      return;
    } finally {if(pending)form.inert=false;}
    siblings.splice(from, 1);
    siblings.splice(to, 0, row);
    row.node.parentElement.insertBefore(row.node, siblings[to + 1]?.node || null);
    refresh();
    const fallback = sorting ? (offset < 0 ? row.down : row.up) : row.grip;
    const target = row.node.contains(focused) && !focused.disabled ? focused : fallback;
    target.focus({preventScroll:true});
    target.scrollIntoView?.({block:"nearest"});
    announcement.textContent = (row.title.value || "子项") + "，同级第 " + (to + 1) + " 项，共 " + siblings.length + " 项";
  }
  function insertNew(parent, item = {}) {
    if (parent) setOpen(parent, true);
    edit(null);
    const row = insert(parent, item);
    refresh();
    row.title.focus();
    row.title.select();
  }
  function insert(parent, item) {
    const siblings = parent ? parent.children : roots;
    const node = element("div", "sub-node");
    const depth = parent ? parent.depth + 1 : 0;
    node.style.setProperty("--depth", Math.min(depth, 4));
    const line = element("div", "sub-line");
    const title = input("text", "子项内容", item.title);
    title.placeholder = "输入子项名称";
    title.title = "Alt + ↑ / ↓ 调整同级顺序";
    const check = input("checkbox", "子项完成", item.done);
    const checkArea = element("label", "sub-check");
    checkArea.append(check);
    const meta = element("small", "sub-meta");
    const content = element("div", "sub-content");
    content.append(title, meta);
    const branch = element("div", "sub-branch");
    const settings = element("div", "sub-settings");
    const fold = button("▸", "sub-fold", () => setOpen(row, branch.hidden));
    const details = button("详情", "sub-details", () => edit(active === row ? null : row));
    details.setAttribute("aria-expanded", "false");
    settings.hidden = true;
    const kind = element("select");
    kind.add(new Option("TODO", "todo"));
    if (!parent) kind.add(new Option("日程", "schedule"));
    kind.value = item.kind || "todo";
    const date = input("date", "日期或截止日期", item.date || item.ddl);
    const start = input("time", "开始时间", item.start || "09:00");
    const end = input("time", "结束时间", item.end || "10:00");
    const times = element("div", "sub-times");
    times.append(field("开始", start), field("结束", end));
    const location = input("text", "地点", item.location);
    const notes = element("textarea");
    notes.value = item.notes || "";
    notes.rows = 2;
    const important = input("checkbox", "重要", item.important);
    const priority = element("label", "sub-priority");
    priority.append(important, "重要");
    const row = {id:item.id || crypto.randomUUID(), item, parent, depth, node, title, check,
      fold, branch, details, settings, kind, date, start, end, times, location, notes, important, meta, children:[]};
    node.dataset.orderId=row.id;
    row.grip=orderGrip(node,item.title || "子项",offset=>move(row,offset));
    row.moves = element("div", "sub-moves");
    row.up = button("↑", "sub-step", () => move(row, -1));
    row.down = button("↓", "sub-step", () => move(row, 1));
    for (const [control, label] of [[row.up, "上移"], [row.down, "下移"]]) {
      control.title = label;
      control.setAttribute("aria-label", label);
    }
    row.moves.append(row.up, row.down);
    row.add = button("＋ 下级 TODO", "sub-command", () => insertNew(row));
    const copy = button("复制", "sub-command", () => {
      try {
        const clone = readRow(row);
        function renew(value) {value.id = crypto.randomUUID(); value.children?.forEach(renew);}
        renew(clone);
        clone.title += "（副本）";
        insertNew(parent, clone);
      } catch { /* readRow already reveals and focuses the invalid field. */ }
    });
    const remove = button("移除", "sub-remove", () => {
      const at = siblings.indexOf(row);
      siblings.splice(at, 1);
      edit(null);
      node.remove();
      refresh();
      (siblings[at]?.title || siblings[at - 1]?.title || parent?.title || add).focus();
    });
    const actions = element("div", "sub-commands");
    actions.append(row.add, copy, remove);
    const noteField = field("备注", notes);
    noteField.classList.add("sub-notes");
    settings.append(field("类型", kind), field("日期 / 截止日期", date), times, field("地点", location), priority, noteField, actions);
    line.append(row.grip, fold, checkArea, content, details, row.moves);
    node.append(line, settings, branch);
    (parent ? parent.branch : list).append(node);
    siblings.push(row);
    setOpen(row, false);
    check.onchange = () => {mark(row, check.checked); refresh();};
    for (const control of [kind, date, start, end, important]) control.onchange = refresh;
    title.onkeydown = event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && ["ArrowUp","ArrowDown"].includes(event.key)) {
        event.preventDefault();
        move(row, event.key === "ArrowUp" ? -1 : 1);
        return;
      }
      if (event.key !== "Enter") return;
      event.preventDefault();
      if (!sorting && title.value.trim()) insertNew(parent);
    };
    for (const child of item.children || []) insert(row, child);
    return row;
  }
  function invalid(row, control, message) {
    sorting = false;
    refresh();
    view(true);
    edit(row);
    control.focus();
    control.setCustomValidity(message);
    control.reportValidity();
    control.setCustomValidity("");
    throw Error(message);
  }
  function readRow(row) {
    const timed = row.kind.value === "schedule";
    if (!row.title.value.trim()) invalid(row, row.title, "请填写子项名称");
    if (timed && (!row.start.value || !row.end.value || row.end.value <= row.start.value))
      invalid(row, row.end, "结束时间必须晚于开始时间");
    if (row.children.length && (rootType() !== "longtodo" || timed))
      invalid(row, row.title, "多层子项需使用长期 TODO 类型");
    const value = {...row.item, id:row.id, title:row.title.value.trim(), kind:row.kind.value, date:row.date.value,
      start:timed ? row.start.value : "", end:timed ? row.end.value : "", location:row.location.value.trim(),
      notes:row.notes.value.trim(), important:row.important.checked, done:row.check.checked};
    delete value.ddl;
    delete value.children;
    if (row.children.length) value.children = row.children.map(readRow);
    return value;
  }
  for (const item of initial || []) insert(null, item);
  parentCheck.onchange = () => {roots.forEach(r => mark(r, parentCheck.checked)); refresh();};
  refresh();
  view(!!focusPath.length);
  let target;
  for (const id of focusPath) target = (target ? target.children : roots).find(r=>r.id === id);
  if (target) {edit(target); target.title.focus();}
  const read = () => roots.map(readRow);
  read.refresh = refresh;
  read.showInfo = () => view(false);
  return read;
}
