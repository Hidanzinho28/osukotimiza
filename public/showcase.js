(() => {
  const deck = document.querySelector('.display');
  if (!deck) return;
  const stage = deck.querySelector('.display-stage');
  const camera = deck.querySelector('.display-camera');
  const cases = [...deck.querySelectorAll('.bundle')];
  const captions = [...deck.querySelectorAll('.bundle-caption > div')];
  const dots = [...deck.querySelectorAll('.bundle-dots button')];
  const [back, next] = deck.querySelectorAll('.bundle-selector button');
  const motion = matchMedia('(prefers-reduced-motion:no-preference) and (pointer:fine)');
  let current = 0;

  function select(index) {
    const restoreFocus = cases.includes(document.activeElement);
    current = (index + cases.length) % cases.length;
    cases.forEach((item,i) => {
      const selected = i === current;
      item.dataset.place = ['front','right','left'][(i-current+cases.length)%cases.length];
      captions[i].hidden = !selected;
      dots[i].setAttribute('aria-pressed',String(selected));
      item.tabIndex = selected ? 0 : -1;
      item.setAttribute('aria-hidden', String(!selected));
    });
    if (restoreFocus) cases[current].focus({preventScroll:true});
  }
  dots.forEach((btn,i) => {btn.onclick = () => select(i);});
  back.onclick = () => select(current-1);
  next.onclick = () => select(current+1);
  deck.addEventListener('keydown', e => {
    if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    select(current+(e.key==='ArrowRight'?1:-1));
  });
  let origin, lastSwipe = 0;
  stage.addEventListener('touchstart',e => {origin=e.touches[0];},{passive:true});
  stage.addEventListener('touchend', e => {
    if(!origin)return;
    const dx=e.changedTouches[0].clientX-origin.clientX;
    const dy=e.changedTouches[0].clientY-origin.clientY;
    origin=null;
    if(Math.abs(dx)>42 && Math.abs(dx)>Math.abs(dy)*1.35){
      lastSwipe=performance.now();
      select(current+(dx<0?1:-1));
    }
  },{passive:true});
  cases.forEach((item,i) => item.addEventListener('click',e => {
    if(lastSwipe && performance.now()-lastSwipe<410){e.preventDefault();return;}
    if(i!==current){e.preventDefault();select(i);}
  }));
  stage.addEventListener('pointermove', event => {
    if(!motion.matches || event.pointerType!=='mouse')return;
    const rect=stage.getBoundingClientRect();
    camera.style.setProperty('--shelf-y',((event.clientX-rect.left)/rect.width-.5)*16+'deg');
    camera.style.setProperty('--shelf-x',(.5-(event.clientY-rect.top)/rect.height)*12+'deg');
  },{passive:true});
  function reset(){
    camera.style.removeProperty('--shelf-y');
    camera.style.removeProperty('--shelf-x');
  }
  stage.addEventListener('pointerleave',reset);
  motion.addEventListener('change',reset);
  if('IntersectionObserver' in window){
    new IntersectionObserver(([entry])=>deck.classList.toggle('paused',!entry.isIntersecting)).observe(deck);
  }
})();
