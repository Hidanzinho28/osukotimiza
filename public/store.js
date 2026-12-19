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
  if($('#rate')){
    async function ratings(){
      const el=$('.feedback-body');
      try{
        const {reviews}=await api('reviews');
        el.replaceChildren();
        if(!reviews.length){el.textContent='Já usou o OSUK Tune? Seja a primeira pessoa a avaliar o aplicativo.';return;}
        const format = value => value.toFixed(1).replace('.', ',');
        const average = items => items.reduce((sum,item) => sum + item.stars,0) / items.length;
        const mean = average(reviews);
        const summary = document.createElement('div');
        summary.className = 'tune-mean';
        const score = document.createElement('strong');
        score.textContent = format(mean);
        const stars = document.createElement('span');
        stars.textContent = '★★★★★';
        stars.setAttribute('aria-hidden','true');
        stars.style.setProperty('--fill',mean * 20 + '%');
        const total = document.createElement('span');
        total.textContent = reviews.length === 1 ? '1 avaliação' : reviews.length + ' avaliações';
        summary.append(score,stars,total);
        summary.setAttribute('aria-label','Média de ' + format(mean) + ' de 5 estrelas em ' + total.textContent);
        summary.setAttribute('role','img');
        const topics = document.createElement('dl');
        topics.className = 'tune-topics';
        for (const topic of new Set(reviews.map(item => item.topic))) {
          const group = reviews.filter(item => item.topic === topic);
          const value = average(group);
          const row = document.createElement('div');
          const title = document.createElement('dt'), number = document.createElement('dd');
          title.textContent = topic;
          number.textContent = format(value) + ' / 5';
          row.style.setProperty('--score',value * 20 + '%');
          row.append(title,number); topics.append(row);
        }
        el.append(summary,topics);
      }catch{el.textContent='As avaliações estão temporariamente indisponíveis.';}
    }
    ratings();
    $('#rate').onclick=async()=>{
      try{
        if(!(await api('me')).email){location.href='conta.html?avaliar=1';return;}
        $('#rating').showModal();
      }catch(e){$('.feedback-body').textContent=e.message;}
    };
    if(params.has('avaliar'))$('#rate').click();
    $('#rating-form').onsubmit=async e=>{
      e.preventDefault();const form=e.currentTarget;
      try{await api('rate',{stars:Number(form.elements.stars.value),topic:form.elements.topic.value});$('#rating').close();await ratings();}
      catch(error){form.querySelector('[role=status]').textContent=error.message;}
    };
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
  const form=$('#credentials'),swap=$('.auth-swap button'),note=$('#library [role=status]');
  let mode,offset=0;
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
  const states={pending:'Aguardando Pix',approved:'Pagamento aprovado',refunded:'Reembolsado',cancelled:'Cancelado',rejected:'Indisponível',unavailable:'Não foi possível consultar'};
  async function list(append=false){
    $('#more').hidden=true;
    if(!append){offset=0;$('#owned').replaceChildren();}
    $('#reload').disabled=true;
    try{
      const result=await api('library',{offset});
      for(const row of result.orders){
        const card=document.createElement('article'),title=document.createElement('b'),label=document.createElement('p');
        title.textContent=titles[row.pack];label.textContent=new Date(row.date).toLocaleDateString('pt-BR')+' · '+states[row.status];
        card.append(title,label);
        if(row.status==='approved'){
          const go=document.createElement('button');go.className='button';go.textContent='Acessar pack →';
          go.onclick=async()=>{
            go.disabled=true;
            try{const r=await api('access',{id:row.id});location.href='entrega.html?pack='+r.pack+'#acesso='+r.accessToken;}
            catch(e){label.textContent=e.message;go.disabled=false;}
          };card.append(go);
        }
        $('#owned').append(card);
      }
      offset+=result.orders.length;
      if(!offset)$('#owned').textContent='Nenhum pedido vinculado por enquanto.';
      $('#more').hidden=!result.more;
    }catch(e){note.textContent=e.message;}finally{$('#reload').disabled=false;}
  }
  async function signed(email){
    $('#account-loading').hidden=true;$('#auth').hidden=!!email;
    if(!email)return;
    form.reset();
    if(params.has('avaliar')){location.replace('index.html?avaliar=1#avaliacoes-tune');return;}
    $('#library').hidden=false;$('#member-address').textContent=email;
    $('.member-art ol').hidden=true;
    $('.member-art h1').textContent='Sua biblioteca';
    $('.member-art p:last-of-type').textContent='Abra um pedido aprovado para encontrar os arquivos e o vídeo de instalação no chat.';
    let receipt;
    try{receipt=sessionStorage.getItem('osuk-delivery-access');}catch{}
    if(pack&&!params.has('salvar')){$('#continue').textContent='Continuar com '+titles[pack]+' →';$('#continue').href='pagamento.html?pack='+pack;}
    if(receipt?.startsWith('osukt1_')){
      $('#save').hidden=false;
      $('#save').onclick=async()=>{
        try{await api('save',{},receipt);note.textContent='Pedido vinculado.';$('#save').hidden=true;await list();}
        catch(e){note.textContent=e.message;}
      };
      if(params.has('salvar'))return $('#save').onclick().then(()=>{if(!$('#save').hidden)return list();});
    }
    await list();
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    const btn=$('#credentials .button'),msg=$('#auth [role=status]');
    if(mode==='register'&&form.elements.password.value!==form.elements.confirm.value){msg.textContent='As senhas não coincidem.';return;}
    btn.disabled=true;msg.textContent='Aguarde…';
    try{const {email}=await api(mode,{email:form.elements.email.value,password:form.elements.password.value});await signed(email);}
    catch(e){msg.textContent=e.message;}finally{btn.disabled=false;}
  };
  $('#reload').onclick=()=>list();$('#more').onclick=()=>list(true);
  $('#logout').onclick=async()=>{
    try{
      await api('logout');
      try{for(const key of Object.keys(sessionStorage))if(/^osuk-(delivery-access|previous-purchase-accesses|pix-attempt-)/.test(key))sessionStorage.removeItem(key);}catch{}
      location.replace('conta.html?entrar=1');
    }catch(e){note.textContent=e.message;}
  };
  api('me').then(r=>signed(r.email)).catch(e=>{$('#account-loading').textContent=e.message;$('#auth').hidden=false;});
})();
