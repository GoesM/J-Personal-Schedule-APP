// Only direct sibling rows are drop targets. Keep the DOM untouched until drop,
// so cancelling a gesture cannot change the order or detach the captured pointer.
export function orderGrip(row, name, move) {
  const grip = document.createElement("button");
  grip.type = "button";
  grip.className = "order-grip";
  grip.textContent = "⠿";
  grip.title = "拖动调整同级顺序，也可使用上下方向键";
  grip.setAttribute("aria-label", "调整顺序：" + name);
  const siblings = () => Array.from(row.parentElement.children).filter(n => n.hasAttribute("data-order-id"));
  grip.onkeydown = e => {
    if (!["ArrowUp","ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const rows = siblings(), from = rows.indexOf(row);
    const to = from + (e.key === "ArrowUp" ? -1 : 1);
    if (rows[to]) move(to - from);
  };
  grip.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || grip.onpointerup) return;
    e.preventDefault();
    const id = e.pointerId, rows = siblings(), from = rows.indexOf(row);
    const others = rows.filter(n => n !== row);
    if (!others.length) return;
    const container = row.parentElement;
    let scroller = container;
    while (scroller && !/^(auto|scroll)$/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    let x=e.clientX, y=e.clientY, frame=0, marked, to=from, started=false;
    function locate() {
      marked?.classList.remove("order-before","order-after");
      marked = null;
      const bounds = container.getBoundingClientRect();
      to = from;
      if (x < bounds.left || x > bounds.right || y < bounds.top-10 || y > bounds.bottom+10) return;
      to = others.findIndex(n => {
        const head = n.firstElementChild.getBoundingClientRect();
        return y < head.top + head.height / 2;
      });
      if (to < 0) to = others.length;
      if (to === from) return;
      marked = others[to] || others.at(-1);
      marked.classList.add(others[to] ? "order-before" : "order-after");
    }
    function tick() {
      if (!grip.isConnected) {stop();return;}
      if (scroller && started) {
        const bounds = scroller.getBoundingClientRect();
        if (x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom) {
          if (y < bounds.top+28) scroller.scrollTop -= 6;
          else if (y > bounds.bottom-28) scroller.scrollTop += 6;
        }
        locate();
      }
      frame=requestAnimationFrame(tick);
    }
    function stop() {
      cancelAnimationFrame(frame);
      marked?.classList.remove("order-before","order-after");
      row.classList.remove("order-dragging");
      grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null;
      if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
    }
    grip.setPointerCapture(id);
    grip.onpointermove = event => {
      if (event.pointerId !== id) return;
      x=event.clientX;y=event.clientY;
      if (!started && Math.abs(y-e.clientY)<4) return;
      started=true;row.classList.add("order-dragging");locate();
    };
    grip.onpointerup = event => {
      if (event.pointerId!==id) return;
      x=event.clientX;y=event.clientY;if(started) locate();
      stop();
      if(started && to!==from) move(to-from);
    };
    grip.onpointercancel=grip.onlostpointercapture=stop;
    frame=requestAnimationFrame(tick);
  };
  return grip;
}
