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
        n: i + 1, by: s.by, who: s.by, act: s.act,
        days: pick(own.days, i, s.days), sign: s.sign !== false,
        reject: pick(own.reject, i, s.reject || (i === 0 ? 'end' : 'back')), onlyIf: '',
      }));
      confirmed = own.confirmed === true && !!own.steps;
    }
    return {
      steps, src, confirmed,
      desc: own.desc || chain.desc || '',
      srcRef: own.src || '',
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
