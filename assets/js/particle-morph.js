/* ==========================================================================
   PARTICLE MORPH for the 3D ring gallery only.
   ~34,000 particles start at random places, fly in and form every card of the ring
   (cover picture, card colour, title, category). Then the real cards fade in.
   Load AFTER main_001.js (it reads the ring that main_001.js builds):
   <script src="assets/js/particle-morph.js"></script>
   Needs the site to run from a server (GitHub Pages, Live Server). Opened as file:// the browser blocks reading
   the picture pixels, so the particles fall back to flat colours.
   ========================================================================== */
(()=>{
/* ---------------- TUNING: change these ---------------- */
const TOTAL   = 34000;   // number of particles
const DUR     = 1200;    // ms, how long the gathering takes
const SIZE    = 3.6;     // particle size in px (at the card, before perspective)
const TEXT_SHARE = .16;  // share of particles used for titles and categories (so the text stays readable)
const REPLAY  = true;    // true = gathers again every time you scroll back to the ring (like your motion.js)
/* ------------------------------------------------------- */

const ring=document.getElementById('ring');
if(!ring||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
const stage=ring.querySelector('.ring-stage'),spin=document.getElementById('ring-spin');
const cards=[...spin.children];
if(!cards.length)return;

const cv=document.createElement('canvas');cv.className='pm-canvas';cv.setAttribute('aria-hidden','true');stage.appendChild(cv);
const gl=cv.getContext('webgl',{alpha:true,premultipliedAlpha:true,antialias:false});
if(!gl){cv.remove();return}

/* ---------- shaders: they copy the CSS 3D transform of the ring, so particles sit exactly where the cards will be ---------- */
const VS=`
attribute vec3 aStart; attribute vec3 aTarget; attribute vec3 aColor; attribute vec4 aMeta; // card, isText, delay, seed
uniform vec2 uRes; uniform float uDpr,uProg,uAngle,uTilt,uR,uP,uStep,uSize,uTime;
varying vec3 vColor; varying float vAlpha;
void main(){
  float t=clamp((uProg-aMeta.z*.45)/.55,0.,1.);
  float e=1.-pow(1.-t,4.);
  vec3 d=aTarget-aStart;
  vec3 side=normalize(cross(d,vec3(0.,1.,0.))+vec3(.0001));
  vec3 p=mix(aStart,aTarget,e)+side*sin(t*3.14159)*length(d)*.22*(aMeta.w*2.-1.);
  p+= (1.-e)*vec3(sin(uTime*2.+aMeta.w*40.),cos(uTime*2.3+aMeta.w*70.),sin(uTime*1.7+aMeta.w*55.))*14.;
  float c=cos(uAngle),s=sin(uAngle);
  float x1=p.x*c+p.z*s, z1=-p.x*s+p.z*c;
  float ct=cos(uTilt),st=sin(uTilt);
  float y2=p.y*ct-z1*st, z2=p.y*st+z1*ct;
  float z3=z2-uR;
  float w=1.-z3/uP;
  vec2 sc=vec2(x1,y2)/w;
  gl_Position=vec4(sc.x/(uRes.x*.5),-sc.y/(uRes.y*.5),clamp(-z3/4000.,-1.,1.),1.);
  float f=cos(aMeta.x*uStep+uAngle);                       // 1 = card faces you, -1 = faces away
  float b=.4+.6*pow((f+1.)/2.,1.4);                         // same dimming as the real cards
  vec3 tint=vec3(.137,.29,.25);                             // deep green, so cream particles show on the cream page while flying
  vColor=mix(aColor,tint,.45*(1.-e))*b;
  vAlpha=(aMeta.y>.5&&f<0.)?0.:smoothstep(0.,.12,t);        // text is hidden on the back of the ring (it would read mirrored)
  gl_PointSize=max(1.,uSize*uDpr/w*mix(1.35,1.,e));
}`;
const FS=`precision mediump float; varying vec3 vColor; varying float vAlpha;
void main(){float d=length(gl_PointCoord-.5);if(d>.5||vAlpha<.01)discard;gl_FragColor=vec4(vColor,1.)*vAlpha;}`;
const sh=(t,src)=>{const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);return s};
const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);
if(!gl.getProgramParameter(pr,gl.LINK_STATUS)){cv.remove();return}
gl.useProgram(pr);
const U=n=>gl.getUniformLocation(pr,n),A=n=>gl.getAttribLocation(pr,n);
const u={res:U('uRes'),dpr:U('uDpr'),prog:U('uProg'),ang:U('uAngle'),tilt:U('uTilt'),R:U('uR'),P:U('uP'),step:U('uStep'),size:U('uSize'),time:U('uTime')};
const buf=gl.createBuffer(),STRIDE=13*4;
gl.enable(gl.DEPTH_TEST);

/* ---------- 1. draw every card into a hidden canvas, then pick random pixels = particle targets ---------- */
const S=2;                                                  // sampling resolution (2 = sharper)
const loadImg=im=>!im?Promise.resolve(null):im.complete&&im.naturalWidth?Promise.resolve(im):new Promise(r=>{im.addEventListener('load',()=>r(im),{once:true});im.addEventListener('error',()=>r(null),{once:true});setTimeout(()=>r(im.naturalWidth?im:null),4000)});
const rr=(c,x,y,w,h,r)=>{c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()};
const fit=(c,im,x,y,w,h,mode)=>{const iw=im.naturalWidth,ih=im.naturalHeight;if(mode==='fill'||!mode){c.drawImage(im,x,y,w,h);return}
  const k=mode==='cover'?Math.max(w/iw,h/ih):Math.min(w/iw,h/ih);c.drawImage(im,x+(w-iw*k)/2,y+(h-ih*k)/2,iw*k,ih*k)};
const wrap=(c,txt,maxW,maxLines)=>{const words=txt.split(/\s+/),lines=[];let cur='';
  for(const w of words){const t=cur?cur+' '+w:w;if(c.measureText(t).width>maxW&&cur){lines.push(cur);cur=w}else cur=t}
  if(cur)lines.push(cur);return lines.slice(0,maxLines)};

async function sampleCard(card,cw,ch,n){
  const face=card.querySelector('.face'),art=face.querySelector('.art'),img=await loadImg(art.querySelector('img'));
  const W=Math.ceil(cw*S),H=Math.ceil(ch*S);
  const mk=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d',{willReadFrequently:true});x.scale(S,S);return[c,x]};
  const [,a]=mk(),[,t]=mk();
  const fcs=getComputedStyle(face);
  // pass A: card body, thin outline, cover picture
  rr(a,0,0,cw,ch,24);a.fillStyle=fcs.backgroundColor;a.fill();
  rr(a,.5,.5,cw-1,ch-1,24);a.strokeStyle='rgba(35,74,64,.28)';a.lineWidth=1;a.stroke();
  const ax=art.offsetLeft,ay=art.offsetTop,aw=art.offsetWidth,ah=art.offsetHeight,acs=getComputedStyle(art);
  a.save();rr(a,ax,ay,aw,ah,16);a.clip();
  if(acs.backgroundColor!=='rgba(0, 0, 0, 0)'){a.fillStyle=acs.backgroundColor;a.fillRect(ax,ay,aw,ah)}
  if(img)fit(a,img,ax,ay,aw,ah,getComputedStyle(img).objectFit);
  else{const m=art.querySelector('svg rect');a.fillStyle=m?m.getAttribute('fill'):'#DCE7C6';a.fillRect(ax,ay,aw,ah)}   // picture missing: flat colour
  a.restore();
  // pass B: title and category (own layer so they get extra particles)
  const ct=face.querySelector('.cap-t'),cs=face.querySelector('.cap-s');
  const txt=(el,maxLines)=>{if(!el)return;const s=getComputedStyle(el);
    t.font=`${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;if('letterSpacing' in t&&s.letterSpacing!=='normal')t.letterSpacing=s.letterSpacing;
    t.fillStyle=s.color;t.textBaseline='top';
    const lh=parseFloat(s.lineHeight)||parseFloat(s.fontSize)*1.3;
    let str=el.textContent.trim();if(s.textTransform==='uppercase')str=str.toUpperCase();
    wrap(t,str,el.offsetWidth,maxLines).forEach((ln,k)=>t.fillText(ln,el.offsetLeft,el.offsetTop+k*lh+(lh-parseFloat(s.fontSize))/2))};
  txt(ct,2);txt(cs,1);
  let da,dt;
  try{da=a.getImageData(0,0,W,H).data;dt=t.getImageData(0,0,W,H).data}
  catch(e){                                                 // file:// = pixels are locked, use flat colours instead
    da=null;dt=null}
  const out=[];
  const idxA=[],idxT=[];
  if(da){for(let i=3;i<da.length;i+=4){if(da[i]>30)idxA.push((i-3)>>2);if(dt[i]>60)idxT.push((i-3)>>2)}}
  const nT=idxT.length?Math.round(n*TEXT_SHARE):0,nA=n-nT;
  const pick=(idx,data,count,isText)=>{
    for(let k=0;k<count;k++){
      let px,py,r,g,b;
      if(idx.length){const j=idx[(Math.random()*idx.length)|0];px=j%W;py=(j/W)|0;const o=j*4;r=data[o];g=data[o+1];b=data[o+2]}
      else{px=Math.random()*W;py=Math.random()*H;r=244;g=240;b=230}   // fallback colour = paper
      out.push([(px+Math.random())/S-cw/2,(py+Math.random())/S-ch/2,r/255,g/255,b/255,isText?1:0])}};
  pick(idxA,da,nA,false);pick(idxT,dt,nT,true);
  return out;
}

/* ---------- 2. build the GPU buffer: start (random), target (on the ring), colour, card number ---------- */
let count=0,built=false,building=null,R=300,tilt=0,persp=1700,STEP=0;
async function build(){
  const N=cards.length,cw=cards[0].offsetWidth,ch=cards[0].offsetHeight;
  R=parseFloat(spin.style.getPropertyValue('--R'))||300;
  tilt=(parseFloat(getComputedStyle(ring).getPropertyValue('--tilt'))||-6)*Math.PI/180;
  persp=parseFloat(getComputedStyle(stage).perspective)||1700;
  STEP=2*Math.PI/N;
  await (document.fonts?.ready||Promise.resolve());
  const per=Math.floor(TOTAL/N),sw=stage.clientWidth,sh=stage.clientHeight,data=[];
  for(let i=0;i<N;i++){
    const pts=await sampleCard(cards[i],cw,ch,per+(i<TOTAL-per*N?1:0)),a=i*STEP,ca=Math.cos(a),sa=Math.sin(a);
    for(const [u,v,r,g,b,isT] of pts){
      const tx=u*ca+R*sa,ty=v,tz=-u*sa+R*ca;                 // CSS: rotateY(i*step) translateZ(R) on a card point
      data.push((Math.random()-.5)*sw*1000,(Math.random()-.5)*sh*900,(Math.random()-.5)*1800,   // random start, spread wider than the screen
                tx,ty,tz, r,g,b, i,isT,Math.random(),Math.random());
    }
  }
  const f=new Float32Array(data);count=f.length/13;
  gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,f,gl.STATIC_DRAW);
  [['aStart',3,0],['aTarget',3,3],['aColor',3,6],['aMeta',4,9]].forEach(([n,sz,off])=>{const l=A(n);gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,sz,gl.FLOAT,false,STRIDE,off*4)});
  built=true;
}

/* ---------- 3. play ---------- */
let raf=0,t0=0,doneAt=0,state='idle';                                // idle | wait | play | done
const dpr=Math.min(devicePixelRatio||1,2);
function size(){const w=stage.clientWidth,h=stage.clientHeight;cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);gl.viewport(0,0,cv.width,cv.height);gl.uniform2f(u.res,w,h)}
const ringAngle=()=>{const m=/rotateY\((-?[\d.e+-]+)deg\)/.exec(spin.style.transform);return m?+m[1]*Math.PI/180:0};

function frame(now){
  const prog=Math.min((now-t0)/DUR,1);
  gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniform1f(u.dpr,dpr);gl.uniform1f(u.prog,prog);gl.uniform1f(u.ang,ringAngle());gl.uniform1f(u.tilt,tilt);
  gl.uniform1f(u.R,R);gl.uniform1f(u.P,persp);gl.uniform1f(u.step,STEP);gl.uniform1f(u.size,SIZE);gl.uniform1f(u.time,now/1000);
  gl.drawArrays(gl.POINTS,0,count);
  if(prog>=1&&state==='play'){state='done';doneAt=now;setTimeout(()=>ring.classList.add('pm-done'),150)}   // real cards fade in over the particles
  raf=(state==='done'&&now-doneAt>1100)?0:requestAnimationFrame(frame);   // keep drawing until the fade has finished
}
async function start(){
  if(state==='play'||state==='wait')return;
  state='wait';ring.classList.add('pm-on');ring.classList.remove('pm-done');
  if(!built){building=building||build();await building}
  if(state!=='wait')return;
  size();state='play';t0=performance.now();cancelAnimationFrame(raf);raf=requestAnimationFrame(frame);
}
function reset(){cancelAnimationFrame(raf);raf=0;state='idle';ring.classList.remove('pm-done');gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)}   // keeps pm-on: cards stay hidden until the next gather

ring.classList.add('pm-on');                                // cards start hidden; the particles bring them in

/* start when the ring is on screen; with REPLAY, play again after you scrolled away */
new IntersectionObserver(es=>{
  const e=es[0];
  if(e.isIntersecting&&e.intersectionRatio>=.35&&(state==='idle'))start();
  else if(!e.isIntersecting&&REPLAY&&state==='done')reset();
},{threshold:[0,.35]}).observe(stage);

/* resize: the ring radius changes with the card size, so the targets are rebuilt the next time the effect starts */
new ResizeObserver(()=>{if(state==='idle'||state==='done'){built=false;building=null}}).observe(stage);
})();
