'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const FILMS=window.FILMS, omitted=new Set([33,56,65,66]), atlas=$('#atlas'), poster=new Image();poster.src='preview.jpg';
const globe=$('#globe'),rail=$('#rail'),canvases=[],homeTiles=[],workShots=new Map(),visibleWork=new Set(),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
// This branch is reserved for phones/tablets; desktop keeps its exact
// existing assets, effects, timing, canvas sizes, and projection.
const mobileFast=matchMedia('(hover:none) and (pointer:coarse)').matches||/iPhone|iPad|Android/i.test(navigator.userAgent)||(navigator.maxTouchPoints>1&&/Macintosh/i.test(navigator.userAgent))||innerWidth<=760;
const cellW=mobileFast?108:144,cellH=mobileFast?144:192;
if(mobileFast){
 document.documentElement.classList.add('mobile-fast');
 atlas.src='preview-mobile.mp4';
 for(const [selector,name] of [['.day-world','day-clouds'],['.night-world','night-world']]){
  const video=$(selector);video.src=name+'-mobile.mp4';video.poster=name+'-mobile.jpg';
 }
}
const sharedFrame=document.createElement('canvas');sharedFrame.width=cellW*10;sharedFrame.height=cellH*8;
const sharedCtx=sharedFrame.getContext('2d',{alpha:false});
const sharedFilter=typeof sharedCtx.filter==='string';
if(sharedFilter)document.documentElement.classList.add('shared-atlas-filter');
let previewSource=poster,globeW=0,globeH=0,animationFrame=0,lastGlobeUpdate=0,mobileGPU=null;
function measureGlobe(){globeW=globe.clientWidth;globeH=globe.clientHeight}
new ResizeObserver(measureGlobe).observe(globe);

