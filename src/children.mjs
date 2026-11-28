import {color} from './model.mjs';
import {orderGrip} from './order-grip.mjs';

// Project only the order of already-saved IDs onto their existing slots.
// A draft addition, deletion or title change must not leak into this write.
export function orderedChildren(item, path, ids) {
  const children=item.children || [];
  if(path.length) {
    const at=children.findIndex(c=>c.id===path[0]);
    if(at<0)return item;
    const child=orderedChildren(children[at],path.slice(1),ids);
    return child===children[at]?item:{...item,children:children.map((c,i)=>i===at?child:c)};
  }
  const byId=new Map(children.map(c=>[c.id,c]));
  const ordered=ids.map(id=>byId.get(id)).filter(Boolean);
  const slots=new Set(ordered);
  let index=0;
  const next=children.map(c=>slots.has(c)?ordered[index++]:c);
  return next.every((c,i)=>c===children[i])?item:{...item,children:next};
}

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
        row.dataset.orderId=child.id;
        const check=el('input');check.type='checkbox';check.checked=child.done;
        check.setAttribute('aria-label','完成 '+child.title);
        check.onchange=()=>{check.checked=!!child.done;onToggle(record,childPath);};
        const name=button(child.title,()=>onEdit(record.item,record,childPath));
        name.className='node-title';
        const line=el('div','','node-line');line.append(check,name);row.append(line);
        if(parent.children.length>1) {
          line.append(orderGrip(row,child.title,offset=>{
            const ids=parent.children.map(c=>c.id);
            const from=ids.indexOf(child.id);
            ids.splice(from,1);ids.splice(from+offset,0,child.id);
            row.dispatchEvent(new CustomEvent("order-children",{bubbles:true,detail:{record,path,ids}}));
          }));
        }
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
