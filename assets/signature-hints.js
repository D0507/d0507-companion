(() => {
  function mark(state, lang) {
    const en = lang === 'en';
    const copy = {
      required: en ? 'Sign here' : 'ต้องเซ็นตรงนี้',
      ready: en ? 'Signature entered · pending submission' : 'ใส่ลายเซ็นแล้ว · รอส่ง',
      signed: en ? 'Signed' : 'ลงนามแล้ว',
    };
    return `<span class="ws-sign-hint" data-sign-state="${state}">${copy[state]}</span>`;
  }

  window.D0507SignatureHints = {
    form({required, readonly, value, lang}) {
      if (typeof value === 'string' && value.startsWith('data:image/')) return mark(readonly ? 'signed' : 'ready', lang);
      return required && !readonly ? mark('required', lang) : '';
    },
    memo(target, read, lang) {
      const update = () => {
        target.innerHTML = mark(read() ? 'ready' : 'required', lang);
      };
      update();
      return update;
    },
  };
})();

// Preview only. The stored image enters a form only after its owner chooses it.
(() => {
  const requests=new WeakMap();
  const belongsToParty=(fk,key)=>{
    const sections=fk.def.sections.filter(s=>s.party===fk.party);
    const keys=sections.flatMap(s=>(s.fields||[]).filter(f=>f.type==='sign').map(f=>f.k));
    if(!keys.includes(key))return false;
    if(keys.length===1)return true;
    // These sections contain a second person's handwriting as well.
    return ({BCK:'insSign',DAF:'mgrSign',PWR:'paxSign'})[fk.def.code]===key;
  };
  const accepted=new WeakMap();
  window.D0507SignatureHints.draft=(fk,values=fk.data)=>{
    const copy={...values};
    const used=accepted.get(fk.data);
    if(used&&copy[used.key]===used.png)delete copy[used.key];
    return copy;
  };
  window.D0507SignatureHints.offer=async function(cv,fk,rerender){
    const a=window.D0507, user=a.user,key=cv.dataset.sign;
    if(!user||!a.signedIn()||user.isAnonymous||a.profile?.active===false||!fk.party||fk.readonly||fk.data[key])return;
    const owner=user.uid;
    const current=()=>fk.isCurrent()&&cv.isConnected&&a.user?.uid===owner&&a.profile?.active!==false&&
      !fk.data[key]&&!fk.readonly&&(!fk.data.forUid||fk.data.forUid===owner||key!=='empSign');
    if(!current()||!belongsToParty(fk,key))return;
    let drawing=false;
    cv.addEventListener('pointerdown',()=>{drawing=true;},{once:true});
    const ref=a.db.collection('signatures').doc(owner);
    function load(){
      return ref.get({source:'server'}).then(s=>{
        const png=s.data()?.png;
        return /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(png||'')?png:null;
      });
    }
    if(!requests.has(fk))requests.set(fk,load().catch(()=>null));
    const png=await requests.get(fk);
    if(!current()||drawing)return;
    const area=document.createElement('div');
    area.className='my-signature';
    const label=(th,en)=>fk.lang==='en'?en:th;
    if(!png){
      const link=document.createElement('a');
      link.href='/d0507-companion/account/#signature';link.target='_blank';link.rel='noopener';
      link.textContent=label('ตั้งค่าลายเซ็นของฉัน ↗','Set up my signature ↗');
      area.append(link);
    }else{
      const img=new Image();
      img.alt=label('ตัวอย่างลายเซ็นของฉัน','My signature preview');img.src=png;
      const use=document.createElement('button');
      use.className='fb';use.type='button';use.dataset.useSignature=key;
      use.textContent=label('ใช้ลายเซ็นของฉัน','Use my signature');
      use.onclick=async()=>{
        if(!current()||drawing)return;
        use.disabled=true;
        try{
          const fresh=await load();
          if(!current()||drawing)return;
          if(!fresh||fresh!==png){
            requests.delete(fk);rerender();return;
          }
          accepted.set(fk.data,{key,png:fresh});
          fk.set(key,fresh);
          if(cv.isConnected)rerender();
        }catch{
          use.textContent=label('โหลดไม่ได้ · ลองใหม่','Retry loading');use.disabled=false;
        }
      };
      const note=document.createElement('span');
      note.textContent=label('หรือเซ็นใหม่ด้านล่าง','or draw below');
      area.append(img,use,note);
    }
    cv.before(area);
    cv.addEventListener('pointerdown',()=>{area.hidden=true;},{once:true});
  };
})();