const touchDevice=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
const filmFor=i=>FILMS[Math.floor(i/4)];
let dragX=0,dragY=0,pointerX=0,pointerY=0,xSmooth=0,ySmooth=0,phase=0,last=performance.now(),lastDraw=-1,lastDrag=0,drag=null,page='home',mode='light',opened=null,flightToken=0;
function crop(c,i,img=previewSource){if(!img||(img===poster&&(!poster.complete||!poster.naturalWidth)))return;try{
 const sw=(img.videoWidth||img.naturalWidth||img.width)/10,sh=(img.videoHeight||img.naturalHeight||img.height)/8;
 (c._ctx||(c._ctx=c.getContext('2d',{alpha:false}))).drawImage(img,(i%10)*sw,Math.floor(i/10)*sh,sw,sh,0,0,c.width,c.height)
}catch{}}
function snapshotPreview(){
 const source=atlas.readyState>=2&&!reduced?atlas:poster;
 if(source===poster&&(!poster.complete||!poster.naturalWidth))return false;
 try{if(sharedFilter)sharedCtx.filter=mode==='dark'?'saturate(.87) sepia(.075) contrast(1.045) brightness(.94)':'none';sharedCtx.drawImage(source,0,0,sharedFrame.width,sharedFrame.height);previewSource=sharedFrame;return true}catch{previewSource=source;return true}
}
function shot(i,cls='shot'){let b=document.createElement('button');b.type='button';b.className=cls;b.dataset.idx=i;b.setAttribute('aria-label','Play '+filmFor(i).name);let c=document.createElement('canvas');c.width=cellW;c.height=cellH;b.append(c);canvases.push({c,i,b});b.addEventListener('click',()=>{if(Date.now()-lastDrag>100)openFilm(i,b)});return b}
let state=62451;function rnd(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
const rows=Array.from({length:8},()=>[]),order=Array.from({length:18},(_,i)=>i).sort(()=>rnd()-.5);
order.forEach((p,k)=>{for(let j=0;j<4;j++){let i=p*4+j;if(!omitted.has(i))rows[(k+j*2)%8].push(i)}});
rows.forEach((row,j)=>{row.sort(()=>rnd()-.5);row.forEach((id,k)=>{let b=shot(id,'tile');b.setAttribute('aria-label','Open '+filmFor(id).name);let tag=document.createElement('span');tag.className='tag';tag.textContent=filmFor(id).name;b.append(tag);globe.append(b);homeTiles.push({b,c:b.firstElementChild,k,j,row:row.length,id})})});
// WebGL composites the mobile globe in a single surface. DOM tiles keep
// their exact geometry and click/drag hit targets, but don't repaint dozens
// of moving canvases. The existing canvas path is the automatic fallback.
function createMobileGPU(){
 if(!mobileFast)return null;
 const canvas=document.createElement('canvas');canvas.id='mobile-globe-view';canvas.setAttribute('aria-hidden','true');
 const gl=canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:true,depth:false,stencil:false,powerPreference:'high-performance'});
 if(!gl){document.documentElement.dataset.gpuStatus='context-unavailable';return null}
 const shader=(kind,source)=>{const sh=gl.createShader(kind);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh};
 try{
 const vs=shader(gl.VERTEX_SHADER,`attribute vec3 aPos;attribute vec2 aUV;attribute vec2 aLocal;varying vec2 vUV;varying vec2 vLocal;
 void main(){gl_Position=vec4(aPos.xy,0.,aPos.z);vUV=aUV;vLocal=aLocal;}`);
 const fs=shader(gl.FRAGMENT_SHADER,`precision mediump float;uniform sampler2D atlasTex;uniform vec2 uSize;uniform float uDark;varying vec2 vUV;varying vec2 vLocal;
 void main(){
  vec2 p=abs((vLocal-.5)*uSize)-(uSize*.5-vec2(12.));
  float d=length(max(p,0.))+min(max(p.x,p.y),0.)-12.;
  float a=1.-smoothstep(-.8,.5,d);
  vec3 rgb=texture2D(atlasTex,vUV).rgb;
  if(uDark>.5){float l=dot(rgb,vec3(.213,.715,.072));rgb=mix(vec3(l),rgb,.87);vec3 sep=vec3(dot(rgb,vec3(.393,.769,.189)),dot(rgb,vec3(.349,.686,.168)),dot(rgb,vec3(.272,.534,.131)));rgb=mix(rgb,sep,.075);rgb=((rgb-.5)*1.045+.5)*.94;}
  rgb=mix(rgb,vec3(.85,.88,.92),.18*smoothstep(-1.6,-.4,d));
  gl_FragColor=vec4(clamp(rgb,0.,1.)*a,a);
 }`);
 const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 const data=new Float32Array(68*6*7);
 gl.bufferData(gl.ARRAY_BUFFER,data.byteLength,gl.DYNAMIC_DRAW);
 for(const [name,n,offset] of [['aPos',3,0],['aUV',2,3],['aLocal',2,5]]){const loc=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,n,gl.FLOAT,false,28,offset*4)}
 const texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.uniform1i(gl.getUniformLocation(program,'atlasTex'),0);
 const sizeLoc=gl.getUniformLocation(program,'uSize'),darkLoc=gl.getUniformLocation(program,'uDark');
 gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.clearColor(0,0,0,0);
 globe.prepend(canvas);
 const state={ready:false,tw:0,th:0,
  upload(source){try{
    if(!source)return false;const w=source.videoWidth||source.naturalWidth,h=source.videoHeight||source.naturalHeight;
    if(!w||!h)return false;
    gl.bindTexture(gl.TEXTURE_2D,texture);
    if(w!==this.tw||h!==this.th){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);this.tw=w;this.th=h}
    else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,source);
    if(!this.ready&&gl.getError()!==gl.NO_ERROR)throw Error('video texture upload failed');
    this.ready=true;document.documentElement.dataset.gpuStatus='ready';document.documentElement.classList.add('mobile-globe-gpu');return true;
   }catch(e){document.documentElement.dataset.gpuStatus='upload:'+e.message;disableMobileGPU();return false}},
  draw(){if(!this.ready||!globeW||!globeH)return;
   const ratio=Math.min(1.5,devicePixelRatio||1),w=globeW,h=globeH,cw=Math.round(w*ratio),ch=Math.round(h*ratio);
   if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;gl.viewport(0,0,cw,ch)}
   gl.clear(gl.COLOR_BUFFER_BIT);
   const tiles=homeTiles.filter(t=>t.geo&&t.b.style.opacity!=='0').sort((a,b)=>a.geo.z-b.geo.z);
   if(!tiles.length)return;
   gl.uniform2f(sizeLoc,tiles[0].geo.w,tiles[0].geo.h);gl.uniform1f(darkLoc,mode==='dark'?1:0);
   let n=0;const corners=[[0,0],[1,0],[0,1],[0,1],[1,0],[1,1]];
   // Same perspective, Euler rotations and scale as the existing CSS.
   for(const t of tiles){const g=t.geo,a=g.rx*Math.PI/180,b=g.ry*Math.PI/180,c=g.rz*Math.PI/180;
    const cx=Math.cos(a),sx=Math.sin(a),cy=Math.cos(b),sy=Math.sin(b),cz=Math.cos(c),sz=Math.sin(c);
    const col=t.id%10,row=Math.floor(t.id/10);
    for(const [u,v] of corners){
     const lx=(u-.5)*g.w,ly=(v-.5)*g.h,zz=ly*sx,yy=ly*cx,xx=lx*cy+zz*sy,z=-lx*sy+zz*cy;
     const q=1-z/1000,px=(xx*cz-yy*sz)*g.scale,py=(xx*sz+yy*cz)*g.scale;
     data[n++]=2*(g.sx*q+px)/w;data[n++]=-2*(g.sy*q+py)/h;data[n++]=q;
     data[n++]=(col+u)/10;data[n++]=(row+v)/8;data[n++]=u;data[n++]=v;
    }
   }
   gl.bufferSubData(gl.ARRAY_BUFFER,0,data.subarray(0,n));gl.drawArrays(gl.TRIANGLES,0,n/7);
  },
  canvas
 };
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();disableMobileGPU()},{once:true});return state;
 }catch(e){document.documentElement.dataset.gpuStatus='init:'+e.message;canvas.remove();return null}
}
function disableMobileGPU(){
 if(mobileGPU){mobileGPU.canvas.remove();mobileGPU=null}
 document.documentElement.classList.remove('mobile-globe-gpu');lastDraw=-1;
}
mobileGPU=createMobileGPU();

