/* ใบเสร็จ: ถ่ายรูปแล้วทำให้เหมือนสแกน + แยกข้อความที่อ่านได้เป็นช่องของฟอร์ม
 *
 *   RcptScan.open(file)            → canvas ของรูป (ย่อด้านยาวไม่เกิน 3000 px หมุนตาม EXIF โดยเบราว์เซอร์)
 *   RcptScan.suggest(canvas)       → มุมกระดาษสี่มุมที่ระบบเสนอ [[x,y]×4] เรียง บนซ้าย บนขวา ล่างขวา ล่างซ้าย (สัดส่วน 0–1)
 *   RcptScan.warp(canvas, quad, m) → canvas ที่ตัดขอบและดัดตรงแล้ว · m = 'bw' ขาวดำคมชัด | 'color' สีเดิม
 *   RcptScan.parse(text, today)    → { date, amount, vendor, vendorTaxId, docNo, vat, sure:{…}, notes:[…] }
 *
 * ทุกอย่างทำในเครื่องผู้ใช้ ไม่มีการส่งรูปออกจากไฟล์นี้ — การอ่านข้อความทำที่ตัวส่งออก (rcptOcr)
 * parse() ไม่แตะ DOM จึงทดสอบใน node ได้ (tests/rcpt-parse-check.mjs) */
(function (root) {
'use strict';
const MAXIN = 3000, OUT_SHORT = 1500, OUT_LONG = 4500;

function open(file) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const s = Math.min(1, MAXIN / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); ok(c);
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error('เปิดรูปนี้ไม่ได้ — ลองถ่ายใหม่หรือเลือกไฟล์ JPG/PNG')); };
    img.src = url;
  });
}

/* หามุมกระดาษ: ย่อเหลือ ~240 px แยกส่วนสว่าง (กระดาษ) จากพื้นหลังด้วยเกณฑ์ Otsu เอาก้อนสว่างที่ใหญ่ที่สุดซึ่งคลุมกลางภาพ
   แล้วใช้จุดสุดขอบสี่ทิศทแยงเป็นมุม · หาไม่ได้หรือได้ก้อนที่เล็ก/ใหญ่เกิน คืนทั้งรูป (ผู้ใช้ลากแก้เองได้เสมอ) */
const FULL = () => [[0.02, 0.02], [0.98, 0.02], [0.98, 0.98], [0.02, 0.98]];
function suggest(src) {
  try {
    const s = 240 / Math.max(src.width, src.height), w = Math.max(8, Math.round(src.width * s)), h = Math.max(8, Math.round(src.height * s));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently:true }); g.drawImage(src, 0, 0, w, h);
    return quadOf(g.getImageData(0, 0, w, h).data, w, h);
  } catch (e) { return FULL(); }
}
function quadOf(px, w, h) {
  const n = w * h, lum = new Uint8Array(n), hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) { const v = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8; lum[i] = v; hist[v]++; }
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sb = 0, wb = 0, best = 0, th = 127;
  for (let t = 0; t < 256; t++) { wb += hist[t]; if (!wb) continue; const wf = n - wb; if (!wf) break; sb += t * hist[t];
    const mb = sb / wb, mf = (sum - sb) / wf, v = wb * wf * (mb - mf) * (mb - mf); if (v > best) { best = v; th = t; } }
  // ก้อนสว่างที่ต่อกัน เริ่มจากกลางภาพ (คนถ่ายมักวางใบเสร็จไว้กลาง) — ถ้ากลางภาพมืด ลองจุดรอบ ๆ
  const seen = new Uint8Array(n), seeds = [[.5, .5], [.5, .4], [.5, .6], [.4, .5], [.6, .5], [.5, .3], [.5, .7]];
  let comp = null;
  for (const [fx, fy] of seeds) {
    const st = Math.round(fy * (h - 1)) * w + Math.round(fx * (w - 1));
    if (lum[st] <= th || seen[st]) continue;
    const q = [st]; seen[st] = 1; let k = 0;
    let a = [1e9, 0], b = [-1e9, 0], d = [-1e9, 0], e = [1e9, 0];      // min x+y · max x−y · max x+y · min x−y
    while (k < q.length) { const p = q[k++], x = p % w, y = (p - x) / w;
      if (x + y < a[0]) a = [x + y, p]; if (x - y > b[0]) b = [x - y, p]; if (x + y > d[0]) d = [x + y, p]; if (x - y < e[0]) e = [x - y, p];
      if (x > 0 && !seen[p - 1] && lum[p - 1] > th) { seen[p - 1] = 1; q.push(p - 1); }
      if (x < w - 1 && !seen[p + 1] && lum[p + 1] > th) { seen[p + 1] = 1; q.push(p + 1); }
      if (y > 0 && !seen[p - w] && lum[p - w] > th) { seen[p - w] = 1; q.push(p - w); }
      if (y < h - 1 && !seen[p + w] && lum[p + w] > th) { seen[p + w] = 1; q.push(p + w); } }
    if (!comp || q.length > comp.size) comp = { size:q.length, pts:[a[1], b[1], d[1], e[1]] };
  }
  if (!comp) return FULL();
  const frac = comp.size / n;
  if (frac < 0.12 || frac > 0.93) return FULL();
  const quad = comp.pts.map(p => [(p % w) / (w - 1), Math.floor(p / w) / (h - 1)]);
  return area(quad) < 0.1 ? FULL() : quad;
}
const area = q => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;

