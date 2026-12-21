/** Only installed by the native Android bridge. One continuous list, even in landscape. */
import { element, eventCard, todoCard } from "./planner-view.mjs";
import { localDate, shift } from "./model.mjs";

const paths = {
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  down: "M6 9l6 6 6-6",
  sync: "M20 5v5h-5M4 19v-5h5M20 10a8.2 8.2 0 0 0-15-2M4 14a8.2 8.2 0 0 0 15 2",
  menu: "M4 6h16M4 12h16M4 18h16",
  add: "M5 12h14M12 5v14",
  date: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4M16 3v4M8 15h3",
  list: "M4 6l1.5 1.5L9 4M12 6h8M4 12l1.5 1.5L9 10M12 12h8M4 18l1.5 1.5L9 16M12 18h8",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3.5 2",
  pin: "M19.5 10c0 5-7.5 12-7.5 12S4.5 15 4.5 10a7.5 7.5 0 0 1 15 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
};
function icon(key) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "phone-icon");
  path.setAttribute("d", paths[key]);
  svg.append(path);
  return svg;
}
function heading(timed, rows, add) {
  const header = element("header", "", "phone-heading");
  const label = timed ? "日程" : "TODO";
  const count = rows.filter(r => r.item.done).length;
  const button = element("button", label, timed ? "add-schedule" : "add-todo");
  button.prepend(icon("add"));
  button.setAttribute("aria-label", "添加当日" + label);
  button.onclick = add;
  header.append(icon(timed ? "clock" : "list"), element("h3", timed ? "当日日程" : "当日 TODO"));
  if (rows.length) {
    const progress = element("span", count + "/" + rows.length, "phone-progress");
    progress.setAttribute("aria-label", "已完成 " + count + " 项，共 " + rows.length + " 项");
    header.append(progress);
  }
  header.append(button);
  return header;
}

// Keep the shared edit, completion and nested TODO handlers; only change the framing.
function eventRow(r, onEdit, onToggle) {
  const { start, end } = r.item;
  const row = element("div", "", "phone-event");
  const card = eventCard(r, onEdit, onToggle);
  const clock = card.querySelector(".event-time");
  clock.replaceChildren(element("time", start), element("time", end));
  clock.setAttribute("aria-label", start + " 至 " + end);
  card.querySelector(".event-location")?.prepend(icon("pin"));
  row.append(clock, card);
  return row;
}
function day({ selected, items, onEdit, onNew, onToggle }) {
  const content = element("div", "", "phone-agenda");
  const today = items.filter(r => r.item.date === selected);
  const events = today.filter(r => r.item.start).sort((a, b) =>
    a.item.start.localeCompare(b.item.start) || a.item.end.localeCompare(b.item.end));
  const todos = today.filter(r => !r.item.start);
  for (const [timed, rows] of [[true, events], [false, todos]]) {
    const group = element("section");
    const add = () => onNew(selected, timed);
    group.append(heading(timed, rows, add));
    for (const r of rows) {
      const row = timed ? eventRow(r, onEdit, onToggle) : todoCard(r, onEdit, onToggle);
      row.querySelector(".check-toggle").setAttribute("aria-label",
        (r.item.done ? "取消完成 " : "完成 ") + r.item.title);
      group.append(row);
    }
    if (!rows.length) {
      const empty = element("button", timed ? "当天暂无日程" : "当天暂无待办", "phone-empty");
      empty.onclick = add;
      group.append(empty);
    }
    content.append(group);
  }
  return content;
}

// The disclosure already includes the progress, so a second count in the
// title needlessly wraps on small displays. Leave the desktop titles intact.
function simplifyHeadings(root, items) {
  const titles = new Map(items.filter(r => r.item.children?.length).map(r => [r.id, r.item.title]));
  for (const card of root.querySelectorAll("[data-item-id]")) {
    if (titles.has(card.dataset.itemId)) card.querySelector("strong").textContent = titles.get(card.dataset.itemId);
  }
}

