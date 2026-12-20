(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  const params=new URLSearchParams(location.search);
  const id=params.get('pack'),pack=['ultra','valorant','completo'].includes(id)?id:null;
  const titles={ultra:'Ultra Pack',valorant:'Valorant Booster',completo:'Pack Completo'};
  const authLink=pack?'conta.html?pack='+pack:'conta.html';
  window.addEventListener('pageshow',e=>{if(e.persisted&&($('#auth')||$('#account-checkout')||$('#delivery-thread')))location.reload();});
  if(document.body.classList.contains('index-page')){
    const hash=location.hash;
    if(/^#(packs|diagnostico|pack-ultra|pack-completo|pack-valorant|comparar-packs)$/.test(hash))location.replace('precos.html'+hash);
    if(/^#(faq|seguranca|osuk|como-funciona)$/.test(hash))location.replace('como-funciona.html'+hash);
  }
  function controller(el,step){
    let start;
    el.addEventListener('touchstart',e=>{start=e.touches[0];},{passive:true});
    el.addEventListener('touchend',e=>{
      if(!start)return;
      const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY;
      start=null;
      if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.5)step(dx<0?1:-1);
    });
    el.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();step(e.key==='ArrowRight'?1:-1);
    });
  }
  function pager(box,step){
    box.firstElementChild.onclick=()=>step(-1);
    box.lastElementChild.onclick=()=>step(1);
  }
  if($('.tour')){
    const slides=[['Painel de desempenho','Confira a pontuação do PC e as áreas que merecem atenção.'],['Perfil do sistema','Compare jogos, rede e hardware para decidir onde começar.'],['Monitoramento ao vivo','Veja o uso de CPU e memória enquanto testa os ajustes.']];
    let view=0;
    function show(dir){
      view=(view+dir+3)%3;$('.tour').dataset.view=view;
      $('.tour-bottom b').textContent=slides[view][0];$('.tour-bottom p').textContent=slides[view][1];
      $('.pager span').textContent=(view+1)+' / 3';
    }
    pager($('.pager'),show);controller($('.tour'),show);
  }
  if($('.guide-stage')){
    const stage=$('.guide-stage'),steps=[...document.querySelectorAll('[data-stage]')];
    const bar=document.createElement('div');bar.className='step-arrows';
    bar.innerHTML='<button aria-label="Etapa anterior">←</button><span>1 / 3</span><button aria-label="Próxima etapa">→</button>';
    stage.append(bar);

    const observer=new MutationObserver(()=>{bar.children[1].textContent=(steps.findIndex(x=>x.getAttribute('aria-pressed')==='true')+1)+' / 3';});
    observer.observe($('.guide-steps'),{attributes:true,subtree:true,attributeFilter:['aria-pressed']});
    const move=d=>steps[(steps.findIndex(x=>x.getAttribute('aria-pressed')==='true')+d+3)%3].click();
    pager(bar,move);controller(stage,move);
  }
  document.querySelectorAll('.float-panel').forEach(d=>{
    d.querySelector('.exit').onclick=()=>d.close();
    d.addEventListener('click',e=>{if(e.target===d&&!d.matches(':hover'))d.close();});
  });
  document.querySelectorAll('.peek').forEach(b=>b.onclick=()=>{
    const card=b.closest('.pack'),panel=$('#pack-preview');
    $('#preview-title').textContent=card.querySelector('h3').textContent;
    panel.querySelector('.blurb').textContent=card.querySelector('h3+p').textContent+' '+card.querySelector('h4').textContent+'.';
    panel.querySelector('.preview-price').textContent='R$ '+card.querySelector('.price strong').textContent;
    panel.querySelector('a').href=card.querySelector('.pack-link').href;
    panel.showModal();
  });
  async function api(action,fields={},receipt){
    const headers={'Content-Type':'application/json'};
    if(receipt)headers.Authorization='Bearer '+receipt;
    let response,data;
    try{
      response=await fetch('/api/account',{method:'POST',headers,credentials:'same-origin',cache:'no-store',body:JSON.stringify({action,...fields}),signal:AbortSignal.timeout(24000)});
      data=await response.json();
    }catch{throw Error('Falha na conexão. Atualize a página e tente novamente.');}
    if(!response.ok)throw Error(data.error||'Tente novamente em instantes.');
    return data;
  }
  if($('#account-checkout')){
    const link=$('#account-checkout');
    link.href=authLink;
    api('me').then(({email})=>{
      if(!email)return;
      link.textContent='Minha conta';
      link.nextElementSibling.textContent='Use '+email+' nos dois campos para guardar este pedido.';
      if(!$('#buyer-email').value)$('#buyer-email').value=email;
    }).catch(()=>{});
    const access=$('#access-pack');
    if(access&&!params.has('preview')){
      const save=document.createElement('a');save.className='text-link';save.href=authLink+'&salvar=1';save.textContent='Salvar em Meus packs →';
      access.after(save);
      const sync=()=>{save.hidden=access.hidden;};sync();
      new MutationObserver(sync).observe(access,{attributes:true,attributeFilter:['hidden']});
    }
  }
  if(!$('#auth'))return;
  const form=$('#credentials'),swap=$('.auth-swap button');
  let mode;
  function setMode(login){
    mode=login?'login':'register';
    const heading=login?'Entrar':'Criar conta';
    $('#auth h2').textContent=heading;$('#credentials .button').textContent=heading;
    $('.auth-swap span').textContent=login?'Ainda não tem conta?':'Já tem conta?';
    swap.textContent=login?'Criar conta':'Entrar';
    $('.member-intro').textContent=login?'Entre para acessar seus packs e tutoriais.':'Cadastre-se na loja de packs da OSUK.';
    $('.member-art li').textContent=login?'Entre na sua conta':'Crie sua conta';
    form.elements.password.type='password';
    $('#reveal-secret').setAttribute('aria-pressed','false');
    $('#reveal-secret').setAttribute('aria-label','Mostrar senha');
    form.elements.confirm.disabled=login;form.elements.confirm.parentElement.hidden=login;
    form.elements.password.autocomplete=login?'current-password':'new-password';
    $('#auth [role=status]').textContent='';
  }
  swap.onclick=()=>{
    if($('#credentials .button').disabled)return;
    form.elements.password.value=form.elements.confirm.value='';
    setMode(mode!=='login');
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      $('#auth').animate([{opacity:.35,transform:'perspective(900px) rotateY(-14deg) translateX(8px)'},{opacity:1,transform:'none'}],{duration:380,easing:'cubic-bezier(.2,.8,.2,1)'});
    }
    if($('#auth').getBoundingClientRect().top<84)$('#auth').scrollIntoView({block:'center',behavior:'instant'});
    form.elements.email.focus({preventScroll:true});
  };
  $('#reveal-secret').onclick=e=>{
    const el=form.elements.password,show=el.type==='password';
    el.type=show?'text':'password';
    e.currentTarget.setAttribute('aria-pressed',String(show));
    e.currentTarget.setAttribute('aria-label',show?'Ocultar senha':'Mostrar senha');
  };
  setMode(params.has('entrar'));
  async function signed(email){
    $('#account-loading').hidden=true;
    $('#auth').hidden=!!email;
    if(!email)return;
    form.reset();
    $('.member-wrap').hidden=true;
    $('#library').hidden=false;
    await window.osukDashboard({email,params,api,pack,titles});
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const btn=$('#credentials .button'),msg=$('#auth [role=status]');
    if(mode==='register'&&form.elements.password.value!==form.elements.confirm.value){msg.textContent='As senhas não coincidem.';return;}
    btn.disabled=true;msg.textContent='Aguarde…';
    try{const {email}=await api(mode,{email:form.elements.email.value,password:form.elements.password.value});await signed(email);}
    catch(e){msg.textContent=e.message;}finally{btn.disabled=false;}
  };
  api('me').then(r=>signed(r.email)).catch(e=>{$('#account-loading').textContent=e.message;$('#auth').hidden=false;});
})();