/* ตัดขอบ + ดัดตรง: คำนวณ homography จากสี่เหลี่ยมปลายทางไปยังสี่มุมในรูป แล้วอ่านสีกลับทีละจุด (bilinear) */
function homography(dw, dh, q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;                   // ปลายทาง (0,0)(dw,0)(dw,dh)(0,dh)
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9, g = (dx3 * dy2 - dx2 * dy3) / den, hh = (dx1 * dy3 - dx3 * dy1) / den;
  return [(x1 - x0 + g * x1) / dw, (x3 - x0 + hh * x3) / dh, x0, (y1 - y0 + g * y1) / dw, (y3 - y0 + hh * y3) / dh, y0, g / dw, hh / dh];
}
function warp(src, quad, mode) {
  const q = quad.map(p => [p[0] * (src.width - 1), p[1] * (src.height - 1)]), d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let dw = Math.max(d(q[0], q[1]), d(q[3], q[2])), dh = Math.max(d(q[0], q[3]), d(q[1], q[2]));
  const s = Math.min(1, OUT_SHORT / Math.min(dw, dh), OUT_LONG / Math.max(dw, dh));
  dw = Math.max(16, Math.round(dw * s)); dh = Math.max(16, Math.round(dh * s));
  const H = homography(dw, dh, q), sw = src.width, sh = src.height;
  const sp = src.getContext('2d', { willReadFrequently:true }).getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas'); out.width = dw; out.height = dh;
  const og = out.getContext('2d'), im = og.createImageData(dw, dh), op = im.data;
  for (let y = 0, o = 0; y < dh; y++) for (let x = 0; x < dw; x++, o += 4) {
    const z = H[6] * x + H[7] * y + 1; let u = (H[0] * x + H[1] * y + H[2]) / z, v = (H[3] * x + H[4] * y + H[5]) / z;
    u = u < 0 ? 0 : u > sw - 1.001 ? sw - 1.001 : u; v = v < 0 ? 0 : v > sh - 1.001 ? sh - 1.001 : v;
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4;
    for (let c = 0; c < 3; c++) op[o + c] = (sp[i + c] * (1 - fx) + sp[i + 4 + c] * fx) * (1 - fy) + (sp[j + c] * (1 - fx) + sp[j + 4 + c] * fx) * fy;
    op[o + 3] = 255;
  }
  if (mode !== 'color') clean(op, dw, dh);
  og.putImageData(im, 0, 0);
  return out;
}
/* ขาวดำคมชัด: หารแต่ละจุดด้วยความสว่างของพื้นกระดาษรอบ ๆ (ค่าสูงสุดในช่อง 1/24 ของด้านสั้น แล้วเกลี่ย)
   เงาและแสงไม่สม่ำเสมอจึงหาย พื้นขาวเรียบ ตัวหนังสือเข้มขึ้น */
