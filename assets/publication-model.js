(function(g){'use strict';
const ANCHOR = Date.UTC(2020, 0, 2), DAY = 86400000, CYCLE = 28 * DAY;
function airacRange(id){
  const m = /^(\d{2})(\d{2})$/.exec(String(id||''));
  if (!m) return null;
  const year = 2000 + +m[1], n = +m[2];
  let t = ANCHOR;
  while (new Date(t).getUTCFullYear() < year) t += CYCLE;
  if (new Date(t).getUTCFullYear() !== year) return null;
  t += (n - 1) * CYCLE;
  const from = new Date(t), to = new Date(t + CYCLE - DAY);
  if (from.getUTCFullYear() !== year) return null;      // เลขรอบเกินที่ปีนั้นมี
  return { from: from.toISOString().slice(0,10), to: to.toISOString().slice(0,10) };
}

function state(p,options={}){
  const today=()=>options.today||new Date().toISOString().slice(0,10);
  if (!p) return { k:'none', t:{th:'ยังไม่มี',en:'Missing'} };
  if (p.cat === 'chart'){
    if(options.source!=='live')return {k:'unknown',t:{th:options.source==='loading'?'กำลังตรวจสถานะ':'ไม่ทราบสถานะ',en:options.source==='loading'?'Checking status':'Status unknown'}};
    const c = airacRange(p.airac);
    // ยังไม่เคยดึง — ต่างจาก "ดึงแล้วแต่หมดรอบ" ต้องแยกให้ออก ไม่งั้นอ่านผิดว่าปลอดภัย
    if (!c) return { k:'none', t:{th:'ยังไม่ดึง',en:'Not synced'} };
    const t = today();
    if (t > c.to)   return { k:'out',  t:{th:'หมดรอบแล้ว',en:'Expired'}, sub:c.to };
    if (t < c.from) return { k:'next', t:{th:'ยังไม่ถึงกำหนด',en:'Not yet effective'}, sub:c.from };
    const days = Math.round((new Date(c.to) - new Date(t)) / DAY);
    if (days <= 7) return { k:'soon', t:{th:'เหลือ '+days+' วัน',en:days+' days left'}, sub:c.to };
    return { k:'ok', t:{th:'ใช้อยู่',en:'Current'}, sub:c.to };
  }
  if (!p.file) return { k:'none', t:{th:'ยังไม่มีไฟล์',en:'No file'} };
  if (!p.ed)   return { k:'none', t:{th:'ยังไม่ออกฉบับ',en:'Not issued'} };
  return { k:'ok', t:{th:'ใช้อยู่',en:'Current'} };
}
const api={airacRange,state};g.D0507PublicationModel=api;if(g.D0507)g.D0507.publicationState=state;if(typeof module!=='undefined')module.exports=api;
})(typeof window==='undefined'?globalThis:window);
