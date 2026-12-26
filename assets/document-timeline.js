(() => {
  const step = (stage, title, person, at) => ({stage, title, person, at});

  function form(record, holder, route, label, partyName) {
    const chain = record.chain || [];
    const steps = [step('done', label('ส่งฟอร์ม', 'Submitted'), record.submitterName, record.submittedAt)];
    for (const event of chain) {
      if (event.action === 'delegate') {
        steps.push(step('done', label('มอบหมายต่อ', 'Reassigned'),
          [event.byName, event.toName].filter(Boolean).join(' → '), event.at));
      } else if (event.action === 'approve') {
        steps.push(step('done', record.formCode === 'APF' ? label('แจ้งผลแล้ว', 'Outcome reported') : label('อนุมัติแล้ว', 'Approved'), event.byName, event.at));
      } else if (event.action === 'return') {
        steps.push(step('done', label('ส่งกลับให้แก้', 'Returned for revision'), event.byName, event.at));
      } else if (event.action === 'resubmit') {
        steps.push(step('done', label('แก้ไขและส่งใหม่', 'Revised and resubmitted'), event.byName, event.at));
      }
    }

    if (record.status === 'returned') {
      steps.push(step('current', label('แก้ไขใบเดิม', 'Revise this record'), record.submitterName));
      steps.push(step('next', label('ส่งใหม่เพื่อตรวจ', 'Resubmit for review'), ''));
      return {steps, note: record.returnNote, revised: true};
    }
    if (record.status === 'rejected') {
      const rejected = chain.findLast(event => event.action === 'reject');
      steps.push(step('stopped', label('ไม่อนุมัติ · ปิดเรื่อง', 'Rejected · Closed'),
        rejected?.byName || record.closedBy, rejected?.at || record.closedAt));
      return {steps, note: rejected?.note};
    }
    if (record.status === 'complete') {
      if (record.adminAction === 'close') {
        steps.push(step('stopped', label('ปิดเชิงธุรการ', 'Administratively closed'), record.closedBy, record.closedAt));
      }
      return {steps};
    }

    const current = record.step || 2;
    const review = label('ตรวจ / อนุมัติ', 'Review / approve');
    const active = route.find(item => item.step === current);
    steps.push(step('current', partyName(active) || review, holder || active?.pool));
    for (const next of route.filter(item => item.step > current)) {
      steps.push(step('next', partyName(next) || review, next.pool));
    }
    return {steps};
  }

  function memo(record, label) {
    const chain = record.chain || [];
    const last = (...actions) => chain.findLast(event => actions.includes(event.action));
    const returned = last('return');
    const uploaded = record.mode === 'upload';
    const status = record.status;
    const stopped = ['declined', 'cancelled', 'superseded', 'expired', 'recorded'].includes(status);
    const proposer = record.signers?.proposer;
    const endorser = record.signers?.endorser;
    const steps = [step('done', label('จัดทำและส่ง', 'Prepared and sent'), record.createdByName,
      chain.find(event => ['submit', 'resubmit'].includes(event.action))?.at || record.createdAt)];
    for (const event of chain) {
      if (event.action === 'return') steps.push(step('done', label('ส่งกลับให้แก้', 'Returned for revision'), event.byName, event.at));
      if (event.action === 'resubmit') steps.push(step('done', label('แก้ไขและส่งใหม่', 'Revised and resubmitted'), event.byName, event.at));
    }
    if (status === 'returned') {
      steps.push(step('current', label('แก้ไขเอกสาร', 'Revise document'), record.createdByName));
      steps.push(step('next', label('ส่งใหม่เพื่อลงนาม', 'Resubmit for signature'), uploaded ? record.usigners?.[0]?.name : proposer?.name));
      return {steps, note: record.returnNote || returned?.note, revised: true};
    }

    function add(title, person, done, current, at) {
      if (done || !stopped) steps.push(step(done ? 'done' : current ? 'current' : 'next', title, person, at));
    }

    if (uploaded) {
      (record.usigners || []).forEach((signer, index) => {
        const signature = record.usigs?.[index];
        add(signer.role || label('ลงนาม', 'Sign'), signer.name, Boolean(signature),
          status === 'routing' && index === (record.cur || 0), signature?.at);
      });
    } else if (status !== 'recorded') {
      const signed = last('propose');
      add(label('ลงนามเสนอ', 'Proposer signature'), signed?.byName || proposer?.name,
        Boolean(record.proposerSig || signed), status === 'submitted', signed?.at);
      if (record.board) {
        for (const director of record.directors || []) {
          const signature = record.dsigs?.[director.uid];
          const paper = director.mode === 'paper';
          if (paper && !signature) continue;
          add(label('กรรมการลงนาม', 'Director signature'), director.name, Boolean(signature), status === 'proposed', signature?.at);
        }
      } else {
        const signedOff = last('endorse');
        add(label('รับทราบ / สั่งการ', 'Endorsement'), signedOff?.byName || endorser?.name,
          Boolean(record.endorsement && status !== 'declined'), status === 'proposed', signedOff?.at);
      }
    }
    if (record.dateLater || record.numbering === 'later') {
      const issued = last('issuelater');
      add(label('ออกเลขและลงวันที่', 'Issue and date'), issued?.byName || record.createdByName,
        Boolean(record.issuedAt && record.number), status === 'signed', issued?.at);
    }
    if (record.board && record.acm?.uid) {
      add(label('ACM รับทราบ', 'ACM acknowledgment'), record.acmAck?.name || record.acm.name || 'ACM',
        Boolean(record.acmAck), status === 'issued', record.acmAck?.at);
    }
    if (stopped) {
      const outcome = last('endorse', 'udecline', 'cancel', 'record');
      return {steps, outcome: true, note: status === 'declined' ? outcome?.note : record.cancelNote,
        outcomeBy: outcome?.byName || record.cancelledBy, outcomeAt: outcome?.at};
    }
    return {steps, issued: status === 'issued' && !steps.some(item => item.stage === 'current')};
  }

  window.D0507DocumentTimeline = {form, memo};
})();