const wrap=(v,s)=>((v+s/2)%s+s)%s-s/2;
function updateGlobe(dt){const w=globeW,h=globeH;if(!w||!h)return;const mobileView=w<=1100&&h/w>1.25,scale=Math.max(.63,Math.min(1.04,mobileView?Math.max(w/1200,h/1320):w/1200)),tileW=144*scale*(mobileView?.93:1),tileH=192*scale*(mobileView?.93:1),px=168*scale,py=216*scale,R=440*scale,kappa=1.1,P=R*(1+kappa);phase+=reduced?0:dt*11;xSmooth+=(pointerX-xSmooth)*Math.min(1,dt*5);ySmooth+=(pointerY-ySmooth)*Math.min(1,dt*5);for(const tile of homeTiles){const {b,c,k,j,row,id}=tile;let v=wrap((j-3.5)*py+dragY+ySmooth,8*py),phi=v/R,visible=Math.abs(phi)<1.33,sx=0,sy=0,s=1,theta=0;if(visible){let u=wrap(k*px+dragX+(j%2?phase:-phase)+xSmooth,row*px),cp=Math.cos(phi);theta=-u/R/cp;let D=R*(kappa+cp*Math.cos(theta));visible=Math.abs(theta)<1.52&&D>R*.15;if(visible){s=P/D;sx=-R*cp*Math.sin(theta)*s;sy=R*Math.sin(phi)*s;visible=Math.abs(sx)<w/2+tileW*s&&Math.abs(sy)<h/2+tileH*s}}if(b._tileW!==tileW){b.style.width=tileW+'px';b.style.height=tileH+'px';b._tileW=tileW}if(b._isVisible!==visible){b.style.visibility=visible?'visible':'hidden';b.tabIndex=visible?0:-1;if(visible&&!b._isVisible&&!mobileGPU?.ready)crop(c,id);b._isVisible=visible}if(mobileGPU)tile.geo=null;if(visible){const edgeSize=1-(mobileView?.17:.10)*Math.pow(Math.abs(phi)/1.33,2);b.style.transform='translate(-50%,-50%) translate('+sx+'px,'+sy+'px) rotate('+(-theta*phi*27)+'deg) scale('+(s*edgeSize)+') perspective(1000px) rotateY('+theta*32+'deg) rotateX('+phi*28+'deg)';const z=Math.round(10+Math.abs(theta)*10);if(mobileGPU)tile.geo={sx,sy,scale:s*edgeSize,rz:-theta*phi*27,rx:phi*28,ry:theta*32,w:tileW-2,h:tileH-2,z};if(b._z!==z){b._z=z;b.style.zIndex=String(z)}}}}
globe.addEventListener('pointerdown',e=>{if(e.button!==0)return;const touch=e.pointerType==='touch';if(touch){pointerX=pointerY=xSmooth=ySmooth=0}drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:dragX,dy:dragY,moved:false,touch}});
globe.addEventListener('pointermove',e=>{if(e.pointerType!=='touch'){const r=globe.getBoundingClientRect();pointerX=reduced?0:(e.clientX-r.left-r.width/2)/r.width*24;pointerY=reduced?0:(e.clientY-r.top-r.height/2)/r.height*24}if(!drag||drag.id!==e.pointerId)return;let dx=e.clientX-drag.x,dy=e.clientY-drag.y;if((drag.touch&&drag.moved)||Math.hypot(dx,dy)>(drag.touch?2:5)){if(!drag.moved){drag.moved=true;globe.setPointerCapture(e.pointerId)}dragX=drag.dx+dx;dragY=drag.dy+dy;lastDrag=Date.now()}});
function endDrag(){if(drag?.moved)lastDrag=Date.now();drag=null}globe.addEventListener('pointerup',endDrag);globe.addEventListener('pointercancel',endDrag);globe.addEventListener('pointerleave',()=>{pointerX=0;pointerY=0;if(!drag?.moved)endDrag()});globe.addEventListener('wheel',e=>{e.preventDefault();dragX-=e.deltaX*.7;dragY-=e.deltaY*.45},{passive:false});
for(let k=0;k<17;k++){let f=FILMS[k],c=document.createElement('article');c.className='film-card'+([0,5,10,15].includes(k)?' tall':'');let panes=document.createElement('div');panes.className='panes';let ids=[k*4,k*4+1,k*4+2,k*4+3].filter(i=>!omitted.has(i)).slice(0,3);if(k===14)ids=[57,58,68];ids.forEach(i=>panes.append(shot(i)));if(ids.length===2)panes.lastElementChild.style.gridRow='span 2';c.append(panes);let title=document.createElement('div');title.className='card-title';let small=document.createElement('div');small.className='eyebrow';small.textContent=k===14?'PERSONAL / 02 FILMS':'FILM / '+String(k+1).padStart(2,'0');title.append(small,document.createTextNode(f.name));c.append(title);rail.append(c);workShots.set(c,Array.from(c.querySelectorAll('canvas'),canvas=>({c:canvas,i:Number(canvas.parentElement.dataset.idx)})))}
for(let i=0;i<2;i++){let g=document.createElement('div');g.className='logo-group';['logo1.png','logo2.png','logo3.png','logo4.png','logo5.png','murano.png'].forEach((v,j)=>{let img=document.createElement('img');img.src=v;img.alt=['DAMAC','Park View','Downtown City','Al Hayat Towers','Amwaj','Murano'][j];g.append(img)});if(i)g.setAttribute('aria-hidden','true');$('#logos').append(g)}
// Track visible film columns without reading every canvas rectangle every frame.
const workObserver=new IntersectionObserver(entries=>{
 for(const entry of entries){if(entry.isIntersecting){visibleWork.add(entry.target);if(page==='work')for(const {c,i} of workShots.get(entry.target)||[])crop(c,i)}else visibleWork.delete(entry.target)}
},{root:rail,rootMargin:'0px 80px',threshold:0});
for(const card of rail.children)workObserver.observe(card);
let railRestTimer=0;
function settleWorkRail(){
 if(!rail.clientWidth)return;
 const st=getComputedStyle(rail),inset=parseFloat(st.paddingLeft)||0,edge=rail.clientWidth-(parseFloat(st.paddingRight)||0);
 const scroll=rail.scrollLeft;const states=Array.from(rail.children,card=>{const x=card.offsetLeft-scroll;return [card,x<inset-2||x+card.offsetWidth>edge+2]});for(const [card,out] of states)card.classList.toggle('outside-rest',out)
 rail.classList.add('settled')
}
function animateWorkRail(){
 if(rail.classList.contains('settled'))rail.classList.remove('settled');clearTimeout(railRestTimer);railRestTimer=setTimeout(settleWorkRail,130)
}
rail.addEventListener('scroll',animateWorkRail,{passive:true});
rail.addEventListener('scrollend',settleWorkRail,{passive:true});
rail.addEventListener('pointerdown',()=>rail.classList.remove('settled'),{passive:true});
rail.addEventListener('pointerup',animateWorkRail,{passive:true});
rail.addEventListener('pointercancel',animateWorkRail,{passive:true});
new ResizeObserver(()=>settleWorkRail()).observe(rail);
function flipWork(direction){
 const first=rail.querySelector('.film-card');if(!first)return;
 const st=getComputedStyle(rail),step=first.getBoundingClientRect().width+parseFloat(st.columnGap||'0'),cols=parseInt(st.getPropertyValue('--rail-cols'),10)||1;
 const next=(Math.round(rail.scrollLeft/step)+direction*cols)*step;
 animateWorkRail();rail.scrollTo({left:Math.max(0,Math.min(rail.scrollWidth-rail.clientWidth,next)),behavior:reduced?'auto':'smooth'});
}
$('#prev').onclick=()=>flipWork(-1);$('#next').onclick=()=>flipWork(1);
let atmosphereToken=0;
function syncAtmosphere(){
 const token=++atmosphereToken,day=$('.day-world'),night=$('.night-world'),portraitDay=$('.day-portrait'),portraitNight=$('.night-portrait');
 const playing=document.hidden?[]:[mode==='dark'?night:day,...(page==='about'?[mode==='dark'?portraitNight:portraitDay]:[])];
 for(const video of playing)if(video&&!reduced)video.play().catch(()=>{});
 setTimeout(()=>{if(token!==atmosphereToken)return;for(const video of [day,night,portraitDay,portraitNight])if(video&&(reduced||!playing.includes(video)))video.pause()},document.hidden?0:1000)
}
function renderPage(){let hash=location.hash.slice(1);page=['about','work'].includes(hash)?hash:'home';$$('.view').forEach(el=>el.classList.toggle('active',el.id===page));$('.pagebar').hidden=page==='home';$('#page-title').textContent=page==='about'?'ABOUT ME':'MY WORK';window.scrollTo({top:0,behavior:'instant'});measureGlobe();lastDraw=-1;syncAtmosphere();syncAtlas()}
window.addEventListener('hashchange',()=>{if(opened)closeFilm(true);renderPage()});renderPage();
function setMode(next){mode=next;document.documentElement.dataset.mode=mode;try{localStorage.setItem('engace-mode',mode)}catch{};$$('.theme').forEach(b=>{b.textContent=mode==='dark'?'☀':'☾';b.setAttribute('aria-label',mode==='dark'?'Switch to light mode':'Switch to dark mode')});syncAtmosphere();lastDraw=-1;ensureTick();if(mode==='dark'){if(!reduced){let box=$('#burst');box.replaceChildren();for(let i=0;i<7;i++){let s=document.createElement('i');s.style.cssText='left:'+(70+i*4)+'%;top:'+(4+i*2)+'%;--size:'+(11+i%3*5)+'px;--dx:'+(-50+i*12)+'px;--dy:'+(85+i*19)+'px;--delay:'+(i*.065)+'s';box.append(s)}setTimeout(()=>box.replaceChildren(),1550)}}}
$$('.theme').forEach(b=>b.onclick=()=>setMode(mode==='dark'?'light':'dark'));try{setMode(localStorage.getItem('engace-mode')==='dark'?'dark':'light')}catch{setMode('light')}
const viewer=$('#viewer'),flight=$('#flight'),flightCanvas=flight.querySelector('canvas'),player=$('.player'),iframe=$('#film');
// Flight uses the actual perspective matrix of the moving tile, not its bounding box.
let closing=false,flightPose=null;
const identity=()=>new DOMMatrix();
function rectPose(r,w,h){return identity().translate(r.left,r.top).scale(r.width/w,r.height/h)}
function cardPose(b,w,h){
 if(b.classList.contains('tile')){
  const r=globe.getBoundingClientRect(),st=getComputedStyle(b);
  const m=new DOMMatrix(st.transform==='none'?'matrix(1,0,0,1,0,0)':st.transform);
  const bw=b.offsetWidth||w,bh=b.offsetHeight||h,ox=bw/2,oy=bh/2;
  return identity().translate(r.left+b.offsetLeft,r.top+b.offsetTop).translate(ox,oy).multiply(m).translate(-ox,-oy).scale(bw/w,bh/h);
 }
 return rectPose(b.getBoundingClientRect(),w,h);
}
function interpolatePose(a,b,t){
 let av=a.toFloat64Array(),bv=b.toFloat64Array();return new DOMMatrix(Array.from(av,(v,i)=>v+(bv[i]-v)*t))
}
function moveFlight(b,i,back=false){
 const token=++flightToken,w=b.offsetWidth||144,h=b.offsetHeight||192;ensureTick();
 const start=back?(flight.hidden?rectPose(player.getBoundingClientRect(),w,h):flightPose||rectPose(player.getBoundingClientRect(),w,h)):cardPose(b,w,h);
 flight.hidden=false;flight.dataset.idx=String(i);flight.style.width=w+'px';flight.style.height=h+'px';flight.style.transform=start.toString();flight.style.opacity='1';flightPose=start;if(mobileGPU&&page==='home')snapshotPreview();crop(flightCanvas,i);
 const startAt=performance.now(),duration=reduced?5:(back?850:760),dimmer=$('.dimmer');
 if(back){dimmer.getAnimations().forEach(a=>a.cancel());dimmer.style.opacity='1'}
 return new Promise(resolve=>{
  function frame(now){
   if(token!==flightToken){resolve(false);return}
   const t=Math.min(1,(now-startAt)/duration),ease=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
   const target=back?cardPose(b,w,h):rectPose(player.getBoundingClientRect(),w,h);
   flightPose=interpolatePose(start,target,ease);flight.style.transform=flightPose.toString();
   if(back){dimmer.style.opacity=String(1-Math.min(1,t/.85));if(getComputedStyle(b).visibility==='hidden'){flight.style.opacity=String(1-Math.max(0,(t-.65)/.35))}else flight.style.opacity='1'}
   if(t<1){requestAnimationFrame(frame);return}
   // Reveal the live tile in the same frame; its changing transform is already matched.
   if(back)b.style.opacity='';flight.hidden=true;flightPose=null;flight.style.opacity='';resolve(true);
  }
  requestAnimationFrame(frame);
 });
}
function openFilm(i,b){if(opened||closing)return;let m=filmFor(i);opened={i,b};b.style.opacity='0';$('#film-title').textContent=m.name;viewer.hidden=false;$('.dimmer').style.opacity='';player.style.animation='none';player.style.visibility='hidden';document.body.style.overflow='hidden';iframe.src='https://drive.google.com/file/d/'+m.id+'/preview';moveFlight(b,i).then(ok=>{if(ok&&opened?.i===i){player.style.visibility='visible';$('#close').focus({preventScroll:true})}})}
function closeFilm(immediate=false){if(!opened)return;let {i,b}=opened;opened=null;closing=true;iframe.src='about:blank';player.style.visibility='hidden';const finish=()=>{viewer.hidden=true;b.style.opacity='';document.body.style.overflow='';$('.dimmer').style.opacity='';closing=false;b.focus({preventScroll:true})};if(immediate||!b.offsetWidth){flightToken++;flight.hidden=true;flightPose=null;finish();return}moveFlight(b,i,true).then(ok=>{if(ok)finish()})}
$('#close').onclick=()=>closeFilm();$('.dimmer').onclick=()=>closeFilm();window.addEventListener('keydown',e=>{if(e.key==='Escape')closeFilm()});
// Render the atlas once per decoded source frame (15 FPS), not once per
// canvas or display refresh. About has no preview canvases, so stop that
// decoder and the JS render loop while the visitor reads the biography.
function ensureTick(){if(!animationFrame&&!document.hidden&&(page!=='about'||!$('#flight').hidden)){animationFrame=requestAnimationFrame(tick)}}
function syncAtlas(){
 if(document.hidden||page==='about'||reduced){atlas.pause()}
 else{atlas.play().catch(()=>{})}
 ensureTick()
}
function tick(now){
 animationFrame=0;
 if(document.hidden)return;
 const dt=Math.min(.05,(now-last)/1000);last=now;
 if(page==='home'){
   if(mobileGPU||!touchDevice||drag?.moved||now-lastGlobeUpdate>=30){
     const elapsed=lastGlobeUpdate?Math.min(.1,(now-lastGlobeUpdate)/1000):dt;
     lastGlobeUpdate=now;updateGlobe(elapsed)
   }
 }
 if(page!=='about'||!flight.hidden){
   const tm=atlas.readyState>=2&&!reduced?Math.floor(atlas.currentTime*15+.0001):-2;
   if(page==='home'&&mobileGPU){
    if(tm!==lastDraw){
     const source=atlas.readyState>=2&&!reduced?atlas:poster;
     if(source!==poster||(poster.complete&&poster.naturalWidth)){
      if(mobileGPU.upload(source)){lastDraw=tm;if(!flight.hidden&&snapshotPreview())crop(flightCanvas,Number(flight.dataset.idx))}
     }
    }
    mobileGPU?.draw();
   }else if(tm!==lastDraw&&snapshotPreview()){
    lastDraw=tm;
    if(page==='home'){for(const {b,c,id} of homeTiles)if(b._isVisible)crop(c,id)}
    else if(page==='work'){for(const card of visibleWork)for(const {c,i} of workShots.get(card)||[])crop(c,i)}
    if(!flight.hidden&&flight.dataset.idx!==undefined)crop(flightCanvas,Number(flight.dataset.idx))
   }
 }
 if(page!=='about'||!flight.hidden)ensureTick()
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&animationFrame){cancelAnimationFrame(animationFrame);animationFrame=0}lastDraw=-1;lastGlobeUpdate=0;syncAtlas();syncAtmosphere()});
document.addEventListener('pointerdown',()=>{syncAtlas();syncAtmosphere()},{once:true});
poster.addEventListener('load',()=>{lastDraw=-1;ensureTick()});
syncAtlas();
