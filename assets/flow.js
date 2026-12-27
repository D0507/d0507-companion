/**
 * flow.js — รวมผังงานของฟอร์มหนึ่งใบจากสองแหล่ง แล้ววาดเป็นผังภาพ
 *
 * ── แหล่งข้อมูล ─────────────────────────────────────────────
 * 1. route ในนิยามฟอร์ม (formdefs/<ABBR>.json) — เป็นตัวที่ระบบเดินจริง
 *    ถ้ามี ใช้ตัวนี้เสมอ ไม่ให้อะไรมาเขียนทับ ไม่งั้นผังที่คนอ่านจะไม่ตรงกับ
 *    สิ่งที่เกิดขึ้นจริงตอนกดส่ง ซึ่งเป็นความผิดพลาดที่ตรวจจับได้ยากที่สุด
 * 2. workflows.json — เติมจำนวนวันกับทางเมื่อไม่ผ่าน (ซึ่ง route ไม่ได้เก็บ)
 *    และเป็น "ขั้นตอนตั้งต้นตามสายงาน" ให้ฟอร์มที่ยังไม่มีนิยามฟอร์ม
 *
 * ทุกใบที่ยังไม่มีใครยืนยัน จะติดป้ายว่าเป็นค่าตั้งต้น ไม่ปล่อยให้อ่านแล้ว
 * เข้าใจว่าเป็นขั้นตอนที่ตกลงกันแล้ว
 */
