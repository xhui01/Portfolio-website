/* ==========================================================================
   SCROLL STAGE 002 (Three.js): arches that rise, and a dot that grows. scrolling drives a camera, sections stay pinned, a 3D world covers the window between them.

   HOW IT FEELS
   1. Every section (except Story) stays pinned on screen. It does not scroll away.
   2. A 3D world (arch doorways, leaves, dots, dust in your palette) lives BEHIND the content. Scrolling flies the camera through it.
   3. To go to the next section, the world comes forward step by step: either a wall of 3D ARCHES rises from the bottom, or a small DOT starts from nothing and grows bigger and bigger,
      (you choose which one at each change, see CFG.walls) in front of the page,
      leaf by leaf, column by column, until it fully covers the window. Only then does the next section appear,
      and the wall keeps rising and uncovers it.
   4. Story is the exception: it scrolls normally (the video is scrubbed by scroll) and the camera is off there.
      The wall still covers the way in and the way out, so the change from and to Story matches the others.
   The tumble-in animation of each section (and the ring gallery's particles) waits until the wall has risen away, so you see it.
   A section that is taller than the window (for example Experience on a small screen) is panned up inside its own stage
   while you scroll, so nothing is cut off.

   ADD (use this INSTEAD of scroll-stage.js and camera-scroll.js, never together):   <script src="assets/js/scroll-stage_002.js"></script>
   Needs Three.js (loaded from a CDN below). If it cannot load, if WebGL is missing, or if the visitor prefers reduced motion,
   the page stays a normal scrolling page. Add ?stage=off to the address to switch it off.
   ========================================================================== */
