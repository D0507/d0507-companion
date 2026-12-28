(() => {
  const tabs = [
    ['all', 'ทั้งหมด', 'All'],
    ['sign', 'รอฉันลงนาม', 'To sign'],
    ['review', 'รอตรวจ / อนุมัติ', 'Review / approve'],
    ['returned', 'ส่งกลับให้แก้', 'Returned for revision'],
    ['ack', 'รอรับทราบ', 'Acknowledge'],
    ['qms', 'งาน QMS', 'QMS tasks'],
  ];

  function mount(app, host) {
    const user = app.user;
    const esc = app.esc;
    const model = app.workspace.model;
    const english = app.lang === 'en';
    const label = (th, en) => english ? en : th;
    const supportsQms = app.canQms();
    const staff = app.isStaff();
    const enabledTabs = tabs.filter(([id]) => {
      if (['all', 'ack', 'sign', 'returned'].includes(id)) return true;
      if (id === 'qms') return supportsQms;
      return staff || (id === 'review' && supportsQms);
    });
    const sections = new Map();
    const sentSections = new Map();
    const definitions = new Map();
    const names = new Map();
    const recipients = new Map();
    const pending = new Set(['returned', ...(staff ? ['forms', 'pools', 'memos'] : [])]);
    const errors = new Map();
    const warnings = new Map();
    const sentPending = new Set(['submitted', 'onBehalf', ...(staff ? ['memos'] : [])]);
    const sentErrors = new Set();
    const stop = new AbortController();
    const listeners = [];
    const date = model.businessDate();
    const next = new Date(date + 'T00:00:00Z');
    next.setUTCDate(next.getUTCDate() + 2);
    const soon = next.toISOString().slice(0, 10);
    const requested = new URLSearchParams(location.search).get('work');
    let filter = enabledTabs.some(([id]) => id === requested) ? requested : 'all';
    let expanded = false;
    let sentFilter = '';
    let recipientKey = '';
    let watchedRecipientIds = new Set();
    let recipientSnapshotReady = false;
    let stopRecipients;
    let sentRows = new Map();
    let openDocument = '';

    host.classList.add('ws-unified');
    host.innerHTML = `
      <p class="home-summary" data-home-summary>${label('กำลังรวมงานของคุณ…', 'Collecting your work…')}</p>
      <div class="home-stats" role="group" aria-label="${label('สรุปงานของฉัน', 'My work at a glance')}">
        ${[['ack', label('รอรับทราบ', 'To acknowledge')], ['review', label('รอตรวจ / อนุมัติ', 'To review')], ['returned', label('ต้องแก้ไข', 'To revise')], ['due', label('ใกล้ / เกินกำหนด', 'Due soon / overdue')]]
          .map(([id, text]) => `<button type="button" data-home-stat="${id}" aria-pressed="false"><span>${text}</span><b><i data-stat-n>…</i> <small>${label('เรื่อง', 'items')}</small></b><em data-stat-note></em></button>`).join('')}
      </div>
      <div class="home-chips"><a class="big sec" href="/d0507-companion/queue/?view=draft" data-home-drafts hidden></a><a class="big sec" href="/d0507-companion/queue/?view=sent">${label('ส่งแล้ว', 'Sent')} <span data-home-sent>…</span></a>
        <label ${(app.profile?.positions || []).length > 1 ? '' : 'hidden'}>${label('ดูงานในฐานะ', 'Show work as')} <select data-home-position><option value="">${label('ทุกตำแหน่งของฉัน', 'All my positions')}</option>${(app.profile?.positions || []).map(p => `<option>${esc(p)}</option>`).join('')}</select></label></div>
      <div class="inbox-columns">
      <div class="inbox-work">
      <nav class="inbox-tabs" aria-label="${label('กรองงานของฉัน', 'Filter my work')}">
        ${enabledTabs.map(([id, th, en]) => `<button type="button" data-inbox-filter="${id}" aria-pressed="${id === 'all'}">
          ${label(th, en)} <span data-inbox-count="${id}">…</span>
        </button>`).join('')}
      </nav>
      <p class="inbox-message" data-inbox-state role="status" hidden></p>
      <section aria-labelledby="inbox-heading">
        <div class="inbox-section-title">
          <h2 id="inbox-heading">${label('ตอนนี้ต้องทำอะไร', 'What to do now')}</h2>
          <span data-inbox-selected></span>
        </div>
        <ul class="inbox-list" data-inbox-rows></ul>
        <button type="button" class="big sec inbox-more" data-inbox-more hidden>${label('ดูงานที่เหลือ', 'Show remaining work')}</button>
      </section>
      </div>
      <div class="home-side">
      ${window.D0507HomeShortcuts(app, true)}
      <section class="inbox-outbox" aria-labelledby="inbox-outbox-title">
        <div class="inbox-section-title">
          <h2 id="inbox-outbox-title">${label('สถานะเอกสารของฉัน', 'My document status')}</h2>
        </div>
        <div class="inbox-tabs" role="group" aria-label="${label('กรองสถานะเอกสาร', 'Filter documents')}">
          <button type="button" data-sent-filter="active" aria-pressed="true">${label('กำลังดำเนินการ', 'In progress')} <span data-sent-count="active">…</span></button>
          <button type="button" data-sent-filter="all" aria-pressed="false">${label('ทั้งหมด', 'All')} <span data-sent-count="all">…</span></button>
        </div>
        <p class="inbox-message" data-sent-state role="status" hidden></p>
        <ul class="inbox-list inbox-sent" data-sent-rows></ul>
        <a class="inbox-history" href="/d0507-companion/queue/?view=sent">${label('เปิดรายการเอกสารทั้งหมด', 'Open document history')} →</a>
      </section>
      </div>
      </div>
      <dialog class="inbox-timeline" aria-labelledby="inbox-timeline-title">
        <header><h2 id="inbox-timeline-title">${label('เส้นทางเอกสาร', 'Document timeline')}</h2>
          <form method="dialog"><button type="submit" class="fb" autofocus>${label('ปิด', 'Close')}</button></form>
        </header>
        <div data-timeline-body></div>
      </dialog>
      ${staff ? `<a class="inbox-history" href="/d0507-companion/queue/">${label('ดูคิวรับงานและประวัติ Forms', 'Forms claim queue and history')} →</a>` : ''}`;
    const timeline = host.querySelector('.inbox-timeline');
    const timelineBody = timeline.querySelector('[data-timeline-body]');
    const timelineModel = window.D0507DocumentTimeline;
    host.querySelector('[data-home-ack]').addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      event.preventDefault();
      host.querySelector('[data-inbox-filter=ack]').click();
      host.querySelector('#inbox-heading').scrollIntoView({block: 'center'});
    });

    function priority(due, level, age) {
      if (due && due < date) return {rank: 0, text: label('เลยกำหนด', 'Overdue')};
      if (level === 'critical' || level === 'urgent') return {rank: 0, text: label('ด่วน', 'Urgent')};
      if (due === date) return {rank: 1, text: label('ครบกำหนดวันนี้', 'Due today')};
      if (due && due <= soon) return {rank: 2, text: label('ใกล้ครบกำหนด', 'Due soon')};
      if (age?.rank < 4) return {rank: 2, text: label('ค้างเกิน 7 วัน', 'Over 7 days old')};
      if (level === 'high') return {rank: 3, text: label('สำคัญ', 'Important')};
      return {rank: 4, text: ''};
    }

    function dueOf(raw) {
      if (!raw) return '';
      if (typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
      const value = raw.toDate ? raw.toDate() : new Date(raw);
      return Number.isFinite(value.getTime()) ? model.businessDate(value) : '';
    }

    function readForms(doc) {
      const task = doc.data();
      if (task.assigneeUid !== user.uid || task.state !== 'open' || (task.test && !app.profile?.test)) return null;
      if (task.app === 'audit' || (task.app === 'memo' ? !task.memoId : !task.subId)) return null;
      const ack = ['ack', 'acmack'].includes(task.kind);
      const memo = task.app === 'memo';
      const requiredFormSignature = !memo && window.D0507SignatureSteps?.[task.formCode]?.includes(task.step || 2);
      const signature = Boolean(requiredFormSignature || task.kind === 'acmack' ||
        (memo && !['mdate', 'mact'].includes(task.kind) && !ack && task.kind !== 'approve'));
      const kind = ack ? 'ack' : memo && signature ? 'sign' : task.kind === 'mdate' ? 'issue' : 'review';
      const due = dueOf(task.dueAt || task.deadline || task.due);
      const action = task.kind === 'acmack' ? label('ลงนามรับทราบ', 'Sign acknowledgment')
        : kind === 'ack' ? label('รับทราบ', 'Acknowledge')
        : kind === 'sign' ? label('ลงนาม', 'Sign')
        : task.kind === 'mact' ? label('ดำเนินการและรายงานผล', 'Act and report')
        : kind === 'issue' ? label('ออกเลขและลงวันที่', 'Issue and date')
        : label('ตรวจ / อนุมัติ', 'Review / approve');
      return {
        key: memo ? 'memo:' + task.memoId : 'form:' + (task.subId || doc.id),
        subId: memo ? '' : task.subId, code: memo ? '' : task.formCode, step: task.step || 2,
        source: 'Forms',
        kind,
        signature,
        action,
        state: requiredFormSignature ? label('รอลงนามอนุมัติ', 'Approval signature required')
          : kind === 'sign' ? label('รอลงนาม', 'Awaiting signature') : action,
        title: task.title || task.formCode || label('เอกสาร', 'Document'),
        details: [task.tracking, due ? label('กำหนด ', 'Due ') + model.displayDate(due) : ''].filter(Boolean).join(' · '),
        sender: task.fromName,
        senderUid: task.fromUid,
        senderLabel: label('ส่งงานโดย', 'Sent by'),
        note: task.note,
        due,
        ...priority(due, task.priority, model.priority(task)),
        href: model.taskLink({...task, id: doc.id}, '/d0507-companion/'),
      };
    }

    function readMemo(doc) {
      const memo = doc.data();
      if (memo.createdBy !== user.uid || memo.status !== 'returned' || (memo.test && !app.profile?.test)) return null;
      const returned = (memo.chain || []).findLast(entry => entry.action === 'return');
      return {
        key: 'memo:' + doc.id,
        source: 'Forms',
        kind: 'returned',
        action: label('แก้ไข', 'Revise'),
        title: memo.subject || label('บันทึกข้อความ', 'Memo'),
        details: memo.number || memo.docNumber || '',
        sender: returned?.byName,
        senderLabel: label('ส่งกลับโดย', 'Returned by'),
        state: label('รอแก้ไข', 'Needs revision'),
        note: memo.returnNote || returned?.note,
        due: '',
        rank: 2,
        text: label('ส่งกลับให้แก้', 'Returned'),
        href: '/d0507-companion/memo/?edit=' + encodeURIComponent(doc.id),
      };
    }

    function readReturned(doc) {
      const form = doc.data();
      if (form.status !== 'returned' || form.submitterUid !== user.uid || (form.test && !app.profile?.test)) return null;
      return {
        key: 'form:' + doc.id, source: 'Forms', kind: 'returned', action: label('แก้ไข', 'Revise'),
        title: form.title || form.formCode, details: form.tracking || '', sender: form.returnedBy,
        senderLabel: label('ส่งกลับโดย', 'Returned by'), state: label('รอแก้ไข', 'Needs revision'), note: form.returnNote,
        due: '', rank: 2, text: label('ส่งกลับให้แก้', 'Returned'), href: fixLink(form.formCode, doc.id),
      };
    }

    function fixLink(code, id) { return '/d0507-companion/fill/?c=' + encodeURIComponent(code) + '&fix=' + encodeURIComponent(id); }

    function readPool(doc, recv) {
      const task = doc.data();
      if (app.ownClaim?.(task) || task.state !== 'pool' || (task.pool && !app.poolHas(recv, task.pool)) ||
          (task.test && !app.profile?.test) || task.app === 'audit' || !task.subId) return null;
      const due = dueOf(task.dueAt || task.deadline || task.due);
      return {
        key: 'form:' + task.subId, source: 'Forms', kind: 'review', signature: false, subId: task.subId, code: task.formCode, step: task.step || 2, pool: task.pool || '',
        action: label('ดูงานก่อนรับ', 'See before claiming'),
        state: label('กองรอ · ', 'Claim queue · ') + (task.pool || label('เจ้าหน้าที่', 'Staff')),
        title: task.title || task.formCode || label('เอกสาร', 'Document'),
        details: [task.tracking, due ? label('กำหนด ', 'Due ') + model.displayDate(due) : ''].filter(Boolean).join(' · '),
        sender: task.fromName, senderUid: task.fromUid, senderLabel: label('ส่งงานโดย', 'Sent by'),
        note: task.note, due, ...priority(due, task.priority, model.priority(task)), href: '/d0507-companion/view/?id=' + encodeURIComponent(task.subId),
      };
    }

    function readQms(doc) {
      const d = doc.data().d, review = d.out?.pending && d.out.approver === user.uid;
      const by = text => (d.hist || []).findLast(entry => entry.txt?.startsWith(text))?.txt.split('โดย ').pop() || '';
      const task = {id: doc.id, title: d.title, due: d.due, priority: d.pr, status: d.st, kind: review ? 'review' : d.kind === 'meet' ? 'meeting' : 'task',
        fromName: review ? by('ส่งให้') || by('สร้างงานโดย') : by('สร้างงานโดย'), fromRole: review ? 'requester' : d.kind === 'meet' ? 'organizer' : 'assigner'};
      const senderLabels = {
        assigner: label('มอบหมายโดย', 'Assigned by'),
        organizer: label('ผู้จัดประชุม', 'Organizer'),
        project: label('เจ้าของโครงการ', 'Project owner'),
        requester: label('ส่งขออนุมัติโดย', 'Approval requested by'),
      };
      const states = {
        todo: label('ต้องทำ', 'To do'),
        doing: label('กำลังทำ', 'In progress'),
        waiting: label('รอดำเนินการ', 'Waiting'),
      };
      return {
        key: 'qms:' + task.id,
        source: 'QMS',
        kind: task.kind,
        title: task.title,
        sender: task.fromName,
        senderLabel: senderLabels[task.fromRole] || label('ส่งงานโดย', 'Sent by'),
        state: task.kind === 'review' ? label('รอตรวจ / อนุมัติ', 'Awaiting review / approval') : states[task.status],
        details: task.due ? label('กำหนด ', 'Due ') + model.displayDate(task.due) : '',
        due: task.due,
        ...priority(task.due, task.priority),
        action: task.kind === 'review' ? label('ตรวจ / อนุมัติ', 'Review / approve') : task.kind === 'meeting' ? label('เปิดนัดหมาย', 'Open meeting') : label('เปิดงาน', 'Open task'),
        href: '/d0507-companion/qms/#task-' + task.id,
      };
    }


    function millis(value) {
      return value?.toMillis?.() || (value ? new Date(value).getTime() : 0) || 0;
    }

    function outboundForm(doc) {
      const submission = doc.data();
      if ((submission.submitterUid !== user.uid && submission.forUid !== user.uid) ||
          (submission.test && !app.profile?.test)) return null;
      const status = app.subStatus(submission);
      const actualHolder = recipients.get(submission.step ? doc.id + ':' + submission.step : doc.id) || recipients.get(doc.id);
      const holder = status.k !== 'wait' || (staff && (sentErrors.has('recipients') || sentPending.has('recipients'))) ? ''
        : actualHolder || (staff && recipientSnapshotReady && watchedRecipientIds.has(doc.id)
          ? label('ไม่พบผู้ถืองาน', 'No current recipient found')
          : submission.assigneeName || names.get(submission.assigneeUid) || submission.assignTo);
      return {
        id: 'form:' + doc.id, title: submission.title || submission.formCode || label('แบบฟอร์ม', 'Form'),
        tracking: submission.tracking || '', status: app.L(status.label),
        active: status.k === 'wait' || submission.status === 'returned', tone: status.k, holder,
        needsFix: submission.status === 'returned' && submission.submitterUid === user.uid, fix: submission.status === 'returned' && submission.submitterUid === user.uid ? fixLink(submission.formCode, doc.id) : '', record: submission,
        time: millis(submission.closedAt || submission.submittedAt),
        href: '/d0507-companion/view/?id=' + encodeURIComponent(doc.id),
      };
    }

    function outboundMemo(doc) {
      const memo = doc.data();
      if (memo.createdBy !== user.uid || memo.status === 'draft' || (memo.test && !app.profile?.test)) return null;
      const states = {
        routing: [label('รอลงนาม', 'Awaiting signatures'), 'wait', memo.usigners?.[memo.cur || 0]?.name],
        submitted: [label('รอผู้เสนอลงนาม', 'Awaiting proposer signature'), 'wait', memo.signers?.proposer?.name],
        proposed: [label('รอผู้สั่งการ/กรรมการ', 'Awaiting endorsement'), 'wait',
          memo.board ? label('กรรมการ', 'Directors') : memo.signers?.endorser?.name],
        signed: [label('รอออกเลขเอกสาร', 'Awaiting issue number'), 'wait', memo.createdByName],
        returned: [label('ส่งกลับให้แก้', 'Returned for revision'), 'no', ''],
        issued: memo.board && memo.acm?.uid && !memo.acmAck
          ? [label('รอ ACM รับทราบ', 'Awaiting ACM acknowledgment'), 'wait', memo.acm.name || 'ACM']
          : [label('ออกแล้ว', 'Issued'), 'ok', ''],
        declined: [label('ไม่อนุมัติ', 'Declined'), 'no', ''],
        cancelled: [label('ยกเลิกแล้ว', 'Cancelled'), 'no', ''],
        superseded: [label('ถูกแทนแล้ว', 'Superseded'), 'ok', ''],
        recorded: [label('ลงทะเบียนแล้ว', 'Registered'), 'ok', ''],
        expired: [label('หมดอายุ', 'Expired'), 'no', ''],
      };
      const [status, tone, holder] = states[memo.status] || [label('ดูสถานะในเอกสาร', 'See document status'), '', ''];
      return {
        id: 'memo:' + doc.id, title: memo.subject || label('บันทึกข้อความ', 'Memo'),
        tracking: memo.number || memo.docNumber || '', status, tone, holder, record: memo,
        active: tone === 'wait' || memo.status === 'returned',
        needsFix: memo.status === 'returned',
        time: millis(memo.issuedAt || memo.completedAt || memo.createdAt),
        href: '/d0507-companion/memo/?id=' + encodeURIComponent(doc.id),
      };
    }

    function formDefinition(code) {
      if (!/^[A-Z0-9-]+$/.test(code || '')) return null;
      if (!definitions.has(code)) {
        definitions.set(code, fetch('/d0507-companion/formdefs/' + encodeURIComponent(code) + '.json', {signal: stop.signal})
          .then(response => response.ok ? response.json() : null)
          .catch(() => null));
      }
      return definitions.get(code);
    }

    async function paintTimeline(row) {
      const isMemo = row.id.startsWith('memo:');
      const definition = isMemo ? null : await formDefinition(row.record.formCode);
      if (!timeline.open || openDocument !== row.id || sentRows.get(row.id) !== row) return;
      const t = isMemo ? timelineModel.memo(row.record, label) : timelineModel.form(
        row.record, row.holder, app.recordRoute(definition, row.record), label,
        item => app.L(definition?.parties?.find(party => party.k === item?.party)?.n));
      if (t.outcome) t.steps.push({stage: 'stopped', title: row.status, person: t.outcomeBy, at: t.outcomeAt});
      if (t.issued) t.steps.push({stage: 'done', title: row.status, at: row.record.issuedAt});
      const captions = {
        done: label('ผ่านแล้ว', 'Completed'), current: label('ตอนนี้', 'Now'),
        next: label('ถัดไป', 'Next'), stopped: label('สิ้นสุด', 'Closed'),
      };
      const paintSteps = items => `<ol class="inbox-track">${items.map(item => `
        <li data-stage="${item.stage}"${item.stage === 'current' ? ' aria-current="step"' : ''}>
          <div><span class="inbox-track-stage">${captions[item.stage]}</span> <strong>${esc(item.title)}</strong></div>
          ${item.person || item.at ? `<p>${esc([item.person, item.at ? app.displayDate(item.at, true) : ''].filter(Boolean).join(' · '))}</p>` : ''}
        </li>`).join('')}</ol>`;
      const firstActive = t.steps.findIndex(item => item.stage !== 'done');
      const hiddenCount = Math.max(0, (firstActive === -1 ? t.steps.length : firstActive) - 2);
      timelineBody.innerHTML = `
        <p class="inbox-timeline-doc"><strong>${esc(row.title)}</strong>${row.tracking ? `<span>${esc(row.tracking)}</span>` : ''}</p>
        ${t.revised || t.note ? `<div class="inbox-fix"><strong>${t.revised ? label('สิ่งที่ต้องแก้', 'Changes required') : label('เหตุผล', 'Reason')}</strong>
          <p>${esc(t.note || label('ไม่มีรายละเอียดในเอกสาร', 'No details recorded'))}</p></div>` : ''}
        ${hiddenCount ? `<details data-timeline-history${timelineBody.querySelector('[data-timeline-history]')?.open ? ' open' : ''}><summary>${label('ดูขั้นตอนก่อนหน้า', 'Earlier steps')} (${hiddenCount})</summary>${paintSteps(t.steps.slice(0, hiddenCount))}</details>` : ''}
        ${paintSteps(t.steps.slice(hiddenCount))}
        ${!isMemo && !definition && row.active ? `<p class="inbox-timeline-note">${label('ยังไม่พบลำดับขั้นถัดไปของฟอร์มนี้', 'Next steps for this form are unavailable')}</p>` : ''}
        <div class="inbox-timeline-actions">
          ${t.revised && (isMemo || row.fix) ? `<a class="big pri" href="${esc(row.fix || row.href.replace('?id=', '?edit='))}">${label('แก้ไขเอกสาร', 'Revise document')}</a>` : ''}
          <a class="big ${t.revised ? 'sec' : 'pri'}" href="${esc(row.href)}">${label('เปิดเอกสาร', 'Open document')} →</a>
        </div>`;
    }

    function paintOutbox() {
      if (stop.signal.aborted || app.user?.uid !== user.uid) return;
      const docs = new Map();
      for (const [source, convert] of [['submitted', outboundForm], ['onBehalf', outboundForm], ['memos', outboundMemo]]) {
        for (const doc of sentSections.get(source) || []) {
          const row = convert(doc);
          if (row) docs.set(row.id, row);
        }
      }
      const all = [...docs.values()].sort((a,b) => Number(Boolean(b.needsFix)) - Number(Boolean(a.needsFix)) || b.time - a.time);
      const active = all.filter(row => row.active);
      const sentTab = sentFilter || (active.length ? 'active' : 'all');
      for (const [id, count] of [['active', active.length], ['all', all.length]]) {
        host.querySelector(`[data-sent-filter="${id}"]`).setAttribute('aria-pressed', String(sentTab === id));
        host.querySelector(`[data-sent-count="${id}"]`).textContent = [...sentPending].some(x => x !== 'recipients') ? '…' : [...sentErrors].some(x => x !== 'recipients') ? '?' : count;
      }
      const visible = sentTab === 'active' ? active : all;
      sentRows = docs;
      host.querySelector('[data-home-sent]').textContent = [...sentPending].some(x => x !== 'recipients') ? '…' : all.length;
      host.querySelector('[data-sent-rows]').innerHTML = visible.slice(0, 5).map(row => `
        <li class="inbox-row inbox-doc-row">
          <div class="inbox-item-body">
            <div class="inbox-meta"><button type="button" class="inbox-doc-status ${row.tone}" data-timeline-open="${esc(row.id)}"
              aria-haspopup="dialog" aria-label="${esc(label('ดูเส้นทางเอกสาร', 'View timeline') + ' · ' + row.status + ' · ' + row.title)}">${esc(row.status)} <span aria-hidden="true">›</span></button></div>
            <h3><a href="${esc(row.href)}">${esc(row.title)}</a></h3>
            ${row.tracking ? `<p>${esc(row.tracking)}</p>` : ''}
            ${row.holder ? `<p>${label('ค้างที่ ', 'Waiting on ')}<strong>${esc(row.holder)}</strong></p>` : ''}
          </div>
        </li>`).join('');
      const message = host.querySelector('[data-sent-state]');
      message.hidden = !sentErrors.size && !sentPending.size && visible.length > 0;
      message.textContent = sentErrors.has('recipients') ? label('โหลดผู้ถืองานไม่สำเร็จ · โปรดโหลดหน้านี้ใหม่', 'Could not load current recipients · reload this page')
        : sentErrors.size ? label('โหลดสถานะเอกสารบางส่วนไม่สำเร็จ', 'Could not load some document statuses')
        : sentPending.size ? label('กำลังโหลดสถานะ…', 'Loading statuses…')
        : label('ไม่มีเอกสารในตัวกรองนี้', 'No documents match this filter');
      if (timeline.open && docs.has(openDocument)) void paintTimeline(docs.get(openDocument));
      else if (timeline.open) timeline.close();
    }

    host.querySelector('[data-sent-rows]').addEventListener('click', event => {
      const trigger = event.target.closest('button[data-timeline-open]');
      if (!trigger) return;
      openDocument = trigger.dataset.timelineOpen;
      const row = sentRows.get(openDocument);
      if (!row) return;
      timelineBody.innerHTML = `<p role="status">${label('กำลังโหลดเส้นทาง…', 'Loading timeline…')}</p>`;
      timeline.showModal();
      void paintTimeline(row);
    });
    timeline.addEventListener('close', () => {
      [...host.querySelectorAll('[data-timeline-open]')].find(button => button.dataset.timelineOpen === openDocument)?.focus();
      openDocument = '';
    });

    const tracks = new Map();
    async function loadTrack(row) {
      if (!row.subId || !row.code || tracks.has(row.key + row.step)) return;
      tracks.set(row.key + row.step, null);
      const [definition, snapshot] = await Promise.all([formDefinition(row.code), app.db.collection('submissions').doc(row.subId).get().catch(() => null)]);
      if (stop.signal.aborted || !definition || !snapshot?.exists) return;
      const route = app.recordRoute(definition, snapshot.data());
      tracks.set(row.key + row.step, route.map(item => ({step: item.step, pool: item.pool || '', name: app.L(definition.parties?.find(party => party.k === item.party)?.n) || item.pool || ''})));
      paint();
    }
    const trackOf = row => tracks.get(row.key + row.step);
    const positionOf = row => row.pool || trackOf(row)?.find(item => item.step === row.step)?.pool || '';
    function stepper(row) {
      const items = trackOf(row);
      if (!items || items.length < 2) return '';
      return `<ol class="home-steps" aria-label="${label('ขั้นตอนของเอกสาร', 'Document steps')}">${items.map((item, i) => {
        const stage = item.step < row.step ? 'done' : item.step === row.step ? 'now' : 'next';
        return `<li data-stage="${stage}"${stage === 'now' ? ' aria-current="step"' : ''}><i>${stage === 'done' ? '✓' : i + 1}</i><span>${esc(item.name)}</span></li>`;
      }).join('')}</ol>`;
    }
    let position = '';
    const meets = (row, id) => id === 'all' || (id === 'due' ? Boolean(row.due && row.due <= soon) : false) ||
      (id === 'qms' ? row.source === 'QMS' : id === 'sign' ? row.signature : row.kind === id);
    function paint() {
      if (stop.signal.aborted || app.user?.uid !== user.uid) return;
      // A returned memo and an open task pointing to it occupy only one row.
      const byRecord = new Map();
      for (const name of ['returned', 'pools', 'forms', 'qms', 'memos']) {
        for (const item of sections.get(name) || []) byRecord.set(item.key, item);
      }
      const all = [...byRecord.values()].sort((a, b) =>
        a.rank - b.rank || (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title, 'th'));
      for (const [id] of enabledTabs) {
        host.querySelector(`[data-inbox-filter="${id}"]`).setAttribute('aria-pressed', String(filter === id));
        const n=all.filter(item=>meets(item,id)).length;
        host.querySelector(`[data-inbox-count="${id}"]`).textContent=pending.size ? '…' : errors.size ? '?' : n;
        host.querySelector(`[data-inbox-filter="${id}"]`).classList.toggle('is-empty',id!=='all'&&n===0&&filter!==id);
      }
      const mine = item => !position || !item.code || app.poolHas([position], positionOf(item) || position);
      const rows = all.filter(item => meets(item, filter) && mine(item));
      for (const row of all.slice(0, 8)) void loadTrack(row);
      const ready = !pending.size && !errors.size;
      host.querySelector('[data-home-summary]').innerHTML = ready ? label('รวมทุกตำแหน่ง · มี ', 'All positions · ') + `<b>${all.length} ${label('เรื่อง', 'items')}</b> ` + label('ที่ต้องทำ', 'to do')
        : errors.size ? label('โหลดงานบางส่วนไม่สำเร็จ', 'Some work could not be loaded') : label('กำลังรวมงานของคุณ…', 'Collecting your work…');
      for (const cell of host.querySelectorAll('[data-home-stat]')) {
        const id = cell.dataset.homeStat, found = all.filter(item => id === 'review' ? ['review', 'sign', 'issue'].includes(item.kind) : meets(item, id));
        cell.querySelector('[data-stat-n]').textContent = pending.size ? '…' : errors.size ? '?' : found.length;
        cell.setAttribute('aria-pressed', String(filter === id));
        if (id === 'due') { const late = found.filter(item => item.due < date).length;
          cell.querySelector('[data-stat-note]').innerHTML = found.length ? `${label('ใกล้', 'Soon')} ${found.length - late} · <span${late ? ' class="late"' : ''}>${label('เกิน', 'Late')} ${late}</span>` : ready && !all.some(item => item.due) && all.length ? label('งานของคุณไม่มีวันกำหนด', 'No due dates set') : ''; }
      }
      const ackCount = all.filter(item => meets(item, 'ack')).length;
      const homeAckCount = host.querySelector('[data-home-ack-count]');
      homeAckCount.hidden = !ackCount;
      host.querySelector('[data-home-ack]').classList.toggle('is-empty',!ackCount);
      host.classList.toggle('no-waiting',!all.length&&!pending.size&&!errors.size&&filter==='all');
      homeAckCount.textContent = ackCount;
      host.querySelector('[data-inbox-selected]').textContent = rows.length ? rows.length + label(' รายการ', ' items') : '';
      host.querySelector('[data-inbox-rows]').innerHTML = rows.map(row => `
        <li class="inbox-row" data-inbox-item data-source="${row.source}">
          <div class="inbox-item-body">
            <div class="inbox-meta"><span class="inbox-source">${row.source}</span>
              ${row.state ? `<span class="inbox-task-state${row.signature ? ' is-signature' : ''}">${esc(row.state)}</span>` : ''}
              ${row.text ? `<span class="inbox-priority${row.rank < 2 ? ' is-urgent' : ''}">${esc(row.text)}</span>` : ''}
            </div>
            <h3>${esc(row.title)}</h3>
            <p>${(row.sender || names.has(row.senderUid)) ? `${esc(row.senderLabel)} <strong>${esc(row.sender || names.get(row.senderUid))}</strong>` : label('ยังไม่ระบุผู้ส่งงาน', 'Sender not recorded')}</p>
            ${row.details ? `<p>${esc(row.details)}</p>` : ''}
            ${row.note ? `<p class="inbox-note">${row.kind === 'returned' ? `<b>${label('ต้องแก้: ', 'To change: ')}</b>` : ''}${esc(row.note)}</p>` : ''}
            ${stepper(row)}
          </div>
          <a class="big ${row.kind === 'returned' || row.rank < 2 ? 'pri' : 'sec'}" href="${esc(row.href)}" aria-label="${esc(row.action + ' ' + row.title)}">${esc(row.action)} →</a>
        </li>`).join('');
      const message = host.querySelector('[data-inbox-state]');
      message.hidden = !errors.size && !warnings.size && rows.length > 0;
      message.textContent = errors.size || warnings.size ? [...errors.values(), ...warnings.values()].join(' · ') : pending.size
        ? label('กำลังโหลดรายการ…', 'Loading your work…')
        : label('ไม่มีงานในตัวกรองนี้', 'No work matches this filter');
      const more = host.querySelector('[data-inbox-more]');
      more.hidden = rows.length <= 3 || expanded;
      more.textContent = label('ดูงานที่เหลือ', 'Show remaining work') + ' (' + (rows.length - 3) + ')';
      host.classList.toggle('inbox-expanded', expanded);
      host.classList.toggle('inbox-filtered', filter !== 'all');
    }

    function watch(name, collection, where, read) {
      pending.add(name);
      listeners.push(app.db.collection(collection).where(where, '==', user.uid).onSnapshot(
        snapshot => {
          sections.set(name, snapshot.docs.map(read).filter(Boolean));
          pending.delete(name);
          errors.delete(name);
          paint();
        },
        () => {
          sections.delete(name);
          pending.delete(name);
          errors.set(name, name === 'distributions' ? label('โหลดเอกสารแจกจ่ายไม่สำเร็จ', 'Could not load distributions')
            : label('โหลดรายการ Forms ไม่สำเร็จ', 'Could not load Forms items'));
          paint();
        },
      ));
    }

    function watchRecipients() {
      if (!staff) return;
      const pendingForms = new Map();
      for (const name of ['submitted', 'onBehalf']) {
        for (const doc of sentSections.get(name) || []) {
          const row = outboundForm(doc);
          if (row?.active) pendingForms.set(doc.id, row.time);
        }
      }
      const ids = [...pendingForms].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => id).sort();
      const key = ids.join(',');
      if (key === recipientKey) return;
      recipientKey = key;
      stopRecipients?.();
      recipients.clear();
      watchedRecipientIds = new Set(ids);
      recipientSnapshotReady = false;
      if (!ids.length) { sentErrors.delete('recipients'); sentPending.delete('recipients'); return; }
      sentPending.add('recipients');

      stopRecipients = app.watchTasksOf(ids, snapshot => {
        if (stop.signal.aborted || key !== recipientKey) return;
        const next = new Map();
        const open = snapshot.docs.map(doc => doc.data()).filter(task => ['open', 'pool'].includes(task.state));
        open.sort((a, b) => (b.step || 0) - (a.step || 0) ||
          (a.state === b.state ? 0 : a.state === 'open' ? -1 : 1) || millis(b.createdAt) - millis(a.createdAt));
        for (const task of open) {
          const holder = task.assigneeName || names.get(task.assigneeUid) || (task.state === 'pool' ? task.pool : '');
          const taskKey = task.subId + ':' + (task.step || 2);
          if (holder && !next.has(taskKey)) next.set(taskKey, holder);
          if (holder && !next.has(task.subId)) next.set(task.subId, holder);
        }
        recipients.clear();
        for (const [id, holder] of next) recipients.set(id, holder);
        recipientSnapshotReady = true;
        sentPending.delete('recipients');
        sentErrors.delete('recipients');
        paintOutbox();
      }, () => {
        if (stop.signal.aborted || key !== recipientKey) return;
        recipientKey = null;
        recipients.clear();
        sentPending.delete('recipients');
        sentErrors.add('recipients');
        paintOutbox();
      });
    }

    function watchDocuments(name, collection, field) {
      listeners.push(app.db.collection(collection).where(field, '==', user.uid).onSnapshot(
        snapshot => {
          if (stop.signal.aborted) return;
          sentSections.set(name, snapshot.docs);
          sentPending.delete(name);
          sentErrors.delete(name);
          if (name === 'submitted') { sections.set('returned', snapshot.docs.map(readReturned).filter(Boolean)); pending.delete('returned'); errors.delete('returned'); paint(); }
          if (name === 'memos') {
            sections.set('memos', snapshot.docs.map(readMemo).filter(Boolean));
            pending.delete('memos');
            errors.delete('memos');
            paint();
          }
          if (name !== 'memos') watchRecipients();
          paintOutbox();
        },
        () => {
          if (stop.signal.aborted) return;
          sentSections.delete(name);
          sentPending.delete(name);
          sentErrors.add(name);
          if (name === 'submitted') { sections.delete('returned'); pending.delete('returned'); errors.set('returned', label('โหลดใบที่ส่งกลับให้แก้ไม่สำเร็จ', 'Could not load returned forms')); paint(); }
          if (name === 'memos') {
            sections.delete('memos');
            pending.delete('memos');
            errors.set('memos', label('โหลดงานที่ส่งกลับให้แก้ไม่สำเร็จ', 'Could not load returned memos'));
            paint();
          }
          if (name !== 'memos') watchRecipients();
          paintOutbox();
        },
      ));
    }

    function watchQms() {
      if (!supportsQms) return;
      pending.add('qms');
      listeners.push(app.db.collection('qmsTasks').where('open', 'array-contains', user.uid).onSnapshot(snapshot => {
        sections.set('qms', snapshot.docs.filter(doc => !doc.data().gone).map(readQms));
        pending.delete('qms');
        errors.delete('qms');
        paint();
      }, () => {
        sections.delete('qms');
        pending.delete('qms');
        errors.set('qms', label('โหลดงาน QMS ไม่สำเร็จ · ลองเปิดหน้านี้ใหม่', 'Could not load QMS tasks · reopen this page'));
        paint();
      }));
    }

    for (const button of host.querySelectorAll('[data-inbox-filter]')) {
      button.addEventListener('click', () => {
        filter = button.dataset.inboxFilter;
        const address = new URL(location.href);
        if (filter === 'all') address.searchParams.delete('work');
        else address.searchParams.set('work', filter);
        history.replaceState(history.state, '', address);
        expanded = false;
        paint();
      });
    }
    for (const cell of host.querySelectorAll('[data-home-stat]')) cell.addEventListener('click', () => {
      filter = filter === cell.dataset.homeStat ? 'all' : cell.dataset.homeStat;
      expanded = false;
      paint();
    });
    host.querySelector('[data-home-position]').addEventListener('change', event => { position = event.target.value; expanded = true; paint(); });
    const drafts = Object.keys(localStorage).filter(key => key.startsWith('d0507.draft.') && key.includes(user.uid)).length;
    const draftLink = host.querySelector('[data-home-drafts]');
    draftLink.hidden = !drafts; draftLink.textContent = label('ร่างในเครื่องนี้ ', 'Drafts on this device ') + drafts;
    host.querySelector('[data-inbox-more]').addEventListener('click', () => {
      expanded = true;
      paint();
      host.querySelector('.inbox-row:nth-child(4) a')?.focus();
    });

    for (const button of host.querySelectorAll('[data-sent-filter]')) {
      button.addEventListener('click', () => {
        sentFilter = button.dataset.sentFilter;
        paintOutbox();
      });
    }
    watchDocuments('submitted', 'submissions', 'submitterUid');
    watchDocuments('onBehalf', 'submissions', 'forUid');
    if (staff) {
      watch('forms', 'tasks', 'assigneeUid', readForms);
      watchDocuments('memos', 'memos', 'createdBy');
      void app.db.collection('publicDirectory').doc('instructors').get().then(doc => {
        if (stop.signal.aborted || app.user?.uid !== user.uid) return;
        const people = doc.data()?.list || [];
        for (const person of people) names.set(person.id, person.name);
        const directoryPerson = people.find(person => person.id === user.uid);
        const directoryPositions = directoryPerson?.recv;
        const recv = Array.isArray(directoryPositions) ? directoryPositions : [];
        const positions = Array.isArray(app.profile?.positions) ? app.profile.positions : [];
        if (!directoryPerson) {
          warnings.set('pool-positions', label('ไม่พบคุณในทะเบียนกองรอ · ติดต่อผู้ดูแลหากต้องรับงาน', 'Not listed in the claim queue directory · contact an administrator if you need to claim work'));
        } else if ([...new Set(positions)].sort().join('|') !== [...new Set(recv)].sort().join('|')) {
          warnings.set('pool-positions', label('ตำแหน่งในบัญชีกับทะเบียนกองรอไม่ตรงกัน · ติดต่อผู้ดูแล', 'Account positions differ from the claim queue directory · contact an administrator'));
        } else warnings.delete('pool-positions');
        listeners.push(app.watchPools(recv, snapshot => {
          if (stop.signal.aborted) return;
          sections.set('pools', snapshot.docs.map(item => readPool(item, recv)).filter(Boolean));
          pending.delete('pools');
          if (snapshot.refused?.some(Boolean)) errors.set('pools', label('โหลดกองรอรับงานไม่สำเร็จ: ', 'Could not load claim queue: ') + snapshot.refused.filter(Boolean).join(', '));
          else errors.delete('pools');
          paint();
        }, () => {
          if (stop.signal.aborted) return;
          sections.delete('pools'); pending.delete('pools');
          errors.set('pools', label('โหลดกองรอรับงานไม่สำเร็จ', 'Could not load claim queue'));
          paint();
        }));
        paint();
        paintOutbox();
      }).catch(() => {
        if (stop.signal.aborted) return;
        pending.delete('pools');
        errors.set('pools', label('โหลดสิทธิ์กองรอรับงานไม่สำเร็จ', 'Could not load claim queue permissions'));
        paint();
      });
    }
    watchQms();
    paint();
    paintOutbox();
    return [() => {
      stop.abort();
      listeners.forEach(unsubscribe => unsubscribe());
      stopRecipients?.();
      host.classList.remove('ws-unified', 'inbox-expanded', 'inbox-filtered');
    }];
  }

  window.D0507StartInbox = mount;
})();
