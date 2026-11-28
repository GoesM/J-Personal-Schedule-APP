export function installSidebarWidth(layout,grip,pane) {
  const key='long-sidebar-width';
  let preferred=Number(localStorage.getItem(key)) || 0;
  function apply() {
    const max=Math.max(210,layout.clientWidth-270);
    const width=Math.min(max,Math.max(210,preferred || (window.innerWidth<=1100?250:298)));
    layout.style.setProperty('--long-width',width+'px');
    grip.setAttribute('aria-valuemin','210');grip.setAttribute('aria-valuemax',String(max));
    grip.setAttribute('aria-valuenow',String(Math.round(width)));
  }
  function change(width) {
    preferred=Math.min(Math.max(210,layout.clientWidth-270),Math.max(210,width));apply();
  }
  function reset(){preferred=0;localStorage.removeItem(key);apply();}
  grip.ondblclick=reset;
  grip.onkeydown=e=>{
    if(e.key==='Home'){e.preventDefault();reset();return;}
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();change(pane.getBoundingClientRect().width+(e.key==='ArrowLeft'?20:-20));
    localStorage.setItem(key,String(preferred));
  };
  grip.onpointerdown=e=>{
    if(e.button!==0)return;
    const width=pane.getBoundingClientRect().width,x=e.clientX;
    grip.setPointerCapture(e.pointerId);e.preventDefault();
    grip.onpointermove=move=>{if(move.pointerId===e.pointerId)change(width+x-move.clientX);};
    grip.onlostpointercapture=()=>{grip.onpointermove=null;localStorage.setItem(key,String(preferred));};
  };
  window.addEventListener('resize',apply);apply();
}
