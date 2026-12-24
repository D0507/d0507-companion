/* กล่องใบเบิกด้านขวาของหน้ากรอก MRF (เฉพาะจอ ≥ 1200 px)
   หน้าตาถอดจาก tools/build_mrf.py (กระดาษ D-0507-MRF-001 ISSUE 01 / REVISION 01) ค่าในช่องตรงกับแผนที่ของแม่แบบ PDF
   แก้กระดาษแล้วต้องแก้ที่นี่ด้วย · อ่านจาก FK.data และ FK.computed() อย่างเดียว ไม่เขียนข้อมูล */
(() => {
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], KEY = 'd0507.mrf-paper', ROWS = 22;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const num = v => v === '' || v == null || isNaN(Number(String(v).replace(/,/g, ''))) ? null : Number(String(v).replace(/,/g, ''));
  const money = v => { const n = num(v); return n === null ? '' : n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}); };
  const some = v => num(v) ? money(v) : '', qty = v => num(v) ? num(v).toLocaleString('en-US', {maximumFractionDigits: 2}) : '';
  const day = v => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? m[3] + ' ' + MON[+m[2] - 1] + ' ' + m[1] : v || ''; };

  function paper(d, c, meta) {
    const v = {...d, ...c}, code = esc(meta.control), rev = `ISSUE NO. ${esc(meta.issue)}/REVISION NO. ${esc(meta.rev)}`;
    const cell = (k, text, cls = '') => `<td class="${cls}" data-k="${k}">${esc(text)}</td>`, r = (k, text, cls = '') => cell(k, text, 'r ' + cls);
    const cols = w => `<colgroup>${w.map(x => `<col style="width:${(x / w.reduce((a, b) => a + b) * 100).toFixed(2)}%">`).join('')}</colgroup>`;
    const head = h => `<tr>${h.map(x => `<th>${x}</th>`).join('')}</tr>`, sec = (id, t) => `<h4 data-sec="${id}">${t}</h4>`;
    const sign = (k, name, date) => `${cell(k + '-name', name)}<td data-k="${k}">${/^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(d[k] || '') ? `<img alt="Signature" src="${d[k]}">` : ''}</td>${cell(k + '-date', day(date))}`;
    const sheet = (d.sheet || []).filter(Boolean), exp = (d.exp || []).filter(Boolean), pick = (label, a, b) => `<tr><th>${label}</th>${cell(a, d[a] ?? c[a] ?? '')}<th>${b[0]}</th>${cell(b[1], v[b[1]] ?? '')}</tr>`;
    const line = (label, basis, k, total) => `<tr><th>${label}</th><td class="q">${basis}</td>${['m1', 'm2'].map(m => r(m + k + 'N', qty(v[m + k + 'N'])) + r(m + k + 'R', num(v[m + k + 'N']) ? some(v[m + k + 'R']) : '') + r(m + k, some(v[m + k]))).join('')}${r(total, some(v[total]), 'hl b')}</tr>`;
    const total = (label, k, cls = 'tot') => `<tr class="${cls}"><th>${label}</th>${r(k, money(v[k]) || '0.00', 'b')}</tr>`;
    const extra = [['Flight Log reconciliation', d.flogNote], ['Receipts attached', d.rcptNote], ['Pay by mission — travel dates and days with more than one mission', c.misNote]].filter(x => x[1]);
    const foot = n => `<p class="mp-foot">D-0507 Flight Training Co., Ltd. | MONTHLY REIMBURSEMENT FORM | ${code} ${rev} EFF: ${esc(meta.eff)} | Controlled Copy — Uncontrolled when printed<span>${n}</span></p>`;
    return `<article class="mp-page"><header><div><b>D-0507 Flight Training Co., Ltd.</b><br>Approved Training Organisation (ATO)</div><div>${code} &nbsp; EFF: ${esc(meta.eff)}<br><i>${rev}<br>${esc(meta.doc)} · Administration (AD) / Finance</i></div></header>
      <h3>MONTHLY REIMBURSEMENT FORM</h3>
      ${sec('T1', 'SECTION 1 — CLAIMANT')}<table>${cols([30, 59, 30, 59])}${pick('Claimant Name', 'empName', ['Position', 'empPos'])}${pick('Month / Year', 'period', ['Email', 'empEmail'])}${pick('Bank Name &amp; Account No.', 'bank', ['Prepared on behalf by', 'proxyNote'])}${pick('Pay Basis', 'payBasis', ['Return Trip Paid', 'trvRetTxt'])}</table>
      ${sec('T2', 'SECTION 2 — MONTHLY TIMESHEET')}<table class="mp-sheet">${cols([10, 20, 18, 36, 20, 16, 13, 18, 27])}${head(['No.', 'Date', 'Mission', 'Detail / Flight Log ID', 'Aircraft / Room', 'Type', 'Flt Hrs', 'Gnd / Sim / Work Hrs', 'Remarks'])}
        ${Array.from({length: Math.max(ROWS, sheet.length)}, (_, i) => { const x = sheet[i] || {}; return `<tr><td class="c q">${i + 1}</td>${['date', 'mis', 'detail', 'place', 'type', 'flt', 'gnd', 'remark'].map(k => cell('sheet' + i + k, k === 'date' ? day(x[k]) : x[k], k === 'flt' || k === 'gnd' ? 'c' : '')).join('')}</tr>`; }).join('')}
        <tr class="tot"><th colspan="6" class="r">TOTAL HOURS</th>${cell('fltHours', qty(v.fltHours), 'c b')}${cell('gndHours', qty(v.gndHours), 'c b')}<td></td></tr></table>${foot(1)}</article>
      <article class="mp-page">${sec('T3', 'SECTION 3 — PAY BY MISSION (aircraft owner)')}<table>${cols([36, 22, 15, 16, 19, 15, 16, 19, 20])}<tr><th colspan="2"></th><th colspan="3" class="c">${esc(v.m1Code || 'D0507')} — school aircraft</th><th colspan="3" class="c">${esc(v.m2Code || 'BSC')} — customer aircraft</th><th></th></tr>${head(['Item', 'Basis', 'Qty', 'Rate', 'Amount', 'Qty', 'Rate', 'Amount', 'Total (Baht)'])}
        ${line('Flight instruction', 'hours × Baht/hr', 'Flt', 'fltPay')}${line('Travel', 'trips × Baht/trip', 'Trv', 'mTrv')}${line('Allowance', 'days × Baht/day', 'Alw', 'mAlw')}${line('Daily wage (Flt Ops / engineer)', 'days × Baht/day', 'Day', 'mDay')}
        <tr class="tot"><th colspan="4">Subtotal by mission</th>${r('m1Sub', some(v.m1Sub), 'b')}<td colspan="2"></td>${r('m2Sub', some(v.m2Sub), 'b')}${r('misTot', some(v.misTot), 'b')}</tr></table>
      <table>${cols([88, 30, 30, 30])}${head(['', 'Hours', 'Rate (Baht / hr)', 'Amount (Baht)'])}<tr><th>Ground / Simulator instruction (one rate for all missions)</th>${r('gndHours2', qty(v.gndHours))}${r('gndRate', some(v.gndRate))}${r('gndPay', some(v.gndPay), 'hl b')}</tr></table>
      <table>${cols([148, 30])}${total('TOTAL PAY — Section 3 (subtotal by mission + ground / simulator)', 'payTotal')}</table>
      ${sec('S4', 'SECTION 4 — ACCOMMODATION, PER DIEM &amp; EXPENSES')}<table>${cols([58, 26, 30, 30, 34])}${head(['Item', 'Qty', 'Rate (Baht)', 'Amount (Baht)', 'Note'])}
        <tr><th>Accommodation — flat rate</th>${r('accomNights', qty(v.accomNights))}${r('accomRate', some(v.accomRate))}${r('accomFlat', some(v.accomFlat))}<td class="q">nights × flat rate</td></tr>
        <tr><th>Accommodation — actual (receipted)</th><td class="na"></td><td class="na"></td>${r('accomActual', some(v.accomActual))}<td class="q">attach receipts</td></tr>
        <tr><th>Per diem</th>${r('perDiemDays', qty(v.perDiemDays))}${r('perDiemRate', some(v.perDiemRate))}${r('perDiemTotal', some(v.perDiemTotal))}<td class="q">days × rate, if entitled</td></tr></table>
      <table>${cols([8, 74, 14, 24, 26, 32])}${head(['#', 'Description', 'Qty', 'Unit (Baht)', 'Amount (Baht)', 'Remarks'])}
        ${Array.from({length: Math.max(5, exp.length)}, (_, i) => { const x = exp[i] || {}; return `<tr><td class="c q">${i + 1}</td>${cell('exp' + i + 'desc', x.desc)}${cell('exp' + i + 'qty', qty(x.qty), 'c')}${r('exp' + i + 'unit', some(x.unit))}${r('exp' + i + 'amount', some(x.amount))}${cell('exp' + i + 'remark', x.remark)}</tr>`; }).join('')}
        <tr class="subt"><th colspan="4" class="r">Total Expenses</th>${r('expTotal', some(v.expTotal), 'b')}<td></td></tr></table>
      <table>${cols([148, 30])}${total('TOTAL — Section 4 (accommodation + per diem + expenses)', 'reimburse')}</table>
      ${sec('T4', 'SECTION 5 — SUMMARY')}<table>${cols([148, 30])}${total('A. Pay subject to 3% withholding tax — Section 3 + flat accommodation + per diem + receipts paid as income', 'whtBase', '')}${total('B. Receipted expenses — not subject to withholding tax', 'noWht', '')}${total('C. TOTAL CLAIM (A + B)', 'totalIncome', 'subt')}${total('D. Withholding tax 3% (A × 3%)', 'whtAmt', '')}${total('E. NET PAYMENT (C − D)', 'afterTax')}</table>
      ${sec('S6', 'SECTION 6 — SIGNATURES')}<table class="mp-sign">${cols([40, 58, 50, 30])}${head(['Role', 'Name', 'Signature', 'Date'])}<tr><th>Claimant</th>${sign('empSign', d.empName, d.empDate)}</tr><tr><th>Verified by (Admin)</th>${sign('admSign', d.admName, d.admDate)}</tr><tr><th>Approved by</th>${sign('apvSign', d.apvName, d.apvDate)}</tr></table>
      ${extra.length ? `<h5>ADDITIONAL</h5>${extra.map(x => `<p class="mp-add"><b>${x[0]}</b>\n${esc(x[1])}</p>`).join('')}` : ''}${foot(2)}</article>`;
  }

  let main, box, form, last, tab, frame, timer, before = new Map();
  const wide = matchMedia('(min-width:1200px)'), t = (th, en) => window.D0507.lang === 'en' ? en : th;
  const closed = () => { try { return localStorage.getItem(KEY) === 'closed'; } catch { return false; } };
  const live = () => !!last && last.isCurrent() && !!form?.querySelector('.fk-tabbar');
  function place() {   // the column only keeps the room; the box itself is fixed to the screen
    if (box.hidden) return;
    const a = box.getBoundingClientRect(), inner = box.firstElementChild;
    if (inner) { inner.style.left = a.left + 'px'; inner.style.width = a.width + 'px'; }
  }
  function build() {
    main = document.getElementById('mainw'); form = document.getElementById('form'); box = document.createElement('aside');
    box.id = 'mpaper'; box.hidden = true; box.setAttribute('aria-label', t('ตัวอย่างใบเบิก', 'Claim form preview')); main.append(box);
    new MutationObserver(draw).observe(form, {childList: true});   // signed out, sent, another account: the form goes and so does the paper
    new ResizeObserver(place).observe(main); addEventListener('resize', draw); wide.addEventListener('change', draw);
  }
  function draw() {
    cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      const show = wide.matches && live(), off = closed();
      if (box.hidden === show || main.classList.contains('paper-off') !== (show && off)) { box.hidden = !show; main.classList.toggle('withpaper', show); main.classList.toggle('paper-off', show && off); box.replaceChildren(); }
      if (!show) { box.replaceChildren(); before.clear(); return; }
      if (!box.firstElementChild) frameBox(off);
      place(); if (off) return;
      const host = box.querySelector('.mp-scroll'), first = !host.firstElementChild, D = last.def;
      host.innerHTML = paper(last.data, last.computed(), {control: D.control, issue: D.issue, rev: D.rev, eff: D.eff, doc: D.doc});
      const now = new Map([...host.querySelectorAll('[data-k]')].map(x => [x.dataset.k, x.querySelector('img')?.src || x.textContent])), changed = first ? [] : [...now].filter(([k, x]) => before.get(k) !== undefined && before.get(k) !== x).map(x => x[0]);
      before = now;
      if (last.tab !== tab || first) { tab = last.tab; go(host, host.querySelector(`[data-sec="${tab}"]`), 'start'); }
      else if (changed.length) { const el = host.querySelector(`[data-k="${changed[0]}"]`); go(host, el, 'near'); }
      if (changed.length && changed.length < 40) { changed.forEach(k => host.querySelector(`[data-k="${k}"]`).classList.add('chg')); clearTimeout(timer); timer = setTimeout(() => host.querySelectorAll('.chg').forEach(x => x.classList.remove('chg')), 2500); }
    });
  }
  function go(host, el, how) {   // moves only inside the box, never the page
    if (!el) return;
    const a = el.getBoundingClientRect(), b = host.getBoundingClientRect();
    if (how === 'start' && el.dataset.sec === 'T1') host.scrollTop = 0;
    else if (how === 'start') host.scrollTop += a.top - b.top - 8;
    else if (a.top < b.top + 10 || a.bottom > b.bottom - 10) host.scrollTop += a.top - b.top - b.height / 3;
  }
  function frameBox(off) {
    const set = v => { try { v ? localStorage.setItem(KEY, 'closed') : localStorage.removeItem(KEY); } catch { /* private window */ } box.replaceChildren(); main.classList.toggle('paper-off', v); draw(); };
    if (off) { box.innerHTML = `<button type="button" class="mp-open" aria-expanded="false"><span aria-hidden="true">«</span><span>${t('ดูใบเบิก', 'Show the form')}</span></button>`; box.firstElementChild.onclick = () => { closing(false); }; }
    else {
      box.innerHTML = `<div class="mp-box"><div class="mp-head"><b>${t('ใบเบิกของคุณ', 'Your claim form')}</b><span>${t('ตัวอย่าง · เปลี่ยนตามที่กรอก', 'Preview · follows what you type')}</span><button type="button" data-big>${t('ขยาย', 'Enlarge')}</button><button type="button" data-hide aria-label="${t('ซ่อนใบเบิก', 'Hide the form')}">»</button></div><div class="mp-scroll" tabindex="0" role="region" aria-label="${t('ใบเบิก', 'Claim form')}"></div></div>`;
      box.querySelector('[data-hide]').onclick = () => closing(true); box.querySelector('[data-big]').onclick = big;
    }
    function closing(v) { set(v); requestAnimationFrame(() => requestAnimationFrame(() => box.querySelector(v ? '.mp-open' : '[data-hide]')?.focus())); }
  }
  function big() {
    const dlg = document.createElement('dialog'); dlg.className = 'mp-dialog'; dlg.setAttribute('aria-label', t('ใบเบิก', 'Claim form'));
    dlg.innerHTML = `<div class="mp-head"><b>${t('ใบเบิกของคุณ', 'Your claim form')}</b><span>${t('ตัวอย่างก่อนส่ง', 'Preview before sending')}</span><button type="button" autofocus>${t('ปิด', 'Close')}</button></div><div class="mp-scroll"></div>`;
    dlg.lastElementChild.innerHTML = box.querySelector('.mp-scroll').innerHTML; dlg.querySelector('button').onclick = () => dlg.close(); dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
    dlg.onclose = () => { dlg.remove(); box.querySelector('[data-big]')?.focus(); }; document.body.append(dlg); dlg.showModal();
  }
  window.D0507MrfPaper = {paint(fk) { if (fk.def.code !== 'MRF') return; if (!box) build(); last = fk; draw(); }, html: paper};
})();