(function (global) {
  'use strict';
  const F = {};

  /* ตำแหน่งย่อ -> ชื่อเต็ม ใช้ทั้งในผังและตาราง */
  F.POS = {
    ACM: 'Accountable Manager', HT: 'หัวหน้าครูฝึก (Head of Training)', CMM: 'ผู้จัดการติดตามการปฏิบัติตาม',
    SM: 'ผู้จัดการนิรภัย', CFI: 'หัวหน้าครูการบิน', CTKI: 'หัวหน้าครูภาคทฤษฎี', FI: 'ครูการบิน',
    FIE: 'ผู้ตรวจสอบครูการบิน', TKI: 'ครูภาคทฤษฎี', ME: 'ช่างอากาศยาน', MM: 'ผู้จัดการฝ่ายซ่อมบำรุง',
    LAE: 'ช่างผู้มีใบอนุญาต (ลงนาม CRS)', AME: 'ช่างอากาศยาน',
    CAMO: 'ผู้มีอำนาจปล่อยอากาศยาน', OPS: 'ฝ่ายปฏิบัติการ', AD: 'ฝ่ายธุรการ',
    PIC: 'ผู้ควบคุมอากาศยาน',
  };
  F.posName = k => F.POS[k] ? (k + ' · ' + F.POS[k]) : k;

  /**
   * คืนผังงานที่พร้อมแสดง
   *   { steps: [{n, by, act, days, sign, reject}], desc, confirmed, src }
   * src = 'route' (มาจากนิยามฟอร์ม) หรือ 'default' (ค่าตั้งต้นตามสายงาน)
   */
  F.resolve = function (form, def, wf, lang) {
    const L = o => (typeof o === 'string' ? o : (o && (o[lang || 'th'] || o.th || o.en)) || '');
    const own = (wf.forms || {})[form.abbr] || {};
    const chain = (wf.defaults || {})[form.chain] || {};
    const route = ((def && def.route) || []).filter(r => !r.legacy);

    let steps, src, confirmed;
    // เอกสารอ้างอิง / เช็กลิสต์ — ไม่มีการส่งต่อ ไม่แสดงผังของสายงานแทน
    if (own.ref || form.kind === 'ref')
      return { steps: [], src: 'ref', confirmed: true, ref: true, desc: own.desc || '', srcRef: own.src || '', total: 0 };
    if (route.length) {
      src = 'route';
      steps = route.map((r, i) => {
        const p = (def.parties || []).find(x => x.k === r.party) || {};
        return {
          n: i + 1,
          by: r.pool || partyPos(p) || L(p.n) || r.party,
          who: L(p.n) || r.party,
          act: i === 0 ? 'กรอกและส่งฟอร์ม' : r.closure ? 'ยืนยันการปิดงานและลงนาม' : 'ตรวจและลงนามอนุมัติ',
          sys: true,
          closure: r.closure === true,
          days: pick(own.days, i, r.slaDays),
          sign: r.sign !== false,
          reject: i===0?'end':def.report&&def.report.step===r.step?'none':'new',   // ขั้นรายงานผลไม่มีทางไม่อนุมัติ
          onlyIf: r.onlyIf || '',
        };
      });
      /* งานที่ทำนอกระบบแต่เป็นส่วนหนึ่งของขั้นตอน (APF: ประชุมพิจารณา) แทรกหลังขั้นของ route แล้วไล่เลขใหม่ */
      (own.extra || []).slice().sort((a, b) => b.after - a.after).forEach(x => steps.splice(x.after, 0,
        { by: x.by, who: x.by, act: x.act, sys: false, days: x.days, sign: false, reject: 'none', onlyIf: '' }));
      steps.forEach((s, i) => { s.n = i + 1; s.act = (own.actTh || {})[String(s.n)] || s.act; });
      confirmed = own.confirmed === true;
    } else {
      src = 'default';
      const list = own.steps || chain.steps || [];
      steps = list.map((s, i) => ({
        n: i + 1, by: s.by, who: s.by, act: s.act,
        days: pick(own.days, i, s.days), sign: s.sign !== false,
        reject: pick(own.reject, i, s.reject || (i === 0 ? 'end' : 'back')), onlyIf: '',
      }));
      confirmed = own.confirmed === true && !!own.steps;
    }
    const EN = own.en || chain.en || {};   // ข้อความอังกฤษต่อขั้น: label · text · owner · role · day · when · whenLong · only · check · focal · branch
    steps.forEach(s => { s.en = EN[String(s.n)] || {}; const t = (own.when || {})[String(s.n)]; if (t) s.when = t; });
    return {
      totalText: own.totalTh || '', title: own.titleEn || '', caption: own.captionEn || '', titleDesc: own.descEn || '', notes: own.notesEn || [],
      steps, src, confirmed,
      desc: own.desc || chain.desc || '',
      srcRef: (lang === 'en' && own.srcEn) || own.src || '',
      total: steps.reduce((t, s) => t + (Number(s.days) || 0), 0),
    };
  };

  function pick(arr, i, fallback) {
    return (Array.isArray(arr) && arr[i] != null) ? arr[i] : fallback;
  }
  /* ฝ่ายที่ผูกกับตำแหน่ง (auth: 'role:mgt' หรือ pool) — เอาไว้แสดงว่าใครรับผิดชอบ */
  function partyPos(p) {
    const m = /^pos:(.+)$/.exec(p.auth || '');
    return m ? m[1] : '';
  }

  F.rejectText = (r, lang) => {
    const th = { new:'ไม่อนุมัติ · ปิดใบ · ผู้ส่งกรอกใบใหม่', back: 'ย้อนกลับให้แก้แล้วส่งใหม่', end: 'ปิดเรื่อง · แจ้งผลผู้ยื่น' };
    const en = { new:'Rejected · record closed · submitter creates a new record', back: 'back for correction', end: 'closed · applicant informed' };
    if (r === 'none') return '—';
    const M = (lang === 'en') ? en : th;
    if (M[r]) return M[r];
    return (lang === 'en' ? 'go to step ' : 'ไปขั้นที่ ') + r;
  };

  /* ── English flow page (R-33) · หน้าตายึดตาม flow-redesign/afm-flow.html ที่ผู้ใช้อนุมัติ ──
     F.spec   ข้อมูลของผังหนึ่งใบ (แถว จุดตัดสินใจ หมายเหตุ) สร้างจากผลของ F.resolve(…, 'en')
     F.figure วาดผังจาก spec · dens = ระยะห่างสามระดับ ตัวหนังสือไม่เปลี่ยนขนาด
     F.plan   เลือกระยะสำหรับฉบับคู่มือให้จบใน A4 หนึ่งหน้า (คืน null = ต้องแบ่งเป็นสองผัง)
     F.list · F.table · F.tableText  คำอธิบายขั้นตอนบนหน้าเว็บ และตารางสำหรับวางใน Word */
  const ROLE_EN = { ACM: 'Accountable Manager', HT: 'Head of Training', CMM: 'Compliance Monitoring Manager', SM: 'Safety Manager',
    CFI: 'Chief Flight Instructor', CTKI: 'Chief Theoretical Knowledge Instructor', FI: 'Flight Instructor', FIE: 'Flight Instructor Examiner',
    ME: 'Maintenance Engineer', MM: 'Maintenance Manager', LAE: 'Licensed Aircraft Engineer', AME: 'Aircraft Maintenance Engineer',
    CAMO: 'Airworthiness release authority', OPS: 'Flight Operations', AD: 'Administration', PIC: 'Pilot in Command', FA: 'Finance and Accounting' };
  const SHORT = { OPS: 'Flt Ops', AD: 'Admin' };
  const NAME_EN = { 'ผู้รายงาน': 'Reporter', 'ผู้ตรวจ': 'Auditor', 'หน่วยรับตรวจ': 'Auditee', 'ผู้ขอ': 'Requester', 'ผู้ยื่น': 'Applicant', 'เลขานุการที่ประชุม': 'Secretary',
    'ผู้รับผิดชอบ': 'Action owner', 'ผู้สังเกตการณ์': 'Observer', 'ผู้แทนผู้ให้บริการ': 'Vendor', 'นักเรียน': 'Student', 'ผู้ดำเนินการฝึก': 'Conductor',
    'ครูผู้รับการฝึก': 'Instructor', 'ช่าง': 'Technician', 'ผู้สมัคร': 'Applicant', 'ผู้ประเมิน': 'Evaluator' };
  /* เงื่อนไขของ route: [ข้อความสั้นในผัง, ประโยคในคำอธิบาย] · ช่องว่าง = ไม่ใช่เงื่อนไขของใบปกติ */
  const WHEN = { "riskLevel != 'L' && residualOk == 'yes'": ['only if a risk above Low is accepted', 'a risk above Low is accepted'],
    "youAre != 'instructor'": ['declarer is not an instructor', 'the declarer is not an instructor'], "youAre == 'instructor'": ['declarer is an instructor', 'the declarer is an instructor'],
    "role == 'Student'": ['student flights only', 'the assessor is a student; a PIC’s own assessment is complete at activity 1'], "soloType == 'initial'": ['initial solo only', 'the flight is an initial solo'],
    "courseType == 'ground'": ['ground course', 'the course is a ground course'], "courseType == 'flight'": ['flight course', 'the course is a flight course'],
    "subType == 'student'": ['subject is a student', 'the subject is a student'], "subType != 'student'": ['subject is an employee', 'the subject is an employee'], 'amend != 1': null };
  const altPair = (a, b) => { const m = x => /^(\w+) (==|!=) '([^']*)'$/.exec(x || ''), p = m(a), q = m(b); return !!(p && q && p[1] === q[1] && (p[2] !== q[2] ? p[3] === q[3] : p[2] === '==' && p[3] !== q[3])); };
  const X = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const role1 = s => s.en.role || (ROLE_EN[s.by] ? ROLE_EN[s.by] + ' (' + (SHORT[s.by] || s.by) + ')' : NAME_EN[s.by] || s.who || s.by);
  const own1 = s => s.en.owner || SHORT[s.by] || NAME_EN[s.by] || s.by;
  const days = n => n + ' working day' + (n > 1 ? 's' : '');

  F.spec = function (flow, meta) {
    const rows = [];
    flow.steps.forEach(s => { s.en = s.en || {}; const l = rows[rows.length - 1];
      if (l && s.onlyIf && l.all[0].onlyIf && altPair(l.all[l.all.length - 1].onlyIf, s.onlyIf)) l.all.push(s); else rows.push({ s: s, all: [s], n: rows.length + 1 }); });
    let sum = 0, known = true, anyDay = false;
    rows.forEach((r, i) => {
      const s = r.s, alt = r.all.length > 1, w = alt ? null : s.en.only ? [s.en.only, ''] : WHEN[s.onlyIf], d = Number(s.days) || 0, x = s.en;
      r.label = x.label || s.act; r.owner = alt ? r.all.map(own1).join(' or ') : own1(s); r.role = alt ? r.all.map(role1).join(' or ') : role1(s);
      if (x.day != null) { r.day = x.day; r.when = x.when || ''; r.whenLong = x.whenLong || ''; known = false; }
      else if (i === 0) { r.day = 'X' + (d ? '+' + d : ''); r.when = d ? days(d) : ''; r.whenLong = d ? 'Within ' + days(d) : 'Day the record is opened'; anyDay = true; sum = d; }
      else if (s.days == null) { r.day = ''; r.when = ''; r.whenLong = 'Not set'; known = false; }
      else if (known) { sum += d; r.day = 'X' + (sum ? '+' + sum : ''); r.when = d ? days(d) : 'same day'; r.whenLong = d ? 'Within ' + days(d) : 'Same day'; }
      else { r.day = d ? d + (d > 1 ? ' days' : ' day') : 'Same day'; r.when = d ? 'after previous step' : ''; r.whenLong = d ? 'Within ' + days(d) + ' of the previous activity' : ''; }
      r.cond = alt ? r.all.map(a => own1(a) + ': ' + WHEN[a.onlyIf][0]) : w ? [w[0]] : [];
      const extra = alt ? r.all.map(a => 'The ' + ROLE_EN[a.by] + ' shall act when ' + WHEN[a.onlyIf][1] + '.') : s.onlyIf && w ? ['This activity applies only when ' + w[1] + '.'] : [];
      /* ทางเมื่อไม่ผ่าน — ข้อมูลเดียวกับที่ระบบหรือ workflows.json กำหนด */
      const rj = String(s.reject), num = /^\d+$/.test(rj) ? Number(rj) : 0;
      if (i > 0 && !s.closure && !x.branch && rj !== 'none' && !(num > r.n)) {
        r.check = x.check || (s.sys ? 'Approved?' : 'Accepted?');
        if (s.sys && !meta.noReturn) { r.fail = { go: 1, sub: 'or not approved: close' }; extra.push('When the record is not approved, it shall be returned to activity 1 for revision on the same record, or closed with the reason recorded.'); }
        else if (s.sys) { r.fail = { label: 'Close record' }; extra.push('When the record is not approved, it shall be closed with the reason recorded.'); }
        else if (rj === 'end') { r.fail = { label: 'Close record', sub: 'inform the originator' }; extra.push('When not accepted, the record shall be closed and the originator shall be informed.'); }
        else { r.fail = { go: num || r.n - 1 }; extra.push('When not accepted, the record shall be returned to activity ' + r.fail.go + ' for correction.'); }
      }
      r.text = [x.text].concat(extra).filter(Boolean).join(' ');
    });
    rows.forEach(r => { const g = Number(r.s.reject); if (g > r.n) { r.check = r.s.en.check || 'Accepted?'; r.fail = { row: rows[g - 1] }; rows[g - 1].branch = true; } });
    /* ทางแยกที่ไม่ใช่การไม่อนุมัติ (ASF): en.fork = คำถาม · ใช่ = จบที่ Approved · ไม่ใช่ = ทำขั้นนี้ต่อ · ใช้ได้กับขั้นสุดท้ายเท่านั้น */
    const fk = rows[rows.length - 1]; if (rows.length > 1 && fk.s.en.fork && fk.check) { fk.branch = true; fk.cond = []; rows[rows.length - 2].fork = { q: fk.s.en.fork, row: fk }; }
    const main = rows.filter(r => !r.branch), app = main.filter((r, i) => i > 0 && !r.s.closure), f = main.find(r => r.s.en.focal) || (fk.branch && fk.s.en.fork ? fk : null) || (flow.steps.some(s => s.en.branch) ? null : app[app.length - 1]);
    if (f) f.focal = true;
    const notes = (anyDay ? ['X is the day the record is opened. Days are working days unless stated otherwise.'] : []).concat(flow.notes || [], flow.confirmed ? [] : ['DRAFT. This process has not been confirmed by the process owner.']);
    const slug = 'flow-' + String(meta.abbr || 'form').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return { slug: slug, title: flow.title || meta.title, meta: meta.line, caption: flow.caption || 'Figure 1: ' + (flow.title || meta.title) + ' process', draft: !flow.confirmed,
      desc: flow.titleDesc || rows.map(r => r.n + '. ' + r.label + ' (' + r.role + ')').join('; ') + '.', rows: rows, main: main, notes: notes };
  };

  const W = 640, BX = 128, BW = 256, CX = 256, DX = 404, FX = 432, FW = 200, INK = '#0D1B2A', BLUE = '#1f62a8', RED = '#b03326', GREY = '#555555', AMBER = '#8a4b00', LINE = '#2e4c76';
  F.DENS = { normal: [44, 28, 72, 40], compact: [36, 20, 56, 28], dense: [32, 16, 48, 24] };   // กล่อง · ช่องไฟ · ข้าวหลามตัด · ช่องไฟหลัง Yes
  const wrapN = (t, n) => { const o = ['']; String(t).split(' ').forEach(w => { const c = o[o.length - 1]; if (c && (c + ' ' + w).length > n) o.push(w); else o[o.length - 1] = c ? c + ' ' + w : w; }); return o; };
  const side = r => [].concat.apply([], r.cond.map(c => wrapN(c, 31)));
  const boxH = (r, b) => { const o = wrapN(r.owner, 12).length, k = side(r).length + (r.day ? 1 : 0); return Math.max(b, k > 1 ? 18 * k + 8 : 0, o > 1 ? 18 * o + 8 : 0); };

  F.height = (sp, dens) => { const q = F.DENS[dens]; let h = 16 + (sp.draft ? 24 : 0); sp.main.forEach((r, i) => { const last = i === sp.main.length - 1; h += boxH(r, q[0]) + (r.fork ? q[1] + q[2] / 2 + q[0] * 1.5 + q[3] + q[2] + q[1] + 28 : r.check ? q[1] + q[2] + q[3] + (last ? q[0] : 0) : last ? 0 : q[1]); }); return h; };
  F.figure = function (sp, dens, font) {
    const q = F.DENS[dens || 'normal'], b = q[0], g = q[1], d = q[2], yg = q[3], id = sp.slug, ln = [], bx = []; let y = 8;
    const t = (x, yy, s, o) => `<text x="${x}" y="${yy}" font-size="${(o && o.s) || 14}" fill="${(o && o.f) || INK}"${o && o.w ? ' font-weight="700"' : ''}${o && o.a ? ' text-anchor="middle"' : ''}>${X(s)}</text>`;
    const day = (r, x, yy) => r.day ? `<text x="${x}" y="${yy}" font-size="14" fill="${INK}"><tspan font-weight="700">${X(r.day)}</tspan>${r.when ? `<tspan dx="6" fill="${GREY}">${X(r.when)}</tspan>` : ''}</text>` : '';
    const own = (r, x, c) => { const o = wrapN(r.owner, 12), y0 = c + 5 - (o.length - 1) * 9; return `<text x="${x}" y="${y0}" font-size="14" fill="${INK}"><tspan font-weight="700" fill="${BLUE}">${r.n}</tspan>${o.map((w, i) => `<tspan x="${x + 24}" y="${y0 + i * 18}">${X(w)}</tspan>`).join('')}</text>`; };
    const down = (y1, y2) => ln.push(`<line x1="${CX}" y1="${y1}" x2="${CX}" y2="${y2}" marker-end="url(#${id}-arrow)"/>`);
    sp.main.forEach((r, i) => {
      const last = i === sp.main.length - 1, h = boxH(r, b), c = y + h / 2, dash = r.cond.length && r.all.length === 1;
      bx.push(`<rect x="${BX}" y="${y}" width="${BW}" height="${h}" rx="6" fill="${r.focal ? BLUE : '#ffffff'}" stroke="${r.focal ? BLUE : INK}"${dash && !r.focal ? ' stroke-dasharray="4,3"' : ''}/>` + t(CX, c + 5, r.label, { s: 15, w: 1, a: 1, f: r.focal ? '#ffffff' : INK }));
      bx.push(own(r, 0, c)); const sd = side(r), k = sd.length + (r.day ? 1 : 0), y0 = c + 5 - (k - 1) * 9;
      bx.push(day(r, DX, y0)); sd.forEach((w, j) => bx.push(t(DX, y0 + (j + (r.day ? 1 : 0)) * 18, w, { f: AMBER })));
      y += h;
      if (r.fork) {
        const s2 = r.fork.row, f = s2.fail, m = y + g + d / 2, X2 = FX + FW / 2, top2 = m + b / 2 + yg, m2 = top2 + d / 2, vs = (x, y1, y2, c) => ln.push(`<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"${c ? ` stroke="${c}"` : ''} marker-end="url(#${id}-${c ? 'red' : 'arrow'})"/>`);
        const dia = (x, c, s) => bx.push(`<polygon points="${x},${c - d / 2} ${x + 88},${c} ${x},${c + d / 2} ${x - 88},${c}" fill="#ffffff" stroke="${INK}"/>` + t(x, c + 5, s, { w: 1, a: 1 }));
        down(y, y + g); dia(CX, m, r.fork.q);
        ln.push(`<line x1="${CX + 88}" y1="${m}" x2="${FX}" y2="${m}" marker-end="url(#${id}-arrow)"/>`); bx.push(t((CX + 88 + FX) / 2 - 4, m - 10, 'No', { a: 1 }));
        bx.push(`<rect x="${FX}" y="${m - b / 2}" width="${FW}" height="${b}" rx="6" fill="${s2.focal ? BLUE : '#ffffff'}" stroke="${s2.focal ? BLUE : INK}"/>` + t(X2, m + 5, s2.label, { s: 15, w: 1, a: 1, f: s2.focal ? '#ffffff' : INK }));
        bx.push(`<text x="${FX}" y="${m - b / 2 - 8}" font-size="14" fill="${INK}"><tspan font-weight="700" fill="${BLUE}">${s2.n}</tspan><tspan dx="8">${X(s2.owner)}</tspan></text>` + (s2.day ? `<text x="${FX + FW}" y="${m - b / 2 - 8}" font-size="14" text-anchor="end" fill="${INK}"><tspan font-weight="700">${X(s2.day)}</tspan></text>` : ''));
        vs(X2, m + b / 2, top2); dia(X2, m2, s2.check);
        vs(CX, m + d / 2, m2 - b / 2); bx.push(t(CX + 12, (m + d / 2 + m2 - b / 2) / 2 + 3, 'Yes'));
        ln.push(`<line x1="${X2 - 88}" y1="${m2}" x2="${CX + 72}" y2="${m2}" marker-end="url(#${id}-arrow)"/>`); bx.push(t((X2 - 88 + CX + 72) / 2 + 4, m2 - 10, 'Yes', { a: 1 }));
        bx.push(`<rect x="${CX - 72}" y="${m2 - b / 2}" width="144" height="${b}" rx="${b / 2}" fill="#ffffff" stroke="${INK}"/>` + t(CX, m2 + 5, 'Approved', { w: 1, a: 1 }));
        const y3 = m2 + d / 2 + g; vs(X2, m2 + d / 2, y3, RED); bx.push(t(X2 + 12, y3 - g / 2 + 3, 'No', { f: RED }));
        bx.push(`<rect x="${FX}" y="${y3}" width="${FW}" height="${b}" rx="6" fill="#ffffff" stroke="${RED}"${f.go ? ' stroke-dasharray="4,3"' : ''}/>` + t(X2, y3 + b / 2 + 5, f.go ? 'Return to step ' + f.go : f.label, { w: 1, a: 1, f: RED }));
        if (f.sub) bx.push(t(X2, y3 + b + 20, f.sub, { f: GREY, a: 1 }));
        y = y3 + b + 28;
      } else if (r.check) {
        down(y, y + g); y += g; const m = y + d / 2, f = r.fail, ret = !!f.go, br = f.row;
        bx.push(`<polygon points="${CX},${y} ${CX + 88},${m} ${CX},${y + d} ${CX - 88},${m}" fill="#ffffff" stroke="${INK}"/>` + t(CX, m + 5, r.check, { w: 1, a: 1 }));
        ln.push(`<line x1="${CX + 88}" y1="${m}" x2="${FX}" y2="${m}" stroke="${RED}" marker-end="url(#${id}-red)"/>`); bx.push(t((CX + 88 + FX) / 2 - 4, m - 10, 'No', { f: RED, a: 1 }));
        bx.push(`<rect x="${FX}" y="${m - b / 2}" width="${FW}" height="${b}" rx="6" fill="#ffffff" stroke="${RED}"${ret ? ' stroke-dasharray="4,3"' : ''}/>` + t(FX + FW / 2, m + 5, ret ? 'Return to step ' + f.go : br ? br.label : f.label, { w: 1, a: 1, f: RED }));
        const ty = m + b / 2 + 20; if (br) bx.push(own(br, FX, ty - 5) + day(br, FX + 32 + 8 * br.owner.length + 12, ty)); else if (f.sub) bx.push(t(FX + FW / 2, ty, f.sub, { f: GREY, a: 1 }));
        y += d; down(y, y + yg); bx.push(t(CX + 12, y + yg / 2 + 3, 'Yes')); y += yg;
        if (last) { bx.push(`<rect x="${CX - 72}" y="${y}" width="144" height="${b}" rx="${b / 2}" fill="#ffffff" stroke="${INK}"/>` + t(CX, y + b / 2 + 5, 'Record filed', { w: 1, a: 1 })); y += b; }
      } else if (!last) { down(y, y + g); y += g; }
    });
    if (sp.draft) { bx.push(t(CX, y + 22, 'DRAFT — not yet confirmed', { f: AMBER, a: 1, w: 1 })); y += 24; }
    const H = y + 8, mk = (n, c) => `<marker id="${id}-${n}" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto"><polygon points="0 0, 8 3, 0 6" fill="${c}"/></marker>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="${id}-title ${id}-desc" font-family="${font || "-apple-system,BlinkMacSystemFont,Helvetica Neue,Arial,sans-serif"}"><title id="${id}-title">${X(sp.title)}</title><desc id="${id}-desc">${X(sp.desc)}</desc><defs>${mk('arrow', LINE)}${mk('red', RED)}</defs><rect width="100%" height="100%" fill="#ffffff"/><g fill="none" stroke="${LINE}" stroke-width="1.5">${ln.join('')}</g>${bx.join('')}</svg>`;
  };

  /* A4 ขอบ 25 มม. = 247 มม. · หัวเรื่อง 13 · คำบรรยายรูป 9 · 1 หน่วย = 0.25 มม. */
  const COLS = [10, 27, 28, 25, 70], HEAD = ['No.', 'Activity', 'Responsible', 'Day', 'Procedure'];
  F.plan = function (sp) {
    const n = (t, mm) => Math.ceil(String(t).length * 1.52 / (mm - 3.2));
    let tab = 14; sp.rows.forEach(r => { tab += Math.max(n(r.text, COLS[4]), 1 + n(r.whenLong, COLS[3]), n(r.role, COLS[2]), n(r.label, COLS[1])) * 3.75 + 1.8; }); sp.notes.forEach(x => { tab += n(x, 155) * 3.75 + 1; });
    const all = Object.keys(F.DENS), fit = extra => all.find(k => 22 + F.height(sp, k) * 0.25 + extra <= 247);
    return fit(tab) || fit(0) || null;
  };
  F.list = sp => sp.rows.map(r => `<details><summary><span class="no">${r.n}</span><span class="act"><b>${X(r.label)}</b><span>${X(r.role)}</span></span><span class="day"><b>${X(r.day || '—')}</b><span>${X(r.whenLong)}</span></span><i class="chev"></i></summary><p class="txt">${X(r.text)}</p></details>`).join('');
  F.notes = sp => sp.notes.map((x, i) => `<p>Note ${i + 1}: ${X(x)}</p>`).join('');
  F.table = function (sp) {
    const td = 'border:1pt solid #9AA5B1;padding:2.5pt 4.5pt;vertical-align:top;font:9pt Arial;color:#0D1B2A;', cell = (t, w, c, x) => `<${t} width="${Math.round(w * 3.78)}" style="${td}width:${Math.round(w * 2.835)}pt;${x || ''}">${c}</${t}>`;
    return `<table cellspacing="0" style="border-collapse:collapse;width:454pt;table-layout:fixed"><thead><tr>${HEAD.map((h, i) => cell('th', COLS[i], `<b>${h}</b>`, 'background:#E8EEF5;text-align:left;')).join('')}</tr></thead><tbody>` +
      sp.rows.map(r => '<tr>' + cell('td', COLS[0], r.n, 'text-align:center;') + cell('td', COLS[1], `<b>${X(r.label)}</b>`) + cell('td', COLS[2], X(r.role)) + cell('td', COLS[3], (r.day ? `<b style="font-size:11pt;color:${BLUE}">${X(r.day)}</b><br>` : '') + X(r.whenLong)) + cell('td', COLS[4], X(r.text)) + '</tr>').join('') +
      `</tbody></table>` + sp.notes.map((x, i) => `<p style="font:9pt Arial;color:#0D1B2A;margin:4pt 0 0"><b>Note ${i + 1}:</b> ${X(x)}</p>`).join('');
  };
  F.tableText = sp => [HEAD.join('\t')].concat(sp.rows.map(r => [r.n, r.label, r.role, (r.day + ' ' + r.whenLong).trim(), r.text].join('\t')), sp.notes.map((x, i) => 'Note ' + (i + 1) + ': ' + x)).join('\n');

  F.CSS = `.flowp{max-width:760px;color:#1d1d1f;font:17px/1.47 -apple-system,BlinkMacSystemFont,'SF Pro Text','Helvetica Neue',Arial,'Noto Sans Thai',sans-serif}
.flowp *{box-sizing:border-box}.flowp h1{font-size:40px;line-height:1.1;font-weight:600;letter-spacing:-.02em;text-wrap:balance;margin:0;color:#1d1d1f}.flowp .fmeta{color:#6e6e73;margin:10px 0 0}
.flowp .bar{display:flex;align-items:center;justify-content:space-between;gap:8px 16px;flex-wrap:wrap}.flowp h2{font-size:28px;line-height:1.15;font-weight:600;letter-spacing:-.01em;margin:0;color:#1d1d1f}
.flowp .fig{margin:40px 0 64px}.flowp .scroll{overflow-x:auto}.flowp .scroll svg{display:block;width:100%;height:auto;min-width:640px}.flowp .fig .bar{margin-top:24px;color:#6e6e73;font-size:14px}
.flowp .acts{display:flex;gap:4px;margin:0 -8px 0 0}.flowp .acts button{position:relative;width:36px;height:36px;min-height:0;padding:0;color:#0066cc;background:none;border:0;border-radius:8px;cursor:pointer;display:inline-grid;place-items:center}
.flowp .acts button:hover{background:#f5f5f7}.flowp .acts button:disabled{opacity:.4;cursor:default}.flowp :is(button,summary):focus-visible{outline:2px solid #0071e3;outline-offset:2px}
.flowp .acts svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}.flowp .acts svg text{font:700 8.500px Arial,sans-serif;text-anchor:middle;fill:currentColor;stroke:none}
.flowp .acts button::after{content:attr(data-tip);position:absolute;bottom:calc(100% + 6px);right:0;padding:5px 9px;border-radius:6px;background:#1d1d1f;color:#fff;font-size:12px;line-height:1.3;white-space:nowrap;opacity:0;pointer-events:none;transition:opacity .12s}.flowp .acts button:is(:hover,:focus-visible,.say)::after{opacity:1}
.flowp .list{margin:20px -16px 0}.flowp details{border-radius:14px}.flowp details[open]{background:#f5f5f7}.flowp details+details{margin-top:4px}
.flowp summary{list-style:none;cursor:pointer;display:grid;grid-template-columns:24px 1fr 150px 16px;gap:4px 12px;align-items:center;padding:14px 16px;border-radius:14px}.flowp summary::-webkit-details-marker{display:none}.flowp summary:hover{background:#f5f5f7}
.flowp .no{color:#6e6e73}.flowp .act b{display:block;font-weight:600}.flowp .act span,.flowp .day span{display:block;font-size:14px;line-height:1.35;color:#6e6e73}.flowp .day b{font-weight:600}
.flowp .chev{width:9px;height:9px;border:solid #6e6e73;border-width:0 1.5px 1.5px 0;transform:rotate(45deg);justify-self:center}.flowp details[open] .chev{transform:rotate(-135deg)}
.flowp .txt{padding:0 44px 20px 52px;margin:0;max-width:680px}.flowp .notes{margin-top:32px;font-size:14px;color:#6e6e73}.flowp .notes p{margin:0}.flowp .notes p+p{margin-top:6px}.flowp .src{margin-top:32px;font-size:13px;color:#6e6e73}.flowp .src p{margin:0 0 6px}
@media(max-width:600px){.flowp .acts{margin-left:-10px}.flowp .acts button{width:44px;height:44px}.flowp .fig .acts button:nth-child(-n+3)::after{right:auto;left:0}.flowp .day b,.flowp .day span{display:inline}.flowp .day span{margin-left:6px}.flowp h1{font-size:32px}.flowp h2{font-size:24px}.flowp .list{margin-inline:-12px}.flowp summary{grid-template-columns:20px 1fr 16px}.flowp .day{grid-column:2;grid-row:2}.flowp .chev{grid-column:3;grid-row:1}.flowp .txt{padding:0 20px 18px 48px}}
@page{size:A4 portrait;margin:20mm}
@media print{.flowp{font-size:11px;max-width:none}.flowp h1{font-size:22px}.flowp h2{font-size:15px}.flowp .acts,.flowp .chev{display:none}.flowp .scroll{overflow:visible}.flowp .fig{margin:14px 0 18px;break-inside:avoid}.flowp .scroll svg{min-width:0;max-height:225mm}.flowp :is(.act span,.day span,.notes,.src){font-size:10px}.flowp details{break-inside:avoid;background:none!important}.flowp summary{padding:4px 16px}.flowp .txt{padding-bottom:6px}.flowp .notes,.flowp .src{margin-top:12px}}`;

  global.Flow = F;
})(window);
