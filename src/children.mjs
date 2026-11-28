import {color} from './model.mjs';

export function completeGroup(item, done) {
  if (!item.children?.length) return {...item, done};
  return {...item, done, children:item.children.map(child=>completeGroup(child,done))};
}
export function groupTitle(item) {
  const children=item.children || [];
  return children.length ? item.title+' · '+children.filter(c=>c.done).length+'/'+children.length : item.title;
}
export function toggleBranch(item,path) {
  if (!path.length) return completeGroup(item,!item.done);
  const [id,...rest]=path;
  if (!item.children?.some(c=>c.id===id)) throw Error('子项已变更，请重新打开');
  const children=item.children.map(c=>c.id===id?toggleBranch(c,rest):c);
  return {...item,children,done:children.every(c=>c.done)};
}
function el(tag,value,cls) {
  const node=document.createElement(tag);
  if(value)node.textContent=value;
  if(cls)node.className=cls;
  return node;
}
function button(label,click) {
  const b=el('button',label);b.type='button';b.onclick=click;return b;
}
const expanded=new Set();
// Key by root and full path because copied items can share local child IDs.
export function attachTree(body,record,onEdit,onToggle) {
  if(!record.item.children?.length)return;
  const wrap=el('div','','tree-card-content');
  body.replaceWith(wrap);wrap.append(body);
  function branch(parent,path,inheritedDate) {
    const details=el('details','','task-branch');
    const key=JSON.stringify([record.id,...path]);
    const summary=el('summary','子项 '+parent.children.filter(c=>c.done).length+'/'+parent.children.length);
    details.append(summary);
    function populate() {
      if(details.children.length>1)return;
      for(const child of parent.children) {
        const childPath=[...path,child.id];
        const date=child.date||inheritedDate||'';
        const row=el('div','','task-node '+color({...child,date}));
        const check=el('input');check.type='checkbox';check.checked=child.done;
        check.setAttribute('aria-label','完成 '+child.title);
        check.onchange=()=>{check.checked=!!child.done;onToggle(record,childPath);};
        const name=button(child.title,()=>onEdit(record.item,record,childPath));
        name.className='node-title';
        const line=el('div','','node-line');line.append(check,name);row.append(line);
        const meta=[child.important?'重要':'',date,child.start?child.start+'–'+child.end:'',child.location,child.notes].filter(Boolean);
        if(meta.length)row.append(el('small',meta.join(' · '),'node-meta'));
        if(child.children?.length)row.append(branch(child,childPath,date));
        details.append(row);
      }
    }
    details.open=expanded.has(key);
    if(details.open)populate();
    details.ontoggle=()=>{
      if(!details.isConnected)return;
      if(details.open){expanded.add(key);populate();}else expanded.delete(key);
    };
    return details;
  }
  wrap.append(branch(record.item,[],record.item.date||record.item.ddl));
}

