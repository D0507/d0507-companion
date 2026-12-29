(function(g){'use strict';const A=g.D0507;if(!A)return;const base=g.BASE||'./',M=g.D0507WorkspaceModel,esc=A.esc;const L=s=>A.L({th:s,en:M.EN[s]||s});
const icons={money:'M3 6h18v12H3z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M6.5 12h.01 M17.5 12h.01',home:'M3 10l9-7 9 7v10H5V10m4 10v-6h6v6',forms:'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h6',mail:'M3 5h18v14H3z M3 6l9 7 9-7',book:'M3 4h7l2 2 2-2h7v16h-7l-2 2-2-2H3z M12 6v16',tools:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M15 15h5v5h-5z',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M12 2v3 M12 19v3 M2 12h3 M19 12h3 M5 5l2 2 M17 17l2 2 M19 5l-2 2 M7 17l-2 2',user:'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 21v-3a8 8 0 0 1 16 0v3'};
function icon(k){return `<svg class="ws-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[k]||icons.forms}"/></svg>`;}
function relative(){const root=new URL(base,location.href).pathname;return location.pathname.startsWith(root)?location.pathname.slice(root.length):location.pathname;}
A.displayDate=M.displayDate;A.businessDate=M.businessDate;
A.askText=function({title,label='เหตุผล',hint='',minLength=1}){return new Promise(resolve=>{
 const owner=A.user?.uid,dialog=document.createElement('dialog');dialog.className='ws-text-dialog';
 dialog.innerHTML=`<form><h2></h2><p class="hint"></p><label><span></span><textarea rows="3" required autofocus></textarea></label><p class="ws-text-error" role="alert"></p><div><button type="button" data-cancel>ยกเลิก</button><button type="submit" class="ws-primary">ยืนยัน</button></div></form>`;
 dialog.querySelector('h2').textContent=title;dialog.querySelector('.hint').textContent=hint;dialog.querySelector('label span').textContent=label;
 const finish=value=>{dialog.close();dialog.remove();g.removeEventListener('d0507:account-ready',account);resolve(value);};
 const account=()=>{if(owner!==A.user?.uid)finish(null);};g.addEventListener('d0507:account-ready',account);
 dialog.querySelector('[data-cancel]').onclick=()=>finish(null);dialog.addEventListener('cancel',e=>{e.preventDefault();finish(null);});
 dialog.querySelector('form').onsubmit=e=>{e.preventDefault();const value=dialog.querySelector('textarea').value.trim();if(owner!==A.user?.uid){finish(null);return;}if(value.length<minLength){dialog.querySelector('.ws-text-error').textContent='กรอก'+label+'อย่างน้อย '+minLength+' ตัวอักษร';return;}finish(value);};
 document.body.append(dialog);dialog.showModal();dialog.querySelector('textarea').focus();
});};
document.body.classList.add('ws-auth-pending');
const target=M.legacy(relative(),location.hash,location.search);if(target){location.replace(new URL(base+target,location.href).href);return;}
let opened=M.route(relative(),location.hash,location.search),renderedUser=null,menuUser=null,unsubs=[];
function profile(){return {signedIn:!!A.user,staff:A.isStaff(),admin:A.isAdmin(),positions:A.myPositions(),active:A.profile?.active!==false,roles:A.user?A.myRoles():[],menus:A.roleMenus,baseOf:A.roleBase,qms:!!A.user&&A.qmsUids.includes(A.user.uid)};}
function navHref(url){return url.startsWith('http')?url:base+url;}
function canonical(u){const x=new URL(u,location.href);if(x.pathname.endsWith('/queue/')&&x.searchParams.get('view')==='acting')x.searchParams.delete('view');if(x.pathname.endsWith('/admin/setup/'))x.hash='#'+M.setupTab(x.hash);x.searchParams.sort();return (x.origin===location.origin?'':x.origin)+x.pathname+x.search+x.hash;}
function mark(link){return canonical(link)===canonical(location.href)?' aria-current="page"':'';}

A.catalogCount=function(){const totals=document.querySelector('meta[name="d0507-counts"]')?.dataset||{};if(A.isStaff())return A.full?A.formCount():null;return Number(totals.pub)||0;};
A.paintFormCount=function(){const n=A.catalogCount();document.querySelectorAll('[data-cnt="forms"]').forEach(el=>{el.textContent=n===null?'—':String(n);el.title=L('จำนวนแบบฟอร์มในคลัง');});};
let shownGroup;   // the group of the page on screen opens once, also when the profile that allows it arrives later
function renderMenus(){document.body.classList.toggle('ws-admin',relative().startsWith('admin/'));const p=profile(),counts=document.querySelector('meta[name="d0507-counts"]')?.dataset||{},queue=A._wsQueueUid===A.user?.uid?(A._wsQueueCount||0):0,groups=M.menu(p),active=M.route(relative(),location.hash,location.search);if(menuUser!==A.user?.uid){menuUser=A.user?.uid;opened=active;}if(active!==shownGroup&&groups.some(x=>x.id===active)){shownGroup=active;opened=active;}if(!groups.some(x=>x.id===opened))opened=groups.some(x=>x.id===active)?active:active==='account'?null:groups[0]?.id;
 const main=document.querySelector('main');if(main&&!main.querySelector('#workspace-path')){const path=document.createElement('p');path.id='workspace-path';path.className='ws-breadcrumb';main.prepend(path);}if(main){const pathFallback=M.GROUPS.flatMap(x=>x.items).find(([,url])=>{const u=new URL(navHref(url),location.href);return u.pathname===location.pathname&&!u.search&&!u.hash;});const current=M.GROUPS.flatMap(x=>x.items).find(([,url])=>{const u=new URL(navHref(url),location.href);return canonical(u.href)===canonical(location.href);});if(!main.querySelector('#workspace-path').dataset.own)main.querySelector('#workspace-path').textContent=!p.signedIn&&relative()===''?L('หน้าแรก'):L(M.GROUPS.find(x=>x.id===active)?.name||'บัญชีของฉัน')+' › '+L(current?.[0]||(relative().startsWith('qms/')?'':pathFallback?.[0])||(relative().startsWith('approve/')?'อนุมัติ / ลงนาม':relative().startsWith('view/')?'ดูเอกสาร':relative().startsWith('fill/')?'กรอกฟอร์ม':relative().startsWith('qms/')?(location.hash.startsWith('#project-')?'โครงการ':'ภาพรวม QMS'):active==='home'?'ค้นหาเอกสาร':active==='account'?'โปรไฟล์':relative().startsWith('receipts/')?'ใบเสร็จและใบเบิก':active==='tools'?'คาบเรียน · QR':active==='memos'?'รายการบันทึก':relative().startsWith('approve/')?'อนุมัติ / ลงนาม':relative().startsWith('view/')?'ดูเอกสาร':relative().startsWith('fill/')?'กรอกฟอร์ม':relative().startsWith('cl/')?'เช็กลิสต์':'คลังฟอร์ม'));
  /* หน้าฟอร์มและหน้าผัง: เส้นทางกดกลับได้ทีละชั้น */
  const at=/^f\/([A-Za-z0-9-]+)\//.exec(relative()),flow=relative().startsWith('flow/'),abbr=flow?(new URLSearchParams(location.search).get('c')||''):at?at[1]:'';
  if(abbr){const go=(href,t)=>`<a href="${esc(base+href)}">${esc(t)}</a>`,now=t=>`<span aria-current="page">${esc(t)}</span>`;main.querySelector('#workspace-path').innerHTML=[esc(L('เอกสาร')),go('all/',L('คลังฟอร์ม'))].concat(flow?[go('f/'+encodeURIComponent(abbr)+'/',abbr),now(L('ผังงาน')+' '+abbr)]:[now(abbr)]).join(' › ');}}
 let notice=document.getElementById('ws-suspended');if(p.signedIn&&!p.active){if(!notice){notice=document.createElement('p');notice.id='ws-suspended';notice.className='fk-gate warn';notice.setAttribute('role','alert');main?.prepend(notice);}notice.textContent=L('บัญชีนี้ถูกระงับ — ติดต่อผู้ดูแลระบบ');}else notice?.remove();
 const side=document.getElementById('workspace-side'),top=document.getElementById('workspace-topnav'),bottom=document.getElementById('workspace-bottom');
 if(side)side.innerHTML='<span class="lab">'+esc(L('เมนูทั้งหมด'))+'</span>'+groups.map(x=>`<section class="ws-group"><button class="ws-group-toggle" aria-expanded="${x.id===opened}" aria-controls="ws-children-${x.id}" data-ws-group="${x.id}">${icon(x.icon)}<span>${esc(L(x.name))}</span>${x.id==='home'&&p.staff?`<span class="ws-count" data-cnt="queue">${queue||''}</span>`:x.id==='forms'?`<span class="ws-count" data-cnt="forms" data-fill="${counts.fill||40}" data-pub="${counts.pub||9}">${p.staff?counts.fill||40:counts.pub||9}</span>`:''}<span class="ws-chevron">›</span></button><div class="ws-children" id="ws-children-${x.id}" ${x.id===opened?'':'hidden inert'}>${x.items.map(([name,url,,part],i,all)=>`${part&&part!==all[i-1]?.[3]&&all.some(o=>o[3]!==part)?`<span class="ws-part">${esc(L(part))}</span>`:''}<a href="${navHref(url)}"${mark(navHref(url))}>${icon(x.icon)}<span>${esc(L(name))}</span></a>`).join('')}</div></section>`).join('')+(A.user?`<div class="ws-side-account"><strong>${esc(A.myName())}</strong><small>${esc(p.active?((A.profile?.positions||[]).join(' · ')||A.roleNames().join(' · ')):L('บัญชีถูกระงับ'))}</small><a class="ws-account-link" href="${base}account/"${active==='account'?' aria-current="page"':''}>${icon('user')} ${esc(L('บัญชีของฉัน'))}</a></div>`:'');
 if(top)top.innerHTML=groups.map(x=>`<a href="${navHref(x.href)}"${x.id===active?' aria-current="page"':''}>${icon(x.icon)}<span>${esc(L(x.name))}</span></a>`).join('');
 if(bottom){const mobile=groups.filter(x=>['home','start','docs','qms'].includes(x.id));bottom.innerHTML=mobile.map(x=>`<a href="${navHref(x.href)}"${x.id===active?' aria-current="page"':''}>${icon(x.icon)}${esc(L(x.name))}</a>`).join('')+(p.signedIn?`<a href="${base}account/"${active==='account'?' aria-current="page"':''}>${icon('user')}${esc(L('บัญชี'))}</a>`:'');}
 document.getElementById('workspace-account')?.remove();if(A.user){const a=document.createElement('a');a.id='workspace-account';a.className='ws-account-link';a.href=base+'account/';a.setAttribute('aria-label',L('บัญชีของฉัน'));a.innerHTML=icon('user');document.getElementById('authbox')?.append(a);}A.paintFormCount();
}
function expand(id){
 opened=id;
 document.querySelectorAll('[data-ws-group]').forEach(button=>{
  const panel=document.getElementById(button.getAttribute('aria-controls'));
  const open=button.dataset.wsGroup===id,was=button.getAttribute('aria-expanded')==='true';
  button.setAttribute('aria-expanded',String(open));
  if(!panel||open===was)return;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const running=panel.getAnimations?.()||[];
  const current=panel.hidden?0:panel.getBoundingClientRect().height;
  running.forEach(animation=>animation.cancel());
  panel.inert=!open;
  if(reduced){panel.hidden=!open;panel.style.overflow='';return;}
  panel.hidden=false;
  const target=open?panel.scrollHeight:0;
  panel.style.overflow='hidden';
  const motion=panel.animate([{height:current+'px',opacity:open?0.78:1},{height:target+'px',opacity:open?1:0.78}],{
    duration:210,easing:'cubic-bezier(.2,0,0,1)'
  });
  motion.onfinish=()=>{
    if(!panel.isConnected)return;
    if(button.getAttribute('aria-expanded')==='false')panel.hidden=true;
    panel.style.overflow='';
  };
 });
}
document.addEventListener('click',e=>{const button=e.target.closest('[data-ws-group]');if(button)expand(opened===button.dataset.wsGroup?null:button.dataset.wsGroup);if(e.target.closest('[data-ws-menu]')){const open=document.body.classList.toggle('ws-drawer-open');document.querySelector('[data-ws-menu]')?.setAttribute('aria-expanded',String(open));document.getElementById('workspace-overlay')?.setAttribute('aria-hidden',String(!open));}if(e.target.closest('#workspace-overlay')||e.target.closest('#workspace-side a'))closeDrawer();});
function closeDrawer(){document.body.classList.remove('ws-drawer-open');document.querySelector('[data-ws-menu]')?.setAttribute('aria-expanded','false');}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDrawer();});
const originalInit=A.initAuth;A.initAuth=function(cfg,callback){if(!A.reg)A.reg={forms:[],status:{},lefcount:{}};return originalInit.call(A,cfg,async(...args)=>{renderMenus();try{if(typeof callback==='function')await callback(...args);}finally{document.body.classList.remove('ws-auth-pending');}if(renderedUser!==A.user?.uid){renderedUser=A.user?.uid;unsubs.forEach(f=>f());unsubs=[];const uid=A.user?.uid;if(uid&&A.isStaff())unsubs.push(A.db.collection('tasks').where('assigneeUid','==',uid).onSnapshot(s=>{if(uid!==A.user?.uid)return;const rows=s.docs.map(d=>({id:d.id,...d.data()})).filter(d=>d.state==='open');A.myOpenTasks=rows;A._wsQueueUid=uid;A._wsQueueCount=rows.length;document.querySelectorAll('[data-cnt=queue]').forEach(e=>{e.textContent=rows.length;e.style.display=rows.length?'':'none';});},()=>{}));}g.dispatchEvent(new CustomEvent('d0507:account-ready'));});};
const oldQueue=A.queueCount;A.queueCount=async function(){const uid=A.user?.uid,n=await oldQueue.call(A);if(uid!==A.user?.uid)return;if(typeof n==='number'){A._wsQueueUid=uid;A._wsQueueCount=n;document.querySelectorAll('[data-cnt="queue"]').forEach(el=>{el.textContent=n;el.style.display=n?'':'none';});}return n;};
const oldPaint=A.paintAuth;A.paintAuth=function(...args){const result=oldPaint.apply(A,args);const old=document.querySelector('#authbox .acct.me');if(old){const b=document.createElement('button');b.type='button';b.className=old.className;b.innerHTML=old.innerHTML;
const avatar=b.querySelector('.av');if(avatar)avatar.innerHTML=icon('user');if(A.profile?.active===false){const role=b.querySelector('.who span');if(role)role.textContent=L('บัญชีถูกระงับ');}b.setAttribute('aria-label',A.myName()+' · '+L('บัญชีของฉัน'));b.onclick=()=>A.acctMenu();old.replaceWith(b);}renderMenus();return result;};
function localize(root=document.querySelector('main')){if(!root)return;const reverse=Object.fromEntries(Object.entries(M.EN).map(([th,en])=>[en,th]));for(const el of [root,...root.querySelectorAll('*')]){if(['INPUT','TEXTAREA','SCRIPT','STYLE'].includes(el.tagName))continue;for(const n of el.childNodes){if(n.nodeType!==3)continue;const raw=n.textContent,key=reverse[raw.trim()]||raw.trim();if(M.EN[key])n.textContent=raw.replace(raw.trim(),L(key));}}}
const oldAcct=A.acctMenu;A.acctMenu=function(){oldAcct();const p=document.getElementById('d0507-amenu');if(p&&!p.querySelector('[data-ws-account]')){const a=document.createElement('a');a.className='ni';a.dataset.wsAccount='';a.href=base+'account/';a.textContent=L('บัญชีของฉัน');p.querySelector('.nh').after(a);}};
g.addEventListener('hashchange',renderMenus);
A.workspace={renderMenus,profile,icon,model:M,localize,L};A.onLang.push(()=>{renderMenus();localize();});
if(matchMedia('(max-width:760px)').matches)document.querySelector('.ws-record-details')?.removeAttribute('open');
let printDetails=[];g.addEventListener('beforeprint',()=>{printDetails=[...document.querySelectorAll('main details:not([open])')];printDetails.forEach(d=>d.open=true);});g.addEventListener('afterprint',()=>{printDetails.forEach(d=>d.open=false);printDetails=[];});
renderMenus();
})(window);

/* staging-qms-absolute-links-v2 */
