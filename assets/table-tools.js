(() => {
  const state=new Map();
  window.stagePages=(id, selector, options={})=>{
    const root=document.getElementById(id);
    const previous=state.get(id);
    const page=previous?.filter===options.filter && previous ? previous :
      {filter:options.filter, offset:0, limit:matchMedia('(max-width:760px)').matches?5:10, query:''};
    state.set(id,page);
    document.querySelector('[data-pager="'+id+'"]')?.remove();
    root.querySelectorAll('.stage-paged-out').forEach(el=>el.classList.remove('stage-paged-out'));
    const rows=[...root.querySelectorAll(selector)];
    if(options.pair)for(const row of rows){
      if(row.querySelector('.pay-toggle'))continue;
      const toggle=document.createElement('button');
      toggle.type='button';
      toggle.className='fb pay-toggle';
      toggle.textContent='ดูอัตรา';
      toggle.setAttribute('aria-expanded','false');
      toggle.onclick=()=>{
        const open=row.classList.toggle('pay-open');
        toggle.textContent=open?'ย่อ':'ดูอัตรา';
        toggle.setAttribute('aria-expanded',String(open));
      };
      row.cells[0].append(toggle);
    }
    if(!rows.length)return;
    const bar=document.createElement('div');
    bar.className='stage-pager';
    bar.dataset.pager=id;
    bar.innerHTML=`${options.search?'<input type="search">':''}<span role="status"></span>
      <select aria-label="จำนวนรายการต่อหน้า">${[5,10,25,50].map(n=>`<option value="${n}">${n} / หน้า</option>`).join('')}</select>
      <button type="button" class="fb" aria-label="หน้าก่อนหน้า">‹</button>
      <button type="button" class="fb" aria-label="หน้าถัดไป">›</button>`;
    (options.pair?root.querySelector('.twrap'):root).before(bar);
    const input=bar.querySelector('input'), size=bar.querySelector('select'), count=bar.querySelector('span');
    const [prev,next]=bar.querySelectorAll('button');
    function paint(){
      const hits=rows.filter(row=>!page.query||(options.text?row.querySelector(options.text):row).textContent.toLowerCase().includes(page.query));
      if(page.offset>=hits.length)page.offset=Math.max(0,Math.floor((hits.length-1)/page.limit)*page.limit);
      const visible=new Set(hits.slice(page.offset,page.offset+page.limit));
      rows.forEach(row=>{
        row.classList.toggle('stage-paged-out',!visible.has(row));
        if(options.pair)row.nextElementSibling.classList.toggle('stage-paged-out',!visible.has(row));
      });
      count.textContent=hits.length?`${page.offset+1}–${page.offset+visible.size} จาก ${hits.length}`:'ไม่พบรายการ';
      prev.disabled=!page.offset;
      next.disabled=page.offset+page.limit>=hits.length;
      size.value=String(page.limit);
      bar.hidden=rows.length<=5 && !page.query;
      if(id==='lnTpl')root.querySelectorAll('.sh').forEach(head=>head.hidden=true);
    }
    if(input){
      input.placeholder=options.search;
      input.setAttribute('aria-label',options.search);
      input.value=page.query;
      input.oninput=()=>{page.query=input.value.trim().toLowerCase();page.offset=0;paint();};
    }
    size.onchange=()=>{page.limit=Number(size.value);page.offset=0;paint();};
    prev.onclick=()=>{page.offset-=page.limit;paint();};
    next.onclick=()=>{page.offset+=page.limit;paint();};
    if(options.sort) {
      const headers=[...root.querySelectorAll('table.subs thead th')];
      const collator=new Intl.Collator('th',{numeric:true});
      const original=new Map(rows.map((r,i)=>[r,i]));
      function sort(){
        const i=page.sort;
        if(i===undefined)return;
        headers.forEach(th=>th.removeAttribute('aria-sort'));
        headers[i].setAttribute('aria-sort',page.desc?'descending':'ascending');
        rows.sort((a,b)=>(page.desc?-1:1)*(i===0?original.get(b)-original.get(a):collator.compare(a.cells[i].textContent.trim(),b.cells[i].textContent.trim())));
        root.querySelector('table.subs tbody').append(...rows);
      }
      headers.slice(0,6).forEach((th,i)=>{
        const b=document.createElement('button');
        b.type='button';b.textContent=th.textContent;b.className='stage-sort';
        b.onclick=()=>{page.desc=page.sort===i?!page.desc:i===0;page.sort=i;page.offset=0;sort();paint();};
        th.replaceChildren(b);
      });
      sort();
    }
    paint();
  };
})();
