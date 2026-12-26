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
          act: lang === 'en' ? (i === 0 ? 'Complete and submit' : r.closure ? 'Confirm closure and sign' : 'Review and sign') : i === 0 ? 'กรอกและส่งฟอร์ม' : r.closure ? 'ยืนยันการปิดงานและลงนาม' : 'ตรวจและลงนามอนุมัติ',
          note: (own.noteEn || {})[String(i + 1)] || '', sys: true,
          closure: r.closure === true,
          days: pick(own.days, i, r.slaDays),
          sign: r.sign !== false,
          reject: i===0?'end':'new',
          onlyIf: r.onlyIf || '',
        };
      });
      confirmed = own.confirmed === true;
    } else {
      src = 'default';
      const list = own.steps || chain.steps || [];
      steps = list.map((s, i) => ({
        n: i + 1, by: s.by, who: s.by, act: (lang === 'en' && s.actEn) || s.act, note: s.noteEn || '',
        days: pick(own.days, i, s.days), sign: s.sign !== false,
        reject: pick(own.reject, i, s.reject || (i === 0 ? 'end' : 'back')), onlyIf: '',
      }));
      confirmed = own.confirmed === true && !!own.steps;
    }
    steps.forEach(s => { const t = (own.when || {})[String(s.n)]; if (t) s.when = lang === 'en' ? t.en : t.th; });
    return {
      totalText: own.totalTh || '',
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

  /**
   * ผังมาตรฐานสามคอลัมน์ — ผู้รับผิดชอบ · ระยะเวลา · ขั้นตอน (สัญลักษณ์ตาม ISO 5807)
   * X = วันที่เริ่มเรื่อง · X+n นับวันทำการสะสมจากจำนวนวันของแต่ละขั้น ขั้นที่ไม่ได้กำหนดวันไม่เดาให้
   */
  F.lanes = function (flow, meta) {
    const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const W = 900, C1 = 230, C2 = 150, CX = C1 + C2 + 200, INK = '#19212b', NAVY = '#173e63', LINE = '#c9d1da';
    const wrap = (t, n) => { const seg = global.Intl && Intl.Segmenter ? [...new Intl.Segmenter('th', { granularity: 'word' }).segment(String(t || ''))].map(x => x.segment) : String(t || '').split(/(?<= )/); const out = ['']; seg.forEach(w => { if ((out[out.length - 1] + w).length > n && out[out.length - 1]) out.push(w.trimStart()); else out[out.length - 1] += w; }); return out.slice(0, 3); };
    const text = (x, y, lines, o) => lines.map((t, i) => `<text x="${x}" y="${y + (i - (lines.length - 1) / 2) * 17 + 4}" text-anchor="middle" font-size="${(o && o.s) || 13}" fill="${(o && o.f) || INK}"${o && o.b ? ' font-weight="600"' : ''}>${esc(t)}</text>`).join('');
    const arrow = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${INK}" stroke-width="1.3" marker-end="url(#d0a)"/>`;
    let y = 118, day = 0, known = true, body = '', shapes = '';
    shapes += `<ellipse cx="${CX}" cy="${y + 26}" rx="52" ry="18" fill="#fff" stroke="${INK}"/>` + text(CX, y + 26, ['เริ่ม']);
    let from = y + 44; const rows = []; rows.push([y, 58]); y += 58;
    flow.steps.forEach((s, i) => {
      const dec = i > 0 && !s.closure, h = dec ? 158 : 82, top = y + 14, bh = 46; const span = !s.days ? (i === 0 ? 'X' : '—') : known ? `X${day ? '+' + day : ''} → X+${day + Number(s.days)}` : `ภายใน ${s.days} วัน`;
      if (i > 0 && !s.days) known = false; day += Number(s.days) || 0;
      body += text(C1 / 2, y + (dec ? h / 2 - 8 : h / 2), wrap(s.who && s.who !== s.by ? s.who : F.posName(s.by), 26), { b: 1 }) + (s.who && s.who !== s.by && /^[A-Z/]+$/.test(s.by) ? text(C1 / 2, y + (dec ? h / 2 + 26 : h / 2 + 28), ['ตำแหน่ง ' + s.by], { s: 11, f: '#596473' }) : '');
      body += text(C1 + C2 / 2, y + h / 2 - (s.days || i === 0 ? 8 : 0), [span], { b: 1 }) + (i === 0 ? text(C1 + C2 / 2, y + h / 2 + 12, ['วันที่เริ่มเรื่อง'], { s: 11, f: '#596473' }) : s.days ? text(C1 + C2 / 2, y + h / 2 + 12, [s.days + ' วันทำการ'], { s: 11, f: '#596473' }) : '');
      shapes += arrow(CX, from, CX, top - 1);
      const box = i === 0 ? `<path d="M${CX - 118} ${top}H${CX + 138}L${CX + 118} ${top + bh}H${CX - 138}Z" fill="#fff" stroke="${INK}"/>` : `<rect x="${CX - 128}" y="${top}" width="256" height="${bh}" fill="#fff" stroke="${INK}"${s.onlyIf ? ' stroke-dasharray="6 4"' : ''}/>`;
      shapes += box + text(CX, top + bh / 2 - (s.onlyIf ? 7 : 0), wrap(s.act, 32)) + (s.onlyIf ? text(CX, top + bh / 2 + 12, ['เฉพาะเมื่อเข้าเงื่อนไข'], { s: 10.5, f: '#596473' }) : '');
      from = top + bh;
      if (dec) { const dy = top + bh + 48; shapes += arrow(CX, from, CX, dy - 28) + `<path d="M${CX} ${dy - 27}L${CX + 62} ${dy}L${CX} ${dy + 27}L${CX - 62} ${dy}Z" fill="#fff" stroke="${INK}"/>` + text(CX, dy, ['ผ่าน?']);
        shapes += arrow(CX + 62, dy, CX + 146, dy) + text(CX + 100, dy - 12, ['ไม่ผ่าน'], { s: 11, f: '#a72d28' }) + `<rect x="${CX + 147}" y="${dy - 24}" width="150" height="48" rx="3" fill="#fdf3f2" stroke="#a72d28"/>` + text(CX + 222, dy, s.reject === 'back' ? ['ย้อนกลับไปแก้', 'แล้วส่งใหม่'] : s.reject === 'new' ? ['ปิดใบ', 'ผู้ส่งกรอกใบใหม่'] : ['ปิดเรื่อง', 'แจ้งผลผู้ยื่น'], { s: 11.5, f: '#7d211d' });
        shapes += text(CX + 24, dy + 36, ['ผ่าน'], { s: 11, f: '#26704b' }); from = dy + 27; }
      rows.push([y, h]); y += h;
    });
    shapes += arrow(CX, from, CX, y + 19) + `<ellipse cx="${CX}" cy="${y + 38}" rx="92" ry="18" fill="#fff" stroke="${INK}"/>` + text(CX, y + 38, ['เสร็จ · เก็บเข้าแฟ้ม']); rows.push([y, 66]); y += 66;
    const H = y + 34, head = ['ผู้รับผิดชอบ', 'ระยะเวลา', 'ขั้นตอน'], cx = [C1 / 2, C1 + C2 / 2, CX];
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="ผังขั้นตอน ${esc(meta.title)}" font-family="'Noto Sans Thai',Thonburi,Tahoma,sans-serif"><defs><marker id="d0a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10Z" fill="${INK}"/></marker></defs><rect width="${W}" height="${H}" fill="#fff"/>` +
      text(W / 2, 22, [meta.title], { s: 18, b: 1 }) + text(W / 2, 46, [meta.line], { s: 12, f: '#596473' }) + text(W / 2, 65, [meta.eff], { s: 12, f: '#596473' }) +
      `<rect x=".5" y="80" width="${C1}" height="${y - 80}" fill="#f1f6fc"/><rect x="${C1}" y="80" width="${C2}" height="${y - 80}" fill="#f9fafb"/>` + head.map((t, i) => text(cx[i], 98, [t], { b: 1, f: NAVY })).join('') +
      rows.map(r => `<line x1="0" y1="${r[0]}" x2="${W}" y2="${r[0]}" stroke="${LINE}"/>`).join('') + `<line x1="${C1}" y1="80" x2="${C1}" y2="${y}" stroke="${LINE}"/><line x1="${C1 + C2}" y1="80" x2="${C1 + C2}" y2="${y}" stroke="${LINE}"/><rect x=".5" y="80" width="${W - 1}" height="${y - 80}" fill="none" stroke="${LINE}"/>` + body + shapes +
      text(W / 2, H - 14, [meta.foot], { s: 10.5, f: '#596473' }) + '</svg>';
  };

  /* ── English diagram (design: diagram-design skill, flowchart type) ─────────────
     No table frame. One spine of step cards; who and when sit to the left as plain text,
     the not-approved outcome to the right. Shape carries type; blue marks the final
     approving authority, red the not-approved outcome, amber a conditional step. */
  F.POS_EN = { ACM: 'Accountable Manager', HT: 'Head of Training', CMM: 'Compliance Monitoring Manager', SM: 'Safety Manager',
    CFI: 'Chief Flight Instructor', CTKI: 'Chief Theoretical Knowledge Instructor', FI: 'Flight Instructor', FIE: 'Flight Instructor Examiner',
    TKI: 'Theoretical Knowledge Instructor', ME: 'Maintenance Engineer', MM: 'Maintenance Manager', LAE: 'Licensed Aircraft Engineer', AME: 'Aircraft Maintenance Engineer',
    CAMO: 'Airworthiness release authority', OPS: 'Flight Operations', AD: 'Administration', PIC: 'Pilot in Command', FA: 'Finance & Accounting', 'CFI/HT': 'CFI or Head of Training' };
  F.ROLE_EN = { 'ผู้รายงาน': 'Reporter', 'ผู้ตรวจ': 'Auditor', 'หน่วยรับตรวจ': 'Auditee', 'ผู้ขอ': 'Requester', 'ผู้ยื่น': 'Applicant', 'เลขานุการที่ประชุม': 'Meeting secretary',
    'ผู้รับผิดชอบ': 'Responsible manager', 'ผู้สังเกตการณ์': 'Observer', 'ผู้แทนผู้ให้บริการ': 'Vendor representative', 'นักเรียน': 'Student', 'ผู้ดำเนินการฝึก': 'Training conductor',
    'ครูผู้รับการฝึก': 'Instructor under training', 'ช่าง': 'Technician', 'ผู้สมัคร': 'Applicant', 'ผู้ประเมิน': 'Evaluator' };
  F.WHEN_EN = { "riskLevel != 'L' && residualOk == 'yes'": 'Only when a risk above Low is accepted', "youAre != 'instructor'": 'declarer is not an instructor', "youAre == 'instructor'": 'declarer is an instructor',
    "role == 'Student'": 'Student flights only — a PIC’s own flight ends at step 1', "soloType == 'initial'": 'Initial solo only', "courseType == 'ground'": 'ground course', "courseType == 'flight'": 'flight course',
    "subType == 'student'": 'subject is a student', "subType != 'student'": 'subject is an employee', 'amend != 1': '' };
  const altPair = (a, b) => { const m = x => /^(\w+) (==|!=) '([^']*)'$/.exec(x || ''); const p = m(a), q = m(b); return !!(p && q && p[1] === q[1] && (p[2] !== q[2] ? p[3] === q[3] : p[2] === '==' && p[3] !== q[3])); };

  F.diagram = function (flow, meta) {
    const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const INK = '#1d1d1f', MUTED = '#6e6e73', SOFT = '#86868b', RULE = '#d2d2d7', BLUE = '#0066cc', TINT = '#e8f2fd', RED = '#d70015', AMBER = '#a05a00', GREEN = '#248a3d';
    const W = 960, LX = 312, BX = 344, BW = 320, CX = BX + BW / 2, NX = 700, GAP = 28, FONT = "-apple-system,BlinkMacSystemFont,'SF Pro Text','Helvetica Neue',Arial,'Noto Sans Thai',sans-serif";
    const wrap = (t, n, max) => { const out = ['']; String(t || '').split(/\s+/).forEach(w => { const c = out[out.length - 1]; if (c && (c + ' ' + w).length > n) out.push(w); else out[out.length - 1] = c ? c + ' ' + w : w; }); if (out.length > max) { out.length = max; out[max - 1] = out[max - 1].replace(/\s+\S*$/, '') + ' …'; } return out; };
    const T = (x, y, t, o) => `<text x="${x}" y="${y}" font-size="${o.s || 13}" fill="${o.f || INK}"${o.a ? ` text-anchor="${o.a}"` : ''}${o.w ? ` font-weight="${o.w}"` : ''}${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${esc(t)}</text>`;
    const role = s => F.POS_EN[s.by] || F.ROLE_EN[s.by] || (s.who && !/[\u0e00-\u0e7f]/.test(s.who) ? s.who : s.by), code = s => F.POS_EN[s.by] && s.by !== 'CFI/HT' ? s.by : '';
    /* rows: alternatives (either/or reviewers) become one row */
    const rows = []; flow.steps.forEach((s, i) => { const last = rows[rows.length - 1]; if (last && s.onlyIf && last.steps[0].onlyIf && altPair(last.steps[last.steps.length - 1].onlyIf, s.onlyIf) && last.steps[0].act === s.act) last.steps.push(s); else rows.push({ steps: [s], first: i === 0 }); });
    const approving = rows.map((r, i) => i).filter(i => i > 0 && !rows[i].steps[0].closure), focal = approving.length ? approving[approving.length - 1] : -1;
    let day = 0, known = true, y = 0, body = '';
    const sub = wrap(['Effective ' + (meta.eff || 'not stated'), flow.srcRef ? 'Source: ' + flow.srcRef : ''].filter(Boolean).join('  ·  '), 118, 2);
    body += T(40, 44, meta.line.toUpperCase(), { s: 11, f: MUTED, w: 600, ls: '.06em' }) + T(40, 76, meta.title, { s: 24, w: 600 }) + sub.map((t, i) => T(40, 100 + i * 17, t, { s: 12, f: MUTED })).join('');
    y = 116 + sub.length * 17;
    const oval = (cy, t, c) => { const w = Math.max(96, Math.round(t.length * 7.4 + 40) & ~3); return `<rect x="${CX - w / 2}" y="${cy - 18}" width="${w}" height="36" rx="18" fill="${c ? '#e6f6ea' : '#fff'}" stroke="${c || INK}" stroke-width="1.2"/>` + T(CX, cy + 4.5, t, { a: 'middle', w: 600, f: c || INK }); };
    const arrow = (y1, y2) => `<line x1="${CX}" y1="${y1}" x2="${CX}" y2="${y2 - 2}" stroke="${SOFT}" stroke-width="1.4" marker-end="url(#d0f-a)"/>`;
    body += oval(y + 18, 'Start'); let from = y + 36; y += 36 + GAP;
    rows.forEach((r, ri) => {
      const s = r.steps[0], alt = r.steps.length > 1, cond = !alt && s.onlyIf && F.WHEN_EN[s.onlyIf] !== '' ? (F.WHEN_EN[s.onlyIf] || 'Conditional step') : '', isFocal = ri === focal;
      const eyebrow = s.closure ? ['CLOSURE', BLUE] : alt ? ['ONE REVIEWER', MUTED] : cond || /only$/i.test(s.note || '') ? ['CONDITIONAL', AMBER] : null;
      const act = wrap(s.sys && ri === focal ? 'Approve and sign' : s.act, 33, 4);
      /* left: who and when */
      const who = alt ? r.steps.map(x => (code(x) || role(x)) + ' — ' + (F.WHEN_EN[x.onlyIf] || 'conditional')) : wrap(role(s), 34, 2);
      const d = Number(s.days) || 0, when = s.when ? s.when : r.first ? (d ? `Day X → X+${d}  ·  ${d} working day${d > 1 ? 's' : ''}` : 'Day X') : s.days == null ? '' : d === 0 ? 'Same day' : known ? `X${day ? '+' + day : ''} → X+${day + d}  ·  ${d} working day${d > 1 ? 's' : ''}` : `Within ${d} working day${d > 1 ? 's' : ''}`;
      if (s.when || (!r.first && s.days == null)) known = false; day += d;
      const meta2 = [alt ? '' : code(s), when].filter(Boolean).join('  ·  ');
      /* right: the not-approved outcome, and any note */
      const rj = r.first || s.closure ? '' : s.sys ? (meta.noReturn ? 'Not approved: record closed, reason recorded' : 'Returned for revision on the same record, or not approved and closed') : s.reject === 'back' ? 'Returned to the previous step for correction' : /^\d+$/.test(String(s.reject)) ? 'Back to step ' + s.reject + ' for correction' : 'Closed; the originator is informed';
      const rjL = rj ? wrap(rj, 38, 2) : [], noteL = wrap(cond || s.note || '', 38, 3).filter(Boolean);
      const rightH = (rjL.length ? 16 + rjL.length * 15 : 0) + (noteL.length ? (rjL.length ? 10 : 0) + noteL.length * 15 : 0);
      const h = Math.max(56, (24 + act.length * 18 + (eyebrow ? 16 : 0) + 3) & ~3, (who.length * 17 + (meta2 ? 18 : 0) + 12 + 3) & ~3, (rightH + 12 + 3) & ~3), cy = y + h / 2;
      body += arrow(from, y);
      body += `<rect x="${BX}" y="${y}" width="${BW}" height="${h}" rx="10" fill="${isFocal ? '#f2f8ff' : '#fff'}" stroke="${isFocal ? BLUE : RULE}" stroke-width="${isFocal ? 1.6 : 1.2}"${eyebrow && eyebrow[0] === 'CONDITIONAL' ? ' stroke-dasharray="5 4"' : ''}/>`;
      body += `<circle cx="${BX + 28}" cy="${cy}" r="12" fill="${isFocal ? BLUE : TINT}"/>` + T(BX + 28, cy + 4.5, ri + 1, { a: 'middle', s: 12.5, w: 600, f: isFocal ? '#fff' : BLUE });
      let ty = cy - ((act.length * 18 + (eyebrow ? 16 : 0)) / 2) + 13;
      if (eyebrow) { body += T(BX + 52, ty - 2, eyebrow[0], { s: 10, w: 600, f: eyebrow[1], ls: '.08em' }); ty += 16; }
      body += act.map((t, i) => T(BX + 52, ty + i * 18, t, { s: 13.5, w: 600 })).join('');
      let ly = cy - ((who.length * 17 + (meta2 ? 18 : 0)) / 2) + 12;
      body += who.map((t, i) => T(LX, ly + i * 17, t, { a: 'end', s: 13, w: alt ? 400 : 600 })).join(''); if (meta2) body += T(LX, ly + who.length * 17 + 2, meta2, { a: 'end', s: 11.5, f: MUTED });
      if (rightH) { let ry = cy - rightH / 2 + 10;
        if (rjL.length) { const sy = ry - 4; body += `<line x1="${BX + BW + 8}" y1="${sy}" x2="${NX - 12}" y2="${sy}" stroke="${RED}" stroke-width="1" stroke-dasharray="3 3"/><circle cx="${NX - 12}" cy="${sy}" r="2.5" fill="${RED}"/>` + T(NX, ry, 'IF NOT APPROVED', { s: 10, w: 600, f: RED, ls: '.08em' }) + rjL.map((t, i) => T(NX, ry + 16 + i * 15, t, { s: 11.5, f: MUTED })).join(''); ry += 16 + rjL.length * 15 + 10; }
        body += noteL.map((t, i) => T(NX, ry + i * 15, t, { s: 11.5, f: cond || !rjL.length ? AMBER : MUTED })).join(''); }
      from = y + h; y += h + GAP;
    });
    body += arrow(from, y) + oval(y + 18, 'Complete · record filed', GREEN); y += 36;
    const H = y + 56, foot = ['X = the day the record is opened; working days', flow.confirmed ? '' : 'DRAFT — not yet confirmed by the process owner'].filter(Boolean).join('   ·   ');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="d0f-title d0f-desc" font-family="${FONT}"><title id="d0f-title">${esc(meta.title)} — workflow</title><desc id="d0f-desc">${esc(rows.length + ' steps from submission to filing: ' + rows.map(r => role(r.steps[0])).join(', ') + '.')}</desc><defs><marker id="d0f-a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1.5L8.5 5L1 8.5" fill="none" stroke="${SOFT}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></marker></defs><rect width="${W}" height="${H}" fill="#fff"/>` + body +
      T(40, H - 22, foot, { s: 10.5, f: flow.confirmed ? SOFT : AMBER }) + T(W - 40, H - 22, 'D-0507 Flight Training Co., Ltd.', { s: 10.5, f: SOFT, a: 'end' }) + '</svg>';
  };

  F.rejectText = (r, lang) => {
    const th = { new:'ไม่อนุมัติ · ปิดใบ · ผู้ส่งกรอกใบใหม่', back: 'ย้อนกลับให้แก้แล้วส่งใหม่', end: 'ปิดเรื่อง · แจ้งผลผู้ยื่น' };
    const en = { new:'Rejected · record closed · submitter creates a new record', back: 'back for correction', end: 'closed · applicant informed' };
    const M = (lang === 'en') ? en : th;
    if (M[r]) return M[r];
    return (lang === 'en' ? 'go to step ' : 'ไปขั้นที่ ') + r;
  };

  /**
   * ผังงานเป็น SVG — กล่องเรียงลงล่าง มีลูกศรเดินหน้า และลูกศรย้อนเมื่อไม่ผ่าน
   * วาดเองไม่ใช้ไลบรารี เพราะต้องพิมพ์ลงกระดาษ A4 ได้และต้องอยู่ในไฟล์เดียว
   * ตอนส่งออกเป็นชุดเอกสาร
   */
  F.svg = function (flow, opt) {
    opt = opt || {};
    const W = opt.width || 620, BW = 380, BH = 62, GAP = 42, X = 120;
    const n = flow.steps.length;
    const H = 56 + n * (BH + GAP) + 30;
    const esc = s => String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    let out = '';

    out += `<rect x="${X + BW / 2 - 60}" y="8" width="120" height="26" rx="13" fill="#1b3a5c"/>`;
    out += `<text x="${X + BW / 2}" y="26" text-anchor="middle" font-size="12.5" fill="#fff"
              font-weight="700">เริ่ม</text>`;

    flow.steps.forEach((s, i) => {
      const y = 56 + i * (BH + GAP);
      out += `<line x1="${X + BW / 2}" y1="${y - GAP + 4}" x2="${X + BW / 2}" y2="${y - 6}"
                stroke="#1b3a5c" stroke-width="1.6" marker-end="url(#ar)"/>`;
      out += `<rect x="${X}" y="${y}" width="${BW}" height="${BH}" rx="9"
                fill="#fff" stroke="#1b3a5c" stroke-width="1.6"/>`;
      out += `<circle cx="${X + 22}" cy="${y + BH / 2}" r="13" fill="#1b3a5c"/>`;
      out += `<text x="${X + 22}" y="${y + BH / 2 + 4.5}" text-anchor="middle" font-size="12.5"
                fill="#fff" font-weight="700">${s.n}</text>`;
      out += `<text x="${X + 44}" y="${y + 24}" font-size="13" font-weight="700"
                fill="#0d1b2a">${esc(s.by)}</text>`;
      out += `<text x="${X + 44}" y="${y + 42}" font-size="11.5" fill="#456">${esc(cut(s.act, 44))}</text>`;
      if (s.days) {
        out += `<rect x="${X + BW - 66}" y="${y + 12}" width="54" height="20" rx="10"
                  fill="#eaf2fb" stroke="#2a6fbe" stroke-width=".8"/>`;
        out += `<text x="${X + BW - 39}" y="${y + 26}" text-anchor="middle" font-size="10.5"
                  fill="#2a6fbe" font-weight="700">${s.days} วัน</text>`;
      }
      if (s.sign) {
        out += `<text x="${X + BW - 39}" y="${y + 50}" text-anchor="middle" font-size="9.5"
                  fill="#777">ลงนาม</text>`;
      }
      /* ลูกศรย้อนเมื่อไม่ผ่าน — วาดทางซ้ายของกล่อง ไม่ให้ทับเส้นเดินหน้า */
      if (s.reject === 'back' && i > 0) {
        const yb = y + BH / 2, yt = y - GAP - BH / 2;
        out += `<path d="M${X} ${yb} H${X - 46} V${yt} H${X - 4}"
                  fill="none" stroke="#b23" stroke-width="1.3" stroke-dasharray="4 3"
                  marker-end="url(#arr)"/>`;
        out += `<text x="${X - 50}" y="${(yb + yt) / 2}" text-anchor="end" font-size="9.5"
                  fill="#b23" transform="rotate(-90 ${X - 50} ${(yb + yt) / 2})">ไม่ผ่าน</text>`;
      }
    });

    const ey = 56 + n * (BH + GAP);
    out += `<line x1="${X + BW / 2}" y1="${ey - GAP + 4}" x2="${X + BW / 2}" y2="${ey - 6}"
              stroke="#1b3a5c" stroke-width="1.6" marker-end="url(#ar)"/>`;
    out += `<rect x="${X + BW / 2 - 70}" y="${ey}" width="140" height="26" rx="13" fill="#1fa35a"/>`;
    out += `<text x="${X + BW / 2}" y="${ey + 18}" text-anchor="middle" font-size="12.5"
              fill="#fff" font-weight="700">เสร็จ · เก็บเข้าแฟ้ม</text>`;

    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;height:auto"
      xmlns="http://www.w3.org/2000/svg" font-family="system-ui,-apple-system,sans-serif">
      <defs>
        <marker id="ar" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7"
          orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="#1b3a5c"/></marker>
        <marker id="arr" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6"
          orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="#b23"/></marker>
      </defs>${out}</svg>`;
  };

  function cut(s, n) {
    s = String(s || '');
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }

  global.Flow = F;
})(window);