(()=>{
'use strict';

/* ---------------- TUNING: change these ---------------- */
const CFG={
  three:'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',  // or host it yourself, e.g. 'assets/js/three.min.js'
  trans:.8,        // length of each cover and each uncover, in screen heights of scrolling (bigger = slower, more gradual)
  restA:.3,        // a section sits still this long (screen heights) after it appears ...
  restB:.3,        // ... and this long before the cover starts
  damping:9,       // how tightly the stage follows the scroll bar (higher = tighter)
  intensity:1,     // strength of the 3D world behind the content (0 to 1)
  bandOpacity:.5,  // how see-through the section backgrounds are, so the world shows behind the content (1 = solid, as before)
  depth:240, roll:.07, parallax:.55,           // camera path length, banking in turns, mouse shift
  leaves:70, dots:26, dust:240,                // how many shapes are scattered through the world
  doorways:false,  // true = show the 3D arch doorways between sections, false = hide them
  tumbleAfterWall:true,  // the tumble-in of a section's content waits until the wall has risen away (false = plays at once, under the wall)
  tumbleAt:1.9,    // ... and starts when the wall has risen this far: 1 = just fully covered, 2 = completely gone (scrolling back up it is 2 minus this)
  archWidth:2.6,   // width of one arch of the cover wall in world units (smaller = more, thinner arches)
  walls:['dot','arches','dot','arches','dot','arches','dot','arches'],
                   // which cover plays at each change of section, in order: hero>about, about>projects, projects>Story, Story>tagline,
                   // tagline>skills, skills>process, process>experience, experience>contact.
                   // 'arches' = a wall of 3D arches rises from the bottom.  'dot' = a dot starts invisible and grows until it covers the page.
                   // The list repeats if it is shorter. Only arches: ['arches']. Only dots: ['dot'].
  dotFrom:'center',// where the dot starts: 'center' of the screen, 'bottom' (bottom middle) or 'cursor' (where your mouse is)
  dotCurve:1.8,    // how the dot grows: 1 = steadily, 1.8 = a tiny dot at first, then faster and faster, 3 = even slower start
  dotColors:['#efe9ce'],   // rings of the dot from its edge inward; the LAST colour is what fills the page
  z:20             // layer of the cover wall (the menu is 30, the page grain is 40)
};
/* ------------------------------------------------------- */

if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
if(/[?&]stage=off/.test(location.search))return;

const loadThree=()=>window.THREE?Promise.resolve():new Promise((ok,no)=>{
  const s=document.createElement('script');s.src=CFG.three;s.async=true;s.onload=ok;s.onerror=no;document.head.appendChild(s)});
loadThree().then(init).catch(e=>console.warn('scroll-stage: Three.js could not be loaded, the page stays a normal page.',e));

function init(){
const T=window.THREE;
const clamp=(v,a=0,b=1)=>Math.min(Math.max(v,a),b);
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const $=(s)=>document.querySelector(s);

/* ---------- the sequence of sections: all are "pins" except Story, which stays in normal flow ---------- */
const seq=[];let np=0;
for(const sel of ['.hero','#about','#projects','#story','.tagline','#skills','#process','#experience','#contact']){
  const el=$(sel);if(!el)continue;
  seq.push(sel==='#story'?{type:'story',el}:{type:'pin',el,shot:np++});
}
const pins=seq.filter(x=>x.type==='pin'),story=seq.find(x=>x.type==='story'),NP=pins.length;
if(NP<2)return;
seq.forEach((x,i)=>{x.si=i;if(x.type!=='pin')return;x.afterStory=!!seq[i-1]&&seq[i-1].type==='story';x.beforeStory=!!seq[i+1]&&seq[i+1].type==='story'});

/* ---------- two WebGL layers: the world BEHIND the content, the cover wall IN FRONT of it ---------- */
const mkRenderer=()=>new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
let rb,rf;try{rb=mkRenderer();rf=mkRenderer()}catch(e){if(rb)rb.dispose();return}
const small=innerWidth<700||!matchMedia('(pointer:fine)').matches;
const dprCap=small?1.5:1.75;
for(const r of [rb,rf]){r.setPixelRatio(Math.min(devicePixelRatio||1,dprCap));r.setClearColor(0x000000,0)}
const style=(cv,z,name)=>{cv.className=name;cv.setAttribute('aria-hidden','true');
  Object.assign(cv.style,{position:'fixed',left:'0',top:'0',width:'100%',height:'100%',zIndex:String(z),pointerEvents:'none',display:'none'})};
style(rb.domElement,0,'stage-world');style(rf.domElement,CFG.z,'stage-wall');

/* =====================================================================
   BACK LAYER: the world. One camera path, one control point per section.
   ===================================================================== */
const world=new T.Scene(),cam=new T.PerspectiveCamera(50,innerWidth/innerHeight,.1,140);
const step=CFG.depth/(NP-1),pts=[];
for(let i=0;i<NP;i++)pts.push(new T.Vector3(Math.sin(i*1.3)*1.7,Math.cos(i*1.7)*.75,-i*step));
const curve=new T.CatmullRomCurve3(pts,false,'catmullrom',.5);
const FOV=[50,46,54,44,52,50,46,54,50];
const fovAt=s=>{const i=Math.floor(clamp(s,0,NP-1-1e-6)),f=clamp(s-i);const a=FOV[i%FOV.length],b=FOV[(i+1)%FOV.length];return a+(b-a)*smooth(0,1,f)};
const PAL={sage:'#A6C58E',pale:'#D5E2BC',leaf:'#86AF73',green:'#5B8F5B',deep:'#2F6150',ink:'#234A40',sun:'#F4C46A',orange:'#D9733A'};
let seed=7;const rnd=()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
const pick=a=>a[(rnd()*a.length)|0];
const mat=(c,o={})=>new T.MeshBasicMaterial(Object.assign({color:new T.Color(c),transparent:true,opacity:0,side:T.DoubleSide,depthWrite:false},o));
const pathPoint=t=>curve.getPointAt(clamp(t));
const worldPoint=t=>t<=1?pathPoint(t):pathPoint(1).add(new T.Vector3(0,0,-(t-1)*CFG.depth));
const scatter=t=>{const b=worldPoint(t),side=rnd()<.5?-1:1;return b.add(new T.Vector3(side*(3.4+rnd()*8),(rnd()-.5)*9,(rnd()-.5)*5))};
const k=small?.55:1,objs=[];

const leaf=new T.Shape();leaf.moveTo(0,0);leaf.bezierCurveTo(14,20,14,46,0,64);leaf.bezierCurveTo(-14,46,-14,20,0,0);
const leafGeo=new T.ShapeGeometry(leaf,14);leafGeo.translate(0,-32,0);leafGeo.scale(.03,.03,.03);
const leafCols=[PAL.sage,PAL.sage,PAL.pale,PAL.leaf,PAL.green,PAL.sun,PAL.sun,PAL.orange];
for(let i=0;i<Math.round(CFG.leaves*k);i++){
  const m=new T.Mesh(leafGeo,mat(pick(leafCols)));m.position.copy(scatter(rnd()*1.12));
  const s=.8+rnd()*1.2;m.scale.set(s,s,s);m.rotation.set(rnd()*6,rnd()*6,rnd()*6);world.add(m);
  objs.push({o:m,m:m.material,base:.85,spin:[(rnd()-.5)*.6,(rnd()-.5)*.6,(rnd()-.5)*.9],y0:m.position.y,ph:rnd()*6.28,sway:.1+rnd()*.25})}
const dotCols=[PAL.sun,PAL.sun,PAL.orange,PAL.sage,PAL.pale];
for(let i=0;i<Math.round(CFG.dots*k);i++){
  const m=new T.Mesh(new T.CircleGeometry(.25+rnd()*.6,28),mat(pick(dotCols)));m.position.copy(scatter(rnd()*1.12));world.add(m);
  objs.push({o:m,m:m.material,base:.9,spin:[0,0,0],y0:m.position.y,ph:rnd()*6.28,sway:.15+rnd()*.2,face:true})}

function archShape(w,h){                                     // a doorway: flat sides, round top, base at y = -h
  const r=w/2,s=new T.Shape();s.moveTo(-r,-h);s.lineTo(r,-h);s.lineTo(r,0);s.absarc(0,0,r,0,Math.PI,false);s.lineTo(-r,-h);s.closePath();return s}
function archFrame(R,thick,base){
  const r2=R-thick,s=new T.Shape();
  s.moveTo(-R,base);s.lineTo(-R,0);s.absarc(0,0,R,Math.PI,0,true);s.lineTo(R,base);
  s.lineTo(r2,base);s.lineTo(r2,0);s.absarc(0,0,r2,0,Math.PI,false);s.lineTo(-r2,base);s.closePath();
  return new T.ShapeGeometry(s,36)}
{ // one doorway between every two sections, passed while the wall is going down again
  // after
if(CFG.doorways){ // one doorway between every two sections, passed while the wall is going down again
  const gA=archFrame(5.2,.55,-8),gB=archFrame(4.3,.28,-8),gC=archFrame(6.1,.18,-8);
  for(let j=0;j<NP-1;j++){
    const t=(j+.75)/(NP-1),p=pathPoint(t),g=new T.Group();g.position.copy(p);g.lookAt(p.clone().add(curve.getTangentAt(t)));
    const a=new T.Mesh(gA,mat(j%2?PAL.deep:PAL.green)),b=new T.Mesh(gB,mat(PAL.sun)),c=new T.Mesh(gC,mat(PAL.sage));
    b.position.z=-.9;c.position.z=.9;g.add(a,b,c);world.add(g);
    objs.push({o:g,m:a.material,base:.65,gate:true,extra:[[b.material,.9],[c.material,.55]]})}
}}
{ // dust
  const n=Math.round(CFG.dust*k),pos=new Float32Array(n*3),col=new Float32Array(n*3),cc=[PAL.sage,PAL.pale,PAL.sun,PAL.leaf].map(c=>new T.Color(c));
  for(let i=0;i<n;i++){const b=worldPoint(rnd()*1.12),a=rnd()*6.283,r=3+rnd()*10;
    pos.set([b.x+Math.cos(a)*r,b.y+Math.sin(a)*r*.7,b.z+(rnd()-.5)*8],i*3);const c=pick(cc);col.set([c.r,c.g,c.b],i*3)}
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));geo.setAttribute('color',new T.BufferAttribute(col,3));
  let map=null;try{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d');
    const gr=g.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.5,'rgba(255,255,255,.55)');gr.addColorStop(1,'rgba(255,255,255,0)');
    g.fillStyle=gr;g.fillRect(0,0,64,64);map=new T.CanvasTexture(c)}catch(e){}
  world.add(new T.Points(geo,new T.PointsMaterial({size:.2,vertexColors:true,transparent:true,opacity:.6,depthWrite:false,map})));
}

