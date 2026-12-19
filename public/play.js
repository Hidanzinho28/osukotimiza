(() => {
  'use strict';
  const tech=document.querySelector('.play-tech');
  if (tech && 'IntersectionObserver' in window) {
    new IntersectionObserver(([entry])=>tech.classList.toggle('in-view',entry.isIntersecting)).observe(tech);
  }
  const panel=document.querySelector('.play-games');
  if (!panel) return;
  const deck=panel.querySelector('.play-deck');
  const games=[...deck.querySelectorAll('button')];
  const [prev,next]=panel.querySelectorAll('.play-tools button');
  const fields=[...panel.querySelectorAll('input')];
  const message=panel.querySelector('small'), delta=panel.querySelector('output');
  const values=games.map(()=>['100','124']);
  const percent=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1,signDisplay:'exceptZero'});
  let current=0, touch;
  function compare() {
    const numbers=fields.map(field=>{
      const raw=field.value.trim().replace(',','.');
      const n=Number(raw);
      const valid=/^\d+(?:\.\d{1,2})?$/.test(raw)&&n>=1&&n<=9999;
      field.setAttribute('aria-invalid',String(!valid));
      return valid?n:0;
    });
    const [a,b]=numbers;
    const valid=a&&b;
    delta.value=valid?percent.format(100*(b-a)/a)+'%':'—';
    delta.toggleAttribute('data-drop',valid&&b<a);
    fields.forEach((field,i)=>field.parentElement.style.setProperty('--bar',valid?numbers[i]/Math.max(a,b):0));
    message.textContent=!valid?'Use valores de 1 a 9.999 FPS com até duas casas decimais.':
      values[current].edited?'Comparação com os valores inseridos.':'Exemplo editável. Substitua pelos seus FPS.';
  }
  function select(index) {
    current=(index+games.length)%games.length;
    games.forEach((game,i)=>{
      const slot=(i-current+games.length)%games.length;
      game.dataset.slot=slot>games.length/2?slot-games.length:slot;
      game.tabIndex=i===current?0:-1;
      game.setAttribute('aria-pressed',String(i===current));
    });
    panel.querySelector('h3').textContent=games[current].textContent;
    panel.querySelector('.play-tip').textContent=games[current].dataset.tip;
    fields.forEach((field,i)=>field.value=values[current][i]);
    compare();
  }
  prev.onclick=()=>select(current-1);
  next.onclick=()=>select(current+1);
  games.forEach((game,i)=>game.onclick=()=>select(i));
  fields.forEach((field,i)=>{
    field.addEventListener('focus',()=>field.select());
    field.addEventListener('input',()=>{
      values[current][i]=field.value;
      values[current].edited=true;
      compare();
    });
  });
  deck.addEventListener('keydown',event=>{
    if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();
    select(current+(event.key==='ArrowRight'?1:-1));
    games[current].focus({preventScroll:true});
  });
  deck.addEventListener('touchstart',e=>{touch=e.touches.length===1?e.touches[0]:null;},{passive:true});
  deck.addEventListener('touchend',e=>{
    if(!touch)return;
    const dx=e.changedTouches[0].clientX-touch.clientX,dy=e.changedTouches[0].clientY-touch.clientY;
    touch=null;
    if(Math.abs(dx)>40&&Math.abs(dx)>Math.abs(dy)*1.3){
      if(e.cancelable)e.preventDefault();
      select(current+(dx<0?1:-1));
    }
  },{passive:false});
  panel.hidden=false;
  select(0);
})();
