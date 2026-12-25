(() => {
  const app = window.D0507;
  const nav = window.D0507StagingNavigation;
  const body = document.querySelector('#body');
  const title = document.querySelector('.greet h1');
  const subtitle = document.querySelector('.greet .sub');
  const rows = nav.adminSections.flatMap(([, items]) => items);
  const link = ([name, href, desc]) => `<a href="/d0507-companion/${href}"><span><strong>${name}</strong><small>${desc}</small></span><span aria-hidden="true">›</span></a>`;
  const group = ([heading, items]) => `<div class="setup-group"><h2>${heading}</h2>${items.map(link).join('')}</div>`;
  const controls = [
    ['ทะเบียนและฉบับที่ใช้', [
      ['ทะเบียนฟอร์ม', 'admin/register/', 'รหัสเอกสาร · Issue · Revision · Effective date'],
      ['จัดการฟอร์ม', 'admin/forms/', 'เพิ่มนิยาม · ออกฉบับใหม่ · เปิดหรือปิดใช้งาน'],
      ['ทะเบียนเช็กลิสต์', 'admin/checklists/', 'ข้อมูลฉบับ · รายการตรวจ · เค้าโครง'],
      ['เอกสารเผยแพร่', 'pubs/?tab=all', 'ดูฉบับและวันที่มีผล · ตรวจสถานะ AIRAC'],
    ]],
    ['แจกจ่ายและติดตาม', [
      ['ส่งเอกสารให้ลงนาม', 'admin/drc/?t=gen', 'เลือกฉบับและระบุรายชื่อผู้รับ'],
      ['ทะเบียนใบรับเอกสาร', 'admin/drc/?t=reg', 'ดูใบรับที่ลงนามแล้ว · พิมพ์ทะเบียน'],
      ['นำเข้าทะเบียน', 'admin/setup/#system', 'ตรวจสอบข้อมูลก่อนอัปโหลด'],
    ]],
  ];
  const design = [
    ['สร้างหรือแก้ไขเอง', [
      ['ออกแบบฟอร์ม', 'admin/forms/', 'นำเข้านิยาม JSON · แก้ร่าง · ตรวจประวัติ'],
      ['ออกแบบเช็กลิสต์', 'admin/checklists/', 'แก้เนื้อหาและรูปแบบ · เปิดตัวอย่าง'],
    ]],
    ['เริ่มจากคำขอแก้ไขเอกสาร', [
      ['สร้างคำขอ DRF', 'fill/?c=DRF', 'ระบุเอกสารและเหตุผลที่ขอแก้ไข'],
      ['ดูคำขอ DRF', 'admin/subs/?form=DRF', 'ค้นหาคำขอและตรวจสถานะก่อนปรับฉบับ'],
    ]],
  ];
  body.insertAdjacentHTML('afterbegin', `<a id="setup-back" href="#overview">‹ เมนูตั้งค่าระบบ</a>
    ${[['overview',nav.adminSections],['control',controls],['design',design]].map(([key,items])=>
      `<section class="setup-grid off" data-pane="${key}">${items.map(group).join('')}</section>`).join('')}
    <section class="off" data-pane="accounts">
      <nav class="setup-actions"><a class="fb" href="#users">เพิ่มผู้ใช้งาน</a><a class="fb" href="/d0507-companion/account/">เปลี่ยนรหัสผ่านของฉัน</a></nav>
      <input type="search" id="account-filter" aria-label="ค้นหาบัญชี" placeholder="ค้นหาชื่อหรืออีเมล">
      <div id="account-list"></div>
    </section>`);
  const list = document.querySelector('#account-list');
  const filter = document.querySelector('#account-filter');
  const rolePane = document.querySelector('[data-pane=roles]');
  rolePane.insertAdjacentHTML('afterbegin', `<details class="setup-preview"><summary>ตรวจเมนูตามผู้ใช้และตำแหน่ง</summary>
    <select aria-label="เลือกบัญชีเพื่อตรวจสิทธิ์" id="role-preview"></select><div id="role-result"></div>
    <a class="fb" href="#users">แก้ตำแหน่งและบทบาทรายคน</a></details>`);
  window.addEventListener('d0507:role-menus', () => preview.onchange?.());
  const preview = document.querySelector('#role-preview');
  const roleResult = document.querySelector('#role-result');
  const line = document.querySelector('[data-pane=notification]');
  const pending = document.querySelector('[data-pane=pending]');
  pending.querySelector('p.hint').innerHTML='เตือนผู้รับงานที่ระบุชื่อผ่านกระดิ่ง หรือเลือกมอบหมายฟอร์มให้คนอื่น';
  function fold(nodes,label) {
    const details=document.createElement('details');
    details.className='setup-fold';
    const summary=document.createElement('summary');
    summary.textContent=label;
    nodes[0].before(details);
    details.append(summary,...nodes);
  }
  for(const sel of ['users','roles']){
    for(const section of [...body.querySelectorAll('[data-pane='+sel+']')].slice(1)){
      fold([...section.children],section.querySelector('h2').textContent);
    }
  }
  const people=line.querySelector('#lnPN').parentElement;
  fold([people,people.nextElementSibling,line.querySelector('#lnImpMsg'),line.querySelector('#lnPeople')],'ผู้รับและ LINE user ID');
  const who=pending.querySelector('#pWho');
  fold([who],'กรองตามผู้รับหรือกองรอ');
  const search=document.createElement('input');
  search.type='search';
  search.placeholder='ค้นหาการตั้งค่า เช่น รหัสผ่าน หรือ เซ็น';
  search.id='setup-search';
  search.setAttribute('aria-label','ค้นหาการตั้งค่า');
  const overview=body.querySelector('[data-pane=overview]');
  overview.prepend(search);
  const quick=document.createElement('div');
  quick.className='setup-mobile setup-group';
  const frequent=['admin/setup/#pending','admin/setup/#users','admin/setup/#accounts'];
  quick.innerHTML='<h2>งานที่ใช้บ่อย</h2>'+frequent.map(href=>link(rows.find(row=>row[1]===href))).join('')+
    '<button type="button" class="fb" aria-expanded="false">ดูการตั้งค่าทั้งหมด</button>';
  search.after(quick);
  const more=quick.querySelector('button');
  function expand(value) {
    overview.classList.toggle('with-all',value);
    more.setAttribute('aria-expanded',String(value));
    more.textContent=value?'แสดงเฉพาะงานที่ใช้บ่อย':'ดูการตั้งค่าทั้งหมด';
  }
  more.onclick=()=>expand(!overview.classList.contains('with-all'));
  const none=document.createElement('p');
  none.textContent='ไม่พบเมนู ลองค้นหาด้วยคำอื่น';
  none.hidden=true;
  overview.append(none);
  search.oninput=()=>{
    const q=search.value.trim().toLowerCase();
    overview.classList.toggle('searching',!!q);
    let count=0;
    for(const group of overview.querySelectorAll('.setup-group:not(.setup-mobile)')){
      for(const a of group.querySelectorAll('a')){
        a.hidden=!a.textContent.toLowerCase().includes(q);
        if(!a.hidden)count++;
      }
      group.hidden=!group.querySelector('a:not([hidden])');
    }
    none.hidden=count!==0;
  };
  let loadRun = 0;
  async function show(name, editUser) {
    const run = ++loadRun;
    if (!app.isAdmin() && !(name === 'pay' && app.canPay())) return;
    body.classList.add('setup-root');
    window.scrollTo(0,0);
    document.getElementById('setup-back').hidden = name === 'overview' || name === 'pay';
    if(name==='overview'){search.value='';search.oninput();}
    if(name==='roles') window.StagingPermissionMatrix?.paint();
    const item = rows.find(([,href]) => href.endsWith('#'+name));
    title.textContent = name === 'pay' ? 'กำหนดค่าตอบแทน' : item?.[0] || 'ตั้งค่าระบบ';
    subtitle.textContent = name==='accounts' ? 'ใช้อีเมลเป็นชื่อเข้าใช้ เลือกบัญชีเพื่อตั้งรหัสชั่วคราวหรือขอรีเซ็ต' : item?.[2] || '';
    if (!['accounts','roles'].includes(name)) return;
    const host = name==='accounts' ? list : roleResult;
    host.textContent='กำลังโหลดบัญชี…';
    preview.replaceChildren();
    const uid=app.user.uid;
    try {
      const snapshot=await app.db.collection('users').get();
      if (run!==loadRun || uid!==app.user?.uid || !app.isAdmin()) return;
      const users=snapshot.docs.map(doc=>({...doc.data(),uid:doc.id})).sort((a,b)=>(a.name||'').localeCompare(b.name||'','th'));
      if (name==='roles') {
        window.StagingPermissionMatrix?.addAccountPositions(users);
        preview.replaceChildren(...users.map(u=>new Option([u.name,...(u.positions||[])].join(' · '),u.uid)));
        preview.onchange=()=>{
          const u=users[preview.selectedIndex];
          if(!u)return;
          const staff=u.roles?.some(r=>app.STAFF_ROLES.includes(r));
          const groups=nav.groupsFor({signedIn:true, staff, admin:staff && app.admins?.includes(u.uid), positions:u.positions,active:u.active!==false,roles:app.viewRoles(u),menus:app.roleMenus,baseOf:app.roleBase,qms:app.qmsUids.includes(u.uid)});
          roleResult.innerHTML=groups.map(g=>`<p><b>${app.esc(g.name)}</b> · ${g.items.map(([label])=>app.esc(label)).join(' · ')}</p>`).join('');
        };
        preview.onchange();
        return;
      }
      filter.oninput=()=>{
        const q=filter.value.trim().toLowerCase();
        list.innerHTML=users.filter(u=>[u.name,u.email].join(' ').toLowerCase().includes(q)).map(u=>
          `<div class="setup-account"><span><b>${app.esc(u.name||'—')}</b><small>${app.esc(u.email||'ไม่มีอีเมล')}</small></span>
           ${u.uid===uid?'<a class="fb" href="/d0507-companion/account/">โปรไฟล์ของฉัน</a>':`<button class="fb" data-password="${app.esc(u.uid)}">จัดการรหัสผ่าน</button>`}</div>`).join('') || 'ไม่พบบัญชี';
        stagePages('account-list','.setup-account',{filter:q});
        list.querySelectorAll('[data-password]').forEach(button=>button.onclick=()=>{
          if(uid!==app.user?.uid||!app.isAdmin())return;
          editUser(button.dataset.password, users);
          document.querySelector('#ePw, #eTmp')?.focus();
        });
      };
      filter.oninput();
    } catch { host.textContent='โหลดรายชื่อไม่ได้ กรุณาเปิดหน้านี้อีกครั้ง'; }
  }

  function tasks(container, rows) {
    for(const button of container.querySelectorAll('[data-task-reminder]')) {
      const row=rows[Number(button.dataset.taskReminder)];
      button.onclick=async()=>{
        if(!app.isAdmin())return;
        button.disabled=true;
        try {
          const success=await app.db.runTransaction(async tx=>{
            const task=(await tx.get(app.db.collection('tasks').doc(row.taskId))).data();
            if(task?.state!=='open'||task.assigneeUid!==row.assigneeUid)return false;
            const isMemo=task.app==='memo';
            const source=await tx.get(app.db.collection(isMemo?'memos':'submissions').doc(isMemo?task.memoId:task.subId));
            if(!source.exists || !(isMemo?['submitted','proposed']:['pending']).includes(source.data().status))return false;
            tx.set(app.db.collection('notifications').doc(),{
              uid:task.assigneeUid,fromUid:app.user.uid,fromName:app.myName(),read:false,
              at:firebase.firestore.FieldValue.serverTimestamp(),kind:'task-reminder',ref:row.taskId,
              title:'เตือนงานรอดำเนินการ',body:[row.code,row.tracking].filter(Boolean).join(' · '),
              link:isMemo?'/d0507-companion/memo/?id='+encodeURIComponent(task.memoId):'/d0507-companion/approve/?t='+encodeURIComponent(row.taskId)
            });
            return true;
          });
          button.textContent=success?'เตือนแล้ว ✓':'งานเปลี่ยนแล้ว · โหลดใหม่';
        } catch {button.disabled=false;button.textContent='ส่งไม่สำเร็จ · ลองอีกครั้ง';}
      };
    }
  }
  window.StagingSetup={show,tasks};
})();
