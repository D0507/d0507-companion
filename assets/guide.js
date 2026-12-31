/* แนะนำการใช้งาน — กล่องชี้จุดทีละขั้น (ข้ามได้ทุกขั้น)
   · ทัวร์หลัก      ครั้งแรกที่เข้าสู่ระบบ  — เมนูอะไรใช้ทำอะไร (ไม่รวม Admin Setup)
   · ฟอร์มแต่ละใบ    ครั้งแรกที่เปิดกรอกใบนั้น
   · เช็กลิสต์แต่ละใบ ครั้งแรกที่เปิดใบนั้น
   · หน้าอนุมัติ / ใบเสร็จ  ครั้งแรกที่เปิดหน้า
   · มีอะไรใหม่      ครั้งเดียวต่อรุ่น
   จำว่าดูแล้วในโปรไฟล์ (users/<uid>.guide) และในเครื่อง · ผู้ไม่เข้าสู่ระบบจำในเครื่องอย่างเดียว
   เปิดดูใหม่ได้ที่ปุ่ม ? บนแถบบน
   เบราว์เซอร์ที่ถูกสั่งด้วยโปรแกรม (navigator.webdriver) ไม่ขึ้นเอง เว้นแต่ตั้ง localStorage d0507-guide-test = 1 */
(function (g) {
  'use strict';
  const A = g.D0507; if (!A || !g.document) return;
  const D = g.document, esc = A.esc;
  const L = o => (typeof o === 'string' ? o : (A.lang === 'en' ? (o.en || o.th) : (o.th || o.en)) || '');
  const NEWS_VER = 'R-60';
  const NEWS = { 'R-60': { th: ['มีคำแนะนำการใช้งาน: ครั้งแรกที่เปิดฟอร์มหรือเช็กลิสต์แต่ละใบ และปุ่ม ? บนแถบบนเปิดดูใหม่ได้ทุกเมื่อ'],
                           en: ['Guided help: shown the first time you open each form or checklist. The ? button on the top bar replays it.'] } };

  /* ── จำว่าดูแล้ว ─────────────────────────────────────── */
  const lkey = () => 'd0507-guide-' + (A.user ? A.user.uid : 'guest');
  const local = () => { try { return JSON.parse(localStorage.getItem(lkey()) || '{}') || {}; } catch (e) { return {}; } };
  const parts = id => { const i = id.indexOf('.'); return i < 0 ? [id] : [id.slice(0, i), id.slice(i + 1)]; };
  function seen(id) {
    if (local()[id]) return true;
    let o = A.profile && A.profile.guide;
    for (const p of parts(id)) o = o && o[p];
    return !!o;
  }
  function mark(id) {
    try { const o = local(); o[id] = 1; localStorage.setItem(lkey(), JSON.stringify(o)); } catch (e) {}
    if (!A.user || !A.profile || !A.db || !g.firebase) return;
    const p = parts(id);
    let o = A.profile.guide = A.profile.guide || {};
    p.forEach((k, i) => { if (i === p.length - 1) o[k] = true; else o = o[k] = (o[k] && typeof o[k] === 'object') ? o[k] : {}; });
    try {
      A.db.collection('users').doc(A.user.uid)
        .update(new g.firebase.firestore.FieldPath('guide', ...p), true).catch(e => { A.guideErr = String(e && (e.code || e.message)); });
    } catch (e) { A.guideErr = String(e && e.message); }
  }

  /* ── หน้าตา ──────────────────────────────────────────── */
  const CSS = `
#gd{position:fixed;inset:0;z-index:2147483000;font-family:inherit}
#gd .gd-hole{position:fixed;border-radius:8px;box-shadow:0 0 0 9999px rgba(12,28,44,.58);outline:2px solid #fff;outline-offset:0;pointer-events:none;transition:all .18s ease}
#gd.gd-none{background:rgba(12,28,44,.58)}#gd.gd-none .gd-hole{display:none}
#gd .gd-card{position:fixed;width:min(348px,calc(100vw - 24px));background:#fff;color:#16334a;border-radius:12px;box-shadow:0 12px 40px rgba(8,24,40,.32);padding:16px 16px 12px;box-sizing:border-box;max-height:calc(100vh - 24px);overflow:auto}
#gd .gd-k{margin:0 0 4px;font-size:11.5px;color:#5c7486;letter-spacing:0}
#gd h2{margin:0 0 6px;font-size:16px;line-height:1.35;font-weight:600;color:#16334a}
#gd .gd-b{margin:0;font-size:13.5px;line-height:1.6;color:#2c4558}
#gd .gd-b p{margin:0 0 6px}#gd .gd-b ul{margin:4px 0 6px;padding-left:18px}#gd .gd-b li{margin:2px 0}
#gd .gd-b b{font-weight:600}
#gd .gd-f{display:flex;align-items:center;gap:8px;margin-top:12px}
#gd .gd-f .gd-n{font-size:12px;color:#5c7486;margin-right:auto}
#gd button{font-family:inherit;font-size:13px;min-height:36px;border-radius:8px;padding:0 12px;cursor:pointer;border:1px solid #cfdbe4;background:#fff;color:#16334a}
#gd button.gd-next{background:#1b638c;border-color:#1b638c;color:#fff;font-weight:600}
#gd button.gd-skip{border-color:transparent;color:#5c7486;padding:0 4px;text-decoration:underline}
#gd button:focus-visible{outline:2px solid #0066cc;outline-offset:2px}
.gd-help{width:28px;height:28px;border-radius:50%;border:1px solid #cfdbe4;background:#fff;color:#1b638c;font:600 14px/1 inherit;cursor:pointer;flex:0 0 auto;padding:0}
.gd-help:hover{background:#eaf4fb}
#gd-menu{position:fixed;z-index:2147482000;background:#fff;border:1px solid #dbe5ec;border-radius:8px;box-shadow:0 8px 28px rgba(8,24,40,.2);padding:4px;min-width:200px}
#gd-menu button{display:block;width:100%;text-align:left;border:0;background:none;font:inherit;font-size:13.5px;color:#16334a;padding:8px 12px;border-radius:4px;cursor:pointer}
#gd-menu button:hover{background:#eaf4fb}
@media (prefers-reduced-motion:reduce){#gd .gd-hole{transition:none}}
@media print{#gd,#gd-menu,.gd-help{display:none!important}}`;
  function css() { if (D.getElementById('gd-css')) return; const s = D.createElement('style'); s.id = 'gd-css'; s.textContent = CSS; D.head.appendChild(s); }

  const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  function find(sel) {
    if (!sel) return null;
    if (typeof sel === 'function') { const el = sel(); return vis(el) ? el : null; }
    for (const s of [].concat(sel)) { for (const el of D.querySelectorAll(s)) if (vis(el)) return el; }
    return null;
  }

  let live = null;
  /* steps: [{sel, title, body}] — body เป็น HTML ที่ผู้เรียก escape แล้ว · ขั้นที่หา sel ไม่เจอถูกข้าม · ไม่มี sel = กล่องกลางจอ */
  function run(steps, opt) {
    opt = opt || {};
    if (live) return Promise.resolve('busy');
    css();
    steps = steps.filter(s => !s.sel || find(s.sel));
    if (!steps.length) return Promise.resolve('none');
    return new Promise(done => {
      const root = D.createElement('div'); root.id = 'gd';
      root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'gd-t');
      root.innerHTML = `<div class="gd-hole"></div><div class="gd-card"><p class="gd-k"></p><h2 id="gd-t"></h2><div class="gd-b"></div>
        <div class="gd-f"><span class="gd-n"></span><button type="button" class="gd-skip"></button><button type="button" class="gd-back"></button><button type="button" class="gd-next"></button></div></div>`;
      const hole = root.firstChild, card = root.querySelector('.gd-card'), was = D.activeElement;
      let i = 0, raf = 0, target = null;
      const place = () => {
        const vw = innerWidth, vh = innerHeight;
        if (target && !vis(target)) target = null;
        root.classList.toggle('gd-none', !target);
        const cw = card.offsetWidth, ch = card.offsetHeight;
        if (!target) { card.style.left = Math.max(12, (vw - cw) / 2) + 'px'; card.style.top = Math.max(12, (vh - ch) / 2) + 'px'; return; }
        const r = target.getBoundingClientRect(), pad = 6;
        const t = Math.max(4, r.top - pad), l = Math.max(4, r.left - pad),
              b = Math.min(vh - 4, r.bottom + pad), rt = Math.min(vw - 4, r.right + pad);
        hole.style.cssText = `top:${t}px;left:${l}px;width:${Math.max(0, rt - l)}px;height:${Math.max(0, b - t)}px`;
        let top = b + 12 + ch <= vh - 8 ? b + 12 : t - 12 - ch >= 8 ? t - 12 - ch : Math.max(8, vh - ch - 12);
        let left = Math.min(Math.max(12, l), vw - cw - 12);
        /* เป้าใหญ่เกือบเต็มจอ วางกล่องทับมุมล่างของเป้า */
        if (top < 8) top = 8;
        card.style.left = left + 'px'; card.style.top = top + 'px';
      };
      const later = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(place); };
      const show = () => {
        const s = steps[i]; target = find(s.sel);
        if (s.sel && !target) { if (i < steps.length - 1) { i++; return show(); } }
        if (target) { try { target.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) {} }
        root.querySelector('.gd-k').textContent = opt.name || '';
        root.querySelector('#gd-t').textContent = L(s.title);
        root.querySelector('.gd-b').innerHTML = L(s.body);
        root.querySelector('.gd-n').textContent = steps.length > 1 ? (i + 1) + ' / ' + steps.length : '';
        const bk = root.querySelector('.gd-back'), nx = root.querySelector('.gd-next'), sk = root.querySelector('.gd-skip');
        bk.textContent = L({ th: 'ย้อนกลับ', en: 'Back' }); bk.style.display = i ? '' : 'none';
        nx.textContent = i === steps.length - 1 ? L({ th: 'เสร็จ', en: 'Done' }) : L({ th: 'ถัดไป', en: 'Next' });
        sk.textContent = L({ th: 'ข้าม', en: 'Skip' }); sk.style.display = i === steps.length - 1 ? 'none' : '';
        place(); setTimeout(place, 220); nx.focus({ preventScroll: true });
      };
      const end = how => {
        cancelAnimationFrame(raf); removeEventListener('resize', later); removeEventListener('scroll', later, true); D.removeEventListener('keydown', key, true);
        root.remove(); live = null; try { was && was.focus && was.focus({ preventScroll: true }); } catch (e) {}
        if (opt.id) mark(opt.id);
        done(how);
      };
      const next = () => { if (i >= steps.length - 1) end('done'); else { i++; show(); } };
      const back = () => { if (i) { i--; show(); } };
      const key = e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end('skip'); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
        else if (e.key === 'Tab') {            /* โฟกัสอยู่ในกล่อง */
          const f = [...card.querySelectorAll('button')].filter(vis); if (!f.length) return;
          const a = D.activeElement, first = f[0], last = f[f.length - 1];
          if (e.shiftKey && (a === first || !card.contains(a))) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && (a === last || !card.contains(a))) { e.preventDefault(); first.focus(); }
        }
      };
      root.querySelector('.gd-next').onclick = next;
      root.querySelector('.gd-back').onclick = back;
      root.querySelector('.gd-skip').onclick = () => end('skip');
      D.body.appendChild(root); live = { end };
      addEventListener('resize', later); addEventListener('scroll', later, true); D.addEventListener('keydown', key, true);
      show();
    });
  }

  /* ── หน้าปัจจุบัน ─────────────────────────────────────── */
  function rel() { const root = new URL(g.BASE || './', location.href).pathname; return location.pathname.startsWith(root) ? location.pathname.slice(root.length).replace(/index\.html$/, '') : location.pathname; }
  const q = k => new URLSearchParams(location.search).get(k) || '';
  const p = (...a) => a.filter(Boolean).map(x => '<p>' + x + '</p>').join('');
  const ul = a => '<ul>' + a.filter(Boolean).map(x => '<li>' + x + '</li>').join('') + '</ul>';
  const T = (th, en) => ({ th, en });

  /* ── ทัวร์หลัก — อ่านจากเมนูที่ผู้ใช้เห็นจริง ─────────── */
  const MENU = [
    [/receipts\//, T('ใบเสร็จและใบเบิก', 'Receipts and claims'), T('บันทึกใบเสร็จค่าใช้จ่ายทีละใบ ส่งให้ฝ่ายการเงินตรวจ แล้วทำใบเบิกรายเดือน', 'Record each receipt, send it for finance review, then make the monthly claim.')],
    [/qms\//, T('QMS', 'QMS'), T('งานระบบคุณภาพ: ข้อบกพร่อง การแก้ไข และการติดตามผล', 'Quality system work: findings, corrective actions and follow-up.')],
    [/memo\//, T('บันทึกข้อความ', 'Memos'), T('หนังสือภายใน: สร้าง เสนอ ลงนาม และหนังสือเวียนที่ต้องรับทราบ', 'Internal memos: draft, propose, sign, and circulars to acknowledge.')],
    [/att\//, T('คาบเรียน · QR', 'Classes · QR'), T('ครูเปิดคาบเรียนแล้วให้ผู้เข้าเรียนสแกน QR ลงเวลา', 'Open a class session and let attendees scan the QR to sign in.')],
    [/pubs\/|cl\//, T('เอกสาร', 'Documents'), T('เปิดอ่านคู่มือ เช็กลิสต์ และแผนภูมิสนามบินฉบับปัจจุบัน', 'Read the current manuals, checklists and airport charts.')],
    [/all\/|fill\/|f\//, T('ฟอร์ม', 'Forms'), T('หาฟอร์มที่ต้องใช้แล้วกดกรอก ค้นด้วยชื่อ ตัวย่อ หรือคำที่นึกออกได้', 'Find the form you need and fill it in. Search by name, code or keyword.')],
    [/account\//, T('บัญชีของฉัน', 'My account'), T('ชื่อที่ใช้ในเอกสาร ลายเซ็นที่บันทึกไว้ และรหัสผ่าน', 'Your name on documents, saved signature and password.')],
    [/queue\/|^$/, T('งานของฉัน', 'My work'), T('งานที่รอคุณลงนามหรืออนุมัติ ใบที่คุณส่งไปแล้วถึงไหน และค้นหาเอกสารเก่า ตัวเลขบนเมนูคือจำนวนงานที่รออยู่', 'Work waiting for your signature or approval, the status of what you sent, and search. The number on the menu is how many are waiting.')]
  ];
  function tourSteps() {
    const root = new URL(g.BASE || './', location.href).pathname, out = [], used = new Set();
    const nav = find('#workspace-topnav') ? '#workspace-topnav a' : '#workspace-bottom a';
    D.querySelectorAll(nav).forEach(a => {
      if (!vis(a)) return;
      const u = new URL(a.href, location.href); let r = u.pathname.startsWith(root) ? u.pathname.slice(root.length) : u.pathname;
      if (/admin\//.test(r)) return;                       /* ไม่แนะนำส่วน Admin Setup */
      const m = MENU.find(x => x[0].test(r)); if (!m || used.has(m)) return; used.add(m);
      const label = (a.textContent || '').trim() || L(m[1]);
      out.push({ sel: () => a, title: label, body: p(esc(L(m[2]))) });
    });
    const first = { title: T('ยินดีต้อนรับสู่ D0507 Forms', 'Welcome to D0507 Forms'),
      body: p(esc(L(T('แนะนำเมนูหลักสั้น ๆ ว่าอะไรอยู่ตรงไหน กด "ข้าม" ได้ทุกขั้น และเปิดดูใหม่ได้ที่ปุ่ม ? บนแถบบน', 'A short walk through the main menus. Skip at any step; replay from the ? button on the top bar.')))) };
    const more = [
      { sel: '[data-ws-menu]', title: T('เมนูทั้งหมด', 'All menus'), body: p(esc(L(T('เมนูที่ไม่อยู่บนแถบล่าง อยู่ในปุ่มนี้', 'Menus not on the bottom bar are behind this button.')))) },
      { sel: '.ws-search', title: T('ค้นหาฟอร์ม', 'Find a form'), body: p(esc(L(T('ไม่แน่ใจว่าใช้ใบไหน พิมพ์คำที่นึกออก เช่น "บินเดี่ยว" หรือ "เบิก"', 'Not sure which form? Type what you remember, such as "solo" or "claim".')))) },
      { sel: '#d0507-bell', title: T('การแจ้งเตือน', 'Notifications'), body: p(esc(L(T('ขึ้นตัวเลขเมื่อใบของคุณถูกอนุมัติ ส่งกลับ หรือมีคนลงนามแล้ว', 'A number appears when your record is approved, returned or signed.')))) },
      { sel: ['#authbox .acct.me', '#workspace-account'], title: T('บัญชีของฉัน', 'My account'), body: p(esc(L(T('แก้ชื่อที่ใช้ในเอกสาร บันทึกลายเซ็นไว้ใช้ลงนามในคลิกเดียว และออกจากระบบ', 'Edit your name on documents, save a signature for one-click signing, and sign out.')))) },
      { sel: '.gd-help', title: T('เปิดคำแนะนำอีกครั้ง', 'Replay this guide'), body: p(esc(L(T('ครั้งแรกที่เปิดฟอร์มหรือเช็กลิสต์แต่ละใบจะมีคำแนะนำของใบนั้น กดปุ่มนี้เพื่อดูซ้ำได้ทุกเมื่อ', 'Each form and checklist shows its own guide the first time you open it. Press this to see it again.')))) }
    ];
    return [first].concat(out, more);
  }
  const tour = () => run(tourSteps(), { id: 'tour', name: L(T('แนะนำการใช้งาน', 'Getting started')) }).then(r => { mark('news.' + NEWS_VER); return r; });

  /* ── ฟอร์มแต่ละใบ ─────────────────────────────────────── */
  function formSteps() {
    const X = g.D0507_FILL || {}, def = X.def || {}, F = X.reg || {}, code = F.abbr || q('c');
    const ctl = F.code || def.control || '', iss = F.iss || def.issue || '', rev = F.rev || def.rev || '';   /* ทะเบียนฝั่งผู้ไม่ใช่เจ้าหน้าที่ไม่มีเลขกำกับ — ใช้ของนิยามฟอร์ม */
    const name = (D.querySelector('#head h1') || {}).textContent || code;
    const tabs = D.querySelectorAll('.fk-tabbar [role=tab]').length;
    const role = (A.roles || []).find(r => F.r && F.r[r]) || (F.r && F.r.stu ? 'stu' : '');
    const why = F.r && role ? F.r[role] : '';
    const pn = k => { const x = (def.parties || []).find(y => y.k === k); return x ? L(x.n) : k; };
    const rest = (def.route || []).filter(s => s.step > 1);
    const routeTxt = rest.length
      ? L(T('ส่งแล้วใบนี้ไปต่อที่: ', 'After you send, it goes to: ')) + rest.map(s => '<b>' + esc(pn(s.party)) + '</b>' + (s.onlyIf ? esc(L(T(' (บางกรณี)', ' (in some cases)'))) : '')).join(' → ')
      : (def.route ? esc(L(T('ใบนี้จบเมื่อคุณส่ง ไม่มีผู้อนุมัติต่อ', 'This record is complete when you send it. No further approval.'))) : '');
    const steps = [{
      title: name,
      body: p(why && esc(L(T('ใช้เมื่อ: ', 'Use: ')) + why),
              esc([F.doc || def.doc, ctl, iss ? L(T('ฉบับ ', 'Issue ')) + iss + ' / ' + rev : ''].filter(Boolean).join(' · ')),
              routeTxt,
              esc(L(T('คำแนะนำนี้ขึ้นครั้งแรกที่คุณเปิดฟอร์มใบนี้ กด "ข้าม" ได้', 'This guide appears the first time you open this form. You can skip it.'))))
    }];
    if (tabs > 1) steps.push({ sel: '.fk-tabbar', title: T('ฟอร์มแบ่งเป็น ' + tabs + ' ส่วน', 'The form has ' + tabs + ' parts'),
      body: p(esc(L(T('เปิดแท็บไหนก่อนก็ได้ ตัวเลขบนแท็บคือช่องที่ยังต้องกรอกในส่วนนั้น', 'Open the tabs in any order. The number on a tab is how many required fields are left in it.')))) });
    steps.push({ sel: ['.fk-mine:not(.ok)', '.fk-mine', '.fk-mustsum'], title: T('ช่องที่คุณต้องกรอก', 'Fields you must fill'),
      body: p(esc(L(T('ช่องกรอบเหลืองมีป้าย "ต้องกรอก" กรอกแล้วเปลี่ยนเป็นสีเขียว ช่องอื่นเว้นได้', 'Required fields have a yellow frame. They turn green when filled. Other fields are optional.')))) });
    steps.push({ sel: '.fk-scan-b', title: T('ถ่ายรูปบัตรแล้วกรอกให้', 'Scan an ID to fill'),
      body: p(esc(L(T('ถ่ายหนังสือเดินทางหรือบัตรประชาชน ระบบอ่านชื่อและเลขให้ รูปไม่ถูกเก็บไว้', 'Photograph a passport or ID card and the names and numbers are read for you. The photo is not kept.')))) });
    steps.push({ sel: '.fk-pull button', title: T('ดึงข้อมูลให้', 'Pull the data'),
      body: p(esc(L(T('กดปุ่มนี้ให้ระบบเติมข้อมูลที่มีอยู่แล้ว แล้วตรวจก่อนส่ง', 'Press this to fill in data the system already has, then check it before sending.')))) });
    steps.push({ sel: '.fk-sumbar', title: T('ยอดสรุป', 'Running total'),
      body: p(esc(L(T('แถบนี้คำนวณให้ทุกครั้งที่ค่าเปลี่ยน และเห็นได้ทุกแท็บ', 'This bar recalculates on every change and stays visible on every tab.')))) });
    steps.push({ sel: '#mpaper .mp-page', title: T('ตัวอย่างใบจริง', 'Live preview'),
      body: p(esc(L(T('ใบทางขวาคือหน้าตาเอกสารที่จะออก เปลี่ยนตามที่คุณกรอก กด "ขยาย" เพื่อดูเต็มจอ', 'The sheet on the right is the document that will be issued. It updates as you type. Press Expand for full screen.')))) });
    steps.push({ sel: ['.fk-side-col', '.fk-side-bar'], title: T('เอกสารแนบ', 'Attachments'),
      body: p(esc(L(T('แนบไฟล์หรือลิงก์ได้หลายรายการ กดเลขหน้าชื่อเพื่ออ้างถึงในข้อความ', 'Attach several files or links. Press the number beside a name to cite it in your text.')))) });
    steps.push({ sel: '.fk-signwrap', title: T('ลงนาม', 'Sign'),
      body: p(esc(L(T('เซ็นในกรอบด้วยนิ้วหรือเมาส์ เจ้าหน้าที่ใช้ลายเซ็นที่บันทึกไว้ในบัญชีได้', 'Sign in the box with a finger or mouse. Staff can use the signature saved in their account.')))) });
    steps.push({ sel: '#send', title: T('ส่งใบ', 'Send'),
      body: p(esc(L(T('กดส่งได้เสมอ ถ้ายังกรอกไม่ครบ ระบบพาไปช่องที่ขาด ที่กรอกไว้ถูกจำในเครื่องนี้ ปิดหน้าแล้วกลับมากรอกต่อได้', 'You can always press Send. If something is missing you are taken to it. What you typed is kept on this device, so you can come back later.'))), routeTxt) });
    return { steps, name, code };
  }
  function formGuide(force) {
    const code = q('c'); if (!code) return;
    const id = 'f.' + code; if (!force && seen(id)) return;
    const f = formSteps();
    return run(f.steps, { id, name: L(T('ครั้งแรกกับฟอร์มนี้', 'First time with this form')) + ' · ' + f.code });
  }

  /* ── เช็กลิสต์แต่ละใบ ─────────────────────────────────── */
  function clGuide(force) {
    const cid = q('id'); if (!cid) return;
    const id = 'c.' + cid.replace(/\./g, '_'); if (!force && seen(id)) return;
    const name = ((D.querySelector('#wrap h1') || D.querySelector('main h1') || {}).textContent || cid).trim();
    const n = D.querySelectorAll('.cllist .a[data-k]').length;
    const compact = !!D.querySelector('#wrap.ck, .ck .cllist');
    const steps = [
      { title: name, body: p(esc(L(T('เช็กลิสต์ ' + n + ' ข้อ ทำเครื่องหมายบนจอได้ เครื่องหมายเก็บในเครื่องนี้ 12 ชั่วโมง ไม่ถูกส่งเข้าระบบจนกว่าจะกดบันทึกรายงาน', 'A ' + n + '-item checklist. Marks are kept on this device for 12 hours and are not sent until you save a report.'))),
        esc(L(T('คำแนะนำนี้ขึ้นครั้งแรกที่คุณเปิดเช็กลิสต์ใบนี้ กด "ข้าม" ได้', 'This guide appears the first time you open this checklist. You can skip it.')))) },
      { sel: () => { const a = D.querySelector('.cllist .a[data-k]'); return a && (a.closest('.clitem') || a); }, title: T('ทำเครื่องหมาย', 'Marking an item'),
        body: p(esc(L(compact
          ? T('แตะ 1 ครั้ง (หรือชี้เมาส์) เพื่อดูคำอธิบายของข้อ แตะ 2 ครั้งเพื่อทำเครื่องหมายว่าทำแล้ว แตะ 2 ครั้งอีกทีเพื่อยกเลิก', 'Tap once (or hover) to read the details. Tap twice to mark it done. Tap twice again to undo.')
          : T('แตะที่ใดก็ได้ในแถวเพื่อทำเครื่องหมายว่าทำแล้ว แตะอีกครั้งเพื่อยกเลิก', 'Tap anywhere on the row to mark it done. Tap again to undo.')))) },
      { sel: '#prog', title: T('ความคืบหน้า', 'Progress'),
        body: p(esc(L(T('แถบนี้บอกว่าทำแล้วกี่ข้อ ปุ่มทางขวาพาไปข้อถัดไปที่ยังไม่ได้ทำ', 'This bar shows how many items are done. The button on the right jumps to the next open item.')))) },
      { sel: '#rep', title: T('ข้อมูลของรายงาน', 'Report details'),
        body: p(esc(L(T('ใส่ผู้ทำ ทะเบียนอากาศยาน วันที่ และเวลา แล้วกดบันทึกลง Drive เพื่อเก็บเป็นหลักฐานว่าทำเช็กลิสต์แล้ว', 'Enter who, aircraft registration, date and time, then save to Drive as the record that the checklist was done.')))) },
      { sel: '#prReport', title: T('พิมพ์รายงาน', 'Print the report'),
        body: p(esc(L(T('พิมพ์รายการพร้อมเครื่องหมายที่ทำไว้ ระบบเก็บสำเนา PDF ลง Drive ให้', 'Prints the list with your marks. A PDF copy is saved to Drive.')))) },
      { sel: ['#prBlank', '#prForm'], title: T('พิมพ์กระดาษเปล่า', 'Print a blank copy'),
        body: p(esc(L(T('พิมพ์เช็กลิสต์เปล่าไว้ใช้ในห้องนักบินเมื่อไม่มีอุปกรณ์', 'Prints an unmarked checklist for cockpit use without a device.')))) },
      { sel: '#reset', title: T('เริ่มใหม่', 'Start over'),
        body: p(esc(L(T('ล้างเครื่องหมายทั้งหมดก่อนเริ่มเที่ยวบินหรือรอบถัดไป', 'Clears every mark before the next flight or run.')))) }
    ];
    return run(steps, { id, name: L(T('ครั้งแรกกับเช็กลิสต์นี้', 'First time with this checklist')) });
  }

  /* ── หน้าอนุมัติ · ใบเสร็จ ────────────────────────────── */
  function approveGuide(force) {
    if (!force && seen('p.approve')) return;
    return run([
      { title: T('ลงนาม / อนุมัติ', 'Sign / approve'), body: p(esc(L(T('หน้านี้แสดงใบที่ส่งถึงคุณ อ่านสิ่งที่ผู้ส่งกรอก แล้วกรอกส่วนของคุณ', 'This page shows a record sent to you. Read what was entered, then complete your part.')))) },
      { sel: ['.fk-mine:not(.ok)', '.fk-mine'], title: T('ส่วนของคุณ', 'Your part'), body: p(esc(L(T('ช่องกรอบเหลืองคือช่องที่ขั้นของคุณต้องกรอก ช่องของคนอื่นแก้ไม่ได้', 'Yellow-framed fields belong to your step. Other people\'s fields are read-only.')))) },
      { sel: ['.fk-side-col', '.fk-side-bar'], title: T('เอกสารแนบ', 'Attachments'), body: p(esc(L(T('เปิดดูไฟล์ที่ผู้ส่งแนบมาได้จากกล่องนี้ โดยไม่ต้องออกจากหน้า', 'Open the sender\'s attachments here without leaving the page.')))) },
      { sel: ['.q-act', '.acts', '#ap'], title: T('อนุมัติหรือส่งต่อ', 'Approve or pass on'), body: p(esc(L(T('กดเมื่อกรอกครบ ระบบบอกก่อนยืนยันว่าใบจะไปต่อที่ใคร ถ้าไม่อนุมัติหรือส่งกลับให้แก้ ต้องใส่เหตุผล', 'Press when complete. Before confirming you are told who gets it next. Rejecting or returning needs a reason.')))) }
    ], { id: 'p.approve', name: L(T('ครั้งแรกกับหน้านี้', 'First time on this page')) });
  }
  function rcptGuide(force) {
    if (!force && seen('p.receipts')) return;
    const tabs = [...D.querySelectorAll('#tabs button')].filter(vis).length;
    return run([
      { title: T('ใบเสร็จและใบเบิก', 'Receipts and claims'), body: p(esc(L(T('บันทึกใบเสร็จทีละใบระหว่างเดือน ส่งให้ฝ่ายการเงินตรวจ ใบที่ผ่านแล้วจึงนำไปเบิกในใบเบิกรายเดือน', 'Record receipts through the month and send them for finance review. Approved receipts go on the monthly claim.')))) },
      { sel: '#addBtn', title: T('เพิ่มใบเสร็จ', 'Add a receipt'), body: p(esc(L(T('ถ่ายรูปหรือเลือกไฟล์ ระบบอ่านวันที่ ร้าน และยอดเงินให้ ตรวจแล้วบันทึก', 'Photograph or choose a file. The date, vendor and amount are read for you. Check, then save.')))) },
      { sel: tabs > 1 ? '#tabs' : '#gd-no-such', title: T('แท็บของหน้านี้', 'Tabs on this page'), body: p(esc(L(T('แต่ละแท็บคืองานคนละขั้น คุณเห็นเฉพาะแท็บที่เกี่ยวกับหน้าที่ของคุณ', 'Each tab is one stage of the work. You only see the tabs for your duties.')))) },
      { sel: () => { const b = D.querySelector('#sendSel'); if (vis(b)) return b; const l = D.querySelector('#list'); if (!vis(l)) return null; if (l.getBoundingClientRect().height <= innerHeight * .45) return l; return [...l.querySelectorAll('tbody tr, #list > * > *, #list > *')].find(e => vis(e) && e.getBoundingClientRect().height > 30 && e.getBoundingClientRect().height <= innerHeight * .45) || null; }, title: T('ส่งให้ FA ตรวจ', 'Send for review'), body: p(esc(L(T('ใบที่บันทึกแล้วอยู่ในรายการนี้ เลือกใบที่กรอกครบแล้วกดส่งให้ FA ตรวจ ใบที่ถูกส่งกลับจะมีเหตุผลบอก', 'Saved receipts are listed here. Select completed ones and send them for review. A returned receipt comes back with a reason.')))) }
    ], { id: 'p.receipts', name: L(T('ครั้งแรกกับหน้านี้', 'First time on this page')) });
  }
  function news() {
    const n = NEWS[NEWS_VER]; if (!n || seen('news.' + NEWS_VER)) return;
    return run([{ title: T('มีอะไรใหม่', 'What\'s new'), body: ul((A.lang === 'en' ? n.en : n.th).map(esc)) }], { id: 'news.' + NEWS_VER, name: NEWS_VER });
  }

  /* ── หน้าไหนขึ้นอะไร ──────────────────────────────────── */
  const PAGE = [
    [/^fill\//, () => !!D.querySelector('#send') && !!D.querySelector('#form .fk-f'), formGuide],
    [/^cl\//, () => !!D.querySelector('.cllist .a[data-k]'), clGuide],
    [/^approve\//, () => vis(D.querySelector('#ap')), approveGuide],
    [/^receipts\//, () => vis(D.querySelector('#addBtn')), rcptGuide]
  ];
  const pageOf = () => PAGE.find(x => x[0].test(rel()));
  const NO_TOUR = /^(staff-login|view|submit|admin|f|flow|sample)\//;
  const blocked = () => !!D.querySelector('dialog[open], #d0507-stuck, #gd') || D.body.classList.contains('ws-auth-pending');
  function waitFor(ok, ms) { return new Promise(r => { const t0 = Date.now(); (function tick() { let v = false; try { v = ok(); } catch (e) {} if (v) return r(true); if (Date.now() - t0 > ms) return r(false); setTimeout(tick, 400); })(); }); }
  let autoRun = 0;
  async function auto() {
    const my = ++autoRun;
    let force = false; try { force = localStorage.getItem('d0507-guide-test') === '1'; } catch (e) {}
    if (navigator.webdriver && !force) return;
    if (q('noguide') !== '' || /[?&]noguide\b/.test(location.search)) return;
    const pg = pageOf();
    if (pg) {
      if (!await waitFor(() => pg[1]() && !blocked(), 20000) || my !== autoRun) return;
      pg[2](false); return;
    }
    if (!A.user || NO_TOUR.test(rel())) return;
    if (!await waitFor(() => !blocked() && (find('#workspace-topnav a') || find('#workspace-bottom a')), 20000) || my !== autoRun) return;
    if (!seen('tour')) tour(); else news();
  }

  /* ── ปุ่ม ? ──────────────────────────────────────────── */
  function helpBtn() {
    css();
    const host = D.querySelector('.ws-top .tright'); if (!host || host.querySelector('.gd-help')) return;
    const b = D.createElement('button'); b.type = 'button'; b.className = 'gd-help'; b.textContent = '?';
    b.setAttribute('aria-label', 'แนะนำการใช้งาน'); b.title = 'แนะนำการใช้งาน';
    b.onclick = e => {
      e.stopPropagation();
      const old = D.getElementById('gd-menu'); if (old) { old.remove(); return; }
      const pg = pageOf(), ready = pg && pg[1](), items = [];
      if (ready) items.push([L(T('แนะนำหน้านี้', 'Guide to this page')), () => pg[2](true)]);
      if (A.user && find('#workspace-topnav a, #workspace-bottom a')) items.push([L(T('แนะนำเมนูหลัก', 'Guide to the menus')), tour]);
      if (!items.length) return;
      if (items.length === 1) { items[0][1](); return; }
      const m = D.createElement('div'); m.id = 'gd-menu';
      items.forEach(([t, f]) => { const x = D.createElement('button'); x.type = 'button'; x.textContent = t; x.onclick = () => { m.remove(); f(); }; m.appendChild(x); });
      D.body.appendChild(m);
      const r = b.getBoundingClientRect(); m.style.top = (r.bottom + 6) + 'px'; m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px';
      setTimeout(() => D.addEventListener('click', function off(ev) { if (!m.contains(ev.target)) { m.remove(); D.removeEventListener('click', off); } }), 0);
    };
    host.insertBefore(b, host.firstChild);
  }

  const init0 = A.initAuth;
  A.initAuth = function (cfg, cb) {
    return init0.call(A, cfg, async (...a) => { try { if (typeof cb === 'function') await cb(...a); } finally { helpBtn(); setTimeout(auto, 500); } });
  };
  A.guide = { run, tour, form: formGuide, checklist: clGuide, seen, mark, auto, steps: { tour: tourSteps, form: formSteps } };
  if (D.readyState !== 'loading') helpBtn(); else D.addEventListener('DOMContentLoaded', helpBtn);
})(window);
