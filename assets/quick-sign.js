/* แตะครั้งเดียวแล้วลงนาม — ใช้ลายเซ็นที่เจ้าของบันทึกไว้ (signatures/<uid> อ่านเขียนได้เฉพาะเจ้าของ) ยังไม่มีก็ให้เซ็นครั้งแรกแล้วเก็บไว้
   ทุกครั้งต้องเป็นเจ้าของบัญชีกดเอง ไม่มีทางลงนามแทนกัน */
(() => {
  const L = (th, en) => window.D0507.lang === 'en' ? en : th, PNG = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;
  const mine = () => { const a = window.D0507; if (!a.user || a.user.isAnonymous) throw Error('auth'); return a.db.collection('signatures').doc(a.user.uid); };
  async function saved() { const uid = window.D0507.user?.uid, s = await mine().get({source: 'server'}), png = s.data()?.png; return window.D0507.user?.uid === uid && PNG.test(png || '') ? png : null; }

  /* เซ็นครั้งแรก → Promise<png | null> */
  function draw(why) {
    return new Promise(done => {
      const uid = window.D0507.user?.uid, d = document.createElement('dialog'); d.className = 'qs'; d.setAttribute('aria-labelledby', 'qs-t');
      d.innerHTML = `<h3 id="qs-t"></h3><p></p><canvas aria-label="${L('ช่องลายเซ็น', 'Signature area')}"></canvas>
        <label><input type="checkbox" checked> ${L('บันทึกลายเซ็นนี้ไว้ ครั้งหน้ากดปุ่มเดียวจบ', 'Save this signature. Next time one tap is enough')}</label><p class="qs-e" role="alert"></p>
        <div><button type="button" class="big sec" data-x>${L('ยกเลิก', 'Cancel')}</button><button type="button" class="big sec" data-c>${L('ล้าง', 'Clear')}</button><button type="button" class="big pri off" data-ok disabled>${L('ใช้ลายเซ็นนี้', 'Use this signature')}</button></div>`;
      d.querySelector('h3').textContent = L('เซ็นชื่อของคุณ', 'Sign here'); d.querySelector('p').textContent = why || '';
      document.body.append(d); d.showModal();
      const cv = d.querySelector('canvas'), r = cv.getBoundingClientRect(), k = Math.max(2, window.devicePixelRatio || 1), g = cv.getContext('2d'), ok = d.querySelector('[data-ok]');
      cv.width = r.width * k; cv.height = r.height * k; g.scale(k, k); Object.assign(g, {lineWidth: 2.2, lineCap: 'round', lineJoin: 'round', strokeStyle: '#0D1B2A'});
      let on = false, len = 0, last;
      const at = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; }, able = v => { ok.disabled = !v; ok.classList.toggle('off', !v); };
      cv.onpointerdown = e => { e.preventDefault(); on = true; cv.setPointerCapture(e.pointerId); last = at(e); g.beginPath(); g.moveTo(...last); };
      cv.onpointermove = e => { if (!on) return; const p = at(e); len += Math.hypot(p[0] - last[0], p[1] - last[1]); last = p; g.lineTo(...p); g.stroke(); if (len > 30) able(true); };
      cv.onpointerup = cv.onpointercancel = () => { on = false; };
      const end = v => { if (d.open) d.close(); d.remove(); done(v); };
      d.oncancel = e => { e.preventDefault(); end(null); }; d.querySelector('[data-x]').onclick = () => end(null);
      d.querySelector('[data-c]').onclick = () => { g.clearRect(0, 0, r.width, r.height); len = 0; able(false); };
      ok.onclick = async () => {
        able(false); const png = cv.toDataURL('image/png');
        if (window.D0507.user?.uid !== uid) return end(null);
        if (d.querySelector('input').checked) try { await mine().set({png, name: window.D0507.myName() || '', updatedAt: firebase.firestore.FieldValue.serverTimestamp()}); }
          catch (e) { console.warn('[quick-sign] save', e.code || e.message); window.D0507Quick.unsaved = true; }   // เก็บไม่ได้ก็ยังลงนามใบนี้ได้
        end(png);
      };
    });
  }
  async function get(why) { let png = null; try { png = await saved(); } catch (e) { console.warn('[quick-sign] read', e.code || e.message); } return png || draw(why); }

  /* แตะพลาดบนโทรศัพท์แก้ไม่ได้หลังลงนาม — หน่วงให้ยกเลิกก่อนบันทึกจริง */
  function hold(text, ms = 4000) {
    return new Promise(done => {
      const b = document.createElement('div'), end = Date.now() + ms; b.className = 'qs-hold'; b.setAttribute('role', 'status');
      b.innerHTML = '<span></span><button type="button" class="big sec"></button>'; b.querySelector('button').textContent = L('ยกเลิก', 'Cancel'); document.body.append(b);
      const finish = v => { clearInterval(t); removeEventListener('pagehide', stop); b.remove(); done(v); }, stop = () => finish(false);
      const tick = () => { const n = Math.ceil((end - Date.now()) / 1000); if (n <= 0) return finish(true); b.querySelector('span').textContent = text + ' · ' + n; }, t = setInterval(tick, 200); tick();
      b.querySelector('button').onclick = stop; addEventListener('pagehide', stop);
    });
  }
  window.D0507Quick = {get, hold, phone: () => matchMedia('(max-width:760px)').matches};
})();