function longHeadings(pane) {
  const groups = pane.querySelectorAll(".long-group");
  for (const [index, group] of groups.entries()) {
    const heading = group.querySelector("h3");
    const count = group.querySelectorAll(".long-card").length;
    heading.replaceChildren(icon(index ? "list" : "date"),
      index ? "无截止日期" : "按截止日期", element("span", String(count), "phone-progress"));
  }
}

export function installAndroidPlanner() {
  const $ = id => document.getElementById(id);
  const find = selector => document.querySelector(selector);
  document.body.classList.add("android-ui");
  const prev = $("prev"), next = $("next"), dock = find(".mobile-pages");
  $("date-nav").append(prev, next);
  $("date-nav").setAttribute("aria-label", "切换日期");
  prev.replaceChildren(icon("back"));
  next.replaceChildren(icon("next"));
  $("today").textContent = "今天";
  find(".header-actions").prepend($("today"));
  $("sync").replaceChildren(icon("sync"));
  $("menu").replaceChildren(icon("menu"));
  const title = find(".page-title");
  const picker = element("div", "", "phone-month");
  picker.append($("period-title"), icon("down"), $("center"));
  title.append(picker, $("status"));
  find(".planner-toolbar").remove();
  $("long-width-grip").remove();
  find(".topbar").after(find(".global-search"));
  $("page-daily").prepend(icon("date"));
  $("page-long").prepend(icon("list"));
  $("add").replaceChildren(icon("add"));
  $("page-daily").after($("add"));
  find(".workspace").append(dock);

  function dateRail(selected, select, visible) {
    const fragment = document.createDocumentFragment();
    fragment.append(prev);
    const today = localDate();
    for (let offset = -2; offset <= 2; offset++) {
      const date = shift(selected, offset);
      const weekday = "周" + "日一二三四五六"[new Date(date + "T12:00:00").getDay()];
      const choice = element("button", "", "phone-date");
      choice.dataset.date = date;
      choice.setAttribute("aria-pressed", String(date === selected));
      choice.setAttribute("aria-label", date + " " + weekday);
      if (date === today) choice.classList.add("is-today");
      if (visible.some(r => r.item.date === date)) choice.classList.add("has-items");
      choice.append(element("span", date === today ? "今天" : weekday),
        element("strong", String(Number(date.slice(8)))));
      choice.onclick = () => select(date);
      fragment.append(choice);
    }
    fragment.append(next);
    return fragment;
  }

  // App saves and cloud refreshes replace the DOM. Keep the first visible card
  // at its screen position even when an earlier entry grows or disappears.
  const positions = new Map();
  let active;
  function rememberScroll() {
    if (!active) return;
    const { page, key, pane } = active;
    const top = pane.getBoundingClientRect().top;
    const anchor = pane.scrollTop && Array.from(pane.querySelectorAll("[data-item-id]"))
      .find(card => card.getBoundingClientRect().bottom > top);
    positions.set(page, { key, y: pane.scrollTop, id: anchor?.dataset?.itemId,
      offset: anchor ? anchor.getBoundingClientRect().top - top : 0 });
  }
  function restoreScroll({ page, selected, query }) {
    const long = page === "long";
    const key = JSON.stringify([query, long ? null : selected]);
    const pane = $(long ? "long-pane" : "calendar");
    active = { key, page, pane };
    $("add").setAttribute("aria-label", long ? "新建长期 TODO" : "新建当日事项");
    $("long-badge").hidden = $("long-badge").textContent === "0";
    const saved = positions.get(page);
    if (!saved || key !== saved.key) {
      pane.scrollTop = 0;
      return;
    }
    const anchor = saved.id && Array.from(pane.querySelectorAll("[data-item-id]"))
      .find(card => card.dataset.itemId === saved.id);
    if (anchor) pane.scrollTop += anchor.getBoundingClientRect().top - pane.getBoundingClientRect().top - saved.offset;
    else pane.scrollTop = saved.y;
  }
  function layoutCards(daily, long) {
    simplifyHeadings($("calendar"), daily);
    simplifyHeadings($("long-pane"), long);
    longHeadings($("long-pane"));
  }
  return { day, dateRail, layoutCards, rememberScroll, restoreScroll };
}
