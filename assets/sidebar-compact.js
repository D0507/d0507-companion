(() => {
  const KEY='d0507.staging.sidebar.hidden';
  const wide=matchMedia('(min-width:761px)');
  const side=document.getElementById('workspace-side');
  const top=document.querySelector('.topbar.ws-top');
  if(!side||!top)return;
  const button=document.createElement('button');
  button.type='button';button.className='ws-sidebar-toggle';button.setAttribute('aria-controls','workspace-side');
  button.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg><span class="sr-only"></span>';
  top.insertBefore(button,top.querySelector('.ws-brand'));
  let hidden=false;
  try{hidden=localStorage.getItem(KEY)==='1';}catch{}
  function render(){
    const collapsed=wide.matches&&hidden;
    document.body.classList.toggle('ws-sidebar-collapsed',collapsed);
    side.inert=collapsed;
    button.setAttribute('aria-expanded',String(!collapsed));
    button.setAttribute('aria-label',collapsed?'แสดงเมนูด้านข้าง':'ซ่อนเมนูด้านข้าง');
    button.title=button.getAttribute('aria-label');
    button.querySelector('span').textContent=button.title;
  }
  button.onclick=()=>{document.body.classList.add('ws-sidebar-motion');hidden=!hidden;try{localStorage.setItem(KEY,hidden?'1':'0');}catch{}render();};
  wide.addEventListener('change',render);
  render();
})();