/* =====================================================================
   FRONT LAYER: the cover wall. A row of solid 3D arches rises from the bottom, column by column, until the window is
   completely covered (q = 1). It then keeps rising and leaves the top, which uncovers the next section (q = 2).
   ===================================================================== */
const wall=new T.Scene(),fcam=new T.PerspectiveCamera(50,innerWidth/innerHeight,.1,60);
const DC=10,M=3.2,H_VIS=DC*Math.tan(25*Math.PI/180);            // wall distance, safety margin, half height visible at the wall
const TRAVEL=2*H_VIS+2*M;                                        // how far a column moves from "below the screen" to "covering"
/* ---- cover 1: the wall of 3D arches (solid columns with a round top; they rise from the bottom one after another) ---- */
const solid=c=>new T.MeshBasicMaterial({color:new T.Color(c)});
const ARCH_OUT=['#234A40','#2F6150','#5B8F5B','#86AF73','#A6C58E'],ARCH_IN=['#A6C58E','#D5E2BC','#F4C46A','#86AF73','#D5E2BC'];
const WALL_STEP=.55;                                              // how strongly the columns are staggered
let archGroup=null,archCols=[];

/* ---- cover 2: the dot. One flat disc drawn by a tiny shader, so its edge is always perfectly round and the cover is always complete.
   It grows from nothing (q = 0 to 1). When it fills the page the next section is shown, and then a round HOLE opens in the middle of it
   and grows (q = 1 to 2) until the new section is completely uncovered. The dot has rings, like ripples, in the colours of CFG.dotColors. ---- */