export function childEditor(host,initial,parentCheck,rootType,focusPath=[]) {
  const group=el('details','','child-group'), summary=el('summary'), list=el('div');
  const rows=[];
  function makeInput(type,label,value='') {
    const input=el('input');input.type=type;input.setAttribute('aria-label',label);
    input.value=value||'';return input;
  }
  function update() {
    function roll(row) {
      row.children.forEach(roll);
      if(row.children.length)row.check.checked=row.children.every(c=>c.check.checked);
      row.check.indeterminate=!row.check.checked && row.children.some(c=>c.check.checked||c.check.indeterminate);
      row.label.textContent=row.title.value||'新子项';
      row.add.hidden=!(rootType()==='longtodo' && row.kind.value==='todo');
      row.kind.disabled=row.children.length>0;
    }
    rows.forEach(roll);
    if(rows.length)parentCheck.checked=rows.every(r=>r.check.checked);
    parentCheck.indeterminate=!parentCheck.checked && rows.some(r=>r.check.checked||r.check.indeterminate);
    summary.textContent=rows.length?'子项 · '+rows.filter(r=>r.check.checked).length+'/'+rows.length:'添加子项';
  }
  function mark(row,done){row.check.checked=done;row.children.forEach(c=>mark(c,done));}
  function insert(container,siblings,child={},depth=1,open=false) {
    const id=child.id||crypto.randomUUID();
    const node=el('details','','edit-node');node.open=open||focusPath.includes(id);
    const label=el('summary',child.title||'新子项');node.append(label);
    const fields=el('div','','child-row');
    const check=makeInput('checkbox','子项完成');check.checked=!!child.done;
    const title=makeInput('text','子项内容',child.title);title.placeholder='子项内容';
    const kind=el('select');kind.setAttribute('aria-label','子项类型');
    kind.add(new Option('子 TODO','todo'));if(depth===1)kind.add(new Option('子日程','schedule'));
    kind.value=child.kind||'todo';
    const date=makeInput('date','日期或截止日期',child.date||child.ddl);
    const start=makeInput('time','开始时间',child.start||'09:00'),end=makeInput('time','结束时间',child.end||'10:00');
    const times=el('div','','child-times');times.append(start,'至',end);
    const important=makeInput('checkbox','重要');important.checked=!!child.important;
    const location=makeInput('text','地点',child.location),notes=el('textarea');notes.value=child.notes||'';
    location.placeholder='地点';notes.placeholder='备注';notes.setAttribute('aria-label','备注');
    const attributes=el('details','','child-attrs');attributes.append(el('summary','日期、重要性及备注'));
    const dateLabel=el('label','日期 / 截止日期（可选）');dateLabel.append(date);
    const priority=el('label','重要');priority.prepend(important);
    attributes.append(dateLabel,priority,location,notes);
    const nested=el('div','','edit-branches');
    const row={id,child,label,check,title,kind,date,start,end,important,location,notes,node,children:[]};
    row.add=button('＋ 下级 TODO',()=>insert(nested,row.children,{},depth+1,true));
    const remove=button('移除',()=>{siblings.splice(siblings.indexOf(row),1);node.remove();update();});
    const copy=button('复制此项',()=>{
      try {
        const clone=readRow(row);
        function assignIds(item){item.id=crypto.randomUUID();for(const child of item.children||[])assignIds(child);}
        assignIds(clone);clone.title+='（副本）';
        insert(container,siblings,clone,depth,true);
      } catch(error){title.setCustomValidity(error.message);title.reportValidity();title.setCustomValidity('');}
    });
    attributes.append(copy);
    fields.append(check,title,kind,remove);
    node.append(fields,times,attributes,nested,row.add);container.append(node);siblings.push(row);
    const show=()=>{times.hidden=kind.value!=='schedule';update();};
    kind.onchange=show;check.onchange=()=>{mark(row,check.checked);update();};title.oninput=update;
    for(const c of child.children||[])insert(nested,row.children,c,depth+1);
    show();
    if(open||focusPath.at(-1)===id)title.focus();
  }
  const add=button('＋ 子项',()=>insert(list,rows,{},1,true));
  group.append(summary,list,add);host.append(group);
  group.open=focusPath.length>0;
  for(const c of initial||[])insert(list,rows,c);
  update();
  parentCheck.onchange=()=>{rows.forEach(r=>mark(r,parentCheck.checked));update();};
  const readRow=row=>{
    const timed=row.kind.value==='schedule';
    if(!row.title.value.trim() || (timed && (!row.start.value||!row.end.value||row.end.value<=row.start.value))) {
      for(let p=row.node;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;
      row.title.focus();throw Error('请填写子项标题，子日程结束时间必须晚于开始时间');
    }
    const item={...row.child,id:row.id,title:row.title.value.trim(),kind:row.kind.value,date:row.date.value,
      done:row.check.checked,important:row.important.checked,location:row.location.value.trim(),notes:row.notes.value.trim(),
      start:timed?row.start.value:'',end:timed?row.end.value:''};
    delete item.children;
    if(row.children.length){
      if(rootType()!=='longtodo'||timed)throw Error('只有长期 TODO 可保存多层 TODO，请先移除下级或保留长期类型');
      item.children=row.children.map(readRow);
    }
    return item;
  };
  const read=()=>rows.map(readRow);read.refresh=update;return read;
}
