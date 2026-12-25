/* การเงิน — แท็บในหน้างานของฉัน สำหรับ FA และผู้ดูแลระบบ
   ยอดรวมมาจากค่าที่คำนวณไว้ในใบเบิก (MRF) เสมอ · รายวันคิดด้วยสูตรเดียวกับใบเบิก (FormKit.fns.mrfMission)
   ส่วนที่แยกเป็นวันไม่ได้หรือไม่ตรงกับยอดในใบ แสดงเป็น "ไม่ระบุวัน" ไม่เดาวันให้ */
(() => {
  const ACTS = [['rc', 'ใบเสร็จ', 'Receipts'], ['flt', 'ค่าทำการบิน', 'Flight pay'], ['alw', 'เบี้ยเลี้ยง', 'Allowance'], ['trv', 'ค่าเดินทาง', 'Travel'],
    ['gnd', 'ภาคพื้น / SIM', 'Ground / SIM'], ['day', 'ค่าแรงรายวัน', 'Daily wage'], ['acc', 'ที่พัก', 'Accommodation'], ['pd', 'Per diem', 'Per diem'],
    ['oth', 'อื่น ๆ', 'Other']];
  const BOXES = [['review', 'ยังไม่ได้ตรวจ', 'To check'], ['ok', 'ตรวจแล้ว', 'Checked'], ['claimed', 'ส่งเบิกแล้ว', 'In a claim'], ['posted', 'ลงบัญชีแล้ว', 'Posted'],
    ['returned', 'ส่งกลับให้แก้', 'Returned'], ['draft', 'ผู้เบิกยังไม่ส่งตรวจ', 'Not sent yet']];
  /* colours stay with the group whatever is filtered; estimate is told apart by its stripes, not by colour alone */
  const GROUPS = [['pay', 'ค่าบิน ภาคพื้น ค่าแรง', 'Flight, ground and wages', ['flt', 'gnd', 'day']], ['live', 'เบี้ยเลี้ยง เดินทาง ที่พัก Per diem', 'Allowance, travel, stay, per diem', ['alw', 'trv', 'acc', 'pd']],
    ['rcpt', 'ใบเสร็จและอื่น ๆ', 'Receipts and other', ['rc', 'oth']], ['est', 'ประมาณการ', 'Estimate', []]];
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
  const money = v => r2(v).toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
  const hours = v => { const m = /^(\d+):([0-5]?\d)$/.exec(String(v ?? '').trim()); return m ? +m[1] + +m[2] / 60 : Number(String(v ?? '').replace(/,/g, '')) || 0; };
  const monthName = m => m ? MON[+m.slice(5) - 1] + ' ' + m.slice(0, 4) : '—';
  const dayName = d => d.slice(8) + ' ' + monthName(d.slice(0, 7));
  function claimMonth(v) {
    const s = String(v || '').trim().toUpperCase(); let m;
    if ((m = /^([A-Z]{3})[A-Z]*\s+(\d{4})$/.exec(s)) && MON.includes(m[1])) return m[2] + '-' + String(MON.indexOf(m[1]) + 1).padStart(2, '0');
    if ((m = /^(\d{1,2})\/(\d{4})$/.exec(s)) && m[1] >= 1 && m[1] <= 12) return m[2] + '-' + m[1].padStart(2, '0');
    return /^\d{4}-\d{2}$/.test(s) ? s : '';
  }

  /* the claim formula lives in formkit.js: fetched when the tab is opened, not on every visit to the home page */
  let kit;
  const formula = () => window.FormKit ? Promise.resolve() : kit ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = (window.BASE || './') + 'assets/formkit.js?v=' + (document.querySelector('meta[name="d0507-build"]')?.content || '');
    s.onload = ok; s.onerror = () => { kit = null; s.remove(); no(Error('formkit.js')); }; document.head.append(s);
  });

  /* one claim → amounts by activity and day; every activity adds up to the amount stored in the claim */
  function claimItems(claim, receipts) {
    const d = claim.data || {}, c = claim.computed || {}, out = [], rows = (Array.isArray(d.sheet) ? d.sheet : []).filter(r => r && isDay(r.date));
    const put = (act, total, days) => {
      total = r2(total);
      const list = Object.entries(days || {}).filter(x => r2(x[1])), rest = r2(total - list.reduce((a, x) => a + r2(x[1]), 0));
      if (!list.length || rest < -0.05) { if (total) out.push({act, day: '', amount: total}); return; }
      list.forEach(([day, v], i) => out.push({act, day, amount: r2(r2(v) + (Math.abs(rest) <= 0.05 && i === list.length - 1 ? rest : 0))}));
      if (rest > 0.05) out.push({act, day: '', amount: rest});
    };
    const by = {flt: {}, alw: {}, day: {}, trv: {}, gnd: {}, pd: {}}, fn = window.FormKit?.fns?.mrfMission;
    if (fn && rows.length) {
      const travel = (/^Travel paid: (.+)$/m.exec(c.misNote || '') || ['', ''])[1].split(', ').map(x => x.slice(0, 2));
      for (const day of new Set(rows.map(r => r.date))) {
        const one = fn({...d, sheet: rows.filter(r => r.date === day), trvRet: false});
        by.flt[day] = one.fltPay; by.alw[day] = one.mAlw; by.day[day] = one.mDay;
        by.trv[day] = one.mTrv * travel.filter(x => x === day.slice(8)).length;
      }
    }
    rows.forEach(r => {
      by.gnd[r.date] = (by.gnd[r.date] || 0) + hours(r.gnd) * (Number(d.gndRate) || 0);
      by.pd[r.date] = (by.pd[r.date] || 0) + (Number(r.pd) || 0) * (Number(d.perDiemRate) || 0);
    });
    put('flt', c.fltPay, by.flt); put('alw', c.mAlw, by.alw); put('trv', c.mTrv, by.trv); put('day', c.mDay, by.day);
    put('gnd', c.gndPay, by.gnd); put('pd', c.perDiemTotal, by.pd); put('acc', c.accomTotal);
    receipts.forEach(r => out.push({act: 'rc', day: isDay(r.date) ? r.date : '', amount: r2(r.amount), passed: true}));
    const rest = r2(Number(c.totalIncome || 0) - out.reduce((a, x) => a + x.amount, 0));
    if (rest) out.push({act: 'oth', day: '', amount: rest});
    return out;
  }

  /* ประมาณการของคนที่ยังไม่ส่งใบเบิก: ผลดึง Flight Log (mrfPull) → ใบเบิกจำลองที่คิดด้วยสูตรเดียวกับใบจริง ไม่บันทึกที่ใด
     Flight Log ไม่มีงานภาคพื้น จึงประมาณได้เฉพาะเที่ยวบิน */
  function estimate(x) {
    const R = x.rates || {}, M = x.misCfg || null, n = v => Number(v) || 0;
    const data = {sheet: x.sheet || [], misCfg: M, trvRet: !!M?.trvReturn, fltRate: M ? '' : n(R.flt), gndRate: 0, perDiemRate: R.perDiem ? n(R.perDiemRate) : 0};
    const c = {...window.FormKit.fns.mrfMission(data), gndPay: 0, perDiemTotal: r2(n(x.perDiemDays) * data.perDiemRate), accomTotal: r2(n(x.nights) * n(R.accom))};
    c.totalIncome = r2(n(c.misTot) + c.perDiemTotal + c.accomTotal);
    return {items: claimItems({data, computed: c}, []), total: c.totalIncome};
  }

  function mount(app, host) {
    const esc = app.esc, label = (th, en) => app.lang === 'en' ? en : th, uid = app.user.uid, now = app.workspace.model.businessDate();
    let every = [], items = [], receipts = [], names = new Map(), rated = [], live = [], run = 0, dead = false, estOn = false, estBusy = false;
    const est = new Map();   // 'uid|month' → {items, total, flights, days, notes} or {error}
    let act = '', view = 'act', box = 'review', all = false;
    host.innerHTML = `<div class="fin">
      <div class="fin-bar">
        <label>${label('ช่วงเวลา', 'Period')}<select data-f="period"></select></label>
        <label data-range hidden>${label('ตั้งแต่', 'From')}<input type="date" data-f="from"></label>
        <label data-range hidden>${label('ถึง', 'To')}<input type="date" data-f="to"></label>
        <label>${label('คน', 'Person')}<select data-f="who"></select></label>
        <button type="button" class="big sec" data-est aria-pressed="false">${label('ประมาณการจาก Flight Log', 'Estimate from the Flight Log')}</button>
        <button type="button" class="big sec" data-reload>${label('โหลดใหม่', 'Reload')}</button>
      </div>
      <p class="fin-msg" role="status" data-msg>${label('กำลังโหลด…', 'Loading…')}</p>
      <div data-body hidden>
        <nav class="fin-todo" aria-label="${label('งานการเงินที่ค้าง', 'Finance work waiting')}"></nav>
        <div class="home-stats fin-stats" role="group" aria-label="${label('ยอดแยกตามกิจกรรม', 'Totals by activity')}"></div>
        <div data-notes></div><div data-estimate role="status"></div>
        <div class="fin-charts" role="group" aria-label="${label('กราฟภาพรวม', 'Overview charts')}"></div>
        <div class="fin-cols">
          <section aria-labelledby="fin-split"><h2 id="fin-split"></h2>
            <div class="inbox-tabs" role="group" aria-label="${label('แยกยอดตาม', 'Split by')}">${[['act', 'รายกิจกรรม', 'By activity'], ['day', 'รายวัน', 'By day'], ['who', 'รายคน', 'By person']]
              .map(([k, th, en]) => `<button type="button" data-view="${k}">${label(th, en)}</button>`).join('')}</div>
            <div data-split></div></section>
          <section aria-labelledby="fin-rc"><h2 id="fin-rc">${label('ใบเสร็จ', 'Receipts')}</h2>
            <div class="fin-boxes" role="group" aria-label="${label('สถานะใบเสร็จ', 'Receipt status')}"></div>
            <div data-receipts></div></section>
        </div>
      </div></div>`;
    const $ = s => host.querySelector(s), f = k => $(`[data-f=${k}]`), name = id => names.get(id) || label('ไม่ทราบชื่อ', 'Unknown');
    f('from').value = now.slice(0, 8) + '01'; f('to').value = now;

    async function load() {
      const mine = ++run, db = app.db; est.clear();
      $('[data-msg]').hidden = false; $('[data-msg]').textContent = label('กำลังโหลด…', 'Loading…');
      try {
        const [claims, rc, users, rates] = await Promise.all([db.collection('submissions').where('formCode', '==', 'MRF').get(), db.collection('receipts').get(),
          db.collection('users').get(), db.collection('payRates').get(), formula()]);
        if (dead || mine !== run || uid !== app.user?.uid || !app.canPay()) return;
        const rows = q => q.docs.map(d => ({...d.data(), id: d.id})), people = rows(users);
        names = new Map(people.map(u => [u.id, u.name || u.email || u.id]));
        rated = rows(rates).map(x => x.id).filter(id => people.some(u => u.id === id && u.active !== false));
        receipts = rows(rc); every = rows(claims).filter(s => !s.test);
        live = rows(claims).filter(s => !s.test && ['complete', 'pending'].includes(s.status)).map(s => ({...s, uid: s.forUid || s.submitterUid, month: claimMonth(s.data?.period)}));
        const inClaim = new Set(live.map(s => s.id));
        live.forEach(s => { if (!names.has(s.uid)) names.set(s.uid, s.data?.empName || s.submitterName || s.uid); });
        items = live.flatMap(s => claimItems(s, receipts.filter(r => r.claimId === s.id)).map(x => ({...x, uid: s.uid, month: s.month, kind: s.status === 'complete' ? 'ok' : 'wait'})))
          .concat(receipts.filter(r => !inClaim.has(r.claimId)).map(r => ({act: 'rc', day: isDay(r.date) ? r.date : '', amount: r2(r.amount), uid: r.uid, month: r.month || '', kind: 'loose', passed: ['ok', 'claimed', 'posted'].includes(r.status)})));
      } catch (e) {
        if (dead || mine !== run) return;
        $('[data-body]').hidden = true; $('[data-msg]').textContent = label('โหลดข้อมูลการเงินไม่สำเร็จ — ', 'Could not load the finance data — ') + (e.message || e); return;
      }
      const months = [...new Set(items.map(x => x.month).concat(now.slice(0, 7)))].filter(Boolean).sort().reverse(), was = f('period').value || now.slice(0, 7), who = f('who').value;
      f('period').innerHTML = months.map(m => `<option value="${esc(m)}">${esc(monthName(m))}${m === now.slice(0, 7) ? label(' (เดือนนี้)', ' (this month)') : ''}</option>`).join('')
        + `<option value="range">${label('กำหนดช่วงวันที่…', 'Choose dates…')}</option>`;
      f('period').value = was; if (f('period').selectedIndex < 0) f('period').value = now.slice(0, 7);
      f('who').innerHTML = `<option value="">${label('ทุกคน', 'Everyone')}</option>` + [...new Set(items.map(x => x.uid).concat(rated))].sort((a, b) => name(a).localeCompare(name(b), 'th')).map(id => `<option value="${esc(id)}">${esc(name(id))}</option>`).join('');
      f('who').value = who; if (f('who').selectedIndex < 0) f('who').value = '';
      $('[data-msg]').hidden = true; $('[data-body]').hidden = false; paintTodo(); paint(); if (estOn) runEstimate();
    }

    /* คน × เดือนที่ยังไม่มีใบเบิก ในช่วงที่เลือก */
    function estMonths() {
      const p = f('period').value; if (p !== 'range') return [p];
      const a = f('from').value.slice(0, 7), b = f('to').value.slice(0, 7), out = [];
      if (a && b) for (let y = +a.slice(0, 4), m = +a.slice(5); out.length < 4; m === 12 ? (y++, m = 1) : m++) { const k = y + '-' + String(m).padStart(2, '0'); if (k > b) break; out.push(k); }
      return out;
    }
    const estWant = () => { const who = f('who').value, months = estMonths(); return months.length > 3 ? [] : months.flatMap(m => rated.filter(id => (!who || who === id) && !live.some(s => s.uid === id && s.month === m)).map(id => id + '|' + m)); };
    async function runEstimate() {
      if (estBusy) return;
      estBusy = true; const mine = run;
      const next = () => !dead && mine === run && estOn ? estWant().find(k => !est.has(k)) : undefined;
      const work = async () => { for (let k; (k = next());) {
        est.set(k, {busy: true}); paint();
        const [id, month] = k.split('|'), r = await app.gas('mrfPull', {month, forUid: id}, {timeout: 90000});
        if (dead || mine !== run) return;
        let v; try { if (!r.ok) throw Error(r.error); const x = r.result, notes = [];
          if (x.ask?.length) notes.push(label('มีชื่อสะกดคล้ายที่ยังไม่นับ: ', 'Similar names not counted: ') + x.ask.map(a => a.name + ' (' + a.n + ')').join(', '));
          const odd = (x.conflicts || []).filter(c => c.kind !== 'test').length; if (odd) notes.push(label(`Flight Log ขัดกัน ${odd} จุด`, `${odd} conflicts in the Flight Log`));
          if (x.warns?.length) notes.push(...x.warns);
          if (x.flights && !x.misCfg && !Number(x.rates?.flt)) notes.push(label('ยังไม่ตั้งอัตราค่าบิน', 'No flight rate set'));
          v = {...estimate(x), flights: x.flights || 0, days: x.days || 0, notes};
        } catch (e) { v = {error: e.message || String(e)}; }
        est.set(k, v); paint();
      } };
      await Promise.all([work(), work()]);   // two at a time: each one reads the whole Flight Log sheet
      estBusy = false;
      if (!dead && estOn && estWant().some(k => !est.has(k))) runEstimate();   // also after a reload in the middle
    }

    const sum = l => r2(l.reduce((a, x) => a + Number(x.amount || 0), 0));
    function group(list, key) { const m = new Map(); list.forEach(x => { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return [...m]; }
    const actName = k => { const a = ACTS.find(x => x[0] === k); return label(a[1], a[2]); };

    /* งานที่ค้าง นับทุกเดือนเสมอ ไม่ขึ้นกับช่วงเวลาหรือคนที่เลือก */
    function paintTodo() {
      const rc = s => receipts.filter(r => r.status === s), claim = step => every.filter(s => s.status === 'pending' && (step === 3) === (s.step > 2 || s.assignTo === 'ACM')), due = l => l.reduce((a, s) => a + (Number(s.computed?.afterTax) || 0), 0);
      const done = new Set(every.filter(s => s.status === 'complete').map(s => s.id)), post = rc('claimed').filter(r => done.has(r.claimId)), noRate = [...new Set(live.map(s => s.uid))].filter(id => !rated.includes(id));
      const card = (href, l, title, note) => `<a href="/d0507-companion/${href}"${l.length ? ' class="due"' : ''}><span>${title}</span><b>${l.length}</b><em>${note}</em></a>`;
      $('.fin-todo').innerHTML = card('receipts/?tab=review', rc('review'), label('ใบเสร็จรอตรวจ', 'Receipts to check'), money(sum(rc('review'))) + label(' บาท', ' baht'))
        + card('receipts/?tab=summary', claim(2), label('ใบเบิกรอ FA อนุมัติ', 'Claims waiting for FA'), label('รับสุทธิ ', 'net ') + money(due(claim(2))))
        + (!claim(3).length ? '' : card('receipts/?tab=summary&s=wait', claim(3), label('ใบเบิกรอ ACM อนุมัติ', 'Claims waiting for ACM'), label('รับสุทธิ ', 'net ') + money(due(claim(3)))))
        + card('receipts/?tab=fa', post, label('รอลง FlowAccount', 'To post to FlowAccount'), money(sum(post)) + label(' บาท', ' baht'))
        + card('receipts/?tab=review&s=returned', rc('returned'), label('ใบเสร็จรอผู้เบิกแก้', 'Receipts sent back'), money(sum(rc('returned'))) + label(' บาท', ' baht'))
        + card('admin/setup/#pay', noRate, label('ผู้เบิกที่ยังไม่ตั้งค่าตอบแทน', 'Claimants without pay rates'), noRate.length ? noRate.slice(0, 2).map(name).map(esc).join(', ') + (noRate.length > 2 ? ' …' : '') : label('ครบแล้ว', 'all set'));
    }
    function paint() {
      const period = f('period').value, range = period === 'range', who = f('who').value, from = f('from').value, to = f('to').value;
      host.querySelectorAll('[data-range]').forEach(x => x.hidden = !range);
      const person = x => !who || x.uid === who, inDays = d => isDay(d) && (!from || d >= from) && (!to || d <= to);
      const mine = items.filter(person), shown = mine.filter(x => range ? inDays(x.day) : x.month === period), notes = [];
      const guess = !estOn ? [] : estWant().flatMap(k => { const [id, month] = k.split('|'); return (est.get(k)?.items || []).map(x => ({...x, uid: id, month, kind: 'est'})); }).filter(x => !range || inDays(x.day));
      const plus = l => sum(l) ? `<br><span class="est">+ ${label('ประมาณการ', 'estimate')} ${money(sum(l))}</span>` : '';
      const part = k => shown.filter(x => x.kind === k), rc = shown.filter(x => x.act === 'rc');
      if (act && !shown.concat(guess).some(x => x.act === act)) act = '';
      const tile = (k, title, v, note) => `<button type="button" data-act="${k}" aria-pressed="${act === k}"><span>${title}</span><b>${money(v)}</b><em>${note}</em></button>`;
      $('.fin-stats').innerHTML = tile('', label('รวมก่อนหักภาษี', 'Total before tax'), sum(shown),
          `${label('อนุมัติแล้ว', 'Approved')} ${money(sum(part('ok')))}<br>${label('รออนุมัติ', 'Awaiting approval')} ${money(sum(part('wait')))}<br>${label('ใบเสร็จยังไม่เข้าใบเบิก', 'Receipts not claimed')} ${money(sum(part('loose')))}${plus(guess)}`)
        + ACTS.filter(([k]) => ['rc', 'flt', 'alw'].includes(k) || shown.concat(guess).some(x => x.act === k)).map(([k]) => { const l = shown.filter(x => x.act === k);
          return tile(k, actName(k), sum(l), k === 'rc' ? `${rc.length} ${label('ใบ · ยังไม่ผ่านตรวจ', 'receipts · not checked')} ${money(sum(rc.filter(x => !x.passed)))}` : l.length ? new Set(l.map(x => x.uid)).size + ' ' + label('คน', 'people') + plus(guess.filter(x => x.act === k)) : '—' + plus(guess.filter(x => x.act === k))); }).join('');
      if (range) {
        const months = new Set(mine.filter(x => inDays(x.day)).map(x => x.month)), left = mine.filter(x => !x.day && (months.has(x.month) || (x.month && x.month >= from.slice(0, 7) && (!to || x.month <= to.slice(0, 7)))));
        if (left.length) notes.push(label(`มีอีก ${money(sum(left))} บาทที่ใบเบิกไม่ได้ระบุวัน (เช่น ที่พัก) จึงไม่รวมในช่วงวันที่ · ดูยอดเต็มโดยเลือกเป็นเดือน`, `Another ${money(sum(left))} baht has no day in the claims (such as accommodation) and is left out · choose a month for the full amount`));
        if (from && to && from > to) notes.push(label('วันที่เริ่มอยู่หลังวันที่สิ้นสุด', 'The start date is after the end date'));
      } else {
        const has = new Set(live.filter(s => s.month === period).map(s => s.uid)), none = rated.filter(id => !has.has(id) && (!who || who === id));
        if (none.length) notes.push(label('ยังไม่ส่งใบเบิกเดือนนี้ ค่าบินและเบี้ยเลี้ยงจึงยังไม่รวม: ', 'No claim yet for this month, so flight pay and allowance are not included: ') + none.map(name).join(', '));
        const twice = group(live.filter(s => s.month === period && person(s)), s => s.uid).filter(x => x[1].length > 1);
        if (twice.length) notes.push(label('มีใบเบิกมากกว่าหนึ่งใบในเดือนนี้ ยอดนับทุกใบ: ', 'More than one claim this month, all counted: ') + twice.map(x => name(x[0])).join(', '));
      }
      const undated = live.filter(s => !s.month && person(s)).length;
      if (undated) notes.push(label(`มีใบเบิก ${undated} ใบที่ไม่ระบุเดือน ไม่อยู่ในยอดรายเดือน`, `${undated} claims have no month and are not in the monthly totals`));
      $('[data-notes]').innerHTML = notes.map(n => `<p class="fin-note">${esc(n)}</p>`).join('');
      paintEstimate(sum(shown), guess, range);
      const allGuess = !estOn ? [] : estWant().flatMap(k => { const [id, month] = k.split('|'); return (est.get(k)?.items || []).map(x => ({...x, uid: id, month, kind: 'est'})); });
      const only = l => act ? l.filter(x => x.act === act) : l;
      paintCharts(only(mine.concat(allGuess)), only(shown.concat(guess)), period, from, to);
      const both = shown.concat(guess); paintSplit(act ? both.filter(x => x.act === act) : both);
      paintReceipts(receipts.filter(r => person(r) && (range ? inDays(r.date) : r.month === period)), who);
    }

    function paintEstimate(real, guess, range) {
      const b = $('[data-est]'); b.setAttribute('aria-pressed', String(estOn)); b.textContent = estOn ? label('ซ่อนประมาณการ', 'Hide the estimate') : label('ประมาณการจาก Flight Log', 'Estimate from the Flight Log');
      if (!estOn) { $('[data-estimate]').innerHTML = ''; return; }
      if (estMonths().length > 3) { $('[data-estimate]').innerHTML = `<p class="fin-note">${label('ประมาณการได้ครั้งละไม่เกิน 3 เดือน', 'The estimate covers up to 3 months at a time')}</p>`; return; }
      const want = estWant(), got = want.map(k => est.get(k)), left = got.filter(v => !v || v.busy).length, bad = got.filter(v => v?.error).length, many = estMonths().length > 1;
      $('[data-estimate]').innerHTML = `<section class="fin-est"><p><span>${label('ยอดจริง', 'Actual')} <b>${money(real)}</b></span><span>+ ${label('ประมาณการ', 'Estimate')} <b>${money(sum(guess))}</b></span><span>= ${label('คาดว่ารวม', 'Expected total')} <b>${money(real + sum(guess))}</b></span></p>
        ${want.length ? `<details${bad ? ' open' : ''}><summary>${left ? label(`กำลังอ่าน Flight Log… เหลือ ${left} คน`, `Reading the Flight Log… ${left} left`) : label(`ประมาณการ ${want.length - bad} คน`, `Estimated for ${want.length - bad} people`) + (bad ? label(` · อ่านไม่ได้ ${bad} คน ยอดนี้จึงยังไม่ครบ`, ` · ${bad} could not be read, so this is incomplete`) : '')}</summary>
          <ul>${want.map((k, i) => { const v = got[i], [id, m] = k.split('|'); return `<li><span><b>${esc(name(id))}</b>${many ? ' · ' + esc(monthName(m)) : ''}${!v || v.busy ? '' : v.error ? `<em class="late">${label('อ่านไม่ได้ — ', 'Could not read — ')}${esc(v.error)}</em>` : ` · ${v.flights} ${label('เที่ยว', 'flights')} · ${v.days} ${label('วัน', 'days')}${v.notes.map(n => `<em>${esc(n)}</em>`).join('')}`}</span><b>${!v || v.busy ? '…' : v.error ? '—' : money(v.total)}</b></li>`; }).join('')}</ul></details>
          <p class="fin-hint">${label('คิดจากเที่ยวบินที่ลง Flight Log แล้ว × อัตราของแต่ละคน · ไม่รวมงานภาคพื้น/SIM งานรายวันที่ไม่ได้บิน เที่ยวบินที่ยังไม่ได้บิน และใบเสร็จที่ยังไม่ส่งเข้าระบบ', 'Flights already in the Flight Log × each person’s rates · without ground/SIM work, daily work without flying, flights not flown yet, or receipts not entered')}${range ? label(' · ยอดในรายชื่อเป็นยอดทั้งเดือน', ' · amounts in the list are for the whole month') : ''}</p>`
          : `<p class="fin-hint">${label('ทุกคนที่ตั้งอัตราไว้ส่งใบเบิกแล้ว ไม่มีอะไรต้องประมาณ', 'Everyone with a rate has sent a claim — nothing to estimate')}</p>`}</section>`;
    }

    const tip = document.createElement('div'); tip.className = 'fin-tip'; tip.hidden = true; host.firstElementChild.append(tip);
    const plusMonth = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
    let bars = [];
    function chart(id, title, cols, note) {
      const max = Math.max(...cols.map(c => c.total), 0), step = max ? [1, 2, 2.5, 5, 10].map(x => x * 10 ** Math.floor(Math.log10(max / 2))).find(x => x * 2 >= max) : 1, top = step * 2;
      const tick = v => v >= 1000 && top >= 10000 ? (v / 1000).toLocaleString('en-US', {maximumFractionDigits: 1}) + 'K' : v.toLocaleString('en-US');
      const at = bars.length; bars = bars.concat(cols);
      return `<section class="fin-chart" data-chart="${id}"><h2>${title}</h2>${max ? `<div class="fin-plot"><div class="fin-axis" aria-hidden="true"><span>${tick(top)}</span><span>${tick(step)}</span><span>0</span></div>
        <div class="fin-bars">${cols.map((c, i) => `<button type="button" data-bar="${at + i}" class="${c.on ? 'on' : ''}" aria-label="${esc(c.name + ' ' + money(c.total))}"><span class="fin-stack">${c.big && c.total ? `<b>${tick(Math.round(c.total))}</b>` : ''}${GROUPS.slice().reverse().filter(g => c.v[g[0]] > 0).map(g => `<i class="g-${g[0]}" style="flex-grow:${c.v[g[0]]}"></i>`).join('')}</span><em>${esc(c.tick)}</em></button>`
          .replace('class="fin-stack"', `class="fin-stack" style="height:${(c.total / top * 100).toFixed(2)}%"`)).join('')}</div></div>` : `<p class="fin-empty">${label('ไม่มียอดในช่วงนี้', 'Nothing in this period')}</p>`}
        ${note ? `<p class="fin-hint">${esc(note)}</p>` : ''}${max ? `<details class="fin-table"><summary>${label('ดูเป็นตาราง', 'Show as a table')}</summary><div><table><thead><tr><th></th>${GROUPS.map(g => `<th>${label(g[1], g[2])}</th>`).join('')}<th>${label('รวม', 'Total')}</th></tr></thead><tbody>${cols.filter(c => c.total).map(c => `<tr><th>${esc(c.name)}</th>${GROUPS.map(g => `<td>${money(c.v[g[0]])}</td>`).join('')}<td>${money(c.total)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}</section>`;
    }
    const column = (list, more) => { const v = Object.fromEntries(GROUPS.map(g => [g[0], Math.max(0, sum(list.filter(x => g[0] === 'est' ? x.kind === 'est' : x.kind !== 'est' && g[3].includes(x.act))))])); return {...more, v, total: r2(Object.values(v).reduce((a, x) => a + x, 0))}; };
    function paintCharts(every, shown, period, from, to) {
      bars = []; tip.hidden = true;
      const range = period === 'range', end = range ? (to || now).slice(0, 7) : period, months = [5, 4, 3, 2, 1, 0].map(n => plusMonth(end, -n)), what = act ? actName(act) + ' · ' : '';
      const one = months.map(m => column(every.filter(x => x.month === m), {name: monthName(m), tick: monthName(m).slice(0, 3) + (m.endsWith('-01') || m === months[0] ? ' ' + m.slice(2, 4) : ''), month: m, on: range ? m >= from.slice(0, 7) && m <= end : m === period, big: true}));
      const first = range ? from : period + '-01', last = range ? to : new Date(Date.UTC(+period.slice(0, 4), +period.slice(5), 0)).toISOString().slice(0, 10), days = [];
      if (isDay(first) && isDay(last)) for (let t = Date.parse(first); t <= Date.parse(last) && days.length <= 62; t += 864e5) days.push(new Date(t).toISOString().slice(0, 10));
      const long = days.length > 62, every5 = days.length > 16, two = long ? [] : days.map((d, i) => column(shown.filter(x => x.day === d), {name: dayName(d), tick: !every5 || i === 0 || +d.slice(8) % 5 === 0 ? String(+d.slice(8)) : '', day: d}));
      const out = r2(sum(shown) - two.reduce((a, c) => a + c.total, 0));
      const host2 = $('.fin-charts'), opened = [...host2.querySelectorAll('details[open]')].map(x => x.closest('section').dataset.chart), used = GROUPS.filter(g => one.concat(two).some(c => c.v[g[0]] > 0));
      host2.innerHTML = `<p class="fin-legend">${used.map(g => `<span><i class="g-${g[0]}"></i>${label(g[1], g[2])}</span>`).join('')}</p>`
        + chart('month', esc(what) + label('6 เดือนล่าสุด', 'Last 6 months') + ' <small>' + label('บาท · กดเดือนเพื่อดู', 'baht · press a month to see it') + '</small>', one, '')
        + chart('day', esc(what) + label('รายวัน', 'By day') + ' <small>' + label('บาท · กดวันเพื่อดูรายการ', 'baht · press a day for the items') + '</small>', two,
          long ? label('กราฟรายวันแสดงได้ไม่เกิน 62 วัน', 'The daily chart shows up to 62 days') : out > 0.05 ? label(`อีก ${money(out)} บาทไม่อยู่ในกราฟ เพราะไม่ระบุวันหรือลงวันที่นอกเดือนนี้`, `Another ${money(out)} baht is not in the chart: no day given, or dated outside this month`) : '');
      opened.forEach(k => { const d = host2.querySelector(`[data-chart=${k}] details`); if (d) d.open = true; });
    }
    function showTip(b) {
      const c = bars[+b.dataset.bar]; if (!c) return;
      const line = (k, text, v) => { const p = document.createElement('p'), i = document.createElement('i'), n = document.createElement('b'); i.className = k; n.textContent = money(v); p.append(i, n, ' ' + text); return p; };
      const h = document.createElement('strong'); h.textContent = c.name;
      tip.replaceChildren(h, ...GROUPS.filter(g => c.v[g[0]] > 0).map(g => line('g-' + g[0], label(g[1], g[2]), c.v[g[0]])), line('', label('รวม', 'Total'), c.total)); tip.hidden = false;
      const box = host.firstElementChild.getBoundingClientRect(), r = b.getBoundingClientRect(), s = b.querySelector('.fin-stack').getBoundingClientRect(), w = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(box.width - w, r.left - box.left + r.width / 2 - w / 2)) + 'px'; tip.style.top = Math.max(0, s.top - box.top - tip.offsetHeight - 26) + 'px';
    }
    for (const type of ['pointerover', 'focusin']) host.firstElementChild.addEventListener(type, e => { const b = e.target.closest('[data-bar]'); b ? showTip(b) : tip.hidden = true; });
    for (const type of ['pointerleave', 'focusout']) host.firstElementChild.addEventListener(type, () => { tip.hidden = true; });
    host.firstElementChild.addEventListener('keydown', e => { if (e.key === 'Escape') tip.hidden = true; });
    function pressBar(c) {
      if (c.month) { const p = f('period'); if (![...p.options].some(o => o.value === c.month)) p.add(new Option(monthName(c.month), c.month), p.options[p.options.length - 1]); p.value = c.month; all = false; paint(); if (estOn) runEstimate(); $(`[data-chart=month] .on`)?.focus(); return; }
      view = 'day'; paint(); const row = [...host.querySelectorAll('.fin-row')].find(x => x.dataset.key === c.day); if (row) { row.open = true; row.scrollIntoView({block: 'center'}); row.querySelector('summary').focus(); }
    }

    function paintSplit(list) {
      $('#fin-split').textContent = act ? actName(act) : label('ยอดทั้งหมด', 'All amounts');
      host.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
      const none = label('ไม่ระบุวัน', 'No day given'), title = {act: actName, day: d => d ? dayName(d) : none, who: name}[view];
      const inner = {act: x => name(x.uid), day: x => name(x.uid) + ' · ' + actName(x.act), who: x => actName(x.act)}[view];
      let rows = group(list, x => ({act: x.act, day: x.day, who: x.uid})[view]).map(([k, l]) => ({k, l, v: sum(l), e: sum(l.filter(x => x.kind === 'est'))}));
      rows.sort(view === 'day' ? (a, b) => !a.k - !b.k || a.k.localeCompare(b.k) : (a, b) => b.v - a.v);
      const top = Math.max(...rows.map(r => r.v), 1), total = sum(list), guessed = sum(list.filter(x => x.kind === 'est')), tag = e => e ? `<small class="est">${label('รวมประมาณการ', 'incl. estimate')} ${money(e)}</small>` : '';
      $('[data-split]').innerHTML = rows.length ? rows.map(r => `<details class="fin-row" data-key="${esc(r.k)}"><summary><span>${esc(title(r.k))}</span><i aria-hidden="true"><u style="width:${Math.max(0, (r.v - r.e) / top * 100).toFixed(1)}%"></u><u class="est" style="width:${Math.max(0, r.e / top * 100).toFixed(1)}%"></u></i><b>${money(r.v)}${tag(r.e)}</b></summary>
        <ul>${group(r.l, x => inner(x) + (x.kind === 'est' ? label(' (ประมาณการ)', ' (estimate)') : '')).map(([k, l]) => ({k, v: sum(l)})).sort((a, b) => b.v - a.v).map(x => `<li><span>${esc(x.k)}</span><b>${money(x.v)}</b></li>`).join('')}</ul></details>`).join('')
        + `<p class="fin-total"><span>${label('รวม', 'Total')}</span><b>${money(total)}${tag(guessed)}</b></p>` : `<p class="fin-empty">${label('ไม่มีรายการในช่วงที่เลือก', 'Nothing in this period')}</p>`;
    }

    function paintReceipts(list, who) {
      const of = k => list.filter(r => r.status === k);
      $('.fin-boxes').innerHTML = BOXES.map(([k, th, en]) => `<button type="button" data-box="${k}" aria-pressed="${box === k}"><span>${label(th, en)}</span><b>${of(k).length}</b><em>${money(sum(of(k)))}</em></button>`).join('');
      const rows = of(box).sort((a, b) => String(a.date).localeCompare(String(b.date))), cut = all ? rows : rows.slice(0, 8);
      const later = receipts.filter(r => r.status === 'review' && (!who || r.uid === who) && !list.includes(r));
      $('[data-receipts]').innerHTML = (cut.map(r => `<div class="fin-rc"><div><b>${esc(r.vendor || '—')}</b><span>${esc(isDay(r.date) ? dayName(r.date) : '—')} · ${esc(name(r.uid))}${r.claimTrk ? ' · ' + esc(r.claimTrk) : ''}</span>${r.status === 'returned' && r.reviewNote ? `<span class="late">${esc(r.reviewNote)}</span>` : ''}</div>
          <b>${money(r.amount)}</b>${r.status === 'draft' ? '' : `<a class="fb" href="/d0507-companion/receipts/?tab=review&r=${encodeURIComponent(r.id)}">${r.status === 'review' ? label('ตรวจ', 'Check') : label('ดู', 'View')}</a>`}</div>`).join('') || `<p class="fin-empty">${label('ไม่มีใบเสร็จในสถานะนี้', 'No receipts with this status')}</p>`)
        + (rows.length > cut.length ? `<button type="button" class="big sec" data-all>${label('ดูทั้งหมด', 'Show all')} ${rows.length}</button>` : '')
        + (later.length ? `<p class="fin-note"><a href="/d0507-companion/receipts/?tab=review">${label(`นอกช่วงนี้ยังมีใบที่ยังไม่ได้ตรวจอีก ${later.length} ใบ · ${money(sum(later))} บาท`, `${later.length} more to check outside this period · ${money(sum(later))} baht`)} →</a></p>` : '');
    }

    host.querySelectorAll('[data-f]').forEach(x => x.addEventListener('change', () => { all = false; paint(); if (estOn) runEstimate(); }));
    host.firstElementChild.addEventListener('click', event => {
      const b = event.target.closest('button'); if (!b) return;
      if (b.dataset.bar !== undefined) { pressBar(bars[+b.dataset.bar]); return; }
      const again = b.dataset.act !== undefined ? `[data-act="${b.dataset.act}"]` : b.dataset.box ? `[data-box="${b.dataset.box}"]` : '';
      if (b.dataset.act !== undefined) act = act === b.dataset.act ? '' : b.dataset.act;
      else if (b.dataset.view) view = b.dataset.view;
      else if (b.dataset.box) { box = b.dataset.box; all = false; }
      else if ('all' in b.dataset) all = true;
      else if ('est' in b.dataset) { estOn = !estOn; if (estOn) for (const [k, v] of est) if (v.error) est.delete(k); paint(); if (estOn) runEstimate(); return; }
      else if ('reload' in b.dataset) { load(); return; }
      paint(); if (again) $(again)?.focus();   // the buttons were drawn again: keep the keyboard where it was
    });
    load();
    return {load, stop: () => { dead = true; }};
  }

  /* the home page: as before for everyone, with a second tab for those who may see the money */
  function home(app, host) {
    if (!app.canPay()) return window.D0507StartInbox(app, host);
    const label = (th, en) => app.lang === 'en' ? en : th;
    host.innerHTML = `<div class="d0-tabs home-tabs" role="tablist">${[['work', 'งาน', 'Work'], ['finance', 'การเงิน', 'Finance']].map(([k, th, en]) => `<button type="button" role="tab" id="home-tab-${k}" aria-controls="home-${k}" data-home-tab="${k}">${label(th, en)}</button>`).join('')}</div>
      <div id="home-work" role="tabpanel" aria-labelledby="home-tab-work"></div><div id="home-finance" class="ws-unified" role="tabpanel" aria-labelledby="home-tab-finance" hidden></div>`;
    const tabs = [...host.querySelectorAll('[data-home-tab]')], stops = window.D0507StartInbox(app, host.querySelector('#home-work'));
    let finance;
    const show = (k, write) => {
      tabs.forEach(b => { const on = b.dataset.homeTab === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; host.querySelector('#home-' + b.dataset.homeTab).hidden = !on; });
      if (k === 'finance') finance ? finance.load() : finance = mount(app, host.querySelector('#home-finance'));
      if (write) { const u = new URL(location.href); k === 'finance' ? u.searchParams.set('tab', k) : u.searchParams.delete('tab'); history.replaceState(null, '', u); }
    };
    tabs.forEach((b, i) => { b.onclick = () => show(b.dataset.homeTab, true); b.onkeydown = e => { if (/^Arrow(Left|Right)$/.test(e.key)) { const o = tabs[1 - i]; o.focus(); o.click(); } }; });
    show(new URLSearchParams(location.search).get('tab') === 'finance' ? 'finance' : 'work');
    return [...stops, () => finance?.stop()];
  }
  window.D0507Finance = mount;
  window.D0507Home = home;
  window.D0507ClaimItems = claimItems;
})();