const dotO=new T.Vector2(0,0);let dotR=12,dotMesh=null,dotMat=null;
function makeDot(){
  const c=CFG.dotColors.map(h=>new T.Color(h));while(c.length<5)c.push(c[c.length-1]||new T.Color('#234A40'));
  dotMat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{uO:{value:dotO},uR:{value:0},uHole:{value:-1},uBand:{value:1},uAA:{value:.02},uC0:{value:c[0]},uC1:{value:c[1]},uC2:{value:c[2]},uC3:{value:c[3]},uC4:{value:c[4]}},
    vertexShader:'varying vec2 vP;void main(){vec4 w=modelMatrix*vec4(position,1.0);vP=w.xy;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader:`varying vec2 vP;uniform vec2 uO;uniform float uR,uHole,uBand,uAA;uniform vec3 uC0,uC1,uC2,uC3,uC4;
      void main(){
        float d=distance(vP,uO);
        float a=1.0-smoothstep(uR-uAA,uR+uAA,d);                       // inside the dot
        if(uHole>=0.0)a*=smoothstep(uHole-uAA,uHole+uAA,d);            // minus the hole that opens after the page is covered
        a*=smoothstep(0.0,uAA*3.0,uR);                                 // a brand new dot is invisible and fades in as it grows
        if(a<0.003)discard;
        float b=uR-d;if(uHole>=0.0)b=min(b,d-uHole);                   // distance from the nearest edge: picks the ring colour
        vec3 col=uC0;
        col=mix(col,uC1,smoothstep(uBand-uAA,uBand+uAA,b));
        col=mix(col,uC2,smoothstep(2.0*uBand-uAA,2.0*uBand+uAA,b));
        col=mix(col,uC3,smoothstep(3.0*uBand-uAA,3.0*uBand+uAA,b));
        col=mix(col,uC4,smoothstep(4.0*uBand-uAA,4.0*uBand+uAA,b));
        gl_FragColor=vec4(col,a);
      }`});
  dotMesh=new T.Mesh(new T.PlaneGeometry(1,1),dotMat);dotMesh.position.z=-DC+.4;dotMesh.visible=false;dotMesh.frustumCulled=false;wall.add(dotMesh);
}
function pickOrigin(){                                             // called when a change of section starts: where does the dot begin?
  const W=H_VIS*fcam.aspect,Hh=H_VIS;let ox=0,oy=0;
  if(CFG.dotFrom==='bottom')oy=-Hh*.85;
  else if(CFG.dotFrom==='cursor'){ox=clamp(mx,-1,1)*W;oy=-clamp(my,-1,1)*Hh}
  dotO.set(ox,oy);
  const cw=W+1.5,ch=Hh+1.5;                                       // the radius that reaches the farthest corner, plus room to spare
  dotR=Math.hypot(Math.max(Math.abs(ox+cw),Math.abs(ox-cw)),Math.max(Math.abs(oy+ch),Math.abs(oy-ch)))*1.3+1;
}

function buildWalls(){
  if(archGroup){wall.remove(archGroup);archGroup.traverse(o=>{if(o.geometry)o.geometry.dispose()})}
  archGroup=new T.Group();archCols=[];
  const w=CFG.archWidth,hCol=TRAVEL+2,n=Math.ceil((2*H_VIS*fcam.aspect+8)/w)+1;
  const gOut=new T.ShapeGeometry(archShape(w*1.04,hCol),24),gIn=new T.ShapeGeometry(archShape(w*.62,hCol*.8),24);
  let s2=11;const r2=()=>{s2=(s2*16807)%2147483647;return s2/2147483647};
  for(let i=0;i<n;i++){
    const g=new T.Group(),a=new T.Mesh(gOut,solid(ARCH_OUT[i%5])),b=new T.Mesh(gIn,solid(ARCH_IN[(i*2+1)%5]));
    b.position.set(0,-w*.16,.02);g.add(a,b);g.position.set((i-(n-1)/2)*w,0,-DC+(r2()-.5)*.8);
    archGroup.add(g);archCols.push({g,d:r2()*.9,d2:r2()*.9})}                   // d = when it starts to rise, d2 = when it starts to leave
  archGroup.visible=false;wall.add(archGroup);
  if(!dotMesh)makeDot();
  dotMesh.scale.set(2*(H_VIS*fcam.aspect+10),2*(H_VIS+10),1);
  dotMat.uniforms.uAA.value=1.5*(2*H_VIS/Math.max(1,innerHeight));                 // one and a half pixels, in world units
}
function updateWall(q,tr){
  const L=CFG.walls,name=L.length?L[((tr%L.length)+L.length)%L.length]:'arches',dot=name==='dot';
  archGroup.visible=!dot;dotMesh.visible=dot;
  if(dot){
    const u=dotMat.uniforms;
    u.uR.value=dotR*Math.pow(clamp(q,0,1),CFG.dotCurve);                           // grows from nothing ...
    u.uHole.value=q>1?dotR*Math.pow(q-1,CFG.dotCurve*.85):-1;                       // ... then a hole opens and grows
    u.uBand.value=dotR*.045;return}
  for(const c of archCols){
    const up=clamp(clamp(q,0,1)*(1+WALL_STEP)-WALL_STEP*c.d,0,1)+clamp(clamp(q-1,0,1)*(1+WALL_STEP)-WALL_STEP*c.d2,0,1);   // 0..1 covering, 1..2 leaving
    c.g.position.y=-H_VIS-M+up*TRAVEL}
}

/* ---------- the page: pinned sections, scroll slots ---------- */
const root=document.documentElement;
const css=document.createElement('style');css.id='scroll-stage-css';
css.textContent=`
.stage-on .stage-pin{position:fixed!important;top:0;left:0;right:0;margin:0 auto!important;z-index:2;display:none}
.stage-on .stage-pin.is-active{display:flex;flex-direction:column;justify-content:center;min-height:100svh;translate:0 calc(var(--pan,0px)*-1)}
.stage-on .hero.stage-pin.is-active{display:grid}
.stage-on .stage-pin.is-measuring{visibility:hidden!important}
.stage-on .stage-slot{width:1px;pointer-events:none}
.stage-on .stage-away{opacity:0!important;pointer-events:none}
.stage-on .hero :is(.title,.who,.year){transform:none!important;opacity:1!important}
.stage-on .stage-pin:not(.tagline)::before{opacity:var(--band-op,.5)}
.stage-on .hero.stage-hold>*{opacity:0!important}                    /* the hero waits, invisible, until the wall is gone */
.stage-probe{position:fixed;top:0;left:0;width:0;height:100svh;visibility:hidden;pointer-events:none}`;
document.head.appendChild(css);
const probe=document.createElement('div');probe.className='stage-probe';document.body.appendChild(probe);
let destroyed=false;

function destroy(){
  destroyed=true;cancelAnimationFrame(raf);root.classList.remove('stage-on');
  pins.forEach(p=>{p.el.classList.remove('stage-pin','is-active','is-measuring');p.el.style.removeProperty('--pan');if(p.sp)p.sp.remove()});
  if(story)story.el.classList.remove('stage-away');
  rb.domElement.remove();rf.domElement.remove();css.remove();probe.remove();
}

let VH=innerHeight,E=0,C=0,raf=0;
function layout(){
  VH=probe.offsetHeight||innerHeight;E=C=Math.round(CFG.trans*VH);
  const rA=Math.round(CFG.restA*VH),rB=Math.round(CFG.restB*VH);
  pins.forEach((p,i)=>{
    const was=p.el.classList.contains('is-active');
    p.el.classList.add('is-active','is-measuring');const h=p.el.offsetHeight;p.el.classList.remove('is-measuring');if(!was)p.el.classList.remove('is-active');
    p.P=Math.max(0,h-VH);p.pre=i===0?0:E;p.post=i===NP-1?0:C;p.rA=rA;p.rB=rB;
    p.len=p.pre+p.rA+p.P+p.rB+p.post+(i===NP-1?VH:0);                   // the last section also gets one screen so its end can be reached
    p.sp.style.height=p.len+'px'});
  pins.forEach(p=>{p.top=p.sp.getBoundingClientRect().top+scrollY;p.dwell=p.top+p.pre+1});
  if(story){const r=story.el.getBoundingClientRect();story.top=r.top+scrollY;story.end=story.top+r.height;story.dwell=story.top+E+1}
}

/* ---------- scroll position -> state ---------- */
const DR=.12,ease=r=>smooth(0,1,r);
function evalState(y){
  if(story&&y>=story.top&&y<story.end){                                  // Story: normal scrolling, no camera. The wall only covers the way in and out.
    let q=0;if(y-story.top<E)q=1+(y-story.top)/E;else if(y>story.end-C)q=(y-(story.end-C))/C;
    return{type:'story',q,tr:q>=1?story.si-1:story.si}}
  let p=pins[0];for(const c of pins)if(y>=c.top)p=c;
  const i=p.shot,loc=y-p.top,dwellEnd=p.pre+p.rA+p.P+p.rB;
  if(loc<p.pre){                                                         // uncover: the wall rises out of the top
    const q=1+loc/E,s=p.afterStory?i-.5*(2-q):(i-1)+DR+(1-DR)*ease(q/2);
    return{type:'pin',i,q,s,pan:0,tr:p.si-1}}
  if(loc<dwellEnd||p.post===0){                                          // at rest, with a reading pan if the section is taller than the window
    const f=clamp((loc-p.pre)/Math.max(1,dwellEnd-p.pre));
    return{type:'pin',i,q:0,s:i+DR*f,pan:clamp(loc-p.pre-p.rA,0,p.P),tr:p.si}}
  const q=clamp((loc-dwellEnd)/C),s=p.beforeStory?i+DR+.5*q*q:i+DR+(1-DR)*ease(q/2);   // cover: the wall rises from the bottom
  return{type:'pin',i,q,s,pan:p.P,tr:p.si}
}

/* ---------- DOM: which section is on stage ---------- */
/* A section is swapped in while the wall still covers the window. Your motion.js adds "in" (the tumble) the moment a section
   is shown, which would play it under the wall. So the stage HOLDS the tumble: it keeps "in" off (and the hero's "hero-reset" on,
   the tagline words dark, the ring gallery waiting off to the side) until the wall has risen away, then RELEASES it. */
const hold=p=>{p.held=true;p.el.classList.add('stage-hold');
  p.words=p.el.classList.contains('tagline')?[...p.el.querySelectorAll('.w')]:null;
  p.ringStage=p.el.querySelector('.ring-stage');if(p.ringStage)p.ringStage.style.transform='translateX(-200vw)';   // off screen = the particle morph does not start yet
  enforce(p)};
function enforce(p){
  if(!p.held)return;const c=p.el.classList;
  if(p.el.classList.contains('hero')){if(!c.contains('hero-reset'))c.add('hero-reset')}
  else if(c.contains('in'))c.remove('in');
  if(p.words)p.words.forEach(w=>{if(w.classList.contains('on'))w.classList.remove('on')})}
const drop=p=>{p.held=false;p.el.classList.remove('stage-hold');if(p.ringStage)p.ringStage.style.transform=''};
const release=p=>{const hero=p.el.classList.contains('hero');drop(p);
  if(hero)p.el.classList.remove('hero-reset');else p.el.classList.add('in');          // the tumble starts now
  if(p.words)p.words.forEach(w=>w.classList.add('on'))};

let active=null;
function activate(st){
  const id=st.type==='story'?'story':st.i;if(id===active)return;
  const old=active!==null&&active!=='story'?pins[active]:null;if(old&&old.held)drop(old);
  active=id;
  pins.forEach((p,i)=>p.el.classList.toggle('is-active',i===id));
  if(story)story.el.classList.toggle('stage-away',id!=='story');
  if(CFG.tumbleAfterWall&&id!=='story'&&st.q>0){hold(pins[id]);pins[id].up=st.q<1}   // arrived under the wall: wait until it has gone (up = scrolling back, the wall sinks instead of rising)
}

/* ---------- build the page ---------- */
let mx=0,my=0,sx=0,sy=0;
function setup(){
  root.classList.add('stage-on');root.style.setProperty('--band-op',CFG.bandOpacity);
  pins.forEach(p=>{const sp=document.createElement('div');sp.className='stage-slot';sp.setAttribute('aria-hidden','true');
    p.el.parentNode.insertBefore(sp,p.el);p.sp=sp;p.el.classList.add('stage-pin')});
  document.body.append(rb.domElement,rf.domElement);
  resize();
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{if(!destroyed)layout()});
  addEventListener('load',()=>{if(!destroyed)layout()});
  pins.forEach(p=>new MutationObserver(()=>enforce(p)).observe(p.el,{attributes:true,attributeFilter:['class'],subtree:p.el.classList.contains('tagline')}));   // your motion.js adds "in" by itself: take it back while held
  pins.forEach(p=>{if(window.ResizeObserver)new ResizeObserver(()=>{if(p.el.classList.contains('is-active')&&!destroyed)relayout=true}).observe(p.el)});
}
let relayout=false,Ys=0;
function resize(){
  rb.setSize(innerWidth,innerHeight,false);rf.setSize(innerWidth,innerHeight,false);
  cam.aspect=fcam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();fcam.updateProjectionMatrix();
  buildWalls();layout();
}
addEventListener('resize',()=>{if(!destroyed)resize()});
if(matchMedia('(pointer:fine)').matches)addEventListener('pointermove',e=>{mx=e.clientX/innerWidth*2-1;my=e.clientY/innerHeight*2-1},{passive:true});

/* menu and button links jump straight to a section's resting place (the stage fades through the sections on the way) */
document.addEventListener('click',e=>{
  const a=e.target.closest&&e.target.closest('a[href^="#"]');if(!a||a.hash.length<2||destroyed)return;
  const item=seq.find(x=>x.el.id===a.hash.slice(1));if(!item)return;
  e.preventDefault();scrollTo({top:item.dwell,behavior:'smooth'});
});

/* a pop up is open: freeze the stage and the page behind it */
const dlg=$('#dlg');let lockY=null;
if(dlg)new MutationObserver(()=>{lockY=dlg.hasAttribute('open')?scrollY:null}).observe(dlg,{attributes:true,attributeFilter:['open']});
addEventListener('scroll',()=>{if(lockY!==null&&scrollY!==lockY)scrollTo({top:lockY,behavior:'instant'})},{passive:true});

/* ---------- the loop ---------- */
const tmpV=new T.Vector3(),dir=new T.Vector3(),near=(d,a,b)=>smooth(a,b,d),far=d=>1-smooth(26,58,d);
let last=performance.now(),wFade=0,Wvis=false,Fvis=false;
function frame(now){
  raf=requestAnimationFrame(frame);
  const dt=Math.min((now-last)/1000,.05);last=now;
  if(lockY!==null)return;
  if(relayout){relayout=false;layout()}
  Ys+=(scrollY-Ys)*(1-Math.exp(-dt*CFG.damping));if(Math.abs(scrollY-Ys)<.4)Ys=scrollY;
  const st=evalState(Ys);activate(st);
  if(st.type==='pin'){const p=pins[st.i];p.el.style.setProperty('--pan',st.pan.toFixed(1)+'px');if(p.held&&(st.q===0||(p.up?st.q<=2-CFG.tumbleAt:st.q>=CFG.tumbleAt)))release(p)}
  sx+=(mx-sx)*.06;sy+=(my-sy)*.06;

  // BACK: the world, behind the content. Off in Story.
  wFade+=((st.type==='pin'?1:0)-wFade)*.14;
  const showW=wFade>.01;if(showW!==Wvis){Wvis=showW;rb.domElement.style.display=showW?'':'none'}
  if(showW){
    const s=st.type==='pin'?st.s:lastS,t=clamp(s/(NP-1)),time=now/1000;
    cam.position.copy(pathPoint(t));cam.position.x+=Math.sin(now/2600)*.06;cam.position.y+=Math.cos(now/3100)*.05;
    cam.lookAt(pathPoint(Math.min(t+.04,1)));
    cam.rotateZ(Math.sin(s*1.1)*CFG.roll*.6);cam.translateX(sx*CFG.parallax);cam.translateY(-sy*CFG.parallax*.6);
    const f=fovAt(s);if(Math.abs(cam.fov-f)>.01){cam.fov=f;cam.updateProjectionMatrix()}
    cam.getWorldDirection(dir);
    for(const q of objs){
      tmpV.copy(q.o.position).sub(cam.position);const d=tmpV.length();
      let a=q.base*CFG.intensity*far(d)*(q.gate?near(d,2,9):near(d,.8,3.4));if(tmpV.dot(dir)<0)a=0;
      q.m.opacity=a;q.o.visible=a>.01;if(q.extra)for(const [m,r] of q.extra)m.opacity=a*r;
      if(!q.o.visible||q.gate)continue;
      if(q.face)q.o.quaternion.copy(cam.quaternion);else{q.o.rotation.x+=q.spin[0]*dt;q.o.rotation.y+=q.spin[1]*dt;q.o.rotation.z+=q.spin[2]*dt}
      q.o.position.y=q.y0+Math.sin(time*.6+q.ph)*q.sway}
    rb.domElement.style.opacity=wFade.toFixed(3);rb.render(world,cam)}
  if(st.type==='pin')lastS=st.s;

  // FRONT: the cover wall, only while a change of section is under way
  const showF=st.q>.0005&&st.q<1.9995;if(showF!==Fvis){Fvis=showF;rf.domElement.style.display=showF?'':'none';if(showF)pickOrigin()}
  if(showF){
    fcam.position.set(sx*.25,-sy*.15,0);fcam.lookAt(0,0,-DC);
    updateWall(st.q,st.tr);rf.render(wall,fcam)}
}
let lastS=0;

try{
  setup();Ys=scrollY;
  const st0=evalState(Ys);activate(st0);
  raf=requestAnimationFrame(frame);
}catch(err){console.warn('scroll-stage: could not start, the page stays a normal page.',err);destroy();return}

window.scrollStage={cfg:CFG,destroy};
}
})();