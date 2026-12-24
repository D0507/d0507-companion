/* Built from staging/qms by staging/qms_build.py */
(() => {
'use strict';
const taskIdPattern = /^[A-Za-z0-9_-]{1,80}$/;
const personId = uid => uid;

function openTaskFor(task, state, person) {
  return task.src === 'hub' && task.st !== 'done' &&
    (task.who === person || (task.kind === 'meet' && task.att?.includes(person)) ||
      (task.out?.pending && task.out.approver === person)) &&
    !state.projects.some(project => project.id === task.proj && project.status === 'draft');
}



// IDs are derived only from the authenticated Forms directory, never by name.
function accountPeople(users) {
  return users.filter(u=>u && typeof u.id==='string' && u.id && u.active && u.qmsEligible)
    .map(u=>({id:personId(u.id),uid:u.id,name:u.name||u.id,pos:(u.positions||[]).join(' · '),
      role:({CMM:'cmm',MM:'mm',ACM:'mgt',HT:'ht',SM:'sms'}[u.positions?.find(p=>['CMM','MM','ACM','HT','SM'].includes(p))]||(u.admin === true ? 'admin' : 'staff')),active:true}));
}
function auditAssignments(state,users){
  const accounts=new Set(accountPeople(users).map(u=>u.id));
  const rows=[];
  for(const p of state.projects||[]) {
    if(p.owner&&!accounts.has(p.owner))rows.push({type:'project',id:p.id,title:p.title,person:p.owner});
    for(const person of p.members||[])if(person!==p.owner&&!accounts.has(person))rows.push({type:'member',id:p.id,title:p.title,person});
  }
  for(const t of state.tasks||[])if(t.src==='hub'){
    if(t.who&&!accounts.has(t.who))rows.push({type:'task',id:t.id,title:t.title,person:t.who});
    if(t.out?.approver&&!accounts.has(t.out.approver))rows.push({type:'approval',id:t.id,title:t.title,person:t.out.approver});
  }
  return rows;
}

/* QMS storage for the real site: one database document per item, shared by everyone who may open QMS.
 * The workspace keeps changing its own copy (S) and calls save(); only the items that differ are written, together
 * with one log entry. Every item carries a revision, so a change made on top of an older copy is refused, never merged silently.
 * How the page looks (list/board, column widths, the unsent review note) stays in this browser. */
const KINDS = {tasks: 'qmsTasks', projects: 'qmsProjects', exp: 'qmsExpiry', leave: 'qmsLeave', ac: 'qmsAircraft',
  reports: 'qmsReports', camo: 'qmsCamo', amp: 'qmsTemplates', hol: 'qmsSettings'};
const MAPS = ['camo', 'amp'], NAMES = {tasks: 'งาน', projects: 'โครงการ', exp: 'วันหมดอายุ', leave: 'วันลา', ac: 'เครื่องบิน',
  reports: 'รายงาน', camo: 'CAMO', amp: 'ชุดมาตรฐาน', hol: 'วันหยุดบริษัท'};

const emptyState = () => ({tasks: [], projects: [], exp: [], leave: [], ac: [], reports: [], camo: {}, amp: {}, hol: {}});

/* who has something to do on a task: what the inbox on the first page asks for */
function openFor(task, S) {
  if (task.st === 'done' || S.projects.some(p => p.id === task.proj && p.status === 'draft')) return [];
  return [...new Set([task.who, ...(task.kind === 'meet' ? task.att || [] : []), task.out?.pending ? task.out.approver : ''])].filter(Boolean).sort();
}

function* entries(S) {
  for (const kind of Object.keys(KINDS)) {
    if (kind === 'hol') { if (Object.keys(S.hol).length) yield ['hol', 'company', S.hol]; }
    else if (MAPS.includes(kind)) for (const id of Object.keys(S[kind])) yield [kind, id, S[kind][id]];
    else for (const item of S[kind]) yield [kind, item.id, item];
  }
}

function put(S, kind, id, value) {
  const list = S[kind];
  const at = Array.isArray(list) ? list.findIndex(x => x.id === id) : -1;
  const current = kind === 'hol' ? S.hol : Array.isArray(list) ? list[at] : list[id];
  if (value === null) {
    if (kind === 'hol') for (const k of Object.keys(S.hol)) delete S.hol[k];
    else if (Array.isArray(list)) { if (at >= 0) list.splice(at, 1); }
    else delete list[id];
  } else if (current) {            // same object, so a page holding it keeps seeing the current values
    for (const k of Object.keys(current)) delete current[k];
    Object.assign(current, value);
  } else if (Array.isArray(list)) list.push(value);
  else list[id] = value;
}

function createStore({db, uid, name, reports, viewKey, stamp, busy = () => false, normalise = () => {}, changed = () => {}, status = () => {}}) {
  const S = emptyState(), base = new Map(), server = new Map(), held = new Map(), queue = [], stops = [];
  const kinds = Object.keys(KINDS).filter(k => k !== 'reports' || reports);
  const keyOf = (kind, id) => kind + '/' + id;
  const image = (kind, item) => JSON.stringify(item) + (kind === 'tasks' ? '|' + openFor(item, S) : '');
  const titleOf = (kind, item, id) => String(kind === 'reports' ? 'Management review ' + (item?.at || '') : item?.title || item?.kind && (item.kind + ' · ' + item.subj) || item?.reg || item?.name || NAMES[kind]).slice(0, 160) || id;
  let running = false, waiting = 0, stopped = false;

  function rebase() { base.clear(); for (const [kind, id, item] of entries(S)) base.set(keyOf(kind, id), image(kind, item)); }
  function settle() { normalise(S); rebase(); }
  function take(kind, id, row) { server.set(keyOf(kind, id), row); put(S, kind, id, row.gone ? null : JSON.parse(row.json)); }
  const rowOf = data => ({rev: data.rev, log: data.log, gone: data.gone, json: JSON.stringify(data.d)});

  function applyHeld() {
    if (!held.size || busy() || queue.length || stopped) return;
    for (const [key, [kind, id, row]] of held) if (row.rev > (server.get(key)?.rev || 0)) take(kind, id, row);
    held.clear(); settle(); changed();
  }
  function listen(kind) {
    return new Promise((ok, fail) => {
      let first = true;
      stops.push(db.collection(KINDS[kind]).onSnapshot(snap => {
        for (const c of snap.docChanges()) {
          if (c.type === 'removed') continue;
          const key = keyOf(kind, c.doc.id), row = rowOf(c.doc.data());
          if (c.doc.metadata.hasPendingWrites || row.rev <= (server.get(key)?.rev || 0)) continue;
          if (first) take(kind, c.doc.id, row); else held.set(key, [kind, c.doc.id, row]);
        }
        if (first) { first = false; ok(); } else applyHeld();
      }, error => { if (first) fail(error); else status('lost'); }));
    });
  }

  function save() {
    const seen = new Set(), changes = [];
    for (const [kind, id, item] of entries(S)) {
      const key = keyOf(kind, id), now = image(kind, item), was = base.get(key);
      seen.add(key);
      if (now === was) continue;
      const before = was ? JSON.parse(was.slice(0, kind === 'tasks' ? was.lastIndexOf('|') : undefined)) : {};
      changes.push({kind, id, key, d: JSON.parse(JSON.stringify(item)), gone: false, open: kind === 'tasks' ? openFor(item, S) : null, title: titleOf(kind, item, id),
        what: was ? [...new Set([...Object.keys(before), ...Object.keys(item)])].filter(k => JSON.stringify(before[k]) !== JSON.stringify(item[k])).slice(0, 30) : ['สร้าง']});
      base.set(key, now);
    }
    for (const [key, was] of [...base]) if (!seen.has(key)) {
      const kind = key.slice(0, key.indexOf('/')), id = key.slice(key.indexOf('/') + 1);
      const d = JSON.parse(was.slice(0, kind === 'tasks' ? was.lastIndexOf('|') : undefined));
      changes.push({kind, id, key, d, gone: true, open: kind === 'tasks' ? [] : null, title: titleOf(kind, d, id), what: ['ลบ']});
      base.delete(key);
    }
    try { const view = {}; for (const k of Object.keys(S)) if (!(k in KINDS)) view[k] = S[k]; localStorage.setItem(viewKey, JSON.stringify(view)); } catch {}
    if (changes.length) { queue.push({log: db.collection('qmsLog').doc().id, changes}); void flush(); }
  }

  function commit(batch) {
    return db.runTransaction(async tx => {
      const refs = batch.changes.map(c => db.collection(KINDS[c.kind]).doc(c.id));
      const docs = await Promise.all(refs.map(r => tx.get(r)));
      if (docs.length && docs.every(d => d.exists && d.data().log === batch.log)) return;   // saved already, only the answer was lost
      if (docs.some((d, i) => (d.exists ? d.data().rev : 0) !== (server.get(batch.changes[i].key)?.rev || 0))) throw Object.assign(Error('conflict'), {conflict: true});
      batch.changes.forEach((c, i) => tx.set(refs[i], {d: c.d, rev: (server.get(c.key)?.rev || 0) + 1, by: uid, at: stamp(), log: batch.log, gone: c.gone, ...(c.open ? {open: c.open} : {})}));
      tx.set(db.collection('qmsLog').doc(batch.log), {uid, name, at: stamp(), items: batch.changes.map(c => ({c: KINDS[c.kind], id: c.id, title: c.title, what: c.what}))});
    });
  }
  async function reload(batches) {
    const touched = new Map(batches.flatMap(b => b.changes).map(c => [c.key, c]));
    for (const c of touched.values()) {
      const doc = await db.collection(KINDS[c.kind]).doc(c.id).get({source: 'server'});
      if (doc.exists) take(c.kind, c.id, rowOf(doc.data()));
      else { server.delete(c.key); put(S, c.kind, c.id, null); }
      held.delete(c.key);
    }
    settle(); changed();
  }
  async function flush() {
    if (running || stopped) return;
    running = true; clearTimeout(waiting);
    try {
      while (queue.length) {
        const batch = queue[0];
        status('saving');
        try {
          await commit(batch);
          for (const c of batch.changes) server.set(c.key, {rev: (server.get(c.key)?.rev || 0) + 1, log: batch.log, gone: c.gone, json: JSON.stringify(c.d)});
          queue.shift();
        } catch (error) {
          const refused = error.conflict || ['permission-denied', 'invalid-argument', 'failed-precondition', 'aborted'].includes(error.code);
          if (!refused) { status('offline'); waiting = setTimeout(flush, 15000); return; }
          while (queue.length) await reload(queue.splice(0));   // later changes were made on top of the refused one
          status(error.conflict || error.code === 'aborted' ? 'conflict' : 'denied', batch.changes.map(c => c.title));
          return;
        }
      }
      status('saved');
    } catch { status('offline'); waiting = setTimeout(flush, 15000); } finally { running = false; applyHeld(); }
  }

  return {
    S, save, flush, applyHeld, rebase, pending: () => queue.length,
    async open() {
      try { Object.assign(S, JSON.parse(localStorage.getItem(viewKey)) || {}, emptyState()); } catch {}
      await Promise.all(kinds.map(listen));
      for (const kind of kinds) if (Array.isArray(S[kind])) S[kind].sort((a, b) => a.id < b.id ? -1 : 1);
      settle();
    },
    stop() { stopped = true; clearTimeout(waiting); stops.forEach(f => f()); },
  };
}

// Ported from the D0507 QMS Companion prototype.

function workspace({ store, users, names }) {
  const DAY = 864e5,
    HR = 36e5;
  const today = () => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  };
  function ymd(d) {
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }
  const addD = (n) => {
    const d = today();
    d.setDate(d.getDate() + n);
    return ymd(d);
  };
  function parse(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const shiftD = (s, n) => {
    const d = parse(s);
    d.setDate(d.getDate() + n);
    return ymd(d);
  };
  const startOf = (t) => (t.start && t.start <= t.due ? t.start : shiftD(t.due, -4));
  // วันหยุดราชการ/ธนาคาร — [ชื่อ, 1=วันที่แน่นอน/ประกาศแล้ว, 0=รอยืนยันจากประกาศ ครม./ธปท.]
  const HOL0 = {
    '2026-10-13': ['วันนวมินทรมหาราช', 1],
    '2026-10-23': ['วันปิยมหาราช', 1],
    '2026-12-07': ['ชดเชยวันพ่อแห่งชาติ', 1],
    '2026-12-10': ['วันรัฐธรรมนูญ', 1],
    '2026-12-31': ['วันสิ้นปี', 1],
    '2027-01-01': ['วันขึ้นปีใหม่', 1],
    '2027-02-22': ['ชดเชยวันมาฆบูชา', 1],
    '2027-04-06': ['วันจักรี', 1],
    '2027-04-13': ['วันสงกรานต์', 1],
    '2027-04-14': ['วันสงกรานต์', 1],
    '2027-04-15': ['วันสงกรานต์', 1],
    '2027-05-03': ['ชดเชยวันแรงงาน', 1],
    '2027-05-04': ['วันฉัตรมงคล', 1],
    '2027-05-20': ['วันวิสาขบูชา', 0],
    '2027-06-03': ['วันเฉลิมฯ พระราชินี', 1],
    '2027-07-19': ['วันเข้าพรรษา / ชดเชยอาสาฬหบูชา', 0],
    '2027-07-20': ['ชดเชยวันอาสาฬหบูชา (ราชการ)', 0],
    '2027-07-28': ['วันเฉลิมฯ ร.10', 1],
    '2027-08-12': ['วันแม่แห่งชาติ', 1],
    '2027-10-13': ['วันนวมินทรมหาราช', 1],
    '2027-10-25': ['ชดเชยวันปิยมหาราช', 1],
    '2027-12-06': ['ชดเชยวันพ่อแห่งชาติ', 1],
    '2027-12-10': ['วันรัฐธรรมนูญ', 1],
    '2027-12-31': ['วันสิ้นปี', 1],
  };
  let CH = {};
  const holName = (s) => CH[s] || (HOL0[s] && HOL0[s][0]) || '';
  const isSatSun = (s) => {
    const g = parse(s).getDay();
    return g === 0 || g === 6;
  };
  let CD = false; // true = นับวันปฏิทิน (ตั้งค่าต่อโครงการ)
  const isWE = (s) => !CD && (isSatSun(s) || !!holName(s));
  function withP(pj, fn) {
    const pr = CD;
    CD = !!pj && pj.count === 'cd';
    try {
      return fn();
    } finally {
      CD = pr;
    }
  }
  const nextWD = (s) => {
    while (isWE(s)) s = shiftD(s, 1);
    return s;
  };
  const addWD = (s, n) => {
    s = nextWD(s);
    while (n > 0) {
      s = shiftD(s, 1);
      if (!isWE(s)) n--;
    }
    return s;
  };
  const wdCount = (a, b) => {
    let n = 0;
    for (let s = a; s <= b; s = shiftD(s, 1)) if (!isWE(s)) n++;
    return n;
  };
  const durOf = (t) => t.dur || Math.max(1, wdCount(startOf(t), t.due));
  const stepWD = (s, n) => {
    const k = n < 0 ? -1 : 1;
    n = Math.abs(n);
    while (n > 0) {
      s = shiftD(s, k);
      if (!isWE(s)) n--;
    }
    return s;
  };
  const wdDiff = (a, b) => (b >= a ? wdCount(shiftD(a, 1), b) : -wdCount(b, shiftD(a, -1)));
  const xLbl = (o) => 'X' + (o > 0 ? '+' + o : o < 0 ? '−' + -o : '');
  const xRange = (t) => {
    const d = durOf(t),
      s = t.anc.off - (d - 1);
    return d > 1 ? xLbl(s) + '…' + xLbl(t.anc.off) : xLbl(t.anc.off);
  };
  const slipOf = (t) =>
    t.plan && t.st !== 'done' && t.due > t.plan.due
      ? withP(t.proj && S && S.projects.find((x) => x.id === t.proj), () =>
          wdCount(shiftD(t.plan.due, 1), t.due),
        )
      : 0;
  const OFFS = [-20, -15, -10, -7, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 7, 10, 15, 20];
  function earliestOf(t, list) {
    let e = null;
    for (const d of t.deps || []) {
      if (d.go) continue;
      const p = list.find((x) => x.id === d.id);
      if (!p || p.st === 'done') continue;
      const x = d.type === 'SS' ? p.start : addWD(p.due, 1);
      if (!e || x > e) e = x;
    }
    return e;
  }
  function schedule(list, pid, pj) {
    pj = pj || (S && S.projects.find((x) => x.id === pid)) || {};
    return withP(pj, () => schedule0(list, pid, pj));
  }
  function schedule0(list, pid, pj) {
    const ts = list.filter((t) => t.proj === pid && t.src === 'hub'),
      T0 = ymd(today()),
      live = !!pj.status && pj.status !== 'draft';
    const msD = (id) => {
      const m = (pj.ms || []).find((x) => x.id === id);
      return m && m.due;
    };
    const moved = [],
      mv = (t) => {
        if (!moved.includes(t.title)) moved.push(t.title);
      };
    ts.forEach((t) => {
      if (t.st === 'done') return;
      t.dur = durOf(t);
      if (t.anc && msD(t.anc.ms)) {
        t.due = stepWD(msD(t.anc.ms), t.anc.off);
        t.start = stepWD(t.due, -(t.dur - 1));
        return;
      }
      if (t.anc) delete t.anc;
      t.start = nextWD(startOf(t));
      if (live && t.st === 'todo' && t.start < T0) t.start = nextWD(T0); // ยังไม่เริ่ม → เลื่อนมาเริ่มวันนี้
      t.due = addWD(t.start, t.dur - 1);
      if (live && t.st !== 'todo' && t.due < T0) {
        t.due = isWE(T0) ? nextWD(T0) : T0;
        t.dur = wdCount(t.start, t.due);
      } // ยังไม่จบ → ยืดถึงวันนี้
    });
    for (let k = 0; k <= ts.length; k++) {
      let ch = false;
      for (const t of ts) {
        if (t.st === 'done' || t.anc || (live && t.st !== 'todo')) continue;
        const e = earliestOf(t, ts);
        if (e && t.start < e) {
          t.start = e;
          t.due = addWD(e, t.dur - 1);
          ch = true;
          mv(t);
        }
      }
      if (!ch) break;
    }
    return moved;
  }
  function critical(pid) {
    const ts = S.tasks.filter((t) => t.proj === pid && t.src === 'hub' && t.st !== 'done');
    if (!ts.length) return null;
    const base = ts.map((t) => t.start).reduce((a, b) => (a < b ? a : b)),
      I = (s) => wdCount(base, s);
    const ES = {},
      EF = {},
      LF = {},
      dur = {};
    ts.forEach((t) => {
      dur[t.id] = durOf(t);
      ES[t.id] = I(t.start) - 1;
      EF[t.id] = I(t.due);
    });
    const PE = Math.max(...ts.map((t) => EF[t.id]));
    const end = ts.map((t) => t.due).reduce((a, b) => (a > b ? a : b));
    const succ = {};
    ts.forEach((u) =>
      (u.deps || []).forEach((d) => {
        if (ES[d.id] !== undefined) (succ[d.id] = succ[d.id] || []).push({ u: u.id, type: d.type });
      }),
    );
    ts.forEach((t) => (LF[t.id] = PE));
    for (let k = 0; k <= ts.length; k++) {
      let ch = false;
      ts.forEach((t) => {
        let lf = PE;
        (succ[t.id] || []).forEach((s) => {
          const ls = LF[s.u] - dur[s.u];
          lf = Math.min(lf, s.type === 'SS' ? ls + dur[t.id] : ls);
        });
        if (lf !== LF[t.id]) {
          LF[t.id] = lf;
          ch = true;
        }
      });
      if (!ch) break;
    }
    const fl = {},
      set = new Set();
    ts.forEach((t) => {
      fl[t.id] = LF[t.id] - dur[t.id] - ES[t.id];
      if (fl[t.id] <= 0) set.add(t.id);
    });
    return { set, fl, end };
  }
  function dependsOn(aId, bId) {
    const seen = new Set(),
      st = [aId];
    while (st.length) {
      const x = st.pop();
      if (x === bId) return true;
      if (seen.has(x)) continue;
      seen.add(x);
      const t = S.tasks.find((y) => y.id === x);
      ((t && t.deps) || []).forEach((d) => st.push(d.id));
    }
    return false;
  }
  const OUT = {
    done: 'ทำเสร็จ',
    file: 'แนบไฟล์',
    approve: 'มีคนอนุมัติ',
    record: 'บันทึกผล',
    checklist: 'เช็กลิสต์ครบ',
  };
  function outMissing(t, o, files, ck, ckd) {
    o = o || t.out || { type: 'done' };
    files = files || t.files || [];
    ck = ck || t.checklist || [];
    ckd = ckd || t.ckd || [];
    if (o.type === 'file' && !files.length) return 'ต้องเพิ่มลิงก์ไฟล์ผลงานก่อนปิดงาน';
    if (o.type === 'record' && !(o.result || '').trim()) return 'ต้องบันทึกผลก่อนปิดงาน';
    if (o.type === 'checklist' && (!ck.length || ck.some((c, i) => !ckd[i])))
      return 'ต้องเช็กลิสต์ให้ครบก่อนปิดงาน';
    if (o.type === 'approve' && !o.approvedBy) return 'ต้องให้ ' + P(o.approver).name + ' อนุมัติก่อน';
    return '';
  }
  const depTxt = (d, name) => (d.type === 'SS' ? 'เริ่มพร้อม ' + name : 'หลัง ' + name + ' เสร็จ');
  const diff = (s) => Math.round((parse(s) - today()) / DAY);
  const TH = [
    'ม.ค.',
    'ก.พ.',
    'มี.ค.',
    'เม.ย.',
    'พ.ค.',
    'มิ.ย.',
    'ก.ค.',
    'ส.ค.',
    'ก.ย.',
    'ต.ค.',
    'พ.ย.',
    'ธ.ค.',
  ];
  const fmt = (s) => {
    const d = parse(s);
    return d.getDate() + ' ' + TH[d.getMonth()] + ' ' + String(d.getFullYear() + 543).slice(2);
  };
  const ago = (ms) => {
    const h = Math.round((Date.now() - ms) / HR);
    return h < 1 ? 'ไม่ถึงชั่วโมงที่แล้ว' : h < 24 ? h + ' ชม.ที่แล้ว' : Math.round(h / 24) + ' วันที่แล้ว';
  };
  const esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );

  let PEOPLE = [];
  let DIRECTORY = [], directoryUsers = [], directoryReady = false;
  const P = (id) => DIRECTORY.find(p => p.id === id) || (names.has(id) ? {name: names.get(id)} : {name: id || '-'});
  const CAT = {
    admin: 'Admin',
    audit: 'Audit',
    maintenance: 'ซ่อมบำรุง',
    training: 'การฝึก',
    safety: 'Safety',
    project: 'โครงการ',
  };
  const SRC = { hub: 'แอป', audit: 'ระบบตรวจ', forms: 'ระบบฟอร์ม', aerofbo: 'AeroFBO' };
  const ST = [
    ['todo', 'ต้องทำ'],
    ['doing', 'กำลังทำ'],
    ['waiting', 'รอผู้อื่น'],
    ['done', 'เสร็จ'],
  ];
  const AST = {
    unverified: ['ยังไม่ยืนยันสภาพ', '#667788'],
    serviceable: ['Serviceable (ล่าสุด)', 'var(--green)'],
    mx: ['อยู่ในงานซ่อม', 'var(--amber)'],
    aog: ['AOG', 'var(--red)'],
    rts: ['เตรียมกลับมาบิน', 'var(--sky)'],
    stored: ['จอดเก็บ', '#7a8696'],
  };
  const HL = {
    green: ['ตามแผน', 'h-green'],
    amber: ['เสี่ยง', 'h-amber'],
    red: ['ล่าช้า', 'h-red'],
    gray: ['ยังไม่เริ่ม', 'h-gray'],
  };

  const DCAT = { cert: 'เอกสารประจำเครื่อง', onb: 'ของที่ต้องมีบนเครื่อง' };
  const DOCS0 = () =>
    [
      ['dc1', 'Certificate of Airworthiness (C of A)', 'cert', 1],
      ['dc2', 'Certificate of Registration (C of R)', 'cert', 0],
      ['dc3', 'ใบอนุญาตใช้อากาศยานส่วนบุคคล', 'cert', 1],
      ['dc4', 'Radio station licence', 'cert', 1],
      ['dc5', 'Insurance', 'cert', 1],
      ['dc6', 'Noise certificate', 'cert', 0],
      ['dc7', 'Mass & balance report', 'cert', 0],
      ['dc8', 'Journey / tech log', 'cert', 0],
      ['ob1', 'POH / AFM (revision ล่าสุด)', 'onb', 0],
      ['ob2', 'Safety briefing card', 'onb', 0],
      ['ob3', 'Interception card', 'onb', 0],
      ['ob4', 'กระเป๋าปฐมพยาบาล', 'onb', 1],
      ['ob5', 'แผนที่ / chart ฉบับปัจจุบัน', 'onb', 1],
      ['ob6', 'ถังดับเพลิง (fire extinguisher)', 'onb', 1],
      ['ob7', 'Checklist ฉบับปัจจุบัน', 'onb', 0],
    ].map(([id, t, cat, ex]) => ({ id, t, cat, ex: !!ex }));
  const mkDoc = (acId, x, v) =>
    Object.assign(
      { id: acId + '_' + x.id, tid: x.id, t: x.t, cat: x.cat, ex: !!x.ex, ref: '', exp: '', chk: '' },
      v || {},
      v ? {} : { nb: true },
    );
  function docBand(d) {
    if (d.nb || (!d.ref && d.cat === 'cert')) return ['p-or', 'ยังไม่ใส่ข้อมูล', 0];
    if (d.ex) {
      if (!d.exp) return ['p-or', 'ไม่มีวันหมดอายุ', 0];
      const n = diff(d.exp);
      return n < 0
        ? ['p-red', 'หมดอายุ', -1]
        : n <= 30
          ? ['p-or', 'อีก ' + n + ' วัน', n]
          : n <= 90
            ? ['p-yel', 'อีก ' + n + ' วัน', n]
            : ['p-gr', 'อีก ' + n + ' วัน', n];
    }
    return ['p-gr', 'มี', 999];
  }
  function docTable(c, ed) {
    const L = c.docs || [];
    L.forEach((d) => {
      const e = d.lnk && S.exp.find((x) => x.id === d.lnk);
      if (e) {
        d.exp = e.exp;
        d.ref = e.ref || d.ref;
      }
    });
    if (!L.length) return '<p class="meta">ยังไม่มีรายการ</p>';
    return Object.keys(DCAT)
      .map((k) => {
        const R = L.filter((d) => d.cat === k);
        if (!R.length) return '';
        return (
          '<h4 class="dch">' +
          DCAT[k] +
          '</h4><table class="stack ct"><thead><tr><th>รายการ</th><th>เลขที่ / revision</th><th>หมดอายุ</th><th>ตรวจล่าสุด</th><th>สถานะ</th></tr></thead><tbody>' +
          R.map((d) => {
            const b = docBand(d);
            return (
              '<tr class="b-' +
              b[0] +
              '"><td data-l="รายการ">' +
              (ed
                ? '<button type="button" class="t ek" data-cdoc="' + d.id + '">' + esc(d.t) + '</button>'
                : '<strong>' + esc(d.t) + '</strong>') +
              '</td><td data-l="เลขที่ / rev">' +
              (esc(d.ref) || '—') +
              (d.lnk
                ? ' <span class="meta" title="ข้อมูลเดียวกับหน้าวันหมดอายุ">· ผูกกับวันหมดอายุ</span>'
                : '') +
              '</td><td data-l="หมดอายุ">' +
              (d.ex ? (d.exp ? fmt(d.exp) : '—') : '<span class="meta">ไม่มีวันหมดอายุ</span>') +
              '</td><td data-l="ตรวจล่าสุด">' +
              (d.chk ? fmt(d.chk) : '—') +
              '</td><td data-l="สถานะ"><span class="pill ' +
              b[0] +
              '">' +
              b[1] +
              '</span></td></tr>'
            );
          }).join('') +
          '</tbody></table>'
        );
      })
      .join('');
  }
  function docDlg(id) {
    const c = S.camo[CV],
      d = (c.docs || []).find((x) => x.id === id);
    if (!d) return;
    db.innerHTML =
      '<h2>' +
      esc(d.t) +
      ' · ' +
      esc(AC(CV).reg) +
      '</h2><p class="meta">' +
      DCAT[d.cat] +
      '</p><label>เลขที่ / revision<input id="oR" value="' +
      esc(d.ref) +
      '" placeholder="' +
      (d.cat === 'onb' ? 'เช่น Rev. 3 (2025)' : 'เลขที่เอกสาร') +
      '"></label><div class="g2">' +
      (d.ex ? '<label>วันหมดอายุ<input id="oE" type="date" value="' + d.exp + '"></label>' : '') +
      '<label>ตรวจว่ามีบนเครื่อง/ถูกต้องล่าสุด<input id="oC" type="date" value="' +
      (d.chk || ymd(today())) +
      '"></label></div><label class="ckl2"><input type="checkbox" id="oX"' +
      (d.ex ? ' checked' : '') +
      '> มีวันหมดอายุ</label><div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="oOk">บันทึก</button></div>';
    q('#oX').onchange = () => {
      d.ex = q('#oX').checked;
      docDlg(id);
    };
    q('#oOk').onclick = (e) => {
      e.preventDefault();
      const old = JSON.stringify(d);
      Object.assign(d, {
        ref: q('#oR').value.trim(),
        exp: q('#oE') ? q('#oE').value : '',
        chk: q('#oC').value,
      });
      delete d.nb;
      const le = d.lnk && S.exp.find((x) => x.id === d.lnk);
      if (le && d.exp) {
        le.exp = d.exp;
        le.ref = d.ref;
      }
      save();
      dlg.close();
      render();
      toast('บันทึก ' + d.t + ' แล้ว', () => {
        Object.assign(d, JSON.parse(old));
        save();
        render();
      });
    };
    if (!dlg.open) dlg.showModal();
  }
  function mkCItem(c, acId, kind, x, v) {
    const o = {
      id: acId + '_' + x.id,
      tid: x.id,
      kind,
      t: x.t,
      ih: +x.ih || 0,
      im: kind === 'llp' ? (+x.iy || 0) * 12 : +x.im || 0,
      ic: +x.ic || 0,
    };
    if (kind === 'insp') o.inc = (x.inc || []).slice();
    if (kind === 'req') o.cat = x.cat;
    if (kind === 'llp') {
      o.pn = x.pn;
      o.sn = (v && v.sn) || '';
      o.lastH = c.hrs - ((v && +v.tsn) || 0);
      o.lastC = (c.cyc || 0) - ((v && +v.csn) || 0);
      o.lastD = (v && v.d) || ymd(today());
    } else {
      o.lastH = v && v.h !== undefined && v.h !== '' ? +v.h : c.hrs;
      o.lastC = v && v.c !== undefined && v.c !== '' ? +v.c : c.cyc || 0;
      o.lastD = (v && v.d) || ymd(today());
    }
    if (!v) o.nb = true;
    return o;
  }
  function newCamo(T, acId, b, last, llpI, dI) {
    const c = Object.assign(
      {
        tpl: T.key,
        tplV: T.v,
        hrs: 0,
        util: 0,
        cyc: 0,
        cutil: 0,
        hAt: Date.now(),
        hBy: S.me,
        ad: [],
        dd: [],
      },
      b,
    );
    c.amp = [
      ...T.insp.map((x) => mkCItem(c, acId, 'insp', x, (last || {})[x.id])),
      ...T.req.map((x) => mkCItem(c, acId, 'req', x, (last || {})[x.id])),
    ];
    c.llp = T.llp.map((x) => mkCItem(c, acId, 'llp', x, (llpI || {})[x.id]));
    c.docs = (T.docs || []).map((x) => mkDoc(acId, x, (dI || {})[x.id]));
    return c;
  }
  const S = store.S;
  CH = S.hol;
  PEOPLE = DIRECTORY = accountPeople(users); directoryUsers = users; directoryReady = true;
  if (!S.taskView) S.taskView = 'list';
  if (!S.pView) S.pView = 'gantt';
  if (S.gz === undefined) S.gz = 1;
  if (S.cp === undefined) S.cp = true;
  if (!S.mr) S.mr = { note: '', acts: [] };
  function normalise() {
  S.projects.forEach((p) => {
    if (p.mode) return;
    const fx = p.ms.find((m) => S.tasks.some((t) => t.proj === p.id && t.anc && t.anc.ms === m.id));
    if (fx) {
      p.mode = 'x';
      p.xms = fx.id;
      fx.fixed = true;
    } else {
      p.mode = 'cal';
      S.tasks.forEach((t) => {
        if (t.proj === p.id) delete t.anc;
      });
    }
  });
  S.projects.forEach((p) => {
    if (p.mode !== 'x') return;
    const m = p.ms.find((z) => z.id === p.xms);
    if (!m) {
      p.mode = 'cal';
      return;
    }
    withP(p, () =>
      S.tasks.forEach((t) => {
        if (t.proj === p.id && t.src === 'hub' && t.st !== 'done' && (!t.anc || t.anc.ms !== m.id))
          t.anc = { ms: m.id, off: wdDiff(m.due, t.due) };
      }),
    );
  });
  S.tasks.forEach((t) => {
    const p = t.proj && S.projects.find((x) => x.id === t.proj);
    if (p && p.status !== 'draft' && t.src === 'hub' && !t.plan) t.plan = { start: startOf(t), due: t.due };
  });
  S.projects.forEach((p) => schedule(S.tasks, p.id)); // ทุกครั้งที่เปิด: งานที่ไม่จบ/ยังไปต่อไม่ได้ เลื่อนออกตามวันนี้
  }
  normalise();
  store.rebase();
  const host = document.querySelector('[data-qms-workspace]');
  const positions = new Set(host.dataset.positions.split(' '));
  const roleByPosition = { CMM: 'cmm', MM: 'mm', ACM: 'mgt', HT: 'ht', SM: 'sms', SYS: 'admin' };
  const viewerRole = Object.entries(roleByPosition).find(([position]) => positions.has(position))?.[1];
  const viewerId = personId(host.dataset.viewer);
  S.me = viewerId;
  delete S.signedIn;
  const save = () => store.save();
  const main = document.getElementById('main');
  const toastEl = document.getElementById('toast');
  let tt;
  function toast(m, undo) {
    toastEl.textContent = m;
    toastEl.classList.toggle('act', !!undo);
    if (undo) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tu';
      b.textContent = 'เลิกทำ';
      b.onclick = () => {
        clearTimeout(tt);
        toastEl.classList.remove('on', 'act');
        undo();
      };
      toastEl.append(b);
    }
    toastEl.classList.add('on');
    clearTimeout(tt);
    tt = setTimeout(() => toastEl.classList.remove('on', 'act'), undo ? 8000 : 2600);
  }
  const role = () => viewerRole;
  const canReport = () => positions.has('SYS') || positions.has('CMM') || positions.has('ACM');
  const isBoss = canReport;
  const PJ = (id) => S.projects.find((p) => p.id === id);
  const lineNote = () => '';
  const acOfE = (e) => (e.type === 'aircraft' ? e.subj : e.ac);
  const AC = (id) => S.ac.find((a) => a.id === id);
  const expName = (e) =>
    e.type === 'person'
      ? P(e.subj).name
      : e.type === 'aircraft'
        ? (AC(e.subj) || {}).reg
        : e.subj + (e.ac && AC(e.ac) ? ' · ' + AC(e.ac).reg : '');
  const acChip = (id) => {
    const a = AC(id);
    return a
      ? '<button type="button" class="acl" data-ac="' +
          a.id +
          '" title="เปิดเครื่อง ' +
          esc(a.reg) +
          '">✈ ' +
          esc(a.reg) +
          '</button>'
      : '';
  };
  const GROUND = ['CofA', 'ประกันภัย', 'Radio license', 'ARC', 'Registration'];
  const acExp = (id) => S.exp.filter((e) => e.type !== 'person' && acOfE(e) === id && canSeeSens(e));
  const acBlock = (id) => acExp(id).filter((e) => diff(e.exp) < 0 && (e.type === 'aircraft' || e.mand));
  const canSeeSens = (e) => e.sens !== 'medical' || e.subj === S.me || positions.has('CMM');
  function band(d) {
    return d < 0
      ? ['p-red', 'หมดแล้ว ' + -d + ' วัน']
      : d <= 30
        ? ['p-or', 'อีก ' + d + ' วัน']
        : d <= 90
          ? ['p-yel', 'อีก ' + d + ' วัน']
          : ['p-gr', 'อีก ' + d + ' วัน'];
  }
  function dueTxt(t) {
    if (t.st === 'done') return '<span class="due ok">เสร็จแล้ว</span>';
    const d = diff(t.due),
      sl = slipOf(t);
    return (
      '<span class="due ' +
      (d < 0 || sl ? 'over' : d <= 2 ? 'soon' : 'ok') +
      '">' +
      (d < 0 ? 'เลย ' + -d + ' วัน' : d === 0 ? 'วันนี้' : d === 1 ? 'พรุ่งนี้' : fmt(t.due)) +
      (sl ? ' <small title="ช้ากว่าแผน">(+' + sl + ')</small>' : '') +
      '</span>'
    );
  }
  const isMeet = (t) => t.kind === 'meet';
  const attOf = (t) => (isMeet(t) ? [...new Set([t.who, ...(t.att || [])])] : [t.who]);
  const involves = (t, u) =>
    t.who === u || (isMeet(t) && (t.att || []).includes(u)) || (t.out?.pending && t.out.approver === u);
  const meetTxt = (t) =>
    '👥 ประชุม' + (t.time ? ' ' + t.time : '') + ' · ' + attOf(t).length + ' คน' + (t.extA ? ' + คนนอก' : '');
  const isLate = (t) => t.st !== 'done' && (diff(t.due) < 0 || slipOf(t) > 0);
  const isDraftT = (t) => t.proj && (PJ(t.proj) || {}).status === 'draft';
  const myTasks = () =>
    S.tasks
      .filter((t) => involves(t, S.me) && t.st !== 'done' && !isDraftT(t))
      .sort((a, b) => a.due.localeCompare(b.due));
  const myExp = () =>
    S.exp
      .filter((e) => e.type !== 'person' && canSeeSens(e) && (e.owner === S.me || e.subj === S.me || isBoss()) && diff(e.exp) <= 90)
      .sort((a, b) => a.exp.localeCompare(b.exp));
  const hlChip = (h) => '<span class="hl ' + HL[h][1] + '">' + HL[h][0] + '</span>';
  function pStats(p) {
    const ts = S.tasks.filter((t) => t.proj === p.id),
      done = ts.filter((t) => t.st === 'done').length,
      over = ts.filter(isLate).length,
      msLate = p.ms.filter((m) => !m.done && diff(m.due) < 0).length,
      next = p.ms.filter((m) => !m.done).sort((a, b) => a.due.localeCompare(b.due))[0];
    const sug = p.status === 'planning' ? 'gray' : msLate ? 'red' : over ? 'amber' : 'green';
    return {
      ts,
      done,
      total: ts.length,
      pct: ts.length ? Math.round((done / ts.length) * 100) : 0,
      over,
      msLate,
      next,
      sug,
    };
  }
  const confTxt = (a) => {
    const old = Date.now() - a.at > 24 * HR;
    return (
      '<span class="conf">ยืนยันโดย ' +
      esc(P(a.by).name) +
      ' · ' +
      ago(a.at) +
      '</span>' +
      (old ? ' <span class="warn">⚠ เกิน 24 ชม. อาจไม่เป็นปัจจุบัน</span>' : '')
    );
  };

  const TC = {
      t: ['งาน', 420],
      w: ['ผู้รับผิดชอบ', 140],
      p: ['โครงการ / หมวด', 240],
      s: ['ระบบ', 110],
      st: ['สถานะ', 110],
      o: ['ปิดงานได้เมื่อ', 200],
      d: ['กำหนด', 120],
    },
    TCK = ['t', 'w', 'p', 's', 'd'],
    TCP = ['t', 'w', 'st', 'o', 'd'];
  const DW = { t: { m: 220 }, p: { m: 150 }, w: { m: 110 }, o: { m: 150 } };
  function ttAttr(cols) {
    const w = S.tcw || {},
      mob = innerWidth <= 600;
    return (
      ' style="--tcols:36px ' +
      cols.map((k) => (w[k] || (mob && DW[k] ? DW[k].m : TC[k][1])) + 'px').join(' ') +
      ' minmax(0,1fr)"'
    );
  }
  function ttHead(cols) {
    cols = cols || TCK;
    return (
      '<li class="trw thd"><span class="tc c0"></span>' +
      cols
        .map(
          (k) =>
            '<span class="tc th" data-c="' +
            k +
            '">' +
            TC[k][0] +
            '<button type="button" class="cr" data-cr="' +
            k +
            '" aria-label="ลากเพื่อปรับความกว้างคอลัมน์ ' +
            TC[k][0] +
            ' (ลูกศรซ้าย/ขวา · ดับเบิลคลิก = พอดีข้อความ)" title="ลากเพื่อปรับความกว้าง · ดับเบิลคลิก = พอดีข้อความ"></button></span>',
        )
        .join('') +
      '<span></span></li>'
    );
  }
  function tRow(t, cols) {
    cols = cols || TCK;
    const ro = t.src !== 'hub',
      p = t.proj && PJ(t.proj),
      att = attOf(t),
      lock = ro || (isMeet(t) && t.who !== S.me);
    const pd =
      t.pr === 'critical' || t.pr === 'high'
        ? '<span class="pdot ' +
          (t.pr === 'critical' ? 'over' : 'soon') +
          '" title="' +
          (t.pr === 'critical' ? 'วิกฤต' : 'สำคัญ') +
          '">●</span>'
        : '';
    return (
      '<li class="trw"><span class="tc c0"><button type="button" class="chk" data-done="' +
      t.id +
      '" aria-pressed="' +
      (t.st === 'done') +
      '" aria-label="ทำเครื่องหมายเสร็จ"' +
      (lock ? ' disabled title="' + (ro ? 'ปิดที่ระบบต้นทาง' : 'ผู้จัดประชุมเป็นคนปิด') + '"' : '') +
      '>' +
      (t.st === 'done' ? '✓' : '') +
      '</button></span>' +
      cols
        .map(
          (k) =>
            ({
              t:
                '<span class="tc" data-c="t">' +
                pd +
                '<button type="button" class="t" data-open="' +
                t.id +
                '" aria-expanded="' +
                !!(gExp && gExp.id === t.id) +
                '" title="' +
                esc(t.title) +
                '">' +
                (isMeet(t) ? '<span class="gmt" aria-label="ประชุม">👥</span>' : '') +
                esc(t.title) +
                '</button>' +
                (t.rec ? ' <span class="meta" title="งานประจำ">↻ ' + esc(t.rec) + '</span>' : '') +
                (isMeet(t)
                  ? '<small class="mtg">ประชุม' +
                    (t.time ? ' ' + esc(t.time) : '') +
                    (t.place ? ' · ' + esc(t.place) : '') +
                    (t.who !== S.me && involves(t, S.me) ? ' · เชิญคุณ' : '') +
                    '</small>'
                  : '') +
                '</span>',
              w:
                '<span class="tc" data-c="w" title="' +
                esc(att.map((u) => P(u).name).join(', ') + (t.extA ? ', ' + t.extA : '')) +
                '">' +
                esc(P(t.who).name) +
                (att.length > 1 ? ' <span class="meta">+' + (att.length - 1) + '</span>' : '') +
                '</span>',
              p:
                '<span class="tc" data-c="p">' +
                (p
                  ? '<span class="tag h-gray" title="' + esc(p.title) + '">▣ ' + esc(p.title) + '</span>'
                  : esc(CAT[t.cat] || '')) +
                '</span>',
              s:
                '<span class="tc" data-c="s"><span class="tag s-' +
                t.src +
                '">' +
                SRC[t.src] +
                '</span>' +
                (ro && t.sync ? '<small>sync ' + ago(t.sync) + '</small>' : '') +
                '</span>',
              st:
                '<span class="tc" data-c="st"><span class="stp st-' +
                t.st +
                '">' +
                ST.find((x) => x[0] === t.st)[1] +
                '</span></span>',
              o:
                '<span class="tc" data-c="o" title="' +
                esc((t.out && t.out.desc) || '') +
                '">' +
                OUT[(t.out || {}).type || 'done'] +
                (t.out && t.out.desc ? ' <span class="meta">· ' + esc(t.out.desc) + '</span>' : '') +
                '</span>',
              d: '<span class="tc" data-c="d">' + dueTxt(t) + '</span>',
            })[k],
        )
        .join('') +
      '<span></span></li>' +
      (gExp && gExp.id === t.id
        ? '<li class="row xrow"><div class="xa' +
          (gExp.anim ? '' : ' open') +
          '"><div class="xi" id="xslot"></div></div></li>'
        : '')
    );
  }
  function taskRow(t) {
    const ro = t.src !== 'hub',
      p = t.proj && PJ(t.proj);
    return (
      '<li class="row"><button type="button" class="chk" data-done="' +
      t.id +
      '" aria-pressed="' +
      (t.st === 'done') +
      '" aria-label="ทำเครื่องหมายเสร็จ"' +
      (ro
        ? ' disabled title="ปิดที่ระบบต้นทาง"'
        : isMeet(t) && t.who !== S.me
          ? ' disabled title="ผู้จัดประชุมเป็นคนปิด"'
          : '') +
      '>' +
      (t.st === 'done' ? '✓' : '') +
      '</button>' +
      '<div><button type="button" class="t" data-open="' +
      t.id +
      '" aria-expanded="' +
      !!(gExp && gExp.id === t.id) +
      '">' +
      esc(t.title) +
      '</button><div class="meta">' +
      (t.out?.pending && t.out.approver === S.me ? '<span class="pill p-or">รอฉันอนุมัติ</span>' : '') +
      '<span class="tag s-' +
      t.src +
      '">' +
      SRC[t.src] +
      '</span>' +
      (p ? '<span class="tag h-gray">▣ ' + esc(p.title) + '</span>' : '<span>' + CAT[t.cat] + '</span>') +
      '<span>' +
      esc(P(t.who).name) +
      '</span>' +
      (isMeet(t)
        ? '<span class="mtg" title="' +
          esc(
            attOf(t)
              .map((u) => P(u).name)
              .join(', ') + (t.extA ? ', ' + t.extA : ''),
          ) +
          '">' +
          meetTxt(t) +
          (t.who !== S.me ? ' · เชิญคุณ' : '') +
          '</span>'
        : '') +
      (t.rec ? '<span>↻ ' + esc(t.rec) + '</span>' : '') +
      (t.pr === 'critical' || t.pr === 'high'
        ? '<span class="' +
          (t.pr === 'critical' ? 'over' : 'soon') +
          '">● ' +
          (t.pr === 'critical' ? 'วิกฤต' : 'สำคัญ') +
          '</span>'
        : '') +
      (ro && t.sync ? '<span>sync ' + ago(t.sync) + '</span>' : '') +
      '</div></div>' +
      dueTxt(t) +
      '</li>' +
      (gExp && gExp.id === t.id
        ? '<li class="row xrow"><div class="xa' +
          (gExp.anim ? '' : ' open') +
          '"><div class="xi" id="xslot"></div></div></li>'
        : '')
    );
  }
  const TRASH =
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg>';

  function vToday() {
    const mine = myTasks(),
      over = mine.filter(isLate).length,
      tod = mine.filter((t) => diff(t.due) === 0).length;
    const ex = myExp(),
      ex30 = ex.filter((e) => diff(e.exp) <= 30).length,
      sv = S.ac.filter((a) => a.st === 'serviceable').length;
    const waiting = mine.filter((t) => t.out?.pending && t.out.approver === S.me).length;
    const p = P(S.me),
      myP = S.projects.filter((x) => x.members.includes(S.me) && x.status !== 'done' && x.status !== 'draft');
    main.innerHTML =
      '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:end"><div><h1 class="h1">สวัสดี ' +
      esc(p.name) +
      '</h1><p class="sub">' +
      esc(p.pos) +
      ' · ' +
      fmt(ymd(today())) +
      '</p></div>' +
      '</div>' +
      '<div class="hero">' +
      '<a class="kpi r" href="#tasks"><strong>' +
      over +
      '</strong><small>งานช้า / เลยกำหนด</small></a>' +
      '<a class="kpi a" href="#tasks"><strong>' +
      tod +
      '</strong><small>ครบกำหนดวันนี้</small></a>' +
      '<a class="kpi a" href="#expiry"><strong>' +
      ex30 +
      '</strong><small>หมดอายุภายใน 30 วัน</small></a>' +
      '<a class="kpi" href="#projects"><strong style="color:var(--sky)">' +
      myP.length +
      '</strong><small>โครงการที่ฉันอยู่</small></a></div>' +
      '<div class="cols"><section class="box"><h2>งานของฉัน ' +
      (waiting ? '<a href="#tasks" class="pill p-or">รอฉันอนุมัติ ' + waiting + '</a>' : '') +
      '<button type="button" class="btn sm" id="add">+ งานใหม่</button></h2><ul class="list qms-today-tasks">' +
      (mine.map(taskRow).join('') || '<li class="empty">ไม่มีงานค้าง</li>') +
      '</ul>' +
      (mine.length > 4
        ? '<a class="qms-mobile-more" href="#tasks">ดูงานทั้งหมด (' + mine.length + ')</a>'
        : '') +
      '</section>' +
      '<div style="display:grid;gap:18px;align-content:start"><section class="box"><h2>โครงการของฉัน <a href="#projects" style="font-size:14px;color:var(--sky)">ทั้งหมด</a></h2><ul class="list">' +
      (myP
        .map((x) => {
          const s = pStats(x);
          return (
            '<li class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><button type="button" class="t" data-proj="' +
            x.id +
            '">' +
            esc(x.title) +
            '</button><div class="prog" style="margin:6px 0"><i style="width:' +
            s.pct +
            '%"></i></div><div class="meta"><span>' +
            s.pct +
            '%</span>' +
            (s.next ? '<span>ถัดไป: ' + esc(s.next.t) + ' · ' + fmt(s.next.due) + '</span>' : '') +
            '</div></div>' +
            hlChip(x.health.v) +
            '</li>'
          );
        })
        .join('') || '<li class="empty">ยังไม่ได้อยู่ในโครงการใด</li>') +
      '</ul></section>' +
      '<section class="box"><h2>ใกล้หมดอายุ <a href="#expiry" style="font-size:14px;color:var(--sky)">ทั้งหมด</a></h2><ul class="list">' +
      (ex
        .slice(0, 5)
        .map((e) => {
          const b = band(diff(e.exp));
          return (
            '<li class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><button type="button" class="t" data-renew="' +
            e.id +
            '">' +
            esc(e.kind) +
            '</button><div class="meta"><span>' +
            esc(expName(e)) +
            '</span><span>' +
            fmt(e.exp) +
            '</span></div></div><span class="pill ' +
            b[0] +
            '">' +
            b[1] +
            '</span></li>'
          );
        })
        .join('') || '<li class="empty">ไม่มีรายการใน 90 วัน</li>') +
      '</ul></section></div></div>' +
      '<section class="box" style="margin-top:18px"><h2>สถานะเครื่องบินล่าสุด <span class="conf">' +
      sv +
      ' ลำ Serviceable ตามที่ยืนยันล่าสุด · ใช้วางแผนเท่านั้น ไม่ใช่การตัดสินใจทำการบิน</span></h2><div class="strip">' +
      S.ac
        .map(
          (a) =>
            '<button type="button" style="--c:' +
            AST[a.st][1] +
            '" data-ac="' +
            a.id +
            '" title="' +
            esc(a.reg + ' · ' + AST[a.st][0]) +
            '">' +
            esc(a.reg.replace(/^HS-/, '')) +
            (Date.now() - a.at > 24 * HR ? ' ⚠' : '') +
            '</button>',
        )
        .join('') +
      '</div>' +
      '<p class="meta" style="margin-top:8px">' +
      Object.entries(AST)
        .map(
          ([k, v]) =>
            '<span><span style="color:' +
            v[1] +
            '">■</span> ' +
            v[0] +
            ' ' +
            S.ac.filter((a) => a.st === k).length +
            '</span>',
        )
        .join('') +
      '<span>⚠ ยืนยันเกิน 24 ชม.</span></p></section>';
  }

  let F = { who: 'me', cat: '', src: '', proj: '', q: '' };
  const opt = (v, l, c) =>
    '<option value="' + esc(v) + '"' + (c === v ? ' selected' : '') + '>' + esc(l) + '</option>';
  const assignable = id => directoryReady && DIRECTORY.some(p => p.id === id);
  const accountOptions = selected => {
    const historical = selected && !assignable(selected) ? opt(selected, P(selected).name + ' · ยังไม่เชื่อมบัญชี / ใช้งานไม่ได้', selected) : '';
    return (selected ? '' : opt('', directoryReady ? 'เลือกบัญชีผู้รับผิดชอบ' : 'กำลังโหลดบัญชีกลาง', '')) + historical + DIRECTORY.map(p => opt(p.id, p.name + (p.pos ? ' · ' + p.pos : ''), selected)).join('');
  };
  const accountChoices = existing => [...DIRECTORY, ...existing.filter(id=>!DIRECTORY.some(p=>p.id===id)).map(id=>({...P(id),id,historical:true}))];
  function assignmentAudit() {
    if (!directoryReady) return '<p class="meta">กำลังตรวจสอบผู้รับผิดชอบกับบัญชีกลาง…</p>';
    const rows=auditAssignments(S,directoryUsers);
    if (!rows.length) return '<p class="meta">ผู้รับผิดชอบงานและโครงการเชื่อมบัญชีกลางแล้ว</p>';
    return '<details class="box"><summary>ผู้รับผิดชอบที่ต้องตรวจสอบ ' + rows.length + ' รายการ</summary><p class="meta">รายการเดิมยังเก็บไว้ ไม่ได้จับคู่จากชื่อโดยอัตโนมัติ · เปิดงานหรือโครงการเพื่อเลือกบัญชีที่ถูกต้อง</p><ul>' + rows.map(r=>'<li>'+esc(r.type==='project'?'เจ้าของโครงการ':r.type==='member'?'สมาชิกโครงการ':r.type==='approval'?'ผู้อนุมัติ':'ผู้รับผิดชอบงาน')+' · '+esc(r.title)+' · '+esc(P(r.person).name)+'</li>').join('')+'</ul></details>';
  }
  function vTasks() {
    let L = S.tasks.filter(
      (t) =>
        !isDraftT(t) &&
        (F.who === 'all' || involves(t, F.who === 'me' ? S.me : F.who)) &&
        (!F.cat || t.cat === F.cat) &&
        (!F.src || t.src === F.src) &&
        (!F.proj || t.proj === F.proj) &&
        (!F.q || t.title.toLowerCase().includes(F.q.toLowerCase())),
    );
    L.sort((a, b) => a.due.localeCompare(b.due));
    let h =
      '<h1 class="h1">งาน</h1><p class="sub">งานและนัดหมายของทีม QMS · ทุกคนที่มีสิทธิ์เห็นข้อมูลชุดเดียวกัน</p><div class="bar">' +
      '<div class="seg" role="group" aria-label="มุมมอง"><button type="button" data-view="list" aria-pressed="' +
      (S.taskView === 'list') +
      '">รายการ</button><button type="button" data-view="kanban" aria-pressed="' +
      (S.taskView === 'kanban') +
      '">Kanban</button></div>' +
      '<select id="fWho" aria-label="ผู้รับผิดชอบ">' +
      opt('me', 'งานของฉัน', F.who) +
      opt('all', 'ทุกคน', F.who) +
      PEOPLE.map((p) => opt(p.id, p.name, F.who)).join('') +
      '</select>' +
      '<select id="fProj" aria-label="โครงการ">' +
      opt('', 'ทุกโครงการ', F.proj) +
      S.projects
        .filter((p) => p.status !== 'draft')
        .map((p) => opt(p.id, p.title, F.proj))
        .join('') +
      '</select>' +
      '<select id="fCat" aria-label="หมวด">' +
      opt('', 'ทุกหมวด', F.cat) +
      Object.entries(CAT)
        .map(([k, v]) => opt(k, v, F.cat))
        .join('') +
      '</select>' +
      '<select id="fSrc" aria-label="ระบบ">' +
      opt('', 'ทุกระบบ', F.src) +
      Object.entries(SRC)
        .map(([k, v]) => opt(k, v, F.src))
        .join('') +
      '</select>' +
      '<input id="fQ" type="search" placeholder="ค้นหา" value="' +
      esc(F.q) +
      '" aria-label="ค้นหา">' +
      '<button type="button" class="btn" id="add">+ งานใหม่</button></div>';
    if (S.taskView === 'list') {
      const open = L.filter((t) => t.st !== 'done'),
        done = L.filter((t) => t.st === 'done');
      h +=
        '<section class="box"><div class="tt"' +
        ttAttr(TCK) +
        '><ul class="list">' +
        ttHead(TCK) +
        (open.map((t) => tRow(t, TCK)).join('') || '<li class="empty">ไม่มีงานตามตัวกรอง</li>') +
        '</ul>' +
        (done.length
          ? '<details style="margin-top:8px"><summary class="meta" style="cursor:pointer;min-height:36px;position:sticky;left:0">เสร็จแล้ว ' +
            done.length +
            ' งาน</summary><ul class="list">' +
            done.map((t) => tRow(t, TCK)).join('') +
            '</ul></details>'
          : '') +
        '</div></section>';
    } else {
      h +=
        '<div class="scroll"><div class="kanban">' +
        ST.map(([k, l], i) => {
          const c = L.filter((t) => t.st === k);
          return (
            '<div class="lane"><h3>' +
            l +
            '<span class="meta">' +
            c.length +
            '</span></h3>' +
            c
              .map(
                (t) =>
                  '<div class="card" data-open="' +
                  t.id +
                  '" tabindex="0"><div style="font-weight:500">' +
                  (isMeet(t) ? '👥 ' : '') +
                  esc(t.title) +
                  '</div>' +
                  (isMeet(t) ? '<div class="meta mtg">' + meetTxt(t) + '</div>' : '') +
                  '<div class="meta"><span class="tag s-' +
                  t.src +
                  '">' +
                  SRC[t.src] +
                  '</span><span>' +
                  esc(P(t.who).name) +
                  '</span>' +
                  dueTxt(t) +
                  '</div>' +
                  (t.src === 'hub'
                    ? '<div class="mv">' +
                      (i > 0
                        ? '<button type="button" data-mv="' +
                          t.id +
                          '" data-to="' +
                          ST[i - 1][0] +
                          '">◀ ' +
                          ST[i - 1][1] +
                          '</button>'
                        : '') +
                      (i < 3
                        ? '<button type="button" data-mv="' +
                          t.id +
                          '" data-to="' +
                          ST[i + 1][0] +
                          '">' +
                          ST[i + 1][1] +
                          ' ▶</button>'
                        : '') +
                      '</div>'
                    : '') +
                  '</div>',
              )
              .join('') +
            '</div>'
          );
        }).join('') +
        '</div></div>';
    }
    main.innerHTML = h;
  }

  function timeline(list) {
    if (!list.length) return '';
    const t0 = Math.min(...list.map((p) => parse(p.start).getTime())),
      t1 = Math.max(...list.map((p) => parse(p.target).getTime()));
    const a = new Date(t0);
    a.setDate(1);
    const b = new Date(t1);
    b.setMonth(b.getMonth() + 1, 1);
    const span = b - a,
      x = (d) => (((parse(d) - a) / span) * 100).toFixed(2) + '%';
    let ticks = '';
    for (const d = new Date(a); d < b; d.setMonth(d.getMonth() + 1))
      ticks +=
        '<span style="left:' + (((d - a) / span) * 100).toFixed(2) + '%">' + TH[d.getMonth()] + '</span>';
    const nowP = (((today() - a) / span) * 100).toFixed(2);
    return (
      '<div class="scroll"><div class="tl"><div class="ax" style="left:178px">' +
      ticks +
      '<div class="now" style="left:' +
      nowP +
      '%"><b>วันนี้</b></div></div>' +
      list
        .map((p) => {
          const s = pStats(p);
          const l = x(p.start),
            w = (((parse(p.target) - parse(p.start)) / span) * 100).toFixed(2) + '%';
          return (
            '<div class="tr"><button type="button" data-proj="' +
            p.id +
            '">' +
            esc(p.title) +
            '</button><div class="lane2"><div class="bb" style="left:' +
            l +
            ';width:' +
            w +
            '"><i style="width:' +
            s.pct +
            '%"></i></div>' +
            p.ms
              .map(
                (m) =>
                  '<span class="ms' +
                  (m.done ? ' done' : diff(m.due) < 0 ? ' late' : '') +
                  '" style="left:' +
                  x(m.due) +
                  '" title="' +
                  esc(m.t + ' · ' + fmt(m.due)) +
                  '"></span>',
              )
              .join('') +
            '</div></div>'
          );
        })
        .join('') +
      '</div></div>' +
      '<p class="meta" style="margin-top:8px"><span>◆ milestone</span><span style="color:var(--green)">◆ เสร็จ</span><span style="color:var(--red)">◆ เลยกำหนด</span><span>แถบเข้ม = % งานที่เสร็จ</span></p>'
    );
  }
  function vProjects() {
    const L = S.projects.filter((p) => p.status !== 'done' && p.status !== 'draft'),
      DR = S.projects.filter((p) => p.status === 'draft');
    main.innerHTML =
      '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:end"><div><h1 class="h1">โครงการ</h1><p class="sub">' +
      L.length +
      ' โครงการที่เปิดอยู่ · สถานะสุขภาพเจ้าของโครงการเป็นคนยืนยัน</p></div><button type="button" class="btn" id="addP">+ โครงการใหม่</button></div>' +
      (positions.has('SYS') ? assignmentAudit() : '') +
      (DR.length
        ? '<section class="box" style="margin-top:16px;border-color:var(--amber)"><h2><span><span class="dtag">DRAFT</span> ร่างที่ยังไม่ deploy</span></h2><div class="dcards">' +
          DR.map(
            (p) =>
              '<button type="button" class="pj" data-proj="' +
              p.id +
              '"><h3>' +
              esc(p.title) +
              '</h3><div class="meta"><span>' +
              S.tasks.filter((t) => t.proj === p.id).length +
              ' งาน</span><span>' +
              (p.draft && p.draft.by === 'ai' ? 'นำเข้าจากร่างเดิม' : 'ร่างจากแม่แบบ') +
              '</span><span>เจ้าของ ' +
              esc(P(p.owner).name) +
              '</span></div></button>',
          ).join('') +
          '</div></section>'
        : '') +
      '<section class="box" style="margin:16px 0">' +
      timeline(L) +
      '</section>' +
      '<div class="projs">' +
      L.map((p) => {
        const s = pStats(p);
        return (
          '<button type="button" class="pj" data-proj="' +
          p.id +
          '"><div style="display:flex;justify-content:space-between;gap:8px;align-items:start"><h3>' +
          esc(p.title) +
          '</h3>' +
          hlChip(p.health.v) +
          '</div>' +
          '<div class="prog"><i style="width:' +
          s.pct +
          '%"></i></div><div class="meta"><span>' +
          s.pct +
          '% · ' +
          s.done +
          '/' +
          s.total +
          ' งาน</span><span>เจ้าของ ' +
          esc(P(p.owner).name) +
          '</span><span>เป้าหมาย ' +
          fmt(p.target) +
          '</span></div>' +
          (s.next
            ? '<div style="font-size:14px">ถัดไป: <strong>' +
              esc(s.next.t) +
              '</strong> · ' +
              dueTxt({ due: s.next.due, st: 'todo' }) +
              '</div>'
            : '') +
          (p.health.reason ? '<div class="meta">' + esc(p.health.reason) + '</div>' : '') +
          '</button>'
        );
      }).join('') +
      '</div>';
  }
  const GC = (t) =>
    t.st === 'done'
      ? 'var(--green)'
      : diff(t.due) < 0 || (t.st !== 'todo' && slipOf(t) > 0)
        ? 'var(--red)'
        : t.st === 'waiting'
          ? 'var(--amber)'
          : t.st === 'doing'
            ? 'var(--sky)'
            : '#93c3f0';
  const ZL = [
    { n: 'เดือน', p: 5 },
    { n: 'สัปดาห์', p: 16 },
    { n: 'วัน', p: 38 },
  ];
  let gScroll = null,
    gScrollPid = null;
  function gantt(p, s) {
    return withP(p, () => gantt0(p, s));
  }
  function gantt0(p, s) {
    const z = ZL[S.gz ?? 1],
      pp = z.p,
      RH = 46;
    const ts = s.ts;
    const rows = [];
    const byOrd = (a, b) => (a.ord ?? 1e9) - (b.ord ?? 1e9) || startOf(a).localeCompare(startOf(b));
    const msIds = new Set(p.ms.map((m) => m.id));
    p.ms
      .slice()
      .sort((a, b) => (p.status === 'draft' ? 0 : a.due.localeCompare(b.due)))
      .forEach((m) => {
        rows.push({ m });
        ts.filter((t) => t.ms === m.id)
          .sort(byOrd)
          .forEach((t) => rows.push({ t }));
      });
    const loose = ts.filter((t) => !t.ms || !msIds.has(t.ms));
    if (loose.length || !p.ms.length) {
      rows.push({ m: { t: 'ไม่ได้อยู่ใน milestone', free: 1, id: '' } });
      loose.sort(byOrd).forEach((t) => rows.push({ t }));
    }
    const EXP = gExp && ts.some((t) => t.id === gExp.id) ? gExp.id : null;
    if (EXP) {
      const i = rows.findIndex((r) => r.t && r.t.id === EXP);
      rows.splice(i + 1, 0, { x: 1 });
    }
    const Y = [];
    {
      let y = 0;
      rows.forEach((r) => {
        Y.push(y);
        y += r.x ? gExp.h : RH;
      });
    }
    const ds = [
      p.start,
      p.target,
      ...p.ms.map((m) => m.due),
      ...ts.flatMap((t) => [startOf(t), t.due]),
      ymd(today()),
    ];
    let lo = shiftD(
      ds.reduce((a, b) => (a < b ? a : b)),
      -7,
    );
    const l0 = parse(lo);
    lo = shiftD(lo, -((l0.getDay() + 6) % 7));
    const hi = shiftD(
      ds.reduce((a, b) => (a > b ? a : b)),
      21,
    );
    const days = Math.round((parse(hi) - parse(lo)) / DAY) + 1,
      W = days * pp;
    const X = (d) => Math.round(((parse(d) - parse(lo)) / DAY) * pp);
    let top = '',
      bot = '',
      hol = '';
    const XMS = p.mode === 'x' && p.ms.find((m) => m.id === p.xms);
    for (let i = 0; i < days; i++) {
      const d = shiftD(lo, i),
        dt = parse(d),
        x = i * pp;
      if (dt.getDate() === 1 || i === 0 || (S.gz === 2 && dt.getDay() === 1))
        top +=
          '<span style="left:' +
          x +
          'px">' +
          TH[dt.getMonth()] +
          ' ' +
          String(dt.getFullYear() + 543).slice(2) +
          '</span>';
      const hn = holName(d);
      if (hn && !isSatSun(d)) {
        hol += '<div class="ghol" style="left:' + x + 'px;width:' + pp + 'px"></div>';
        if (S.gz !== 0)
          bot +=
            '<i class="hd" style="left:' +
            (x + 2) +
            'px;width:' +
            Math.max(4, pp - 4) +
            'px" title="' +
            esc(fmt(d) + ' · ' + hn) +
            '"></i>';
      }
      const xo =
        XMS && S.gz === 2 && !isWE(d) && Math.abs(diff(d) - diff(XMS.due)) <= 45 ? wdDiff(XMS.due, d) : null;
      if (S.gz === 2)
        bot +=
          '<span style="left:' +
          x +
          'px;width:' +
          pp +
          'px;text-align:center' +
          (hn ? ';color:var(--red);font-weight:700' : isWE(d) ? ';color:var(--mute)' : '') +
          '"' +
          (hn ? ' title="' + esc(hn) + '"' : xo !== null ? ' title="' + fmt(d) + '"' : '') +
          '>' +
          (xo !== null ? '<span class="xo2">' + xLbl(xo) + '</span>' : dt.getDate()) +
          '</span>';
      else if (S.gz !== 0 && dt.getDay() === 1)
        bot += '<span style="left:' + x + 'px">' + dt.getDate() + '</span>';
    }
    const we =
      S.gz === 0
        ? ''
        : 'background-image:repeating-linear-gradient(90deg,transparent 0 ' +
          5 * pp +
          'px,var(--wk) ' +
          5 * pp +
          'px ' +
          7 * pp +
          'px);';
    const idx = {};
    rows.forEach((r, i) => {
      if (r.t) idx[r.t.id] = i;
    });
    const cp = S.cp !== false ? critical(p.id) : null,
      isC = (id) => !!(cp && cp.set.has(id));
    const xUsed = (id) => ts.some((t) => t.anc && t.anc.ms === id);
    let nCf = 0,
      nSlip = 0;
    const tx = X(ymd(today())) + pp / 2;
    let left = '',
      right = '',
      arr = '';
    rows.forEach((r, i) => {
      if (r.x) {
        const sh = gExp.anim ? 0 : gExp.h;
        left += '<div class="gq gx" style="height:' + sh + 'px"></div>';
        right += '<div class="gq gx" style="height:' + sh + 'px"></div>';
        return;
      }
      if (r.m) {
        const m = r.m,
          late = !m.free && !m.done && diff(m.due) < 0;
        const isX = !m.free && (m.fixed || xUsed(m.id));
        left +=
          '<div class="gq gm" data-ms="' +
          esc(m.id || '') +
          '"><div class="gn"><strong>' +
          (m.free ? '' : '◆ ') +
          esc(m.t) +
          '</strong>' +
          (isX ? '<span class="xbadge" title="งานอิงวันนี้ได้ (X)">วัน X</span>' : '') +
          (m.free ? '' : '<small>' + (m.done ? 'เสร็จ ' + fmt(m.done) : fmt(m.due)) + '</small>') +
          '</div></div>';
        right +=
          '<div class="gq gm">' +
          (m.free
            ? ''
            : '<span class="gd' +
              (m.done ? ' done' : late ? ' late' : '') +
              (isX ? ' x' : '') +
              '" data-mid="' +
              m.id +
              '" style="left:' +
              (X(m.due) + pp / 2) +
              'px" title="' +
              esc(
                m.t + ' · ' + fmt(m.due) + ' — ลากเพื่อย้ายวัน' + (isX ? ' (งานที่อิงวัน X เลื่อนตาม)' : ''),
              ) +
              '"></span>') +
          '</div>';
        return;
      }
      const t = r.t,
        ro = t.src !== 'hub',
        x = X(startOf(t)),
        w = Math.max(pp, X(t.due) + pp - x),
        o = t.out || { type: 'done' };
      const e0 = t.anc && t.st !== 'done' ? earliestOf(t, ts) : null,
        cf = !!(e0 && e0 > t.start);
      if (cf) nCf++;
      const sl = slipOf(t);
      if (sl) nSlip++;
      const goOpen = (t.deps || [])
        .filter(
          (d) => d.go && (ts.find((x) => x.id === d.id) || {}).st !== 'done' && ts.some((x) => x.id === d.id),
        )
        .map((d) => ts.find((x) => x.id === d.id).title);
      left +=
        '<div class="gq gtr' +
        (EXP === t.id ? ' ex' : '') +
        '" data-tid="' +
        t.id +
        '">' +
        (ro
          ? '<span style="width:28px;flex:none"></span>'
          : '<button type="button" class="ghd" data-hd="' +
            t.id +
            '" aria-label="ลากหรือกดลูกศรขึ้น/ลง เพื่อย้ายลำดับ: ' +
            esc(t.title) +
            '" title="ลากขึ้น/ลงเพื่อย้ายลำดับ (ไปวางใต้ milestone อื่นก็ได้)">⋮⋮</button>') +
        '<button type="button" class="gn" data-open="' +
        t.id +
        '" aria-expanded="' +
        (EXP === t.id) +
        '" title="' +
        esc(t.title) +
        '"><span class="gtt">' +
        (isC(t.id) ? '<span class="gcp">CP</span>' : '') +
        (isMeet(t) ? '<span class="gmt" aria-label="ประชุม">👥</span>' : '') +
        esc(t.title) +
        '</span><small>' +
        esc(P(t.who).name) +
        (isMeet(t) ? ' +' + (attOf(t).length - 1) : '') +
        ' · ' +
        (t.anc ? 'เริ่ม ' + xLbl(t.anc.off - (durOf(t) - 1)) + ' · ' : '') +
        durOf(t) +
        ' วัน' +
        (o.type !== 'done' ? ' · ผล: ' + OUT[o.type] : '') +
        '</small>' +
        (goOpen.length
          ? '<small class="gom">⚑ ไปต่อก่อน · ยังติดตาม ' + esc(goOpen.join(', ')) + '</small>'
          : '') +
        '</button>' +
        (ro
          ? ''
          : '<button type="button" class="gdel" data-del="' +
            t.id +
            '" aria-label="ลบงาน ' +
            esc(t.title) +
            '" title="ลบงาน">' +
            TRASH +
            '</button>') +
        '</div>';
      const ftip =
        cp && cp.fl[t.id] !== undefined
          ? isC(t.id)
            ? 'อยู่บนเส้นทางวิกฤต — ช้า 1 วัน โครงการช้า 1 วัน'
            : 'เลื่อนได้อีก ' + cp.fl[t.id] + ' วันทำงาน โดยไม่กระทบวันจบ'
          : '';
      right +=
        '<div class="gq">' +
        (t.plan && t.st !== 'done' && (t.plan.start !== startOf(t) || t.plan.due !== t.due)
          ? '<div class="gbl" style="left:' +
            X(t.plan.start) +
            'px;width:' +
            Math.max(pp, X(t.plan.due) + pp - X(t.plan.start)) +
            'px" title="แผนเดิม ' +
            esc(fmt(t.plan.start) + ' – ' + fmt(t.plan.due)) +
            '"></div>'
          : '') +
        '<div class="gb' +
        (ro ? ' ro' : '') +
        (isC(t.id) ? ' cp' : '') +
        (cf ? ' cf' : '') +
        '" title="' +
        esc(cf ? 'เริ่มไม่ทัน ' + xRange(t) + ': ต้องรองานก่อนหน้าถึง ' + fmt(e0) : ftip) +
        '" data-id="' +
        t.id +
        '" style="left:' +
        x +
        'px;width:' +
        w +
        'px;background:' +
        GC(t) +
        '" tabindex="0" role="button" aria-label="' +
        esc(t.title + ' ' + fmt(startOf(t)) + ' ถึง ' + fmt(t.due)) +
        '">' +
        (w > 46 ? '<span class="gbt">' + durOf(t) + ' วัน</span>' : '') +
        (ro
          ? ''
          : '<span class="lk ls" data-lk="s" title="ลากไปงานอื่น: งานนั้นเริ่มพร้อมงานนี้"></span><span class="lk le" data-lk="e" title="ลากไปงานอื่น: งานนั้นเริ่มหลังงานนี้เสร็จ"></span><span class="rz" title="ลากเพื่อเปลี่ยนจำนวนวัน"></span>') +
        '<em>' +
        esc(P(t.who).name) +
        (t.st === 'done' ? ' ✓' : '') +
        (sl ? ' <span class="slip">+' + sl + ' วัน</span>' : '') +
        '</em></div></div>';
      (t.deps || []).forEach((d) => {
        const pi = idx[d.id];
        if (pi === undefined) return;
        const pt = rows[pi].t;
        const y1 = Y[pi] + RH / 2,
          y2 = Y[i] + RH / 2,
          x2 = x;
        let path;
        if (d.type === 'SS') {
          const x1 = X(startOf(pt)),
            xm = Math.min(x1, x2) - 10;
          path = 'M' + x1 + ' ' + y1 + ' H' + xm + ' V' + y2 + ' H' + (x2 - 2);
        } else {
          const x1 = X(pt.due) + pp;
          if (x2 - x1 >= 14) path = 'M' + x1 + ' ' + y1 + ' H' + (x1 + 8) + ' V' + y2 + ' H' + (x2 - 2);
          else {
            const ym = y1 + (y2 > y1 ? RH / 2 : -RH / 2);
            path =
              'M' +
              x1 +
              ' ' +
              y1 +
              ' H' +
              (x1 + 8) +
              ' V' +
              ym +
              ' H' +
              (x2 - 10) +
              ' V' +
              y2 +
              ' H' +
              (x2 - 2);
          }
        }
        const go = d.go && pt.st !== 'done';
        const drv =
          !go &&
          isC(d.id) &&
          isC(t.id) &&
          (d.type === 'SS' ? startOf(pt) === startOf(t) : addWD(pt.due, 1) === startOf(t));
        arr +=
          '<path class="ar' +
          (drv ? ' cp' : '') +
          (go ? ' go' : '') +
          '" d="' +
          path +
          '" marker-end="url(#' +
          (drv ? 'ahc' : 'ah') +
          ')"/><path class="arh" data-from="' +
          d.id +
          '" data-to="' +
          t.id +
          '" d="' +
          path +
          '"><title>' +
          esc(depTxt(d, pt.title) + (go ? ' — ไปต่อก่อนแล้ว (ยังติดตาม)' : '')) +
          '</title></path>';
      });
    });
    const own = p.owner === S.me || isBoss();
    const gsum2 =
      nSlip || nCf
        ? '<p class="gsum">' +
          (nSlip
            ? '<span class="slip">ช้ากว่าแผน ' +
              nSlip +
              ' งาน</span><span class="meta">เส้นเทาใต้แถบ = แผนเดิม</span>'
            : '') +
          (nCf ? '<span class="slip">⚠ ' + nCf + ' งานอิงวัน X เริ่มไม่ทัน (กรอบประแดง)</span>' : '') +
          (nSlip && own && p.status !== 'draft'
            ? '<button type="button" class="btn sm ghost" data-rebase="' + p.id + '">ตั้งเป็นแผนใหม่</button>'
            : '') +
          '</p>'
        : '';
    const H = Y.length ? Y[Y.length - 1] + (rows[rows.length - 1].x ? gExp.h : RH) : 0;
    return (
      '<div class="gtool"><div class="seg" role="group" aria-label="ซูม"><button type="button" data-gz="-1" aria-label="ซูมออก"' +
      ((S.gz ?? 1) === 0 ? ' disabled' : '') +
      '>−</button><span class="zl">' +
      z.n +
      '</span><button type="button" data-gz="1" aria-label="ซูมเข้า"' +
      ((S.gz ?? 1) === 2 ? ' disabled' : '') +
      '>+</button></div>' +
      '<button type="button" class="btn sm ghost" id="gToday">ไปที่วันนี้</button><button type="button" class="btn sm ghost" id="gCp" aria-pressed="' +
      (S.cp !== false) +
      '">Critical path</button><button type="button" class="btn sm ghost" id="gHol">วันหยุด</button><span class="meta">ลากแถบ = เลื่อนวัน · ลากขอบขวา = เปลี่ยนจำนวนวัน · ลากจุด ● ไปวางบนงานอื่น = ผูกลำดับ · ลาก ⋮⋮ = ย้ายแถว · ลาก ◆ = ย้ายวัน milestone/วัน X · คลิกชื่องาน = ดูรายละเอียด</span></div>' +
      '<!--GSUM2-->' +
      (cp
        ? '<p class="gsum"><span><span class="gcp">CP</span>เส้นทางวิกฤต ' +
          cp.set.size +
          ' งาน</span><span>คาดว่างานสุดท้ายเสร็จ <strong>' +
          fmt(cp.end) +
          '</strong></span>' +
          (cp.end > p.target
            ? '<span class="over">ช้ากว่าเป้าหมาย (' +
              fmt(p.target) +
              ') ' +
              wdCount(shiftD(p.target, 1), cp.end) +
              ' วันทำงาน — ลดวันหรือทำขนานกันในงาน CP</span>'
            : '<span style="color:var(--green)">ทันเป้าหมาย ' +
              fmt(p.target) +
              ' · เผื่อ ' +
              Math.max(0, wdCount(shiftD(cp.end, 1), p.target)) +
              ' วันทำงาน</span>') +
          '</p>'
        : '') +
      '<div class="gw2"' +
      (S.glw ? ' style="--glw:' + S.glw + 'px"' : '') +
      '><button type="button" class="gcr" aria-label="ลากเพื่อปรับความกว้างคอลัมน์งาน (ลูกศรซ้าย/ขวา · ดับเบิลคลิก = พอดีชื่อยาวสุด)" title="ลากเพื่อขยายคอลัมน์งาน · ดับเบิลคลิก = พอดีชื่อยาวสุด"></button><div class="gl2"><div class="gh2"><div class="gn" style="font-weight:700;font-size:14px">งาน</div></div>' +
      left +
      '</div>' +
      '<div class="gs" id="gs" data-pid="' +
      p.id +
      '"><div class="gin' +
      (p.status === 'draft' ? ' draft' : '') +
      '" style="width:' +
      W +
      'px" data-pp="' +
      pp +
      '" data-lo="' +
      lo +
      '"><div class="gh2 gax"><div class="gt1">' +
      top +
      '</div><div class="gt2">' +
      bot +
      '</div></div>' +
      '<div class="gbody" style="height:' +
      H +
      'px;' +
      we +
      '">' +
      hol +
      (XMS
        ? '<div class="gxl" style="left:' +
          (X(XMS.due) + pp / 2) +
          'px" title="' +
          esc('วัน X · ' + XMS.t + ' · ' + fmt(XMS.due)) +
          '"><b>X</b></div>'
        : '') +
      (tx >= 0 && tx <= W ? '<div class="gnow" style="left:' + tx + 'px"></div>' : '') +
      '<div class="gtgt" style="left:' +
      (X(p.target) + pp) +
      'px"></div>' +
      '<svg class="garr" width="' +
      W +
      '" height="' +
      H +
      '"><defs><marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="var(--mute)"/></marker><marker id="ahc" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z" fill="var(--red)"/></marker></defs>' +
      arr +
      '<line id="glink" x1="0" y1="0" x2="0" y2="0" stroke="var(--sky)" stroke-width="2" stroke-dasharray="4 3" visibility="hidden"/></svg>' +
      right +
      '</div></div></div>' +
      (EXP ? '<div class="gxo' + (gExp.anim ? '' : ' open') + '" id="xslot" data-g="1"></div>' : '') +
      '</div>' +
      '<p class="meta" style="margin-top:8px"><span><span style="color:#93c3f0">■</span> ต้องทำ</span><span><span style="color:var(--sky)">■</span> กำลังทำ</span><span><span style="color:var(--amber)">■</span> รอผู้อื่น</span><span><span style="color:var(--green)">■</span> เสร็จ</span><span><span style="color:var(--red)">■</span> เลยกำหนด</span><span style="color:var(--red)">│ วันนี้</span><span style="color:var(--sky)">┆ เป้าหมายโครงการ</span><span><span style="color:var(--red)">▬</span> วันหยุดราชการ</span><span><span class="gcp">CP</span>เส้นทางวิกฤต</span><span><span style="color:var(--amber)">◆</span> วัน X</span><span style="color:#b7791f">┅ ไปต่อก่อน</span><span>จำนวนวัน = ' +
      (p.count === 'cd' ? 'วันปฏิทิน' : 'วันทำงาน (ไม่นับเสาร์–อาทิตย์และวันหยุด)') +
      '</span>' +
      (XMS ? '<span style="color:#b7791f">│X = ' + esc(XMS.t) + ' ' + fmt(XMS.due) + '</span>' : '') +
      '</p>'
    ).replace('<!--GSUM2-->', gsum2);
  }
  function afterGantt() {
    const g = document.getElementById('gs');
    if (!g) return;
    if (gScroll !== null && gScrollPid === g.dataset.pid) g.scrollLeft = gScroll;
    else {
      const n = g.querySelector('.gnow');
      if (n) g.scrollLeft = Math.max(0, n.offsetLeft - g.clientWidth / 3);
    }
    gScrollPid = g.dataset.pid;
    g.onscroll = () => {
      gScroll = g.scrollLeft;
    };
  }
  function vProject(id) {
    const p = PJ(id);
    if (!p) {
      location.hash = 'projects';
      return;
    }
    const s = pStats(p),
      own = p.owner === S.me || isBoss();
    const msHtml = p.ms
      .slice()
      .sort((a, b) => a.due.localeCompare(b.due))
      .map((m) => {
        const ts = s.ts.filter((t) => t.ms === m.id);
        const late = !m.done && diff(m.due) < 0;
        return (
          '<li class="tgrp"><span style="color:' +
          (m.done ? 'var(--green)' : late ? 'var(--red)' : 'var(--mute)') +
          '">◆</span>' +
          esc(m.t) +
          ' <span class="meta">' +
          (m.done
            ? 'เสร็จ ' + fmt(m.done)
            : fmt(m.due) + (late ? ' · <span class="over">เลยกำหนด</span>' : '')) +
          ' · ' +
          ts.length +
          ' งาน</span>' +
          (own && !m.done
            ? '<button type="button" class="btn sm ghost" data-msdone="' + m.id + '">ปิด milestone</button>'
            : '') +
          '</li>' +
          (ts.map((t) => tRow(t, TCP)).join('') || '<li class="tem">ยังไม่มีงาน</li>')
        );
      })
      .join('');
    const loose = s.ts.filter((t) => !t.ms);
    const toggle =
      '<span class="sel"><span class="seg" role="group" aria-label="มุมมองโครงการ"><button type="button" data-pv="list" aria-pressed="' +
      (S.pView !== 'gantt') +
      '">รายการ</button><button type="button" data-pv="gantt" aria-pressed="' +
      (S.pView === 'gantt') +
      '">Gantt</button></span><button type="button" class="btn sm" id="add" data-p="' +
      p.id +
      '">+ งาน</button></span>';
    const dr = p.status === 'draft';
    if (dr && S.pView !== 'gantt') {
      S.pView = 'gantt';
      return vProject(id);
    }
    if (dr) syncMs(p);
    const dbar = dr
      ? '<div class="draftbar"><div class="r"><span class="dtag">DRAFT</span><strong>' +
        (p.draft && p.draft.by === 'ai' ? 'นำเข้าจากร่างเดิม' : 'ร่างจากแม่แบบในระบบ') +
        ' — ยังไม่แจ้งใคร</strong><span class="meta">ลาก/ปรับวัน ผูกลำดับ เปลี่ยนคนรับผิดชอบใน Gantt ได้เลย แล้วกด Deploy</span></div>' +
        (p.draft && p.draft.notes
          ? '<div class="meta" style="font-size:14px">💡 ' + esc(p.draft.notes) + '</div>'
          : '') +
        '<div class="r">' +
        (own
          ? '<button type="button" class="btn" data-deploy="' +
            p.id +
            '">เริ่มโครงการ</button><button type="button" class="btn ghost" data-redraft="' +
            p.id +
            '">ร่างใหม่จากแม่แบบ</button><button type="button" class="btn ghost" data-deldraft="' +
            p.id +
            '" style="color:var(--red)">ทิ้ง draft</button>'
          : '<span class="meta">เฉพาะเจ้าของโครงการ (' + esc(P(p.owner).name) + ') deploy ได้</span>') +
        '</div></div>'
      : '';
    main.innerHTML =
      '<button type="button" class="back" data-go="projects">← โครงการทั้งหมด</button>' +
      dbar +
      '<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:end"><div><h1 class="h1">' +
      esc(p.title) +
      '</h1><p class="sub">' +
      esc(p.goal) +
      '</p></div><div class="sel">' +
      hlChip(p.health.v) +
      '<button type="button" class="btn sm ghost" data-health="' +
      p.id +
      '">' +
      (own ? 'อัปเดตสถานะ' : 'ดูสถานะ') +
      '</button><button type="button" class="btn sm ghost" data-pset="' +
      p.id +
      '" aria-expanded="' +
      (pSet === p.id) +
      '">⚙ ตั้งค่าโครงการ</button></div></div>' +
      (pSet === p.id ? psetHtml(p, own) : '') +
      '<div class="hero"><div class="kpi"><strong style="color:var(--sky)">' +
      s.pct +
      '%</strong><small>' +
      s.done +
      '/' +
      s.total +
      ' งานเสร็จ</small></div><div class="kpi r"><strong>' +
      s.over +
      '</strong><small>งานช้ากว่าแผน</small></div><div class="kpi a"><strong>' +
      (s.next ? diff(s.next.due) : '-') +
      '</strong><small>วันถึง milestone ถัดไป</small></div><div class="kpi"><strong>' +
      diff(p.target) +
      '</strong><small>วันถึงเป้าหมาย ' +
      fmt(p.target) +
      '</small></div></div>' +
      (S.pView === 'gantt'
        ? '<section class="box" style="margin-bottom:18px"><h2>Gantt — งานและ milestone ' +
          toggle +
          '</h2>' +
          gantt(p, s) +
          '</section><div>'
        : '<section class="box" style="margin-bottom:18px"><h2>Milestone และงาน ' +
          toggle +
          '</h2>' +
          '<div class="tt"' +
          ttAttr(TCP) +
          '><ul class="list">' +
          ttHead(TCP) +
          msHtml +
          (loose.length
            ? '<li class="tgrp">ไม่ได้อยู่ใน milestone <span class="meta">· ' +
              loose.length +
              ' งาน</span></li>' +
              loose.map((t) => tRow(t, TCP)).join('')
            : '') +
          '</ul></div></section><div>') +
      '<div style="display:grid;gap:18px;align-content:start;align-items:start;grid-template-columns:repeat(auto-fit,minmax(280px,1fr))"><section class="box"><h2>ทีม</h2><div class="meta" style="font-size:15px">' +
      p.members
        .map((m) => '<span>' + esc(P(m).name) + (m === p.owner ? ' (เจ้าของ)' : '') + '</span>')
        .join('') +
      '</div></section>' +
      '<section class="box"><h2>อัปเดตรายสัปดาห์</h2>' +
      (own
        ? '<label class="meta" for="uTxt">เขียน 2–3 บรรทัด ทีมและผู้บริหารเห็นในหน้าโครงการ</label><textarea id="uTxt" rows="3" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--bg);font-size:16px;margin:6px 0"></textarea><button type="button" class="btn sm line" data-post="' +
          p.id +
          '">โพสต์</button>'
        : '<p class="meta">เจ้าของโครงการเป็นคนโพสต์</p>') +
      (p.upd
        .slice()
        .reverse()
        .map(
          (u) =>
            '<div class="upd"><div class="meta"><span>' +
            fmt(u.at) +
            '</span><span>' +
            esc(P(u.by).name) +
            '</span>' +
            hlChip(u.h) +
            '</div>' +
            esc(u.txt) +
            '</div>',
        )
        .join('') || '<p class="meta">ยังไม่มีอัปเดต</p>') +
      '</section></div></div>';
  }

  let pSet = null,
    pSetAnim = false;
  function psetHtml(p, own) {
    const dis = own ? '' : ' disabled',
      mode = p.mode || 'cal',
      cnt = p.count || 'wd',
      xm = p.mode === 'x' && p.ms.find((m) => m.id === p.xms);
    return (
      '<div class="xa psbox' +
      (pSetAnim ? '' : ' open') +
      '" id="psetBox"><div class="xi"><div class="dlg xp pset" data-mode="' +
      mode +
      '" data-count="' +
      cnt +
      '">' +
      '<button type="button" class="xcl" data-sclose aria-label="ปิดการตั้งค่า">' +
      CHEV +
      '</button>' +
      (own ? '' : '<div class="ext">เฉพาะเจ้าของโครงการ (' + esc(P(p.owner).name) + ') แก้ได้</div>') +
      '<div class="xg ps1"><label class="xt"><span>ชื่อโครงการ</span><input id="sT" value="' +
      esc(p.title) +
      '"' +
      dis +
      '></label><label><span>เจ้าของ</span><select id="sO"' +
      dis +
      '>' +
      accountOptions(p.owner) +
      '</select></label><label><span>วันเริ่ม</span><input id="sS" type="date" value="' +
      p.start +
      '"' +
      dis +
      '></label><label><span>วันเป้าหมาย</span><input id="sD" type="date" value="' +
      p.target +
      '"' +
      dis +
      '></label></div>' +
      '<label><span>เป้าหมาย</span><input id="sG" value="' +
      esc(p.goal || '') +
      '"' +
      dis +
      '></label>' +
      '<section><h4>สมาชิก</h4><div class="chips">' +
      accountChoices(p.members).map(
        (x) =>
          '<label class="mchip"><input type="checkbox" value="' +
          x.id +
          '"' +
          (p.members.includes(x.id) ? ' checked' : '') +
          (x.id === p.owner || !own ? ' disabled' : '') +
          '>' +
          esc(x.name) + (x.historical ? ' · ยังไม่เชื่อมบัญชี' : '') +
          '</label>',
      ).join('') +
      '</div></section>' +
      '<div class="xf"><section><h4>กำหนดวันของงาน</h4><span class="seg" role="radiogroup" aria-label="กำหนดวันของงาน"><button type="button" data-sm="cal" aria-pressed="' +
      (mode === 'cal') +
      '"' +
      dis +
      '>ตามปฏิทิน</button><button type="button" data-sm="x" aria-pressed="' +
      (mode === 'x') +
      '"' +
      dis +
      '>อิงวัน X</button></span>' +
      '<p class="hint" id="sMH">' +
      (mode === 'x'
        ? 'ทุกงานกำหนดเป็น X−n / X+n · ย้ายวัน X แล้วทั้งโครงการเลื่อนตาม'
        : 'ทุกงานมีวันเริ่ม + จำนวนวัน + ลำดับงาน') +
      '</p>' +
      '<div class="xx"><label><span>วัน X คือ</span><input id="sXn" value="' +
      esc(xm ? xm.t : '') +
      '" placeholder="เช่น วันตรวจ กพท."' +
      dis +
      '></label><label><span>วันที่ X</span><input id="sXd" type="date" value="' +
      (xm ? xm.due : p.target) +
      '"' +
      dis +
      '></label></div></section>' +
      '<section><h4>นับวัน</h4><span class="seg" role="radiogroup" aria-label="นับวัน"><button type="button" data-sc="wd" aria-pressed="' +
      (cnt === 'wd') +
      '"' +
      dis +
      '>วันทำงาน</button><button type="button" data-sc="cd" aria-pressed="' +
      (cnt === 'cd') +
      '"' +
      dis +
      '>วันปฏิทิน</button></span>' +
      '<p class="hint" id="sCH">' +
      (cnt === 'wd'
        ? 'ข้ามเสาร์–อาทิตย์และวันหยุด · X−1 ของวันจันทร์ = วันศุกร์'
        : 'นับทุกวัน รวมเสาร์–อาทิตย์และวันหยุด') +
      '</p></section></div>' +
      '<p class="meta" id="sPrev"></p>' +
      '<div class="xbar"><span class="sp"></span><button type="button" class="btn ghost" data-sclose>' +
      (own ? 'ยกเลิก' : 'ปิด') +
      '</button>' +
      (own ? '<button type="button" class="btn" id="sSave">บันทึก</button>' : '') +
      '</div></div></div></div>'
    );
  }
  function psetPreview(p) {
    const B = document.querySelector('.pset');
    if (!B) return;
    const m = B.dataset.mode,
      c = B.dataset.count,
      n = S.tasks.filter((t) => t.proj === p.id && t.src === 'hub' && t.st !== 'done').length,
      out = [];
    if (m !== (p.mode || 'cal'))
      out.push(
        m === 'x'
          ? 'งานที่ยังไม่เสร็จ ' + n + ' งานจะแปลงเป็น X±n โดยวันเท่าเดิม'
          : 'งานคงวันเดิม แต่จะไม่เลื่อนตามวัน X อีก',
      );
    if (c !== (p.count || 'wd')) out.push('จำนวนวันของแต่ละงานจะคำนวณใหม่ให้วันเริ่ม–จบเท่าเดิม');
    B.querySelector('#sPrev').textContent = out.join(' · ');
    B.querySelector('#sMH').textContent =
      m === 'x'
        ? 'ทุกงานกำหนดเป็น X−n / X+n · ย้ายวัน X แล้วทั้งโครงการเลื่อนตาม'
        : 'ทุกงานมีวันเริ่ม + จำนวนวัน + ลำดับงาน';
    B.querySelector('#sCH').textContent =
      c === 'wd'
        ? 'ข้ามเสาร์–อาทิตย์และวันหยุด · X−1 ของวันจันทร์ = วันศุกร์'
        : 'นับทุกวัน รวมเสาร์–อาทิตย์และวันหยุด';
  }
  function closePset(after) {
    const w = document.getElementById('psetBox');
    const done = () => {
      pSet = null;
      render();
      after && after();
    };
    if (!w || RM) {
      done();
      return;
    }
    w.classList.remove('open');
    setTimeout(done, AT);
  }
  function applyMode(p, mode, count, xn, xd) {
    const ts = S.tasks.filter((t) => t.proj === p.id && t.src === 'hub' && t.st !== 'done');
    const oldX = p.mode === 'x' && p.ms.find((m) => m.id === p.xms);
    if ((p.count || 'wd') !== count) {
      p.count = count;
      withP(p, () =>
        ts.forEach((t) => {
          t.dur = Math.max(1, wdCount(startOf(t), t.due));
          if (t.anc && oldX) t.anc.off = wdDiff(oldX.due, t.due);
        }),
      );
    }
    if (mode === 'x') {
      let m = oldX || (p.xms && p.ms.find((z) => z.id === p.xms));
      if (!m) {
        m = { id: 'mx' + Date.now(), t: xn, due: xd, fixed: true };
        p.ms.push(m);
        p.xms = m.id;
      }
      if (p.mode !== 'x') {
        m.t = xn;
        m.due = xd;
        m.fixed = true;
        withP(p, () =>
          ts.forEach((t) => {
            t.anc = { ms: m.id, off: wdDiff(m.due, t.due) };
          }),
        );
      } else {
        m.t = xn;
        m.due = xd;
        m.fixed = true;
        withP(p, () =>
          ts.forEach((t) => {
            if (!t.anc || t.anc.ms !== m.id) t.anc = { ms: m.id, off: wdDiff(m.due, t.due) };
          }),
        );
      }
    } else {
      S.tasks.filter((t) => t.proj === p.id).forEach((t) => delete t.anc);
    }
    p.mode = mode;
    schedule(S.tasks, p.id);
  }
  function saveSettings(p) {
    const B = document.querySelector('.pset'),
      v = (s) => B.querySelector(s);
    const ti = v('#sT').value.trim();
    if (!ti) {
      v('#sT').focus();
      toast('ใส่ชื่อโครงการ');
      return;
    }
    const mode = B.dataset.mode,
      count = B.dataset.count,
      xn = v('#sXn').value.trim() || 'วัน X',
      xd = v('#sXd').value;
    if (mode === 'x' && !xd) {
      v('#sXd').focus();
      toast('ใส่วันที่ของวัน X');
      return;
    }
    const snapP = JSON.stringify(p),
      snapT = JSON.stringify(S.tasks.filter((t) => t.proj === p.id));
    const owner = v('#sO').value;
    const selectedMembers=[...B.querySelectorAll('.mchip input:checked')].map(i=>i.value);
    if ((owner!==p.owner && !assignable(owner)) || selectedMembers.some(id=>!p.members.includes(id)&&!assignable(id))) { toast('เลือกผู้รับผิดชอบจากบัญชีกลางที่ใช้งานได้'); return; }
    Object.assign(p, {
      title: ti,
      goal: v('#sG').value.trim(),
      owner,
      start: v('#sS').value || p.start,
      target: v('#sD').value || p.target,
      members: [...new Set([owner, ...[...B.querySelectorAll('.mchip input:checked')].map((i) => i.value)])],
    });
    applyMode(p, mode, count, xn, xd);
    if (p.status === 'draft') syncMs(p);
    save();
    closePset(() =>
      toast('บันทึกการตั้งค่าแล้ว', () => {
        const o = JSON.parse(snapP);
        Object.keys(p).forEach((k) => delete p[k]);
        Object.assign(p, o);
        JSON.parse(snapT).forEach((x) => {
          const t = S.tasks.find((y) => y.id === x.id);
          if (t) {
            Object.keys(t).forEach((k) => delete t[k]);
            Object.assign(t, x);
          }
        });
        save();
        render();
        toast('ย้อนการตั้งค่าแล้ว');
      }),
    );
  }
  let EF = '';
  let EA = '';
  function vExpiry() {
    const L = S.exp
      .filter((e) => e.type !== 'person' && (!EF || e.type === EF) && (!EA || (EA === 'any' ? !!acOfE(e) : acOfE(e) === EA)))
      .sort((a, b) => a.exp.localeCompare(b.exp));
    const cnt = (k) =>
      S.exp.filter((e) => {
        if (e.type === 'person') return false;
        const d = diff(e.exp);
        return k === 'x' ? d < 0 : k === '30' ? d >= 0 && d <= 30 : k === '90' ? d > 30 && d <= 90 : d > 90;
      }).length;
    const T = { aircraft: 'เครื่องบิน', tool: 'เครื่องมือ', org: 'เอกสารองค์กร' };
    const pend = S.exp.filter((e) => e.type !== 'person' && e.pending);
    main.innerHTML =
      '<h1 class="h1">วันหมดอายุ</h1><p class="sub">เครื่องบิน เครื่องมือ และเอกสารองค์กร · วันหมดอายุของบุคลากรดูและจัดการใน AeroFBO</p>' +
      (pend.length
        ? '<section class="box" style="margin-top:14px;border-color:var(--amber)"><h2>รอ verify ' +
          pend.length +
          ' รายการ</h2><ul class="list">' +
          pend
            .map(
              (e) =>
                '<li class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><strong>' +
                esc(e.kind) +
                '</strong><div class="meta"><span>' +
                esc(expName(e)) +
                '</span><span>วันใหม่ ' +
                fmt(e.pending.to) +
                '</span><span>ส่งโดย ' +
                esc(P(e.pending.by).name) +
                '</span>' +
                (e.pending.file ? ((f) => (/^https:\/\//.test(f) ? '<a class="chip" href="' + esc(f) + '" target="_blank" rel="noopener noreferrer">' + esc(f.replace(/^https:\/\//, '').slice(0, 48)) + ' ↗</a>' : '<span class="chip">' + esc(f) + '</span>'))(e.pending.file) : '') +
                '</div></div>' +
                (positions.has('CMM')
                  ? '<button type="button" class="btn sm" data-verify="' + e.id + '">Verify</button>'
                  : '<span class="pill p-yel">รอ verify</span>') +
                '</li>',
            )
            .join('') +
          '</ul></section>'
        : '') +
      '<div class="hero"><div class="kpi r"><strong>' +
      cnt('x') +
      '</strong><small>หมดอายุแล้ว</small></div><div class="kpi a"><strong>' +
      cnt('30') +
      '</strong><small>ภายใน 30 วัน</small></div><div class="kpi"><strong style="color:var(--yel)">' +
      cnt('90') +
      '</strong><small>31–90 วัน</small></div><div class="kpi g"><strong>' +
      cnt('ok') +
      '</strong><small>มากกว่า 90 วัน</small></div></div>' +
      '<div class="bar"><div class="seg" role="group" aria-label="ประเภท"><button type="button" data-ef="" aria-pressed="' +
      (EF === '') +
      '">ทั้งหมด</button>' +
      Object.entries(T)
        .map(
          ([k, v]) =>
            '<button type="button" data-ef="' + k + '" aria-pressed="' + (EF === k) + '">' + v + '</button>',
        )
        .join('') +
      '</div><select id="fAc" aria-label="เครื่องบิน">' +
      opt('', 'ทุกเครื่อง / ไม่ระบุ', EA) +
      opt('any', 'เฉพาะที่ผูกกับเครื่องบิน', EA) +
      S.ac.map((a) => opt(a.id, '✈ ' + a.reg, EA)).join('') +
      '</select><button type="button" class="btn" id="addExp">+ เพิ่มรายการ</button></div>' +
      '<section class="box"><table class="stack"><thead><tr><th>รายการ</th><th>ของ</th><th>เครื่องบิน</th><th>เลขที่</th><th>หมดอายุ</th><th>สถานะ</th><th>ผู้ต่ออายุ</th><th></th></tr></thead><tbody>' +
      L.map((e) => {
        const b = band(diff(e.exp)),
          ok = canSeeSens(e);
        return (
          '<tr><td data-l="รายการ"><button type="button" class="t ek" data-eedit="' +
          e.id +
          '" title="แก้ไข / ผูกเครื่องบิน">' +
          esc(e.kind) +
          '</button>' +
          (e.mand ? ' <span class="pill p-gray" title="ต้องมีก่อนบิน">ต้องมีก่อนบิน</span>' : '') +
          '</td><td data-l="ของ">' +
          esc(e.type === 'aircraft' ? 'ตัวเครื่อง' : e.type === 'person' ? P(e.subj).name : e.subj) +
          '</td><td data-l="เครื่องบิน">' +
          (acChip(acOfE(e)) || '<span class="meta">—</span>') +
          '</td><td data-l="เลขที่">' +
          (ok ? esc(e.ref) : '<span class="meta">🔒 จำกัดสิทธิ์</span>') +
          '</td><td>' +
          fmt(e.exp) +
          '</td><td><span class="pill ' +
          b[0] +
          '">' +
          b[1] +
          '</span>' +
          (e.pending ? ' <span class="pill p-yel">รอ verify</span>' : '') +
          '</td><td>' +
          esc(P(e.owner).name) +
          '</td><td>' +
          (ok
            ? '<button type="button" class="btn sm ghost" data-renew="' + e.id + '">ต่ออายุ</button>'
            : '') +
          '</td></tr>'
        );
      }).join('') +
      '</tbody></table></section>';
  }

  function plane(c) {
    return (
      '<svg viewBox="0 0 240 56" aria-hidden="true"><ellipse cx="120" cy="50" rx="80" ry="4" fill="var(--line)"/><path d="M30 30 Q34 22 60 22 L170 20 Q196 20 206 28 L214 30 Q206 36 170 36 L60 36 Q36 36 30 30Z" fill="' +
      c +
      '"/><path d="M96 22 L120 4 L136 4 L128 22Z M96 36 L120 52 L136 52 L128 36Z" fill="' +
      c +
      '" opacity=".75"/><path d="M40 22 L30 8 L40 8 L54 22Z" fill="' +
      c +
      '" opacity=".75"/><path d="M178 22 Q190 22 198 28 L178 28Z" fill="#c4dff7"/><rect x="212" y="18" width="3" height="24" rx="1.5" fill="var(--mute)"/></svg>'
    );
  }

  const prevWD = (s) => {
    let d = s;
    while (isWE(d)) d = shiftD(d, -1);
    return d;
  };
  const addM = (d, m) => {
    const x = parse(d);
    x.setMonth(x.getMonth() + m);
    return ymd(x);
  };
  const fh = (n) =>
    (Math.round(n * 10) / 10).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fi = (n) => Math.round(n).toLocaleString('en-US');
  const canCamo = () => positions.has('SYS') || positions.has('CMM') || positions.has('MM') || positions.has('ACM');
  const CAMO_AC = () => S.ac.filter((a) => S.camo && S.camo[a.id]);
  const CATS = {
    airframe: 'Airframe',
    ndt: 'NDT',
    engine: 'เครื่องยนต์',
    avionics: 'Avionics',
    other: 'อื่น ๆ',
  };
  const ampFor = (a) => Object.values(S.amp || {}).find((T) => T.type === a.type);
  let CV = null,
    CSEL = new Set(),
    TV = null;
  function dueOf(it, c) {
    const r = {};
    if (it.kind === 'once') {
      if (it.st === 'open' && it.due) {
        r.dd = it.due;
        r.remD = diff(it.due);
        r.est = it.due;
      }
      return r;
    }
    if (it.ih) {
      r.dh = it.lastH + it.ih;
      r.remH = r.dh - c.hrs;
      if (c.util > 0) r.hEst = addD(Math.max(0, Math.ceil(r.remH / (c.util / 7))));
    }
    if (it.ic) {
      r.dc = (it.lastC || 0) + it.ic;
      r.remC = r.dc - (c.cyc || 0);
      if (c.cutil > 0) r.cEst = addD(Math.max(0, Math.ceil(r.remC / (c.cutil / 7))));
    }
    if (it.im && it.lastD) {
      r.dd = addM(it.lastD, it.im);
      r.remD = diff(r.dd);
    }
    r.est = [r.dd, r.hEst, r.cEst].filter(Boolean).sort()[0];
    if ((r.remH !== undefined && r.remH < 0) || (r.remC !== undefined && r.remC < 0))
      r.est = r.est && r.est < ymd(today()) ? r.est : ymd(today());
    return r;
  }
  function dueBand(r) {
    if (!r.est) return ['p-gray', '—', 99999];
    const late =
        (r.remH !== undefined && r.remH < 0) ||
        (r.remD !== undefined && r.remD < 0) ||
        (r.remC !== undefined && r.remC < 0),
      d = diff(r.est);
    if (late) return ['p-red', 'เลยกำหนด', -1];
    if (d <= 30 || (r.remH !== undefined && r.remH <= 10) || (r.remC !== undefined && r.remC <= 20))
      return ['p-or', 'ใกล้ครบ', d];
    if (d <= 90) return ['p-yel', 'ภายใน 90 วัน', d];
    return ['p-gr', 'ปกติ', d];
  }
  const ivTxt = (it) => {
    const p = [
      it.ih ? fi(it.ih) + ' ชม.' : '',
      it.ic ? fi(it.ic) + ' landings' : '',
      it.im ? (it.im % 12 === 0 && it.im >= 24 ? it.im / 12 + ' ปี' : it.im + ' เดือน') : '',
    ].filter(Boolean);
    return p.join(' / ') + (p.length > 1 ? ' <span class="meta">(อันไหนถึงก่อน)</span>' : '');
  };
  const remTxt = (r) =>
    [
      r.remH !== undefined
        ? r.remH < 0
          ? '<span class="over">เลย ' + fh(-r.remH) + ' ชม.</span>'
          : 'เหลือ ' + fh(r.remH) + ' ชม.'
        : '',
      r.remC !== undefined
        ? r.remC < 0
          ? '<span class="over">เลย ' + fi(-r.remC) + ' landings</span>'
          : 'เหลือ ' + fi(r.remC) + ' landings'
        : '',
      r.remD !== undefined
        ? r.remD < 0
          ? '<span class="over">เลย ' + -r.remD + ' วัน</span>'
          : 'อีก ' + r.remD + ' วัน'
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
  const dueAt = (r) =>
    [
      r.dh !== undefined ? fh(r.dh) + ' ชม.' : '',
      r.dc !== undefined ? fi(r.dc) + ' ldg' : '',
      r.dd ? fmt(r.dd) : '',
    ]
      .filter(Boolean)
      .join(' / ');
  function camoStats(id) {
    const c = S.camo[id],
      L = [...c.amp, ...(c.llp || []), ...c.ad.filter((x) => x.kind === 'rep' || x.st === 'open')]
        .map((it) => dueBand(dueOf(it, c)))
        .concat((c.docs || []).filter((d) => d.ex && d.exp).map(docBand));
    return {
      late: L.filter((b) => b[2] < 0).length,
      soon: L.filter((b) => b[2] >= 0 && b[2] <= 30).length,
      adOpen: c.ad.filter((x) => x.st === 'open').length,
      dd: c.dd.length,
      nb: [...c.amp, ...(c.llp || []), ...(c.docs || [])].filter((x) => x.nb).length,
      next: c.amp
        .map((it) => ({ it, r: dueOf(it, c) }))
        .filter((x) => x.r.est)
        .sort((a, b) => a.r.est.localeCompare(b.r.est))[0],
    };
  }
  function phaseItems(c, it) {
    const T = S.amp && S.amp[c.tpl];
    if (!T) return [];
    const ph = (id) => T.insp.find((p) => p.id === id);
    const own = ph(it.tid);
    if (!own) return [];
    return [
      ...own.items.map((x) => ({ x, from: null })),
      ...(own.inc || []).flatMap((id) => {
        const p = ph(id);
        return p ? p.items.map((x) => ({ x, from: p.t })) : [];
      }),
    ];
  }
  function camoSync() {
    if (!S.camo || !canCamo()) return;
    let ch = 0;
    const tod = ymd(today());
    S.tasks.forEach((t) => {
      if (!t.wp || t.st !== 'done' || t.wpDone) return;
      const c = S.camo[t.ac];
      if (!c) return;
      const dd = t.doneAt || tod;
      const upd = (it) => {
        it.lastD = dd;
        it.lastH = c.hrs;
        it.lastC = c.cyc || 0;
        delete it.wp;
        delete it.nb;
        if (it.kind === 'once') it.st = 'ok';
        if (it.kind === 'llp') it.sn = (it.sn ? it.sn + ' → ' : '') + 'ใหม่/overhaul ' + fmt(dd);
      };
      t.wp.forEach((id) => {
        const it = [...c.amp, ...c.ad, ...(c.llp || [])].find((x) => x.id === id);
        if (!it) return;
        upd(it);
        if (it.kind === 'insp')
          (it.inc || []).forEach((tid) => {
            const s2 = c.amp.find((x) => x.kind === 'insp' && x.tid === tid);
            if (s2 && !s2.wp)
              (Object.assign(s2, { lastD: dd, lastH: c.hrs, lastC: c.cyc || 0 }), delete s2.nb);
          });
      });
      t.wpDone = true;
      ch++;
    });
    if (ch) save();
  }
  function syncTpl(acId) {
    const c = S.camo[acId],
      T = S.amp[c.tpl];
    if (!T) return 0;
    let n = 0;
    const fix = (kind, list, arr) => {
      const keep = [];
      list.forEach((x) => {
        let it = arr.find((y) => y.tid === x.id);
        if (!it) {
          it = mkCItem(c, acId, kind, x, null);
          n++;
        } else {
          Object.assign(it, {
            t: x.t,
            ih: +x.ih || 0,
            im: kind === 'llp' ? (+x.iy || 0) * 12 : +x.im || 0,
            ic: +x.ic || 0,
          });
          if (kind === 'insp') it.inc = (x.inc || []).slice();
          if (kind === 'req') it.cat = x.cat;
          if (kind === 'llp') it.pn = x.pn;
        }
        keep.push(it);
      });
      arr.filter((y) => !list.some((x) => x.id === y.tid) && y.wp).forEach((y) => keep.push(y));
      return keep;
    };
    c.amp = [
      ...fix(
        'insp',
        T.insp,
        c.amp.filter((x) => x.kind === 'insp'),
      ),
      ...fix(
        'req',
        T.req,
        c.amp.filter((x) => x.kind === 'req'),
      ),
    ];
    c.llp = fix('llp', T.llp, c.llp || []);
    const od = c.docs || [];
    c.docs = (T.docs || []).map((x) => {
      let d = od.find((y) => y.tid === x.id);
      if (!d) {
        d = mkDoc(acId, x, null);
        n++;
      } else Object.assign(d, { t: x.t, cat: x.cat, ex: !!x.ex });
      return d;
    });
    c.tplV = T.v;
    return n;
  }
  function wpCell(it) {
    if (!it.wp) return '';
    const t = S.tasks.find((x) => x.id === it.wp);
    return t
      ? '<button type="button" class="wpl" data-open="' +
          t.id +
          '" title="' +
          esc(t.title) +
          '">WP · ' +
          ST.find((x) => x[0] === t.st)[1] +
          '</button>'
      : '';
  }
  function cTable(c, list, mode, ed) {
    if (!list.length) return '<p class="meta">ไม่มีรายการ</p>';
    const rows = list
      .map((it) => ({ it, r: dueOf(it, c) }))
      .sort((x, y) => (x.r.est || '9').localeCompare(y.r.est || '9'));
    const used = (it) =>
      [
        it.ih ? fh(c.hrs - it.lastH) + ' ชม.' : '',
        it.ic ? fi((c.cyc || 0) - (it.lastC || 0)) + ' ldg' : '',
        it.im ? Math.max(0, Math.round(-diff(it.lastD) / 36.5) / 10) + ' ปี' : '',
      ]
        .filter(Boolean)
        .join(' · ');
    return (
      '<table class="stack ct"><thead><tr>' +
      (ed ? '<th style="width:36px"></th>' : '') +
      '<th>' +
      (mode === 'llp' ? 'ชิ้นส่วน' : 'รายการ') +
      '</th><th>' +
      (mode === 'llp' ? 'อายุจำกัด' : 'รอบ') +
      '</th><th>' +
      (mode === 'llp' ? 'ใช้ไปแล้ว' : 'ทำล่าสุด') +
      '</th><th>ครบที่</th><th>เหลือ</th><th>คาดว่าครบ</th><th></th></tr></thead><tbody>' +
      rows
        .map(({ it, r }) => {
          const b = dueBand(r),
            pi = mode === 'insp' ? phaseItems(c, it) : [];
          return (
            '<tr class="b-' +
            b[0] +
            '">' +
            (ed
              ? '<td data-l="เลือก"><input type="checkbox" class="cs" data-cs="' +
                it.id +
                '"' +
                (CSEL.has(it.id) ? ' checked' : '') +
                (it.wp ? ' disabled title="อยู่ใน work package แล้ว"' : '') +
                ' aria-label="เลือก ' +
                esc(it.t) +
                '"></td>'
              : '') +
            '<td data-l="' +
            (mode === 'llp' ? 'ชิ้นส่วน' : 'รายการ') +
            '">' +
            (ed
              ? '<button type="button" class="t ek" data-citem="' +
                it.id +
                '" title="แก้ประวัติ">' +
                esc(it.t) +
                '</button>'
              : '<strong>' + esc(it.t) + '</strong>') +
            (mode === 'req' && it.cat ? ' <span class="pill p-gray">' + CATS[it.cat] + '</span>' : '') +
            (mode === 'llp'
              ? '<div class="meta"><span>P/N ' +
                esc(it.pn || '—') +
                '</span><span>S/N ' +
                esc(it.sn || '—') +
                '</span></div>'
              : '') +
            (it.nb
              ? ' <span class="pill p-or" title="ใส่วัน/ชั่วโมงที่ทำล่าสุดจาก logbook">⚠ ยังไม่ใส่ประวัติ</span>'
              : '') +
            (pi.length
              ? '<details class="phd"><summary>' +
                pi.length +
                ' รายการตรวจ' +
                ((it.inc || []).length ? ' (รวมรอบย่อย)' : '') +
                '</summary><ol>' +
                pi
                  .map(
                    (p) =>
                      '<li>' +
                      esc(p.x) +
                      (p.from ? ' <span class="meta">· จาก ' + esc(p.from) + '</span>' : '') +
                      '</li>',
                  )
                  .join('') +
                '</ol></details>'
              : '') +
            '</td>' +
            '<td data-l="' +
            (mode === 'llp' ? 'อายุจำกัด' : 'รอบ') +
            '">' +
            ivTxt(it) +
            '</td>' +
            '<td data-l="' +
            (mode === 'llp' ? 'ใช้ไปแล้ว' : 'ทำล่าสุด') +
            '">' +
            (mode === 'llp'
              ? used(it) + '<div class="meta">ใหม่/overhaul ' + fmt(it.lastD) + '</div>'
              : fmt(it.lastD) +
                (it.ih || it.ic
                  ? ' <span class="meta">· ' +
                    [it.ih ? fh(it.lastH) : '', it.ic ? fi(it.lastC || 0) + ' ldg' : '']
                      .filter(Boolean)
                      .join(' · ') +
                    '</span>'
                  : '')) +
            '</td>' +
            '<td data-l="ครบที่">' +
            dueAt(r) +
            '</td><td data-l="เหลือ">' +
            remTxt(r) +
            '</td><td data-l="คาดว่าครบ">' +
            (r.est ? fmt(r.est) : '—') +
            ' <span class="pill ' +
            b[0] +
            '">' +
            b[1] +
            '</span></td><td data-l="">' +
            wpCell(it) +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>'
    );
  }
  function vCamo() {
    const sub =
      '<div class="seg" role="group" aria-label="CAMO" style="margin:0 0 14px 8px"><button type="button" data-cv2="ac" aria-pressed="' +
      (S.cv2 !== 'tpl') +
      '">เครื่องที่ดูแล</button><button type="button" data-cv2="tpl" aria-pressed="' +
      (S.cv2 === 'tpl') +
      '">ชุดมาตรฐานตามแบบเครื่อง</button></div>';
    if (S.cv2 === 'tpl') return sub + vTpl();
    const L = CAMO_AC();
    if (!L.length) return sub + '<p>ยังไม่มีเครื่องที่ CAMO ดูแล</p>';
    if (!CV || !S.camo[CV]) CV = L[0].id;
    const a = AC(CV),
      c = S.camo[CV],
      ed = canCamo(),
      T = S.amp && S.amp[c.tpl],
      st = camoStats(CV);
    const tot = L.map((x) => camoStats(x.id)).reduce(
      (s, x) => ({
        late: s.late + x.late,
        soon: s.soon + x.soon,
        adOpen: s.adOpen + x.adOpen,
        dd: s.dd + x.dd,
      }),
      { late: 0, soon: 0, adOpen: 0, dd: 0 },
    );
    const arc = S.exp.find((e) => e.type === 'aircraft' && e.subj === CV && /^ARC/.test(e.kind)),
      ab = arc && band(diff(arc.exp));
    const stale = Date.now() - c.hAt > 7 * 86400e3;
    let h =
      sub +
      '<p class="note">CAMO = ข้อมูลช่วยวางแผน continuing airworthiness · รายการ/ชั่วโมงกรอกโดยผู้ดูแลเครื่อง · บันทึกทางการยังอยู่ที่ techlog / logbook / AeroFBO</p>' +
      '<div class="hero"><div class="kpi r"><strong>' +
      tot.late +
      '</strong><small>เลยกำหนด</small></div><div class="kpi a"><strong>' +
      tot.soon +
      '</strong><small>ครบภายใน 30 วัน</small></div><div class="kpi"><strong style="color:var(--red)">' +
      tot.adOpen +
      '</strong><small>AD / SB ยังไม่ทำ</small></div><div class="kpi"><strong style="color:var(--yel)">' +
      tot.dd +
      '</strong><small>Defect ที่เลื่อนไว้</small></div></div>' +
      '<div class="bar"><div class="seg" role="tablist" aria-label="เครื่องที่ CAMO ดูแล">' +
      L.map((x) => {
        const s2 = camoStats(x.id),
          n = s2.late + s2.soon;
        return (
          '<button type="button" role="tab" data-cv="' +
          x.id +
          '" aria-pressed="' +
          (x.id === CV) +
          '" aria-selected="' +
          (x.id === CV) +
          '">' +
          esc(x.reg) +
          (n ? ' <span class="cnt' + (s2.late ? ' r' : '') + '">' + n + '</span>' : '') +
          '</button>'
        );
      }).join('') +
      '</div><span class="meta">' +
      L.length +
      ' ลำที่ CAMO ดูแล</span></div>' +
      '<section class="box camo"><div class="chd"><div><span class="reg2">' +
      esc(a.reg) +
      '</span> <span class="meta">' +
      esc(a.type) +
      ' · ' +
      esc(a.own) +
      '</span>' +
      '<div class="meta" style="margin-top:4px"><span>TTAF <b style="color:var(--ink)">' +
      fh(c.hrs) +
      ' ชม.</b></span><span>Landings <b style="color:var(--ink)">' +
      fi(c.cyc || 0) +
      '</b></span><span>เฉลี่ย ' +
      c.util +
      ' ชม. · ' +
      (c.cutil || 0) +
      ' landings / สัปดาห์</span><span' +
      (stale ? ' class="warn"' : '') +
      '>อัปเดตโดย ' +
      esc(P(c.hBy).name) +
      ' · ' +
      ago(c.hAt) +
      (stale ? ' ⚠ เกิน 7 วัน' : '') +
      '</span></div>' +
      (T
        ? '<div class="meta" style="margin-top:2px"><span>ชุดมาตรฐาน: <button type="button" class="lnk" data-gotpl="' +
          T.key +
          '">' +
          esc(T.name) +
          '</button> · ' +
          esc(T.ref) +
          '</span>' +
          (c.tplV !== T.v
            ? '<span class="warn">ชุดมาตรฐานถูกแก้ไข' +
              (ed
                ? ' <button type="button" class="btn sm ghost" data-tsync="' + CV + '">ซิงก์</button>'
                : '') +
              '</span>'
            : '') +
          (st.nb ? '<span class="warn">⚠ ยังไม่ใส่ประวัติ ' + st.nb + ' รายการ</span>' : '') +
          '</div>'
        : '') +
      '</div>' +
      '<div class="sel">' +
      (arc
        ? '<span class="pill ' +
          ab[0] +
          '" title="' +
          esc(arc.ref) +
          '">ARC ' +
          fmt(arc.exp) +
          ' · ' +
          ab[1] +
          '</span>'
        : '') +
      (ed
        ? '<button type="button" class="btn sm ghost" data-hrs="' +
          CV +
          '">อัปเดตชั่วโมง</button><button type="button" class="btn sm ghost" data-arprep="' +
          CV +
          '">เตรียม Airworthiness review</button>'
        : '') +
      '</div></div>' +
      '<h3>รอบตรวจ (inspection) <span class="meta">แต่ละรอบมีรายการตรวจของตัวเอง · รอบใหญ่รวมรอบย่อย</span></h3>' +
      cTable(
        c,
        c.amp.filter((x) => x.kind === 'insp'),
        'insp',
        ed,
      ) +
      '<h3>ข้อกำหนดอื่น ๆ <span class="meta">airframe · NDT · avionics · เครื่องยนต์</span></h3>' +
      cTable(
        c,
        c.amp.filter((x) => x.kind !== 'insp'),
        'req',
        ed,
      ) +
      '<h3>ชิ้นส่วนอายุจำกัด (life-limited / hard time)</h3>' +
      cTable(c, c.llp || [], 'llp', ed) +
      (ed
        ? '<div class="sel wpbar"><button type="button" class="btn" id="mkWp"' +
          (CSEL.size ? '' : ' disabled') +
          '>สร้าง Work package' +
          (CSEL.size ? ' (' + CSEL.size + ' รายการ)' : '') +
          '</button><span class="meta">ติ๊กรายการจากทุกตาราง → ส่งเป็นงานให้ Part-145 · รอบตรวจจะแตกเป็นเช็กลิสต์ทุกข้อ · ปิด WP แล้วอัปเดต "ทำล่าสุด" ให้</span></div>'
        : '') +
      '<h3>เอกสารประจำเครื่อง & ของบนเครื่อง <span class="meta">C of A · C of R · radio licence · insurance · POH · first aid ฯลฯ</span></h3>' +
      docTable(c, ed) +
      ((lx) =>
        lx.length
          ? '<p class="meta">ผูกกับหน้าวันหมดอายุด้วย: ' +
            lx
              .map(
                (e) =>
                  '<span class="pill ' +
                  band(diff(e.exp))[0] +
                  '">' +
                  esc(e.kind) +
                  ' ' +
                  fmt(e.exp) +
                  '</span>',
              )
              .join(' ') +
            '</p>'
          : '')(S.exp.filter((e) => e.type === 'aircraft' && e.subj === CV)) +
      '<h3>AD / SB</h3><table class="stack ct"><thead><tr>' +
      (ed ? '<th style="width:36px"></th>' : '') +
      '<th>เลขที่</th><th>เรื่อง</th><th>แบบ</th><th>สถานะ</th><th>ครบถัดไป</th><th></th></tr></thead><tbody>' +
      c.ad
        .map((it) => {
          const r = dueOf(it, c),
            b = dueBand(r),
            S2 = { ok: ['p-gr', 'ทำแล้ว'], open: ['p-red', 'ยังไม่ทำ'], na: ['p-gray', 'ไม่เกี่ยวข้อง'] },
            sp = it.kind === 'rep' ? ['p-or', 'ทำซ้ำ'] : S2[it.st];
          const act = it.kind === 'rep' || it.st === 'open';
          return (
            '<tr>' +
            (ed
              ? '<td data-l="เลือก">' +
                (act
                  ? '<input type="checkbox" class="cs" data-cs="' +
                    it.id +
                    '"' +
                    (CSEL.has(it.id) ? ' checked' : '') +
                    (it.wp ? ' disabled' : '') +
                    ' aria-label="เลือก ' +
                    esc(it.ref) +
                    '">'
                  : '') +
                '</td>'
              : '') +
            '<td data-l="เลขที่"><strong>' +
            esc(it.ref) +
            '</strong></td><td data-l="เรื่อง">' +
            esc(it.t) +
            '</td><td data-l="แบบ">' +
            (it.kind === 'rep' ? 'ทำซ้ำทุก ' + ivTxt(it) : 'ครั้งเดียว') +
            '</td><td data-l="สถานะ"><span class="pill ' +
            sp[0] +
            '">' +
            sp[1] +
            '</span>' +
            (it.st === 'ok' && it.lastD ? ' <span class="meta">' + fmt(it.lastD) + '</span>' : '') +
            '</td><td data-l="ครบถัดไป">' +
            (act && r.est ? fmt(r.est) + ' <span class="pill ' + b[0] + '">' + b[1] + '</span>' : '—') +
            '</td><td data-l="">' +
            wpCell(it) +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table>' +
      '<h3>Defect ที่เลื่อนไว้ (deferred) ' +
      (ed
        ? '<button type="button" class="btn sm ghost" data-adddd="' + CV + '">+ บันทึก defect</button>'
        : '') +
      '</h3>' +
      (c.dd.length
        ? '<ul class="list">' +
          c.dd
            .map((d) => {
              const b = band(diff(d.due));
              return (
                '<li class="row" style="grid-template-columns:minmax(0,1fr) auto auto"><div><strong>' +
                esc(d.t) +
                '</strong><div class="meta"><span>' +
                esc(d.ref) +
                '</span><span>บันทึก ' +
                fmt(d.at) +
                ' โดย ' +
                esc(P(d.by).name) +
                '</span></div></div><span class="pill ' +
                b[0] +
                '">แก้ภายใน ' +
                fmt(d.due) +
                '</span>' +
                (ed
                  ? '<button type="button" class="btn sm ghost" data-ddfix="' + d.id + '">แก้แล้ว</button>'
                  : '') +
                '</li>'
              );
            })
            .join('') +
          '</ul>'
        : '<p class="meta">ไม่มี defect ที่เลื่อนไว้</p>') +
      '</section>';
    return h;
  }
  function vTpl() {
    const K = Object.keys(S.amp);
    if (!K.length) return '<p>ยังไม่มีชุดมาตรฐาน · สร้างจาก AMP / Maintenance Manual ของแบบเครื่องที่ใช้</p>' + (canCamo() ? '<button type="button" class="btn sm" id="newTpl">+ แบบเครื่องใหม่</button>' : '');
    if (!TV || !S.amp[TV]) TV = K[0];
    const T = S.amp[TV],
      ed = canCamo(),
      dis = ed ? '' : ' disabled';
    const inp = (path, v, ph, type, w) =>
      '<input data-tf="' +
      path +
      '" value="' +
      esc(v == null ? '' : v) +
      '"' +
      (ph ? ' placeholder="' + esc(ph) + '"' : '') +
      (type ? ' type="' + type + '" min="0"' : '') +
      (w ? ' style="width:' + w + '"' : '') +
      dis +
      ' aria-label="' +
      esc(ph || path) +
      '">';
    const using = S.ac.filter((a) => S.camo[a.id] && S.camo[a.id].tpl === TV),
      cand = S.ac.filter((a) => a.type === T.type && !S.camo[a.id]);
    let h =
      '<p class="note">ชุดมาตรฐาน = รายการที่ต้องทำของเครื่องแต่ละแบบ (จาก AMP / Maintenance Manual) · เครื่องใหม่แบบเดียวกันใช้ชุดนี้ตั้งต้นได้ทันที · แก้ชุดแล้วกดซิงก์ให้ทุกเครื่องที่ใช้ · ต้องยืนยันกับ AMP ที่อนุมัติ</p>' +
      '<div class="bar"><div class="seg" role="tablist" aria-label="แบบเครื่อง">' +
      K.map(
        (k) =>
          '<button type="button" data-tv="' +
          k +
          '" aria-pressed="' +
          (k === TV) +
          '">' +
          esc(S.amp[k].type) +
          '</button>',
      ).join('') +
      '</div>' +
      (ed ? '<button type="button" class="btn sm ghost" id="newTpl">+ แบบเครื่องใหม่</button>' : '') +
      '</div>' +
      '<section class="box tpl"><div class="g2"><label>ชื่อชุด' +
      inp('name', T.name) +
      '</label><label>อ้างอิง AMP / revision' +
      inp('ref', T.ref) +
      '</label></div><p class="meta">ใช้กับเครื่องแบบ <b>' +
      esc(T.type) +
      '</b> · ชุดนี้แก้มาแล้ว ' +
      (T.v - 1) +
      ' ครั้ง</p>' +
      '<div class="tus"><b>เครื่องที่ใช้ชุดนี้:</b> ' +
      (using
        .map((a) => {
          const c = S.camo[a.id];
          return (
            '<span class="chip">' +
            esc(a.reg) +
            (c.tplV !== T.v
              ? ' <span class="warn">· ต้องซิงก์</span>' +
                (ed
                  ? ' <button type="button" class="btn sm ghost" data-tsync="' + a.id + '">ซิงก์</button>'
                  : '')
              : ' <span class="meta">· ล่าสุด</span>') +
            '</span>'
          );
        })
        .join(' ') || '<span class="meta">ยังไม่มี</span>') +
      (ed && cand.length
        ? ' <span class="sel"><select id="tApAc" aria-label="เครื่องที่จะตั้งต้น">' +
          cand.map((a) => opt(a.id, a.reg + ' (' + AST[a.st][0] + ')', '')).join('') +
          '</select><button type="button" class="btn sm" id="tApply">ตั้งต้นเครื่องนี้จากชุดนี้</button></span>'
        : '') +
      '</div>' +
      '<h3>รอบตรวจ (inspection)</h3><div class="phs">' +
      T.insp
        .map(
          (p, i) =>
            '<div class="ph"><div class="phh">' +
            inp('insp.' + i + '.t', p.t, 'ชื่อรอบ') +
            '<span class="iv">ทุก ' +
            inp('insp.' + i + '.ih', p.ih || '', 'ชม.', 'number', '70px') +
            ' ชม. / ' +
            inp('insp.' + i + '.im', p.im || '', 'เดือน', 'number', '60px') +
            ' เดือน</span>' +
            (ed
              ? '<button type="button" class="x" data-tdel="insp.' +
                i +
                '" aria-label="ลบรอบ ' +
                esc(p.t) +
                '">' +
                TRASH +
                '</button>'
              : '') +
            '</div>' +
            (T.insp.length > 1
              ? '<div class="meta inc">รวมรายการของ: ' +
                T.insp
                  .filter((o) => o.id !== p.id)
                  .map(
                    (o) =>
                      '<label class="ckl2"><input type="checkbox" data-tinc="' +
                      i +
                      '|' +
                      o.id +
                      '"' +
                      ((p.inc || []).includes(o.id) ? ' checked' : '') +
                      dis +
                      '> ' +
                      esc(o.t) +
                      '</label>',
                  )
                  .join('') +
                '</div>'
              : '') +
            '<ol class="pit">' +
            p.items
              .map(
                (x, j) =>
                  '<li>' +
                  inp('insp.' + i + '.items.' + j, x, 'รายการตรวจ') +
                  (ed
                    ? '<button type="button" class="x" data-tdel="insp.' +
                      i +
                      '.items.' +
                      j +
                      '" aria-label="ลบ">×</button>'
                    : '') +
                  '</li>',
              )
              .join('') +
            '</ol>' +
            (ed
              ? '<div class="addrow"><input id="tAdd_' +
                i +
                '" placeholder="+ รายการตรวจ"><button type="button" class="btn sm ghost" data-tadd="insp.' +
                i +
                '.items">เพิ่ม</button></div>'
              : '') +
            '</div>',
        )
        .join('') +
      '</div>' +
      (ed ? '<button type="button" class="btn sm ghost" data-tadd="insp">+ เพิ่มรอบตรวจ</button>' : '') +
      '<h3>ข้อกำหนดอื่น ๆ</h3><table class="stack ct"><thead><tr><th>รายการ</th><th>หมวด</th><th>ทุก (ชม.)</th><th>ทุก (เดือน)</th><th>ทุก (landings)</th><th></th></tr></thead><tbody>' +
      T.req
        .map(
          (r, i) =>
            '<tr><td data-l="รายการ">' +
            inp('req.' + i + '.t', r.t, 'รายการ') +
            '</td><td data-l="หมวด"><select data-tf="req.' +
            i +
            '.cat"' +
            dis +
            '>' +
            Object.entries(CATS)
              .map(([k, v]) => opt(k, v, r.cat))
              .join('') +
            '</select></td><td data-l="ชม.">' +
            inp('req.' + i + '.ih', r.ih || '', '—', 'number', '80px') +
            '</td><td data-l="เดือน">' +
            inp('req.' + i + '.im', r.im || '', '—', 'number', '70px') +
            '</td><td data-l="landings">' +
            inp('req.' + i + '.ic', r.ic || '', '—', 'number', '80px') +
            '</td><td>' +
            (ed
              ? '<button type="button" class="x" data-tdel="req.' +
                i +
                '" aria-label="ลบ">' +
                TRASH +
                '</button>'
              : '') +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table>' +
      (ed ? '<button type="button" class="btn sm ghost" data-tadd="req">+ เพิ่มข้อกำหนด</button>' : '') +
      '<h3>ชิ้นส่วนอายุจำกัด (life-limited)</h3><table class="stack ct"><thead><tr><th>ชิ้นส่วน</th><th>P/N</th><th>อายุ (ชม.)</th><th>อายุ (ปี)</th><th>อายุ (landings)</th><th></th></tr></thead><tbody>' +
      T.llp
        .map(
          (r, i) =>
            '<tr><td data-l="ชิ้นส่วน">' +
            inp('llp.' + i + '.t', r.t, 'ชิ้นส่วน') +
            '</td><td data-l="P/N">' +
            inp('llp.' + i + '.pn', r.pn, 'P/N') +
            '</td><td data-l="ชม.">' +
            inp('llp.' + i + '.ih', r.ih || '', '—', 'number', '80px') +
            '</td><td data-l="ปี">' +
            inp('llp.' + i + '.iy', r.iy || '', '—', 'number', '60px') +
            '</td><td data-l="landings">' +
            inp('llp.' + i + '.ic', r.ic || '', '—', 'number', '90px') +
            '</td><td>' +
            (ed
              ? '<button type="button" class="x" data-tdel="llp.' +
                i +
                '" aria-label="ลบ">' +
                TRASH +
                '</button>'
              : '') +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table>' +
      (ed ? '<button type="button" class="btn sm ghost" data-tadd="llp">+ เพิ่มชิ้นส่วน</button>' : '') +
      '<h3>เอกสารประจำเครื่อง & ของบนเครื่อง</h3><table class="stack ct"><thead><tr><th>รายการ</th><th>หมวด</th><th>มีวันหมดอายุ</th><th></th></tr></thead><tbody>' +
      (T.docs || [])
        .map(
          (r, i) =>
            '<tr><td data-l="รายการ">' +
            inp('docs.' + i + '.t', r.t, 'รายการ') +
            '</td><td data-l="หมวด"><select data-tf="docs.' +
            i +
            '.cat"' +
            dis +
            '>' +
            Object.entries(DCAT)
              .map(([k, x]) => opt(k, x, r.cat))
              .join('') +
            '</select></td><td data-l="หมดอายุ"><input type="checkbox" data-tex="' +
            i +
            '"' +
            (r.ex ? ' checked' : '') +
            dis +
            ' aria-label="มีวันหมดอายุ"></td><td>' +
            (ed
              ? '<button type="button" class="x" data-tdel="docs.' +
                i +
                '" aria-label="ลบ">' +
                TRASH +
                '</button>'
              : '') +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table>' +
      (ed ? '<button type="button" class="btn sm ghost" data-tadd="docs">+ เพิ่มรายการ</button>' : '') +
      '</section>';
    return h;
  }
  function tplSet(path, val) {
    const T = S.amp[TV],
      k = path.split('.');
    let o = T;
    for (let i = 0; i < k.length - 1; i++) o = o[k[i]];
    const last = k[k.length - 1];
    o[last] = ['ih', 'im', 'ic', 'iy'].includes(last) ? (val === '' ? 0 : Math.max(0, +val)) : val;
    T.v++;
    save();
  }
  function tplAdd(path) {
    const T = S.amp[TV],
      id = Date.now().toString(36);
    if (path === 'insp') T.insp.push({ id: 'p' + id, t: 'รอบตรวจใหม่', ih: 0, im: 0, inc: [], items: [] });
    else if (path === 'req')
      T.req.push({ id: 'r' + id, t: 'ข้อกำหนดใหม่', cat: 'other', ih: 0, im: 12, ic: 0 });
    else if (path === 'llp') T.llp.push({ id: 'l' + id, t: 'ชิ้นส่วนใหม่', pn: '', ih: 0, iy: 0, ic: 0 });
    else if (path === 'docs')
      (T.docs = T.docs || []).push({ id: 'd' + id, t: 'รายการใหม่', cat: 'onb', ex: false });
    else {
      const i = +path.split('.')[1],
        el = document.getElementById('tAdd_' + i),
        v = el && el.value.trim();
      if (!v) {
        el && el.focus();
        return;
      }
      T.insp[i].items.push(v);
    }
    T.v++;
    save();
    render();
    if (path.endsWith('items')) {
      const el = document.getElementById('tAdd_' + path.split('.')[1]);
      el && el.focus();
    }
  }
  function tplDel(path) {
    const T = S.amp[TV],
      k = path.split('.'),
      arr = k.length === 2 ? T[k[0]] : T.insp[+k[1]].items,
      i = +k[k.length - 1],
      x = arr[i];
    arr.splice(i, 1);
    if (k[0] === 'insp' && k.length === 2)
      T.insp.forEach((p) => (p.inc = (p.inc || []).filter((id) => id !== x.id)));
    T.v++;
    save();
    render();
    toast('ลบ "' + (x.t || x) + '" แล้ว', () => {
      arr.splice(i, 0, x);
      T.v++;
      save();
      render();
    });
  }
  function newTplDlg() {
    db.innerHTML =
      '<h2>แบบเครื่องใหม่</h2><label>แบบเครื่อง (ตรงกับชื่อแบบในหน้าเครื่องบิน)<input id="nT" list="acTypes" placeholder="เช่น Cessna 172N"><datalist id="acTypes">' +
      [...new Set(S.ac.map((a) => a.type))].map((t) => '<option value="' + esc(t) + '">').join('') +
      '</datalist></label><label>คัดลอกจากชุด<select id="nC">' +
      opt('', '— เริ่มว่าง —', '') +
      Object.values(S.amp)
        .map((T) => opt(T.key, T.name, ''))
        .join('') +
      '</select></label><div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="nOk">สร้าง</button></div>';
    q('#nOk').onclick = (e) => {
      e.preventDefault();
      const ty = q('#nT').value.trim();
      if (!ty) {
        q('#nT').focus();
        return;
      }
      if (Object.values(S.amp).some((T) => T.type === ty)) {
        toast('มีชุดของแบบนี้แล้ว');
        return;
      }
      const src = S.amp[q('#nC').value],
        key = 'T' + Date.now().toString(36);
      S.amp[key] = src
        ? Object.assign(JSON.parse(JSON.stringify(src)), {
            key,
            type: ty,
            name: ty,
            ref: 'คัดลอกจาก ' + src.name + ' — ต้องปรับตาม AMP ของแบบนี้',
            v: 1,
          })
        : { key, type: ty, name: ty, ref: '', v: 1, insp: [], req: [], llp: [], docs: DOCS0() };
      TV = key;
      save();
      dlg.close();
      render();
      toast('สร้างชุดมาตรฐาน ' + ty + ' แล้ว');
    };
    dlg.showModal();
  }
  function applyDlg(acId) {
    const a = AC(acId),
      T = S.amp[TV];
    if (!a || !T) return;
    const row = (kind, x) =>
      kind === 'llp'
        ? '<tr><td>' +
          esc(x.t) +
          '<div class="meta">' +
          ivTxt({ ih: x.ih, im: (x.iy || 0) * 12, ic: x.ic }) +
          '</div></td><td><input data-ap="' +
          x.id +
          '.sn" placeholder="S/N"></td><td><input data-ap="' +
          x.id +
          '.tsn" type="number" min="0" placeholder="ชม. ตั้งแต่ใหม่"></td><td><input data-ap="' +
          x.id +
          '.d" type="date"></td></tr>'
        : '<tr><td>' +
          esc(x.t) +
          '<div class="meta">' +
          ivTxt({ ih: x.ih, im: x.im, ic: x.ic }) +
          '</div></td><td><input data-ap="' +
          x.id +
          '.d" type="date"></td><td><input data-ap="' +
          x.id +
          '.h" type="number" step="0.1" min="0" placeholder="TTAF ตอนทำ"></td><td></td></tr>';
    db.innerHTML =
      '<h2>ตั้งต้น ' +
      esc(a.reg) +
      ' จากชุด ' +
      esc(T.name) +
      '</h2><p class="meta">ใส่ตาม logbook · ช่องที่เว้นว่างจะขึ้น "⚠ ยังไม่ใส่ประวัติ" ให้กลับมาเติมทีหลัง</p>' +
      '<div class="g2"><label>TTAF ปัจจุบัน (ชม.)<input id="aH" type="number" step="0.1" min="0" required></label><label>ใช้งานเฉลี่ย (ชม./สัปดาห์)<input id="aU" type="number" step="0.5" min="0" value="0"></label></div><div class="g2"><label>Landings รวม<input id="aC" type="number" min="0" value="0"></label><label>Landings / สัปดาห์<input id="aCu" type="number" min="0" value="0"></label></div>' +
      '<div class="scroll apl"><table><thead><tr><th>รอบตรวจ / ข้อกำหนด</th><th>ทำล่าสุด</th><th>ที่ TTAF</th><th></th></tr></thead><tbody>' +
      [...T.insp, ...T.req].map((x) => row('a', x)).join('') +
      '</tbody></table>' +
      (T.llp.length
        ? '<table style="margin-top:8px"><thead><tr><th>ชิ้นส่วนอายุจำกัด</th><th>S/N</th><th>TSN / TSO</th><th>วันที่ใหม่/overhaul</th></tr></thead><tbody>' +
          T.llp.map((x) => row('llp', x)).join('') +
          '</tbody></table>'
        : '') +
      '</div>' +
      '<div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="aOk">ตั้งต้น CAMO</button></div>';
    q('#aOk').onclick = (e) => {
      e.preventDefault();
      const H = parseFloat(q('#aH').value);
      if (!(H >= 0)) {
        q('#aH').focus();
        toast('ใส่ TTAF ปัจจุบัน');
        return;
      }
      const V = {};
      db.querySelectorAll('[data-ap]').forEach((i) => {
        if (i.value === '') return;
        const [id, f] = i.dataset.ap.split('.');
        (V[id] = V[id] || {})[f] = i.value;
      });
      const last = {},
        llp = {};
      T.insp.concat(T.req).forEach((x) => {
        const v = V[x.id];
        if (v && (v.d || v.h)) last[x.id] = { d: v.d || undefined, h: v.h };
      });
      T.llp.forEach((x) => {
        const v = V[x.id];
        if (v) llp[x.id] = v;
      });
      S.camo[acId] = newCamo(
        T,
        acId,
        {
          hrs: H,
          util: +q('#aU').value || 0,
          cyc: +q('#aC').value || 0,
          cutil: +q('#aCu').value || 0,
          hAt: Date.now(),
          hBy: S.me,
        },
        last,
        llp,
      );
      CV = acId;
      S.cv2 = 'ac';
      CSEL.clear();
      save();
      dlg.close();
      render();
      const nb = camoStats(acId).nb;
      toast('ตั้งต้น CAMO ' + a.reg + ' แล้ว' + (nb ? ' · ยังไม่ใส่ประวัติ ' + nb + ' รายการ' : ''));
    };
    dlg.showModal();
  }
  function itemDlg(id) {
    const c = S.camo[CV],
      it = [...c.amp, ...(c.llp || [])].find((x) => x.id === id);
    if (!it) return;
    const L = it.kind === 'llp';
    db.innerHTML =
      '<h2>' +
      esc(it.t) +
      ' · ' +
      esc(AC(CV).reg) +
      '</h2><p class="meta">' +
      ivTxt(it) +
      ' · แก้ตาม logbook · บันทึกชื่อผู้แก้ในประวัติ</p>' +
      (L
        ? '<div class="g2"><label>S/N<input id="iS" value="' +
          esc(it.sn || '') +
          '"></label><label>วันที่ใหม่/overhaul<input id="iD" type="date" value="' +
          it.lastD +
          '"></label></div><div class="g2"><label>TSN / TSO (ชม.)<input id="iH" type="number" step="0.1" min="0" value="' +
          Math.round((c.hrs - it.lastH) * 10) / 10 +
          '"></label><label>CSN (landings)<input id="iC" type="number" min="0" value="' +
          ((c.cyc || 0) - (it.lastC || 0)) +
          '"></label></div>'
        : '<div class="g2"><label>ทำล่าสุดวันที่<input id="iD" type="date" value="' +
          it.lastD +
          '"></label><label>ที่ TTAF (ชม.)<input id="iH" type="number" step="0.1" min="0" value="' +
          it.lastH +
          '"></label></div><label>ที่ landings<input id="iC" type="number" min="0" value="' +
          (it.lastC || 0) +
          '"></label>') +
      '<div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="iOk">บันทึก</button></div>';
    q('#iOk').onclick = (e) => {
      e.preventDefault();
      const d = q('#iD').value,
        h = parseFloat(q('#iH').value),
        cc = parseInt(q('#iC').value, 10) || 0;
      if (!d || isNaN(h)) {
        toast('ใส่วันที่และชั่วโมง');
        return;
      }
      const old = JSON.stringify(it);
      if (L) {
        Object.assign(it, {
          sn: q('#iS').value.trim(),
          lastD: d,
          lastH: c.hrs - h,
          lastC: (c.cyc || 0) - cc,
        });
      } else Object.assign(it, { lastD: d, lastH: h, lastC: cc });
      delete it.nb;
      (c.log = c.log || []).push({ at: Date.now(), by: S.me, id: it.id, txt: 'แก้ประวัติ ' + it.t });
      save();
      dlg.close();
      render();
      toast('บันทึกประวัติ ' + it.t + ' แล้ว', () => {
        Object.assign(it, JSON.parse(old));
        save();
        render();
      });
    };
    dlg.showModal();
  }
  function hrsDlg(id) {
    const c = S.camo[id],
      a = AC(id);
    db.innerHTML =
      '<h2>อัปเดตชั่วโมง ' +
      esc(a.reg) +
      '</h2><p class="meta">ใส่ตาม techlog ล่าสุด · บันทึกชื่อและเวลาผู้อัปเดต</p><div class="g2"><label>TTAF (ชั่วโมงรวม)<input id="hH" type="number" step="0.1" min="' +
      c.hrs +
      '" value="' +
      c.hrs +
      '"></label><label>ใช้งานเฉลี่ย (ชม./สัปดาห์)<input id="hU" type="number" step="0.5" min="0" value="' +
      c.util +
      '"></label></div><div class="g2"><label>Landings รวม<input id="hC" type="number" min="' +
      (c.cyc || 0) +
      '" value="' +
      (c.cyc || 0) +
      '"></label><label>Landings / สัปดาห์<input id="hCu" type="number" min="0" value="' +
      (c.cutil || 0) +
      '"></label></div><div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="hOk">บันทึก</button></div>';
    q('#hOk').onclick = (e) => {
      e.preventDefault();
      const h = parseFloat(q('#hH').value),
        u = parseFloat(q('#hU').value),
        cc = parseInt(q('#hC').value, 10),
        cu = parseFloat(q('#hCu').value);
      if (!(h >= c.hrs)) {
        toast('ชั่วโมงต้องไม่น้อยกว่าเดิม (' + fh(c.hrs) + ')');
        return;
      }
      if (cc < (c.cyc || 0)) {
        toast('Landings ต้องไม่น้อยกว่าเดิม');
        return;
      }
      Object.assign(c, {
        hrs: h,
        util: u >= 0 ? u : c.util,
        cyc: isNaN(cc) ? c.cyc : cc,
        cutil: cu >= 0 ? cu : c.cutil,
        hAt: Date.now(),
        hBy: S.me,
      });
      save();
      dlg.close();
      render();
      toast('อัปเดต ' + a.reg + ' เป็น ' + fh(h) + ' ชม.');
    };
    dlg.showModal();
  }
  function wpDlg(id) {
    const c = S.camo[id],
      a = AC(id),
      its = [...c.amp, ...c.ad, ...(c.llp || [])].filter((x) => CSEL.has(x.id));
    if (!its.length) return;
    const est =
        its
          .map((x) => dueOf(x, c).est)
          .filter(Boolean)
          .sort()[0] || addD(14),
      st0 = nextWD(ymd(today())),
      nm = (x) =>
        x.ref
          ? x.ref + ' ' + x.t
          : x.kind === 'llp'
            ? 'เปลี่ยน/overhaul ' + x.t + (x.sn ? ' (S/N ' + x.sn + ')' : '')
            : x.t;
    const seen = new Set(),
      ck = [];
    its.forEach((x) => {
      if (x.kind === 'insp') {
        ck.push('[' + x.t + '] เริ่ม');
        phaseItems(c, x).forEach((p) => {
          if (!seen.has(p.x)) {
            seen.add(p.x);
            ck.push(p.x);
          }
        });
      } else ck.push(nm(x));
    });
    db.innerHTML =
      '<h2>Work package · ' +
      esc(a.reg) +
      '</h2><p class="meta">รายการที่ครบเร็วสุด: ' +
      fmt(est) +
      ' · เช็กลิสต์ ' +
      ck.length +
      ' ข้อ</p><ul class="wpi">' +
      its
        .map(
          (x) =>
            '<li>' +
            esc(nm(x)) +
            (x.kind === 'insp'
              ? ' <span class="meta">(' + phaseItems(c, x).length + ' รายการตรวจ)</span>'
              : '') +
            '</li>',
        )
        .join('') +
      '</ul>' +
      '<div class="g2"><label>ส่งให้ (Part-145 / ช่าง)<select id="wW">' +
      accountOptions('') +
      '</select></label><label>เข้าซ่อมวันที่<input id="wS" type="date" value="' +
      ((n0) => (n0 < st0 ? st0 : n0))(stepWD(est, -2)) +
      '"></label></div><div class="g2"><label>จำนวนวัน<input id="wD" type="number" min="1" value="2"></label><label>ผู้รับรองปิด WP<select id="wA">' +
      accountOptions('') +
      '</select></label></div>' +
      '<p class="meta">สร้างเป็นงานซ่อมบำรุง ผูกกับ ' +
      esc(a.reg) +
      ' · ปิดงานได้เมื่อเช็กลิสต์ครบ · ปิดแล้วอัปเดต "ทำล่าสุด" ที่ ' +
      fh(c.hrs) +
      ' ชม. (รอบใหญ่จะรีเซ็ตรอบย่อยที่รวมอยู่ด้วย)</p>' +
      '<div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="wOk">สร้าง WP</button></div>';
    q('#wW').onchange = () => lnTick(db, q('#wW').value);
    q('#wOk').onclick = (e) => {
      e.preventDefault();
      const lnI = lnGet(db),
        who = q('#wW').value,
        s1 = nextWD(q('#wS').value || st0),
        n = Math.max(1, parseInt(q('#wD').value, 10) || 1);
      if (!assignable(who) || !assignable(q('#wA').value)) { toast('เลือกผู้รับผิดชอบและผู้รับรองจากบัญชีกลาง'); return; }
      const t = {
        id: 'T' + Date.now(),
        title:
          'WP ' +
          a.reg +
          ' · ' +
          its
            .map((x) => x.ref || x.t)
            .slice(0, 3)
            .join(', ') +
          (its.length > 3 ? ' +' + (its.length - 3) : ''),
        cat: 'maintenance',
        who,
        ac: id,
        start: s1,
        dur: n,
        due: addWD(s1, n - 1),
        st: 'todo',
        pr: its.some((x) => dueBand(dueOf(x, c))[2] < 0) ? 'critical' : 'high',
        src: 'hub',
        deps: [],
        out: { type: 'checklist', desc: 'ทุกรายการใน WP + CRS · รับรองโดย ' + P(q('#wA').value).name },
        checklist: ck,
        ckd: ck.map(() => false),
        wp: its.map((x) => x.id),
        hist: [{ at: ymd(today()), txt: 'สร้าง work package จาก CAMO โดย ' + P(S.me).name }],
        comments: [],
      };
      S.tasks.push(t);
      its.forEach((x) => (x.wp = t.id));
      CSEL.clear();
      save();
      dlg.close();
      render();
      toast('สร้าง WP แล้ว ' + its.length + ' รายการ · เช็กลิสต์ ' + ck.length + ' ข้อ' + lnMsg(lnI));
    };
    dlg.showModal();
  }

  function arPrep(id) {
    const a = AC(id),
      arc = S.exp.find((e) => e.type === 'aircraft' && e.subj === id && /^ARC/.test(e.kind)),
      due = arc ? prevWD(shiftD(arc.exp, -30)) : addD(30);
    if (S.tasks.some((t) => t.arp === id && t.st !== 'done')) {
      toast('มีงานเตรียม Airworthiness review ของ ' + a.reg + ' เปิดอยู่แล้ว');
      return;
    }
    const ck = [
      'ตรวจประวัติชั่วโมง / รอบ (techlog, logbook)',
      'ทุกรายการ AMP ทำครบตามรอบ',
      'สถานะ AD / SB ครบและเป็นปัจจุบัน',
      'ชิ้นส่วนอายุจำกัด / hard time',
      'Mass & balance เป็นปัจจุบัน',
      'Defect ที่เลื่อนไว้ ปิดหรือมีเหตุผล',
      'ตรวจสภาพเครื่องจริง (physical survey)',
      'เอกสารบนเครื่องครบ (CofA, registration, radio, ประกัน)',
    ];
    const dur = 5,
      t = {
        id: 'T' + Date.now(),
        title: 'เตรียม Airworthiness review ' + a.reg,
        cat: 'maintenance',
        who: S.me,
        ac: id,
        arp: id,
        start: prevWD(shiftD(due, -6)),
        dur,
        due,
        st: 'todo',
        pr: 'high',
        src: 'hub',
        deps: [],
        out: { type: 'checklist', desc: 'พร้อมยื่น / ออก ARC' },
        checklist: ck,
        ckd: ck.map(() => false),
        hist: [{ at: ymd(today()), txt: 'สร้างจาก CAMO โดย ' + P(S.me).name }],
        comments: [],
      };
    withP(null, () => {
      t.start = nextWD(t.start);
      t.due = addWD(t.start, dur - 1);
    });
    openTask(t);
    toast('ตรวจผู้รับผิดชอบจากบัญชีกลางก่อนสร้างงาน');
  }
  function ddDlg(id) {
    const a = AC(id);
    db.innerHTML =
      '<h2>บันทึก defect ที่เลื่อนไว้ · ' +
      esc(a.reg) +
      '</h2><label>อาการ / รายการ<input id="xT" required></label><label>อ้างอิง / ข้อจำกัด<input id="xR" placeholder="เช่น อุปกรณ์ไม่จำเป็นต่อการบิน VFR · ติดป้าย INOP"></label><label>ต้องแก้ภายใน<input id="xD" type="date" value="' +
      addD(10) +
      '"></label><p class="meta">การตัดสินว่าเลื่อนได้หรือไม่ เป็นของผู้มีอำนาจตามระบบเดิม · แอปแค่ติดตาม</p><div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="xOk">บันทึก</button></div>';
    q('#xOk').onclick = (e) => {
      e.preventDefault();
      const t1 = q('#xT').value.trim();
      if (!t1) {
        q('#xT').focus();
        return;
      }
      S.camo[id].dd.push({
        id: 'x' + Date.now(),
        t: t1,
        ref: q('#xR').value.trim(),
        due: q('#xD').value || addD(10),
        at: ymd(today()),
        by: S.me,
      });
      save();
      dlg.close();
      render();
      toast('บันทึก defect แล้ว');
    };
    dlg.showModal();
  }

  const WLW = 8;
  let WLsel = null,
    RP = 'q';
  const f1 = (n) => String(Math.round(n * 10) / 10);
  function wkStarts() {
    const d = today(),
      dow = (d.getDay() + 6) % 7,
      w0 = shiftD(ymd(d), -dow);
    return [...Array(WLW)].map((_, i) => shiftD(w0, i * 7));
  }
  function wdIn(a, b) {
    let n = 0;
    for (let d = a; d <= b; d = shiftD(d, 1)) if (!isWE(d)) n++;
    return n;
  }
  function leaveIn(u, a, b) {
    return (S.leave || [])
      .filter((l) => l.who === u)
      .reduce((n, l) => {
        const x = l.from > a ? l.from : a,
          y = l.to < b ? l.to : b;
        return x <= y ? n + wdIn(x, y) : n;
      }, 0);
  }
  function wlItems(u, a, b) {
    const tod = ymd(today()),
      out = [];
    S.tasks.forEach((t) => {
      if (t.st === 'done' || isDraftT(t)) return;
      if (!(t.who === u || (isMeet(t) && (t.att || []).includes(u)))) return;
      if (t.src !== 'hub') {
        const d = t.due < tod ? tod : t.due;
        if (d >= a && d <= b) out.push({ t, d: 0.5, why: 'งานจากระบบอื่น (นับ ½ วัน)' });
        return;
      }
      let s1 = startOf(t),
        e = t.due;
      if (e < tod) {
        s1 = tod;
        e = tod;
      } else if (s1 < tod) s1 = tod;
      const x = s1 > a ? s1 : a,
        y = e < b ? e : b;
      if (x > y) return;
      const n = wdIn(x, y);
      if (!n) return;
      const f = isMeet(t) ? 0.25 : 1;
      out.push({
        t,
        d: n * f,
        why: isMeet(t)
          ? 'ประชุม ' + n + ' วัน (นับ ¼ วัน/วัน)'
          : n + ' วันทำงาน' + (t.due < tod ? ' · เลยกำหนด' : ''),
      });
    });
    return out;
  }
  function wlCell(u, a) {
    const tod = ymd(today()),
      b = shiftD(a, 6),
      a2 = a < tod ? tod : a,
      lv = leaveIn(u, a2, b),
      cap = Math.max(0, wdIn(a2, b) - lv),
      it = wlItems(u, a, b),
      load = it.reduce((n, x) => n + x.d, 0);
    return { cap, lv, load, it, pct: cap ? load / cap : load ? 9 : 0 };
  }
  const wlCls = (c) =>
    c.load === 0 ? 'l0' : c.pct <= 0.8 ? 'l1' : c.pct <= 1 ? 'l2' : c.pct <= 1.3 ? 'l3' : 'l4';
  function wlHtml() {
    const W = wkStarts(),
      tod = ymd(today());
    let h =
      '<p class="note">ดูแนวโน้มว่าใครงานล้น · คิดแบบง่าย: งานในแอป 1 งาน = เต็มวันตลอดช่วงที่วางไว้ · ประชุม ¼ วัน/วัน · งานจากระบบตรวจ/ฟอร์ม/AeroFBO ½ วัน · หักวันหยุดและวันลา · เห็นเฉพาะ CMM</p>' +
      '<section class="box"><div class="scroll"><table class="wl"><thead><tr><th>คน</th>' +
      W.map(
        (a, i) => '<th>' + (i === 0 ? 'สัปดาห์นี้' : 'สัปดาห์ ' + fmt(a).replace(/ \d+$/, '')) + '</th>',
      ).join('') +
      '</tr></thead><tbody>' +
      PEOPLE.map(
        (p) =>
          '<tr><th scope="row"><b>' +
          esc(p.name) +
          '</b><small>' +
          esc(p.pos) +
          '</small></th>' +
          W.map((a) => {
            const c = wlCell(p.id, a),
              k = p.id + '|' + a;
            return (
              '<td><button type="button" class="wc ' +
              wlCls(c) +
              (WLsel === k ? ' on' : '') +
              '" data-wl="' +
              k +
              '" aria-label="' +
              esc(p.name + ' สัปดาห์ ' + fmt(a) + ': ' + f1(c.load) + ' จาก ' + c.cap + ' วัน') +
              '"><b>' +
              (c.load ? f1(c.load) : '–') +
              '</b><span>/' +
              c.cap +
              '</span>' +
              (c.lv ? '<i>ลา ' + c.lv + '</i>' : '') +
              '</button></td>'
            );
          }).join('') +
          '</tr>',
      ).join('') +
      '</tbody></table></div><p class="meta wleg"><span><i class="sw l1"></i>ว่าง (≤80%)</span><span><i class="sw l2"></i>เต็ม</span><span><i class="sw l3"></i>เกิน (≤130%)</span><span><i class="sw l4"></i>ล้นมาก</span><span>ตัวเลข = วันงาน / วันทำงานที่มี</span></p>';
    if (WLsel) {
      const [u, a] = WLsel.split('|'),
        c = wlCell(u, a),
        others = PEOPLE.filter((x) => x.id !== u)
          .map((x) => ({ x, c: wlCell(x.id, a) }))
          .filter((o) => o.c.cap > 0)
          .sort((m, n) => m.c.pct - n.c.pct)
          .slice(0, 2);
      h +=
        '<div class="wld"><h3>' +
        esc(P(u).name) +
        ' · สัปดาห์ ' +
        fmt(a) +
        ' <span class="meta">' +
        f1(c.load) +
        ' / ' +
        c.cap +
        ' วัน' +
        (c.lv ? ' · ลา ' + c.lv + ' วัน' : '') +
        '</span></h3>' +
        (c.it.length
          ? '<ul class="list">' +
            c.it
              .sort((m, n) => n.d - m.d)
              .map(
                (x) =>
                  '<li class="row" style="grid-template-columns:minmax(0,1fr) auto auto"><div><button type="button" class="t" data-open="' +
                  x.t.id +
                  '">' +
                  (isMeet(x.t) ? '👥 ' : '') +
                  esc(x.t.title) +
                  '</button><div class="meta"><span>' +
                  esc(x.why) +
                  '</span>' +
                  (x.t.proj && PJ(x.t.proj) ? '<span>▣ ' + esc(PJ(x.t.proj).title) + '</span>' : '') +
                  '</div></div><b>' +
                  f1(x.d) +
                  ' วัน</b>' +
                  dueTxt(x.t) +
                  '</li>',
              )
              .join('') +
            '</ul>'
          : '<p class="meta">ไม่มีงาน</p>') +
        (c.pct > 1 && others.length
          ? '<p class="hint">💡 สัปดาห์นี้ว่างสุด: ' +
            others.map((o) => esc(o.x.name) + ' (' + Math.round(o.c.pct * 100) + '%)').join(', ') +
            ' · คลิกงานเพื่อเปลี่ยนผู้รับผิดชอบหรือเลื่อนวัน</p>'
          : '') +
        '</div>';
    }
    h +=
      '</section><section class="box" style="margin-top:18px"><h2>วันลา <button type="button" class="btn sm" id="addLeave">+ บันทึกวันลา</button></h2>' +
      ((S.leave || [])
        .filter((l) => l.to >= tod)
        .sort((m, n) => m.from.localeCompare(n.from))
        .map(
          (l) =>
            '<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><b>' +
            esc(P(l.who).name) +
            '</b> <span class="meta">' +
            fmt(l.from) +
            (l.to !== l.from ? ' – ' + fmt(l.to) : '') +
            ' · ' +
            wdIn(l.from, l.to) +
            ' วันทำงาน' +
            (l.note ? ' · ' + esc(l.note) : '') +
            '</span></div><button type="button" class="btn sm ghost" data-rmleave="' +
            l.id +
            '">ลบ</button></div>',
        )
        .join('') || '<p class="meta">ไม่มีวันลาที่จะถึง</p>') +
      '<p class="meta">ระบบจริง: ดึงจากระบบลา/HR ถ้ามี</p></section>';
    return h;
  }
  function leaveDlg() {
    db.innerHTML =
      '<h2>บันทึกวันลา</h2><label>ใคร<select id="lW">' +
      PEOPLE.map((x) => opt(x.id, x.name, '')).join('') +
      '</select></label><div class="g2"><label>ตั้งแต่<input id="lF" type="date" value="' +
      nextWD(addD(1)) +
      '"></label><label>ถึง<input id="lT" type="date" value="' +
      nextWD(addD(1)) +
      '"></label></div><label>หมายเหตุ<input id="lN" placeholder="เช่น ลาพักร้อน, อบรมนอกสถานที่"></label><div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="lOk">บันทึก</button></div>';
    q('#lOk').onclick = (e) => {
      e.preventDefault();
      const f = q('#lF').value,
        t = q('#lT').value || f;
      if (!f || t < f) {
        toast('ช่วงวันไม่ถูกต้อง');
        return;
      }
      S.leave.push({
        id: 'L' + Date.now(),
        who: q('#lW').value,
        from: f,
        to: t,
        note: q('#lN').value.trim(),
      });
      save();
      dlg.close();
      render();
      toast('บันทึกวันลาแล้ว');
    };
    dlg.showModal();
  }
  const RPD = { m: ['30 วัน', 30], q: ['ไตรมาส (90 วัน)', 90], y: ['ปี (365 วัน)', 365] };
  function mrHtml() {
    const tod = ymd(today()),
      from = addD(-RPD[RP][1]);
    const L = S.projects.filter((p) => p.status !== 'done' && p.status !== 'draft');
    const hub = S.tasks.filter((t) => !isDraftT(t)),
      dn = hub.filter((t) => t.st === 'done' && (t.doneAt || t.due) >= from && (t.doneAt || t.due) <= tod),
      ot = dn.filter((t) => (t.doneAt || t.due) <= t.due).length,
      open = hub.filter((t) => t.st !== 'done'),
      late = open.filter(isLate);
    const xp = S.exp.filter((e) => e.type !== 'person' && diff(e.exp) < 0),
      x30 = S.exp.filter((e) => e.type !== 'person' && diff(e.exp) >= 0 && diff(e.exp) <= 30),
      x90 = S.exp.filter((e) => e.type !== 'person' && diff(e.exp) > 30 && diff(e.exp) <= 90),
      rn = S.exp.filter((e) => e.type !== 'person').flatMap((e) => e.renew).filter((r) => r.at >= from).length,
      pv = S.exp.filter((e) => e.type !== 'person' && e.pending).length;
    const CA = CAMO_AC(),
      cs = CA.map((a) => ({ a, s: camoStats(a.id) }));
    const W = wkStarts().slice(0, 4),
      ovl = PEOPLE.map((p) => {
        const pk = W.map((a) => ({ a, c: wlCell(p.id, a) })).sort((m, n) => n.c.pct - m.c.pct)[0];
        return { p, pk };
      }).filter((x) => x.pk.c.pct > 1);
    const kp = (n, l, c) =>
      '<div class="kpi' + (c ? ' ' + c : '') + '"><strong>' + n + '</strong><small>' + l + '</small></div>';
    let h =
      '<div class="bar noprint"><div class="seg" role="group" aria-label="ช่วงเวลา">' +
      Object.entries(RPD)
        .map(
          ([k, v]) =>
            '<button type="button" data-rp="' +
            k +
            '" aria-pressed="' +
            (RP === k) +
            '">' +
            v[0] +
            '</button>',
        )
        .join('') +
      '</div><button type="button" class="btn ghost" id="rPrint">🖨 พิมพ์ / PDF</button></div>' +
      '<div class="rp"><div class="rph"><h2>Management review — ภาพรวมที่ไม่ใช่ Audit</h2><p class="meta"><span>ช่วง ' +
      fmt(from) +
      ' – ' +
      fmt(tod) +
      '</span><span>จัดทำโดย ' +
      esc(P(S.me).name) +
      '</span><span>D0507 Flight Training</span></p></div>' +
      '<section class="box"><h2>1. โครงการ (' +
      L.length +
      ')</h2><table class="stack"><thead><tr><th>โครงการ</th><th>เจ้าของ</th><th>สถานะ</th><th>คืบหน้า</th><th>งานช้า</th><th>คาดเสร็จเทียบเป้า</th></tr></thead><tbody>' +
      L.map((p) => {
        const st = pStats(p),
          fin =
            st.ts
              .map((t) => t.due)
              .sort()
              .pop() || p.target,
          d = diff(fin) - diff(p.target);
        return (
          '<tr><td data-l="โครงการ"><b>' +
          esc(p.title) +
          '</b></td><td data-l="เจ้าของ">' +
          esc(P(p.owner).name) +
          '</td><td data-l="สถานะ">' +
          hlChip(p.health.v) +
          '</td><td data-l="คืบหน้า">' +
          st.pct +
          '% <span class="meta">(' +
          st.done +
          '/' +
          st.total +
          ')</span></td><td data-l="งานช้า">' +
          (st.over ? '<span class="over">' + st.over + '</span>' : '0') +
          '</td><td data-l="คาดเสร็จ">' +
          fmt(fin) +
          ' · ' +
          (d <= 0
            ? '<span style="color:var(--green)">ทันเป้า</span>'
            : '<span class="over">ช้า ' + d + ' วัน</span>') +
          '</td></tr>'
        );
      }).join('') +
      '</tbody></table></section>' +
      '<section class="box"><h2>2. งาน</h2><div class="hero">' +
      kp(dn.length, 'ปิดในช่วงนี้') +
      kp(dn.length ? Math.round((ot / dn.length) * 100) + '%' : '–', 'ปิดตรงเวลา', 'g') +
      kp(open.length, 'ยังเปิดอยู่') +
      kp(late.length, 'เลยกำหนด / ช้ากว่าแผน', 'r') +
      '</div>' +
      '<table class="stack"><thead><tr><th>หมวด</th><th>เปิดอยู่</th><th>ช้า</th></tr></thead><tbody>' +
      Object.entries(CAT)
        .map(([k, v]) => {
          const o = open.filter((t) => t.cat === k);
          return o.length
            ? '<tr><td data-l="หมวด">' +
                v +
                '</td><td data-l="เปิดอยู่">' +
                o.length +
                '</td><td data-l="ช้า">' +
                (o.filter(isLate).length || 0) +
                '</td></tr>'
            : '';
        })
        .join('') +
      '</tbody></table>' +
      '</section>' +
      '<section class="box"><h2>3. วันหมดอายุ</h2><div class="hero">' +
      kp(xp.length, 'หมดอายุแล้ว', 'r') +
      kp(x30.length, 'ภายใน 30 วัน', 'a') +
      kp(x90.length, '31–90 วัน') +
      kp(rn, 'ต่ออายุในช่วงนี้', 'g') +
      '</div>' +
      (xp.length
        ? '<p><b>หมดอายุแล้ว:</b> ' +
          xp
            .map((e) =>
              e.sens === 'medical'
                ? 'ข้อมูลแพทย์ 1 รายการ (ซ่อนรายละเอียด)'
                : esc(e.kind) + ' · ' + esc(expName(e)),
            )
            .join(' · ') +
          '</p>'
        : '') +
      (pv ? '<p class="meta">รอ verify ' + pv + ' รายการ</p>' : '') +
      '</section>' +
      '<section class="box"><h2>4. เครื่องบินและ CAMO</h2><p class="meta">' +
      Object.entries(AST)
        .map(([k, v]) => '<span>' + v[0] + ' ' + S.ac.filter((a) => a.st === k).length + '</span>')
        .join('') +
      '</p>' +
      '<table class="stack"><thead><tr><th>เครื่อง</th><th>เลยกำหนด</th><th>ครบใน 30 วัน</th><th>AD/SB ยังไม่ทำ</th><th>Defect เลื่อนไว้</th><th>เอกสารที่ต้องมีก่อนบิน</th></tr></thead><tbody>' +
      cs
        .map(({ a, s: x }) => {
          const bl = acBlock(a.id);
          return (
            '<tr><td data-l="เครื่อง"><b>' +
            esc(a.reg) +
            '</b> <span class="meta">' +
            esc(a.type) +
            '</span></td><td data-l="เลยกำหนด">' +
            (x.late ? '<span class="over">' + x.late + '</span>' : 0) +
            '</td><td data-l="ครบใน 30 วัน">' +
            x.soon +
            '</td><td data-l="AD/SB">' +
            x.adOpen +
            '</td><td data-l="Defect">' +
            x.dd +
            '</td><td data-l="เอกสาร">' +
            (bl.length
              ? '<span class="over">หมด: ' + esc(bl.map((e) => e.kind).join(', ')) + '</span>'
              : 'ครบ') +
            '</td></tr>'
          );
        })
        .join('') +
      '</tbody></table></section>' +
      '<section class="box"><h2>5. กำลังคน (4 สัปดาห์ข้างหน้า)</h2>' +
      (ovl.length
        ? '<ul>' +
          ovl
            .map(
              (o) =>
                '<li><b>' +
                esc(o.p.name) +
                '</b> งานสูงสุด ' +
                Math.round(o.pk.c.pct * 100) +
                '% สัปดาห์ ' +
                fmt(o.pk.a) +
                '</li>',
            )
            .join('') +
          '</ul>'
        : '<p>ไม่มีใครงานเกินกำลังใน 4 สัปดาห์ข้างหน้า</p>') +
      '<p class="meta">วันลาที่จะถึง ' +
      (S.leave || []).filter((l) => l.to >= tod).length +
      ' รายการ</p></section>' +
      '<section class="box audl"><h2>6. Audit / Finding / CAPA</h2><p>แหล่งข้อมูลสำหรับหัวข้อนี้คือ D0507 Audit</p><a class="btn ghost noprint" href="https://tistou35.github.io/d0507-audit/" target="_blank" rel="noopener noreferrer">เปิด D0507 Audit ↗</a></section>' +
      '<section class="box"><h2>7. ความเห็นและมติที่ประชุม</h2><textarea id="mrN" rows="4" placeholder="ข้อสังเกต การตัดสินใจ ทรัพยากรที่ต้องการ…">' +
      esc(S.mr.note) +
      '</textarea>' +
      '<div class="mra">' +
      S.mr.acts
        .map(
          (a, i) =>
            '<div class="row" style="grid-template-columns:minmax(0,1fr) auto auto"><div><b>' +
            esc(a.t) +
            '</b><div class="meta"><span>' +
            esc(P(a.who).name) +
            '</span><span>ภายใน ' +
            fmt(a.due) +
            '</span></div></div><span></span><button type="button" class="btn sm ghost noprint" data-mard="' +
            i +
            '">ลบ</button></div>',
        )
        .join('') +
      '</div>' +
      '<div class="addrow noprint mrrow"><input id="maT" placeholder="มติ / action เช่น จัดหาช่างเพิ่ม 1 คน"><select id="maW">' +
      accountOptions('') +
      '</select><input id="maD" type="date" value="' +
      addD(30) +
      '"><button type="button" class="btn sm ghost" id="maAdd">เพิ่ม</button></div>' +
      '<div class="sel noprint" style="margin-top:10px"><button type="button" class="btn" id="mrSave">บันทึกรายงาน + สร้างงานจากมติ</button><span class="meta">action แต่ละข้อจะเป็นงานในแอป แจ้ง LINE ผู้รับผิดชอบ</span></div></section></div>' +
      (S.reports.length
        ? '<section class="box noprint" style="margin-top:18px"><h2>รายงานที่บันทึกไว้</h2>' +
          S.reports
            .slice()
            .reverse()
            .map(
              (r) =>
                '<details class="rpo"><summary><b>' +
                fmt(r.at) +
                '</b> · ' +
                esc(P(r.by).name) +
                ' · ' +
                RPD[r.period][0] +
                ' · มติ ' +
                r.acts.length +
                ' ข้อ</summary><p>' +
                (esc(r.note) || '<span class="meta">ไม่มีบันทึก</span>') +
                '</p><p class="meta">' +
                esc(r.kpi) +
                '</p>' +
                r.acts
                  .map(
                    (a) =>
                      '<div>• ' + esc(a.t) + ' — ' + esc(P(a.who).name) + ' ภายใน ' + fmt(a.due) + '</div>',
                  )
                  .join('') +
                '</details>',
            )
            .join('') +
          '</section>'
        : '');
    return h;
  }
  function mrSave() {
    if (S.mr.acts.some(a=>!assignable(a.who))) { toast('ตรวจผู้รับผิดชอบของมติทุกข้อให้เป็นบัญชีกลางก่อน'); return; }
    const tod = ymd(today()),
      from = addD(-RPD[RP][1]),
      hub = S.tasks.filter((t) => !isDraftT(t)),
      open = hub.filter((t) => t.st !== 'done');
    const id = 'R' + Date.now(),
      kpi =
        'โครงการ ' +
        S.projects.filter((p) => p.status !== 'done' && p.status !== 'draft').length +
        ' · งานเปิด ' +
        open.length +
        ' · ช้า ' +
        open.filter(isLate).length +
        ' · หมดอายุ ' +
        S.exp.filter((e) => e.type !== 'person' && diff(e.exp) < 0).length;
    const acts = S.mr.acts.slice();
    acts.forEach((a, i) =>
      S.tasks.push({
        id: 'T' + Date.now() + i,
        title: a.t,
        cat: 'admin',
        who: a.who,
        start: a.due < tod ? tod : nextWD(a.due),
        dur: 1,
        due: a.due,
        st: 'todo',
        pr: 'high',
        src: 'hub',
        deps: [],
        out: { type: 'done', desc: '' },
        hist: [{ at: tod, txt: 'มติ Management review ' + fmt(tod) + ' บันทึกโดย ' + P(S.me).name }],
        comments: [],
        mr: id,
      }),
    );
    S.reports.push({ id, at: tod, by: S.me, period: RP, note: S.mr.note, acts, kpi });
    S.mr = { note: '', acts: [] };
    save();
    render();
    const ppl = [...new Set(acts.map((a) => a.who))].length;
    toast(
      'บันทึกรายงานแล้ว' +
        (acts.length
          ? ' · สร้างงาน ' + acts.length + ' งาน' + ''
          : ''),
    );
  }
  function vReport() {
    const cmm = canPpl();
    const v = cmm ? S.rv || 'wl' : 'mr';
    main.innerHTML =
      '<h1 class="h1 noprint">รายงาน</h1><p class="sub noprint">' +
      (cmm ? 'ภาระงานของทีม และรายงานสำหรับ Management review' : 'รายงานสำหรับ Management review') +
      '</p>' +
      (cmm
        ? '<div class="seg noprint" role="group" aria-label="มุมมอง" style="margin-bottom:14px"><button type="button" data-rv="wl" aria-pressed="' +
          (v === 'wl') +
          '">ภาระงาน</button><button type="button" data-rv="mr" aria-pressed="' +
          (v === 'mr') +
          '">Management review</button></div>'
        : '') +
      (v === 'wl' ? wlHtml() : mrHtml());
  }
  function addAircraft() {
    if (!canCamo()) return;
    db.innerHTML = '<h2>เพิ่มเครื่องบิน</h2><p class="meta">ใช้วางแผนใน QMS · ไม่แทนทะเบียนอากาศยานของทางการ · สภาพเริ่มต้นยังไม่ยืนยัน</p>' +
      '<label>ทะเบียนเครื่อง<input id="newAcReg" maxlength="20" placeholder="เช่น HS-ABC" autocomplete="off"></label>' +
      '<label>แบบเครื่อง<input id="newAcType" maxlength="80" placeholder="เช่น Cessna 172S" autocomplete="off"></label>' +
      '<label>เจ้าของ / ผู้ใช้งาน<input id="newAcOwner" maxlength="100" placeholder="ชื่อเจ้าของหรือผู้ใช้งาน" autocomplete="off"></label>' +
      '<p id="newAcError" class="warn" role="alert"></p><div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="newAcSave">เพิ่มเครื่อง</button></div>';
    q('#newAcSave').onclick = e => {
      e.preventDefault(); if (!canCamo()) return;
      const reg=q('#newAcReg').value.trim().toUpperCase().replace(/\s+/g,''),type=q('#newAcType').value.trim(),own=q('#newAcOwner').value.trim();
      const error=q('#newAcError');
      if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(reg)) {error.textContent='กรอกทะเบียนด้วยตัวอักษรอังกฤษ ตัวเลข หรือขีด';return;}
      if (!type || !own) {error.textContent='กรอกแบบเครื่องและเจ้าของ / ผู้ใช้งาน';return;}
      if (S.ac.some(a => a.reg.replace(/\s+/g,'').toUpperCase()===reg)) {error.textContent='ทะเบียนนี้มีอยู่แล้ว';return;}
      const id='A-'+crypto.randomUUID();
      S.ac.push({id,reg,type,own,st:'unverified',next:'ยังไม่ได้ตั้งต้น CAMO',note:'รอตรวจข้อมูลจากทะเบียนและ logbook',by:S.me,at:Date.now()});
      save();dlg.close();render();toast('เพิ่มเครื่องแล้ว · ตั้งต้น CAMO จากชุดมาตรฐานและ logbook');
    };
    dlg.showModal();q('#newAcReg').focus();
  }
  function vFleet() {
    camoSync();
    const tog =
      '<div class="seg" role="group" aria-label="มุมมองเครื่องบิน" style="margin-bottom:6px"><button type="button" data-fv="st" aria-pressed="' +
      (S.fv !== 'camo') +
      '">สถานะเครื่อง</button><button type="button" data-fv="camo" aria-pressed="' +
      (S.fv === 'camo') +
      '">CAMO</button></div>';
    if (S.fv === 'camo') {
      main.innerHTML =
        '<h1 class="h1">เครื่องบิน · CAMO</h1>' + (canCamo()?'<button type="button" class="btn sm" id="addAircraft">+ เพิ่มเครื่องบิน</button>':'') + '<p class="sub">ติดตาม continuing airworthiness: รอบตรวจ, ข้อกำหนด, LLP, เอกสาร/ของบนเครื่อง, AD/SB, defect, ARC · ชุดมาตรฐานตามแบบเครื่อง · สร้าง work package ส่งช่าง</p>' +
        tog +
        vCamo();
      return;
    }
    main.innerHTML =
      '<h1 class="h1">เครื่องบิน</h1>' + (canCamo()?'<button type="button" class="btn sm" id="addAircraft">+ เพิ่มเครื่องบิน</button>':'') + '<p class="sub">' +
      S.ac.length +
      ' ลำ · สถานะล่าสุดตามที่มีคนยืนยัน — ใช้วางแผนเท่านั้น บันทึกทางการ (techlog / logbook / CRS) ยังอยู่ที่ระบบเดิม</p>' +
      tog +
      '<div class="bar">' +
      Object.entries(AST)
        .map(
          ([k, v]) =>
            '<span class="pill p-gray"><span style="color:' +
            v[1] +
            '">■</span> ' +
            v[0] +
            ' ' +
            S.ac.filter((a) => a.st === k).length +
            '</span>',
        )
        .join('') +
      '</div>' +
      '<div class="fleet">' +
      S.ac
        .map((a) => {
          const ex = acExp(a.id)
              .filter((e) => diff(e.exp) <= 60)
              .sort((x, y) => x.exp.localeCompare(y.exp)),
            blk = acBlock(a.id),
            pr = S.projects.find((p) => S.tasks.some((t) => t.proj === p.id && t.ac === a.id));
          return (
            '<button type="button" class="ac" style="--c:' +
            AST[a.st][1] +
            '" data-ac="' +
            a.id +
            '"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><span class="reg">' +
            esc(a.reg) +
            '</span><span class="pill" style="background:' +
            AST[a.st][1] +
            ';color:#fff">' +
            AST[a.st][0] +
            '</span></div>' +
            plane(AST[a.st][1]) +
            (blk.length
              ? '<div class="acw">⚠ หมดอายุ: ' +
                esc(blk.map((e) => e.kind).join(', ')) +
                ' — ตรวจก่อนใช้บิน</div>'
              : '') +
            '<div class="meta"><span>' +
            esc(a.type) +
            '</span><span>' +
            esc(a.own) +
            '</span>' +
            (S.camo && S.camo[a.id] ? '<span class="pill p-gray">CAMO</span>' : '') +
            '</div><div style="font-size:14px">ถัดไป: <strong>' +
            (S.camo && S.camo[a.id] && camoStats(a.id).next
              ? ((n) => esc(n.it.t) + ' · ' + remTxt(n.r))(camoStats(a.id).next)
              : esc(a.next)) +
            '</strong></div>' +
            (a.note ? '<div class="meta">' + esc(a.note) + '</div>' : '') +
            (pr ? '<span class="tag h-gray" style="justify-self:start">▣ ' + esc(pr.title) + '</span>' : '') +
            ex
              .map((e) => {
                const b = band(diff(e.exp));
                return (
                  '<span class="pill ' +
                  b[0] +
                  '" style="justify-self:start">' +
                  esc(e.kind) +
                  ' · ' +
                  b[1] +
                  '</span>'
                );
              })
              .join('') +
            '<div>' +
            confTxt(a) +
            '</div></button>'
          );
        })
        .join('') +
      '</div>';
  }

  const dlg = document.getElementById('dlg'),
    db = document.getElementById('dlgBody');
  const q = (s) => db.querySelector(s);
  let gExp = null;
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches,
    AT = RM ? 0 : 240;
  const CHEV =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>';
  function collapse() {
    if (gExp && gExp.ro) gExp.ro.disconnect();
    gExp = null;
  }
  const ganttIn = () => document.querySelector('#gs .gin');
  function openTask(arg, msg, noAnim) {
    if (typeof arg === 'object') return taskForm(arg, msg, null);
    if (!S.tasks.some((x) => x.id === arg)) return;
    if (gExp && gExp.id === arg && !msg) return closeExp();
    collapse();
    const el = document.createElement('div');
    el.className = 'dlg xp';
    gExp = { id: arg, el, h: 300, anim: !noAnim && !RM };
    taskForm(arg, msg, el);
    render();
    if (!el.isConnected) {
      collapse();
      render();
      return taskForm(arg, msg, null);
    }
    if (el.parentNode.dataset.g) {
      const hh = el.offsetHeight;
      if (Math.abs(hh - gExp.h) > 2) {
        gExp.h = hh;
        render();
      }
    }
    const g = gExp;
    g.ro = new ResizeObserver(() => {
      if (gExp !== g || g.anim || !el.isConnected) return;
      const s = el.parentNode;
      if (!s || !s.dataset.g) return;
      const hh = el.offsetHeight;
      if (Math.abs(hh - g.h) > 2) {
        g.h = hh;
        keepRender();
      }
    });
    g.ro.observe(el);
    if (g.anim) startAnim(g);
    setTimeout(() => {
      if (!el.isConnected) return;
      const r = el.getBoundingClientRect();
      if (r.bottom > innerHeight || r.top < 70)
        el.scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' });
    }, AT + 20);
  }
  function startAnim(g) {
    const slot = document.getElementById('xslot');
    if (!slot) return;
    const go = (f) => requestAnimationFrame(() => requestAnimationFrame(f));
    if (slot.dataset.g) {
      const gin = ganttIn();
      if (gin) gin.classList.add('anim');
      go(() => {
        document.querySelectorAll('.gq.gx').forEach((s) => (s.style.height = g.h + 'px'));
        slot.classList.add('open');
      });
      setTimeout(() => {
        g.anim = false;
        const n = ganttIn();
        if (n) n.classList.remove('anim');
        if (gExp === g && g.el.isConnected) {
          const hh = g.el.offsetHeight;
          if (Math.abs(hh - g.h) > 2) {
            g.h = hh;
            keepRender();
          }
        }
      }, AT + 30);
    } else {
      const w = slot.closest('.xa');
      go(() => {
        if (w) w.classList.add('open');
      });
      setTimeout(() => {
        g.anim = false;
      }, AT + 30);
    }
  }
  function closeExp(after) {
    const g = gExp;
    const done = () => {
      if (gExp === g) collapse();
      render();
      after && after();
    };
    if (!g) {
      done();
      return;
    }
    const slot = g.el.parentNode;
    if (RM || !slot || !g.el.isConnected) {
      done();
      return;
    }
    g.anim = true;
    if (slot.dataset.g) {
      const gin = ganttIn();
      if (gin) gin.classList.add('anim');
      document.querySelectorAll('.gq.gx').forEach((s) => (s.style.height = '0px'));
      slot.classList.remove('open');
    } else {
      const w = slot.closest('.xa');
      if (w) w.classList.remove('open');
    }
    setTimeout(done, AT);
  }
  function keepRender() {
    const a = document.activeElement,
      inside = gExp && gExp.el.contains(a);
    render();
    if (inside && a.isConnected) a.focus({ preventScroll: true });
  }
  function attachExp() {
    if (!gExp) return;
    const slot = document.getElementById('xslot');
    if (!slot) return;
    slot.appendChild(gExp.el);
    if (slot.dataset.g) {
      const sp = document.querySelector('.gl2 .gx'),
        w = slot.parentNode;
      if (sp) slot.style.top = sp.getBoundingClientRect().top - w.getBoundingClientRect().top + 'px';
    }
  }
  function delTask(id) {
    const i = S.tasks.findIndex((x) => x.id === id);
    if (i < 0) return;
    const t = S.tasks[i],
      p = t.proj && PJ(t.proj),
      dr = p && p.status === 'draft';
    const aff = S.tasks
      .filter((x) => (x.deps || []).some((d) => d.id === id))
      .map((x) => ({ x, deps: x.deps, hl: x.hist.length }));
    const snap = p
      ? S.tasks
          .filter((x) => x.proj === p.id && x !== t)
          .map((x) => ({ x, start: x.start, due: x.due, dur: x.dur, ms: x.ms, ord: x.ord }))
      : [];
    S.tasks.splice(i, 1);
    aff.forEach((a) => {
      a.x.deps = a.deps.filter((d) => d.id !== id);
      if (!dr)
        a.x.hist.push({ at: ymd(today()), txt: 'ลบงานที่ต้องรอ "' + t.title + '" โดย ' + P(S.me).name });
    });
    if (gExp && gExp.id === id) collapse();
    if (p) {
      schedule(S.tasks, p.id);
      if (dr) syncMs(p);
    }
    save();
    render();
    toast('ลบ "' + t.title + '" แล้ว' + (aff.length ? ' · ปลดลำดับ ' + aff.length + ' งาน' : ''), () => {
      if (!S.tasks.includes(t)) S.tasks.splice(Math.min(i, S.tasks.length), 0, t);
      aff.forEach((a) => {
        a.x.deps = a.deps;
        a.x.hist.length = a.hl;
      });
      snap.forEach((s) =>
        Object.assign(s.x, { start: s.start, due: s.due, dur: s.dur, ms: s.ms, ord: s.ord }),
      );
      if (p && dr) syncMs(p);
      save();
      render();
      toast('กู้คืน "' + t.title + '" แล้ว');
    });
  }
  function taskForm(arg, msg, host) {
    const R = host || db,
      q = (s) => R.querySelector(s);
    const close = (after) => {
      if (host) closeExp(after);
      else {
        dlg.close();
        render();
        after && after();
      }
    };
    const isNew = typeof arg === 'object',
      t = isNew ? arg : S.tasks.find((x) => x.id === arg);
    if (!t) return;
    const ro = t.src !== 'hub';
    const D = {
      kind: t.kind === 'meet' ? 'meet' : 'task',
      att: (t.att || []).slice(),
      time: t.time || '',
      place: t.place || '',
      extA: t.extA || '',
      anc: null,
      deps: (t.deps || []).map((d) => Object.assign({}, d)),
      out: Object.assign({ type: 'done', desc: '' }, t.out || {}),
      files: (t.files || []).slice(),
      ck: (t.checklist || []).slice(),
      ckd: (t.ckd || []).slice(),
    };
    const curP = () => PJ(q('#tProj') ? q('#tProj').value : t.proj);
    const xOf = (pj) => pj && pj.mode === 'x' && pj.ms.find((m) => m.id === pj.xms);
    let XM = ro ? null : xOf(PJ(t.proj));
    if (XM)
      D.anc = {
        ms: XM.id,
        off: t.anc && t.anc.ms === XM.id ? t.anc.off : withP(PJ(t.proj), () => wdDiff(XM.due, t.due)),
      };
    const unit = () => {
      const pj = curP();
      return pj && pj.count === 'cd' ? 'วันปฏิทิน' : 'วันทำงาน';
    };
    const pts = () => {
      const pj = q('#tProj') ? q('#tProj').value : t.proj;
      return pj ? S.tasks.filter((x) => x.proj === pj && x.id !== t.id && x.src === 'hub') : [];
    };
    const nm = (id) => (S.tasks.find((x) => x.id === id) || {}).title || '?';
    function depsHtml() {
      const L = pts();
      if (!L.length) return '<p class="meta">ใส่งานเข้าโครงการก่อน จึงผูกลำดับกับงานอื่นได้</p>';
      const pend = (id) => {
        const x = S.tasks.find((y) => y.id === id);
        return x && x.st !== 'done';
      };
      return (
        '<div class="chips">' +
        (D.deps
          .map(
            (d, i) =>
              '<span class="chip' +
              (d.go && pend(d.id) ? ' gone' : '') +
              '">' +
              esc(depTxt(d, nm(d.id))) +
              (!isNew && !ro && pend(d.id)
                ? d.go
                  ? ' · ⚑ ไปต่อแล้ว ยังติดตาม <button type="button" class="ungo" data-ungo="' +
                    i +
                    '">กลับไปรอ</button>'
                  : ' <button type="button" class="go" data-go="' +
                    i +
                    '" title="เริ่มงานนี้ได้เลย ไม่ต้องรอ แต่งานก่อนหน้ายังถูกติดตามต่อ">ไปต่อก่อน</button>'
                : '') +
              (ro ? '' : '<button type="button" data-rmdep="' + i + '" aria-label="ลบ">×</button>') +
              '</span>',
          )
          .join('') || '<span class="meta">เริ่มได้เลย ไม่ต้องรองานอื่น</span>') +
        '</div>' +
        (ro
          ? ''
          : '<div class="addrow"><select id="dT" aria-label="ชนิด"><option value="FS">เริ่มหลัง</option><option value="SS">เริ่มพร้อม</option></select><select id="dP" aria-label="งาน">' +
            L.filter((x) => !D.deps.some((d) => d.id === x.id) && (isNew || !dependsOn(x.id, t.id)))
              .map((x) => opt(x.id, x.title, ''))
              .join('') +
            '</select><button type="button" class="btn sm ghost" id="dAdd">เพิ่ม</button></div>')
      );
    }
    function outHtml() {
      const o = D.out;
      let h =
        '<div class="seg wrap" role="radiogroup" aria-label="ปิดงานได้เมื่อ">' +
        Object.entries(OUT)
          .map(
            ([k, v]) =>
              '<button type="button" role="radio" data-ot="' +
              k +
              '" aria-checked="' +
              (o.type === k) +
              '" aria-pressed="' +
              (o.type === k) +
              '"' +
              (ro ? ' disabled' : '') +
              '>' +
              v +
              '</button>',
          )
          .join('') +
        '</div>';
      if (o.type !== 'done')
        h +=
          '<input id="oDesc" value="' +
          esc(o.desc) +
          '" placeholder="' +
          {
            file: 'ไฟล์อะไร เช่น CAE บทที่ 1–3 ฉบับร่าง (DOCX)',
            approve: 'อนุมัติอะไร เช่น CRS + ผลทดสอบบิน',
            record: 'บันทึกอะไร เช่น เลขที่หนังสือแต่งตั้ง',
            checklist: 'สรุปสั้น ๆ ว่าเช็กอะไร',
          }[o.type] +
          '" aria-label="อธิบายผลที่ต้องได้">';
      if (o.type === 'file')
        h +=
          '<div class="addrow"><input id="oLink" type="url" placeholder="วางลิงก์ไฟล์ เช่น Google Drive" aria-label="ลิงก์ไฟล์ผลงาน"><button type="button" class="btn sm ghost" id="lkAdd">เพิ่มลิงก์</button></div><div class="sel">' +
          (D.files.map((f) => (/^https:\/\//.test(f) ? '<a class="chip" href="' + esc(f) + '" target="_blank" rel="noopener noreferrer">' + esc(f.replace(/^https:\/\//, '').slice(0, 48)) + ' ↗</a>' : '<span class="chip">' + esc(f) + '</span>')).join('') ||
            '<span class="meta">ยังไม่มีไฟล์</span>') +
          '</div>';
      if (o.type === 'approve') {
        h +=
          '<label>ผู้อนุมัติ<select id="oAp">' +
          accountOptions(o.approver || '') +
          '</select></label>';
        if (o.approvedBy)
          h +=
            '<p class="meta" style="color:var(--green)">อนุมัติแล้วโดย ' + esc(P(o.approvedBy).name) + '</p>';
        else if (o.pending)
          h +=
            S.me === o.approver
              ? '<div class="sel"><button type="button" class="btn sm" id="apOk">อนุมัติ</button><button type="button" class="btn sm ghost" id="apNo">ตีกลับ</button></div>'
              : '<p class="meta">ส่งแล้ว รอ ' + esc(P(o.approver).name) + ' อนุมัติ</p>';
      }
      if (o.type === 'record')
        h +=
          '<input id="oRes" value="' +
          esc(o.result || '') +
          '" placeholder="ผลที่ได้ (กรอกตอนทำเสร็จ)" aria-label="ผลที่ได้">';
      if (o.type === 'checklist')
        h +=
          '<div>' +
          D.ck
            .map(
              (c, i) =>
                '<label class="ckl"><input type="checkbox" data-ck="' +
                i +
                '"' +
                (D.ckd[i] ? ' checked' : '') +
                '> ' +
                esc(c) +
                '</label>',
            )
            .join('') +
          '<div class="addrow"><input id="ckNew" placeholder="เพิ่มข้อ" aria-label="เพิ่มข้อในเช็กลิสต์"><button type="button" class="btn sm ghost" id="ckAdd">เพิ่ม</button></div></div>';
      return h;
    }
    const st0 = startOf(t),
      dur0 = durOf(t);
    const dateLbl = () => (XM ? 'ครบกำหนด (X±)' : 'วันเริ่ม');
    const dateField = () =>
      XM
        ? '<span class="xo"><b aria-hidden="true">X</b><input id="tAncO" type="number" min="-365" max="365" step="1" value="' +
          D.anc.off +
          '" aria-label="ครบกำหนดเทียบวัน X (ติดลบ = ก่อนวัน X)"></span><input id="tStart" type="hidden" value="' +
          st0 +
          '">'
        : '<input id="tStart" type="date" value="' +
          st0 +
          '"' +
          (ro ? ' disabled' : '') +
          ' aria-label="วันเริ่ม">';
    const kSeg = ro
      ? ''
      : '<span class="seg kseg" role="radiogroup" aria-label="ประเภท"><button type="button" role="radio" data-kind="task" aria-checked="' +
        (D.kind === 'task') +
        '" aria-pressed="' +
        (D.kind === 'task') +
        '">งาน</button><button type="button" role="radio" data-kind="meet" aria-checked="' +
        (D.kind === 'meet') +
        '" aria-pressed="' +
        (D.kind === 'meet') +
        '">👥 ประชุม</button></span>';
    const fTi =
      '<div class="xt kf"><div class="kh"><label for="tTi" id="tiLbl">' +
      (D.kind === 'meet' ? 'หัวข้อประชุม' : 'ชื่องาน') +
      '</label>' +
      kSeg +
      '</div><input id="tTi" value="' +
      esc(isNew ? '' : t.title) +
      '" placeholder="' +
      (D.kind === 'meet' ? 'ประชุมเรื่องอะไร' : 'ทำอะไร') +
      '"' +
      (ro ? ' disabled' : '') +
      ' required></div>';
    const team = () => {
      const pj = curP();
      return pj ? pj.members : [];
    };
    function attHtml() {
      const who = q('#tWho') ? q('#tWho').value : t.who,
        tm = team(),
        L = [...PEOPLE].sort((a, b) => tm.includes(b.id) - tm.includes(a.id)),
        n = new Set([who, ...D.att]).size;
      return (
        '<h4>ผู้เข้าร่วมประชุม <span class="meta" id="attN">' +
        n +
        ' คน</span><span class="sp"></span>' +
        (tm.length ? '<button type="button" class="qa" data-aq="team">ทีมโครงการ</button>' : '') +
        '<button type="button" class="qa" data-aq="all">ทุกคน</button><button type="button" class="qa" data-aq="none">ล้าง</button></h4>' +
        '<div class="chips2">' +
        L.map(
          (x) =>
            '<label class="mchip"><input type="checkbox" name="att" value="' +
            x.id +
            '"' +
            (x.id === who || D.att.includes(x.id) ? ' checked' : '') +
            (x.id === who ? ' disabled title="ผู้จัด"' : '') +
            (ro ? ' disabled' : '') +
            '>' +
            esc(x.name) +
            (x.id === who ? ' <small>ผู้จัด</small>' : '') +
            '</label>',
        ).join('') +
        '</div>' +
        '<div class="mrow"><label><span>เวลา</span><input id="mTime" type="time" value="' +
        esc(D.time) +
        '"' +
        (ro ? ' disabled' : '') +
        '></label><label><span>ที่ไหน / ลิงก์</span><input id="mPlace" value="' +
        esc(D.place) +
        '" placeholder="ห้องประชุม หรือ ลิงก์ออนไลน์"' +
        (ro ? ' disabled' : '') +
        '></label><label><span>คนนอก (ถ้ามี)</span><input id="mExt" value="' +
        esc(D.extA) +
        '" placeholder="เช่น ผู้ตรวจ กพท. 2 คน"' +
        (ro ? ' disabled' : '') +
        '></label></div>'
      );
    }
    const fMeet =
      '<section class="mt" id="mtBox"' +
      (D.kind === 'meet' ? '' : ' hidden') +
      '>' +
      attHtml() +
      '</section>';
    const fWho =
      '<label><span id="whoLbl">' +
      (D.kind === 'meet' ? 'ผู้จัดประชุม' : 'ผู้รับผิดชอบ') +
      '</span><select id="tWho"' +
      (ro ? ' disabled' : '') +
      '>' +
      accountOptions(t.who) +
      '</select></label>';
    const fDate =
      '<label><span id="dateLbl">' +
      dateLbl() +
      '</span><span id="dateBox" class="db">' +
      dateField() +
      '</span></label>';
    const fDur =
      '<label><span>วัน</span><input id="tDur" type="number" min="1" max="250" inputmode="numeric" value="' +
      dur0 +
      '"' +
      (ro ? ' disabled' : '') +
      '></label>';
    const fSt =
      '<label><span>สถานะ</span><select id="tSt"' +
      (ro ? ' disabled' : '') +
      '>' +
      ST.map(([k, l]) => opt(k, l, t.st)).join('') +
      '</select></label>';
    const hist = isNew
      ? ''
      : '<details class="xd"><summary>ความเห็นและประวัติ (' +
        (t.comments.length + t.hist.length) +
        ')</summary><label><span>ความเห็น</span><textarea id="tCm" rows="2" placeholder="เขียนความเห็น"></textarea></label><div class="hist">' +
        t.comments.map((c) => '<div>' + esc(P(c.by).name) + ': ' + esc(c.txt) + '</div>').join('') +
        t.hist
          .slice()
          .reverse()
          .map((h) => '<div>' + fmt(h.at) + ' · ' + esc(h.txt) + '</div>')
          .join('') +
        '</div></details>';
    const note =
      (msg ? '<div class="ext" style="background:var(--amberl)">' + esc(msg) + '</div>' : '') +
      (ro
        ? '<div class="ext">งานนี้มาจาก <strong>' +
          SRC[t.src] +
          '</strong> · ' +
          esc(t.ext || '') +
          ' · sync ' +
          ago(t.sync || Date.now()) +
          ' · ทำและปิดที่ระบบต้นทาง</div>'
        : '');
    if (host) {
      R.innerHTML =
        '<button type="button" class="xcl" data-xclose aria-label="ย่อรายละเอียด" title="ย่อ">' +
        CHEV +
        '</button>' +
        note +
        '<div class="xg">' +
        fTi +
        fWho +
        fDate +
        fDur +
        fSt +
        '</div><div class="xm meta" id="tEnd"></div>' +
        fMeet +
        '<select id="tProj" hidden>' +
        opt('', '', t.proj || '') +
        S.projects.map((x) => opt(x.id, x.title, t.proj || '')).join('') +
        '</select>' +
        '<div class="xf"><section><h4>ต้องรองานไหน</h4><div id="depBox">' +
        depsHtml() +
        '</div></section><section><h4>ปิดงานได้เมื่อ</h4><div id="outBox" class="outb">' +
        outHtml() +
        '</div></section></div>' +
        '<div id="lnBox">' +
        lnPick(isNew ? [t.who].filter((u) => u !== S.me) : []) +
        '</div><div class="xbar">' +
        hist +
        '<span class="sp"></span>' +
        (!ro
          ? '<button type="button" class="btn ghost xdel" data-xdel aria-label="ลบงาน" title="ลบงาน">' +
            TRASH +
            '</button>'
          : '') +
        '<button type="button" class="btn ghost" data-xclose>ย่อ</button>' +
        (ro ? '' : '<button type="button" class="btn" id="tSave">บันทึก</button>') +
        '</div>';
    } else {
      R.innerHTML =
        '<h2>' +
        (isNew ? 'งานใหม่' : esc(t.title)) +
        '</h2>' +
        note +
        fTi +
        '<div class="g3">' +
        fWho +
        fDate +
        fDur +
        '</div><p class="meta" id="tEnd" style="margin:-4px 0 0"></p>' +
        fMeet +
        '<div class="g2"><label>โครงการ<select id="tProj"' +
        (ro ? ' disabled' : '') +
        '>' +
        opt('', '— ไม่อยู่ในโครงการ —', t.proj || '') +
        S.projects.map((x) => opt(x.id, x.title, t.proj || '')).join('') +
        '</select></label>' +
        fSt +
        '</div>' +
        '<fieldset><legend>ต้องรองานไหน</legend><div id="depBox">' +
        depsHtml() +
        '</div></fieldset>' +
        '<fieldset><legend>ปิดงานได้เมื่อ</legend><div id="outBox" class="outb">' +
        outHtml() +
        '</div></fieldset>' +
        (ro ? '' : lnPick(isNew ? [t.who].filter((u) => u !== S.me) : [])) +
        hist +
        '<div class="act">' +
        (!isNew && !ro
          ? '<button type="button" class="btn ghost sp" data-xdel style="color:var(--red);display:inline-flex;gap:6px;align-items:center">' +
            TRASH +
            ' ลบงาน</button>'
          : '') +
        '<button type="button" class="btn ghost" value="cancel">ปิด</button>' +
        (ro
          ? ''
          : '<button class="btn" value="save" id="tSave">' + (isNew ? 'สร้างงาน' : 'บันทึก') + '</button>') +
        '</div>';
    }
    const endTxt = () =>
      withP(curP(), () => {
        const E = q('#tEnd'),
          n = parseInt(q('#tDur').value, 10);
        if (!(n > 0)) {
          E.textContent = '';
          return;
        }
        if (XM && D.anc) {
          const due = stepWD(XM.due, D.anc.off),
            st = stepWD(due, -(n - 1));
          E.textContent =
            xLbl(D.anc.off) +
            ' = ' +
            fmt(due) +
            ' · เริ่ม ' +
            fmt(st) +
            ' · ◆ X = ' +
            XM.t +
            ' ' +
            fmt(XM.due) +
            ' · นับ' +
            unit();
          return;
        }
        const s1 = q('#tStart').value;
        if (!s1) {
          E.textContent = '';
          return;
        }
        const s2 = nextWD(s1);
        const tmp = { start: s2, deps: D.deps };
        const e = earliestOf(tmp, pts());
        const s3 = e && e > s2 ? e : s2;
        E.textContent =
          'ทำ ' +
          fmt(s3) +
          ' – ' +
          fmt(addWD(s3, n - 1)) +
          ' · นับ' +
          unit() +
          (s3 !== s1 ? ' (ปรับตามวันทำงาน/งานที่ต้องรอ)' : '');
      });
    endTxt();
    const keepM = () => {
      const a = q('#mTime');
      if (a) {
        D.time = a.value;
        D.place = q('#mPlace').value;
        D.extA = q('#mExt').value;
        D.att = [...R.querySelectorAll('input[name=att]:checked')]
          .map((i) => i.value)
          .filter((v) => v !== q('#tWho').value);
      }
    };
    const redrawAtt = () => {
      keepM();
      q('#mtBox').innerHTML = attHtml();
    };
    const redrawOut = () => {
      const d = q('#oDesc');
      if (d) D.out.desc = d.value;
      const r = q('#oRes');
      if (r) D.out.result = r.value;
      const a = q('#oAp');
      if (a) D.out.approver = a.value;
      q('#outBox').innerHTML = outHtml();
    };
    R.oninput = (e) => {
      const id = e.target.id;
      if (id === 'tAncO') {
        D.anc.off = parseInt(e.target.value, 10) || 0;
        endTxt();
      } else if (id === 'tStart' || id === 'tDur') endTxt();
    };
    R.onchange = (e) => {
      const x = e.target;
      if (x.name === 'att') {
        keepM();
        q('#attN').textContent = D.att.length + 1 + ' คน';
      }
      if (x.id === 'tWho' && x.value !== S.me) lnTick(R, x.value);
      if (x.name === 'att' && x.checked) lnTick(R, x.value);
      if (x.id === 'tWho' && D.kind === 'meet') {
        D.att = D.att.filter((v) => v !== x.value);
        redrawAtt();
      }
      if (x.id === 'tProj') {
        D.deps = [];
        XM = xOf(curP());
        D.anc = XM ? { ms: XM.id, off: 0 } : null;
        q('#dateLbl').textContent = dateLbl();
        q('#dateBox').innerHTML = dateField();
        q('#depBox').innerHTML = depsHtml();
        endTxt();
      }
      if (x.dataset.ck !== undefined) D.ckd[+x.dataset.ck] = x.checked;
    };
    R.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.kind) {
        e.preventDefault();
        D.kind = b.dataset.kind;
        const m = D.kind === 'meet';
        R.querySelectorAll('[data-kind]').forEach((x) => {
          x.setAttribute('aria-pressed', x === b);
          x.setAttribute('aria-checked', x === b);
        });
        q('#mtBox').hidden = !m;
        q('#whoLbl').textContent = m ? 'ผู้จัดประชุม' : 'ผู้รับผิดชอบ';
        q('#tiLbl').textContent = m ? 'หัวข้อประชุม' : 'ชื่องาน';
        q('#tTi').placeholder = m ? 'ประชุมเรื่องอะไร' : 'ทำอะไร';
        if (m && isNew && q('#tDur').value === '5') {
          q('#tDur').value = 1;
          endTxt();
        }
        if (m && D.out.type === 'done') {
          D.out = { type: 'file', desc: 'รายงานการประชุม (minutes)' };
          q('#outBox').innerHTML = outHtml();
        }
        if (m && !D.att.length && team().length) {
          D.att = team().filter((v) => v !== q('#tWho').value);
          redrawAtt();
          lnTick(
            R,
            D.att.filter((v) => v !== S.me),
          );
        }
        if (host && gExp) {
          const g = gExp;
          requestAnimationFrame(() => {
            if (g.el.isConnected && !g.anim) {
              const hh = g.el.offsetHeight;
              if (Math.abs(hh - g.h) > 2) {
                g.h = hh;
                typeof keepRender === 'function' && keepRender();
              }
            }
          });
        }
        return;
      }
      if (b.dataset.aq) {
        e.preventDefault();
        const w = q('#tWho').value;
        D.att =
          b.dataset.aq === 'none'
            ? []
            : (b.dataset.aq === 'all' ? PEOPLE.map((x) => x.id) : team()).filter((v) => v !== w);
        D.time = q('#mTime').value;
        D.place = q('#mPlace').value;
        D.extA = q('#mExt').value;
        q('#mtBox').innerHTML = attHtml();
        lnTick(
          R,
          D.att.filter((v) => v !== S.me),
        );
        return;
      }
      if (b.dataset.xclose !== undefined) {
        e.preventDefault();
        close();
        return;
      }
      if (b.dataset.xdel !== undefined) {
        e.preventDefault();
        if (!host) dlg.close();
        delTask(t.id);
        return;
      }
      if (b.dataset.go !== undefined || b.dataset.ungo !== undefined) {
        e.preventDefault();
        const go = b.dataset.go !== undefined,
          dd = D.deps[+(go ? b.dataset.go : b.dataset.ungo)],
          real = (t.deps || []).find((x) => x.id === dd.id);
        if (!real) {
          toast('บันทึกลำดับงานก่อน แล้วค่อยกดไปต่อ');
          return;
        }
        const pn = nm(real.id);
        if (go) {
          real.go = true;
          const left = (t.deps || []).some(
            (x) => !x.go && (S.tasks.find((y) => y.id === x.id) || {}).st !== 'done',
          );
          if (!left && t.st === 'todo') {
            t.st = 'doing';
            if (!t.anc)
              withP(PJ(t.proj), () => {
                t.start = nextWD(ymd(today()));
                t.due = addWD(t.start, durOf(t) - 1);
              });
          }
          t.hist.push({
            at: ymd(today()),
            txt: 'ไปต่อก่อน โดยไม่รอ "' + pn + '" เสร็จ (ยังติดตามอยู่) โดย ' + P(S.me).name,
          });
        } else {
          delete real.go;
          t.hist.push({ at: ymd(today()), txt: 'กลับไปรอ "' + pn + '" โดย ' + P(S.me).name });
        }
        const mv = t.proj ? schedule(S.tasks, t.proj) : [];
        save();
        if (host) {
          collapse();
          render();
          openTask(t.id, null, true);
        } else {
          dlg.close();
          render();
        }
        toast(
          go
            ? 'เริ่ม "' + t.title + '" ได้เลย · "' + pn + '" ยังถูกติดตาม' + lineNote(t.who)
            : 'กลับไปรอ "' + pn + '" แล้ว' + (mv.length ? ' · เลื่อน ' + mv.length + ' งาน' : ''),
        );
        return;
      }
      if (b.dataset.rmdep !== undefined) {
        D.deps.splice(+b.dataset.rmdep, 1);
        q('#depBox').innerHTML = depsHtml();
        endTxt();
      } else if (b.id === 'dAdd') {
        const id = q('#dP').value;
        if (!id) return;
        if (!isNew && dependsOn(id, t.id)) {
          toast('ผูกไม่ได้ — จะวนกลับมาที่งานนี้');
          return;
        }
        D.deps.push({ id, type: q('#dT').value });
        q('#depBox').innerHTML = depsHtml();
        endTxt();
      } else if (b.dataset.ot) {
        redrawOut();
        D.out.type = b.dataset.ot;
        if (D.out.type === 'approve' && !D.out.approver) D.out.approver = t.proj ? PJ(t.proj).owner : '';
        q('#outBox').innerHTML = outHtml();
      } else if (b.id === 'lkAdd') {
        const v = q('#oLink').value.trim();
        if (!/^https:\/\/\S+$/.test(v)) { toast('วางลิงก์ที่ขึ้นต้นด้วย https://'); q('#oLink').focus(); return; }
        D.files.push(v);
        redrawOut();
      } else if (b.id === 'ckAdd') {
        const v = q('#ckNew').value.trim();
        if (v) {
          redrawOut();
          D.ck.push(v);
          D.ckd.push(false);
          q('#outBox').innerHTML = outHtml();
          q('#ckNew').focus();
        }
      } else if (b.id === 'apOk' || b.id === 'apNo') {
        e.preventDefault();
        const ok = b.id === 'apOk';
        t.out = Object.assign(t.out || {}, { pending: false, approvedBy: ok ? S.me : undefined });
        t.st = ok ? 'done' : 'doing';
        t.hist.push({ at: ymd(today()), txt: (ok ? 'อนุมัติ' : 'ตีกลับ') + ' โดย ' + P(S.me).name });
        save();
        if (host) render();
        close(() => toast((ok ? 'อนุมัติแล้ว · ปิดงาน' : 'ตีกลับแล้ว') + lineNote(t.who)));
      }
    };
    if (!ro)
      q('#tSave').onclick = (e) => {
        e.preventDefault();
        const ti = q('#tTi').value.trim();
        if (!ti) {
          q('#tTi').focus();
          return;
        }
        const n = parseInt(q('#tDur').value, 10);
        if (!(n > 0)) {
          toast('ใส่จำนวนวันอย่างน้อย 1');
          q('#tDur').focus();
          return;
        }
        redrawOut();
        keepM();
        const chosenWho=q('#tWho').value;
        if ((isNew || chosenWho!==t.who) && !assignable(chosenWho)) { toast('เลือกผู้รับผิดชอบจากบัญชีกลางที่ใช้งานได้'); return; }
        if (D.out.type==='approve' && (isNew || D.out.approver!==(t.out||{}).approver) && !assignable(D.out.approver)) { toast('เลือกผู้อนุมัติจากบัญชีกลางที่ใช้งานได้'); return; }
        const st = q('#tSt').value;
        if (st === 'done' && t.st !== 'done') {
          const m = outMissing(t, D.out, D.files, D.ck, D.ckd);
          if (m) {
            if (D.out.type === 'approve' && !D.out.pending) {
              D.out.pending = true;
              D.out.requestedBy = S.me;
              toast('ส่งให้ ' + P(D.out.approver).name + ' อนุมัติแล้ว');
            } else {
              toast(m);
              return;
            }
          }
        }
        const ch = [],
          who = q('#tWho').value,
          pj = q('#tProj').value || undefined,
          pjo = PJ(pj);
        if (!isNew) {
          if (who !== t.who) {
            t.assignedBy = S.me;
            ch.push('มอบหมายให้ ' + P(who).name);
          }
          if (st !== t.st) ch.push('สถานะ → ' + ST.find((x) => x[0] === st)[1]);
          if (XM) {
            if (!t.anc || t.anc.off !== D.anc.off || n !== durOf(t))
              ch.push('วัน → ' + xLbl(D.anc.off) + ' · ' + n + ' วัน');
          } else if (q('#tStart').value !== startOf(t) || n !== durOf(t))
            ch.push('วัน → ' + fmt(q('#tStart').value) + ' · ' + n + ' วัน');
          if (JSON.stringify(D.deps) !== JSON.stringify(t.deps || []))
            ch.push('ลำดับงาน: ' + (D.deps.map((d) => depTxt(d, nm(d.id))).join(', ') || 'ไม่ต้องรอ'));
          if (D.out.type !== (t.out || { type: 'done' }).type) ch.push('ปิดงานได้เมื่อ: ' + OUT[D.out.type]);
        }
        const meet = D.kind === 'meet',
          att0 = isNew ? [] : attOf(t),
          newInv = meet ? [...new Set([who, ...D.att])].filter((u) => u !== S.me && !att0.includes(u)) : [];
        if (!isNew && meet !== isMeet(t)) ch.push(meet ? 'เปลี่ยนเป็นการประชุม' : 'เปลี่ยนเป็นงาน');
        if (meet && newInv.length && !isNew)
          ch.push('เชิญประชุม: ' + newInv.map((u) => P(u).name).join(', '));
        const lnIds = lnGet(R),
          msgW = lnMsg(lnIds);
        if (lnIds.length && !isNew) ch.push('แจ้ง LINE: ' + lnIds.map((u) => P(u).name).join(', '));
        Object.assign(
          t,
          meet
            ? {
                kind: 'meet',
                att: D.att.filter((v) => v !== who),
                time: D.time || undefined,
                place: D.place.trim() || undefined,
                extA: D.extA.trim() || undefined,
              }
            : { kind: undefined, att: undefined, time: undefined, place: undefined, extA: undefined },
        );
        if (t.proj !== pj) t.ms = undefined;
        withP(pjo, () => {
          Object.assign(t, {
            anc: XM && D.anc ? { ms: XM.id, off: D.anc.off } : undefined,
            title: ti,
            who,
            proj: pj,
            start: q('#tStart').value || ymd(today()),
            dur: n,
            deps: D.deps,
            out: D.out,
            files: D.files,
            checklist: D.ck.length ? D.ck : undefined,
            ckd: D.ckd,
          });
          t.st = st === 'done' && D.out.type === 'approve' && !D.out.approvedBy ? 'waiting' : st;
          if (t.anc) {
            t.due = stepWD(XM.due, t.anc.off);
            t.start = stepWD(t.due, -(n - 1));
          } else t.due = addWD(nextWD(t.start), n - 1);
        });
        const cm = !isNew && q('#tCm') ? q('#tCm').value.trim() : '';
        if (cm) t.comments.push({ by: S.me, txt: cm });
        if (isNew) {
          t.assignedBy = S.me;
          t.hist = [{ at: ymd(today()), txt: 'สร้างงานโดย ' + P(S.me).name }];
          S.tasks.push(t);
        }
        ch.forEach((c) => t.hist.push({ at: ymd(today()), txt: c + ' โดย ' + P(S.me).name }));
        const mv = t.proj ? schedule(S.tasks, t.proj).filter((x) => x !== t.title) : [];
        if (isNew && pjo && pjo.status !== 'draft') t.plan = { start: t.start, due: t.due };
        save();
        if (host) render();
        close(() =>
          toast(
            (isNew ? 'สร้างงานแล้ว' : 'บันทึกแล้ว') +
              msgW +
              (mv.length ? ' · เลื่อนงานที่ต้องรอ ' + mv.length + ' งาน' : ''),
          ),
        );
      };
    if (!host) {
      dlg.showModal();
      if (isNew) q('#tTi').focus();
    }
  }
  function addTask(pid) {
    const p = pid && PJ(pid);
    openTask({
      id: 'T' + Date.now(),
      title: '',
      cat: p ? 'project' : 'admin',
      who: S.me,
      start: nextWD(ymd(today())),
      dur: 5,
      due: addWD(ymd(today()), 4),
      st: 'todo',
      pr: 'normal',
      src: 'hub',
      proj: pid || undefined,
      deps: [],
      out: { type: 'done', desc: '' },
      hist: [],
      comments: [],
    });
  }
  function addProject() {
    db.innerHTML =
      '<h2>โครงการใหม่</h2><label>ชื่อโครงการ<input id="pT" required placeholder="เช่น ติดตั้งระบบ ADS-B ในเครื่อง HS-ABC"></label><label>เป้าหมาย / ขอบเขต<textarea id="pG" rows="2" style="width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--bg);font-size:16px" placeholder="สำเร็จแล้วหน้าตาเป็นอย่างไร มีข้อจำกัดอะไร"></textarea></label>' +
      '<div class="g2"><label>เจ้าของโครงการ<select id="pO">' +
      accountOptions(S.me) +
      '</select></label><label>วันเริ่ม<input id="pS" type="date" value="' +
      nextWD(addD(1)) +
      '"></label></div>' +
      '<div class="g2"><label>วันเป้าหมาย<input id="pD" type="date" value="' +
      addD(60) +
      '"></label><label>สมาชิก<select id="pMem" multiple size="3">' +
      DIRECTORY.map((x) => opt(x.id, x.name + ' · ' + x.pos, '')).join('') +
      '</select></label></div>' +
      '<div class="pmode" data-mode="cal"><span class="meta">กำหนดวันของงาน</span> <span class="seg" role="radiogroup" aria-label="กำหนดวันของงาน"><button type="button" data-pm="cal" aria-pressed="true">ตามปฏิทิน</button><button type="button" data-pm="x" aria-pressed="false">อิงวัน X</button></span>' +
      '<div class="g2 pmx" hidden><label>วัน X คือ<input id="pXn" placeholder="เช่น วันตรวจ กพท."></label><label>วันที่ X<input id="pXd" type="date" value="' +
      addD(60) +
      '"></label></div><p class="meta">เปลี่ยนภายหลังได้ที่ ⚙ ตั้งค่าโครงการ</p></div>' +
      '<details><summary class="meta" style="cursor:pointer;min-height:36px">สร้างเองแบบว่าง (ใส่ milestone เอง)</summary><label>Milestone (บรรทัดละหนึ่ง: ชื่อ | YYYY-MM-DD)<textarea id="pM" rows="3" placeholder="ร่างแผน | ' +
      addD(14) +
      '&#10;ส่งมอบ | ' +
      addD(60) +
      '"></textarea></label><button class="btn ghost" id="pOk">สร้างโครงการว่าง</button></details>' +
      '<div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="pAi">ร่างงานจากแม่แบบ</button></div>';
    const brief = () => {
      const ti = q('#pT').value.trim();
      if (!ti) {
        q('#pT').focus();
        toast('ใส่ชื่อโครงการก่อน');
        return null;
      }
      const owner = q('#pO').value,
        mode = q('.pmode').dataset.mode,
        xd = q('#pXd').value;
      if (!assignable(owner)) { toast('เลือกเจ้าของโครงการจากบัญชีกลางที่ใช้งานได้'); return null; }
      if (mode === 'x' && !xd) {
        q('#pXd').focus();
        toast('ใส่วันที่ของวัน X');
        return null;
      }
      return {
        title: ti,
        goal: q('#pG').value.trim(),
        owner,
        members: [...new Set([owner, ...[...q('#pMem').selectedOptions].map((o) => o.value)])],
        start: nextWD(q('#pS').value || addD(1)),
        target: q('#pD').value || addD(60),
        mode,
        xn: q('#pXn').value.trim() || 'วัน X',
        xd,
      };
    };
    db.onclick = (e) => {
      const b = e.target.closest('[data-pm]');
      if (!b) return;
      e.preventDefault();
      const w = q('.pmode');
      w.dataset.mode = b.dataset.pm;
      w.querySelectorAll('[data-pm]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      q('.pmx').hidden = b.dataset.pm !== 'x';
    };
    q('#pOk').onclick = (e) => {
      e.preventDefault();
      const b = brief();
      if (!b) return;
      const ms = q('#pM')
        .value.split('\n')
        .map((l, i) => {
          const [a, c] = l.split('|').map((s) => s && s.trim());
          return a
            ? { id: 'm' + Date.now() + i, t: a, due: /^\d{4}-\d{2}-\d{2}$/.test(c || '') ? c : addD(30) }
            : null;
        })
        .filter(Boolean);
      const id = 'p' + Date.now(),
        pr = {
          id,
          title: b.title,
          goal: b.goal,
          owner: b.owner,
          members: b.members,
          start: b.start,
          target: b.target,
          status: 'active',
          mode: 'cal',
          count: 'wd',
          health: { v: 'green', reason: '', by: b.owner, at: ymd(today()) },
          ms,
          upd: [],
        };
      S.projects.push(pr);
      if (b.mode === 'x') applyMode(pr, 'x', 'wd', b.xn, b.xd);
      save();
      dlg.close();
      location.hash = 'project-' + id;
      toast('สร้างโครงการแล้ว · สมาชิก ' + b.members.length + ' คน');
    };
    q('#pAi').onclick = (e) => {
      e.preventDefault();
      const b = brief();
      if (b) runDraft(b);
    };
    dlg.showModal();
    q('#pT').focus();
  }
  // Draft project plans from the bundled templates.
  const TPL = [
    {
      k: /ตรวจ|audit|กพท|caat|inspection|finding/i,
      ms: ['เตรียมการ', 'ตรวจและสรุปผล'],
      t: [
        ['วางแผนการตรวจ + กำหนดขอบเขต', 3, 'cmm', 0, [], 'file', 'Audit plan'],
        ['แจ้งหน่วยรับตรวจและนัดหมาย', 2, 'ops', 0, [[0, 'FS']], 'done'],
        [
          'ทำ checklist ตาม TCAR ที่เกี่ยวข้อง',
          5,
          'cmm',
          0,
          [[1, 'SS']],
          'checklist',
          '',
          ['ORA.GEN', 'ORA.ATO', 'Training records', 'Manuals'],
        ],
        ['ตรวจเอกสารล่วงหน้า', 5, 'cmm', 1, [[2, 'FS']], 'record'],
        ['ตรวจหน้างาน', 3, 'cmm', 1, [[3, 'FS']], 'record'],
        ['สรุป finding + ออก CAR', 3, 'cmm', 1, [[4, 'FS']], 'file', 'รายงานผลตรวจ + CAR'],
        ['ผู้บริหารรับทราบและอนุมัติแผนแก้ไข', 2, 'mgt', 1, [[5, 'FS']], 'approve'],
      ],
    },
    {
      k: /คู่มือ|manual|revision|omm|moe|came|cae|ฉบับ/i,
      ms: ['ร่างแก้ไข', 'อนุมัติและแจกจ่าย'],
      t: [
        ['รวบรวม change request', 4, 'cmm', 0, [], 'file', 'รายการ CR'],
        ['ร่างหน้าที่แก้ไข', 10, 'cmm', 0, [[0, 'FS']], 'file', 'Draft revision'],
        ['Review ภายในโดยหัวหน้าฝ่าย', 5, 'ht', 0, [[1, 'FS']], 'record'],
        ['แก้ตาม comment', 4, 'cmm', 1, [[2, 'FS']], 'done'],
        ['Accountable Manager อนุมัติ', 2, 'mgt', 1, [[3, 'FS']], 'approve'],
        ['ส่ง กพท. พิจารณา', 15, 'cmm', 1, [[4, 'FS']], 'file', 'หนังสือนำส่ง + ใบรับ'],
        [
          'แจกจ่ายฉบับใหม่ + brief พนักงาน',
          3,
          'ops',
          1,
          [[5, 'FS']],
          'checklist',
          '',
          ['อัปโหลดฉบับใหม่', 'เก็บฉบับเก่า', 'ลงนามรับทราบ'],
        ],
      ],
    },
    {
      k: /ซ่อม|เครื่อง|hs-|rts|aog|annual|engine|อะไหล่|maint/i,
      ms: ['ประเมินสภาพ', 'ซ่อมและ RTS'],
      t: [
        ['ตรวจสภาพเครื่องและเอกสาร', 5, 'crs', 0, [], 'record'],
        ['ทบทวน AD/SB และ records', 5, 'cam', 0, [[0, 'SS']], 'file', 'สรุป AD/SB status'],
        [
          'ประเมินงานซ่อม + รายการอะไหล่',
          3,
          'crs',
          0,
          [
            [0, 'FS'],
            [1, 'FS'],
          ],
          'file',
          'Work package',
        ],
        ['อนุมัติงบ/สั่งอะไหล่', 2, 'mgt', 0, [[2, 'FS']], 'approve'],
        [
          'รออะไหล่ + ซ่อม',
          10,
          'crs',
          1,
          [[3, 'FS']],
          'checklist',
          '',
          ['ติดตั้งอะไหล่', 'ตรวจ torque', 'บันทึก techlog'],
        ],
        ['Ground run + test flight', 2, 'crs', 1, [[4, 'FS']], 'record'],
        ['ออก CRS / RTS', 1, 'cam', 1, [[5, 'FS']], 'approve'],
      ],
    },
    {
      k: /cao|approval|ใบรับรอง|ยื่น|part/i,
      ms: ['Gap analysis', 'ยื่นและรับตรวจ'],
      t: [
        ['Gap analysis เทียบข้อกำหนด', 8, 'cam', 0, [], 'file', 'Gap analysis'],
        ['ร่าง CAE / ขั้นตอน', 15, 'cam', 0, [[0, 'FS']], 'file', 'Draft CAE'],
        [
          'แต่งตั้งบุคลากรและฝึกอบรม',
          10,
          'mgt',
          0,
          [[0, 'FS']],
          'checklist',
          '',
          ['แต่งตั้ง nominated persons', 'อบรม', 'บันทึก training records'],
        ],
        [
          'Internal audit ก่อนยื่น',
          5,
          'cmm',
          1,
          [
            [1, 'FS'],
            [2, 'FS'],
          ],
          'record',
        ],
        ['ยื่นคำขอ กพท.', 2, 'cmm', 1, [[3, 'FS']], 'file', 'แบบคำขอ + เอกสารแนบ'],
        ['รับตรวจและแก้ finding', 15, 'cam', 1, [[4, 'FS']], 'approve'],
      ],
    },
    {
      k: /อบรม|training|หลักสูตร|course|ครู/i,
      ms: ['เตรียมหลักสูตร', 'อบรมและบันทึก'],
      t: [
        ['วิเคราะห์ความต้องการอบรม', 3, 'ht', 0, [], 'file', 'TNA'],
        ['เตรียมเนื้อหา/สไลด์', 8, 'ins', 0, [[0, 'FS']], 'file', 'สื่อการสอน'],
        ['จัดตารางและแจ้งผู้เข้าอบรม', 2, 'ops', 0, [[0, 'FS']], 'done'],
        [
          'อบรม',
          3,
          'ins',
          1,
          [
            [1, 'FS'],
            [2, 'FS'],
          ],
          'record',
        ],
        ['ประเมินผลผู้เข้าอบรม', 2, 'ht', 1, [[3, 'FS']], 'record'],
        [
          'บันทึก training record',
          2,
          'ops',
          1,
          [[4, 'FS']],
          'checklist',
          '',
          ['ใบลงชื่อ', 'ผลสอบ', 'อัปเดตระบบ'],
        ],
      ],
    },
    {
      k: /./,
      ms: ['วางแผน', 'ดำเนินการและส่งมอบ'],
      t: [
        ['กำหนดขอบเขตและผู้เกี่ยวข้อง', 3, '', 0, [], 'file', 'Scope 1 หน้า'],
        ['วางแผนรายละเอียด', 3, '', 0, [[0, 'FS']], 'done'],
        ['ดำเนินการส่วนที่ 1', 10, '', 1, [[1, 'FS']], 'done'],
        ['ดำเนินการส่วนที่ 2', 8, '', 1, [[2, 'SS']], 'done'],
        [
          'ตรวจสอบผลงาน',
          3,
          'cmm',
          1,
          [
            [2, 'FS'],
            [3, 'FS'],
          ],
          'record',
        ],
        ['ส่งมอบและปิดโครงการ', 2, '', 1, [[4, 'FS']], 'approve'],
      ],
    },
  ];
  function tplDraft(b) {
    const s = b.title + ' ' + b.goal,
      tp = TPL.find((x) => x.k.test(s));
    const pick = (r) => {
      const m =
        b.members.find((id) => P(id).role === r) ||
        PEOPLE.find((x) => x.role === r && b.members.includes(x.id));
      return m || b.owner;
    };
    return {
      ms: tp.ms.map((t, i) => ({ key: 'M' + i, t })),
      notes:
        'ร่างจากแม่แบบงาน' +
        (tp.k.source === '.' ? 'ทั่วไป' : 'ที่ใกล้เคียง') +
        ' — ปรับชื่องานและจำนวนวันให้ตรงกับงานจริงก่อนเริ่มโครงการ',
      tasks: tp.t.map((x, i) => ({
        key: 'K' + i,
        title: x[0],
        days: x[1],
        who: x[2] ? pick(x[2]) : b.owner,
        ms: 'M' + x[3],
        deps: x[4].map(([k, ty]) => ({ key: 'K' + k, type: ty })),
        out: x[5],
        outDesc: x[6] || '',
        approver: pick('mgt'),
        checklist: x[7] || [],
      })),
    };
  }
  function buildDraft(b, d, by, pid) {
    const id = pid || 'p' + Date.now(),
      stamp = Date.now();
    const msMap = {};
    const ms = d.ms.map((m, i) => {
      const mid = 'm' + stamp + '_' + i;
      msMap[m.key] = mid;
      return { id: mid, t: m.t, due: b.target };
    });
    const kmap = {};
    d.tasks.forEach((t, i) => (kmap[t.key] = 'T' + stamp + '_' + i));
    const ts = d.tasks.map((t) => ({
      id: kmap[t.key],
      title: t.title,
      cat: 'project',
      who: t.who,
      start: t.deps.length ? b.start : b.start,
      dur: t.days,
      due: addWD(b.start, t.days - 1),
      st: 'todo',
      pr: 'normal',
      src: 'hub',
      proj: id,
      ms: msMap[t.ms] || (ms[0] && ms[0].id),
      deps: t.deps.map((x) => ({ id: kmap[x.key], type: x.type })),
      out: Object.assign(
        { type: t.out, desc: t.outDesc },
        t.out === 'approve' ? { approver: t.approver } : {},
      ),
      checklist: t.out === 'checklist' ? t.checklist : undefined,
      ckd: [],
      files: [],
      hist: [{ at: ymd(today()), txt: by === 'ai' ? 'นำเข้าจากร่างเดิม' : 'ร่างจากแม่แบบ' }],
      comments: [],
    }));
    let p = PJ(id);
    const base = {
      id,
      title: b.title,
      goal: b.goal,
      owner: b.owner,
      members: b.members,
      start: b.start,
      target: b.target,
      status: 'draft',
      mode: 'cal',
      count: 'wd',
      xms: undefined,
      health: { v: 'gray', reason: 'ยังเป็น draft', by: b.owner, at: ymd(today()) },
      ms,
      upd: [],
      draft: { by, notes: d.notes, brief: b },
    };
    if (p) Object.assign(p, base);
    else S.projects.push(base);
    S.tasks = S.tasks.filter((t) => t.proj !== id).concat(ts);
    schedule(S.tasks, id);
    syncMs(PJ(id));
    if (b.mode === 'x') {
      const pr = PJ(id);
      applyMode(pr, 'x', 'wd', b.xn, b.xd);
      d.tasks.forEach((x) => {
        const t = S.tasks.find((y) => y.id === kmap[x.key]);
        if (t && t.anc && x.xoff !== undefined) t.anc.off = x.xoff;
      });
      schedule(S.tasks, id);
      syncMs(pr);
    }
    save();
    return id;
  }
  function syncMs(p) {
    if (!p) return;
    p.ms.forEach((m) => {
      if (m.fixed || S.tasks.some((t) => t.proj === p.id && t.anc && t.anc.ms === m.id)) return;
      const ds = S.tasks.filter((t) => t.proj === p.id && t.ms === m.id).map((t) => t.due);
      if (ds.length) m.due = ds.reduce((a, c) => (a > c ? a : c));
    });
  }
  function runDraft(b, pid) {
    const draft = tplDraft(b),
      id = buildDraft(b, draft, 'tpl', pid);
    if (dlg.open) dlg.close();
    S.pView = 'gantt';
    gScroll = null;
    save();
    if (location.hash === '#project-' + id) render();
    else location.hash = 'project-' + id;
    toast('ร่างจากแม่แบบ ' + draft.tasks.length + ' งานแล้ว · ตรวจแผนก่อนเริ่มโครงการ');
  }
  function holDlg() {
    const y0 = ymd(today()),
      y1 = shiftD(y0, 400);
    const off = Object.entries(HOL0).filter(([d]) => d >= y0 && d <= y1);
    const comp = Object.entries(CH).sort();
    db.innerHTML =
      '<h2>วันหยุด</h2><p class="meta">ไม่นับเป็นวันทำงานใน Gantt — งานที่คร่อมวันหยุดจะยืดออกอัตโนมัติ</p>' +
      '<h3 style="margin:12px 0 0;font-size:16px">วันหยุดราชการ / ธนาคาร</h3><div class="hl-list">' +
      off
        .map(
          ([d, [n, c]]) =>
            '<div><span>' +
            fmt(d) +
            '</span><span>' +
            esc(n) +
            '</span>' +
            (c ? '' : '<span class="pill p-yel">รอยืนยัน</span>') +
            '</div>',
        )
        .join('') +
      '</div>' +
      '<p class="meta">รายการตั้งต้นของระบบ ตรวจกับประกาศก่อนใช้วางแผน · วันที่ยังขาดเพิ่มเป็นวันหยุดบริษัทได้</p>' +
      '<h3 style="margin:12px 0 0;font-size:16px">วันหยุดบริษัท</h3><div class="hl-list">' +
      (comp
        .map(
          ([d, n]) =>
            '<div><span>' +
            fmt(d) +
            '</span><span>' +
            esc(n) +
            '</span><button type="button" class="btn sm ghost" data-rmhol="' +
            d +
            '" aria-label="ลบ ' +
            esc(n) +
            '">ลบ</button></div>',
        )
        .join('') || '<div><span></span><span class="meta">ยังไม่มี</span><span></span></div>') +
      '</div>' +
      '<div class="g2"><label>วันที่<input id="hD" type="date"></label><label>ชื่อ<input id="hN" placeholder="เช่น วันหยุดพิเศษบริษัท"></label></div>' +
      '<div class="act"><button class="btn ghost" value="cancel">ปิด</button><button type="button" class="btn" id="hAdd">เพิ่มวันหยุดบริษัท</button></div>';
    const apply = (msg) => {
      const n = S.projects.reduce((a, p) => a + schedule(S.tasks, p.id).length, 0);
      save();
      holDlg();
      render();
      toast(msg + ' · คำนวณวันใหม่ทุกโครงการแล้ว');
    };
    db.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.id === 'hAdd') {
        e.preventDefault();
        const d = q('#hD').value,
          n = q('#hN').value.trim();
        if (!d) {
          q('#hD').focus();
          return;
        }
        CH[d] = n || 'วันหยุดบริษัท';
        apply('เพิ่ม ' + fmt(d));
      } else if (b.dataset.rmhol) {
        e.preventDefault();
        delete CH[b.dataset.rmhol];
        apply('ลบวันหยุดแล้ว');
      }
    };
    if (!dlg.open) dlg.showModal();
  }
  function healthDlg(id) {
    const p = PJ(id),
      s = pStats(p),
      own = p.owner === S.me || isBoss();
    db.innerHTML =
      '<h2>สถานะโครงการ</h2><div class="sel"><span class="meta">ปัจจุบัน</span>' +
      hlChip(p.health.v) +
      '<span class="meta">ตั้งโดย ' +
      esc(P(p.health.by).name) +
      ' · ' +
      fmt(p.health.at) +
      '</span></div>' +
      '<div class="ext">ระบบเสนอ: ' +
      hlChip(s.sug) +
      ' — งานเลยกำหนด ' +
      s.over +
      ' · milestone เลยกำหนด ' +
      s.msLate +
      '</div>' +
      (own
        ? '<label>สถานะที่ยืนยัน<select id="hV">' +
          Object.entries(HL)
            .map(([k, v]) => opt(k, v[0], p.health.v))
            .join('') +
          '</select></label><label>เหตุผล (จำเป็นถ้าไม่ใช่ "ตามแผน")<input id="hR" value="' +
          esc(p.health.reason) +
          '"></label>'
        : '<p class="meta">เฉพาะเจ้าของโครงการ (' + esc(P(p.owner).name) + ') เปลี่ยนสถานะได้</p>') +
      '<div class="act"><button class="btn ghost" value="cancel">ปิด</button>' +
      (own ? '<button class="btn" id="hOk">บันทึก</button>' : '') +
      '</div>';
    if (own)
      q('#hOk').onclick = (e) => {
        e.preventDefault();
        const v = q('#hV').value,
          r = q('#hR').value.trim();
        if (v !== 'green' && v !== 'gray' && !r) {
          q('#hR').focus();
          toast('ใส่เหตุผลด้วย');
          return;
        }
        p.health = { v, reason: r, by: S.me, at: ymd(today()) };
        save();
        dlg.close();
        render();
        toast('อัปเดตสถานะแล้ว' + '');
      };
    dlg.showModal();
  }
  function expDlg(id, acPre) {
    const e = id
      ? S.exp.find((x) => x.id === id)
      : {
          id: 'E' + Date.now(),
          type: acPre ? 'aircraft' : 'tool',
          subj: acPre || '',
          kind: '',
          ref: '',
          exp: addD(365),
          owner: S.me,
          renew: [],
        };
    if (!e || e.type === 'person' || !canSeeSens(e)) return;
    const isNew = !id;
    const can = isNew || e.owner === S.me || isBoss() || positions.has('MM');
    const T = {
      aircraft: 'เครื่องบิน (ตัวเครื่อง)',
      tool: 'เครื่องมือ / อุปกรณ์',
      org: 'เอกสารองค์กร',
    };
    const subjF = (ty) =>
      ty === 'person'
        ? '<select id="eS">' + PEOPLE.map((x) => opt(x.id, x.name, e.subj)).join('') + '</select>'
        : ty === 'aircraft'
          ? '<select id="eS">' +
            S.ac.map((a) => opt(a.id, a.reg + ' · ' + a.type, e.subj)).join('') +
            '</select>'
          : '<input id="eS" value="' +
            esc(e.subj) +
            '" placeholder="' +
            (ty === 'tool' ? 'เช่น ELT battery, Torque wrench TW-03' : 'เช่น ATO Approval') +
            '">';
    const acF = (ty) =>
      ty === 'aircraft'
        ? ''
        : '<label>เชื่อมกับเครื่องบิน<select id="eA">' +
          opt('', '— ไม่เกี่ยวกับเครื่องบิน —', e.ac || '') +
          S.ac.map((a) => opt(a.id, '✈ ' + a.reg + ' · ' + a.type, e.ac || '')).join('') +
          '</select></label>';
    db.innerHTML =
      '<h2>' +
      (isNew ? 'เพิ่มรายการวันหมดอายุ' : 'แก้ไข: ' + esc(e.kind)) +
      '</h2>' +
      (can ? '' : '<p class="meta">แก้ได้เฉพาะผู้ต่ออายุ, CMM, MM, ACM หรือผู้ดูแลระบบ</p>') +
      '<div class="g2"><label>ประเภท<select id="eT"' +
      (isNew ? '' : ' disabled') +
      '>' +
      Object.entries(T)
        .map(([k, v]) => opt(k, v, e.type))
        .join('') +
      '</select></label><label>ของ<span id="eSb">' +
      subjF(e.type) +
      '</span></label></div>' +
      '<div class="g2"><label>รายการ<input id="eK" value="' +
      esc(e.kind) +
      '" placeholder="เช่น CofA, ประกันภัย, Calibration" required></label><label>เลขที่<input id="eR" value="' +
      esc(e.ref) +
      '"></label></div>' +
      '<div id="eAb">' +
      acF(e.type) +
      '</div>' +
      '<div class="g2"><label>วันหมดอายุ<input id="eD" type="date" value="' +
      e.exp +
      '"' +
      (isNew ? '' : ' disabled title="เปลี่ยนวันผ่าน ต่ออายุ + verify"') +
      '></label><label>ผู้ต่ออายุ<select id="eO">' +
      PEOPLE.map((x) => opt(x.id, x.name, e.owner)).join('') +
      '</select></label></div>' +
      '<label class="ckl" style="flex-direction:row;display:flex;gap:8px;align-items:center"><input type="checkbox" id="eM"' +
      (e.mand ? ' checked' : '') +
      ' style="width:18px;height:18px;min-height:0"> ต้องมีก่อนบิน (หมดอายุแล้วขึ้นเตือนที่เครื่องบิน)</label>' +
      '<div class="act"><button class="btn ghost" value="cancel">ปิด</button>' +
      (can ? '<button class="btn" id="eOk">' + (isNew ? 'เพิ่ม' : 'บันทึก') + '</button>' : '') +
      '</div>';
    q('#eT').onchange = (ev) => {
      const ty = ev.target.value;
      e.subj = '';
      q('#eSb').innerHTML = subjF(ty);
      q('#eAb').innerHTML = acF(ty);
      if (ty === 'aircraft') q('#eM').checked = true;
    };
    if (can)
      q('#eOk').onclick = (ev) => {
        ev.preventDefault();
        const k = q('#eK').value.trim();
        if (!k) {
          q('#eK').focus();
          return;
        }
        const sj = q('#eS').value.trim();
        if (!sj) {
          q('#eS').focus();
          return;
        }
        const ty = q('#eT').value,
          ac0 = acOfE(e);
        if (ty === 'person') return;
        Object.assign(e, {
          type: ty,
          subj: sj,
          kind: k,
          ref: q('#eR').value.trim(),
          owner: q('#eO').value,
          mand: q('#eM').checked || undefined,
          ac: ty === 'aircraft' ? undefined : q('#eA').value || undefined,
        });
        if (isNew) {
          e.exp = q('#eD').value || addD(365);
          S.exp.push(e);
        }
        save();
        dlg.close();
        render();
        const a = AC(acOfE(e));
        toast(
          (isNew ? 'เพิ่มแล้ว' : 'บันทึกแล้ว') +
            (a && ac0 !== acOfE(e) ? ' · ผูกกับ ' + a.reg : '') +
            (!a && ac0 ? ' · ยกเลิกการผูกเครื่องบิน' : ''),
        );
      };
    dlg.showModal();
  }
  function renew(id) {
    const e = S.exp.find((x) => x.id === id);
    if (!e || e.type === 'person' || !canSeeSens(e)) return;
    const b = band(diff(e.exp));
    db.innerHTML =
      '<h2>ต่ออายุ: ' +
      esc(e.kind) +
      '</h2><div class="meta"><span>' +
      esc(expName(e)) +
      '</span><span>' +
      esc(e.ref) +
      '</span><span class="pill ' +
      b[0] +
      '">' +
      b[1] +
      '</span></div>' +
      (e.pending
        ? '<div class="ext">มีคำขอต่ออายุรอ verify อยู่แล้ว (วันใหม่ ' + fmt(e.pending.to) + ')</div>'
        : '') +
      '<div class="g2"><label>วันหมดอายุใหม่<input id="rD" type="date" required></label><label>เลขที่เอกสารใหม่<input id="rR" value="' +
      esc(e.ref) +
      '"></label></div>' +
      '<label>ลิงก์หลักฐาน (สแกน / รูปถ่ายใน Google Drive) — จำเป็น<input id="rF" type="url" placeholder="https://drive.google.com/…"></label>' +
      '<div class="hist"><div>ฉบับก่อนหน้า — เก็บถาวร แก้หรือลบไม่ได้</div>' +
      (e.renew
        .slice()
        .reverse()
        .map(
          (r) =>
            '<div>' +
            fmt(r.at) +
            ' · ' +
            fmt(r.from) +
            ' → ' +
            fmt(r.to) +
            ' · ส่งโดย ' +
            esc(P(r.by).name) +
            ' · verify โดย ' +
            esc(P(r.vby).name) +
            (r.file ? ' · ' + ((f) => (/^https:\/\//.test(f) ? '<a class="chip" href="' + esc(f) + '" target="_blank" rel="noopener noreferrer">' + esc(f.replace(/^https:\/\//, '').slice(0, 48)) + ' ↗</a>' : '<span class="chip">' + esc(f) + '</span>'))(r.file) : '') +
            '</div>',
        )
        .join('') || '<div>ยังไม่มี</div>') +
      '</div>' +
      '<div class="act"><button class="btn ghost" value="cancel">ยกเลิก</button><button class="btn" id="rOk">ส่งให้ verify</button></div>';
    q('#rOk').onclick = (ev) => {
      ev.preventDefault();
      const d = q('#rD').value;
      if (!d) {
        q('#rD').focus();
        return;
      }
      const f = q('#rF').value.trim();
      if (!/^https:\/\/\S+$/.test(f)) {
        toast('วางลิงก์หลักฐานที่ขึ้นต้นด้วย https://');
        q('#rF').focus();
        return;
      }
      e.pending = { at: ymd(today()), to: d, ref: q('#rR').value || e.ref, by: S.me, file: f };
      save();
      dlg.close();
      render();
      toast('ส่งให้ Compliance verify แล้ว · รอ CMM ตรวจรับ');
    };
    dlg.showModal();
  }
  function verify(id) {
    const e = S.exp.find((x) => x.id === id);
    if (!e || e.type === 'person' || !e.pending || !positions.has('CMM')) return;
    e.renew.push({
      at: ymd(today()),
      from: e.exp,
      to: e.pending.to,
      by: e.pending.by,
      vby: S.me,
      file: e.pending.file,
    });
    e.exp = e.pending.to;
    e.ref = e.pending.ref;
    e.pending = null;
    save();
    render();
    toast('Verify แล้ว · ยกเลิกการเตือนเดิม');
  }
  function openAc(id) {
    const a = S.ac.find((x) => x.id === id);
    if (!a) return;
    const ts = S.tasks.filter((t) => t.ac === a.id && t.st !== 'done'),
      can = canCamo();
    db.innerHTML =
      '<h2>' +
      esc(a.reg) +
      ' · ' +
      esc(a.type) +
      '</h2><div class="meta"><span>' +
      esc(a.own) +
      '</span><span>ถัดไป: ' +
      esc(a.next) +
      '</span></div>' +
      plane(AST[a.st][1]) +
      '<div>' +
      confTxt(a) +
      '</div>' +
      (can
        ? '<label>สถานะล่าสุด<select id="aS">' +
          Object.entries(AST)
            .map(([k, v]) => opt(k, v[0], a.st))
            .join('') +
          '</select></label><label>หมายเหตุ<input id="aN" value="' +
          esc(a.note) +
          '"></label><p class="meta">กด "ยืนยันสถานะ" = คุณยืนยันว่าเห็นสถานะนี้จริง ณ ตอนนี้ (บันทึกชื่อและเวลา) — ไม่ใช่ CRS</p>'
        : '<p class="meta">เฉพาะ MM, CMM, ACM หรือผู้ดูแลระบบยืนยันสถานะได้</p>') +
      (acBlock(a.id).length
        ? '<div class="acw">⚠ มีรายการที่ต้องมีก่อนบินหมดอายุ: ' +
          esc(
            acBlock(a.id)
              .map((e) => e.kind)
              .join(', '),
          ) +
          ' · แอปนี้ไม่ใช่การตัดสินใจทำการบิน ตรวจกับ CAM/CRS</div>'
        : '') +
      '<div><div class="meta">วันหมดอายุของเครื่องนี้ (' +
      acExp(a.id).length +
      ')</div><div class="acx">' +
      (acExp(a.id)
        .sort((x, y) => x.exp.localeCompare(y.exp))
        .map((e) => {
          const b = band(diff(e.exp));
          return (
            '<div class="r"><span style="flex:1;min-width:0">' +
            esc(e.kind) +
            (e.type !== 'aircraft'
              ? ' <span class="meta">· ' + esc(e.type === 'person' ? P(e.subj).name : e.subj) + '</span>'
              : '') +
            '</span><span class="meta">' +
            fmt(e.exp) +
            '</span><span class="pill ' +
            b[0] +
            '">' +
            b[1] +
            '</span>' +
            (canSeeSens(e)
              ? '<button type="button" class="btn sm ghost" data-renew="' + e.id + '">ต่ออายุ</button>'
              : '') +
            '</div>'
          );
        })
        .join('') || '<div class="meta">ยังไม่มีรายการ</div>') +
      '</div><button type="button" class="btn sm ghost" data-newexp="' +
      a.id +
      '" style="margin-top:6px">+ เพิ่มวันหมดอายุให้เครื่องนี้</button></div>' +
      '<div><div class="meta">งานที่เปิดอยู่ของเครื่องนี้</div>' +
      (ts
        .map((t) => '<div style="min-height:32px">• ' + esc(t.title) + ' ' + dueTxt(t) + '</div>')
        .join('') || '<div class="meta">ไม่มี</div>') +
      '</div>' +
      '<div class="act"><button class="btn ghost" value="cancel">ปิด</button>' +
      (can ? '<button class="btn" id="aOk">ยืนยันสถานะ</button>' : '') +
      '</div>';
    if (can)
      q('#aOk').onclick = (e) => {
        e.preventDefault();
        a.st = q('#aS').value;
        a.note = q('#aN').value;
        a.by = S.me;
        a.at = Date.now();
        save();
        dlg.close();
        render();
        toast('ยืนยันสถานะ ' + a.reg + ' แล้ว');
      };
    dlg.showModal();
  }
  const canPpl = () => positions.has('SYS') || positions.has('CMM');
  const lnPick = () => '', lnGet = () => [], lnTick = () => {}, lnMsg = () => '';
  function vPeople() {
    // Legacy bookmarks land here; the directory is managed only in Admin setup.
    main.innerHTML = '<h1 class="h1">ผู้ใช้งานและตำแหน่ง</h1>' +
      '<p class="sub">ย้ายไปจัดการรวมกับบัญชี D0507 ใน Admin setup แล้ว</p>' +
      (positions.has('SYS')
        ? '<p><a class="btn sm" href="../admin/setup/#users">เปิดผู้ใช้งานและตำแหน่งใน Admin setup</a></p>'
        : '<p>หากต้องแก้ไขบัญชีหรือตำแหน่ง โปรดติดต่อผู้ดูแล</p>');
  }
  function route() {
    const h = location.hash.slice(1);
    if (h.startsWith('task-')) return ['tasks'];
    if (h.startsWith('project-') && PJ(h.slice(8))) return ['projects', h.slice(8)];
    if (h === 'report' && !canReport()) return ['today'];
    return [['today', 'tasks', 'projects', 'expiry', 'fleet', 'report', 'people'].includes(h) ? h : 'today'];
  }
  function render() {
    const [v, pid] = route();
    document.querySelectorAll('[data-qms-route]').forEach((a) => {
      if (a.dataset.qmsRoute === v) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    for (const [kind, count] of [
      ['tasks', myTasks().length],
      ['expiry', myExp().filter((e) => diff(e.exp) <= 30).length],
    ]) {
      document.querySelectorAll('[data-qms-count="' + kind + '"]').forEach((el) => {
        el.textContent = count || '';
      });
    }
    if (pid) {
      vProject(pid);
      afterGantt();
    } else
      ({
        today: vToday,
        tasks: vTasks,
        projects: vProjects,
        expiry: vExpiry,
        fleet: vFleet,
        report: vReport,
        people: vPeople,
      })[v]();
    attachExp();
  }
  function toggleTask(id) {
    const t = S.tasks.find((x) => x.id === id);
    if (!t || t.src !== 'hub' || (isMeet(t) && t.who !== S.me)) return;
    if (t.st !== 'done') {
      const m = outMissing(t);
      if (m) {
        const o = t.out || {};
        if (o.type === 'approve') {
          if (!o.pending) {
            if (!assignable(o.approver)) { toast('เลือกผู้อนุมัติจากบัญชีกลางก่อนส่ง'); return; }
            o.pending = true;
            o.requestedBy = S.me;
            t.st = 'waiting';
            t.hist.push({
              at: ymd(today()),
              txt: 'ส่งให้ ' + P(o.approver).name + ' อนุมัติ โดย ' + P(S.me).name,
            });
            save();
            render();
            toast('ส่งให้ ' + P(o.approver).name + ' อนุมัติแล้ว' + lineNote(o.approver));
          } else toast(m);
          return;
        }
        openTask(t.id, m);
        return;
      }
    }
    if (t.st !== 'done' && t.rec && !assignable(t.who)) { toast('เลือกผู้รับผิดชอบจากบัญชีกลางก่อนสร้างงานรอบถัดไป'); return; }
    t.st = t.st === 'done' ? 'todo' : 'done';
    t.doneAt = t.st === 'done' ? ymd(today()) : undefined;
    t.hist.push({
      at: ymd(today()),
      txt: (t.st === 'done' ? 'ปิดงาน' : 'เปิดงานใหม่') + ' โดย ' + P(S.me).name,
    });
    if (t.proj && t.src === 'hub') schedule(S.tasks, t.proj);
    if (t.st === 'done' && t.rec) {
      S.tasks.push(
        Object.assign({}, t, {
          id: 'T' + Date.now(),
          st: 'todo',
          due: ymd(new Date(parse(t.due).getTime() + 30 * DAY)),
          hist: [{ at: ymd(today()), txt: 'สร้างอัตโนมัติจากงานทำซ้ำ' }],
          comments: [],
          ckd: [],
        }),
      );
    }
    save();
    render();
    toast(t.st === 'done' ? 'ปิดงานแล้ว' + (t.rec ? ' · สร้างรอบถัดไปให้แล้ว' : '') : 'เปิดงานใหม่');
    return;
  }
  main.addEventListener('click', (e) => {
    const g = (s) => e.target.closest(s);
    let el;
    if (g('.xp:not(.pset)')) return;
    if ((el = g('[data-done]'))) {
      return toggleTask(el.dataset.done);
    }
    if ((el = g('[data-mv]'))) {
      e.stopPropagation();
      const t = S.tasks.find((x) => x.id === el.dataset.mv);
      if (!t || t.src !== 'hub' || (isMeet(t) && t.who !== S.me)) return;
      if (el.dataset.to === 'done' || t.st === 'done') {
        if (el.dataset.to === 'done' && outMissing(t) && (t.out || {}).type !== 'approve') {
          S.taskView = 'list';
          save();
          render();
        }
        return toggleTask(t.id);
      }
      t.st = el.dataset.to;
      t.hist.push({
        at: ymd(today()),
        txt: 'สถานะ → ' + ST.find((s) => s[0] === t.st)[1] + ' โดย ' + P(S.me).name,
      });
      save();
      render();
      return;
    }
    if ((el = g('[data-del]'))) return delTask(el.dataset.del);
    if ((el = g('[data-open]'))) return openTask(el.dataset.open);
    if ((el = g('[data-proj]'))) {
      location.hash = 'project-' + el.dataset.proj;
      return;
    }
    if ((el = g('[data-go]'))) {
      location.hash = el.dataset.go;
      return;
    }
    if ((el = g('[data-health]'))) return healthDlg(el.dataset.health);
    if ((el = g('[data-pset]'))) {
      if (pSet === el.dataset.pset) return closePset();
      pSet = el.dataset.pset;
      pSetAnim = !RM;
      render();
      pSetAnim = false;
      const w = document.getElementById('psetBox');
      if (w) requestAnimationFrame(() => requestAnimationFrame(() => w.classList.add('open')));
      return;
    }
    if (g('[data-sclose]')) return closePset();
    if ((el = g('.pset [data-sm]'))) {
      const B = el.closest('.pset');
      B.dataset.mode = el.dataset.sm;
      B.querySelectorAll('[data-sm]').forEach((b) => b.setAttribute('aria-pressed', b === el));
      psetPreview(PJ(pSet));
      return;
    }
    if ((el = g('.pset [data-sc]'))) {
      const B = el.closest('.pset');
      B.dataset.count = el.dataset.sc;
      B.querySelectorAll('[data-sc]').forEach((b) => b.setAttribute('aria-pressed', b === el));
      psetPreview(PJ(pSet));
      return;
    }
    if (g('#sSave')) return saveSettings(PJ(pSet));
    if ((el = g('[data-msdone]'))) {
      const [, pid] = route(),
        p = PJ(pid),
        m = p.ms.find((x) => x.id === el.dataset.msdone);
      m.done = ymd(today());
      save();
      render();
      toast('ปิด milestone แล้ว');
      return;
    }
    if ((el = g('[data-post]'))) {
      const p = PJ(el.dataset.post),
        tx = document.getElementById('uTxt').value.trim();
      if (!tx) {
        toast('เขียนอัปเดตก่อน');
        return;
      }
      p.upd.push({ at: ymd(today()), by: S.me, txt: tx, h: p.health.v });
      save();
      render();
      toast('โพสต์แล้ว');
      return;
    }
    if ((el = g('[data-renew]'))) {
      if (dlg.open) dlg.close();
      return renew(el.dataset.renew);
    }
    if ((el = g('[data-eedit]'))) return expDlg(el.dataset.eedit);
    if ((el = g('[data-rv]'))) {
      S.rv = el.dataset.rv;
      save();
      render();
      return;
    }
    if ((el = g('[data-rp]'))) {
      RP = el.dataset.rp;
      render();
      return;
    }
    if ((el = g('[data-wl]'))) {
      WLsel = WLsel === el.dataset.wl ? null : el.dataset.wl;
      render();
      return;
    }
    if ((el = g('#addLeave'))) return leaveDlg();
    if ((el = g('[data-rmleave]'))) {
      const i = S.leave.findIndex((l) => l.id === el.dataset.rmleave),
        l = S.leave[i];
      S.leave.splice(i, 1);
      save();
      render();
      toast('ลบวันลาแล้ว', () => {
        S.leave.splice(i, 0, l);
        save();
        render();
      });
      return;
    }
    if ((el = g('#rPrint'))) {
      window.print();
      return;
    }
    if ((el = g('#maAdd'))) {
      const t = document.getElementById('maT').value.trim();
      if (!t) {
        document.getElementById('maT').focus();
        return;
      }
      if (!assignable(document.getElementById('maW').value)) { toast('เลือกผู้รับผิดชอบจากบัญชีกลาง'); return; }
      S.mr.acts.push({
        t,
        who: document.getElementById('maW').value,
        due: document.getElementById('maD').value || addD(30),
      });
      save();
      render();
      document.getElementById('maT').focus();
      return;
    }
    if ((el = g('[data-mard]'))) {
      S.mr.acts.splice(+el.dataset.mard, 1);
      save();
      render();
      return;
    }
    if ((el = g('#mrSave'))) return mrSave();
    if (g('#addAircraft')) return addAircraft();
    if ((el = g('[data-fv]'))) {
      S.fv = el.dataset.fv;
      save();
      render();
      return;
    }
    if ((el = g('[data-cv]'))) {
      CV = el.dataset.cv;
      CSEL.clear();
      render();
      return;
    }
    if ((el = g('[data-cv2]'))) {
      S.cv2 = el.dataset.cv2;
      save();
      render();
      return;
    }
    if ((el = g('[data-tv]'))) {
      TV = el.dataset.tv;
      render();
      return;
    }
    if ((el = g('[data-gotpl]'))) {
      TV = el.dataset.gotpl;
      S.cv2 = 'tpl';
      save();
      render();
      return;
    }
    if ((el = g('#newTpl'))) return newTplDlg();
    if ((el = g('#tApply'))) return applyDlg(document.getElementById('tApAc').value);
    if ((el = g('[data-tsync]'))) {
      const id = el.dataset.tsync,
        n = syncTpl(id);
      save();
      render();
      toast(
        'ซิงก์ ' +
          AC(id).reg +
          ' กับชุดมาตรฐานแล้ว' +
          (n ? ' · รายการใหม่ ' + n + ' (ยังไม่ใส่ประวัติ)' : ''),
      );
      return;
    }
    if ((el = g('[data-tadd]'))) return tplAdd(el.dataset.tadd);
    if ((el = g('[data-tdel]'))) return tplDel(el.dataset.tdel);
    if ((el = g('[data-citem]'))) return itemDlg(el.dataset.citem);
    if ((el = g('[data-cdoc]'))) return docDlg(el.dataset.cdoc);
    if ((el = g('[data-hrs]'))) return hrsDlg(el.dataset.hrs);
    if ((el = g('#mkWp'))) return wpDlg(CV);
    if ((el = g('[data-arprep]'))) return arPrep(el.dataset.arprep);
    if ((el = g('[data-adddd]'))) return ddDlg(el.dataset.adddd);
    if ((el = g('[data-ddfix]'))) {
      const c = S.camo[CV],
        i = c.dd.findIndex((d) => d.id === el.dataset.ddfix),
        d = c.dd[i];
      c.dd.splice(i, 1);
      save();
      render();
      toast('ปิด defect "' + d.t + '" แล้ว', () => {
        c.dd.splice(i, 0, d);
        save();
        render();
      });
      return;
    }
    if ((el = g('#addExp'))) return expDlg(null);
    if ((el = g('[data-newexp]'))) {
      const a = el.dataset.newexp;
      dlg.close();
      return expDlg(null, a);
    }
    if ((el = g('[data-verify]'))) return verify(el.dataset.verify);
    if ((el = g('[data-ac]'))) return openAc(el.dataset.ac);
    if ((el = g('[data-gz]'))) {
      S.gz = Math.max(0, Math.min(2, (S.gz ?? 1) + +el.dataset.gz));
      gScroll = null;
      save();
      render();
      return;
    }
    if (g('#gToday')) {
      gScroll = null;
      afterGantt();
      return;
    }
    if (g('#gCp')) {
      S.cp = S.cp === false;
      save();
      render();
      return;
    }
    if ((el = g('[data-rebase]'))) {
      const p = PJ(el.dataset.rebase),
        ts = S.tasks.filter((t) => t.proj === p.id && t.src === 'hub'),
        old = ts.map((t) => [t, t.plan]);
      ts.forEach((t) => (t.plan = { start: startOf(t), due: t.due }));
      p.upd.push({
        at: ymd(today()),
        by: S.me,
        txt: 'ตั้งแผนใหม่ (baseline) — จบ ' + fmt(ts.map((t) => t.due).reduce((a, b) => (a > b ? a : b))),
        h: p.health.v,
      });
      save();
      render();
      toast('ตั้งเป็นแผนใหม่แล้ว', () => {
        old.forEach(([t, pl]) => (t.plan = pl));
        p.upd.pop();
        save();
        render();
      });
      return;
    }
    if (g('#gHol')) return holDlg();
    if ((el = g('[data-deploy]'))) {
      const p = PJ(el.dataset.deploy),
        ts = S.tasks.filter((t) => t.proj === p.id);
      if (!ts.length) {
        toast('ยังไม่มีงานใน draft');
        return;
      }
      ts.forEach((t) => (t.plan = { start: startOf(t), due: t.due }));
      p.status = 'active';
      p.health = { v: 'green', reason: '', by: S.me, at: ymd(today()) };
      p.upd.push({
        at: ymd(today()),
        by: S.me,
        txt: 'เปิดโครงการ ' + ts.length + ' งาน · เป้าหมาย ' + fmt(p.target),
        h: 'green',
      });
      ts.forEach((t) => t.hist.push({ at: ymd(today()), txt: 'เริ่มโครงการโดย ' + P(S.me).name }));
      const per = {};
      ts.forEach((t) => (per[t.who] = (per[t.who] || 0) + 1));
      save();
      render();
      toast(
        'เริ่มโครงการแล้ว: ' +
          Object.entries(per)
            .map(([w, n]) => P(w).name + ' ' + n + ' งาน')
            .join(', '),
      );
      return;
    }
    if ((el = g('[data-redraft]'))) {
      const p = PJ(el.dataset.redraft);
      if (!confirm('ร่างใหม่จะแทนที่งานใน draft นี้ทั้งหมด ต่อไหม?')) return;
      return runDraft(
        Object.assign(
          {},
          (p.draft && p.draft.brief) || {
            title: p.title,
            goal: p.goal,
            owner: p.owner,
            members: p.members,
            start: p.start,
            target: p.target,
          },
        ),
        p.id,
      );
    }
    if ((el = g('[data-deldraft]'))) {
      const id = el.dataset.deldraft,
        pi = S.projects.findIndex((p) => p.id === id),
        pr = S.projects[pi],
        kept = S.tasks.filter((t) => t.proj === id);
      S.projects.splice(pi, 1);
      S.tasks = S.tasks.filter((t) => t.proj !== id);
      save();
      location.hash = 'projects';
      toast('ทิ้ง draft "' + pr.title + '" แล้ว', () => {
        S.projects.splice(pi, 0, pr);
        S.tasks = S.tasks.concat(kept);
        save();
        location.hash = 'project-' + id;
        toast('กู้คืน draft แล้ว');
      });
      return;
    }
    if ((el = g('.arh'))) return depDlg(el.dataset.from, el.dataset.to);
    if ((el = g('[data-pv]'))) {
      collapse();
      S.pView = el.dataset.pv;
      save();
      render();
      return;
    }
    if ((el = g('[data-view]'))) {
      collapse();
      S.taskView = el.dataset.view;
      save();
      render();
      return;
    }
    if ((el = g('[data-ef]'))) {
      EF = el.dataset.ef;
      render();
      return;
    }
    if ((el = g('#add'))) return addTask(el.dataset.p);
    if (g('#addP')) return addProject();
  });
  main.addEventListener('keydown', (e) => {
    const c = e.target.closest('.card[data-open]');
    if (c && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openTask(c.dataset.open);
    }
  });
  main.addEventListener('input', (e) => {
    if (e.target.id === 'mrN') {
      S.mr.note = e.target.value;
      save();
    }
  });
  main.addEventListener('change', (e) => {
    const id = e.target.id;
    if (id === 'fWho') F.who = e.target.value;
    else if (id === 'fCat') F.cat = e.target.value;
    else if (id === 'fSrc') F.src = e.target.value;
    else if (id === 'fProj') F.proj = e.target.value;
    else if (id === 'fAc') EA = e.target.value;
    else if (e.target.dataset.tf) {
      tplSet(e.target.dataset.tf, e.target.value);
      render();
      return;
    } else if (e.target.dataset.tinc) {
      const [i, pid] = e.target.dataset.tinc.split('|'),
        p = S.amp[TV].insp[+i];
      p.inc = e.target.checked
        ? [...new Set([...(p.inc || []), pid])]
        : (p.inc || []).filter((x) => x !== pid);
      S.amp[TV].v++;
      save();
      render();
      return;
    } else if (e.target.dataset.tex) {
      const T = S.amp[TV];
      T.docs[+e.target.dataset.tex].ex = e.target.checked;
      T.v++;
      save();
      render();
      return;
    } else if (e.target.classList.contains('cs')) {
      const k = e.target.dataset.cs;
      if (e.target.checked) CSEL.add(k);
      else CSEL.delete(k);
      render();
      return;
    } else return;
    render();
  });
  db.addEventListener('click', (e) => {
    const b = e.target.closest('[data-renew],[data-newexp]');
    if (!b) return;
    e.preventDefault();
    dlg.close();
    if (b.dataset.renew) renew(b.dataset.renew);
    else expDlg(null, b.dataset.newexp);
  });
  let qT;
  main.addEventListener('input', (e) => {
    if (e.target.id === 'fQ') {
      F.q = e.target.value;
      clearTimeout(qT);
      qT = setTimeout(() => {
        render();
        const x = document.getElementById('fQ');
        if (x) {
          x.focus();
          x.setSelectionRange(x.value.length, x.value.length);
        }
      }, 250);
    }
  });
  let drag = null;
  main.addEventListener('pointerdown', (e) => {
    const bar = e.target.closest('.gb');
    if (!bar || bar.classList.contains('ro') || e.button > 0) return;
    const t = S.tasks.find((x) => x.id === bar.dataset.id);
    if (!t) return;
    const lk = e.target.closest('.lk'),
      mode = lk ? lk.dataset.lk : e.target.closest('.rz') ? 'resize' : 'move';
    const inn = bar.closest('.gin');
    drag = {
      t,
      bar,
      mode,
      x0: e.clientX,
      y0: e.clientY,
      moved: false,
      left: bar.offsetLeft,
      width: bar.offsetWidth,
      pp: +inn.dataset.pp,
      inn,
      pid: t.proj,
    };
    try {
      bar.setPointerCapture(e.pointerId);
    } catch (_) {}
    e.preventDefault();
  });
  main.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x0;
    if (!drag.moved && Math.abs(dx) + Math.abs(e.clientY - drag.y0) < 5) return;
    drag.moved = true;
    const dd = Math.round(dx / drag.pp);
    if (drag.mode === 'move') {
      drag.bar.style.left = drag.left + dd * drag.pp + 'px';
      drag.bar.dataset.tip = fmt(nextWD(shiftD(startOf(drag.t), dd)));
    } else if (drag.mode === 'resize') {
      drag.bar.style.width = Math.max(drag.pp, drag.width + dd * drag.pp) + 'px';
      drag.bar.dataset.tip = fmt(shiftD(drag.t.due, dd));
    } else {
      const svg = drag.inn.querySelector('.garr'),
        r = svg.getBoundingClientRect(),
        br = drag.bar.getBoundingClientRect(),
        ln = svg.querySelector('#glink');
      ln.setAttribute('x1', (drag.mode === 'e' ? br.right : br.left) - r.left);
      ln.setAttribute('y1', br.top + br.height / 2 - r.top);
      ln.setAttribute('x2', e.clientX - r.left);
      ln.setAttribute('y2', e.clientY - r.top);
      ln.setAttribute('visibility', 'visible');
      main.querySelectorAll('.gb.tg').forEach((b) => b.classList.remove('tg'));
      const tg = document.elementFromPoint(e.clientX, e.clientY);
      const tb = tg && tg.closest('.gb');
      if (tb && tb !== drag.bar && !tb.classList.contains('ro')) tb.classList.add('tg');
    }
  });
  function endDrag(e) {
    if (!drag) return;
    return withP(PJ(drag.t.proj), () => endDrag0(e));
  }
  function endDrag0(e) {
    if (!drag) return;
    const d = drag;
    drag = null;
    const t = d.t;
    if (!d.moved) {
      if (d.mode === 'move' || d.mode === 'resize') openTask(t.id);
      return;
    }
    const dd = Math.round((e.clientX - d.x0) / d.pp);
    let note = '';
    if (d.mode === 'move' && t.anc) {
      const pj = PJ(t.proj),
        m = pj && pj.ms.find((z) => z.id === t.anc.ms);
      const nd = nextWD(shiftD(t.due, dd));
      t.anc.off = wdDiff(m.due, nd);
      t.hist.push({ at: ymd(today()), txt: 'กำหนดวันเป็น ' + xLbl(t.anc.off) + ' โดย ' + P(S.me).name });
      note = ' · ครบกำหนด ' + xLbl(t.anc.off);
    } else if (d.mode === 'resize' && t.anc) {
      const nd = Math.max(1, durOf(t) + Math.round(dd));
      t.dur = nd;
      note = ' · ' + nd + ' วัน (อิงวัน X: วันครบกำหนดคงที่ ยืดไปข้างหน้า)';
    } else if (d.mode === 'move') {
      let ns = nextWD(shiftD(startOf(t), dd));
      const e1 = earliestOf(
        t,
        S.tasks.filter((x) => x.proj === t.proj),
      );
      if (e1 && ns < e1) {
        ns = e1;
        note = ' · เริ่มก่อนงานที่ต้องรอไม่ได้ จึงวางไว้ที่ ' + fmt(e1);
      }
      t.start = ns;
      t.due = addWD(ns, durOf(t) - 1);
      t.hist.push({ at: ymd(today()), txt: 'ลากเลื่อนเป็น ' + fmt(ns) + ' โดย ' + P(S.me).name });
    } else if (d.mode === 'resize') {
      let nd = shiftD(t.due, dd);
      if (nd < startOf(t)) nd = startOf(t);
      t.dur = Math.max(1, wdCount(startOf(t), nd));
      t.due = addWD(startOf(t), t.dur - 1);
      t.hist.push({ at: ymd(today()), txt: 'เปลี่ยนเป็น ' + t.dur + ' วัน โดย ' + P(S.me).name });
    } else {
      main.querySelectorAll('.gb.tg').forEach((b) => b.classList.remove('tg'));
      const tg = document.elementFromPoint(e.clientX, e.clientY),
        tb = tg && tg.closest('.gb');
      if (!tb || tb === d.bar || tb.classList.contains('ro')) {
        render();
        return;
      }
      const u = S.tasks.find((x) => x.id === tb.dataset.id),
        type = d.mode === 'e' ? 'FS' : 'SS';
      if (dependsOn(t.id, u.id)) {
        toast('ผูกไม่ได้ — จะเกิดลำดับวนกัน');
        render();
        return;
      }
      u.deps = (u.deps || []).filter((x) => x.id !== t.id);
      u.deps.push({ id: t.id, type });
      u.hist.push({
        at: ymd(today()),
        txt: 'ลำดับงาน: ' + depTxt({ type }, t.title) + ' โดย ' + P(S.me).name,
      });
      note = ' · "' + u.title + '" ' + depTxt({ type }, '"' + t.title + '"');
    }
    const mv = schedule(S.tasks, t.proj).filter((x) => x !== t.title);
    save();
    render();
    toast('อัปเดตแล้ว' + note + (mv.length ? ' · เลื่อนงานที่ต้องรอ ' + mv.length + ' งาน' : ''));
  }
  main.addEventListener('pointerup', endDrag);
  main.addEventListener('pointercancel', () => {
    if (drag) {
      drag = null;
      render();
    }
  });
  main.addEventListener('keydown', (e) => {
    const b = e.target.closest('.gb');
    if (b && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      openTask(b.dataset.id);
    }
  });
  let md = null;
  main.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.gd[data-mid]');
    if (!g || e.button > 0) return;
    e.preventDefault();
    const pid = g.closest('.gs').dataset.pid,
      p = PJ(pid),
      m = p && p.ms.find((z) => z.id === g.dataset.mid);
    if (!m) return;
    md = { g, p, m, x0: e.clientX, left: g.offsetLeft, pp: +g.closest('.gin').dataset.pp, moved: false };
    try {
      g.setPointerCapture(e.pointerId);
    } catch (_) {}
  });
  main.addEventListener('pointermove', (e) => {
    if (!md) return;
    const dx = e.clientX - md.x0;
    if (!md.moved && Math.abs(dx) < 4) return;
    md.moved = true;
    const dd = Math.round(dx / md.pp);
    md.g.style.left = md.left + dd * md.pp + 'px';
    md.g.title = fmt(shiftD(md.m.due, dd));
  });
  main.addEventListener('pointerup', (e) => {
    if (!md) return;
    const d = md;
    md = null;
    if (!d.moved) return;
    const dd = Math.round((e.clientX - d.x0) / d.pp);
    if (!dd) {
      render();
      return;
    }
    const old = d.m.due,
      olds = S.tasks.filter((t) => t.proj === d.p.id).map((t) => [t, t.start, t.due, t.dur]);
    d.m.due = shiftD(old, dd);
    const n = S.tasks.filter(
      (t) => t.proj === d.p.id && t.anc && t.anc.ms === d.m.id && t.st !== 'done',
    ).length;
    schedule(S.tasks, d.p.id);
    save();
    render();
    toast(
      'ย้าย ◆ ' + d.m.t + ' เป็น ' + fmt(d.m.due) + (n ? ' · งานที่อิงวัน X เลื่อนตาม ' + n + ' งาน' : ''),
      () => {
        d.m.due = old;
        olds.forEach(([t, s, u, r]) => {
          t.start = s;
          t.due = u;
          t.dur = r;
        });
        save();
        render();
      },
    );
  });
  let rd = null;
  function rowSeq() {
    return [...main.querySelectorAll('.gl2 .gq')].filter((x) => !x.classList.contains('gx'));
  }
  function applyOrder(seq) {
    let cur = null,
      n = 0;
    const first = seq.find((x) => x.dataset.ms !== undefined);
    if (first) cur = first.dataset.ms;
    seq.forEach((x) => {
      if (x.dataset.ms !== undefined) {
        cur = x.dataset.ms;
        return;
      }
      const t = S.tasks.find((y) => y.id === x.dataset.tid);
      if (!t) return;
      const was = t.ms;
      t.ms = cur || undefined;
      t.ord = n++;
      if (was !== t.ms) {
        const p = PJ(t.proj),
          m = p && p.ms.find((z) => z.id === t.ms);
        if (p && p.status !== 'draft')
          t.hist.push({
            at: ymd(today()),
            txt: 'ย้ายไป ' + (m ? m.t : 'ไม่อยู่ใน milestone') + ' โดย ' + P(S.me).name,
          });
      }
    });
    const p =
      seq.length &&
      PJ(
        (S.tasks.find((y) => y.id === (seq.find((x) => x.dataset.tid) || { dataset: {} }).dataset.tid) || {})
          .proj,
      );
    if (p && p.status === 'draft') syncMs(p);
  }
  function moveRow(id, to) {
    const seq = rowSeq(),
      i = seq.findIndex((x) => x.dataset.tid === id);
    if (i < 0) return;
    const [r] = seq.splice(i, 1);
    seq.splice(Math.max(1, Math.min(seq.length, to > i ? to - 1 : to)), 0, r);
    applyOrder(seq);
    save();
    render();
    const h = main.querySelector('[data-hd="' + id + '"]');
    if (h) h.focus();
  }
  function tcSet(tt, k, w, keep) {
    w = Math.round(Math.max(60, Math.min(900, w)));
    const cols = [...tt.querySelectorAll('.thd .th')].map((x) => x.dataset.c),
      cur = cols.map((c) =>
        c === k
          ? w
          : Math.round(tt.querySelector('.thd .th[data-c="' + c + '"]').getBoundingClientRect().width),
      );
    tt.style.setProperty('--tcols', '36px ' + cur.map((x) => x + 'px').join(' ') + ' minmax(0,1fr)');
    if (!keep) {
      S.tcw = Object.assign({}, S.tcw, { [k]: w });
      save();
    }
    return w;
  }
  function tcFit(tt, k) {
    let m = 60;
    tt.querySelectorAll('.trw:not(.thd) [data-c="' + k + '"]').forEach((c) => {
      let w = 0;
      [...c.childNodes].forEach((n) => {
        if (n.nodeType === 1) {
          const d = n.style.display;
          n.style.maxWidth = 'none';
          w +=
            n.scrollWidth +
            (parseFloat(getComputedStyle(n).marginLeft) || 0) +
            (parseFloat(getComputedStyle(n).marginRight) || 0);
          n.style.maxWidth = '';
        } else {
          const r = document.createRange();
          r.selectNodeContents(n);
          w += r.getBoundingClientRect().width;
        }
      });
      const sm = c.querySelector('small');
      if (sm) {
        sm.style.overflow = 'visible';
        w = Math.max(w, sm.scrollWidth);
        sm.style.overflow = '';
      }
      if (w + 24 > m) m = w + 24;
    });
    const h = tt.querySelector('.th[data-c="' + k + '"]');
    if (h) m = Math.max(m, h.scrollWidth + 20);
    return tcSet(tt, k, m);
  }
  main.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.tt .cr');
    if (!h || e.button > 0) return;
    e.preventDefault();
    const tt = h.closest('.tt'),
      k = h.dataset.cr,
      x0 = e.clientX,
      w0 = h.parentNode.getBoundingClientRect().width;
    h.classList.add('on');
    tt.classList.add('rsz');
    h.setPointerCapture?.(e.pointerId);
    const mv = (ev) => tcSet(tt, k, w0 + ev.clientX - x0, true),
      up = (ev) => {
        h.removeEventListener('pointermove', mv);
        h.removeEventListener('pointerup', up);
        h.removeEventListener('pointercancel', up);
        h.classList.remove('on');
        tt.classList.remove('rsz');
        if (Math.abs(ev.clientX - x0) > 1) tcSet(tt, k, w0 + ev.clientX - x0);
      };
    h.addEventListener('pointermove', mv);
    h.addEventListener('pointerup', up);
    h.addEventListener('pointercancel', up);
  });
  main.addEventListener('dblclick', (e) => {
    const h = e.target.closest('.tt .cr');
    if (!h) return;
    const w = tcFit(h.closest('.tt'), h.dataset.cr);
    toast('คอลัมน์ "' + TC[h.dataset.cr][0] + '" กว้าง ' + w + ' px');
  });
  main.addEventListener('keydown', (e) => {
    const h = e.target.closest('.tt .cr');
    if (!h) return;
    const tt = h.closest('.tt'),
      k = h.dataset.cr,
      cur = h.parentNode.getBoundingClientRect().width;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      tcSet(tt, k, cur + (e.key === 'ArrowRight' ? 20 : -20));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      tcFit(tt, k);
    }
  });
  function glwSet(w2, w, keep) {
    const mx = Math.max(160, Math.round(w2.clientWidth * 0.6));
    w = Math.round(Math.max(120, Math.min(mx, w)));
    w2.style.setProperty('--glw', w + 'px');
    if (!keep) {
      S.glw = w;
      save();
    }
    return w;
  }
  function glwFit(w2) {
    let m = 0;
    w2.querySelectorAll('.gl2 .gtr').forEach((r) => {
      const n = r.querySelector('.gn'),
        t = r.querySelector('.gtt'),
        sm = n && n.querySelector('small');
      const other = r.clientWidth - (n ? n.clientWidth : 0);
      const need = Math.max(t ? t.scrollWidth : 0, sm ? sm.scrollWidth : 0) + other + 20;
      if (need > m) m = need;
    });
    w2.querySelectorAll('.gl2 .gm .gn').forEach((n) => {
      const need = n.scrollWidth + 16;
      if (need > m) m = need;
    });
    return glwSet(w2, m);
  }
  main.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.gcr');
    if (!h || e.button > 0) return;
    e.preventDefault();
    const w2 = h.parentNode,
      x0 = e.clientX,
      w0 = w2.querySelector('.gl2').getBoundingClientRect().width;
    h.classList.add('on');
    w2.classList.add('rsz');
    h.setPointerCapture?.(e.pointerId);
    const mv = (ev) => {
        glwSet(w2, w0 + ev.clientX - x0, true);
        typeof posSlot === 'function' && posSlot();
      },
      up = (ev) => {
        h.removeEventListener('pointermove', mv);
        h.removeEventListener('pointerup', up);
        h.removeEventListener('pointercancel', up);
        h.classList.remove('on');
        w2.classList.remove('rsz');
        if (Math.abs(ev.clientX - x0) > 1) glwSet(w2, w0 + ev.clientX - x0);
      };
    h.addEventListener('pointermove', mv);
    h.addEventListener('pointerup', up);
    h.addEventListener('pointercancel', up);
  });
  main.addEventListener('dblclick', (e) => {
    const h = e.target.closest('.gcr');
    if (!h) return;
    const w = glwFit(h.parentNode);
    toast('คอลัมน์งานกว้าง ' + w + ' px');
  });
  main.addEventListener('keydown', (e) => {
    const h = e.target.closest('.gcr');
    if (!h) return;
    const w2 = h.parentNode,
      cur = w2.querySelector('.gl2').getBoundingClientRect().width;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      glwSet(w2, cur + (e.key === 'ArrowRight' ? 20 : -20));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      glwFit(w2);
    }
  });
  main.addEventListener('pointerdown', (e) => {
    const hd = e.target.closest('.ghd');
    if (!hd || e.button > 0) return;
    e.preventDefault();
    const row = hd.closest('.gq'),
      gl = row.parentNode;
    row.classList.add('rd');
    const ln = document.createElement('div');
    ln.className = 'rline';
    ln.style.display = 'none';
    gl.style.position = 'relative';
    gl.appendChild(ln);
    rd = { id: hd.dataset.hd, row, gl, ln, to: -1, y0: e.clientY, moved: false };
    try {
      hd.setPointerCapture(e.pointerId);
    } catch (_) {}
  });
  main.addEventListener('pointermove', (e) => {
    if (!rd) return;
    if (!rd.moved && Math.abs(e.clientY - rd.y0) < 4) return;
    rd.moved = true;
    const seq = rowSeq(),
      gr = rd.gl.getBoundingClientRect();
    let to = seq.length;
    for (let i = 0; i < seq.length; i++) {
      const r = seq[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) {
        to = i;
        break;
      }
    }
    to = Math.max(1, to);
    rd.to = to;
    const ref = seq[to]
      ? seq[to].getBoundingClientRect().top
      : seq[seq.length - 1].getBoundingClientRect().bottom;
    rd.ln.style.display = 'block';
    rd.ln.style.top = ref - gr.top - 1 + 'px';
  });
  function endRow(e) {
    if (!rd) return;
    const d = rd;
    rd = null;
    d.ln.remove();
    d.row.classList.remove('rd');
    if (!d.moved || d.to < 0) return;
    moveRow(d.id, d.to);
    toast('ย้ายลำดับแล้ว (วันไม่เปลี่ยน — ลากแถบถ้าจะเลื่อนวัน)');
  }
  main.addEventListener('pointerup', endRow);
  main.addEventListener('pointercancel', (e) => {
    if (rd) {
      rd.ln.remove();
      rd.row.classList.remove('rd');
      rd = null;
    }
  });
  main.addEventListener('keydown', (e) => {
    const hd = e.target.closest('.ghd');
    if (!hd || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const seq = rowSeq(),
      i = seq.findIndex((x) => x.dataset.tid === hd.dataset.hd);
    moveRow(hd.dataset.hd, e.key === 'ArrowUp' ? i - 1 : i + 2);
  });
  function depDlg(from, to) {
    const u = S.tasks.find((x) => x.id === to),
      f = S.tasks.find((x) => x.id === from);
    if (!u || !f) return;
    const d = (u.deps || []).find((x) => x.id === from);
    if (!d) return;
    db.innerHTML =
      '<h2>ลำดับงาน</h2><p><strong>' +
      esc(u.title) +
      '</strong></p><div class="seg" role="radiogroup" aria-label="ชนิด"><button type="button" data-dt="FS" aria-pressed="' +
      (d.type === 'FS') +
      '">เริ่มหลัง "' +
      esc(f.title) +
      '" เสร็จ</button><button type="button" data-dt="SS" aria-pressed="' +
      (d.type === 'SS') +
      '">เริ่มพร้อม "' +
      esc(f.title) +
      '"</button></div>' +
      '<div class="act"><button type="button" class="btn ghost" id="dDel" style="color:var(--red)">ลบความสัมพันธ์</button><button class="btn ghost" value="cancel">ปิด</button></div>';
    db.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.dt) {
        e.preventDefault();
        d.type = b.dataset.dt;
        u.hist.push({ at: ymd(today()), txt: 'ลำดับงาน: ' + depTxt(d, f.title) + ' โดย ' + P(S.me).name });
      } else if (b.id === 'dDel') {
        e.preventDefault();
        u.deps = u.deps.filter((x) => x !== d);
        u.hist.push({ at: ymd(today()), txt: 'ลบลำดับกับ ' + f.title + ' โดย ' + P(S.me).name });
      } else return;
      const mv = schedule(S.tasks, u.proj);
      save();
      dlg.close();
      render();
      toast('อัปเดตลำดับงานแล้ว' + (mv.length ? ' · เลื่อน ' + mv.length + ' งาน' : ''));
    };
    dlg.showModal();
  }
  dlg.addEventListener(
    'click',
    (event) => {
      const cancel = event.target.closest('button[value="cancel"]');
      if (!cancel) return;
      event.preventDefault();
      dlg.close();
    },
    true,
  );
  dlg.addEventListener('close', () => {
    if (dlg.open) return;
    db.onclick = db.onchange = db.oninput = null;
    db.replaceChildren();
  });
  new MutationObserver(() => {
    for (const cell of main.querySelectorAll('.stack td:not([data-l])')) {
      let index = 0;
      for (let prev = cell.previousElementSibling; prev; prev = prev.previousElementSibling)
        index += prev.colSpan;
      cell.dataset.l = cell.closest('table').rows[0].cells[index]?.textContent || '';
    }
  }).observe(main, { childList: true, subtree: true });

  function openInboxTask() {
    const hash = location.hash;
    if (!hash.startsWith('#task-')) return;
    const id = hash.slice(6);
    const task = taskIdPattern.test(id) && S.tasks.find((item) => item.id === id);
    if (task && openTaskFor(task, S, S.me)) {
      history.replaceState(null, '', '#tasks');
      taskForm(task.id, null, null);
    } else {
      history.replaceState(null, '', '#tasks');
      toast('งานนี้ปิดแล้ว หรือบัญชีนี้ไม่มีงานที่ต้องดำเนินการ');
    }
  }

  addEventListener('hashchange', () => {
    collapse();
    pSet = null;
    render();
    scrollTo(0, 0);
    openInboxTask();
  });
  render();
  openInboxTask();
  // someone else's change: draw again, but never under an open form, a drag or typing
  const busy = () => !!(dlg.open || gExp || pSet || main.querySelector('.psbox') || rd || main.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName));
  dlg.addEventListener('close', () => setTimeout(store.applyHeld));
  main.addEventListener('focusout', () => setTimeout(store.applyHeld));
  setInterval(store.applyHeld, 3000);
  return { busy, normalise, changed() { if (dlg.open) dlg.close(); if (gExp) collapse(); pSet = null; render(); } };
} 


window.D0507Qms = {workspace, createStore, accountPeople};
})();
