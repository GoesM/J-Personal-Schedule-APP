/** Device-local pane ratio. Pointer capture supports mouse/touch; arrows support keyboard. */
export function splitter({available, applyRatio, visibleRatio}) {
  const grip=document.createElement('div');
  grip.className='pane-splitter'; grip.tabIndex=0;
  grip.setAttribute('role','separator'); grip.setAttribute('aria-orientation','horizontal');
  grip.setAttribute('aria-label','拖动调整当日日程与当日TODO高度');
  grip.title='拖动调整高度；方向键微调，双击恢复默认';
  let ratio=.68;
  try { const stored=Number(localStorage.getItem('daily-pane-ratio')); if(stored>=.2&&stored<=.85)ratio=stored; } catch {}
  function apply(value, reason = "resize") {
    ratio=Math.max(.2,Math.min(.85,value));
    applyRatio(ratio, reason);
    grip.setAttribute('aria-valuemin','20');grip.setAttribute('aria-valuemax','85');grip.setAttribute('aria-valuenow',String(Math.round(ratio*100)));
    if(reason !== "initial") try {localStorage.setItem('daily-pane-ratio',String(ratio));}catch{}
  }
  grip.onpointerdown=e=>{
    if(e.button!==0)return;
    const height=available();
    if(height<=0)return;
    const initialY=e.clientY, initialRatio=visibleRatio?.() || ratio, pointer=e.pointerId;
    const move=event=>{if(event.pointerId===pointer&&grip.isConnected)apply(initialRatio+(event.clientY-initialY)/height);};
    const stop=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);window.removeEventListener('blur',stop);};
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);window.addEventListener('blur',stop);
    e.preventDefault();
  };
  grip.onkeydown=e=>{if(['ArrowUp','ArrowDown','Home'].includes(e.key)){e.preventDefault();apply(e.key==='Home'?.68:(visibleRatio?.() || ratio)+(e.key==='ArrowUp'?-.03:.03),e.key==='Home'?'reset':'resize');}};
  grip.ondblclick=()=>apply(.68,"reset");
  apply(ratio,"initial");return grip;
}
