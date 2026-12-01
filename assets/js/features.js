/* ==========================================================================
   FEATURES LAYER: A) liquid glass cursor lens  D) scroll story video
   Load AFTER motion.js:  <script src="assets/js/features.js"></script>
   Guardrails built in: loops stop when the section is off screen, reduced motion turns the effects off,
   the lens only runs with a mouse (not touch), everything also works with keyboard.
   ========================================================================== */
(()=>{
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const finePointer=matchMedia('(pointer:fine)').matches;
const EASE='cubic-bezier(0.22,1,0.36,1)';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const clamp=(v,a=-1,b=1)=>Math.min(Math.max(v,a),b);

/* ===================== A. LIQUID GLASS CURSOR LENS (whole page, except where marked) ===================== */
(function lens(){
  const lens = $('.glass-lens');
  if (!lens || reduce || !finePointer) return;                  // reduced motion and touch screens: no lens, and the normal cursor stays

  // Places where the lens must stay away and the normal cursor comes back:
  // the Story and Dress up sections, any open pop up (it sits above everything, so the lens could not be seen there anyway),
  // and anything you mark yourself with data-lens-off.
  const NO_LENS = '#story, #dress, dialog, [data-lens-off]';

  // Only Chrome and Edge can bend what is behind an element, so only they get the warp filter. Others get a soft blur lens.
  const chromium = /(Chrome|Chromium|Edg)\//.test(navigator.userAgent) && !/OPR\//.test(navigator.userAgent);
  if (chromium) { buildFilter(); document.documentElement.classList.add('lens-warp'); }

  function buildFilter(){
    if (document.getElementById('lens-bend')) return;
    const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d'), img = g.createImageData(N, N), SCALE = .34;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x + .5) / N * 2 - 1, v = (y + .5) / N * 2 - 1, r = Math.hypot(u, v);
      let R = 128, G = 128;
      if (r < 1) {
        const m = .12 + .2 * r * r;
        R = Math.round((.5 - (.5 * u * m) / SCALE) * 255);
        G = Math.round((.5 - (.5 * v * m) / SCALE) * 255);
      }
      const i = (y * N + x) * 4;
      img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = 128; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const holder = document.createElement('div');
    holder.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="lens-bend" x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox" color-interpolation-filters="sRGB"><feImage href="${cv.toDataURL()}" preserveAspectRatio="none" result="map"/><feDisplacementMap in="SourceGraphic" in2="map" scale="${SCALE}" xChannelSelector="R" yChannelSelector="G"/></filter></svg>`;
    document.body.append(holder.firstChild);
  }

  const root = document.documentElement;
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, on = false, last = null;

  const publish = () => {                                       // the lens is position: fixed, so it uses screen coordinates
    lens.style.setProperty('--lx', cx.toFixed(1) + 'px');
    lens.style.setProperty('--ly', cy.toFixed(1) + 'px');
  };
  const tick = () => {                                          // 0.15 = the trailing, fluid follow
    cx += (tx - cx) * .15; cy += (ty - cy) * .15; publish();
    if (Math.abs(tx - cx) < .05 && Math.abs(ty - cy) < .05) { cx = tx; cy = ty; publish(); raf = 0; return; }
    raf = requestAnimationFrame(tick);
  };
  const start = () => { if (!raf) raf = requestAnimationFrame(tick); };

  // "lens-active" on <html> does two things: shows the lens, and hides the normal cursor (see features.css)
  const hide = () => { if (!on) return; on = false; root.classList.remove('lens-active'); cancelAnimationFrame(raf); raf = 0; };

  // Looks at what is under the pointer RIGHT NOW (also after scrolling, when the pointer has not moved) and shows or hides the lens
  const refresh = () => {
    if (!last) return;
    const el = document.elementFromPoint(last.x, last.y);
    if (!el || el.closest(NO_LENS) || document.querySelector('dialog[open]')) { hide(); return; }
    tx = last.x; ty = last.y;
    if (!on) { on = true; cx = tx; cy = ty; publish(); root.classList.add('lens-active'); }   // appears right under the pointer
    start();
  };

  addEventListener('pointermove', e => { last = { x: e.clientX, y: e.clientY }; refresh(); }, { passive: true });
  addEventListener('scroll', refresh, { passive: true });
  root.addEventListener('pointerleave', hide);                   // pointer left the window
  addEventListener('blur', hide);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
})();

/* ===================== D. SCROLL STORY VIDEO ===================== */
$$('[data-story-stage]').forEach(stage=>{
  const track=$('.story-track',stage),sticky=$('.story-sticky',stage),film=$('[data-story-film]',stage),bar=$('[data-story-progress]',stage);
  const cards=$$('[data-story-cue]',stage),cues=cards.map(c=>+c.dataset.storyCue);   // a cue is a point from 0 (start) to 1 (end) of the video
  if(!track||!sticky)return;
  if(film)film.addEventListener('error',()=>stage.classList.add('no-video'));
  if(reduce){                                                              // reduced motion: no scrubbing, video has its own play button
    stage.classList.add('story-static');if(film){film.controls=true;film.muted=false}return}

  let target=0,shown=0,raf=0,active=false;
  const readProgress=()=>{const r=track.getBoundingClientRect(),span=r.height-innerHeight;target=span>0?clamp(-r.top/span,0,1):0};
  const showCue=p=>{let idx=-1;cues.forEach((q,i)=>{if(p>=q)idx=i});cards.forEach((c,i)=>c.classList.toggle('on',i===idx))}; // the last cue passed
  const behind=()=>film&&film.duration&&Math.abs(film.currentTime-shown*film.duration)>.05;
  const tick=()=>{
    readProgress();shown+=(target-shown)*.15;if(Math.abs(target-shown)<.0005)shown=target;   // eased follow
    stage.style.setProperty('--p',shown.toFixed(4));if(bar)bar.parentElement.style.setProperty('--p',shown.toFixed(4));
    showCue(shown);
    if(film&&film.duration&&!film.seeking){const t=shown*film.duration*.999;if(Math.abs(film.currentTime-t)>.033)film.currentTime=t}
    raf=(active&&(Math.abs(target-shown)>.0005||behind()))?requestAnimationFrame(tick):0};
  const kick=()=>{if(!raf&&active)raf=requestAnimationFrame(tick)};
  new IntersectionObserver(es=>{active=es[0].isIntersecting;if(active)kick()},{rootMargin:'200px 0px'}).observe(stage);  // loop only runs near the screen
  addEventListener('scroll',kick,{passive:true});addEventListener('resize',kick);
  if(film){film.addEventListener('seeked',kick);film.addEventListener('loadedmetadata',kick);
    addEventListener('touchstart',()=>{film.play().then(()=>film.pause()).catch(()=>{})},{once:true,passive:true})} // lets iPhones scrub

  // drag with a mouse: dragging up or down scrolls the page, so the video follows (touch keeps normal scrolling)
  let dragY=null;
  sticky.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button!==0)return;dragY=e.clientY;sticky.setPointerCapture(e.pointerId);sticky.classList.add('is-drag')});
  sticky.addEventListener('pointermove',e=>{if(dragY===null)return;scrollBy({top:-(e.clientY-dragY)*2.4,behavior:'instant'});dragY=e.clientY});
  const endDrag=()=>{dragY=null;sticky.classList.remove('is-drag')};
  sticky.addEventListener('pointerup',endDrag);sticky.addEventListener('pointercancel',endDrag);
  // keyboard: arrows play the film forward and back
  sticky.addEventListener('keydown',e=>{const k={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];if(!k)return;e.preventDefault();scrollBy({top:k*innerHeight*.3,behavior:'instant'})});
  readProgress();shown=target;showCue(shown);
});

})();