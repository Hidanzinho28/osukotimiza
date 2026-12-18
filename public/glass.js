/* Only active dialogs receive pointer-sensitive highlights. */
(() => {
  'use strict';
  const allowed = matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
  for (const panel of document.querySelectorAll('dialog.float-panel')) {
    let frame = 0;
    const clear = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      for (const property of ['--light-x','--light-y','--rx','--ry','--angle']) {
        panel.style.removeProperty(property);
      }
    };
    panel.addEventListener('pointermove', e => {
      if (!allowed.matches || frame || !panel.open) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const bounds = panel.getBoundingClientRect();
        const x = (e.clientX - bounds.left) / bounds.width;
        const y = (e.clientY - bounds.top) / bounds.height;
        if (x < 0 || x > 1 || y < 0 || y > 1) return clear();
        panel.style.setProperty('--light-x', x*100+'%');
        panel.style.setProperty('--light-y', y*100+'%');
        panel.style.setProperty('--rx', .5-y);
        panel.style.setProperty('--ry', x-.5);
        panel.style.setProperty('--angle', Math.hypot(x-.5,y-.5)*6+'deg');
      });
    }, {passive:true});
    panel.addEventListener('pointerleave', clear);
    panel.addEventListener('close', clear);
    allowed.addEventListener('change', clear);
  }
})();
