(() => {
  // Which forms a person starts most, by role. Everyone can still open every form they may use from the library.
  const NAMES = {
    ASF: ['ใบอนุญาตบินเดี่ยว', 'Solo authorisation'], FRAE: ['ประเมินความเสี่ยงก่อนทำการบิน', 'Pre-flight risk assessment'], DRF: ['แบบขอแก้ไขเอกสารควบคุม', 'Document change request'],
    MOC: ['การจัดการการเปลี่ยนแปลง', 'Management of change'], HIF: ['แบบแจ้งอันตราย', 'Hazard report'], VSR: ['รายงานนิรภัยโดยสมัครใจ', 'Voluntary safety report'], MRF: ['แบบเบิกค่าใช้จ่ายรายเดือน', 'Monthly reimbursement'],
    SDF: ['แสดงเจตนาบินเดี่ยว', 'Solo declaration'], APF: ['แบบอุทธรณ์', 'Appeal'], PWR: ['ใบยินยอมผู้โดยสาร', 'Passenger waiver'], ARF: ['บันทึกการเข้าเรียน', 'Attendance record'],
  };
  const pick = app => {
    const roles = app.profile?.roles || [];
    if (!app.signedIn()) return ['VSR', 'FRAE', 'PWR', 'APF', 'ARF'];
    if (app.isAdmin() || roles.includes('mgt')) return ['DRF', 'MOC', 'HIF'];
    if (roles.includes('ins')) return ['ASF', 'FRAE', 'DRF'];
    if (roles.includes('sms')) return ['HIF', 'MOC', 'DRF'];
    if (roles.includes('mnt')) return ['HIF', 'DRF', 'MRF'];
    if (roles.includes('ops')) return ['MOC', 'HIF', 'MRF'];
    return ['SDF', 'FRAE', 'VSR'];
  };
  // what the administrator hid for this role is not offered here either
  const shown = (app, code) => { const f = app.reg?.forms?.find(x => x.abbr === code); return !app.signedIn() || !f || app.inLibrary(f); };
  const menu = (app, url) => !app.workspace || app.workspace.model.menu(app.workspace.profile()).some(g => g.items.some(i => i[1] === url));
  window.D0507HomeShortcuts = (app, side) => {
    const text = (th, en) => app.lang === 'en' ? en : th;
    const title = code => text(...NAMES[code]);
    return `<section class="home-shortcuts${side ? ' is-side' : ''}" aria-labelledby="home-shortcuts-title">
      <header><h2 id="home-shortcuts-title">${text('เริ่มงานใหม่', 'Start new work')}</h2><a href="/d0507-companion/all/">${text('ฟอร์มทั้งหมด', 'All forms')} →</a></header>
      <ul class="home-start">${pick(app).filter(code => shown(app, code)).map(code => `<li><div><b>${title(code)}</b><span>${code}</span></div><a class="big sec" href="/d0507-companion/fill/?c=${code}" aria-label="${text('เริ่มกรอก', 'Start')} ${title(code)}">${text('เริ่มกรอก', 'Start')}</a></li>`).join('')}</ul>
      <nav class="home-reference-links" aria-label="${text('ทางลัด', 'Shortcuts')}">
        ${[['att/', text('คาบเรียน · QR', 'Class · QR')], ['receipts/', text('ใบเสร็จและใบเบิก', 'Receipts and claims')], ['memo/?new', text('บันทึกข้อความ', 'Memo')], ['pubs/?tab=normal', 'Checklist'], ['pubs/?tab=all', 'Publication']].filter(([href]) => menu(app, href)).map(([href, name]) => `<a class="big sec" href="/d0507-companion/${href}">${name}</a>`).join('')}
        ${app.signedIn() ? `<a class="big sec" href="/d0507-companion/?work=ack#inbox-heading" data-home-ack>${text('เอกสารรอรับทราบ', 'Documents to acknowledge')}<span data-home-ack-count hidden></span></a>` : `<a class="big pri home-sign-in" href="/d0507-companion/staff-login/">${text('เข้าสู่ระบบ', 'Sign in')}</a>`}
      </nav>
    </section>`;
  };
})();
