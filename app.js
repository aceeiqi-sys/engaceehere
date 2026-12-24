'use strict';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const FILMS=window.FILMS, omitted=new Set([33,56,65,66]), atlas=$('#atlas'), poster=new Image();poster.src='preview.jpg';
const globe=$('#globe'),rail=$('#rail'),canvases=[],homeTiles=[],reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const filmFor=i=>FILMS[Math.floor(i/4)];
let dragX=0,dragY=0,pointerX=0,pointerY=0,xSmooth=0,ySmooth=0,phase=0,last=performance.now(),lastDraw=-1,lastDrag=0,drag=null,page='home',mode='light',opened=null,flightToken=0;
function crop(c,i,img=atlas.readyState>=2?atlas:poster){if(!img||(img===poster&&!poster.complete))return;try{c.getContext('2d',{alpha:false}).drawImage(img,(i%10)*144,Math.floor(i/10)*192,144,192,0,0,144,192)}catch{}}
function shot(i,cls='shot'){let b=document.createElement('button');b.type='button';b.className=cls;b.dataset.idx=i;b.setAttribute('aria-label','Play '+filmFor(i).name);let c=document.createElement('canvas');c.width=144;c.height=192;b.append(c);canvases.push({c,i,b});b.addEventListener('click',()=>{if(Date.now()-lastDrag>100)openFilm(i,b)});return b}
let state=62451;function rnd(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
const rows=Array.from({length:8},()=>[]),order=Array.from({length:18},(_,i)=>i).sort(()=>rnd()-.5);
order.forEach((p,k)=>{for(let j=0;j<4;j++){let i=p*4+j;if(!omitted.has(i))rows[(k+j*2)%8].push(i)}});
rows.forEach((row,j)=>{row.sort(()=>rnd()-.5);row.forEach((id,k)=>{let b=shot(id,'tile');b.setAttribute('aria-label','Open '+filmFor(id).name);let tag=document.createElement('span');tag.className='tag';tag.textContent=filmFor(id).name;b.append(tag);globe.append(b);homeTiles.push({b,k,j,row:row.length,id})})});
const wrap=(v,s)=>((v+s/2)%s+s)%s-s/2;
// Portrait desktop-site requests on phones keep the actual phone layout.
const coarse=matchMedia('(pointer:coarse)');
let device='desktop', lastLayoutWidth=0, inertiaX=0,inertiaY=0;
function classifyDevice(){
 const w=document.documentElement.clientWidth,h=window.innerHeight,short=Math.min(screen.width,screen.height);
 const phone=w<=600 || (w<=1250&&w/h<.69) || (coarse.matches&&short<600);
 const tablet=!phone&&((coarse.matches&&w<=1500)||(w<=1100&&w/h<1.18));
 device=phone?'phone':tablet?'tablet':'desktop';
 document.documentElement.dataset.device=device;
 document.documentElement.dataset.touch=coarse.matches?'true':'false';
 lastLayoutWidth=w;
}
classifyDevice();
addEventListener('resize',()=>{if(Math.abs(document.documentElement.clientWidth-lastLayoutWidth)>8)classifyDevice()},{passive:true});
addEventListener('orientationchange',()=>setTimeout(classifyDevice,180));
function setVisible(b,visible){
 if(b._visible!==visible){b._visible=visible;b.style.visibility=visible?'visible':'hidden';b.tabIndex=visible?0:-1;}
}
function updateTouchGlobe(dt,w,h){
 const isPhone=device==='phone',tw=Math.min(isPhone?252:220,Math.max(isPhone?84:115,w*(isPhone?.285:.18))),th=tw*1.333;
 const gap=tw*.15,px=tw+gap,py=th+gap;
 if(!drag){dragX+=inertiaX*dt;dragY+=inertiaY*dt;const d=Math.exp(-dt*6.8);inertiaX*=d;inertiaY*=d;}
 phase+=reduced?0:dt*Math.min(13,tw*.09);
 const availH=Math.max(h,py*4);
 // Loop entire rows beyond the visible screen, with gentle curvature and no pole cutoff.
 for(const {b,k,j,row} of homeTiles){
   const y=wrap((j-3.5)*py+dragY,8*py);
   const stagger=(j%2?px*.38:0);
   const x=wrap((k-(row-1)/2)*px+dragX+(j%2?phase:-phase)+stagger,row*px);
   const nx=Math.max(-1.4,Math.min(1.4,x/(w*.57))),ny=Math.max(-1.4,Math.min(1.4,y/(availH*.53)));
   const curvedX=x*(1+.055*Math.min(1,ny*ny)),curvedY=y*(1+.025*Math.min(1,nx*nx));
   const scale=1+.055*Math.min(1,nx*nx+ny*ny);
   const visible=Math.abs(curvedX)<w/2+tw*.72 && Math.abs(curvedY)<h/2+th*.72;
   if(b._tw!==tw){b._tw=tw;b.style.width=tw+'px';b.style.height=th+'px';}
   setVisible(b,visible);
   if(visible){b.style.transform='translate3d('+curvedX+'px,'+curvedY+'px,0) translate(-50%,-50%) rotate('+(-nx*ny*8)+'deg) scale('+scale+') perspective(850px) rotateY('+(-nx*12)+'deg) rotateX('+(ny*10)+'deg)';b.style.zIndex=String(10+Math.round(Math.abs(nx)*3));}
 }
}

function updateGlobe(dt){const w=globe.clientWidth,h=globe.clientHeight;if(!w||!h)return;if(device!=='desktop'){updateTouchGlobe(dt,w,h);return}const scale=Math.max(.63,Math.min(1.04,w/1200)),tileW=144*scale,tileH=192*scale,px=168*scale,py=216*scale,R=440*scale,kappa=1.1,P=R*(1+kappa);phase+=reduced?0:dt*11;xSmooth+=(pointerX-xSmooth)*Math.min(1,dt*5);ySmooth+=(pointerY-ySmooth)*Math.min(1,dt*5);for(const {b,k,j,row} of homeTiles){let v=wrap((j-3.5)*py+dragY+ySmooth,8*py),phi=v/R,visible=Math.abs(phi)<1.33,sx=0,sy=0,s=1,theta=0;if(visible){let u=wrap(k*px+dragX+(j%2?phase:-phase)+xSmooth,row*px),cp=Math.cos(phi);theta=-u/R/cp;let D=R*(kappa+cp*Math.cos(theta));visible=Math.abs(theta)<1.52&&D>R*.15;if(visible){s=P/D;sx=-R*cp*Math.sin(theta)*s;sy=R*Math.sin(phi)*s;visible=Math.abs(sx)<w/2+tileW*s&&Math.abs(sy)<h/2+tileH*s}}b.style.width=tileW+'px';b.style.height=tileH+'px';setVisible(b,visible);if(visible){b.style.transform='translate(-50%,-50%) translate('+sx+'px,'+sy+'px) rotate('+(-theta*phi*27)+'deg) scale('+s+') perspective(1000px) rotateY('+theta*32+'deg) rotateX('+phi*28+'deg)';b.style.zIndex=String(Math.round(10+Math.abs(theta)*10))}}}
globe.addEventListener('pointerdown',e=>{if(e.button!==0||!e.isPrimary)return;inertiaX=inertiaY=0;drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:dragX,dy:dragY,moved:false,lastX:e.clientX,lastY:e.clientY,lastT:performance.now(),vx:0,vy:0}});
globe.addEventListener('pointermove',e=>{
 const r=globe.getBoundingClientRect();
 if(e.pointerType==='mouse'){pointerX=reduced?0:(e.clientX-r.left-r.width/2)/r.width*24;pointerY=reduced?0:(e.clientY-r.top-r.height/2)/r.height*24;}
 if(!drag||drag.id!==e.pointerId)return;
 let dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 if(Math.hypot(dx,dy)>6||drag.moved){
 if(!drag.moved){drag.moved=true;try{globe.setPointerCapture(e.pointerId)}catch{}}
 dragX=drag.dx+dx;dragY=drag.dy+dy;lastDrag=Date.now();
 let t=performance.now(),dt=Math.max(10,t-drag.lastT);
 drag.vx=.65*drag.vx+.35*(e.clientX-drag.lastX)*1000/dt;drag.vy=.65*drag.vy+.35*(e.clientY-drag.lastY)*1000/dt;
 drag.lastX=e.clientX;drag.lastY=e.clientY;drag.lastT=t;
 }
},{passive:true});
function endDrag(e){if(drag&&e&&e.pointerId!==undefined&&drag.id!==e.pointerId)return;if(drag?.moved){lastDrag=Date.now();if(device!=='desktop'&&!reduced&&performance.now()-drag.lastT<95){inertiaX=Math.max(-650,Math.min(650,drag.vx));inertiaY=Math.max(-650,Math.min(650,drag.vy))}}drag=null;}
globe.addEventListener('pointerup',endDrag);globe.addEventListener('pointercancel',endDrag);globe.addEventListener('lostpointercapture',endDrag);globe.addEventListener('pointerleave',()=>{pointerX=0;pointerY=0;if(!drag?.moved)endDrag()});globe.addEventListener('wheel',e=>{e.preventDefault();dragX-=e.deltaX*.7;dragY-=e.deltaY*.45},{passive:false});
for(let k=0;k<17;k++){let f=FILMS[k],c=document.createElement('article');c.className='film-card'+([0,5,10,15].includes(k)?' tall':'');let panes=document.createElement('div');panes.className='panes';let ids=[k*4,k*4+1,k*4+2,k*4+3].filter(i=>!omitted.has(i)).slice(0,3);if(k===14)ids=[57,58,68];ids.forEach(i=>panes.append(shot(i)));if(ids.length===2)panes.lastElementChild.style.gridRow='span 2';c.append(panes);let title=document.createElement('div');title.className='card-title';let small=document.createElement('div');small.className='eyebrow';small.textContent=k===14?'PERSONAL / 02 FILMS':'FILM / '+String(k+1).padStart(2,'0');title.append(small,document.createTextNode(f.name));c.append(title);rail.append(c)}
for(let i=0;i<2;i++){let g=document.createElement('div');g.className='logo-group';['logo1.png','logo2.png','logo3.png','logo4.png','logo5.png','murano.png'].forEach((v,j)=>{let img=document.createElement('img');img.src=v;img.alt=['DAMAC','Park View','Downtown City','Al Hayat Towers','Amwaj','Murano'][j];g.append(img)});if(i)g.setAttribute('aria-hidden','true');$('#logos').append(g)}
$('#prev').onclick=()=>rail.scrollBy({left:-rail.clientWidth*.8,behavior:'smooth'});$('#next').onclick=()=>rail.scrollBy({left:rail.clientWidth*.8,behavior:'smooth'});
function renderPage(){let hash=location.hash.slice(1);page=['about','work'].includes(hash)?hash:'home';$$('.view').forEach(el=>el.classList.toggle('active',el.id===page));$('.pagebar').hidden=page==='home';$('#page-title').textContent=page==='about'?'01 / ABOUT':'02 / MY WORK';window.scrollTo({top:0,behavior:'instant'});if(page==='about'&&mode==='dark')$('.night-portrait').play().catch(()=>{})}
window.addEventListener('hashchange',()=>{if(opened)closeFilm(true);renderPage()});renderPage();
function setMode(next){mode=next;document.documentElement.dataset.mode=mode;try{localStorage.setItem('engace-mode',mode)}catch{};$$('.theme').forEach(b=>{b.textContent=mode==='dark'?'☀':'☾';b.setAttribute('aria-label',mode==='dark'?'Switch to light mode':'Switch to dark mode')});if(mode==='dark'){if(page==='about')$('.night-portrait').play().catch(()=>{});if(!reduced){let box=$('#burst');box.replaceChildren();for(let i=0;i<7;i++){let s=document.createElement('i');s.style.cssText='left:'+(70+i*4)+'%;top:'+(4+i*2)+'%;--size:'+(11+i%3*5)+'px;--dx:'+(-50+i*12)+'px;--dy:'+(85+i*19)+'px;--delay:'+(i*.065)+'s';box.append(s)}setTimeout(()=>box.replaceChildren(),1550)}}}
$$('.theme').forEach(b=>b.onclick=()=>setMode(mode==='dark'?'light':'dark'));try{setMode(localStorage.getItem('engace-mode')==='dark'?'dark':'light')}catch{setMode('light')}
const viewer=$('#viewer'),flight=$('#flight'),flightCanvas=flight.querySelector('canvas'),player=$('.player'),iframe=$('#film');
function moveFlight(a,b,i){let token=++flightToken;flight.hidden=false;crop(flightCanvas,i);flight.style.width=a.width+'px';flight.style.height=a.height+'px';let anim=flight.animate([{transform:'translate('+a.left+'px,'+a.top+'px) scale(1,1)',opacity:1},{transform:'translate('+b.left+'px,'+b.top+'px) scale('+b.width/a.width+','+b.height/a.height+')',opacity:1}],{duration:reduced?5:720,easing:'cubic-bezier(.22,.76,.28,1)',fill:'forwards'});return anim.finished.catch(()=>{}).then(()=>{if(token===flightToken){flight.hidden=true;flight.getAnimations().forEach(a=>a.cancel())}})}
function openFilm(i,b){if(opened)return;let m=filmFor(i);opened={i,b};let from=b.getBoundingClientRect();b.style.opacity='0';$('#film-title').textContent=m.name;viewer.hidden=false;player.style.visibility='hidden';document.body.style.overflow='hidden';let to=player.getBoundingClientRect();iframe.src='https://drive.google.com/file/d/'+m.id+'/preview';moveFlight(from,to,i).then(()=>{if(opened?.i===i){player.style.visibility='visible';$('#close').focus()}})}
function closeFilm(immediate=false){if(!opened)return;let {i,b}=opened;opened=null;iframe.src='about:blank';let from=player.getBoundingClientRect();player.style.visibility='hidden';let to=b.getBoundingClientRect();if(immediate||!to.width){flightToken++;flight.hidden=true;viewer.hidden=true;b.style.opacity='';document.body.style.overflow='';return}moveFlight(from,to,i).then(()=>{viewer.hidden=true;b.style.opacity='';document.body.style.overflow='';b.focus({preventScroll:true})})}
$('#close').onclick=()=>closeFilm();$('.dimmer').onclick=()=>closeFilm();window.addEventListener('keydown',e=>{if(e.key==='Escape')closeFilm()});
const homeCanvas=canvases.slice(0,homeTiles.length),workCanvas=canvases.slice(homeTiles.length);
if('IntersectionObserver' in window){let io=new IntersectionObserver(entries=>{for(let e of entries)e.target._onscreen=e.isIntersecting},{threshold:0});for(let item of workCanvas)io.observe(item.b)}
let lastPaint=0;
function tick(now){let dt=Math.min(.05,(now-last)/1000);last=now;if(page==='home')updateGlobe(dt);
 let tm=atlas.currentTime;
 if((tm!==lastDraw||lastDraw===-1)&&now-lastPaint>40){lastDraw=tm;lastPaint=now;let im=atlas.readyState>=2?atlas:poster;
   if(page==='home'){for(let {c,i,b} of homeCanvas)if(b._visible)crop(c,i,im)}
   else if(page==='work'){for(let {c,i,b} of workCanvas)if(b._onscreen!==false)crop(c,i,im)}
   if(opened&&!flight.hidden)crop(flightCanvas,opened.i,im);
 }requestAnimationFrame(tick)}
atlas.play().catch(()=>{});document.addEventListener('pointerdown',()=>atlas.play().catch(()=>{}),{once:true});requestAnimationFrame(tick);