function clean(op, w, h) {
  const cell = Math.max(8, Math.round(Math.min(w, h) / 24)), gw = Math.ceil(w / cell), gh = Math.ceil(h / cell), bg = new Float32Array(gw * gh);
  const n = w * h, lum = new Uint8Array(n);
  for (let i = 0; i < n; i++) lum[i] = (op[i * 4] * 77 + op[i * 4 + 1] * 150 + op[i * 4 + 2] * 29) >> 8;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const hist = new Uint16Array(256); let cnt = 0;
    for (let y = gy * cell, ye = Math.min(h, y + cell); y < ye; y += 2) for (let x = gx * cell, xe = Math.min(w, x + cell); x < xe; x += 2) { hist[lum[y * w + x]]++; cnt++; }
    let acc = 0, v = 255; for (; v > 0; v--) { acc += hist[v]; if (acc >= cnt * 0.1) break; }    // ราว percentile 90 = สีพื้นกระดาษ
    bg[gy * gw + gx] = Math.max(60, v);
  }
  const at = (gx, gy) => bg[Math.min(gh - 1, Math.max(0, gy)) * gw + Math.min(gw - 1, Math.max(0, gx))];
  for (let y = 0; y < h; y++) { const fy = y / cell - 0.5, gy = Math.floor(fy), ty = fy - gy;
    for (let x = 0; x < w; x++) { const fx = x / cell - 0.5, gx = Math.floor(fx), tx = fx - gx;
      const b = (at(gx, gy) * (1 - tx) + at(gx + 1, gy) * tx) * (1 - ty) + (at(gx, gy + 1) * (1 - tx) + at(gx + 1, gy + 1) * tx) * ty;
      let v = lum[y * w + x] / b;                         // 1 = พื้นกระดาษ
      v = v >= 0.92 ? 255 : v <= 0.45 ? 255 * v * 0.6 : 255 * (0.27 + (v - 0.45) / 0.47 * 0.73);
      const o = (y * w + x) * 4; op[o] = op[o + 1] = op[o + 2] = v; } }
}
function rotate(src) {                                                   // หมุนตามเข็ม 90°
  const c = document.createElement('canvas'); c.width = src.height; c.height = src.width;
  const g = c.getContext('2d'); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0); return c;
}

