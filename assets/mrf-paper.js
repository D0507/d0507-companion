/* ใบพรีวิว (Live preview) — กล่องกระดาษด้านขวาของหน้ากรอก MRF · APF · ASF · DAF · DRF · DVL (เฉพาะหน้าต่าง ≥ 1000 px ไม่ขึ้นบนโทรศัพท์) · เพิ่มใบอื่นที่ PAPERS
   ASF ถอดจาก D-0507-ASF-001.docx (ISSUE 01 / REVISION 00) · APF ถอดจาก D-0507-APF-001.docx (ISSUE 01 / REVISION 00) · MRF ถอดจาก tools/build_mrf.py (กระดาษ D-0507-MRF-001 ISSUE 01 / REVISION 01) ค่าในช่องตรงกับแผนที่ของแม่แบบ PDF
   แก้กระดาษแล้วต้องแก้ที่นี่ด้วย · อ่านจาก FK.visibleData() (ชุดเดียวกับที่บันทึกตอนส่ง) และ FK.computed() อย่างเดียว ไม่เขียนข้อมูล */
(() => {
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'], ROWS = 22;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const num = v => v === '' || v == null || isNaN(Number(String(v).replace(/,/g, ''))) ? null : Number(String(v).replace(/,/g, ''));
  const money = v => { const n = num(v); return n === null ? '' : n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}); };
  const some = v => num(v) ? money(v) : '', qty = v => num(v) ? num(v).toLocaleString('en-US', {maximumFractionDigits: 2}) : '';
  const day = v => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? m[3] + ' ' + MON[+m[2] - 1] + ' ' + m[1] : v || ''; };

  const box1 = on => `<i class="mp-tk${on ? ' on' : ''}">${on ? '☑' : '☐'}</i>`;   // drawn in CSS; the character stays for screen readers and for change detection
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

  /* Appeal Form: one page, one label row over one answer row, as on the paper. The ACM signature has no place on this sheet */
  function appeal(d, c, meta) {
    const cols = w => `<colgroup>${w.map(x => `<col style="width:${x}%">`).join('')}</colgroup>`, three = cols([50, 25, 25]);
    const cell = (k, text, attr = '') => `<td data-k="${k}"${attr}>${esc(text)}</td>`, pair = (...f) => `<tr>${f.map(x => `<th>${x[0]}</th>`).join('')}</tr><tr>${f.map(x => cell(x[1], x[2] ? day(d[x[1]]) : d[x[1]])).join('')}</tr>`;
    const tick = (k, list) => list.map(([v, label]) => `<span data-k="${k}-${v}">${box1(d[k] === v)} ${label}</span>`).join(''), img = /^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(d.appSign || '') ? `<img alt="Signature" src="${d.appSign}">` : '';
    return `<article class="mp-page mp-apf"><header><div><b>D-0507 Flight Training Co., Ltd.</b><br>Approved Training Organisation (ATO)</div><div>${esc(meta.control)} &nbsp; EFF: ${esc(meta.eff)}<br><i>Administration (AD) · D-0507 ATO</i></div></header>
      <h3>APPEAL FORM</h3><p class="ap-sub">Submit a formal appeal against a decision of the ATO</p>
      <div class="ap-right"><b>RIGHT OF APPEAL</b><br>Any student, trainee, or personnel member who is adversely affected by a decision of D-0507 Flight Training Co., Ltd. has the right to lodge a formal appeal. Appeals shall be submitted within fourteen (14) calendar days of the date of the decision. The appeal shall be considered by a panel independent of the original decision-maker. The outcome of the appeal shall be communicated in writing within twenty-one (21) calendar days of receipt.</div>
      <table data-sec="T1">${three}${pair(['Full Name:', 'appName'], ['ID / Licence No.:', 'appId'], ['Date of Appeal:', 'appDate', 1])}${pair(['Role / Course:', 'appRole'], ['Contact No.:', 'appPhone'], ['Email:', 'appEmail'])}</table>
      <table>${three}${pair(['Nature of Decision:', 'decNature'], ['Decision Date:', 'decDate', 1], ['Decision Made by:', 'decBy'])}<tr><th colspan="3">Category:</th></tr><tr><td colspan="3" class="ap-tick">${tick('decCat', [['assessment', 'Assessment result'], ['exam', 'Examination failure'], ['enrolment', 'Enrolment decision'], ['disciplinary', 'Disciplinary action'], ['other', 'Other:']])}<u data-k="decOther">${d.decCat === 'other' ? esc(d.decOther) : ''}</u></td></tr></table>
      <table data-sec="T2"><tr><th class="ap-ask">State the specific grounds on which this appeal is based (cite relevant regulations, procedures, or facts):</th></tr><tr>${cell('grounds', d.grounds, ' class="ap-long"')}</tr><tr><th class="ap-ask">List any documents, records, or evidence attached in support of this appeal:</th></tr><tr>${cell('evidence', d.evidence, ' class="ap-long"')}</tr></table>
      <p class="ap-say">I declare that the information provided in this appeal is truthful and complete. I understand that an appeal must be submitted within 14 calendar days of the original decision.</p>
      <table class="ap-sign">${cols([33.3, 33.3, 33.4])}<tr><th>Appellant Signature:<div data-k="appSign">${img}</div></th><th>Date Submitted:<div data-k="submitDate">${esc(day(d.submitDate))}</div></th><th>Received by (Admin):<div data-k="recvBy">${esc(d.recvBy)}</div></th></tr></table>
      <table data-sec="T3">${three}<tr><th>Outcome:</th><th>Date Notified:</th><th>Decided by:</th></tr><tr><td class="ap-tick">${tick('outcome', [['upheld', 'Appeal Upheld'], ['partly', 'Appeal Partly Upheld'], ['dismissed', 'Appeal Dismissed']])}</td>${cell('notifyDate', day(d.notifyDate))}${cell('decidedBy', d.decidedBy)}</tr><tr><th colspan="3">Remarks / Action Taken:</th></tr><tr>${cell('acmRemark', d.acmRemark, ' colspan="3" class="ap-remark"')}</tr></table>${d.minRef ? `<h5>ADDITIONAL</h5><p class="mp-add"><b>Appeal meeting report (memo no.)</b>\n<span data-k="minRef">${esc(d.minRef)}</span></p>` : ''}
      <p class="mp-foot">D-0507 Flight Training Co., Ltd. | APPEAL FORM | ${esc(meta.control)} EFF: ${esc(meta.eff)} | Controlled Copy — Uncontrolled when printed</p></article>`;
  }
  /* Authorize Solo Flight Form: one page. The CFI / HT authorisation is not on the sheet; the PDF prints it at the end */
  function solo(d, c, meta) {
    const cols = w => `<colgroup>${w.map(x => `<col style="width:${x}%">`).join('')}</colgroup>`, cell = (k, text) => `<td data-k="${k}">${esc(text)}</td>`, img = v => /^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(v || '') ? `<img alt="Signature" src="${v}">` : '';
    const fill = (label, k, text) => `<td><b>${label}</b> <u data-k="${k}">${esc(text)}</u></td>`, row = (label, k, id, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="c" data-k="${k}-${id}">${box1((d[k] || {})[id] === 'Y')}</td></tr>`, band = (label, sec) => `<tr class="as-band"${sec || ''}><td colspan="2">${label}</td></tr>`;
    const acm = [['Authorising CFI / HT', 'htName', d.htName], ['Date authorised', 'htDate', day(d.htDate)], ['Comment', 'htComment', d.htComment]].filter(x => x[2]);
    return `<article class="mp-page mp-asf"><p class="as-top">D-0507 Flight Training Co., Ltd.<span>${esc(meta.control)} &nbsp;EFF: ${esc(meta.eff)}</span></p><h2>AUTHORIZE SOLO FLIGHT FORM</h2><p class="as-top">D-0507 ATO — Operations</p>
      <table data-sec="T1">${cols([24, 26, 24, 26])}<tr class="as-head"><th>Student Name</th><th>Email / Line ID</th><th>Instructor Name</th><th>Instructor Email / Line ID</th></tr><tr>${cell('stuName', d.stuName)}${cell('stuContact', d.stuContact)}${cell('insName', d.insName)}${cell('insContact', d.insContact)}</tr>
        <tr>${fill('Aircraft Type:', 'acType', d.acType)}${fill('Aircraft Reg.:', 'acReg', d.acReg)}${fill('Date:', 'fltDate', day(d.fltDate))}${fill('Lesson of Flight:', 'lesson', d.lesson)}</tr></table>
      <table><tr class="as-band"><td>TYPE OF SOLO FLIGHT</td></tr><tr><td class="ap-tick">${[['initial', 'Initial Solo'], ['localxc', 'Solo Local / Cross-Country'], ['night', 'Night Solo Local / Cross-Country']].map(([v, n]) => `<span data-k="soloType-${v}">${box1(d.soloType === v)} ${n}</span>`).join('')}</td></tr></table>
      <table class="as-list" data-sec="T2">${cols([87, 13])}<tr class="as-head"><th>PRE-SOLO CHECKLIST — Instructor shall verify each item</th><th>✓</th></tr>
        ${row('Flight Hours &amp; Landings (≥ 15 hr training | ≥ 50 take-off and landing)', 'preHours', 'hours', 'as-main')}${row('Night Hours &amp; Landings (≥ 3 hr night training | ≥ 5 night T/O and landing)', 'nightKnow', 'nightHours', 'as-main')}
        ${band('ESSENTIAL KNOWLEDGE')}${[['systems', 'Aircraft Systems &amp; Flight Controls'], ['aero', 'Aerodynamics'], ['emerg', 'Emergency Procedures'], ['law', 'Airspace, Air Laws &amp; Regulations'], ['wx', 'Weather — Interpretation &amp; Decision-Making'], ['preflight', 'Pre-Flight Procedures &amp; Documentation'], ['radio', 'Radio Communication Procedures']].map(x => row(x[1], 'knowledge', x[0])).join('')}
        ${band('NIGHT SOLO (additional — if applicable)')}${[['vision', 'Night Vision &amp; Physiology'], ['lighting', 'Aircraft Lighting Systems'], ['disorient', 'Spatial Disorientation — Recognition &amp; Recovery'], ['nav', 'Night Navigation']].map(x => row(x[1], 'nightKnow', x[0])).join('')}</table>
      <h5>DECLARATION</h5><p class="as-say">The holder of this authorisation may act as pilot in command under the supervision of a flight instructor. This document shall be carried during any solo flight. The holder has demonstrated a satisfactory level of theoretical knowledge and flying skills to perform solo flights under supervision. He/she is holding a valid pilot medical certificate.</p>
      <table class="as-sign" data-sec="T3">${cols([50, 50])}<tr>${fill('Instructor Licence No.:', 'insLicence', d.insLicence)}<td><b>Instructor Signature:</b><div data-k="insSign">${img(d.insSign)}</div></td></tr></table>
      ${acm.length || d.htSign ? `<h5>APPROVAL</h5>${acm.map(x => `<p class="mp-add"><b>${x[0]}</b> <span data-k="${x[1]}">${esc(x[2])}</span></p>`).join('')}<div class="as-ht" data-k="htSign">${img(d.htSign)}</div>` : ''}
      <p class="mp-foot">${esc(meta.control)} EFF: ${esc(meta.eff)}</p></article>`;
  }
  /* Disciplinary Action Form: one page. What has no place on the sheet is printed at the end, as in the PDF */
  function discipline(d, c, meta) {
    const cols = w => `<colgroup>${w.map(x => `<col style="width:${x}%">`).join('')}</colgroup>`, cell = (k, text, attr = '') => `<td data-k="${k}"${attr}>${esc(text)}</td>`, img = v => /^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(v || '') ? `<img alt="Signature" src="${v}">` : '';
    const pair = (...f) => `<tr>${f.map(x => `<th>${x[0]}</th>`).join('')}</tr><tr>${f.map(x => cell(x[1], x[2] ? day(d[x[1]]) : d[x[1]])).join('')}</tr>`, band = (t, n, sec) => `<tr class="da-band"${sec ? ` data-sec="${sec}"` : ''}><td colspan="${n}">${t}</td></tr>`, line = v => `<u>${esc(v)}</u>`;
    const has = v => (Array.isArray(d.infCat) ? d.infCat : []).includes(v), tick = (k, on, list) => list.map(([v, label]) => `<span data-k="${k}-${v}">${box1(on(v))} ${label}</span>`).join('');
    const more = (t, rows) => { const x = rows.filter(r => r[2]); return x.length ? `<h5>${t}</h5>${x.map(r => `<p class="mp-add"><b>${r[0]}</b> <span data-k="${r[1]}">${/Sign$/.test(r[1]) ? img(r[2]) : esc(r[2])}</span></p>`).join('')}` : ''; };
    return `<article class="mp-page mp-apf mp-daf"><header><div><b>D-0507 Flight Training Co., Ltd.</b><br>Approved Training Organisation (ATO)</div><div>${esc(meta.control)} &nbsp; EFF: ${esc(meta.eff)}<br><i>Administration (AD) · D-0507 ATO</i></div></header>
      <h3>DISCIPLINARY ACTION FORM</h3><p class="ap-sub">Confidential record of disciplinary proceedings</p>
      <div class="da-conf"><b>CONFIDENTIAL — DISCIPLINARY RECORD</b><br>This document contains confidential information related to disciplinary proceedings. Access is restricted to authorised personnel only. The subject of this record has the right to view its contents and to lodge a formal appeal in accordance with the D-0507 Appeals Procedure.</div>
      <table>${cols([50, 25, 25])}${band('SUBJECT DETAILS', 3, 'T1')}${pair(['Full Name:', 'subName'], ['ID / Licence No.:', 'subId'], ['Date of Record:', 'recDate', 1])}${pair(['Role / Position:', 'subRole'], ['Department:', 'subDept'], ['Incident Date:', 'incDate', 1])}</table>
      <table>${band('NATURE OF INFRINGEMENT', 1, 'T2')}<tr><th>Category of Infringement:</th></tr><tr><td class="ap-tick">${tick('infCat', has, [['sop', 'Breach of SOP / Procedure'], ['caat', 'Violation of CAAT Regulation'], ['unsafe', 'Unsafe Act'], ['misconduct', 'Misconduct'], ['negligence', 'Negligence'], ['insub', 'Insubordination'], ['dishonesty', 'Dishonesty / Falsification'], ['other', 'Other:']])}${line('')}</td></tr>${pair(['Reference (Regulation / SOP / Policy):', 'infRef'])}
        ${band('DESCRIPTION OF INCIDENT / INFRINGEMENT', 1)}<tr><th class="ap-ask">Provide a factual and chronological account of the incident or behaviour:</th></tr><tr>${cell('account', d.account, ' class="ap-long"')}</tr>${band('EVIDENCE / WITNESSES', 1)}<tr><td></td></tr></table>
      <table>${cols([25, 25, 25, 25])}${band('DISCIPLINARY ACTION IMPOSED', 4, 'T3')}<tr><th colspan="4">Action Level:</th></tr><tr><td colspan="4" class="ap-tick">${tick('actLevel', v => d.actLevel === v, [['verbal', 'Verbal Warning'], ['written', 'Written Warning'], ['suspend', `Suspension (specify days): <u data-k="suspendDays">${esc(d.suspendDays)}</u>`], ['terminate', 'Termination / Expulsion'], ['training', 'Additional Training Required'], ['licence', 'Licence Suspension Request to CAAT'], ['other', 'Other:']])}${line('')}</td></tr>
        ${pair(['Effective Date:', 'effDate', 1], ['Duration (if applicable):', 'duration'], ['Right of Appeal Deadline:', 'appealBy', 1], ['Reviewed by:', 'reviewBy'])}<tr><th colspan="4">Remarks / Special Conditions:</th></tr><tr>${cell('remark', d.remark, ' colspan="4" class="ap-remark"')}</tr></table>
      <table>${band('ACKNOWLEDGEMENT BY SUBJECT', 1)}<tr><td class="da-ack">I acknowledge that I have been informed of the infringement and the disciplinary action imposed. I understand that I have the right to appeal this decision within fourteen (14) calendar days by submitting a completed Appeal Form (AD/APF/301-A) to the Administration Office.</td></tr></table>
      <table class="ap-sign">${cols([33.3, 33.3, 33.4])}<tr><th>Subject Signature:<div data-k="subSign">${img(d.subSign)}</div></th><th>Issued by (Manager):<div data-k="mgrName">${esc(d.mgrName)}</div></th><th>Date:<div data-k="mgrDate">${esc(day(d.mgrDate))}</div></th></tr></table>
      ${more('ADDITIONAL', [['Subject is', 'subType', {student: 'Student', staff: 'Staff / instructor'}[d.subType]], ['Infringement: other', 'infOther', has('other') && d.infOther], ['Action: other', 'actOther', d.actLevel === 'other' && d.actOther], ['Issuing manager signature', 'mgrSign', d.mgrSign]])}
      ${more('APPROVAL', [['Chairman (HT) name', 'htName', d.htName], ['Date', 'htDate', day(d.htDate)], ['Decision / comment', 'htComment', d.htComment], ['Chairman signature', 'htSign', d.htSign], ['Accountable Manager name', 'acmName', d.acmName], ['Date endorsed', 'acmDate', day(d.acmDate)], ['Comment', 'acmComment', d.acmComment], ['Accountable Manager signature', 'acmSign', d.acmSign]])}
      <p class="mp-foot">D-0507 Flight Training Co., Ltd. | DISCIPLINARY ACTION FORM | ${esc(meta.control)} EFF: ${esc(meta.eff)} | Controlled Copy — Uncontrolled when printed</p></article>`;
  }
  /* shared parts of the one-page forms below */
  const sheet = d => ({
    cols: w => `<colgroup>${w.map(x => `<col style="width:${x}%">`).join('')}</colgroup>`,
    band: (t, n, sec) => `<tr class="da-band"${sec ? ` data-sec="${sec}"` : ''}><td colspan="${n}">${t}</td></tr>`,
    img: v => /^data:image\/(png|jpeg|webp);base64,[\w+/=]+$/.test(v || '') ? `<img alt="Signature" src="${v}">` : '',
    tick: (k, list) => list.map(([v, label]) => `<span data-k="${k}-${v}">${box1(Array.isArray(d[k]) ? d[k].includes(v) : d[k] === v)} ${label}</span>`).join(''),
    /* [label, key, column span, 'd' = date] */
    pair: (...f) => `<tr>${f.map(x => `<th colspan="${x[2] || 1}">${x[0]}</th>`).join('')}</tr><tr>${f.map(x => `<td colspan="${x[2] || 1}" data-k="${x[1]}"${x[3] === 'long' ? ' class="ap-long"' : x[3] === 'text' ? ' class="ap-remark"' : ''}>${esc(x[3] === 'd' ? day(d[x[1]]) : d[x[1]])}</td>`).join('')}</tr>`
  });
  function revision(d, c, meta) {
    const {cols, band, img, tick, pair} = sheet(d), more = [['Reviewer comment', 'qmComment'], ['Approver comment', 'acmComment']].filter(x => d[x[1]]);
    const sign = (t, name, date, sig) => `<th>${t}<div data-k="${sig}">${img(d[sig])}</div><p data-k="${name}">${esc(d[name])}</p><p data-k="${date}">${d[date] ? 'Date: ' + esc(day(d[date])) : ''}</p></th>`;
    return `<article class="mp-page mp-apf mp-daf mp-drf"><header><div><b>D-0507 Flight Training Co., Ltd.</b><br>Approved Training Organisation (ATO)</div><div>${esc(meta.control)} &nbsp; EFF: ${esc(meta.eff)}<br><i>Compliance Monitoring (QA) · D-0507 ATO</i></div></header>
      <h3>DOCUMENT REVISION FORM</h3><p class="ap-sub">Request, document, and approve changes to controlled documents</p>
      <table>${cols([20, 20, 36, 24])}${band('REQUEST DETAILS', 4, 'T1')}<tr><th>Request No.:</th><th>Date:</th><th>Requested by:</th><th>Department:</th></tr><tr class="dr-req"><td data-k="reqNo">${esc(d.reqNo)}</td><td data-k="reqDate">${esc(day(d.reqDate))}</td><td><div data-k="reqSign">${img(d.reqSign)}</div><span data-k="reqBy">${esc(d.reqBy)}</span></td><td data-k="reqDept">${esc(d.reqDept)}</td></tr></table>
      <table>${cols([34, 33, 33])}${band('DOCUMENT INFORMATION', 3, 'T2')}${pair(['Document Title:', 'docTitle'], ['Document Code:', 'docCode'], ['Current Issue / Rev.:', 'curRev'])}<tr><th>Section / Page Affected:</th><th colspan="2">Type of Change:</th></tr><tr><td data-k="sectionAff">${esc(d.sectionAff)}</td><td colspan="2" class="ap-tick">${tick('changeType', [['minor', 'Minor Correction'], ['major', 'Major Revision'], ['new', 'New Section'], ['delete', 'Delete Section'], ['regulatory', 'Regulatory Update']])}</td></tr></table>
      <table>${band('PROPOSED CHANGE', 2)}${pair(['CURRENT TEXT / CONTENT', 'curText', 1, 'long'], ['PROPOSED TEXT / CONTENT', 'newText', 1, 'long'])}</table>
      <table>${band('REASON FOR CHANGE', 1, 'T3')}<tr><td class="ap-tick">${tick('reason', [['regulatory', 'Regulatory requirement'], ['operational', 'Operational need'], ['error', 'Error correction'], ['practice', 'Best practice update'], ['directive', 'CAAT directive']])}</td></tr>${pair(['Additional explanation:', 'explain', 1, 'text'])}</table>
      <table class="ap-sign">${cols([33.3, 33.3, 33.4])}${band('REVIEW &amp; APPROVAL', 3)}<tr>${sign('Reviewed by (QM):', 'qmName', 'qmDate', 'qmSign')}${sign('Approved by:', 'approvedBy', 'acmDate', 'acmSign')}<th>Effective Date:<div data-k="newEff">${esc(day(d.newEff))}</div></th></tr></table>
      ${more.length ? `<h5>APPROVAL</h5>${more.map(x => `<p class="mp-add"><b>${x[0]}</b> <span data-k="${x[1]}">${esc(d[x[1]])}</span></p>`).join('')}` : ''}
      <p class="mp-foot">D-0507 Flight Training Co., Ltd. | DOCUMENT REVISION FORM | ${esc(meta.control)} EFF: ${esc(meta.eff)} | Controlled Copy — Uncontrolled when printed</p></article>`;
  }
  /* Document Verification Log: same order as tools/build_dvl.py (D-0507-DVL-001.docx, ISSUE 01 / REVISION 00) */
  const DVL_CHECKS = ['Source: obtained from the issuer or an authorised distributor', 'Identification: title, document number, edition and date are clear', 'Currency: confirmed as the latest edition against the issuer\'s list', 'Applicability: relevant to D-0507 operations, aircraft and approvals', 'Consistency: no conflict with Thai regulations or D-0507 manuals', 'Completeness: all pages are present and legible, and the file opens', 'Right of use: licence or copyright permits the intended use', 'Obsolete copies: the previous edition is withdrawn or marked obsolete'];
  function verification(d, c, meta) {
    const {cols, band, img, tick, pair} = sheet(d), w = cols([32.6, 33.7, 33.7]), files = Array.isArray(d.attachments) ? d.attachments : [];
    return `<article class="mp-page mp-apf mp-daf mp-dvl"><header><div><b>D-0507 Flight Training Co., Ltd.</b><br>Approved Training Organisation (ATO)</div><div>${esc(meta.control)} &nbsp; EFF: ${esc(meta.eff)}<br>ISSUE NO. ${esc(meta.issue)}/REVISION NO. ${esc(meta.rev)}<br>Compliance Monitoring (QA)<br>Ref: OMM 5.2.5, 5.2.8 · ISO 9001, 7.5.3</div></header>
      <h3>DOCUMENT VERIFICATION LOG</h3><p class="ap-sub">Verification of external documents before use in D-0507</p>
      <p class="dv-rule">One form per document. A new form is required when a new edition is issued. For a document the issuer updates on a regular cycle (e.g. AIRAC), one verification covers the source and its later updates; a new form is required only when the source, the intended use or the update arrangement changes.</p>
      <table>${w}${band('1. SUBMISSION — completed by any person who brings in the document', 3, 'T1')}<tr><th colspan="2">Reason:</th><th>Previous Log No. (if any):</th></tr><tr><td colspan="2" class="ap-tick">${tick('reason', [['new', 'New document'], ['update', 'New edition or change of a verified document']])}</td><td data-k="prevNo">${esc(d.prevNo)}</td></tr>${pair(['Submitted by:', 'subBy'], ['Department / Position:', 'subDept'], ['Date Submitted:', 'subDate', 1, 'd'])}</table>
      <table>${w}${band('2. DOCUMENT DETAILS', 3)}${pair(['Document Title:', 'docTitle', 2], ['Issuer / Publisher:', 'issuer'])}${pair(['Document No.:', 'docNo'], ['Edition / Revision:', 'edition'], ['Issue or Effective Date:', 'issDate', 1, 'd'])}<tr><th colspan="3">Document Type:</th></tr><tr><td colspan="3" class="ap-tick">${tick('docType', [['reg', 'Regulation / authority publication'], ['std', 'International standard'], ['mfr', 'Manufacturer\'s manual'], ['aero', 'Chart / AIP / aeronautical data'], ['svc', 'Service provider\'s manual'], ['book', 'Textbook / training material'], ['other', 'Other']])}</td></tr>
        <tr><th colspan="2">Source (link or where obtained):</th><th>Format:</th></tr><tr><td colspan="2" data-k="source">${esc(d.source)}</td><td class="ap-tick">${tick('format', [['digital', 'Digital'], ['hard', 'Hard copy']])}</td></tr>${pair(['Intended Use and Users:', 'useFor', 3, 'text'])}</table>
      <table>${w}${band('3. UPDATE CONTROL', 3, 'T2')}<tr><th colspan="3">Update Arrangement:</th></tr><tr><td colspan="3" class="ap-tick">${tick('updMode', [['fixed', 'Fixed edition — verify again when a new edition is issued'], ['cycle', 'Regular cycle — this verification covers later updates']])}</td></tr><tr><th>Update Cycle:</th><th>Position Responsible for Updates:</th><th>Submitter Signature:</th></tr><tr class="dv-sig"><td data-k="cycle">${esc(d.cycle)}</td><td data-k="updBy">${esc(d.updBy)}</td><td data-k="subSign">${img(d.subSign)}</td></tr>${pair(['How the current version is checked:', 'updHow', 3, 'text'])}</table>
      <table class="dv-chk">${cols([73, 9, 9, 9])}${band('4. VERIFICATION — completed by the Compliance Monitoring Manager (CMM)', 4, 'T3')}<tr><th>Check</th><th class="c">Yes</th><th class="c">No</th><th class="c">N/A</th></tr>${DVL_CHECKS.map((x, i) => `<tr><td>${i + 1}. &nbsp;${esc(x)}</td>${['yes', 'no', 'na'].map(v => `<td class="c" data-k="c${i + 1}-${v}">${box1(d['c' + (i + 1)] === v)}</td>`).join('')}</tr>`).join('')}</table>
      <table>${w}<tr><th colspan="2">Effect on D-0507 Manuals:</th><th>DRF / MoC No.:</th></tr><tr><td colspan="2" class="ap-tick">${tick('effect', [['none', 'None'], ['drf', 'Manual revision required (DRF)'], ['moc', 'Management of change required (MoC)']])}</td><td data-k="refNo">${esc(d.refNo)}</td></tr><tr><th colspan="2">Decision:</th><th>Copy Status:</th></tr><tr><td colspan="2" class="ap-tick">${tick('decision', [['accept', 'Accepted'], ['cond', 'Accepted with conditions'], ['reject', 'Not accepted']])}</td><td class="ap-tick">${tick('status', [['controlled', 'Controlled'], ['reference', 'Reference only']])}</td></tr>
        ${pair(['Conditions / Remarks:', 'remark', 3, 'text'])}${pair(['Storage Location:', 'storage'], ['Distributed to:', 'distTo'], ['Approved for Use from:', 'useFrom', 1, 'd'])}<tr><th>Verified by (CMM):</th><th>CMM Signature:</th><th>Date Verified:</th></tr><tr class="dv-sig"><td data-k="cmmName">${esc(d.cmmName)}</td><td data-k="cmmSign">${img(d.cmmSign)}</td><td data-k="cmmDate">${esc(day(d.cmmDate))}</td></tr></table>
      ${files.length ? `<h5>ADDITIONAL</h5><p class="mp-add" data-k="attachments"><b>Document file or link</b>\n${files.map((x, i) => `${esc(x.no || i + 1)}. ${esc(x.name || x.url)}`).join('\n')}</p>` : ''}
      <p class="mp-foot">D-0507 Flight Training Co., Ltd. | DOCUMENT VERIFICATION LOG | ${esc(meta.control)} EFF: ${esc(meta.eff)} | Controlled Copy — Uncontrolled when printed</p></article>`;
  }
  const PAPERS = {
    DRF: {html: revision, key: 'd0507.drf-paper', name: ['ใบขอแก้ไขเอกสาร', 'Revision form'], mine: ['ใบขอแก้ไขของคุณ', 'Your revision form']},
    DVL: {html: verification, key: 'd0507.dvl-paper', name: ['ใบทวนสอบเอกสาร', 'Verification log'], mine: ['ใบทวนสอบเอกสารของคุณ', 'Your verification log']},
    DAF: {html: discipline, key: 'd0507.daf-paper', name: ['แบบบันทึกทางวินัย', 'Disciplinary form'], mine: ['แบบบันทึกทางวินัย', 'Disciplinary form']},
    ASF: {html: solo, key: 'd0507.asf-paper', name: ['ใบอนุญาตบินเดี่ยว', 'Solo flight form'], mine: ['ใบอนุญาตบินเดี่ยวของคุณ', 'Your solo flight form']},
    MRF: {html: paper, key: 'd0507.mrf-paper', name: ['ใบเบิก', 'Claim form'], mine: ['ใบเบิกของคุณ', 'Your claim form']},
    APF: {html: appeal, key: 'd0507.apf-paper', name: ['ใบอุทธรณ์', 'Appeal form'], mine: ['ใบอุทธรณ์ของคุณ', 'Your appeal form']}
  }, P = () => PAPERS[last.def.code];

  let main, box, form, last, tab, frame, timer, before = new Map();
  const wide = matchMedia('(min-width:1000px)'), t = (th, en) => window.D0507.lang === 'en' ? en : th;
  const closed = () => { try { return localStorage.getItem(P().key) === 'closed'; } catch { return false; } };
  const live = () => !!last && last.isCurrent() && !!form?.querySelector('.fk-tabbar');
  function place() {   // the column only keeps the room; the box itself is fixed to the screen
    if (box.hidden) return;
    const a = box.getBoundingClientRect(), inner = box.firstElementChild;
    if (inner) { inner.style.left = a.left + 'px'; inner.style.width = a.width + 'px'; const bar = document.querySelector('.topbar'); if (bar) inner.style.top = Math.max(76, bar.getBoundingClientRect().bottom + 12) + 'px'; }
  }
  function build() {
    main = document.getElementById('mainw'); form = document.getElementById('form'); box = document.createElement('aside');
    box.id = 'mpaper'; box.hidden = true; box.setAttribute('aria-label', t('ตัวอย่าง' + P().name[0], P().name[1] + ' preview')); main.append(box);
    new MutationObserver(draw).observe(form, {childList: true});   // signed out, sent, another account: the form goes and so does the paper
    new ResizeObserver(place).observe(main); addEventListener('resize', draw); wide.addEventListener('change', draw);
  }
  function draw() {
    cancelAnimationFrame(frame); frame = requestAnimationFrame(() => {
      const show = wide.matches && live(), off = !!last && closed();
      if (box.hidden === show || main.classList.contains('paper-off') !== (show && off)) { box.hidden = !show; main.classList.toggle('withpaper', show); main.classList.toggle('paper-off', show && off); box.replaceChildren(); }
      if (!show) { box.replaceChildren(); before.clear(); return; }
      if (!box.firstElementChild) frameBox(off);
      place(); if (off) return;
      const host = box.querySelector('.mp-scroll'), first = !host.firstElementChild, D = last.def;
      host.innerHTML = P().html(last.visibleData ? last.visibleData() : last.data, last.computed(), {control: D.control, issue: D.issue, rev: D.rev, eff: D.eff, doc: D.doc});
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
    const set = v => { try { v ? localStorage.setItem(P().key, 'closed') : localStorage.removeItem(P().key); } catch { /* private window */ } box.replaceChildren(); main.classList.toggle('paper-off', v); draw(); };
    if (off) { box.innerHTML = `<button type="button" class="mp-open" aria-expanded="false"><span aria-hidden="true">«</span><span>${t('ดู' + P().name[0], 'Show the form')}</span></button>`; box.firstElementChild.onclick = () => { closing(false); }; }
    else {
      box.innerHTML = `<div class="mp-box"><div class="mp-head"><b>${t(...P().mine)}</b><span>${t('ตัวอย่าง · เปลี่ยนตามที่กรอก', 'Preview · follows what you type')}</span><button type="button" data-big>${t('ขยาย', 'Enlarge')}</button><button type="button" data-hide aria-label="${t('ซ่อน' + P().name[0], 'Hide the form')}">»</button></div><div class="mp-scroll" tabindex="0" role="region" aria-label="${t(...P().name)}"></div></div>`;
      box.querySelector('[data-hide]').onclick = () => closing(true); box.querySelector('[data-big]').onclick = big;
    }
    function closing(v) { set(v); requestAnimationFrame(() => requestAnimationFrame(() => box.querySelector(v ? '.mp-open' : '[data-hide]')?.focus())); }
  }
  function big() {
    const dlg = document.createElement('dialog'); dlg.className = 'mp-dialog'; dlg.setAttribute('aria-label', t(...P().name));
    dlg.innerHTML = `<div class="mp-head"><b>${t(...P().mine)}</b><span>${t('ตัวอย่างก่อนส่ง', 'Preview before sending')}</span><button type="button" autofocus>${t('ปิด', 'Close')}</button></div><div class="mp-scroll"></div>`;
    dlg.lastElementChild.innerHTML = box.querySelector('.mp-scroll').innerHTML; dlg.querySelector('button').onclick = () => dlg.close(); dlg.onclick = e => { if (e.target === dlg) dlg.close(); };
    dlg.onclose = () => { dlg.remove(); box.querySelector('[data-big]')?.focus(); }; document.body.append(dlg); dlg.showModal();
  }
  window.D0507MrfPaper = {paint(fk) { if (!PAPERS[fk.def.code]) return; last = fk; if (!box) build(); draw(); }, html: paper};
})();
