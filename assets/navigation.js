(function (root, factory) {
  const navigation = factory();
  if (typeof module === 'object' && module.exports) module.exports = navigation;
  else root.D0507StagingNavigation = navigation;
})(typeof window === 'undefined' ? globalThis : window, function () {
  const positions = ['SM', 'MM', 'CMM', 'ACM', 'HT'];
  const qmsPages = [
    ['ภาพรวม QMS', 'today'],
    ['งานและนัดหมาย', 'tasks'],
    ['โครงการ', 'projects'],
    ['ทะเบียนวันหมดอายุ', 'expiry'],
    ['เครื่องบินและ CAMO', 'fleet'],
    ['รายงาน', 'report', 'report'],
  ];
  const active = profile => profile.active !== false;
  const canQms = profile => active(profile) && profile.signedIn && profile.staff !== false &&
    (profile.admin === true || positions.some(position => profile.positions?.includes(position)) || (profile.staff === true && profile.qms === true));
  const canReport = profile => active(profile) && (profile.admin === true || ['CMM', 'ACM'].some(position => profile.positions?.includes(position))); 
  const canPay = profile => active(profile) && (profile.admin === true || (profile.staff === true && !!profile.positions?.includes('FA')));
  const qmsLink = (page = 'today') => 'qms/#' + page;

  const mainGroups = [
    {
      id: 'home', name: 'งานของฉัน', icon: 'home', href: '', access: 'user',
      items: [
        ['คิวงานรวม', ''],
        ['รอฉันลงนาม', '?work=sign'],
        ['รอตรวจ / อนุมัติ', '?work=review', 'staff'],
        ['ส่งกลับให้แก้', '?work=returned'],
        ['รอรับทราบ', '?work=ack'],
        ['คิวรับงาน Forms', 'queue/', 'staff'],
        ['ร่างและใบที่ส่งแล้ว', 'queue/?view=sent'],
      ],
    },
    {
      id: 'start', name: 'เริ่มงานใหม่', icon: 'forms', href: 'all/',
      items: [
        ['เลือกฟอร์ม', 'all/'],
        ['สร้างบันทึกข้อความ', 'memo/?new', 'staff'],
        ['PDF ให้ลงนาม', 'memo/?upload', 'staff'],
        ['คาบเรียน · QR', 'att/', 'staff'],
      ],
    },
    {
      id: 'docs', name: 'เอกสาร', icon: 'book', href: 'pubs/',
      items: [
        ['Publication ฉบับปัจจุบัน', 'pubs/?tab=all'],
        ['Normal Checklist', 'pubs/?tab=normal'],
        ['Emergency Checklist', 'pubs/?tab=emerg'],
        ['Aerodrome Chart', 'pubs/?tab=chart'],
        ['ฟอร์มที่ใช้อยู่ (LEF)', 'lef/', 'staff'],
        ['คลังเอกสาร', 'queue/#find', 'user'],
        ['รายการบันทึกข้อความ', 'memo/', 'staff'],
        ['แจกจ่ายเอกสาร', 'admin/drc/', 'staff'],
      ],
    },
    {
      id: 'money', name: 'การเบิกจ่าย', icon: 'money', href: 'receipts/', access: 'staff',
      items: [
        ['บันทึกใบเสร็จ', 'receipts/', 'staff', 'ผู้เบิก'],
        ['ทำใบเบิกจ่าย', 'fill/?c=MRF', 'staff', 'ผู้เบิก'],
        ['ภาพรวมการเงิน', 'receipts/?tab=dash', 'finance', 'การเงิน (FA)'],
        ['ตรวจใบเสร็จ', 'receipts/?tab=review', 'finance', 'การเงิน (FA)'],
        ['อนุมัติเบิกจ่าย', 'receipts/?tab=summary', 'finance', 'การเงิน (FA)'],
        ['ลง FlowAccount', 'receipts/?tab=fa', 'finance', 'การเงิน (FA)'],
        ['กำหนดค่าตอบแทน', 'admin/setup/#pay', 'pay', 'การเงิน (FA)'],
      ],
    },
    {
      id: 'qms', name: 'QMS', icon: 'tools', href: qmsLink(), access: 'qms',
      items: qmsPages.map(([label, id, permission]) => [label, qmsLink(id), permission]),
    },
  ];
  const adminSections = [
    ['ผู้ใช้และสิทธิ์', [
      ['รหัสผ่านของผู้ใช้', 'admin/setup/#accounts', 'อีเมลเข้าใช้ · รหัสชั่วคราว · ตั้งรหัสใหม่'],
      ['ผู้ใช้งานและตำแหน่ง', 'admin/setup/#users', 'เพิ่มผู้ใช้ · แก้ข้อมูลและตำแหน่ง · ระงับบัญชี'],
      ['บทบาทและสิทธิ์', 'admin/setup/#roles', 'เห็นเมนูอะไร · เห็นฟอร์มอะไร · ตรวจเมนูรายคน'],
      ['โปรไฟล์ของฉัน', 'account/', 'ข้อมูลผู้ดูแล · เปลี่ยนรหัสผ่าน · ลายเซ็น'],
    ]],
    ['งานและการแจ้งเตือน', [
      ['งานค้าง', 'admin/setup/#pending', 'เตือนผู้รับ · มอบหมายฟอร์มให้คนอื่น'],
      ['ทะเบียนใบรับเอกสาร', 'admin/drc/?t=reg', 'ดูใบรับที่ลงนามแล้ว · พิมพ์ทะเบียน'],
      ['แจ้งเตือน LINE', 'admin/setup/#notification', 'การเชื่อมต่อ · LINE user ID · ข้อความและนัดหมาย'],
      ['ผังผู้อนุมัติ', 'admin/approvals/', 'ตำแหน่ง · วิธีจ่ายงาน · เงื่อนไขส่งต่อ'],
    ]],
    ['เอกสารและระบบ', [
      ['ควบคุมเอกสาร', 'admin/setup/#control', 'ทะเบียนฟอร์มและเช็กลิสต์ · ฉบับ · วันที่มีผล'],
      ['ออกแบบฟอร์มและเช็กลิสต์', 'admin/setup/#design', 'สร้างหรือแก้ไขเอง · เปิดคำขอ DRF'],
      ['คลังรายการที่ส่งแล้ว', 'admin/subs/', 'ค้นหาเอกสารที่กรอกแล้วทุกแผนก'],
      ['จัดการเช็กลิสต์', 'admin/checklists/', 'สร้างและแก้ไข · ซ่อนหรือแสดงในหน้าเอกสาร'],
      ['ระบบและทะเบียน', 'admin/setup/#system', 'ตรวจการเชื่อมต่อ · นำเข้าทะเบียน'],
    ]],
  ];
  const adminMenu = {id:'admin', name:'Admin Setup', icon:'settings', access:'admin', href:'admin/setup/#overview',
    items:[['ตั้งค่าระบบ','admin/setup/#overview'], ...adminSections.flatMap(([, rows])=>rows.map(([label, url])=>[label,url]))]};
  const EN = {
    'ผู้ใช้งานและตำแหน่ง':'Users and positions','ติดตามและเตือนใบรับ':'Receipt reminders','ตั้งค่าระบบ':'Admin setup', 'รหัสผ่านของผู้ใช้':'User passwords', 'บทบาทและสิทธิ์':'Roles and permissions',
    'แจ้งเตือน LINE':'LINE notifications', 'ผังผู้อนุมัติ':'Approval workflow', 'กำหนดค่าตอบแทน':'Pay rates', 'การเบิกจ่าย':'Claims and pay', 'บันทึกใบเสร็จ':'Record receipts', 'ทำใบเบิกจ่าย':'Make a claim', 'ภาพรวมการเงิน':'Finance dashboard', 'ตรวจใบเสร็จ':'Check receipts', 'อนุมัติเบิกจ่าย':'Approve claims', 'ลง FlowAccount':'Post to FlowAccount', 'ผู้เบิก':'Claimant', 'การเงิน (FA)':'Finance (FA)',
    'ออกแบบฟอร์มและเช็กลิสต์':'Design forms and checklists', 'โปรไฟล์ของฉัน':'My profile',
    'ระบบและทะเบียน':'System and register', 'คลังรายการที่ส่งแล้ว':'Submitted records',
    'เริ่มงานใหม่': 'Start new',
    'คิวงานรวม': 'Unified inbox',
    'รอฉันลงนาม': 'To sign',
    'คิวรับงาน Forms': 'Forms claim queue',
    'ร่างและใบที่ส่งแล้ว': 'Drafts and submitted',
    'เลือกฟอร์ม': 'Choose a form',
    'สร้างบันทึกข้อความ': 'New memo',
    'Publication ฉบับปัจจุบัน': 'Current publications',
    'คลังเอกสาร': 'My document archive',
    'ฟอร์มที่ใช้อยู่ (LEF)': 'Forms in use (LEF)',
    'รายการบันทึกข้อความ': 'Memos',
    'งานและนัดหมาย': 'Tasks and meetings',
    'ทะเบียนวันหมดอายุ': 'Expiry register',
    'เครื่องบินและ CAMO': 'Fleet and CAMO',
  };

  function visible(access, profile) {
    switch (access) {
      case 'user': return active(profile) && profile.signedIn;
      case 'staff': return active(profile) && profile.staff;
      case 'admin': return active(profile) && profile.admin;
      case 'pay': return canPay(profile);
      case 'finance': return active(profile) && canPay(profile);
      case 'qms': return canQms(profile);
      case 'report': return canReport(profile);
      default: return true;
    }
  }

  const STAFF = ['ins', 'mnt', 'ops', 'mgt', 'sms'];
  // receipts/ moved here from 'start': it keeps its old key so a role that hides it still does
  const menuKey = (group, url) => (url === 'receipts/' ? 'start' : group.id) + ':' + url;
  const ALWAYS = ['home:'];   // the page everyone lands on, with the work waiting for them
  // hidden only when every role that could use the item hides it; administrators always see everything
  function hidden(group, [, url, access], profile) {
    if (!profile.menus || profile.admin || ALWAYS.includes(menuKey(group, url))) return false;
    const roles = (profile.roles || []).filter(role => (access !== 'staff' && !['finance', 'pay'].includes(access) && group.access !== 'qms') || STAFF.includes(profile.baseOf ? profile.baseOf(role) : role));
    return roles.length > 0 && roles.every(role => profile.menus[role]?.includes(menuKey(group, url)));
  }

  function groupsFor(profile, legacyAdmin = adminMenu) {
    return [...mainGroups, ...(legacyAdmin ? [legacyAdmin] : [])]
      .filter(group => visible(group.access, profile))
      .map(group => {
        const allowed = group.items.filter(([, , access]) => visible(access, profile));
        const items = allowed.filter(item => !hidden(group, item, profile));
        return {...group, items, href: items.length && items[0] !== allowed[0] ? items[0][1] : group.href, empty: allowed.length > 0 && !items.length};
      })
      .filter(group => !group.empty);
  }

  function route(path, hash = '', search = '') {
    const page = path.replace(/^\/+|\/+$/g, '');
    const query = new URLSearchParams(search);
    if (page === 'account' || (page === 'admin/setup' && hash === '#me')) return 'account';
    if (page === 'admin/drc') return 'docs';
    if ((page === 'admin/setup' && hash === '#pay') || page === 'receipts' || (page === 'fill' && query.get('c') === 'MRF')) return 'money';
    if (page.startsWith('admin/')) return 'admin';
    if (page === 'memo') {
      if (query.has('sig')) return 'account';
      return query.has('new') || query.has('upload') || query.has('edit') ? 'start' : 'docs';
    }
    if (page === 'queue' && (hash === '#find' || query.get('view') === 'find')) return 'docs';
    if (page === 'qms') return 'qms';
    if (['pubs', 'cl', 'flow', 'view', 'lef'].includes(page)) return 'docs';
    if (['all', 'fill', 'submit', 'att'].includes(page) || page.startsWith('f/')) return 'start';
    return 'home';
  }

  if (typeof window !== 'undefined' && window.D0507WorkspaceModel) {
    const model = window.D0507WorkspaceModel;
    const oldAdmin = adminMenu;
    const oldSetup = model.setupTab;
    model.setupTab = hash => !hash || hash==='#' ? 'overview' :
      ['#overview','#control','#design','#accounts'].includes(hash) ? hash.slice(1) : oldSetup(hash);
    model.bindSetupNavigation = (win, choose) => {
      const handler = () => choose(model.setupTab(win.location.hash));
      win.addEventListener('hashchange',handler);
      return () => win.removeEventListener('hashchange',handler);
    };
    model.GROUPS = [...mainGroups, oldAdmin];
    model.menu = profile => groupsFor(profile, oldAdmin);
    model.route = route;
    Object.assign(model.EN, EN);
  }
  return {groupsFor, adminSections, qmsPages, mainGroups, canQms, canReport, qmsLink, route, menuKey, ALWAYS, STAFF};
});