/* ───────── แยกข้อความ ───────── */
const TH_M = ['ม.ค', 'ก.พ', 'มี.ค', 'เม.ย', 'พ.ค', 'มิ.ย', 'ก.ค', 'ส.ค', 'ก.ย', 'ต.ค', 'พ.ย', 'ธ.ค'];
const TH_F = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const EN_M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const thaiDigits = s => s.replace(/[๐-๙]/g, d => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(d)));
const taxOk = d => { if (!/^\d{13}$/.test(d)) return false; let s = 0; for (let i = 0; i < 12; i++) s += +d[i] * (13 - i); return (11 - s % 11) % 10 === +d[12]; };
const pad = n => String(n).padStart(2, '0');
function year(y, len) { y = +y; if (len <= 2) { y += y >= 50 ? 2500 : 2000; } return y > 2400 ? y - 543 : y; }   // ปี 2 หลัก ≥ 50 ถือเป็น พ.ศ. 25xx
function mkDate(y, m, d, today) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const t = new Date(Date.UTC(y, m - 1, d)); if (t.getUTCMonth() !== m - 1) return null;
  const now = today ? new Date(today + 'T00:00:00Z') : new Date(), diff = (now - t) / 864e5;
  return diff >= -1 && diff <= 500 ? y + '-' + pad(m) + '-' + pad(d) : null;      // ไม่ใช่วันในอนาคต และไม่เก่ากว่า ~16 เดือน
}
function dates(text, today) {
  const out = [], push = (i, v) => { if (v) out.push([i, v]); };
  let m;
  const r1 = /(?<!\d)(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{4}|\d{2})(?!\d)/g;
  while ((m = r1.exec(text))) push(m.index, mkDate(year(m[3], m[3].length), +m[2], +m[1], today));
  const r2 = /(?<!\d)(\d{4})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{1,2})(?!\d)/g;
  while ((m = r2.exec(text))) push(m.index, mkDate(year(m[1], 4), +m[2], +m[3], today));
  const mon = s => { const k = s.toLowerCase().replace(/\.$/, ''); let i = TH_F.findIndex(x => x.startsWith(s) || s.startsWith(x)); if (i < 0) i = TH_M.indexOf(s.replace(/\.$/, '')); if (i < 0) i = EN_M.indexOf(k.slice(0, 3)); return i + 1; };
  const r3 = /(?<!\d)(\d{1,2})\s*([ก-๙.]{3,12}|[A-Za-z]{3,9}\.?)\s*,?\s*(\d{4}|\d{2})(?!\d)/g;
  while ((m = r3.exec(text))) push(m.index, mkDate(year(m[3], m[3].length), mon(m[2]), +m[1], today));
  const r4 = /([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})(?!\d)/g;
  while ((m = r4.exec(text))) push(m.index, mkDate(year(m[3], 4), mon(m[1]), +m[2], today));
  return out.sort((a, b) => a[0] - b[0]);
}
const NUM = /(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d+)(\.\d{2})(?!\d)/g;
const numOf = s => Number(s.replace(/,/g, ''));
/* คำที่บอกยอดที่ต้องจ่าย เรียงจากชัดที่สุด — เจอคำกลุ่มแรกก่อนใช้กลุ่มนั้น */
const TOTAL_KEYS = [
  /(ยอด(?:เงิน)?สุทธิ|จำนวนเงินรวมทั้งสิ้น|รวม(?:เงิน)?ทั้งสิ้น|ยอดชำระ(?:ทั้งสิ้น)?|ยอดที่ต้องชำระ|grand\s*total|amount\s*due|net\s*(?:total|amount)|total\s*due|total\s*amount)/i,
  /(รวมเป็นเงิน|รวมเงิน|ยอดรวม|จำนวนเงินรวม|(?<![a-z])total(?![a-z])|สุทธิ)/i,
  /((?<![a-z])amount(?![a-z])|จำนวนเงิน|เงินสด|cash)/i
];
const NOT_TOTAL = /(vat|ภาษี|ส่วนลด|discount|เงินทอน|change|ทอน|ก่อน|before|sub\s*total|subtotal|มูลค่า)/i;
function amountOf(lines) {
  for (let k = 0; k < TOTAL_KEYS.length; k++) {
    const hits = [];
    lines.forEach((ln, i) => { if (!TOTAL_KEYS[k].test(ln) || NOT_TOTAL.test(ln)) return;
      let nums = [...ln.matchAll(NUM)].map(m => numOf(m[0]));
      if (!nums.length && lines[i + 1] && !NOT_TOTAL.test(lines[i + 1])) nums = [...lines[i + 1].matchAll(NUM)].map(m => numOf(m[0]));
      if (nums.length) hits.push(nums[nums.length - 1]); });
    const ok = hits.filter(v => v > 0 && v < 1e7);
    if (ok.length) return { v: k === 2 ? Math.max(...ok) : ok[ok.length - 1], sure: k < 2 };
  }
  const all = lines.filter(l => !NOT_TOTAL.test(l)).flatMap(l => [...l.matchAll(NUM)].map(m => numOf(m[0]))).filter(v => v > 0 && v < 1e7);
  /* ตัวอ่านมักคืนป้ายกับตัวเลขคนละช่วง (อ่านเป็นคอลัมน์) จับคู่คำกับยอดไม่ได้ — ยอดที่ต้องจ่ายมักซ้ำอย่างน้อยสองครั้ง (รวม · ชำระ)
     จึงเลือกยอดมากสุดที่ซ้ำ ถ้าไม่มีที่ซ้ำเลือกยอดมากสุด · ทั้งสองกรณีติดป้ายให้ผู้ใช้ตรวจ */
  if (!all.length) return null;
  const twice = all.filter(v => all.indexOf(v) !== all.lastIndexOf(v));
  return { v: Math.max(...(twice.length ? twice : all)), sure:false };
}
const HEAD = /(ใบเสร็จ|ใบกำกับ|receipt|tax\s*invoice|invoice|ต้นฉบับ|สำเนา|original|copy|เลขประจำตัว|tax\s*id|โทร|tel|www\.|http|@|วันที่|date|เลขที่|no\.|pos|cashier|พนักงาน|ขอบคุณ|thank)/i;
const FIRM = /(บริษัท|หจก|ห้างหุ้นส่วน|ร้าน|โรงแรม|สถานีบริการ|co\.?,?\s*ltd|limited|company|corp|inc\.?|hotel|shop|store|restaurant|cafe|coffee|ปั๊ม|ปตท|shell|บางจาก|7-eleven|เซเว่น)/i;
function vendorOf(lines) {
  const top = lines.slice(0, 12).filter(l => l.length >= 3 && l.length <= 80 && /[A-Za-zก-๙]{3}/.test(l));
  const firm = top.find(l => FIRM.test(l) && !/^(ใบเสร็จ|ใบกำกับ|receipt|tax\s*invoice)/i.test(l));
  if (firm) return { v: firm.replace(/\s{2,}/g, ' ').trim(), sure:true };
  const first = top.find(l => !HEAD.test(l) && !/\d{4,}/.test(l));
  return first ? { v: first.trim(), sure:false } : null;
}
function docNoOf(text) {
  const m = /(?:เลขที่(?:ใบเสร็จ|ใบกำกับ(?:ภาษี)?|เอกสาร)?|(?:receipt|invoice|inv|bill|doc(?:ument)?|tax\s*inv(?:oice)?)\.?\s*(?:no|number|#)|(?<![a-z])no|ref(?:erence)?\.?\s*(?:no)?)\s*[.:#]*\s*([A-Z0-9][A-Z0-9\/\-]{3,29})/i.exec(text);
  return m && /\d/.test(m[1]) && !/^\d{13}$/.test(m[1]) ? m[1].replace(/[-\/]+$/, '') : '';
}
function parse(raw, today) {
  const text = thaiDigits(String(raw || '')).replace(/\r/g, '').replace(/\u0E4D\u0E32/g, '\u0E33'),      // ตัวอ่านของ Google คืนสระอำเป็นสองตัว (นิคหิต + สระอา)
         lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  const out = { sure:{}, notes:[] };
  if (!lines.length) return out;
  const ids = [...new Set([...text.matchAll(/(?<!\d)(\d[\d\- ]{11,18}\d)(?!\d)/g)].map(m => m[1].replace(/\D/g, '')).filter(taxOk))];
  if (ids.length) { out.vendorTaxId = ids[0]; out.sure.vendorTaxId = ids.length === 1;
    if (ids.length > 1) out.notes.push('พบเลขผู้เสียภาษีมากกว่าหนึ่งเลข ระบบเลือกเลขแรก — ตรวจว่าเป็นของผู้ขาย ไม่ใช่ของผู้ซื้อ'); }
  const ds = dates(text, today);
  if (ds.length) { const near = ds.find(d => /(วันที่|date)/i.test(text.slice(Math.max(0, d[0] - 24), d[0]))); out.date = (near || ds[0])[1];
    out.sure.date = !!near || new Set(ds.map(d => d[1])).size === 1; }
  const a = amountOf(lines); if (a) { out.amount = Math.round(a.v * 100) / 100; out.sure.amount = a.sure; }
  const v = vendorOf(lines); if (v) { out.vendor = v.v.slice(0, 200); out.sure.vendor = v.sure; }
  const dn = docNoOf(text); if (dn) { out.docNo = dn.slice(0, 60); out.sure.docNo = true; }
  if (out.vendorTaxId && /(ใบกำกับภาษี|tax\s*invoice)/i.test(text) && /(vat|ภาษีมูลค่าเพิ่ม)/i.test(text) && !/(อย่างย่อ|abb(?:reviated|\.)?\s*tax)/i.test(text)) { out.vat = true; out.sure.vat = true; }
  return out;
}

/* ตรวจเบื้องต้นว่าใบเสร็จออกในนามบริษัทถูกต้องไหม — เทียบข้อความที่อ่านได้กับชื่อ เลขผู้เสียภาษี และที่อยู่ที่ผู้ดูแลตั้งไว้
   ตัดช่องว่างและเครื่องหมายออกก่อนเทียบ (ตัวอ่านคืนช่องว่างไม่แน่นอน) · ที่อยู่เทียบทีละส่วนตามที่พิมพ์คั่นด้วยช่องว่างหรือจุลภาค
   ผลเป็นคำเตือนให้คนดูใบเสร็จประกอบ ไม่ได้ตัดสินแทน: ตัวอ่านอ่านผิดได้ และใบเสร็จอย่างย่อไม่มีชื่อผู้ซื้อ
   คืน null เมื่อยังไม่ได้ตั้งข้อมูลบริษัท หรือข้อความสั้นเกินจะตรวจ */
const bNorm = s => thaiDigits(String(s || '')).replace(/\u0E4D\u0E32/g, '\u0E33').toLowerCase().replace(/[\s.,;:()\[\]\-\/\\'"_|]+/g, '');
/* คำนำหน้าส่วนของที่อยู่และตัวย่อที่ใบเสร็จมักพิมพ์ — "หมู่ 4" บนทะเบียน อาจเป็น "ม.4" หรือ "หมู่ที่ 4" บนใบเสร็จ */
const B_PRE = [['หมู่ที่', ['หมู่ที่', 'หมู่', 'ม']], ['หมู่', ['หมู่ที่', 'หมู่', 'ม']], ['ตำบล', ['ตำบล', 'ต']], ['แขวง', ['แขวง']], ['อำเภอ', ['อำเภอ', 'อ']], ['เขต', ['เขต']],
  ['จังหวัด', ['จังหวัด', 'จ']], ['ถนน', ['ถนน', 'ถ']], ['ซอย', ['ซอย', 'ซ']], ['เลขที่', ['เลขที่', '']]];
const B_ABBR = { 'ต': 'ตำบล', 'อ': 'อำเภอ', 'จ': 'จังหวัด', 'ถ': 'ถนน', 'ซ': 'ซอย', 'ม': 'หมู่' };
function bParts(addr) {
  const raw = String(addr || '').split(/[\s,]+/).map(x => x.trim()).filter(Boolean), out = [];
  for (let i = 0; i < raw.length; i++) { let t = raw[i];
    const ab = /^([ตอจถซม])\.(.*)$/.exec(t); if (ab) t = B_ABBR[ab[1]] + ab[2];      // พิมพ์ย่อไว้ในทะเบียน (ต.บางพลี) = ตำบลบางพลี
    if (B_PRE.some(p => bNorm(t) === bNorm(p[0])) && raw[i + 1]) t += raw[++i];      // "หมู่" "4" → "หมู่4"
    if (/^(กทม\.?|กรุงเทพฯ?)$/.test(t)) t = 'กรุงเทพมหานคร';
    if (bNorm(t).length >= 2) out.push(t); }
  return out;
}
function bHas(text, part) {
  const n = bNorm(part), pre = B_PRE.find(p => n.startsWith(bNorm(p[0])) && n.length > bNorm(p[0]).length);
  if (text.includes(n)) return true;
  if (/^กรุงเทพ/.test(n)) return /กรุงเทพ|กทม|bangkok/.test(text);
  if (!pre) return false;
  const rest = n.slice(bNorm(pre[0]).length);
  return pre[1].some(v => v && text.includes(v + rest)) || (rest.length >= 6 && text.includes(rest));      // ชื่อสั้นและเลขหมู่ต้องมีคำนำหน้า ไม่งั้นเลข 4 หรือคำสั้น ๆ ที่ใดในใบก็นับว่าตรง
}
/* ที่อยู่ภาษาอังกฤษ — คั่นส่วนด้วยจุลภาค · คำบอกชนิด (Road/Rd. · Moo/M. · Sub-district/Tambon · District/Amphoe · Province) พิมพ์ต่างกันได้ เทียบที่ชื่อ */
const B_EN = /^(moo|mu|m|village|road|rd|soi|lane|street|st|subdistrict|tambon|tambol|t|khwaeng|district|amphoe|amphur|a|khet|province|changwat|no|thailand)$/;
function bPartsEn(addr) {
  const a = String(addr || '').trim(); if (!a) return [];
  const segs = a.includes(',') ? a.split(',') : a.split(/\s+/), out = [];
  segs.forEach(g => { const m = /^(.*?)\b((?:moo|mu|m\.?|village)\s*(?:no\.?\s*)?\d+)\b(.*)$/i.exec(g);      // "99/9 Moo 4" = เลขที่ กับ หมู่ แยกกันเทียบ
    (m ? [m[1], m[2], m[3]] : [g]).forEach(x => out.push(x.trim())); });
  return out.filter(x => (bNorm(x).length >= 2 || /\d/.test(x)) && !/^thailand$/i.test(x));
}
function bHasEn(text, part) {
  const n = bNorm(part); if (text.includes(n)) return true;
  const words = part.toLowerCase().replace(/sub-?\s?district/g, 'subdistrict').split(/[\s.]+/).filter(Boolean), kind = words.filter(w => B_EN.test(w)), core = words.filter(w => !B_EN.test(w)).map(bNorm).join('');
  if (!kind.length || !core) return false;
  if (/^\d+$/.test(core)) return kind.some(k => /^(moo|mu|m|village)$/.test(k)) && ['moo', 'mu', 'm', 'หมู่', 'หมู่ที่', 'ม'].some(v => text.includes(v + core));
  return core.length >= 4 && text.includes(core);
}
function bName(n) { return bNorm(n).replace(/^บริษัท/, '').replace(/(จำกัด|มหาชน)+$/, '').replace(/(company|co)?(limited|ltd)$/, ''); }
function buyerCheck(raw, co) {
  co = co || {}; const tax = String(co.taxId || '').replace(/\D/g, ''), names = [co.name, co.nameEn].map(bName).filter(n => n.length >= 4), th = bParts(co.addr), en = bPartsEn(co.addrEn);
  if (!tax && !names.length && !th.length && !en.length) return null;
  const text = bNorm(raw); if (text.length < 20) return null;
  /* ตั้งที่อยู่ไว้ทั้งสองภาษา — ใช้ภาษาที่ตรงกับใบเสร็จมากกว่า (ใบเสร็จพิมพ์ภาษาเดียว) */
  const run = (list, has) => { const miss = []; return { n: list.filter(t => { const ok = has(text, t); if (!ok) miss.push(t.slice(0, 40)); return ok; }).length, all: list.length, miss }; };
  const A1 = run(th, bHas), A2 = run(en, bHasEn), pick = !th.length ? A2 : !en.length ? A1 : (A2.n / A2.all > A1.n / A1.all ? A2 : A1), parts = { length: pick.all }, miss = pick.miss, hitP = pick.n;
  const out = { tax: !!tax && text.includes(tax), name: names.some(n => text.includes(n)), hit: hitP, all: parts.length, miss: miss.slice(0, 8) };
  const full = (!tax || out.tax) && (!names.length || out.name) && hitP === parts.length;
  out.v = full ? 'ok' : (!out.tax && !out.name && hitP < Math.max(parts.length, 1)) ? 'none' : 'part';      // ไม่มีทั้งชื่อและเลข = ใบนี้ไม่ได้ออกในนามบริษัท ส่วนของที่อยู่ที่บังเอิญตรงไม่นับ
  return out;
}

const api = { open, suggest, quadOf, warp, rotate, parse, taxOk, buyerCheck, full:FULL };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RcptScan = api;
})(typeof window !== 'undefined' ? window : globalThis);
