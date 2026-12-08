function RENDER_WORKER_MAIN(host) {
  'use strict';
  /* host (optional): main-thread fallback. {post(msg, transfer), castSrc, handler (filled in here)}.
     Without it this runs as a Web Worker and talks through self.postMessage / self.onmessage. */
  const post = host ? function (m, t) { host.post(m, t); } : function (m, t) { self.postMessage(m, t); };
  const CAST_SRC = host && host.castSrc ? host.castSrc : (typeof CAST_PART_SRC !== 'undefined' ? CAST_PART_SRC : undefined);
  let logTotal = 0; const logSeen = {};
  /* worker-side errors are invisible on a phone: relay console.error + uncaught errors to the page (diagnostics overlay) */
  function relay(level, text) {
    try {
      text = String(text).slice(0, 400);
      const k = text.slice(0, 60);
      logSeen[k] = (logSeen[k] | 0) + 1;
      if (logSeen[k] > 2 || logTotal++ > 60) return;
      post({ type: 'log', level: level, text: text });
    } catch (e) { /* never throw from the logger */ }
  }
  /* ?perf=1 (init message perf:true): timeline of cache builds and frame costs, posted with the stats message */
  let PERF = null, PERF2 = false;   // PERF2 (?perf=2): also rasterise after each battle part so its cost shows up in the rows
  let pxT = 0;
  const pxm = name => { if (!PERF2 || !g) return; flushCtx(g); const n = performance.now(); if (name) pf(name, pxT); pxT = n; };   // ?perf=2: fine-grained timing of one fx part (flush, then a row since the previous mark)
  const pf = (name, t0) => { if (PERF)PERF.push([name, Math.round((performance.now() - t0) * 10) / 10, Math.round(performance.timeOrigin + performance.now())]); };
  /* Canvas 2D (CPU, willReadFrequently) records its strokes and rasterises them lazily at the first read/draw. A 1x1 read forces it now,
     so the cost of a cache build lands inside the build (measurable, schedulable) and not in the first frame that draws it. */
  const flushCtx = x => { try { x.getImageData(0, 0, 1, 1); } catch (e) { /* tainted or lost: skip */ } };
  if (!host) {
    const ce = console.error;
    console.error = function () { ce.apply(console, arguments); relay('error', Array.prototype.map.call(arguments, function (a) { return a && a.stack ? a.stack : String(a); }).join(' ')); };
    self.onerror = function (msg, src, line, col, err) { relay('error', 'uncaught: ' + msg + ' @' + line + ':' + col); };
    self.onunhandledrejection = function (ev) { relay('error', 'unhandled rejection: ' + (ev && ev.reason && (ev.reason.stack || ev.reason))); };
  }

  /* ================= Doodle pen kit ================= */
  const PAPER='#fffaf0', INK='#2b1a4a';
  let ctx, seed=1, T=0, BLINK=false;
  const W=(f=1,p=0)=>Math.sin(T*f+p);
  const R=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
  const J=a=>(R()-.5)*a;
  const PI=Math.PI;
  const ell=(cx,cy,rx,ry,n=24,a0=0,a1=PI*2)=>Array.from({length:n+1},(_,i)=>{const a=a0+(a1-a0)*i/n;return [cx+Math.cos(a)*rx,cy+Math.sin(a)*ry];});
  const ellR=(cx,cy,rx,ry,rot,n=20)=>ell(0,0,rx,ry,n).map(([x,y])=>[cx+x*Math.cos(rot)-y*Math.sin(rot),cy+x*Math.sin(rot)+y*Math.cos(rot)]);
  const mir=pts=>pts.map(([x,y])=>[200-x,y]);
  function rectPts(x1,y1,x2,y2){const p=[];const seg=(ax,ay,bx,by)=>{const n=Math.max(1,Math.round(Math.hypot(bx-ax,by-ay)/12));for(let i=0;i<n;i++)p.push([ax+(bx-ax)*i/n,ay+(by-ay)*i/n]);};
    seg(x1,y1,x2,y1);seg(x2,y1,x2,y2);seg(x2,y2,x1,y2);seg(x1,y2,x1,y1);return p;}
  function starPts(cx,cy,Ro,Ri,n=5,rot=-PI/2){const p=[];for(let i=0;i<n*2;i++){const r=i%2?Ri:Ro,a=rot+i*PI/n;p.push([cx+Math.cos(a)*r,cy+Math.sin(a)*r]);}return p;}
  function heartPts(cx,cy,s){return Array.from({length:24},(_,i)=>{const t=i/24*PI*2;return [cx+s*Math.sin(t)**3,cy-s/16*(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))];});}
  function cloudPts(cx,cy,rx,ry,b=4.5,amp=.13){return Array.from({length:49},(_,i)=>{const a=i/48*PI*2,r=1+amp*Math.abs(Math.sin(a*b));return [cx+Math.cos(a)*rx*r,cy+Math.sin(a)*ry*r];});}
  
  function trace(pts,closed,j=2.6){
    const p=pts.map(([x,y])=>[x+J(j),y+J(j)]);
    const sharp=pts.length<14;
    if(closed){
      p.push([p[0][0]+J(3),p[0][1]+J(3)]);
      if(sharp){const a=p[0],b=p[1];p.push([a[0]+(b[0]-a[0])*.25,a[1]+(b[1]-a[1])*.25]);}
      else p.push([p[1][0]+J(3),p[1][1]+J(3)]);
    }
    ctx.beginPath();ctx.moveTo(p[0][0],p[0][1]);
    if(sharp){for(let i=1;i<p.length;i++)ctx.lineTo(p[i][0],p[i][1]);}
    else{for(let i=1;i<p.length-1;i++){const mx=(p[i][0]+p[i+1][0])/2,my=(p[i][1]+p[i+1][1])/2;ctx.quadraticCurveTo(p[i][0],p[i][1],mx,my);}
      ctx.lineTo(p[p.length-1][0],p[p.length-1][1]);}
  }
  /* ---- CRAYON (bút sáp) pen kit: thick two-pass outlines, soft wax base under a coarse hatch. Plain colours only
     (pattern strokes were ~3x slower on CPU raster); the wax grain is ONE pass per cached layer/sprite (see waxGrain). ---- */
  let OUTLINE_K=1; // >1 while building hero/mob/boss sprites: bolder ink outlines so characters pop off the scene
  let WASH=0.4;    // colour wash under the hatch (default shape tint alpha); raised while painting character portraits (dialog / HUD icons) so they are not pale
  function line(pts,color=INK,w=2.6,closed=false){
    if(color===INK)w*=OUTLINE_K;
    ctx.strokeStyle=color;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.lineWidth=w*1.25;trace(pts,closed,2.2);ctx.stroke();
    ctx.lineWidth=w*.6;trace(pts,closed,3.4);ctx.stroke();
  }
  function poly(pts){ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();}
  function fill(pts,color,j=1.5){ctx.beginPath();pts.forEach(([x,y],i)=>{x+=J(j);y+=J(j);i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.closePath();ctx.fillStyle=color;ctx.fill();}
  function hatch(pts,color,angle=.8,gap=5,w=2.4){
    ctx.save();poly(pts);ctx.clip();
    ctx.strokeStyle=color;ctx.lineWidth=w*1.5;ctx.lineCap='round';
    const c=Math.cos(angle),s=Math.sin(angle);gap*=.85;
    // only cover the shape's bounding circle, and stroke all hatch lines in ONE call
    let a=1e9,b=1e9,e=-1e9,f=-1e9;
    for(const [x,y] of pts){if(x<a)a=x;if(x>e)e=x;if(y<b)b=y;if(y>f)f=y;}
    const cx=(a+e)/2,cy=(b+f)/2,r=Math.hypot(e-a,f-b)/2+4;
    ctx.beginPath();
    for(let d=-r;d<r;d+=gap){
      const x0=cx-c*r-s*d+J(3),y0=cy-s*r+c*d+J(3),x1=cx+c*r-s*d+J(3),y1=cy+s*r+c*d+J(3);
      ctx.moveTo(x0,y0);ctx.quadraticCurveTo((x0+x1)/2+J(5),(y0+y1)/2+J(5),x1,y1);
    }
    ctx.stroke();ctx.restore();
  }
  function shade(pts,color,yFrom,angle=-.8,gap=7){ctx.save();ctx.beginPath();ctx.rect(0,yFrom,200,200);ctx.clip();hatch(pts,color,angle,gap,2);ctx.restore();}
  function shape(pts,color,o={}){
    if(o.opaque!==false) fill(pts,PAPER,0);
    // soft wax base layer (clipped, alpha); an explicit o.tint ('ff' = solid mouth, '10' = faint fur...) is honoured as-is
    const ba=o.tint?parseInt(o.tint,16)/255:WASH;   // authored tints win (faint fur stays faint); default .4
    if(ba>0.01){ctx.save();poly(pts);ctx.clip();ctx.globalAlpha=ba;ctx.fillStyle=color;ctx.fill();ctx.restore();}
    if(!o.noHatch) hatch(pts,color,o.angle!=null?o.angle:.8,o.gap!=null?o.gap:5,o.hw!=null?o.hw:2.4);
    line(pts,o.ink||INK,o.w!=null?o.w:2.8,true);
  }
  /* Wax grain: a 96x96 streaky-noise tile of PAPER-coloured specks (alpha = how much colour is scraped away).
     Sprites/icons: 'destination-out' once at cache time (the scene shows through, like wax on rough paper).
     Floors/backdrops: 'source-over' paper specks once per layer build. Nothing is applied per frame. */
  const GN=96;
  let GRAIN=null;
  function grainTile(){
    if(GRAIN) return GRAIN;
    const c=new OffscreenCanvas(GN,GN),g2=c.getContext('2d'),im=g2.createImageData(GN,GN);
    let q=12345;const r=()=>{q=(q*16807)%2147483647;return q/2147483647;};
    const row=Array.from({length:GN},()=>r());
    for(let y=0;y<GN;y++)for(let x=0;x<GN;x++){
      const v=r()*.6+row[(y+(x>>3))%GN]*.4,i=(y*GN+x)*4;
      im.data[i]=255;im.data[i+1]=250;im.data[i+2]=240;im.data[i+3]=v>.68?225:v*60;
    }
    g2.putImageData(im,0,0);
    return GRAIN=c;
  }
  let grainScale=1;  // device px per tile px: ~1 at the 1.5 backing scale, set by applySize
  function waxGrain(cx,w,h,shift,mode,alpha,gs){
    try{
      gs=gs||grainScale;
      const pat=cx.createPattern(grainTile(),'repeat'),dx=(shift%5)*7,dy=(shift%3)*11;  // grain shifts with the boil
      cx.save();
      try{
        cx.setTransform(gs,0,0,gs,dx,dy);   // pattern lives in user space: no DOMMatrix / pattern.setTransform needed
        cx.globalCompositeOperation=mode;cx.globalAlpha=alpha;cx.fillStyle=pat;
        cx.fillRect(-dx/gs-1,-dy/gs-1,w/gs+2,h/gs+2);
      }finally{cx.restore();}
    }catch(e){/* a grain failure only skips the grain */}
  }
  const blob=(cx,cy,rx,ry,color,o={})=>shape(ell(cx,cy,rx,ry,o.n||24),color,o);
  function dot(x,y,r,color=INK){ctx.beginPath();ctx.arc(x+J(.8),y+J(.8),r,0,7);ctx.fillStyle=color;ctx.fill();}
  function eye(x,y,r,o={}){
    if(BLINK&&!o.noBlink){line(ell(x,y,r,r*.4,8,.15,PI-.15),INK,2.6);return;}
    const [lx,ly]=o.look||[r*.18*W(.7),0];
    fill(ell(x,y,r,r,16),'#fff',.8);
    if(o.iris) hatch(ell(x+lx,y+ly,r*.62,r*.62,12),o.iris,.4,2.2,2);
    if(o.slit) fill(ell(x+lx,y+ly,r*.16,r*.5,8),INK,.4);
    else dot(x+lx,y+ly,r*(o.pupil||(o.iris?.3:.5)),INK);
    dot(x+lx+r*.2,y+ly-r*.25,Math.max(1.2,r*.14),'#fff');
    line(ell(x,y,r,r,16),INK,o.w||2.2,true);
  }
  const smile=(x,y,w,d=.55,c=INK,lw=2.6)=>line(ell(x,y,w,w*d,10,.2,PI-.2),c,lw);
  const frown=(x,y,w,d=.5,c=INK,lw=2.6)=>line(ell(x,y+w*d,w,w*d,10,PI+.25,2*PI-.25),c,lw);
  const happyEye=(x,y,w,c=INK)=>line(ell(x,y+w*.4,w,w*.75,8,PI+.2,2*PI-.2),c,3);
  const cheek=(x,y)=>hatch(ell(x,y,7,4.5,10),'#ff8787',.3,2.2,1.8);
  function fangs(x,y,dxs,s=5){dxs.forEach(dx=>{const t=[[x+dx-s,y],[x+dx,y+s*2.1],[x+dx+s,y]];fill(t,'#fff',.5);line(t,INK,1.5,true);});}
  const shadow=(cx=100,w=60,y=185)=>hatch(ell(cx,y,w,6,16),'rgba(43,26,74,.3)',.3,4,1.4);
  function sparkle(x,y,s,c='#fab005'){line([[x-s,y],[x+s,y]],c,2.2);line([[x,y-s],[x,y+s]],c,2.2);}
  function txt(t,x,y,size,color,rot=0){ctx.save();ctx.translate(x,y);ctx.rotate(rot+J(.05));
    ctx.font=`bold ${size}px "Comic Sans MS","Chalkboard SE",Roboto,sans-serif`;ctx.fillStyle=color;ctx.textAlign='center';ctx.fillText(t,0,0);ctx.restore();}
  
  /* ================= VILLAINS ================= */
  const VILLAINS=[
  {name:'Gloomo – Vua Slime',desc:'Cục slime tím một mắt, muốn biến cả vương quốc thành thạch nhầy.',draw(){
    shadow(100,70);
    line([[176,70],[173,126],[170,182]],INK,4);line([[176,70],[173,126],[170,182]],'#a0622e',2);
    blob(177,58,11,11,'#22c76a',{angle:-.7,gap:3,n:16});
    for(let i=0;i<6;i++){const a=i/6*PI*2+T*2;line([[177+Math.cos(a)*15,58+Math.sin(a)*15],[177+Math.cos(a)*22,58+Math.sin(a)*22]],'#22c76a',1.6);}
    const body=ell(100,172,70,116,26,PI,PI*2);for(let x=170;x>=30;x-=10)body.push([x,172+6*Math.sin(x/9)]);
    shape(body,'#8a4dff');shade(body,'#4b1fa0',140);
    fill(ell(62,92,7,13,12),'rgba(255,255,255,.8)');
    eye(100,112,28,{iris:'#ffb300',slit:true});
    line([[66,66],[100,80],[134,66]],INK,7);
    const m=[[70,146],[85,156],[100,159],[115,156],[130,146],[100,152]];shape(m,'#3a1a55',{noHatch:true,tint:'ff'});
    fangs(100,151,[-11,11]);
    shape([[70,66],[68,32],[86,48],[100,22],[114,48],[132,32],[130,66]],'#ffbe1a',{angle:-.9,gap:3.4});
    blob(100,54,6,6,'#ff3d6e',{gap:2,n:10});
    blob(32,128,14,12,'#8a4dff',{gap:4});blob(170,128,14,12,'#8a4dff',{gap:4});
  }},
  {name:'Mụ Mây Giông',desc:'Đám mây cáu kỉnh, đi đến đâu là mưa sấm sét làm hỏng buổi dã ngoại.',draw(){
    [[52,140],[68,150],[138,142],[152,152],[120,160],[84,135],[160,128]].forEach(([x,y],i)=>{const yy=128+((y-128+T*70+i*9)%62);line([[x-(yy-128)*.3,yy],[x-4-(yy-128)*.3,yy+12]],'#339af0',2.2);});
    const zap=(T%1.7)<.5;
    if(zap) shape([[96,128],[78,162],[94,160],[84,194],[118,150],[102,152],[112,128]],'#fcc419',{gap:3,angle:-.5});
    const c=cloudPts(100,86,70,44);shape(c,'#5c6f91');shade(c,'#3b4a66',100);
    eye(76,84,13,{iris:'#e03131'});eye(124,84,13,{iris:'#e03131'});
    line([[58,62],[90,72]],INK,5);line([[110,72],[142,62]],INK,5);
    const m=[[76,120],[88,110],[100,108],[112,110],[124,120],[100,115]];shape(m,'#2b2f4a',{noHatch:true,tint:'ff'});
    line([[85,114],[89,118],[93,112],[97,117],[101,111],[105,117],[109,112],[113,118],[116,114]],'#fff',1.8);
    if(zap) txt('ĐÙNG!',40,30,18+(T%1.7)*14,'#e8590c',-.2);
  }},
  {name:'Tiến sĩ Bu Lông',desc:'Robot sắt gỉ một mắt đỏ, chuyên chế tạo máy ăn trộm đồ chơi.',draw(){
    shadow(100,55);
    shape(rectPts(75,158,92,180),'#495057',{gap:4});shape(rectPts(108,158,125,180),'#495057',{gap:4});
    shape(rectPts(66,176,98,188),'#343a40',{gap:3});shape(rectPts(102,176,134,188),'#343a40',{gap:3});
    line([[66,122],[42,140],[36,160]],INK,5);line([[28,168],[36,158],[44,170]],INK,3.5);
    line([[134,122],[160,104],[168,84]],INK,5);line([[160,78],[168,86],[178,76]],INK,3.5);
    shape(rectPts(64,108,136,164),'#868e96');
    shape(rectPts(84,120,116,148),'#e9ecef',{noHatch:true});
    dot(92,134,4,'#e03131');dot(100,134,4,'#fab005');dot(108,134,4,'#40c057');
    [[70,114],[130,114],[70,158],[130,158]].forEach(([x,y])=>dot(x,y,2.5));
    shape(rectPts(92,98,108,110),'#495057',{gap:3});
    line([[100,46],[100,24]],INK,3);blob(100,20,6,6,'#e03131',{gap:2,n:10});
    shape(rectPts(54,44,146,102),'#adb5bd');
    blob(54,74,6,10,'#868e96',{gap:3,n:12});blob(146,74,6,10,'#868e96',{gap:3,n:12});
    blob(100,72,22,15,'#ffffff',{noHatch:true});
    blob(100,73,11,11,'#e03131',{gap:2.2,n:14});dot(100,73,4);dot(103,69,1.8,'#fff');
    line([[70,52],[100,62],[130,52]],INK,6);
    shape(rectPts(80,88,120,98),'#343a40',{gap:3});
    [88,96,104,112].forEach(x=>line([[x,89],[x,97]],'#dee2e6',1.5));
  }},
  {name:'Bá Tước Dơi Đêm',desc:'Thức cả đêm để lẻn vào giấc mơ của mọi người và đổi chúng thành ác mộng.',draw(){
    shadow(100,50);
    const w=[[72,100],[20,62],[28,92],[8,104],[30,116],[18,138],[46,134],[72,140]];
    shape(w,'#4b2c7a',{gap:4});shape(mir(w),'#4b2c7a',{gap:4});
    shape([[68,112],[132,112],[150,180],[100,170],[50,180]],'#c92a2a');
    shape([[72,98],[66,56],[92,84]],'#3b2b55',{gap:3.5});shape(mir([[72,98],[66,56],[92,84]]),'#3b2b55',{gap:3.5});
    blob(100,124,38,40,'#3b2b55',{gap:4});
    eye(86,110,11,{iris:'#fab005',slit:true});eye(114,110,11,{iris:'#fab005',slit:true});
    line([[70,94],[94,104]],'#f1f3f5',4);line([[106,104],[130,94]],'#f1f3f5',4);
    line(ell(100,132,12,6,8,.2,PI-.2),'#f1f3f5',2.4);
    fangs(100,136,[-6,6],3.5);
    blob(100,160,6,6,'#fcc419',{gap:2,n:10});
  }},
  {name:'Ma Lém Lỉnh',desc:'Con ma tinh nghịch chuyên tắt đèn, giấu dép và lè lưỡi trêu người.',draw(){
    shadow(100,40,190);
    const g=ell(100,95,55,60,20,PI,PI*2);
    g.push([157,130],[155,165]);for(let x=145;x>=45;x-=10)g.push([x,165+8*Math.sin(x/7)]);g.push([45,130]);
    blob(36,122,14,9,'#748ffc',{gap:7});blob(165,104,14,9,'#748ffc',{gap:7});
    shape(g,'#748ffc',{gap:8,tint:'22'});
    fill(ell(82,95,9,13,12),INK);fill(ell(118,95,9,13,12),INK);dot(85,90,2.5,'#fff');dot(121,90,2.5,'#fff');
    line([[70,76],[90,82]],INK,3.5);line([[110,82],[130,76]],INK,3.5);
    blob(100,128,14,12,'#862e9c',{noHatch:true,tint:'ff'});
    blob(106,140,8,9,'#f783ac',{gap:2.5,n:12});
    txt('BÙ!',156,50,22,'#4263eb',.2);
  }},
  {name:'Rồng Khè Lửa',desc:'Rồng con hay giận dỗi, khè lửa nướng cháy hết bánh quy của làng.',draw(){
    shadow(90,60);
    shape([[60,162],[22,152],[12,128],[32,146],[62,148]],'#e8590c',{gap:4});
    shape([[12,130],[4,112],[24,128]],'#fab005',{gap:3});
    shape([[70,112],[40,60],[58,72],[70,54],[84,76],[92,100]],'#d9480f',{gap:4});
    blob(68,176,14,8,'#e8590c',{gap:4});blob(110,176,14,8,'#e8590c',{gap:4});
    blob(86,140,42,36,'#e8590c');blob(94,146,22,26,'#ffd43b',{gap:4});
    [[66,108],[56,124]].forEach(([x,y])=>shape([[x-6,y+4],[x-12,y-10],[x+4,y-4]],'#fab005',{gap:3}));
    shape([[80,62],[72,32],[94,56]],'#fff3bf',{gap:3});shape([[104,54],[110,26],[120,60]],'#fff3bf',{gap:3});
    blob(100,84,36,30,'#e8590c');blob(132,94,22,16,'#e8590c');
    dot(146,88,2.4);dot(140,91,2.4);
    eye(104,76,10,{iris:'#ffd43b',slit:true});line([[90,62],[116,70]],INK,5);
    line([[116,104],[138,106],[152,100]],INK,2.6);fangs(130,105,[-6,6],3.5);
    ctx.save();ctx.translate(154,96);ctx.scale(.75+.3*Math.abs(W(9)),1+.15*W(13));ctx.translate(-154,-96);
    shape([[154,96],[172,80],[168,90],[192,76],[184,92],[198,96],[184,102],[192,118],[168,104],[172,114]],'#ff922b',{gap:3});
    shape([[156,96],[172,89],[182,96],[172,103]],'#ffd43b',{gap:2.5});
    ctx.restore();
  }},
  {name:'Nhện Tơ Rối',desc:'Giăng tơ chằng chịt khắp thư viện để không ai đọc được truyện cổ tích.',draw(){
    for(let a=0;a<=PI/2+.01;a+=PI/10)line([[0,0],[Math.cos(a)*90,Math.sin(a)*90]],'#ced4da',1.2);
    [30,55,80].forEach(r=>line(ell(0,0,r,r,6,0,PI/2),'#ced4da',1.2));
    line([[100,0],[100,72]],'#868e96',1.6);
    [-1,1].forEach(s=>{for(let i=0;i<4;i++){
      line([[100+s*28,100+i*10],[100+s*(62+i*4),70+i*22],[100+s*(82+i*2),112+i*22]],INK,4);}});
    blob(100,112,40,44,'#343a40',{gap:3.5});
    shape([[92,136],[108,136],[100,146]],'#e03131',{gap:2});shape([[92,156],[108,156],[100,146]],'#e03131',{gap:2});
    eye(88,100,10,{iris:'#e03131'});eye(112,100,10,{iris:'#e03131'});
    eye(76,82,5);eye(124,82,5);
    line([[74,90],[94,94]],'#f1f3f5',3);line([[106,94],[126,90]],'#f1f3f5',3);
    line(ell(100,118,10,5,8,.2,PI-.2),'#f1f3f5',2.2);fangs(100,122,[-6,6],3.5);
  }},
  {name:'Bí Ngô Quỷ',desc:'Quả bí ngô cười nham hiểm, đêm nào cũng lăn đi trộm kẹo của trẻ con.',draw(){
    shadow(100,68);
    line([[104,62],[118,48],[130,54],[124,62],[116,58]],'#5c940d',2.4);
    shape([[93,80],[90,56],[104,50],[110,58],[106,80]],'#5c940d',{gap:3});
    blob(68,128,38,50,'#f76707');blob(132,128,38,50,'#f76707');blob(100,128,34,54,'#fd7e14');
    const le=[[62,98],[92,110],[68,116]];
    fill(le,'#3b1f0b',0);hatch(le,'#ffd43b',.5,4,1.6);line(le,INK,2.2,true);
    fill(mir(le),'#3b1f0b',0);hatch(mir(le),'#ffd43b',.5,4,1.6);line(mir(le),INK,2.2,true);
    const n=[[95,124],[105,124],[100,116]];fill(n,'#3b1f0b',0);line(n,INK,2,true);
    const m=[[62,136],[72,144],[80,138],[90,148],[100,140],[110,148],[120,138],[128,144],[138,136],[132,158],[116,152],[100,162],[84,152],[68,158]];
    fill(m,'#3b1f0b',0);hatch(m,'#ffd43b',.5,4,1.6);line(m,INK,2.4,true);
  }},
  {name:'Cá Mập Răng Cưa',desc:'Hải tặc chột mắt của đại dương, chuyên cướp vỏ sò lấp lánh.',draw(){
    [160,174].forEach((y,k)=>line(Array.from({length:21},(_,i)=>[i*10,y+4*Math.sin(i*1.3+k+T*3*(k?-1:1))]),'#339af0',2));
    shape([[95,74],[112,36],[126,74]],'#5c7cfa',{gap:4});
    const b=[[178,96],[160,78],[130,70],[100,70],[70,78],[45,92],[30,100],[10,68],[22,104],[12,140],[34,118],[60,128],[100,134],[140,128],[166,116],[176,104]];
    shape(b,'#5c7cfa');
    const belly=[[60,124],[100,130],[140,124],[164,114],[150,110],[100,116],[62,114]];fill(belly,'#fff',0);line(belly,INK,1.8,true);
    shape([[98,112],[84,142],[118,120]],'#4c6ef5',{gap:4});
    [110,117,124].forEach(x=>line([[x,86],[x-3,94],[x,102]],INK,2));
    const m=[[178,98],[148,104],[150,116],[170,118]];fill(m,'#5f1d2b',0);line(m,INK,2.4,true);
    [[152,104],[160,103],[168,101]].forEach(([x,y])=>{const t=[[x-4,y],[x,y+7],[x+4,y-1]];fill(t,'#fff',.4);line(t,INK,1.2,true);});
    [[156,116],[164,117]].forEach(([x,y])=>{const t=[[x-4,y],[x,y-7],[x+4,y]];fill(t,'#fff',.4);line(t,INK,1.2,true);});
    line([[112,74],[140,88],[170,92]],INK,2.2);
    fill(ell(140,88,10,9,12),INK);line([[126,76],[154,82]],INK,4.5);
    txt('☠',64,100,18,INK,0);
  }},
  {name:'Phù Thủy Mèo Mun',desc:'Cô mèo đen kiêu kỳ, vẫy đũa phép biến sữa của mọi người thành nước ớt.',draw(){
    shadow(100,50);
    line([[130,172],[160,166],[172,140],[160,120],[150,128]],'#343a40',7);
    blob(100,150,38,30,'#343a40',{gap:3.5});
    line([[126,150],[150,124]],'#8a5a32',3.5);shape(starPts(154,118,10,4.5),'#fcc419',{gap:2.5});
    sparkle(170,104,4);sparkle(140,102,3);
    blob(128,150,8,7,'#343a40',{gap:3,n:12});
    shape([[66,92],[62,56],[88,76]],'#343a40',{gap:3.5});shape(mir([[66,92],[62,56],[88,76]]),'#343a40',{gap:3.5});
    blob(100,102,40,34,'#343a40',{gap:3.5});
    blob(100,70,52,9,'#7048e8',{gap:4});
    shape([[74,68],[94,22],[114,6],[110,24],[126,68]],'#7048e8',{gap:4});
    shape([[78,58],[122,58],[124,67],[76,67]],'#fab005',{gap:3});
    shape(starPts(102,42,7,3),'#fcc419',{gap:2});
    eye(84,102,11,{iris:'#94d82d',slit:true});eye(116,102,11,{iris:'#94d82d',slit:true});
    line([[72,94],[96,92]],INK,4);line([[104,92],[128,94]],INK,4);
    fill([[96,114],[104,114],[100,119]],'#f783ac',.3);
    line([[90,121],[95,125],[100,120],[105,125],[110,121]],'#f1f3f5',2);
    [[-1,0],[1,0]].forEach(([s])=>{line([[100+s*22,116],[100+s*44,112]],'#f1f3f5',1.5);line([[100+s*22,120],[100+s*44,122]],'#f1f3f5',1.5);});
  }},
  ];
  
  /* ================= HEROES ================= */
  const HEROES=[
  {name:'Bé Sao Sáng',desc:'Ngôi sao rơi xuống trái đất, dùng ánh sáng xua tan bóng tối của Bá Tước Dơi.',draw(){
    shadow(100,50);
    shape([[72,100],[128,100],[152,182],[100,172],[48,182]],'#fa5252');
    shape(starPts(100,108,72,34),'#fcc419',{gap:4});
    eye(86,104,10,{pupil:.55});eye(114,104,10,{pupil:.55});
    smile(100,118,10);cheek(76,120);cheek(124,120);
    sparkle(30,40,4+3*Math.abs(W(5))) ;sparkle(170,50,4+3*Math.abs(W(5,1)),'#ff922b');sparkle(166,150,3+3*Math.abs(W(5,2)));sparkle(36,150,3+3*Math.abs(W(5,3)),'#ff922b');
  }},
  {name:'Thỏ Cà Rốt',desc:'Chú thỏ bé nhưng gan dạ, thanh kiếm cà rốt giòn tan là vũ khí bí mật.',draw(){
    shadow(100,50);
    shape(ellR(84,42,11,32,-.15),'#adb5bd',{gap:8,tint:'10'});fill(ellR(84,46,5,22,-.15),'#ffc9c9');
    shape(ellR(116,42,11,32,.15),'#adb5bd',{gap:8,tint:'10'});fill(ellR(116,46,5,22,.15),'#ffc9c9');
    blob(82,180,14,7,'#adb5bd',{gap:8,tint:'10'});blob(118,180,14,7,'#adb5bd',{gap:8,tint:'10'});
    blob(100,148,34,32,'#adb5bd',{gap:8,tint:'10'});
    shape([[78,118],[122,118],[120,128],[80,128]],'#fa5252',{gap:3});shape([[112,126],[122,146],[106,138]],'#fa5252',{gap:3});
    blob(100,92,36,32,'#adb5bd',{gap:8,tint:'10'});
    eye(88,88,8,{pupil:.6});eye(112,88,8,{pupil:.6});
    fill(ell(100,100,4,3,8),'#f783ac');line([[94,106],[100,103],[106,106]],INK,2.2);
    const t=rectPts(96,105,104,113);fill(t,'#fff',0);line(t,INK,1.5,true);
    cheek(78,102);cheek(122,102);
    shape([[144,144],[156,144],[150,58]],'#ff922b',{gap:3.5,angle:-.3});
    [[150,140],[150,120],[150,100]].forEach(([x,y])=>line([[x-4,y],[x+3,y-2]],INK,1.6));
    line([[148,146],[138,166]],'#40c057',3);line([[150,146],[150,170]],'#40c057',3);line([[152,146],[162,166]],'#40c057',3);
    blob(142,142,9,8,'#adb5bd',{gap:8,tint:'10',n:12});
  }},
  {name:'Robot Bíp',desc:'Robot tí hon thân thiện, sửa lại mọi đồ chơi mà Tiến sĩ Bu Lông làm hỏng.',draw(){
    shadow(100,50);
    blob(80,174,12,12,'#495057',{gap:3.5});blob(120,174,12,12,'#495057',{gap:3.5});
    const hx=40+12*W(8),hy=82-4*Math.abs(W(8));
    line([[68,124],[46,104],[hx,hy+6]],INK,5);blob(hx,hy,9,9,'#20c997',{gap:3,n:12});
    line([[132,124],[152,146]],INK,5);blob(156,150,9,9,'#20c997',{gap:3,n:12});
    shape(rectPts(68,112,132,166),'#20c997');
    shape(heartPts(100,140,11),'#ff6b6b',{gap:2.5});
    shape(rectPts(92,100,108,112),'#868e96',{gap:3});
    line([[100,42],[100,24]],INK,3);shape(heartPts(100,18,6),'#ff6b6b',{gap:2});
    blob(56,70,6,10,'#38d9a9',{gap:3,n:12});blob(144,70,6,10,'#38d9a9',{gap:3,n:12});
    shape(rectPts(58,40,142,102),'#38d9a9');
    shape(rectPts(68,50,132,92),'#343a40',{noHatch:true,tint:'ff'});
    happyEye(86,70,8,'#63e6be');happyEye(114,70,8,'#63e6be');smile(100,78,10,.55,'#63e6be',2.6);
    sparkle(30,40,5,'#20c997');
  }},
  {name:'Mèo Mặt Nạ',desc:'Ban ngày là mèo lười, ban đêm đeo mặt nạ xanh đi bảo vệ cả khu phố.',draw(){
    shadow(100,50);
    shape([[74,120],[126,120],[152,182],[100,174],[48,182]],'#339af0');
    blob(100,150,32,30,'#ff922b');
    shape(starPts(100,150,11,5),'#fcc419',{gap:2.5});
    shape(ellR(138,112,9,24,.5),'#ff922b',{gap:4});blob(150,88,11,11,'#ff922b',{gap:3,n:14});
    const ear=[[68,84],[64,50],[90,70]];shape(ear,'#ff922b',{gap:4});shape(mir(ear),'#ff922b',{gap:4});
    fill([[70,76],[68,60],[82,70]],'#ffc9c9');fill(mir([[70,76],[68,60],[82,70]]),'#ffc9c9');
    blob(100,98,38,32,'#ff922b');
    [[92,68],[100,66],[108,68]].forEach(([x,y])=>line([[x,y],[x,y+8]],'#d9480f',2.4));
    line([[64,92],[48,100]],'#1c7ed6',4);line([[64,98],[50,110]],'#1c7ed6',4);
    shape([[62,86],[138,86],[138,104],[62,104]],'#1c7ed6',{gap:3});
    eye(86,95,8.5,{pupil:.55});eye(114,95,8.5,{pupil:.55});
    fill([[96,108],[104,108],[100,113]],'#f783ac',.3);
    line([[90,116],[95,120],[100,115],[105,120],[110,116]],INK,2);
    [-1,1].forEach(s=>{line([[100+s*22,110],[100+s*44,106]],INK,1.4);line([[100+s*22,114],[100+s*44,116]],INK,1.4);});
  }},
  {name:'Cún Cứu Hỏa',desc:'Chú cún dập lửa siêu tốc, là khắc tinh của Rồng Khè Lửa.',draw(){
    shadow(100,50);
    line([[128,150],[148,158],[166,140],[176,120]],'#868e96',6);
    shape(rectPts(170,108,184,122),'#fab005',{gap:3});
    for(let i=0;i<5;i++)line([[184,112-i*2],[196,90-i*12]],'#74c0fc',2);
    [[190,70],[196,60],[184,62]].forEach(([x,y])=>dot(x,y,2.5,'#339af0'));
    blob(82,180,13,7,'#e0a96d',{gap:4});blob(118,180,13,7,'#e0a96d',{gap:4});
    blob(100,148,34,32,'#fa5252');line([[68,152],[132,152]],'#fcc419',4);
    blob(128,148,9,8,'#e0a96d',{gap:3,n:12});
    blob(100,98,36,32,'#e0a96d');
    shape(ellR(66,104,10,22,.3),'#8d5a2b',{gap:3.5});shape(ellR(134,104,10,22,-.3),'#8d5a2b',{gap:3.5});
    blob(100,110,16,12,'#f3d9b1',{gap:6});fill(ell(100,103,6,4,8),INK);
    smile(100,112,7,.5);blob(104,121,4,5,'#f783ac',{gap:2,n:10});
    eye(86,92,7,{pupil:.6});eye(114,92,7,{pupil:.6});
    shape(ell(100,74,40,26,16,PI,PI*2),'#e03131');
    blob(100,74,46,7,'#c92a2a',{gap:3});
    shape([[92,50],[108,50],[108,60],[100,66],[92,60]],'#fcc419',{gap:2.5});
  }},
  {name:'Nấm Pháp Sư',desc:'Pháp sư già của khu rừng, râu trắng như mây, phép thuật trồng cây nở hoa.',draw(){
    shadow(100,45);
    blob(86,182,11,6,'#f4c28a',{gap:5});blob(114,182,11,6,'#f4c28a',{gap:5});
    blob(100,142,30,38,'#f4c28a',{gap:6});
    line([[128,140],[150,116]],'#8a5a32',3.5);shape(starPts(153,111,10,4.5),'#fcc419',{gap:2.5});
    sparkle(170,96,4,'#40c057');sparkle(140,92,3);sparkle(176,124,3,'#f783ac');
    blob(128,142,7,7,'#f4c28a',{gap:5,n:12});
    const cap=ell(100,92,64,44,22,PI,PI*2);cap.push([150,100],[100,106],[50,100]);
    shape(cap,'#fa5252');
    [[74,72,9,7],[108,62,11,8],[140,80,8,6],[94,88,6,5]].forEach(([x,y,a,b])=>{fill(ell(x,y,a,b,10),'#fff');line(ell(x,y,a,b,10),INK,1.6,true);});
    eye(90,126,7,{pupil:.6});eye(110,126,7,{pupil:.6});
    shape(cloudPts(100,158,20,13,3.5,.2),'#ced4da',{gap:9,tint:'10'});
    smile(100,140,6,.5);cheek(80,138);cheek(120,138);
  }},
  {name:'Cú Thông Thái',desc:'Bác cú biết tuốt, đọc sách cả đêm để tìm cách phá giải bùa chú.',draw(){
    shadow(100,50);
    shape([[58,78],[54,46],[78,64]],'#8d5a2b',{gap:4});shape(mir([[58,78],[54,46],[78,64]]),'#8d5a2b',{gap:4});
    blob(100,120,52,60,'#a9744f');
    blob(100,138,32,38,'#f1d3b3',{gap:8});
    [[88,130],[112,130],[100,144],[88,158],[112,158]].forEach(([x,y])=>line([[x-4,y],[x,y+4],[x+4,y]],'#a9744f',1.6));
    blob(86,184,8,5,'#fab005',{gap:3});blob(114,184,8,5,'#fab005',{gap:3});
    shape(rectPts(70,142,130,174),'#228be6',{gap:4});line([[100,142],[100,174]],'#fff',2.4);
    shape(ellR(56,140,12,30,.35),'#8d5a2b',{gap:4});shape(ellR(144,140,12,30,-.35),'#8d5a2b',{gap:4});
    eye(80,98,14,{iris:'#fab005',pupil:.32});eye(120,98,14,{iris:'#fab005',pupil:.32});
    line(ell(80,98,18,18,16),INK,2.6,true);line(ell(120,98,18,18,16),INK,2.6,true);line([[98,96],[102,96]],INK,2.6);
    shape([[94,114],[106,114],[100,126]],'#fab005',{gap:2.5});
    shape(rectPts(84,54,116,66),'#343a40',{gap:3});
    shape([[58,54],[100,40],[142,54],[100,66]],'#343a40',{gap:3});
    line([[100,52],[128,56],[130,74]],'#fcc419',2.4);dot(130,76,3,'#fcc419');
  }},
  {name:'Rùa Khiên Xanh',desc:'Chậm mà chắc! Mai rùa là chiếc khiên chặn mọi tia phép của phe xấu.',draw(){
    shadow(100,55);
    blob(82,180,12,8,'#69db7c',{gap:4});blob(118,180,12,8,'#69db7c',{gap:4});
    blob(100,140,32,36,'#69db7c');blob(100,146,20,26,'#ffec99',{gap:5});
    line([[88,136],[112,136]],'#e8b800',1.6);line([[88,150],[112,150]],'#e8b800',1.6);
    blob(140,124,9,14,'#69db7c',{gap:4,n:14});blob(144,108,9,9,'#69db7c',{gap:3,n:12});
    blob(100,88,30,28,'#69db7c');
    line([[72,74],[128,74]],'#fa5252',5);line([[128,74],[142,66]],'#fa5252',3.5);line([[128,76],[140,86]],'#fa5252',3.5);
    eye(90,88,7,{pupil:.6});eye(110,88,7,{pupil:.6});smile(100,100,8,.6);cheek(80,100);cheek(120,100);
    blob(56,136,32,34,'#2f9e44',{gap:4});
    const hx=Array.from({length:6},(_,i)=>{const a=i/6*PI*2;return [56+Math.cos(a)*12,136+Math.sin(a)*12];});
    fill(hx,'#d3f9d8',0);line(hx,INK,2,true);
    hx.forEach(([x,y])=>line([[x,y],[56+(x-56)*2.4,136+(y-136)*2.4]],INK,2));
  }},
  {name:'Khủng Long Ríu',desc:'Khủng long nhỏ có tiếng hét “Ríuuu!” làm mây giông sợ chạy mất dép.',draw(){
    shadow(92,60);
    shape([[60,152],[16,164],[8,152],[56,134]],'#51cf66',{gap:4});
    [[80,66],[66,92],[56,114],[46,134]].forEach(([x,y])=>shape([[x-2,y+8],[x-12,y-8],[x+8,y]],'#fcc419',{gap:2.5}));
    blob(76,178,13,8,'#51cf66',{gap:4});blob(110,178,13,8,'#51cf66',{gap:4});
    blob(90,140,38,36,'#51cf66');blob(98,146,20,24,'#d8f5a2',{gap:6});
    shape([[92,108],[128,108],[126,118],[94,120]],'#fa5252',{gap:3});shape([[98,116],[86,136],[102,128]],'#fa5252',{gap:3});
    line([[120,130],[134,132]],INK,3.5);line([[118,140],[130,146]],INK,3.5);
    blob(110,82,34,30,'#51cf66');blob(136,92,22,16,'#51cf66');
    eye(110,76,12,{pupil:.5});
    smile(134,98,13,.5);dot(150,88,2.2);cheek(124,96);
    if((T%2.4)<1.2) txt('Ríuuu!',150,40,16+(T%2.4)*6,'#2f9e44',-.15);
  }},
  {name:'Giọt Nước Tí Tách',desc:'Giọt mưa vui vẻ, mang cầu vồng tới mỗi khi Mây Giông bỏ đi.',draw(){
    ['#fa5252','#ff922b','#fcc419','#51cf66','#339af0','#845ef7'].forEach((c,i)=>line(ell(100,178,92-i*6,92-i*6,22,PI,PI*2),c,4));
    shadow(100,40);
    const d=[[100,30],...ell(100,128,48,48,22,-PI/2+.75,3*PI/2-.75)];
    shape(d,'#339af0',{gap:5});
    fill(ellR(80,104,6,14,.4,10),'rgba(255,255,255,.85)');
    const wx=36+8*W(7),wy=104-4*Math.abs(W(7));
    line([[54,130],[wx+2,wy+4]],INK,3.5);blob(wx,wy,6,6,'#339af0',{gap:2.5,n:10});
    line([[146,130],[162,142]],INK,3.5);blob(165,145,6,6,'#339af0',{gap:2.5,n:10});
    blob(86,182,10,5,'#339af0',{gap:3});blob(114,182,10,5,'#339af0',{gap:3});
    eye(86,128,9,{pupil:.6});eye(114,128,9,{pupil:.6});
    smile(100,142,9,.6);cheek(76,144);cheek(124,144);
    [[40,170],[160,172],[30,150]].forEach(([x,y])=>dot(x,y,2.5,'#74c0fc'));
  }},
  ];

  /* =====================================================================
   *  CAST (SPEC 0d): CAST_PART_SRC = array of part-function sources [0, a, b, c, d], evaluated with a DIRECT eval so
   *  the part code sees this scope's pen kit (ell, shape, ... plus the mutable ctx / seed / T / BLINK).
   *  Villains V01..V50 = part 0 (10) + a (20) + b (20); heroes H01..H50 = part 0 (9) + c (21) + d (20).
   *  The old internal owl (HEROES[6]) stays as the special code CU.
   * ===================================================================== */
  const CAST = {};
  const OLD_HERO = { sao: 'H01', tho: 'H02', robot: 'H03', meo: 'H04', cun: 'H05', nam: 'H06', rua: 'H07', khunglong: 'H08', giot: 'H09', cu: 'H01' };
  const CU_DRAW = HEROES[6].draw;
  (function loadCast() {
    if (typeof CAST_SRC === 'undefined') return;
    const parts = [];
    CAST_SRC.forEach((src, i) => {
      try { parts[i] = eval('(' + src + ')()'); } catch (e) { console.error('cast part ' + i + ' failed: ' + (e && e.message)); parts[i] = {}; }
    });
    const add = (prefix, lists) => {
      let n = 0;
      lists.forEach(l => (l || []).forEach(c => {
        n++;
        CAST[prefix + String(n).padStart(2, '0')] = { name: c.name, draw: c.draw, float: c.float != null ? !!c.float : /Mây|Ma |Sao|Giọt/.test(c.name) };
      }));
    };
    const P = i => parts[i] || {};
    add('V', [P(0).villains, P(1).villains, P(2).villains]);
    add('H', [P(0).heroes, P(3).heroes, P(4).heroes]);
  })();
  const heroCode = id => (/^H\d\d$/.test(id) ? id : OLD_HERO[id] || id);
  const castDraw = code => (code === 'CU' ? CU_DRAW : CAST[code] ? CAST[code].draw : null);
  const isFloat = code => !!(CAST[code] && CAST[code].float);

  /* =====================================================================
   *  Everything below is new art / runtime written for the math RPG.
   * ===================================================================== */
  const TAU = PI * 2;
  const LW = 960, LH = 600;
  const FONT = '"Comic Sans MS","Chalkboard SE","Trebuchet MS",sans-serif';
  const RARITY_COL = ['#adb5bd', '#4dabf7', '#fcc419', '#9775fa', '#ff922b']; // Normal, Magic, Rare, Epic, Legend

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => t * t * (3 - 2 * t);
  function hexRgb(h) {
    h = h.replace('#', '');
    return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
  }
  function mix(a, b, t) {
    const A = hexRgb(a), B = hexRgb(b);
    return '#' + [0, 1, 2].map(i => Math.round(lerp(A[i], B[i], t)).toString(16).padStart(2, '0')).join('');
  }
  function rgba(h, a) {
    const c = hexRgb(h);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function strHash(s) {
    let h = 2166136261;
    s = String(s);
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** keyframe interpolation: keys = [[time, value], ...] with smoothstep between keys */
  function kf(a, keys) {
    if (a <= keys[0][0]) return keys[0][1];
    const last = keys[keys.length - 1];
    if (a >= last[0]) return last[1];
    for (let i = 1; i < keys.length; i++) {
      if (a < keys[i][0]) {
        const k0 = keys[i - 1], k1 = keys[i];
        return lerp(k0[1], k1[1], smooth((a - k0[0]) / (k1[0] - k0[0])));
      }
    }
    return last[1];
  }

  /* ========================= MOBS (procedural) ========================= */
  const ovalTop = (cy, rx, ry) => dx => cy - ry * Math.sqrt(Math.max(0, 1 - (dx / rx) * (dx / rx)));
  const MOB_BODY = {
    blob() {
      const p = ell(100, 172, 62, 86, 26, PI, PI * 2);
      for (let x = 162; x >= 38; x -= 8) p.push([x, 172 + 5 * Math.sin(x / 7)]);
      return { pts: p, fx: 100, fy: 130, fw: 40, side: 62, base: 176, surf: ovalTop(172, 62, 86) };
    },
    round() {
      return { pts: ell(100, 120, 58, 56, 28), fx: 100, fy: 118, fw: 42, side: 58, base: 176, surf: ovalTop(120, 58, 56) };
    },
    tall() {
      return { pts: ell(100, 112, 44, 70, 28), fx: 100, fy: 98, fw: 32, side: 44, base: 182, surf: ovalTop(112, 44, 70) };
    },
    cloud() {
      return { pts: cloudPts(100, 112, 66, 46, 4.5, 0.13), fx: 100, fy: 114, fw: 44, side: 60, base: 158, surf: ovalTop(112, 60, 44) };
    },
    box() {
      return { pts: rectPts(52, 72, 148, 172), fx: 100, fy: 118, fw: 38, side: 46, base: 172, surf: () => 72 };
    },
    bug() {
      return { pts: ell(100, 134, 66, 44, 28), fx: 100, fy: 132, fw: 40, side: 62, base: 176, surf: ovalTop(134, 66, 44) };
    },
  };

  function drawMob(look) {
    const tier = clamp(look.tier | 0, 0, 3);
    const rnd = mulberry((look.seed | 0) + 4242);
    const col = look.color || '#ff8fb1', acc = look.accent || '#ffd43b';
    const dark = mix(col, '#2b1a4a', 0.38);
    const B = (MOB_BODY[look.body] || MOB_BODY.blob)();
    const { fx, fy, fw, side, base, surf } = B;
    const eyes = look.eyes || 2;
    shadow(100, 54 + tier * 5, 186);

    // ---- behind the body: legs, feet, spikes, tops (their roots get hidden by the body) ----
    if (look.body === 'bug') {
      for (let i = 0; i < 3; i++) {
        [-1, 1].forEach(s => {
          const x = 100 + s * (20 + i * 17);
          line([[x, base - 14], [x + s * 14, base - 2], [x + s * 20, base + 8]], INK, 3.4);
        });
      }
    }
    if (look.feet) {
      const fyy = Math.min(base + 2, 183);
      blob(100 - side * 0.45, fyy, 15, 8, acc, { gap: 4 });
      blob(100 + side * 0.45, fyy, 15, 8, acc, { gap: 4 });
    }
    if (tier >= 1) {
      const fr = tier === 1 ? [-0.74, 0.74] : tier === 2 ? [-0.8, -0.32, 0.32, 0.8] : [-0.84, -0.56, -0.28, 0, 0.28, 0.56, 0.84];
      const L = 11 + tier * 4;
      fr.forEach(f => {
        const x = 100 + f * side, y = surf(f * side) + 3;
        shape([[x - 7, y + 3], [x + f * 12, y - L], [x + 7, y + 3]], acc, { gap: 3 });
      });
    }
    const top = look.top || 'none';
    if (top === 'horns') {
      [-1, 1].forEach(s => {
        const x = 100 + s * side * 0.52, y = surf(s * side * 0.52), h = 24 + tier * 6;
        shape([[x - 10, y + 6], [x + s * 4, y - h * 0.6], [x + s * 16, y - h], [x + 10, y + 6]], acc, { gap: 3 });
      });
    } else if (top === 'ears') {
      [-1, 1].forEach(s => {
        const x = 100 + s * side * 0.6, y = surf(s * side * 0.6);
        shape(ellR(x + s * 6, y - 2, 13, 21, s * 0.5), col, { gap: 5 });
        fill(ellR(x + s * 6, y, 6, 13, s * 0.5, 12), '#ffc9c9');
      });
    } else if (top === 'antenna') {
      const y0 = surf(0), h = 30 + tier * 4;
      line([[100, y0 + 6], [106, y0 - h * 0.5], [100, y0 - h]], INK, 3.6);
      blob(100, y0 - h - 7, 8 + tier, 8 + tier, acc, { gap: 2.5, n: 12 });
      if (tier >= 1) sparkle(100 + 14, y0 - h - 12, 3, acc);
    } else if (top === 'leaf') {
      const y0 = surf(0);
      line([[100, y0 + 4], [100, y0 - 18]], '#2f9e44', 4);
      shape(ellR(114, y0 - 22, 19, 9, -0.55), '#51cf66', { gap: 3 });
      shape(ellR(86, y0 - 24, 17, 8, 0.55), '#69db7c', { gap: 3 });
    }

    // ---- body ----
    shape(B.pts, col);
    shade(B.pts, dark, base - 34);
    const spots = 2 + ((rnd() * 2) | 0);
    for (let i = 0; i < spots; i++) {
      const s = i % 2 ? 1 : -1;
      const x = 100 + s * side * (0.52 + rnd() * 0.12), y = fy + 6 + (rnd() - 0.4) * 36, r = 5 + rnd() * 4;
      fill(ell(x, y, r, r * 0.8, 10), acc + 'aa');
      line(ell(x, y, r, r * 0.8, 10), INK, 1.4, true);
    }

    // ---- face ----
    const irisCol = tier >= 3 ? '#e03131' : acc;
    const eo = { iris: tier ? irisCol : undefined, slit: tier >= 2, pupil: tier ? undefined : 0.55 };
    const er = eyes === 1 ? fw * 0.4 : eyes === 2 ? fw * 0.26 : fw * 0.2;
    const eyePos = eyes === 1 ? [[fx, fy - 4]] : eyes === 2 ? [[fx - fw * 0.42, fy - 4], [fx + fw * 0.42, fy - 4]]
      : [[fx - fw * 0.5, fy - 2], [fx + fw * 0.5, fy - 2], [fx, fy - fw * 0.5]];
    eyePos.forEach(([x, y]) => eye(x, y, er, eo));
    if (tier >= 1) {
      const sl = tier * 0.3 * er;
      eyePos.forEach(([x, y], i) => {
        if (eyes === 1) {
          line([[x - er * 1.1, y - er * 1.3 - sl], [x, y - er * 1.05 + sl * 0.3], [x + er * 1.1, y - er * 1.3 - sl]], INK, 3 + tier * 0.6);
        } else {
          const s = x < fx - 1 ? -1 : x > fx + 1 ? 1 : 0;
          if (s === 0) return;
          // inner end (towards the face centre) lower than the outer end = angry
          line([[x - s * er * 1.1, y - er * 1.35 + sl * 0.3], [x + s * er * 1.1, y - er * 1.35 - sl]], INK, 3 + tier * 0.6);
        }
      });
    }
    const my = fy + fw * 0.62 + (eyes === 3 ? 2 : 0);
    const mw = fw * (0.4 + tier * 0.045);
    switch (look.mouth) {
      case 'fangs': {
        const m = ell(fx, my - 3, mw, mw * 0.6 + tier, 14, 0, PI);
        shape(m, '#3a1a55', { noHatch: true, tint: 'ff' });
        fangs(fx, my - 3, [-mw * 0.5, mw * 0.5], 4 + tier);
        break;
      }
      case 'o':
        blob(fx, my + 1, mw * 0.42 + tier, mw * 0.5 + tier, '#3a1a55', { noHatch: true, tint: 'ff', n: 14 });
        break;
      case 'teeth': {
        const r = rectPts(fx - mw, my - 6, fx + mw, my + 8);
        fill(r, '#fff', 0);
        line(r, INK, 2.4, true);
        for (let x = fx - mw + mw / 2; x < fx + mw - 1; x += mw / 2) line([[x, my - 6], [x, my + 8]], INK, 1.6);
        line([[fx - mw, my + 1], [fx + mw, my + 1]], INK, 1.6);
        break;
      }
      default: // grin
        line(ell(fx, my - 4, mw, mw * 0.72, 12, 0.15, PI - 0.15), INK, 3);
        if (tier >= 2) fangs(fx, my - 1, [-mw * 0.45, mw * 0.45], 3.5);
    }
    if (tier <= 1) { cheek(fx - fw * 0.95, fy + fw * 0.35); cheek(fx + fw * 0.95, fy + fw * 0.35); }
    if (tier >= 2) { // scar with stitches
      const sx = fx + (rnd() < 0.5 ? -1 : 1) * fw * 0.98;
      line([[sx - 6, fy - fw * 0.1], [sx + 6, fy + fw * 0.45]], '#c92a2a', 2.8);
      [0.05, 0.22, 0.38].forEach(u => line([[sx - 4 + 10 * u, fy - 3 + fw * 0.5 * u], [sx + 4 + 10 * u, fy - 7 + fw * 0.5 * u]], '#c92a2a', 1.8));
    }
    if (tier >= 3) { // anger vein + bolts
      const vx = fx + fw * 0.95, vy = fy - fw * 0.85;
      for (let i = 0; i < 4; i++) {
        const a = i * PI / 2;
        line(ell(vx + Math.cos(a) * 5, vy + Math.sin(a) * 5, 5, 5, 6, a + PI * 0.6, a + PI * 1.4), '#e03131', 2.6);
      }
      dot(100 - side * 0.82, fy + 24, 3.4, '#fcc419');
      dot(100 + side * 0.82, fy + 24, 3.4, '#fcc419');
    }
    if (top === 'crown') {
      const b = surf(0) + 9;
      shape([[74, b], [74, b - 20], [87, b - 9], [100, b - 27], [113, b - 9], [126, b - 20], [126, b]], '#fcc419', { gap: 2.6 });
      dot(100, b - 7, 3.6, '#e03131');
    }
  }

  /* ========================= WEAPONS ========================= */
  /** Upright weapon in 200x200 space: handle bottom ~ (100,186), tip ~ (100,10), grip pivot ~ (100,170). */
  function drawWeapon(type, rarity) {
    rarity = clamp(rarity | 0, 0, 4);
    const rc = RARITY_COL[rarity];
    if (rarity >= 2) { // glow behind the weapon: Rare .4, Epic .55, Legend .75
      const k = [0, 0, 0.4, 0.55, 0.75][rarity];
      const gr = ctx.createRadialGradient(100, 100, 8, 100, 100, 98);
      gr.addColorStop(0, rgba(rc, k));
      gr.addColorStop(0.6, rgba(rc, k * 0.45));
      gr.addColorStop(1, rgba(rc, 0));
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 200, 200);
      sparkle(40, 50, 5 + T % 1.5, rc); sparkle(162, 70, 4, '#ffffff'); sparkle(150, 150, 5, rc);
      if (rarity >= 3) { sparkle(48, 150, 4, '#fcc419'); sparkle(100, 12, 4, '#ffffff'); }
    }
    const wood = '#a9744f', gold = '#fab005';
    switch (type) {
      case 'mystery': // fusion reveal placeholder: a swirling "?" orb in the rarity colour
        shape(ell(100, 100, 56, 56, 22), rc, { gap: 4 });
        line(ell(100, 100, 40, 40, 14, 0.3, 4.4), '#ffffff', 2.6);
        txt('?', 100, 124, 80, INK, 0);
        break;
      case 'sword':
        shape([[100, 8], [113, 28], [113, 126], [87, 126], [87, 28]], rc, { gap: 3.6 });
        line([[100, 24], [100, 120]], '#ffffff', 2.6);
        shape(rectPts(64, 126, 136, 141), gold, { gap: 3 });
        shape(rectPts(93, 141, 107, 174), wood, { gap: 3 });
        blob(100, 182, 9, 9, gold, { gap: 3, n: 12 });
        break;
      case 'wand':
        shape(rectPts(94, 52, 106, 186), wood, { gap: 3.4 });
        line([[94, 120], [106, 114]], gold, 4); line([[94, 150], [106, 144]], gold, 4);
        shape(starPts(100, 36, 32, 14), rc, { gap: 3 });
        sparkle(146, 30, 4, '#ffffff'); sparkle(56, 52, 3.5, rc);
        break;
      case 'pencil':
        shape(rectPts(84, 44, 116, 150), rc, { gap: 3.4 });
        line([[92, 48], [92, 148]], '#ffffff', 2); line([[108, 48], [108, 148]], '#ffffff', 2);
        shape([[84, 44], [116, 44], [100, 10]], '#f1c27d', { gap: 3 });
        shape([[93, 26], [107, 26], [100, 10]], '#495057', { gap: 2.4, noHatch: true, tint: 'ff' });
        shape(rectPts(84, 150, 116, 164), '#ced4da', { gap: 3 });
        shape(rectPts(84, 164, 116, 186), '#ff8787', { gap: 3 });
        break;
      case 'ruler':
        shape(rectPts(76, 8, 124, 186), rc, { gap: 3.4 });
        for (let i = 0; i < 16; i++) line([[76, 18 + i * 10.5], [76 + (i % 5 === 0 ? 20 : 11), 18 + i * 10.5]], INK, 1.8);
        line([[104, 24], [104, 168]], '#ffffff', 2);
        break;
      case 'hammer':
        shape(rectPts(93, 66, 107, 186), wood, { gap: 3.4 });
        shape(rectPts(46, 12, 154, 72), rc, { gap: 3.6 });
        line([[64, 14], [64, 70]], INK, 2.4); line([[136, 14], [136, 70]], INK, 2.4);
        line([[74, 26], [126, 26]], '#ffffff', 2.4);
        break;
      default:
        shape(ell(100, 100, 30, 30, 16), rc);
    }
  }

  /* ========================= DECOR (200x200 space, base at (100,186)) ========================= */
  const STONE = { meadow: '#adb5bd', forest: '#a0a3ad', beach: '#dbbf92', volcano: '#8d6e63', fortress: '#9aa7ad' };

  function gearPts(cx, cy, ro, ri, n) {
    const p = [];
    for (let i = 0; i < n; i++) {
      const a0 = i / n * TAU, w = TAU / n;
      [[0, ri], [0.12, ro], [0.4, ro], [0.52, ri]].forEach(([u, r]) => p.push([cx + Math.cos(a0 + u * w) * r, cy + Math.sin(a0 + u * w) * r]));
    }
    return p;
  }
  function bone(x1, y1, x2, y2) {
    line([[x1, y1], [x2, y2]], INK, 10);
    line([[x1, y1], [x2, y2]], '#fff7e6', 6.4);
    [[x1, y1], [x2, y2]].forEach(([x, y]) => {
      const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy), nx = -dy / l * 4, ny = dx / l * 4;
      [[x + nx, y + ny], [x - nx, y - ny]].forEach(([a, b]) => blob(a, b, 5.5, 5.5, '#fff7e6', { noHatch: true, n: 10 }));
    });
  }
  function crystal(x, y, w, h, c) {
    const p = [[x - w, y], [x - w * 0.7, y - h * 0.72], [x, y - h], [x + w * 0.7, y - h * 0.72], [x + w, y]];
    shape(p, c, { gap: 3.4, angle: -0.9 });
    line([[x - w * 0.2, y - 4], [x - w * 0.15, y - h * 0.8]], '#ffffff', 2);
  }

  const DECOR = {
    // ---- meadow
    tree() {
      shape(rectPts(88, 116, 112, 186), '#a9744f', { gap: 4 });
      blob(62, 110, 30, 26, '#69db7c', { gap: 4 });
      blob(138, 110, 30, 26, '#69db7c', { gap: 4 });
      blob(100, 82, 52, 46, '#51cf66');
      shade(ell(100, 82, 52, 46, 24), '#2f9e44', 96);
      [[80, 66], [118, 90], [94, 104]].forEach(([x, y]) => dot(x, y, 4.2, '#fa5252'));
    },
    flower() {
      [[66, 128, '#f783ac', 24], [104, 96, '#ffd43b', 28], [140, 134, '#74c0fc', 22]].forEach(([x, y, c, r]) => {
        line([[x, y + r * 0.6], [x + 3, 186]], '#2f9e44', 3.4);
        for (let i = 0; i < 6; i++) {
          const a = i / 6 * TAU;
          blob(x + Math.cos(a) * r * 0.62, y + Math.sin(a) * r * 0.62, r * 0.42, r * 0.42, c, { gap: 3, n: 12 });
        }
        blob(x, y, r * 0.34, r * 0.34, '#e8590c', { gap: 2.5, n: 10 });
      });
    },
    candy() {
      line([[100, 84], [100, 186]], INK, 8); line([[100, 84], [100, 186]], '#ffffff', 4.4);
      shape(ell(100, 70, 44, 44, 26), '#f783ac');
      line(Array.from({ length: 44 }, (_, i) => { const a = i * 0.5, r = 2 + i * 0.95; return [100 + Math.cos(a) * r, 70 + Math.sin(a) * r]; }), '#ffffff', 4);
      blob(150, 176, 15, 9, '#74c0fc', { gap: 3 });
      shape([[135, 176], [124, 168], [124, 184]], '#74c0fc', { gap: 3 });
      shape([[165, 176], [176, 168], [176, 184]], '#74c0fc', { gap: 3 });
    },
    rock(theme) {
      const c = STONE[theme] || '#adb5bd';
      shape([[34, 184], [42, 132], [74, 100], [118, 104], [152, 138], [166, 184]], c, { gap: 5 });
      shape([[116, 184], [126, 156], [150, 150], [172, 170], [174, 184]], mix(c, '#ffffff', 0.25), { gap: 4 });
      line([[66, 128], [84, 118]], '#ffffff', 2.4);
      if (theme === 'meadow') shape(ell(96, 106, 28, 8, 12), '#69db7c', { gap: 3 });
    },
    // ---- forest
    mushroom() {
      shape([[82, 186], [88, 118], [112, 118], [118, 186]], '#fff0d9', { gap: 5 });
      const cap = ell(100, 124, 64, 60, 24, PI, PI * 2);
      cap.push([164, 124], [100, 134], [36, 124]);
      shape(cap, '#d6336c');
      [[70, 100, 10, 8], [110, 82, 12, 9], [138, 108, 9, 7], [96, 112, 6, 5]].forEach(([x, y, a, b]) => {
        fill(ell(x, y, a, b, 10), '#fff'); line(ell(x, y, a, b, 10), INK, 1.6, true);
      });
    },
    pine() {
      shape(rectPts(90, 150, 110, 186), '#8d5a2b', { gap: 4 });
      shape([[100, 10], [142, 70], [58, 70]], '#2f9e44', { gap: 4 });
      shape([[100, 40], [150, 108], [50, 108]], '#37b24d', { gap: 4 });
      shape([[100, 76], [158, 154], [42, 154]], '#2f9e44', { gap: 4 });
      sparkle(100, 10, 5, '#fcc419');
    },
    stump() {
      shape(rectPts(56, 120, 144, 184), '#8d5a2b', { gap: 4 });
      blob(100, 120, 44, 17, '#d9b382', { gap: 5 });
      line(ell(100, 120, 26, 9, 14), '#8d5a2b', 2); line(ell(100, 120, 11, 4, 10), '#8d5a2b', 2);
      line([[130, 114], [142, 92]], '#2f9e44', 3.4);
      shape(ellR(150, 88, 12, 6, -0.7), '#69db7c', { gap: 3 });
    },
    fern() {
      [-2.7, -2.2, -1.75, -1.35, -0.9, -0.45].forEach((a, i) => {
        const L = 84 + (i % 2) * 12, tx = 100 + Math.cos(a) * L, ty = 186 + Math.sin(a) * L;
        line([[100, 186], [100 + Math.cos(a) * L * 0.5 + 4, 186 + Math.sin(a) * L * 0.5 - 4], [tx, ty]], '#2f9e44', 3.6);
        for (let k = 1; k <= 4; k++) {
          const u = k / 5, px = lerp(100, tx, u), py = lerp(186, ty, u);
          line([[px, py], [px + Math.cos(a - 1.2) * 16, py + Math.sin(a - 1.2) * 16]], '#51cf66', 3);
          line([[px, py], [px + Math.cos(a + 1.2) * 16, py + Math.sin(a + 1.2) * 16]], '#51cf66', 3);
        }
      });
    },
    // ---- beach
    palm() {
      line([[96, 186], [106, 150], [98, 110], [108, 72]], INK, 14);
      line([[96, 186], [106, 150], [98, 110], [108, 72]], '#c08552', 9.4);
      [-2.9, -2.35, -1.7, -0.9, -0.25].forEach((a, i) => {
        const cx = 108 + Math.cos(a) * 30, cy = 70 + Math.sin(a) * 18 + (i === 2 ? 0 : 6);
        shape(ellR(cx, cy, 36, 10, a * 0.45 + (a < -1.6 ? 0.2 : -0.2)), i % 2 ? '#40c057' : '#51cf66', { gap: 3 });
      });
      dot(100, 80, 6, '#8d5a2b'); dot(114, 82, 6, '#8d5a2b');
    },
    shell() {
      const f = ell(100, 168, 62, 84, 14, PI * 1.12, PI * 1.88);
      shape([[100, 176], ...f], '#ffa8a8', { gap: 4 });
      for (let i = 0; i <= 6; i++) {
        const a = PI * (1.12 + 0.76 * i / 6);
        line([[100, 172], [100 + Math.cos(a) * 58, 168 + Math.sin(a) * 80]], '#e8590c', 2);
      }
      blob(100, 178, 22, 9, '#ffc9c9', { gap: 4 });
    },
    coral() {
      const br = [[[100, 186], [98, 140], [78, 104], [70, 66]], [[98, 150], [124, 118], [134, 80]], [[96, 130], [100, 90], [96, 44]]];
      br.forEach(p => { line(p, INK, 12); line(p, '#ff6b6b', 8); });
      [[70, 62], [134, 76], [96, 40]].forEach(([x, y]) => blob(x, y, 10, 10, '#ffa8a8', { gap: 3, n: 12 }));
      blob(138, 180, 16, 8, '#f783ac', { gap: 3 });
    },
    // ---- volcano
    lavarock() {
      shape([[38, 184], [44, 130], [72, 94], [106, 86], [142, 108], [164, 150], [162, 184]], '#6d4c41', { gap: 5, tint: 'a8' });
      line([[84, 108], [98, 142], [88, 178]], '#ff922b', 4.4);
      line([[122, 110], [118, 150]], '#ffa94d', 3.6);
      blob(106, 94, 20, 7, '#ffa94d', { gap: 3 });
    },
    crystal() {
      crystal(70, 186, 22, 92, '#ff6b6b');
      crystal(120, 186, 26, 128, '#ff922b');
      crystal(150, 186, 16, 70, '#f783ac');
    },
    deadtree() {
      const t = [[100, 186], [96, 144], [104, 98], [98, 58]];
      line(t, INK, 15); line(t, '#6d4c41', 10);
      [[[100, 120], [66, 100], [52, 70]], [[102, 100], [136, 84], [150, 52]], [[98, 70], [78, 52]]].forEach(p => { line(p, INK, 9); line(p, '#6d4c41', 5.4); });
      eye(98, 128, 7, { pupil: 0.55 });
    },
    vent() {
      shape([[28, 186], [58, 140], [90, 122], [112, 122], [142, 140], [172, 186]], '#7b4a3d', { gap: 5, tint: 'a8' });
      blob(101, 124, 26, 9, '#3a1a1a', { noHatch: true, tint: 'ff' });
      blob(101, 125, 16, 5, '#ff922b', { gap: 2 });
      shape(cloudPts(106, 86, 22, 14), '#ced4da', { gap: 8, tint: '60' });
      shape(cloudPts(96, 56, 17, 11), '#ced4da', { gap: 8, tint: '60' });
      shape(cloudPts(108, 30, 12, 8), '#ced4da', { gap: 8, tint: '60' });
    },
    // ---- fortress
    gear() {
      shape(rectPts(74, 160, 126, 186), '#868e96', { gap: 4 });
      shape(gearPts(100, 100, 66, 50, 10), '#d9a441');
      blob(100, 100, 24, 24, '#fff3bf', { noHatch: true });
      blob(100, 100, 10, 10, '#868e96', { gap: 3, n: 10 });
      for (let i = 0; i < 4; i++) dot(100 + Math.cos(i * PI / 2 + 0.8) * 34, 100 + Math.sin(i * PI / 2 + 0.8) * 34, 3, INK);
    },
    pipe() {
      shape(rectPts(74, 72, 110, 186), '#3aa6a0');
      shape(rectPts(68, 62, 116, 82), '#2b8a85', { gap: 3 });
      shape(rectPts(68, 168, 116, 186), '#2b8a85', { gap: 3 });
      shape(rectPts(110, 72, 160, 100), '#3aa6a0');
      shape(rectPts(150, 66, 170, 106), '#2b8a85', { gap: 3 });
      dot(92, 120, 3); dot(92, 140, 3);
      shape(cloudPts(92, 38, 18, 12), '#e9ecef', { gap: 8, tint: '60' });
      shape(cloudPts(106, 16, 12, 9), '#e9ecef', { gap: 8, tint: '60' });
    },
    crate() {
      shape(rectPts(50, 92, 150, 186), '#c08552');
      line([[50, 92], [150, 186]], '#8d5a2b', 4); line([[150, 92], [50, 186]], '#8d5a2b', 4);
      line([[50, 120], [150, 120]], '#8d5a2b', 2.4); line([[50, 158], [150, 158]], '#8d5a2b', 2.4);
      [[58, 100], [142, 100], [58, 178], [142, 178]].forEach(([x, y]) => dot(x, y, 3, INK));
    },
    lamp() {
      shape(rectPts(66, 174, 134, 188), '#6c757d', { gap: 4 });
      shape(rectPts(95, 66, 105, 176), '#495057', { gap: 3 });
      shape([[72, 66], [128, 66], [118, 22], [82, 22]], '#ffe066', { gap: 3 });
      shape([[78, 22], [122, 22], [100, 6]], '#495057', { gap: 3 });
      line([[100, 28], [100, 60]], '#fab005', 3);
    },
    // ---- dungeon extras (cute, not scary)
    pillar() {
      shape(rectPts(62, 172, 138, 188), '#8e88a8', { gap: 4 });
      shape(rectPts(76, 48, 124, 172), '#b8b2cc');
      [90, 100, 110].forEach(x => line([[x, 56], [x, 166]], '#8e88a8', 1.8));
      shape(rectPts(62, 30, 138, 50), '#8e88a8', { gap: 4 });
      line([[112, 90], [104, 106], [114, 120]], INK, 1.8);
    },
    torch() {
      shape(rectPts(94, 104, 106, 186), '#6c4a2f', { gap: 3 });
      shape([[76, 92], [124, 92], [110, 116], [90, 116]], '#868e96', { gap: 3 });
      shape([[100, 18], [118, 52], [112, 88], [88, 88], [82, 52]], '#ff922b', { gap: 3 });
      shape([[100, 50], [110, 68], [105, 88], [95, 88], [90, 68]], '#ffd43b', { gap: 2.4 });
    },
    bones() {
      bone(58, 168, 142, 186);
      bone(60, 186, 142, 168);
      blob(100, 146, 26, 22, '#fff7e6', { gap: 6 });
      happyEye(90, 146, 4.5); happyEye(110, 146, 4.5);
      smile(100, 156, 7, 0.5);
    },
  };

  function drawDecor(kind, theme) {
    shadow(100, 52, 186);
    (DECOR[kind] || DECOR.rock)(theme);
  }

  /* ========================= PROPS: chest / portal frame / barrier ========================= */
  function drawChest(open, locked) {
    shadow(100, 56, 186);
    if (locked) { // greyed-out chest wrapped in a chain, with a padlock
      shape(rectPts(40, 112, 160, 180), '#8d8478');
      shape(ell(100, 112, 60, 48, 18, PI, PI * 2), '#a39a8c');
      shape(rectPts(86, 66, 114, 180), '#9aa0a6', { gap: 3 });
      [[44, 128, 156, 160], [44, 160, 156, 128]].forEach(([x1, y1, x2, y2]) => {
        line([[x1, y1], [x2, y2]], INK, 8);
        line([[x1, y1], [x2, y2]], '#adb5bd', 4.6);
        for (let i = 1; i < 6; i++) line([[lerp(x1, x2, i / 6) - 1, lerp(y1, y2, i / 6) - 1], [lerp(x1, x2, i / 6) + 1, lerp(y1, y2, i / 6) + 1]], INK, 3);
      });
      line(ell(100, 128, 10, 12, 10, PI, PI * 2), INK, 5);
      shape(rectPts(84, 128, 116, 152), '#fcc419', { gap: 3 });
      dot(100, 139, 3);
      return;
    }
    if (open) {
      shape([[44, 112], [52, 56], [148, 56], [156, 112]], '#8d5a2b', { gap: 4 });
      shape(ell(100, 112, 58, 15, 16), '#ffe066', { gap: 3 });
      [[80, 108], [104, 112], [124, 106]].forEach(([x, y]) => blob(x, y, 8, 5, '#fcc419', { gap: 2.4, n: 10 }));
    }
    shape(rectPts(40, 112, 160, 180), '#a9744f');
    shape(rectPts(86, 112, 114, 180), '#fab005', { gap: 3 });
    if (!open) {
      const lid = ell(100, 112, 60, 48, 18, PI, PI * 2);
      shape(lid, '#c08552');
      shape(rectPts(86, 66, 114, 112), '#fab005', { gap: 3 });
      blob(100, 118, 10, 10, '#fff3bf', { gap: 3, n: 12 });
      dot(100, 118, 2.6);
    } else {
      line([[40, 112], [160, 112]], INK, 3);
      blob(100, 134, 10, 10, '#fff3bf', { gap: 3, n: 12 });
    }
  }

  function drawPortalFrame(active) {
    shadow(100, 66, 188);
    const N = 14, cx = 100, cy = 100, orx = 66, ory = 86, irx = 44, iry = 62;
    for (let i = 0; i < N; i++) {
      const a0 = i / N * TAU, a1 = (i + 0.92) / N * TAU;
      const p = [[cx + Math.cos(a0) * orx, cy + Math.sin(a0) * ory], [cx + Math.cos(a1) * orx, cy + Math.sin(a1) * ory],
        [cx + Math.cos(a1) * irx, cy + Math.sin(a1) * iry], [cx + Math.cos(a0) * irx, cy + Math.sin(a0) * iry]];
      shape(p, i % 2 ? '#adb5bd' : '#ced4da', { gap: 5 });
      const am = (a0 + a1) / 2;
      dot(cx + Math.cos(am) * (orx + irx) / 2, cy + Math.sin(am) * (ory + iry) / 2, 2.4, active ? '#22b8cf' : '#868e96');
    }
  }

  function drawBarrierArt() {
    const gr = ctx.createRadialGradient(100, 118, 20, 100, 118, 92);
    gr.addColorStop(0, 'rgba(218,119,242,.05)');
    gr.addColorStop(0.75, 'rgba(218,119,242,.28)');
    gr.addColorStop(1, 'rgba(116,192,252,.55)');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.ellipse(100, 118, 90, 82, 0, 0, TAU); ctx.fill();
    const e = ell(100, 118, 90, 82, 28);
    hatch(e, '#da77f2', 0.6, 9, 2);
    line(e, '#9c36b5', 3.4, true);
    line(ell(100, 118, 80, 72, 24), '#74c0fc', 2);
    sparkle(48, 80, 6, '#ffffff'); sparkle(156, 100, 5, '#ffffff'); sparkle(100, 190, 4, '#ffffff');
    // padlock on top
    line(ell(100, 20, 10, 12, 10, PI, PI * 2), INK, 5);
    shape(rectPts(86, 22, 114, 44), '#fcc419', { gap: 3 });
    dot(100, 33, 2.6);
  }

  /* ========================= FLOORS (logical 960x600) ========================= */
  const TINT = { meadow: '#7bc96f', forest: '#7a5fa8', beach: '#3aa6c9', volcano: '#e8590c', fortress: '#3c9aa0' };
  const FLOOR = {
    meadow: { base: '#c9f0a5', alt: '#aee585', det: '#6dbb63' },
    forest: { base: '#bdd2a6', alt: '#a3bd97', det: '#5f8a63' },
    beach: { base: '#f6e1a9', alt: '#ebcf8f', det: '#c9a45e' },
    volcano: { base: '#82503f', alt: '#6c3f32', det: '#4a2620' },
    fortress: { base: '#b7c6cb', alt: '#a2b4ba', det: '#6a8690' },
  };

  function patches(rnd, n, color, det) {
    for (let i = 0; i < n; i++) {
      const cx = rnd() * LW, cy = rnd() * LH, rx = 50 + rnd() * 100, ry = 30 + rnd() * 50;
      shape(ell(cx, cy, rx, ry, 18), color, { opaque: false, tint: '38', gap: 7, hw: 1.6, angle: rnd() * 3, ink: rgba(det, 0.35), w: 1.8 });
    }
  }
  function scatterLines(rnd, n, color, w, fnPts) {
    ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < n; i++) fnPts(rnd() * LW, rnd() * LH, rnd);
    ctx.stroke();
  }
  const tuft = (x, y) => { ctx.moveTo(x - 5, y); ctx.lineTo(x - 2, y - 9); ctx.moveTo(x, y); ctx.lineTo(x, y - 12); ctx.moveTo(x + 5, y); ctx.lineTo(x + 3, y - 8); };
  function dots(rnd, n, colors, rMin, rMax) {
    colors.forEach(c => {
      ctx.fillStyle = c; ctx.beginPath();
      for (let i = 0; i < n; i++) { const x = rnd() * LW, y = rnd() * LH, r = rMin + rnd() * (rMax - rMin); ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU); }
      ctx.fill();
    });
  }
  function vignette(a) {
    const gr = ctx.createRadialGradient(LW / 2, LH / 2, 260, LW / 2, LH / 2, 620);
    gr.addColorStop(0, 'rgba(43,26,74,0)'); gr.addColorStop(1, 'rgba(43,26,74,' + a + ')');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, LW, LH);
  }
  function frameBorder(col) {
    ctx.strokeStyle = col; ctx.lineWidth = 16; ctx.strokeRect(0, 0, LW, LH);
    line(rectPts(7, 7, LW - 7, LH - 7), INK, 4, true);
  }

  const FLOOR_EXTRA = {
    meadow(rnd) {
      ctx.strokeStyle = 'rgba(243,227,181,.85)'; ctx.lineWidth = 62; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(470, 640); ctx.quadraticCurveTo(300, 480, 520, 380); ctx.quadraticCurveTo(700, 290, 470, 190); ctx.quadraticCurveTo(380, 120, 480, 60); ctx.stroke();
      scatterLines(rnd, 120, FLOOR.meadow.det, 2.4, tuft);
      dots(rnd, 36, ['#ffffff'], 2, 3.4); dots(rnd, 30, ['#f783ac'], 2, 3.4); dots(rnd, 30, ['#ffd43b'], 2, 3.4);
      // candy sprinkles
      ['#ff6b9d', '#74c0fc', '#fcc419', '#b197fc'].forEach(c => scatterLines(rnd, 14, c, 3.2, (x, y, r) => { const a = r() * 3; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7); }));
    },
    forest(rnd) {
      ctx.strokeStyle = 'rgba(219,200,160,.55)'; ctx.lineWidth = 56; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(500, 640); ctx.quadraticCurveTo(620, 470, 440, 370); ctx.quadraticCurveTo(300, 280, 490, 180); ctx.quadraticCurveTo(540, 120, 480, 60); ctx.stroke();
      scatterLines(rnd, 100, FLOOR.forest.det, 2.4, tuft);
      dots(rnd, 50, ['#d9a35f'], 2.5, 5); dots(rnd, 30, ['#b197fc'], 2, 3.6);
      for (let i = 0; i < 6; i++) blob(rnd() * LW, rnd() * LH, 90 + rnd() * 60, 20, '#ffffff', { opaque: false, tint: '30', noHatch: true, ink: 'rgba(255,255,255,0)', w: 1 });
    },
    beach(rnd) {
      ctx.fillStyle = '#e4c98b'; ctx.fillRect(0, 56, LW, 26);
      ctx.fillStyle = '#8fd3f4'; ctx.fillRect(0, 0, LW, 58);
      hatch(rectPts(0, 0, LW, 58), '#4fa8d9', 0.15, 9, 2);
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(0, 50);
      for (let x = 0; x <= LW; x += 40) ctx.quadraticCurveTo(x + 20, 72, x + 40, 50);
      ctx.lineTo(LW, 40); ctx.lineTo(0, 40); ctx.fill();
      scatterLines(rnd, 40, FLOOR.beach.det, 2.2, (x, y) => { ctx.moveTo(x - 14, y); ctx.quadraticCurveTo(x, y - 6, x + 14, y); });
      dots(rnd, 160, ['#d4b36e'], 1, 2.4);
    },
    volcano(rnd) {
      const cracks = [];
      for (let i = 0; i < 9; i++) {
        let x = rnd() * LW, y = rnd() * LH; const p = [[x, y]];
        for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 120; y += (rnd() - 0.5) * 100; p.push([x, y]); }
        cracks.push(p);
      }
      [['rgba(255,146,43,.28)', 11], ['#ffa94d', 3.2]].forEach(([c, w]) => {
        ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath();
        cracks.forEach(p => { ctx.moveTo(p[0][0], p[0][1]); for (let k = 1; k < p.length; k++) ctx.lineTo(p[k][0], p[k][1]); });
        ctx.stroke();
      });
      [[40, 560], [930, 50]].forEach(([x, y]) => {
        shape(ell(x, y, 120, 70, 20), '#ff922b', { gap: 5, ink: '#7a2e12' });
        blob(x, y, 70, 38, '#ffd43b', { gap: 4, opaque: false });
      });
      dots(rnd, 70, ['#ffb347'], 1.2, 2.8);
    },
    fortress(rnd) {
      ctx.strokeStyle = 'rgba(43,26,74,.28)'; ctx.lineWidth = 2.6; ctx.beginPath();
      for (let x = 120; x < LW; x += 120) { ctx.moveTo(x, 0); ctx.lineTo(x, LH); }
      for (let y = 100; y < LH; y += 100) { ctx.moveTo(0, y); ctx.lineTo(LW, y); }
      ctx.stroke();
      ctx.fillStyle = 'rgba(43,26,74,.45)'; ctx.beginPath();
      for (let x = 120; x < LW; x += 120) for (let y = 100; y < LH; y += 100) [[-6, -6], [6, -6], [-6, 6], [6, 6]].forEach(([a, b]) => { ctx.moveTo(x + a + 2.4, y + b); ctx.arc(x + a, y + b, 2.4, 0, TAU); });
      ctx.fill();
      [[220, 260, 70], [740, 400, 90]].forEach(([x, y, r]) => { ctx.strokeStyle = 'rgba(43,26,74,.2)'; ctx.lineWidth = 12; ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, r * 0.78, 0, TAU); ctx.stroke(); });
      ctx.fillStyle = '#f3c623';
      ctx.beginPath();
      for (let x = -40; x < LW + 40; x += 36) { ctx.moveTo(x, 0); ctx.lineTo(x + 18, 0); ctx.lineTo(x + 4, 14); ctx.lineTo(x - 14, 14); ctx.moveTo(x, LH); ctx.lineTo(x + 18, LH); ctx.lineTo(x + 4, LH - 14); ctx.lineTo(x - 14, LH - 14); }
      ctx.fill();
    },
  };

  function drawDungeonFloor(theme, rnd) {
    const tint = TINT[theme] || '#7bc96f';
    const base = mix('#4a4560', tint, 0.2), mortar = mix('#201b33', tint, 0.1);
    ctx.fillStyle = base; ctx.fillRect(0, 0, LW, LH);
    // tile tones
    for (let r = 0, y = 0; y < LH; r++, y += 52) {
      for (let x = -(r % 2) * 50; x < LW; x += 100) {
        ctx.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,' + (0.03 + rnd() * 0.07) + ')' : 'rgba(0,0,0,' + (0.04 + rnd() * 0.08) + ')';
        ctx.fillRect(x, y, 100, 52);
      }
    }
    ctx.strokeStyle = mortar; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
    for (let r = 0, y = 0; y <= LH; r++, y += 52) {
      ctx.moveTo(0, y); ctx.lineTo(LW, y);
      for (let x = -(r % 2) * 50; x < LW; x += 100) { ctx.moveTo(x, y); ctx.lineTo(x + (rnd() - 0.5) * 3, y + 52); }
    }
    ctx.stroke();
    patches(rnd, 8, mix(tint, '#2b1a4a', 0.4), mortar);
    for (let i = 0; i < 6; i++) { // cracks
      let x = rnd() * LW, y = rnd() * LH; const p = [[x, y]];
      for (let k = 0; k < 4; k++) { x += (rnd() - 0.5) * 70; y += (rnd() - 0.2) * 40; p.push([x, y]); }
      line(p, mortar, 2);
    }
    dots(rnd, 40, [rgba(tint, 0.45)], 2, 5);
    vignette(0.5);
    frameBorder(mix('#2b2640', tint, 0.15));
  }

  function drawFloor(theme, dungeon, sd) {
    seed = 1 + (sd % 100000) * 7;
    const rnd = mulberry(sd);
    if (dungeon) return drawDungeonFloor(theme, rnd);
    const P = FLOOR[theme] || FLOOR.meadow;
    ctx.fillStyle = P.base; ctx.fillRect(0, 0, LW, LH);
    patches(rnd, 16, P.alt, P.det);
    (FLOOR_EXTRA[theme] || FLOOR_EXTRA.meadow)(rnd);
    vignette(0.22);
    frameBorder(mix(P.det, '#2b1a4a', 0.3));
  }

  /* ========================= BATTLE BACKDROPS (logical 960x600) ========================= */
  const HZ = 265;
  function vGrad(y0, y1, c0, c1) {
    const gr = ctx.createLinearGradient(0, y0, 0, y1);
    gr.addColorStop(0, c0); gr.addColorStop(1, c1);
    ctx.fillStyle = gr; ctx.fillRect(0, y0, LW, y1 - y0);
  }
  function hills(col, y, amp, rnd, n) {
    const pts = [[0, 600]];
    for (let i = 0; i <= n; i++) pts.push([i * LW / n, y - amp * (0.5 + 0.5 * Math.sin(i * 1.7 + rnd() * 3)) - amp * rnd() * 0.4]);
    pts.push([LW, 600]);
    shape(pts, col, { gap: 9, tint: '40', hw: 1.8 });
  }
  function bigCloud(x, y, s, col) { shape(cloudPts(x, y, 70 * s, 30 * s, 4, 0.14), col || '#ffffff', { gap: 10, tint: '60' }); }
  function platforms() {
    [[250, 412], [705, 408]].forEach(([x, y]) => {
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.ellipse(x, y, 170, 34, 0, 0, TAU); ctx.fill();
      hatch(ell(x, y, 150, 28, 20), 'rgba(43,26,74,.28)', 0.25, 6, 1.6);
    });
  }
  function groundTufts(rnd, col, n) { scatterLines(rnd, n, col, 2.4, (x, y) => tuft(x, HZ + 40 + (y / LH) * (LH - HZ - 50))); }

  const BACKDROP = {
    meadow(rnd) {
      vGrad(0, HZ + 30, '#a9e4ff', '#e6f8ff');
      ctx.fillStyle = '#fff3a0'; ctx.beginPath(); ctx.arc(800, 92, 46, 0, TAU); ctx.fill();
      scatterLines(rnd, 1, '#ffd43b', 5, () => { for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; ctx.moveTo(800 + Math.cos(a) * 58, 92 + Math.sin(a) * 58); ctx.lineTo(800 + Math.cos(a) * 80, 92 + Math.sin(a) * 80); } });
      blob(800, 92, 40, 40, '#fcc419', { gap: 5, opaque: false });
      bigCloud(170, 90, 1, '#ffffff'); bigCloud(480, 140, 0.8, '#f1f9ff'); bigCloud(620, 60, 0.6, '#ffffff');
      hills('#8fd98a', HZ + 10, 50, rnd, 8);
      hills('#6ccf7b', HZ + 40, 30, rnd, 6);
      vGrad(HZ + 40, LH, '#8be08a', '#5fc474');
      // lollipop trees
      [[90, 330, 0.9], [880, 340, 1], [510, 322, 0.6]].forEach(([x, y, s]) => {
        line([[x, y], [x, y - 90 * s]], INK, 6 * s); line([[x, y], [x, y - 90 * s]], '#fff', 3 * s);
        shape(ell(x, y - 120 * s, 34 * s, 34 * s, 20), x > 500 ? '#f783ac' : '#74c0fc');
      });
      groundTufts(rnd, '#3c9a55', 80);
    },
    forest(rnd) {
      vGrad(0, HZ + 40, '#cdb8e8', '#efe6fa');
      [[110, 250, 1.1, '#e599f7'], [820, 230, 1.3, '#f783ac'], [470, 280, 0.8, '#b197fc']].forEach(([x, y, s, c]) => {
        shape([[x - 18 * s, HZ + 20], [x - 14 * s, y], [x + 14 * s, y], [x + 18 * s, HZ + 20]], '#f4e8d0', { gap: 8, tint: '30' });
        const cap = ell(x, y, 90 * s, 70 * s, 22, PI, PI * 2); cap.push([x + 90 * s, y], [x - 90 * s, y]);
        shape(cap, c, { gap: 8, tint: '40' });
      });
      [[40, 0.9], [300, 0.6], [640, 0.7], [920, 1]].forEach(([x, s]) => shape(rectPts(x - 22 * s, 0, x + 22 * s, HZ + 30), '#7d6a5a', { gap: 9, tint: '40' }));
      for (let i = 0; i < 4; i++) bigCloud(100 + i * 260, 250 + (i % 2) * 20, 1.3, '#ffffff');
      vGrad(HZ + 30, LH, '#a9c995', '#7aa27b');
      groundTufts(rnd, '#4d7a55', 70);
      dots(rnd, 24, ['#fff3a0'], 2, 4);
    },
    beach(rnd) {
      vGrad(0, HZ - 30, '#8fd8ff', '#d9f3ff');
      ctx.fillStyle = '#fff3a0'; ctx.beginPath(); ctx.arc(160, 100, 44, 0, TAU); ctx.fill();
      blob(160, 100, 40, 40, '#fcc419', { gap: 5, opaque: false });
      bigCloud(560, 90, 1, '#ffffff'); bigCloud(820, 150, 0.7, '#ffffff');
      vGrad(HZ - 40, HZ + 30, '#4fc3f7', '#2fa8e0');
      hatch(rectPts(0, HZ - 40, LW, HZ + 30), '#fff', 0.1, 14, 2);
      shape([[640, HZ - 38], [700, HZ - 80], [770, HZ - 40]], '#8cc56a', { gap: 6, tint: '60' });
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(0, HZ + 28);
      for (let x = 0; x <= LW; x += 48) ctx.quadraticCurveTo(x + 24, HZ + 52, x + 48, HZ + 28);
      ctx.lineTo(LW, HZ + 10); ctx.lineTo(0, HZ + 10); ctx.fill();
      vGrad(HZ + 30, LH, '#f3dca2', '#e6c57e');
      groundTufts(rnd, '#c9a45e', 30);
      [[60, 350, 1], [900, 360, 1.1]].forEach(([x, y, s]) => {
        line([[x, y], [x + 16 * s, y - 100 * s], [x + 4 * s, y - 180 * s]], INK, 11 * s); line([[x, y], [x + 16 * s, y - 100 * s], [x + 4 * s, y - 180 * s]], '#c08552', 7 * s);
        [-2.8, -2.2, -1.2, -0.4].forEach(a => shape(ellR(x + 4 * s + Math.cos(a) * 36 * s, y - 180 * s + Math.sin(a) * 18 * s, 38 * s, 10 * s, a * 0.4), '#40c057', { gap: 4 }));
      });
    },
    volcano(rnd) {
      vGrad(0, HZ + 40, '#ffe0b3', '#ff9f7a');
      const v = [[250, HZ + 30], [380, 150], [440, 120], [520, 120], [580, 150], [720, HZ + 30]];
      shape(v, '#6d4c41', { gap: 8, tint: '60' });
      line([[470, 126], [455, 190], [480, 250]], '#ff922b', 6); line([[510, 128], [530, 200]], '#ffa94d', 5);
      blob(490, 122, 36, 9, '#ffa94d', { gap: 3 });
      shape(cloudPts(500, 70, 44, 24), '#ced4da', { gap: 9, tint: '60' }); shape(cloudPts(560, 34, 36, 18), '#ced4da', { gap: 9, tint: '60' });
      hills('#8a4b3d', HZ + 20, 24, rnd, 7);
      vGrad(HZ + 30, LH, '#7a4637', '#5a2e26');
      scatterLines(rnd, 1, '#ff922b', 3.4, () => { for (let i = 0; i < 6; i++) { let x = rnd() * LW, y = HZ + 60 + rnd() * 240; ctx.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (rnd() - 0.5) * 90; y += (rnd() - 0.3) * 40; ctx.lineTo(x, y); } } });
      dots(rnd, 50, ['#ffb347'], 1.2, 2.8);
    },
    fortress(rnd) {
      vGrad(0, HZ + 30, '#c9d6df', '#eaf1f4');
      [[60, 250, 70], [200, 190, 90], [330, 280, 55], [620, 230, 70], [760, 170, 100], [890, 260, 60]].forEach(([x, h, w], i) => {
        shape(rectPts(x - w / 2, HZ + 20 - h * 0.6, x + w / 2, HZ + 30), i % 2 ? '#8fb1b8' : '#9db8c2', { gap: 7, tint: '40' });
        for (let k = 0; k < 4; k++) dot(x - w / 4 + (k % 2) * w / 2, HZ - h * 0.4 + Math.floor(k / 2) * 30, 4, '#ffe066');
      });
      [[130, 110, 80], [820, 90, 100]].forEach(([x, y, r]) => { shape(gearPts(x, y, r, r * 0.78, 12), '#d9a441', { gap: 6, tint: '50' }); blob(x, y, r * 0.3, r * 0.3, '#fff3bf', { noHatch: true }); });
      shape(cloudPts(330, 70, 40, 20), '#fff', { gap: 9, tint: '60' }); shape(cloudPts(660, 50, 34, 16), '#fff', { gap: 9, tint: '60' });
      vGrad(HZ + 30, LH, '#a9bbc1', '#8399a1');
      ctx.strokeStyle = 'rgba(43,26,74,.3)'; ctx.lineWidth = 2.6; ctx.beginPath();
      for (let y = HZ + 70; y < LH; y += 70) { ctx.moveTo(0, y); ctx.lineTo(LW, y); }
      for (let x = 60; x < LW; x += 120) { ctx.moveTo(x, HZ + 30); ctx.lineTo(x - (x - 480) * 0.35, LH); }
      ctx.stroke();
    },
  };

  function drawDungeonBackdrop(theme, rnd) {
    const tint = TINT[theme] || '#7bc96f';
    const wall = mix('#4a4560', tint, 0.2), floor = mix('#3a3552', tint, 0.15), mortar = mix('#1c1730', tint, 0.1);
    ctx.fillStyle = wall; ctx.fillRect(0, 0, LW, HZ + 40);
    ctx.strokeStyle = mortar; ctx.lineWidth = 3; ctx.beginPath();
    for (let r = 0, y = 0; y < HZ + 40; r++, y += 46) {
      ctx.moveTo(0, y); ctx.lineTo(LW, y);
      for (let x = -(r % 2) * 55; x < LW; x += 110) { ctx.moveTo(x, y); ctx.lineTo(x, y + 46); }
    }
    ctx.stroke();
    [150, 480, 810].forEach(x => {
      const a = ell(x, 190, 70, 110, 18, PI, PI * 2); a.push([x + 70, HZ + 40], [x - 70, HZ + 40]);
      shape(a, mix(wall, '#000000', 0.5), { opaque: false, tint: 'c0', gap: 8, ink: mortar });
    });
    [[300, tint], [660, '#fcc419']].forEach(([x, c]) => {
      shape([[x - 22, 60], [x + 22, 60], [x + 22, 150], [x, 176], [x - 22, 150]], c, { gap: 6, tint: '70' });
    });
    vGrad(HZ + 40, LH, floor, mix(floor, '#000000', 0.35));
    ctx.strokeStyle = mortar; ctx.lineWidth = 2.6; ctx.beginPath();
    for (let y = HZ + 80; y < LH; y += 64) { ctx.moveTo(0, y); ctx.lineTo(LW, y); }
    for (let x = 0; x < LW; x += 110) { ctx.moveTo(x, HZ + 40); ctx.lineTo(x - (x - 480) * 0.5, LH); }
    ctx.stroke();
    // wall torches
    [[60, 150], [900, 150]].forEach(([x, y]) => {
      shape(rectPts(x - 5, y, x + 5, y + 50), '#6c4a2f', { gap: 3 });
      shape([[x, y - 36], [x + 14, y - 10], [x + 8, y + 6], [x - 8, y + 6], [x - 14, y - 10]], '#ff922b', { gap: 3 });
      shape([[x, y - 14], [x + 7, y - 2], [x - 7, y - 2]], '#ffd43b', { gap: 2.4 });
    });
    vignette(0.35);
  }

  function drawBackdrop(theme, dungeon, sd) {
    seed = 1 + (sd % 100000) * 5;
    const rnd = mulberry(sd + 77);
    if (dungeon) drawDungeonBackdrop(theme, rnd);
    else (BACKDROP[theme] || BACKDROP.meadow)(rnd);
    platforms();
    frameBorder(dungeon ? '#2b2640' : 'rgba(43,26,74,.55)');
  }

  /* ========================= SPRITE CACHE ========================= */
  const HERO_IDS = ['sao', 'tho', 'robot', 'meo', 'cun', 'nam', 'cu', 'rua', 'khunglong', 'giot'];
  const BOSS_IDS = ['gloomo', 'maygiong', 'bulong', 'doi', 'ma', 'rong', 'nhen', 'bingo', 'camap', 'meomun'];
  const HERO_DRAW = {}, BOSS_DRAW = {};
  HERO_IDS.forEach((id, i) => { HERO_DRAW[id] = HEROES[i].draw; });
  BOSS_IDS.forEach((id, i) => { BOSS_DRAW[id] = VILLAINS[i].draw; });
  const T_OVERRIDE = { khunglong: [1.3, 1.6, 1.9], H08: [1.3, 1.6, 1.9] }; // keeps the "Ríuuu!" text out of the (mirrorable) sprite
  const FACES_RIGHT = { rong: 1, camap: 1 };           // flipped in battle so they look at the hero (old ids and cast codes)
  const CAST_FACES_RIGHT = { V06: 1, V09: 1, V37: 1 };   // cast villains drawn facing right (flipped in battle so they look at the hero)
  const AURA_COL = { meadow: '#ff6fb5', forest: '#51cf66', beach: '#22d3ee', volcano: '#ff5a1f', fortress: '#19e6c8' };
  const TIER_RING = ['', '', '#ffd43b', '#ff6b6b'];
  const GLOW_KINDS = { torch: '#ffb347', lamp: '#ffe066', vent: '#ff922b' };
  const fallbackDraw = () => { shadow(100, 50); blob(100, 120, 50, 50, '#ced4da'); txt('?', 100, 140, 50, INK, 0); };

  let cv = null, g = null;
  let cssW = LW, cssH = LH, bw = LW, bh = LH, sc = 1, ox = 0, oy = 0;
  let scene = null, sceneAt = 0, paused = false;
  let stageMsg = null, stage = null;
  let sprites = new Map(), backdrops = new Map(), glows = new Map();
  let goneKey = null;

  const pxFor = size => Math.max(16, Math.ceil(size * sc / 4) * 4);
  /* Byte-budgeted LRU: entries are {s, bytes, used, gen}. Mob sprites (random seed per mob) are dropped on every
     'stage' message, decor not used in the stage being replaced is dropped too; hero/boss sprites stay cached.
     The budget (sum of w*h*4) is a safety net: least-recently-used entries go first, never a decor of the live stage. */
  let SPRITE_BUDGET = 150 * 1024 * 1024;   // lowered on phones (init message: lowMem)
  let spriteBytes = 0, useTick = 0, stageGen = 0;
  function spriteDrop(k) {
    const e = sprites.get(k);
    if (e) { spriteBytes -= e.bytes; sprites.delete(k); }
  }
  function spriteTrim() {
    if (spriteBytes <= SPRITE_BUDGET) return;
    const list = [];
    sprites.forEach((e, k) => { if (!(e.gen === stageGen && k.charAt(0) === 'd')) list.push([e.used, k]); });
    list.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < list.length - 1 && spriteBytes > SPRITE_BUDGET; i++) spriteDrop(list[i][1]); // newest entry always survives
  }
  function insertSprite(k, s, pre) {
    let bytes = 0;
    s.v.forEach(pair => { bytes += pair[0].width * pair[0].height * 4; if (pair[1] !== pair[0]) bytes += pair[1].width * pair[1].height * 4; });
    const e = { s, bytes, used: ++useTick, gen: stageGen, pre: pre || '' };
    sprites.set(k, e);
    spriteBytes += bytes;
    spriteTrim();
    return e;
  }
  function cached(key, px, make) {
    const k = key + '|' + px;
    let e = sprites.get(k);
    if (!e) {
      if (ASYNC && (drawing || warming)) return wantSprite(k, px, make);   // never build inside a frame: placeholder now, real sprite from the job queue
      const pt0 = performance.now();
      const s = make(px);
      pf('spr ' + k, pt0); bacc(pt0);
      e = insertSprite(k, s, jobPre);
    }
    e.used = ++useTick; e.gen = stageGen;
    return e.s;
  }
  /* ===== idle work queue (async mode: init message async:true; the game page sets it, test pages keep the synchronous behaviour) =====
     A cache build is CPU raster: floor ~70 ms, backdrop ~60 ms, a hero or mob sprite 20-60 ms on a fast PC, so seconds on a phone. If they all
     happened inside the first frame of a stage or battle the game froze for seconds and then ran at 15 FPS for a while. In async mode nothing is built
     inside a frame: a draw that misses a cache shows a cheap placeholder (or skips the item) and queues the build; after each frame a few ms of queued
     jobs run, one canvas at a time (the drawing is recorded first, then every canvas is rasterised by its own job). The page also sends 'prestage'
     while the kid is still on the overworld panel, so most jobs are done before the stage starts. */
  let ASYNC = false, drawing = false, warming = false, jobPre = '', wantHi = true, DEFER = null, buildMs = 0, loTick = 0;
  let atkHold = false;   // set by drawBattle while a hero attack runs (answer -> the rebound is over, ~hit + 0.66 s): idle (lo) jobs wait, a 10-80 ms phone build must not land in the dash / chop / impact
  const jobsHi = [], jobsLo = [], jobKeys = new Map();   // key -> job; hi = something on screen needs it now
  const bacc = t0 => { buildMs += performance.now() - t0; };   // time spent building caches inside the current frame (kept out of the FPS governor)
  function addJob(key, fn, hi, front, tag) {
    const old = jobKeys.get(key);
    if (old) { if (hi && !old.hi) promoteJob(old); return; }
    const j = { key, fn, hi: !!hi, tag: tag === undefined ? jobPre : tag };
    jobKeys.set(key, j);
    const q = j.hi ? jobsHi : jobsLo;
    if (front) q.unshift(j); else q.push(j);
  }
  function promoteJob(j) { const i = jobsLo.indexOf(j); if (i >= 0) { jobsLo.splice(i, 1); j.hi = true; jobsHi.push(j); } }
  function promoteTag(tag) { jobsLo.slice().forEach(j => { if (j.tag === tag) promoteJob(j); }); }
  const building = new Map();   // sprite key -> job tag, from the moment its canvases are recorded until it is published
  /** A sprite that is half built (recorded, canvases waiting) is promoted step by step in order; it is never recorded a second time. */
  function promoteSprite(k) {
    const pre = 'f|' + k + '|', steps = jobsLo.filter(j => j.key.indexOf(pre) === 0);
    steps.sort((a, b) => +a.key.slice(pre.length) - +b.key.slice(pre.length));
    steps.forEach(promoteJob);
  }
  function clearJobs() { jobsHi.length = 0; jobsLo.length = 0; jobKeys.clear(); building.clear(); }
  /** Drop queued jobs whose tag matches (jobs of a stage that was abandoned or evicted must not steal frames). Untagged jobs (icons, world layers) stay. */
  function cancelWhere(match) {
    [jobsHi, jobsLo].forEach(q => { for (let i = q.length - 1; i >= 0; i--) if (q[i].tag && match(q[i].tag)) { jobKeys.delete(q[i].key); q.splice(i, 1); } });
    building.forEach((tag, k) => { if (tag && match(tag)) building.delete(k); });
  }
  const cancelTag = tag => cancelWhere(t => t === tag);
  const cancelStale = keep => cancelWhere(t => t !== keep);
  /** Run queued jobs for about `budget` ms (always at least one hi job; idle jobs only when the frame left slack, or every 6th frame). */
  function pumpJobs(budget) {
    const s0 = performance.now();
    for (let n = 0; n < 40; n++) {
      let j = jobsHi.shift();
      if (!j) { if (atkHold || (budget < 3 && ++loTick % 6)) break; j = jobsLo.shift(); }
      if (!j) break;
      jobKeys.delete(j.key);
      const q0 = performance.now(), pre0 = jobPre;
      jobPre = j.tag;
      try { j.fn(j); } catch (e) { console.error('job ' + j.key + ': ' + (e && e.stack)); }
      jobPre = pre0;
      pf('job ' + j.key.slice(0, 40), q0);
      if (performance.now() - s0 >= budget) break;
    }
  }
  /** Queue the build of one sprite: step 1 records all its canvases (cheap), then one job per canvas rasterises it, the last one publishes it. */
  function queueSprite(k, px, make, hi, tag) {
    if (building.has(k)) { if (hi) promoteSprite(k); return; }
    addJob('s|' + k, job => {
      if (sprites.has(k) || building.has(k)) return;
      building.set(k, job.tag);
      const lst = [];
      DEFER = lst;
      let sp;
      try { sp = make(px); } finally { DEFER = null; }
      // the sprite is published once its open-eye canvases are rasterised; the blink canvases (0.17 s every 3.7 s) follow as idle work,
      // until then a blink just shows the open eyes
      const blinks = sp.v.map(pair => (pair[1] !== pair[0] ? pair[1] : null));
      sp.v.forEach((pair, vi) => { if (blinks[vi]) pair[1] = pair[0]; });
      const steps = lst.filter(e => e.open).map(e => () => flushCtx(e.x));
      steps.push(() => { building.delete(k); if (!sprites.has(k)) insertSprite(k, sp, job.tag); });
      for (let n = steps.length - 1; n >= 0; n--) addJob('f|' + k + '|' + n, steps[n], job.hi, true, job.tag);
      lst.filter(e => !e.open).forEach(e => addJob('b|' + k + '|' + e.vi, () => {
        const en = sprites.get(k);
        if (!en || en.s !== sp) return;   // evicted meanwhile
        flushCtx(e.x);
        sp.v[e.vi][1] = blinks[e.vi];
        const b = blinks[e.vi].width * blinks[e.vi].height * 4;
        en.bytes += b; spriteBytes += b;
      }, false, false, job.tag));
    }, hi, false, tag);
  }
  let PH_ = null;
  /** Stand-in shown while a sprite is still queued: a soft translucent blob (same shape as a sprite: 3 boil seeds x open/blink). */
  function placeholder() {
    if (!PH_) {
      const c = new OffscreenCanvas(64, 64), x = c.getContext('2d');
      x.fillStyle = 'rgba(43,26,74,.10)'; x.beginPath(); x.ellipse(32, 55, 22, 5, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(150,130,190,.22)'; x.beginPath(); x.ellipse(32, 34, 17, 21, 0, 0, Math.PI * 2); x.fill();
      PH_ = { px: 64, v: [[c, c], [c, c], [c, c]], float: false, ph: true };
    }
    return PH_;
  }
  function wantSprite(k, px, make) { queueSprite(k, px, make, wantHi, jobPre); return placeholder(); }
  function cacheBytes() {
    let n = spriteBytes + sizedBytes + inkBytes;
    backdrops.forEach(c => { n += c.width * c.height * 4; });
    if (stage && stage.floor) n += stage.floor.width * stage.floor.height * 4;
    n += owBytes;
    if (grainFull) n += grainFull.width * grainFull.height * 4;
    preStages.forEach(p => { if (p.floor) n += p.floor.width * p.floor.height * 4; });
    return n;
  }
  /** New stage: evict mobs and map sprites (decor) not used while the previous stage was live. */
  function onNewStage(key, keep) {
    Array.from(sprites.keys()).forEach(k => {
      const e = sprites.get(k), c = k.charAt(0);
      if ((e.pre && e.pre === key) || (keep && keep.has(k))) return;   // built ahead of time ('prestage') for exactly this stage, or decor it shares with the last one
      if (c === 'm' || (c !== 'h' && c !== 'b' && c !== 'w' && e.gen < stageGen)) spriteDrop(k);
    });
    stageGen++;
    sprites.forEach((e, k) => { if (e.pre === key || (keep && keep.has(k))) e.gen = stageGen; });
  }
  /** Pre-render `fn` (200x200 space) into px*px canvases: variants (3 boil seeds) x (open, blink). */
  function buildSprite(px, fn, o) {
    o = o || {};
    const prev = ctx, k = px / 200, nv = o.variants || 3, tv = o.T || [0.3, 0.9, 1.5], v = [];
    for (let i = 0; i < nv; i++) {
      const pair = [];
      for (let b = 0; b < (o.blink ? 2 : 1); b++) {
        const c = new OffscreenCanvas(px, px);
        ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.setTransform(k, 0, 0, k, 0, 0);
        T = tv[i % tv.length]; BLINK = !!b;
        seed = 1 + ((o.sd || 0) % 1000000) * 131 + i * 7919;
        OUTLINE_K = o.bold ? 1.3 : 1;
        try { fn(); } catch (e) { console.error('sprite error', e && e.message); }
        OUTLINE_K = 1;
        waxGrain(ctx, px, px, i, 'destination-out', 1);   // crayon: scrape the wax (same grain for the blink pair)
        if (DEFER) DEFER.push({ x: ctx, open: !b, vi: i }); else flushCtx(ctx);   // job queue: the canvas is rasterised by its own job
        pair.push(c);
      }
      if (pair.length < 2) pair.push(pair[0]);
      v.push(pair);
    }
    ctx = prev; BLINK = false;
    return { px, v };
  }
  /** Cast sprite (hero H.. / villain V.. / CU) -> cached 3 boil seeds x (open, blink); `.float` = hover instead of squash. */
  function castSprite(prefix, code, size, fallback) {
    return cached(prefix + '|' + code, pxFor(size), px => {
      const s = buildSprite(px, castDraw(code) || fallback || fallbackDraw, { blink: true, bold: true, sd: strHash(code), T: T_OVERRIDE[code] });
      s.float = isFloat(code);
      return s;
    });
  }
  const heroSprite = (id, size) => { const c = heroCode(id); return castSprite('h', c, size, HERO_DRAW[id]); };
  const bossSprite = (id, size) => castSprite('b', id, size, BOSS_DRAW[id]);
  const mobKey = l => (l.sprite ? 's|' + l.sprite : ['m', l.seed, l.body, l.color, l.accent, l.eyes, l.top, l.mouth, l.feet ? 1 : 0, l.tier].join('|'));
  const mobSprite = (look, size) => (look.sprite ? castSprite('m', look.sprite, size) : cached(mobKey(look), pxFor(size), px =>
    buildSprite(px, () => drawMob(look), { blink: true, bold: true, sd: look.seed | 0 })));
  /** Size multiplier for a mob look: cast sprites 1 + 0.08 tier, old procedural looks 1 + 0.1 tier. */
  const mobScale = look => 1 + (look.sprite ? 0.08 : 0.1) * (look.tier | 0);
  const weaponSprite = (w, size) => cached('w|' + w.type + '|' + w.rarity, pxFor(size), px =>
    buildSprite(px, () => drawWeapon(w.type, w.rarity | 0), { sd: strHash(w.type) }));
  const propSprite = (name, size, fn) => cached('p|' + name, pxFor(size), px => buildSprite(px, fn, { variants: 1, sd: strHash(name) }));

  let grainFull = null;
  function layerGrain(w, h) {
    if (!grainFull || grainFull.width !== w || grainFull.height !== h) {
      grainFull = new OffscreenCanvas(w, h);
      const gx = grainFull.getContext('2d', { willReadFrequently: true });
      waxGrain(gx, w, h, 0, 'source-over', 1);
      flushCtx(gx);
    }
    return grainFull;
  }
  /** Render a full 960x600 layer (floor / backdrop) at the current backing scale. */
  function renderLayer(fn, grain, lw) {   // lw: logical width (default 960; the intro layers are wider to have pan room)
    lw = lw || LW;
    const w = Math.max(1, Math.round(lw * sc)), h = Math.max(1, Math.round(LH * sc));
    const c = new OffscreenCanvas(w, h), prev = ctx, pt0 = performance.now();
    try {
      ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.setTransform(w / lw, 0, 0, h / LH, 0, 0);
      try { fn(); } catch (e) { console.error('layer error', e && e.stack); }
      // crayon: paper shows through the wax. The speckle layer is the same for every layer of this size: painted once, then one 1:1 blit per layer
      // (the pattern fill was ~25% of a layer build)
      const gf = layerGrain(w, h);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = grain === undefined ? 0.65 : grain; ctx.drawImage(gf, 0, 0); ctx.restore();
      flushCtx(ctx);
    } finally { ctx = prev; }
    pf('layer ' + w + 'x' + h, pt0); bacc(pt0);
    return c;
  }
  function getBackdrop(theme, dungeon, peek) {
    const key = theme + (dungeon ? '!' : '');
    let c = backdrops.get(key);
    if (!c && peek && ASYNC) { addJob('bd|' + key, () => getBackdrop(theme, dungeon), true); return null; }   // drawing a frame: queue it
    if (!c) {
      if (backdrops.size >= 3) backdrops.delete(backdrops.keys().next().value);
      c = renderLayer(() => drawBackdrop(theme, !!dungeon, strHash(key)), dungeon || theme === 'volcano' ? 0.45 : 0.65);
      backdrops.set(key, c);
    }
    return c;
  }
  /* Aura halos are big (up to ~700x650 device px): blitting the small 96/128 px gradient sprites scaled up ~7x is the
     most expensive thing in a boss frame on CPU raster, so they are re-painted (vector gradient) once per size and drawn 1:1. */
  let SIZED_BUDGET = 32 * 1024 * 1024;
  let sizedGl = new Map(), sizedBytes = 0;
  /* Eviction never touches an entry used in the last SIZED_PIN_MS (the live aura / halo / orb layers of the running fight): on a big lowMem
     screen the working set of a boss cast (aura + halo + orb body + trail + crescent) can exceed SIZED_BUDGET, and evicting live layers
     rebuilt them every frame (orb flicker). The budget is therefore soft (up to 2x while everything is in use); only older entries go first. */
  const SIZED_PIN_MS = 1500;
  /** the layers are painted at device scale, so their bytes grow with sc^2: the budget follows (x1 at sc <= 2 ... x2 at sc >= 2.83), capped at 2x the base (24 MB on lowMem) */
  const sizedBudget = () => SIZED_BUDGET * clamp((sc / 2) * (sc / 2), 1, 2);
  function sizedEvict(now, keepK) {
    const B = sizedBudget();
    for (const [o, oe] of sizedGl) {
      if (sizedBytes <= B) return;
      if (o !== keepK && now - oe.t >= SIZED_PIN_MS) { sizedBytes -= oe.bytes; sizedGl.delete(o); }
    }
    for (const [o, oe] of sizedGl) {   // hard cap: still far over with everything in use -> drop the least recently used anyway (not the current frame's)
      if (sizedBytes <= B * 1.5) return;
      if (o !== keepK && now - oe.t >= 300) { sizedBytes -= oe.bytes; sizedGl.delete(o); }
    }
  }
  function sizedGlow(key, wPx, hPx, paint) {
    const k = key + '|' + wPx + 'x' + hPx;
    let e = sizedGl.get(k);
    const pt0 = performance.now();
    if (e) { e.t = pt0; sizedGl.delete(k); sizedGl.set(k, e); return e.c; }   // LRU: re-insert at the end
    const c = new OffscreenCanvas(wPx, hPx);
    const gx = c.getContext('2d', { willReadFrequently: true });
    paint(gx, wPx, hPx); flushCtx(gx);
    pf('glow ' + k, pt0); bacc(pt0);
    e = { c, bytes: wPx * hPx * 4, t: performance.now() };
    sizedGl.set(k, e); sizedBytes += e.bytes;
    sizedEvict(e.t, k);
    return c;
  }
  /** Smooth radial glow (aura / halo): when its 1:1 bitmap would be huge (> 8 MB: tablets beyond ~1500x900 CSS at dpr 2) it is painted at HALF
   *  size and blitted 2x by blitSnapped (img.dw / img.dh = the on-screen size): a soft gradient does not show it, and it is 4x less memory.
   *  Not used below that: a scaled drawImage leaves the CPU-raster fast path (+14 ms per boss frame on a phone, measured). */
  const SOFT_GLOW_BYTES = 8 * 1024 * 1024;
  function softGlow(key, wPx, hPx, paint) {
    if (wPx * hPx * 4 <= SOFT_GLOW_BYTES) return sizedGlow(key, wPx, hPx, paint);
    const c = sizedGlow(key + '~', wPx >> 1, hPx >> 1, paint);
    c.dw = wPx; c.dh = hPx;
    return c;
  }
  const paintGlowAt = (color) => (x, w, h) => {
    const gr = x.createRadialGradient(w / 2, w / 2, w * 2 / 96, w / 2, w / 2, w / 2);   // same stops as glowSprite, ellipse via the non-uniform fillRect below
    gr.addColorStop(0, rgba(color, 0.75)); gr.addColorStop(0.5, rgba(color, 0.25)); gr.addColorStop(1, rgba(color, 0));
    x.setTransform(1, 0, 0, h / w, 0, 0); x.fillStyle = gr; x.fillRect(0, 0, w, w);
  };
  const paintDarkAt = (x, w, h) => {
    const gr = x.createRadialGradient(w / 2, w / 2, w * 8 / 128, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(10,0,24,.85)'); gr.addColorStop(0.55, 'rgba(40,6,70,.55)'); gr.addColorStop(1, 'rgba(20,0,40,0)');
    x.setTransform(1, 0, 0, h / w, 0, 0); x.fillStyle = gr; x.fillRect(0, 0, w, w);
  };
  /** 1:1 blit of a pre-sized sprite centred on (cx, cy) in the current transform, snapped to whole device pixels
   *  (a fractional offset drops drawImage off the fast path: 0.3 ms -> 3.6 ms for a 700x650 halo on CPU raster). */
  function blitSnapped(img, cx, cy, alpha, op) {
    const m = g.getTransform();
    const iw = img.dw || img.width, ih = img.dh || img.height;   // softGlow bitmaps are half size and drawn 2x (dw / dh)
    const x = Math.round(m.e + cx * m.a - iw / 2), y = Math.round(m.f + cy * m.d - ih / 2);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = alpha; g.globalCompositeOperation = op;
    if (img.dw) g.drawImage(img, x, y, iw, ih); else g.drawImage(img, x, y);
    g.restore();
  }
  /** Full-layer (floor / backdrop) blit at whole device pixels, 1:1: the layer is already rendered at backing scale, and
   *  a scaled or fractionally-offset drawImage is ~10x slower on CPU raster. (dx, dy) in logical px. */
  function blitLayer(img, dx, dy) {
    const m = g.getTransform();
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(img, Math.round(m.e + dx * m.a), Math.round(m.f + dy * m.d));
    g.restore();
  }
  /** The still layer for a screen shake: only the edge strips that the shifted copy (blitLayer at dx, dy, clipped to the stage) does not cover. Same pixels as blitting it whole under the shifted copy. */
  function blitLayerEdges(img, dx, dy) {
    const m = g.getTransform(), w = img.width, h = img.height, x0 = Math.round(m.e), y0 = Math.round(m.f);
    const sx = Math.round(m.e + dx * m.a) - x0, sy = Math.round(m.f + dy * m.d) - y0;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    if (sx > 0) g.drawImage(img, 0, 0, Math.min(sx, w), h, x0, y0, Math.min(sx, w), h);
    else if (sx < 0) { const k = Math.min(-sx, w); g.drawImage(img, w - k, 0, k, h, x0 + w - k, y0, k, h); }
    if (sy > 0) g.drawImage(img, 0, 0, w, Math.min(sy, h), x0, y0, w, Math.min(sy, h));
    else if (sy < 0) { const k = Math.min(-sy, h); g.drawImage(img, 0, h - k, w, k, x0, y0 + h - k, w, k); }
    g.restore();
  }
  function glowSprite(color) {
    let c = glows.get(color);
    if (!c) {
      c = new OffscreenCanvas(96, 96);
      const x = c.getContext('2d', { willReadFrequently: true }), gr = x.createRadialGradient(48, 48, 2, 48, 48, 48);
      gr.addColorStop(0, rgba(color, 0.75)); gr.addColorStop(0.5, rgba(color, 0.25)); gr.addColorStop(1, rgba(color, 0));
      x.fillStyle = gr; x.fillRect(0, 0, 96, 96);
      glows.set(color, c);
    }
    return c;
  }

  const stageKey = sm => (sm.s | 0) + '|' + (sm.seed | 0) + '|' + (sm.theme || 'meadow') + (sm.dungeon ? '!' : '');
  const decorKey = (d, theme) => 'd|' + d.kind + '|' + theme + '|' + (strHash(d.x + ',' + d.y) % 3) + '|' + Math.ceil(Math.max(44, d.r * 3.6) * sc / 8) * 8;
  const preStages = new Map();   // stageKey -> stage built (or being built by the job queue) before the stage message arrived
  /** The cached art of one map stage. Async mode: the floor and the decor sprites are queued (hi = needed now, otherwise idle work). */
  function makeStage(sm, hi) {
    const theme = sm.theme || 'meadow', dungeon = !!sm.dungeon, sd = ((sm.seed | 0) >>> 0) || 1, key = stageKey(sm);
    const st = { key, theme, dungeon, items: [], glows: [], floor: null };
    const ga = dungeon || theme === 'volcano' ? 0.4 : 0.65; // dark grounds: fainter paper specks
    const buildFloor = () => { st.floor = renderLayer(() => drawFloor(theme, dungeon, sd), ga); };
    (sm.decor || []).forEach(d => {
      const S = Math.max(44, d.r * 3.6), variant = strHash(d.x + ',' + d.y) % 3;
      const px = Math.ceil(S * sc / 8) * 8, base = 'd|' + d.kind + '|' + theme + '|' + variant;   // (decorKey below must give the same key)
      const mk = p => buildSprite(p, () => drawDecor(d.kind, theme), { variants: 1, sd: variant * 977 + strHash(d.kind) });
      st.items.push({ k: base + '|' + px, base, px, mk, x: d.x, y: d.y + d.r * 0.7, size: S });
      if (ASYNC) { if (!sprites.has(base + '|' + px)) queueSprite(base + '|' + px, px, mk, hi, key); }
      else cached(base, px, mk);
      if (GLOW_KINDS[d.kind]) st.glows.push({ x: d.x, y: d.y - d.r * 0.9, r: S * 0.8, c: GLOW_KINDS[d.kind], ph: variant * 2.1 });
    });
    st.items.sort((a, b) => a.y - b.y);
    if (ASYNC) {
      addJob('floor|' + key, buildFloor, hi, false, key);
      addJob('bd|' + theme + (dungeon ? '!' : ''), () => getBackdrop(theme, dungeon), false, false, key);   // the battle backdrop: idle work
      // the floor goes first: it is the biggest single piece and the ground everything else stands on
      const q = hi ? jobsHi : jobsLo, fj = jobKeys.get('floor|' + key);
      if (fj) { const ix = q.indexOf(fj); if (ix > 0) { q.splice(ix, 1); q.unshift(fj); } }
    } else { buildFloor(); getBackdrop(theme, dungeon); }
    return st;
  }
  /** Decor sprite of a stage item, or null while it is still queued. */
  function decorImg(it) {
    let e = sprites.get(it.k);
    if (!e) {   // evicted, or never built (a stale prestage): build it again
      if (!ASYNC) { cached(it.base, it.px, it.mk); e = sprites.get(it.k); }
      else { queueSprite(it.k, it.px, it.mk, true, ''); return null; }
      if (!e) return null;
    }
    e.used = ++useTick; e.gen = stageGen;
    return e.s.v[0][0];
  }
  /** Idle work for a stage: the sprites the map and the first fights will need (map sizes first, then battle sizes). Called with the stage
   *  key as the job tag; w = { hero, mobs: [look], boss: bossId|null, weapon: {type, rarity}|null }. */
  function queueWarm(w, key) {
    if (!ASYNC || !w || !cv) return;
    warming = true; wantHi = false; const pj = jobPre; jobPre = key;
    try {
      const mobs = w.mobs || [];
      if (w.hero) heroSprite(w.hero, 92);
      mobs.forEach(l => mobSprite(l, 88 * mobScale(l)));
      if (w.boss) bossSprite(w.boss, 160);
      chestSprite(false, true); chestSprite(false, false); portalSprite(false); portalSprite(true);
      if (w.boss) propSprite('barrier', 215, drawBarrier_);
      if (w.hero) heroSprite(w.hero, HERO_S);
      mobs.forEach(l => mobSprite(l, 190 * mobScale(l)));
      if (w.boss) bossSprite(w.boss, 290);
      if (w.weapon) weaponSprite(w.weapon, 150);
    } catch (e) { console.error('warm: ' + (e && e.message)); } finally { warming = false; wantHi = true; jobPre = pj; }
  }
  const chestSprite = (open, locked) => propSprite(open ? 'chestO' : locked ? 'chestL' : 'chestC', 92, () => drawChest(open, locked));
  const portalSprite = active => propSprite(active ? 'portalOn' : 'portalOff', 150, () => drawPortalFrame(active));

  /* ========================= DRAW HELPERS ========================= */
  const NO = {};
  let scratch = null, scratchX = null;
  function tinted(img, color, alpha) {
    const w = img.width, h = img.height;
    if (!scratch || scratch.width < w || scratch.height < h) {
      scratch = new OffscreenCanvas(Math.max(w, 64), Math.max(h, 64));
      scratchX = scratch.getContext('2d', { willReadFrequently: true });
    }
    scratchX.globalCompositeOperation = 'source-over';
    scratchX.globalAlpha = 1;
    scratchX.clearRect(0, 0, scratch.width, scratch.height);
    scratchX.drawImage(img, 0, 0);
    scratchX.globalCompositeOperation = 'source-atop';
    scratchX.globalAlpha = alpha;
    scratchX.fillStyle = color;
    scratchX.fillRect(0, 0, w, h);
    scratchX.globalAlpha = 1;
    scratchX.globalCompositeOperation = 'source-over';
    return scratch;
  }
  /** Draw a cached character sprite: (cx, baseY) is the point between its feet. */
  function drawChar(spr, cx, baseY, size, o) {
    o = o || NO;
    const img = spr.v[o.vi || 0][o.blink ? 1 : 0], top = -size * 0.93;
    if (o.snap && !spr.ph && !o.rot && (o.sx || 1) === 1 && (o.sy || 1) === 1 && !o.over) {   // calm pose (skill orb up): whole-pixel native-size blit, the fast path on CPU raster
      const m = g.getTransform(), x = Math.round(m.e + (cx + (o.dx || 0)) * m.a), y = Math.round(m.f + (baseY + (o.dy || 0)) * m.d), w = img.width, h = img.height;
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      if (o.alpha !== undefined) g.globalAlpha = o.alpha;
      const fl = o.flash && o.flash[1] > 0.01 ? tinted(img, o.flash[0], o.flash[1]) : null;
      if (o.flip < 0) { g.translate(x, y); g.scale(-1, 1); g.drawImage(img, Math.round(-w / 2), Math.round(-h * 0.93)); if (fl) g.drawImage(fl, 0, 0, w, h, Math.round(-w / 2), Math.round(-h * 0.93), w, h); }
      else { g.drawImage(img, Math.round(x - w / 2), Math.round(y - h * 0.93)); if (fl) g.drawImage(fl, 0, 0, w, h, Math.round(x - w / 2), Math.round(y - h * 0.93), w, h); }
      g.restore();
      return;
    }
    g.save();
    g.translate(cx + (o.dx || 0), baseY + (o.dy || 0));
    if (o.rot) g.rotate(o.rot);
    g.scale((o.flip || 1) * (o.sx || 1), o.sy || 1);
    if (o.alpha !== undefined) g.globalAlpha = o.alpha;
    g.drawImage(img, -size / 2, top, size, size);
    if (o.flash && o.flash[1] > 0.01) {
      const s = tinted(img, o.flash[0], o.flash[1]);
      g.drawImage(s, 0, 0, img.width, img.height, -size / 2, top, size, size);
    }
    if (o.over) o.over(top, size); // overlay drawn in the sprite's own transformed space (origin = feet)
    g.restore();
  }
  /** Idle motion shared by all cast sprites: floaters hover (dy), everything else squashes (sx/sy). */
  function idleMotion(spr, t, ph, size, amp) {
    const s = Math.sin(t * 3 + ph);
    if (spr.float) return { dy: Math.sin(t * 2 + ph) * 5 * size / 200 - 4, sx: 1, sy: 1 };
    return { dy: 0, sx: 1 + amp * s, sy: 1 - amp * s };
  }

  /* ---- boss aura: animated flames + rotating ring + sparks, drawn live with a handful of strokes ---- */
  let darkAuraSpr = null;
  function darkAura() {
    if (!darkAuraSpr) {
      darkAuraSpr = new OffscreenCanvas(128, 128);
      const x = darkAuraSpr.getContext('2d', { willReadFrequently: true }), gr = x.createRadialGradient(64, 64, 8, 64, 64, 64);
      gr.addColorStop(0, 'rgba(10,0,24,.85)'); gr.addColorStop(0.55, 'rgba(40,6,70,.55)'); gr.addColorStop(1, 'rgba(20,0,40,0)');
      x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    }
    return darkAuraSpr;
  }
  /** (cx, cy) = body centre, R = aura radius. kind: theme id or 'CU'. */
  /** Pre-sized halo sprites of an aura (cached); also called ahead of time by prewarmAura so the first boss frame does not hitch. */
  function auraHalos(R, cu, col) {
    const q = v => Math.max(16, Math.round(v * sc / 16) * 16);   // device px, multiple of 16
    return {
      dark: cu ? softGlow('dark', q(R * 2.9), q(R * 2.7), paintDarkAt) : null,
      glow: softGlow('g' + col, q(R * 2.6), q(R * 2.4), paintGlowAt(col)),
    };
  }
  const auraColOf = kind => (kind === 'CU' ? '#9d4edd' : AURA_COL[kind] || '#ffa94d');
  let warmKey = '';
  function prewarmAura(sc0) {
    if (!cv || !sc0) return;
    let R = 0, kind = '';
    if (sc0.mode === 'battle' && sc0.battle && sc0.battle.enemy && sc0.battle.enemy.bossId) {
      R = 290 * 0.62; kind = sc0.battle.enemy.bossId === 'CU' ? 'CU' : sc0.battle.theme || 'meadow';
    } else if (sc0.mode === 'map' && sc0.map && sc0.map.boss && !sc0.map.boss.sealed) {
      const b = sc0.map.boss; R = 160 * 0.62; kind = b.bossId === 'CU' ? 'CU' : b.theme || (stage && stage.theme) || 'meadow';
    }
    if (!R) return;
    const key = kind + '|' + sc;
    if (key === warmKey) return;
    warmKey = key;
    try { auraHalos(R, kind === 'CU', auraColOf(kind)); } catch (e) { /* warm-up is best effort */ }
  }
  function drawAura(cx, cy, R, kind, t, fl) {
    fl = fl === undefined ? 1 : fl;   // fl < 1: gentler flames (overworld lairs, so the building stays visible)
    const cu = kind === 'CU', col = cu ? '#9d4edd' : AURA_COL[kind] || '#ffa94d', hot = cu ? '#e0aaff' : mix(col, '#ffffff', 0.55);
    g.save();
    const hs = auraHalos(R, cu, col);
    if (cu) blitSnapped(hs.dark, cx, cy, 0.75 + 0.2 * Math.sin(t * 2.4), 'source-over');
    blitSnapped(hs.glow, cx, cy, 0.55 + 0.2 * Math.sin(t * 3.3), cu ? 'lighter' : 'source-over');
    // flame tongues around the lower half / sides
    const N = 11, by = cy + R * 0.62;
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1), ang = PI * (0.08 + 0.84 * u), bx = cx + Math.cos(ang + PI) * R * 0.92, y0 = by - Math.sin(ang) * R * 0.35 + R * 0.12;
        const hgt = R * (0.62 + 0.28 * Math.sin(t * 6 + i * 1.9) + 0.14 * Math.sin(t * 11 + i * 3.1)) * (pass ? 0.55 : 1) * (0.7 + 0.5 * Math.sin(ang)) * fl;
        const w = R * 0.15 * (pass ? 0.6 : 1), sway = Math.sin(t * 4 + i * 2.3) * R * 0.08;
        g.moveTo(bx - w, y0); g.quadraticCurveTo(bx - w * 0.6 + sway, y0 - hgt * 0.5, bx + sway * 1.6, y0 - hgt);
        g.quadraticCurveTo(bx + w * 0.6 + sway, y0 - hgt * 0.5, bx + w, y0);
      }
      g.fillStyle = rgba(pass ? hot : col, (pass ? 0.8 : 0.7) * (fl < 1 ? 0.7 : 1)); g.fill();
    }
    // rotating dashed ring (ground ellipse) + a tilted halo
    g.lineCap = 'round';
    g.strokeStyle = rgba(hot, 0.85); g.lineWidth = Math.max(3, R * 0.045);
    g.setLineDash([R * 0.2, R * 0.13]); g.lineDashOffset = -t * R * 0.9;
    g.beginPath(); g.ellipse(cx, cy + R * 0.7, R * 1.0, R * 0.26, 0, 0, TAU); g.stroke();
    g.lineDashOffset = t * R * 0.7; g.strokeStyle = rgba(col, 0.7);
    g.beginPath(); g.ellipse(cx, cy, R * 0.98, R * 1.05, Math.sin(t * 0.9) * 0.25, 0, TAU); g.stroke();
    g.setLineDash([]);
    // rising sparks
    g.strokeStyle = rgba(cu ? '#ffd6ff' : '#ffffff', 0.9); g.lineWidth = Math.max(2, R * 0.025);
    g.beginPath();
    for (let i = 0; i < 7; i++) {
      const ph = (t * 0.55 + i * 0.143) % 1, x = cx + Math.sin(i * 12.9 + ph * 3) * R * 0.95, y = cy + R * 0.7 - ph * R * 1.7, s = (1 - ph) * R * 0.07 + 1.5;
      g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s);
    }
    g.stroke();
    g.restore();
  }
  /** CU: glowing eyes on top of the owl sprite (eyes at (80,98) and (120,98) in the 200-space), drawn in sprite space. */
  function cuEyes(top, size, t) {
    const k = size / 200, pulse = 0.65 + 0.35 * Math.sin(t * 4);
    g.save();
    [80, 120].forEach(ex => {
      const x = (ex - 100) * k, y = top + 98 * k;
      g.globalAlpha = 0.55 + 0.4 * pulse;
      g.drawImage(glowSprite('#c13cff'), x - 34 * k, y - 34 * k, 68 * k, 68 * k);
      g.globalAlpha = 1;
      g.fillStyle = '#b100ff';
      g.beginPath();
      g.arc(x, y, 11 * k, 0, TAU);
      g.fill();
      g.fillStyle = '#ff6bff';
      g.beginPath();
      g.arc(x, y, 7.5 * k, 0, TAU);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(x + 2 * k, y - 2 * k, 3 * k * (0.8 + 0.4 * pulse), 0, TAU);
      g.fill();
    });
    g.restore();
  }
  /** Coloured glow ring on the ground for strong mobs (tier >= 2). */
  function tierRing(x, baseY, size, tier, t) {
    const c = TIER_RING[clamp(tier | 0, 0, 3)];
    if (!c) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.55 + 0.25 * Math.sin(t * 4);
    g.drawImage(glowSprite(c), x - size * 0.62, baseY - size * 0.3, size * 1.24, size * 0.6);
    g.globalAlpha = 0.9; g.strokeStyle = c; g.lineWidth = Math.max(3, size * 0.03);
    g.beginPath(); g.ellipse(x, baseY - size * 0.03, size * 0.44 + Math.sin(t * 4) * 2, size * 0.1, 0, 0, TAU); g.stroke();
    g.restore();
  }
  const boilIdx = t => Math.floor(t * 7.5) % 3;
  const blinkAt = (t, ph) => ((t + ph) % 3.7) < 0.17;
  const phaseOf = id => (strHash(id) % 37) / 10;

  /* Outlined display text (INK stroke + fill, centred on x,y) is cached as a small sprite per (text,size,colour,outline):
     a wide round-joined strokeText is 1-4 ms per label on CPU raster, a cached drawImage is ~0.3 ms. */
  let INK_BUDGET = 20 * 1024 * 1024;
  let inkCache = new Map(), inkBytes = 0, inkMeasure = null;
  const inkKey = (text, size, color, lw, rot) => text + '|' + size + '|' + color + '|' + lw + '|' + (rot || 0);
  function inkEntry(text, size, color, lw, rot) {
    rot = rot || 0;
    const key = inkKey(text, size, color, lw, rot);
    let e = inkCache.get(key);
    if (e) { inkCache.delete(key); inkCache.set(key, e); }   // true LRU
    else {
      const pt0 = performance.now();
      const font = 'bold ' + size + 'px ' + FONT;
      if (!inkMeasure) inkMeasure = new OffscreenCanvas(8, 8).getContext('2d');
      inkMeasure.font = font;
      const tw = Math.ceil(inkMeasure.measureText(text).width + lw + 4), th = Math.ceil(size * 1.4 + lw);
      const cs = Math.abs(Math.cos(rot)), sn = Math.abs(Math.sin(rot));
      const w = Math.ceil(tw * cs + th * sn), h = Math.ceil(tw * sn + th * cs);   // rotation is baked into the sprite
      const c = new OffscreenCanvas(Math.max(1, Math.round(w * sc)), Math.max(1, Math.round(h * sc))), x2 = c.getContext('2d', { willReadFrequently: true });
      x2.scale(c.width / w, c.height / h);
      x2.translate(w / 2, h / 2); x2.rotate(rot);
      x2.font = font; x2.textAlign = 'center'; x2.textBaseline = 'middle'; x2.lineJoin = 'round'; x2.lineWidth = lw;
      x2.strokeStyle = INK; x2.strokeText(text, 0, 0);
      x2.fillStyle = color; x2.fillText(text, 0, 0);
      flushCtx(x2);
      e = { c, w, h, bytes: c.width * c.height * 4 };
      pf('ink ' + text, pt0); bacc(pt0);
      inkCache.set(key, e); inkBytes += e.bytes;
      while (inkBytes > INK_BUDGET && inkCache.size > 1) { const o = inkCache.keys().next().value; inkBytes -= inkCache.get(o).bytes; inkCache.delete(o); }
    }
    return e;
  }
  function inkText(text, x, y, size, color, lw, rot, smoothPos) {
    const e = inkEntry(text, size, color, lw, rot);
    const m = g.getTransform();
    if (!smoothPos && m.b === 0 && m.c === 0 && Math.abs(m.a - sc) < 1e-3 && Math.abs(m.d - sc) < 1e-3) { // unscaled: whole-pixel 1:1 blit (fast path)
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(e.c, Math.round(m.e + x * m.a - e.c.width / 2), Math.round(m.f + y * m.d - e.c.height / 2));
      g.restore();
    } else g.drawImage(e.c, x - e.w / 2, y - e.h / 2, e.w, e.h);
  }
  function popText(text, x, y, a, color, size, o) {
    o = o || NO;
    const life = o.life || 0.9;
    if (a < 0 || a > life) return;
    if (o.minTop !== undefined && !o.soft) y = Math.max(y, o.minTop + Math.ceil(size * 1.4 + Math.max(5, size * 0.24)) * 0.4 + (o.rise === undefined ? 46 : o.rise));
    if (o.soft) {   // readable float (damage numbers): a soft 0.2 s scale-in (no overshoot), a slow ease-out rise through the whole life, a gentle 0.4 s fade; the cached ink sprite is only transformed
      const k = clamp(a / 0.2, 0, 1), e = 1 - (1 - k) * (1 - k) * (1 - k), u = clamp(a / life, 0, 1), rise = o.rise === undefined ? 46 : o.rise;
      const rs = rise * (1 - (1 - u) * (1 - u));
      const ie = inkEntry(text, size, color, Math.max(5, size * 0.24), o.rot);   // (cached sprite: its size places the number so it stays on screen and off the HP cards)
      x = clamp(x, ie.w * 0.5 + 6, LW - ie.w * 0.5 - 6);
      if (o.minTop !== undefined) y = Math.max(y, o.minTop + ie.h * 0.4 + rise);   // the glyphs' top stays under the HP cards (DMG_TOP) when the number is at its highest
      g.save();
      g.translate(x, y - rs);
      g.scale(lerp(0.82, 1, e), lerp(0.82, 1, e));
      g.globalAlpha = clamp(a / 0.12, 0, 1) * (a > life - 0.4 ? smooth(clamp((life - a) / 0.4, 0, 1)) : 1);
      inkText(text, 0, 0, size, color, Math.max(5, size * 0.24), o.rot, true);
      g.restore();
      return;
    }
    const pop = a < 0.16 ? lerp(0.3, 1.28, a / 0.16) : a < 0.28 ? lerp(1.28, 1, (a - 0.16) / 0.12) : 1;
    const rise = (o.rise === undefined ? 46 : o.rise) * smooth(Math.min(1, a / 0.7));
    g.save();
    g.translate(x, y - rise);
    g.scale(pop, pop);
    g.globalAlpha = a > life - 0.2 ? Math.max(0, (life - a) / 0.2) : 1;
    inkText(text, 0, 0, size, color, Math.max(5, size * 0.24), o.rot);
    g.restore();
  }
  /** idle-time build of one ink text (the frame that first shows it would stall for 5-25 ms on a phone) */
  function inkWarm(text, size, color, lw, rot, lo, front) {
    if (!ASYNC || inkCache.has(inkKey(text, size, color, lw, rot))) return;
    addJob('ink|' + inkKey(text, size, color, lw, rot), () => { inkEntry(text, size, color, lw, rot); }, !lo, front);
  }
  /* damage numbers are 1.35x what they were (the kid said they were a bit small): the hero's hit 73-151 px by speed, the weak hit 54, the number the enemy's hit shows over the hero 84 (1.3x); DMG_TOP = under the HP cards (y 10-80) */
  const DMG_K = 1.35, DMG_TOP = 88;
  const dmgSize = (iv, small) => Math.round((small ? 40 : 54 + 50 * iv + (iv >= 0.8 ? 8 : 0)) * DMG_K);
  let atkPreKey = '';
  /** the answer of a correct round is known ~1.3 s before its hit lands (fx.playerAttack only appears at the lunge): warm the damage number and the combo badge texts, same parameters as overlayFx (the speed label is DOM now) */
  function atkPrewarm(pre) {
    const key = pre.value + '|' + pre.label + '|' + pre.intensity + '|' + pre.combo + '|' + sc;
    if (key === atkPreKey) return;
    atkPreKey = key;
    const iv = clamp(+pre.intensity || 0, 0, 1), sz = dmgSize(iv, false), lw = s => Math.max(5, s * 0.24);
    inkWarm(String(pre.value), sz, iv >= 0.8 ? '#ffd43b' : iv >= 0.35 ? '#ffa94d' : '#ffd8a8', lw(sz));
    if ((pre.combo | 0) >= 3) { const R = 32 + 5 * Math.min(pre.combo | 0, 11); inkWarm('COMBO', Math.round(R * 0.3), '#ffffff', Math.max(4, R * 0.08)); inkWarm('×' + (pre.combo | 0), Math.round(R * 0.82), '#ffffff', Math.max(5, R * 0.16)); }
  }
  /* ========================= EMOTION BUBBLES (manga "troll" speech bubbles over the hero / the enemy) =========================
     OFF in play: nothing is built or drawn until the page sends {type:'emoteCfg', on:true} (the attack preview page does; the game will, later, behind a flag).
     Messages (page -> worker; times are the game clock G.clock, the same clock the scene carries):
       {type:'emoteCfg', on}                         switch the feature on / off (on: the worker answers {type:'emomap'} with EMO_RULES + names)
       {type:'emote', who:'hero'|'enemy', id, t0, hold}   show one bubble now (or at t0)
       {type:'emoev', ev, t0}                        a game EVENT ('orbShatter', 'hitFast', ...): EMO_RULES says who shows what, after which delay
       {type:'emoteClear'}                           drop every bubble (replay / new round)
       {type:'emowarm', list:[[id, who], ...]}       build these bubbles as idle work (first = most wanted); the page does it at load / while the question is open
     Art: the mockup's SVG strings (eyes / brows / mouth / fx parts) are drawn by a tiny SVG-subset interpreter onto Canvas2D with Path2D (works in a worker and in an Android WebView, no Image / SVG decoding),
     once per (emotion, side, scale) as idle jobs: job 1 draws the art + the first line-boil variant, jobs 2-3 the other variants (a low-frequency wave warp of the art: the 7.5 fps boil, 3 phases; 2 on the low tier).
     Per frame: ONE drawImage of a cached ~150 x 130 px sprite with transform + alpha. Nothing is built while a hero attack runs (atkHold keeps idle jobs waiting; a bubble that is not ready simply waits). */
  const EMO_U = 0.78, EMO_VW = 200, EMO_VH = 170, EMO_PAD = 4, EMO_TIP = [46, 160], EMO_TOP = 92, EMO_BOT = 420;   // logical px per art unit; art box; margin; the tail tip (art units); keep under the HP cards (y 10-80) / above the answer panel (y 428)
  let EMO_ON = false, EMO_BUDGET = 12 * 1024 * 1024;
  let emoCache = new Map(), emoBytes = 0, emoBuilding = new Set(), emoPend = [], emoWanted = [];
  const emos = { hero: null, enemy: null };
  /* THE mapping table: game event -> reactions. who: 'hero' | 'enemy'; emo: id from EMO_NAMES; delay: s after the event; hold: s the bubble stays fully visible (+ 0.2 in, 0.3 out).
     The game only has to send {type:'emoev', ev:'<name>', t0: G.clock} where the event happens; the preview page plays the first four events during its replayed attack. */
  const EMO_RULES = {
    orbShatter: [{ who: 'enemy', emo: 'scared', delay: 0, hold: 0.5 }],      // the kid answered right: the skill orb breaks (0.225 s into the attack)
    hitFast:    [{ who: 'enemy', emo: 'dizzy', delay: 0.08, hold: 1.2 }, { who: 'hero', emo: 'smug', delay: 1.0, hold: 1.3 }],   // a "Siêu tốc!" hit lands (the hero grins once the COMBO badge / Siêu tốc label have calmed down)
    comboHigh:  [{ who: 'hero', emo: 'rofl', delay: 1.0, hold: 1.2 }],        // a hit with combo >= 5 that was not Siêu tốc
    castStart:  [{ who: 'enemy', emo: 'sly', delay: 0.1, hold: 1.2 }],        // the enemy starts a skill (the next question)
    hitWeak:    [{ who: 'enemy', emo: 'disdain', delay: 0.2, hold: 1.0 }],    // a weak hit
    answerWrong: [{ who: 'enemy', emo: 'side', delay: 0.1, hold: 1.2 }],      // wrong answer: the enemy looks sideways
    hitHero:    [{ who: 'hero', emo: 'scared', delay: 0.15, hold: 1.0 }],     // the enemy's attack lands
    dodge:      [{ who: 'hero', emo: 'tongue', delay: 0.2, hold: 1.1 }],      // the hero dodged
    wrongStreak: [{ who: 'hero', emo: 'giveup', delay: 0.2, hold: 1.4 }],     // wrong again and again
    hardQuestion: [{ who: 'hero', emo: 'derp', delay: 0.6, hold: 1.4 }],      // a hard question is up
    lowTime:    [{ who: 'hero', emo: 'scared', delay: 0, hold: 1.0 }],        // the answer timer is nearly out
    idleWait:   [{ who: 'hero', emo: 'sleepy', delay: 0, hold: 2.5 }],        // nobody pressed anything for a long time
    bossIntro:  [{ who: 'enemy', emo: 'disdain', delay: 0.3, hold: 1.4 }],    // a boss shows its strength
    bossBeaten: [{ who: 'enemy', emo: 'shock', delay: 0.1, hold: 1.2 }],      // the boss sees it lose
    enemyDown:  [{ who: 'enemy', emo: 'cry', delay: 0.1, hold: 1.0 }],        // a mob is beaten
    loot:       [{ who: 'hero', emo: 'greedy', delay: 0.2, hold: 1.4 }],      // a chest / a great weapon
    heroDown:   [{ who: 'hero', emo: 'sulk', delay: 0.3, hold: 1.5 }],        // lost
    victory:    [{ who: 'hero', emo: 'crow', delay: 0.3, hold: 1.6 }]         // won / levelled up
  };
  const EMO_NAMES = { tongue: 'Lêu lêu', smug: 'Cười đểu', derp: 'Ngơ ngác', side: 'Liếc xéo', rofl: 'Cười lăn lộn', scared: 'Hoảng hồn', dizzy: 'Choáng váng', sulk: 'Hờn dỗi', disdain: 'Khinh khỉnh', cry: 'Ăn vạ', greedy: 'Thèm thuồng', giveup: 'Bó tay', sly: 'Mưu mô', shock: 'Sốc toàn tập', sleepy: 'Ngủ gật', crow: 'Gáy đắc thắng' };
  /** the art (ported from the mockup D:/output/emotion-bubbles/index.html): id -> SVG-subset string, in a 200 x 170 box with the tail tip at EMO_TIP; built lazily */
  let EMO_SVG = null;
  function emoDefs() {
    if (EMO_SVG) return EMO_SVG;
    const CX = 100, CY = 78, RX = 82, RY = 56, TIP = EMO_TIP, L = 76, RR = 124, EY = 70, MY = 96;
    const P = (a, rx, ry) => { const r = a * Math.PI / 180; return [CX + (rx || RX) * Math.cos(r), CY + (ry || RY) * Math.sin(r)]; };
    const f = p => p[0].toFixed(1) + ',' + p[1].toFixed(1);
    const FS = (fill, w) => ' fill="' + fill + '" stroke="' + INK + '" stroke-width="' + (w || 4) + '" stroke-linejoin="round"';
    const round = fill => { const a = P(128), b = P(104); return '<path d="M' + f(a) + ' A' + RX + ' ' + RY + ' 0 1 1 ' + f(b) + ' L' + f(TIP) + ' Z"' + FS(fill) + '/>'; };
    const poly = (rf, fill, n) => {   // polygon outline, the tail replaces the points between 100 and 132 degrees
      const pts = []; let tipDone = false;
      for (let i = 0; i < n; i++) { const a = i * 360 / n; if (a > 100 && a < 132) { if (!tipDone) { pts.push(TIP); tipDone = true; } continue; } const k = rf(a, i); pts.push(P(a, RX * k, RY * k)); }
      return '<path d="M' + pts.map(f).join(' L') + ' Z"' + FS(fill) + '/>';
    };
    const spiky = fill => poly((a, i) => (i % 2 ? 0.84 : 1.12 + 0.05 * Math.sin(i * 1.7)), fill, 34);
    const wavy = fill => poly(a => 1 + 0.05 * Math.sin(a * Math.PI / 180 * 10), fill, 72);
    const cloud = fill => {
      const c = [[100, 36, 34], [58, 54, 30], [142, 54, 30], [44, 88, 27], [156, 88, 27], [72, 112, 30], [128, 112, 30], [100, 78, 52]]; let s = '';
      c.forEach(q => { s += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="' + q[2] + '"' + FS(fill) + '/>'; });
      c.forEach(q => { s += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="' + (q[2] - 4) + '" fill="' + fill + '"/>'; });
      return s + '<circle cx="42" cy="146" r="9"' + FS(fill, 3.5) + '/><circle cx="26" cy="162" r="5"' + FS(fill, 3) + '/>';
    };
    const st = (w, c) => ' fill="none" stroke="' + (c || INK) + '" stroke-width="' + (w || 4.5) + '" stroke-linecap="round" stroke-linejoin="round"';
    const both = fn => fn(L, 1) + fn(RR, -1);
    const heart = (x, y, s, c) => '<path transform="translate(' + x + ',' + y + ') scale(' + s + ')" d="M0,8 C-14,-2 -9,-14 0,-6 C9,-14 14,-2 0,8 Z"' + FS(c, 2.5) + '/>';
    const star = (x, y, ro, ri, c) => { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? ri : ro; p.push((x + r * Math.cos(a)).toFixed(1) + ',' + (y + r * Math.sin(a)).toFixed(1)); } return '<polygon points="' + p.join(' ') + '"' + FS(c, 2.5) + '/>'; };
    const sparkle = (x, y, s, c) => '<path transform="translate(' + x + ',' + y + ') scale(' + s + ')" d="M0,-10 Q1.5,-1.5 10,0 Q1.5,1.5 0,10 Q-1.5,1.5 -10,0 Q-1.5,-1.5 0,-10 Z"' + FS(c || '#fff3bf', 2) + '/>';
    const blush = c => '<ellipse cx="' + (L - 12) + '" cy="' + (EY + 16) + '" rx="10" ry="5" fill="' + (c || '#ffb3c6') + '" opacity=".85"/><ellipse cx="' + (RR + 12) + '" cy="' + (EY + 16) + '" rx="10" ry="5" fill="' + (c || '#ffb3c6') + '" opacity=".85"/>';
    const hatch = () => { let s = ''; [L - 18, L - 12, L - 6, RR + 6, RR + 12, RR + 18].forEach(x => { s += '<path d="M' + x + ',' + (EY + 11) + ' l-4,9"' + st(2.6, '#e8476b') + '/>'; }); return blush('#ffc9d6') + s; };
    const sweat = (x, y, s) => '<path transform="translate(' + x + ',' + y + ') scale(' + (s || 1) + ')" d="M0,-14 C6,-4 10,2 10,7 A10,10 0 0 1 -10,7 C-10,2 -6,-4 0,-14 Z"' + FS('#a5d8ff', 2.8) + '/><path transform="translate(' + x + ',' + y + ') scale(' + (s || 1) + ')" d="M-4,4 q0,4 3,6"' + st(2, '#fff') + '/>';
    const lines = (x, y, n, r0, r1, a0, a1, c) => { let s = ''; for (let i = 0; i < n; i++) { const a = (a0 + (a1 - a0) * i / (n - 1)) * Math.PI / 180; s += '<path d="M' + (x + r0 * Math.cos(a)).toFixed(1) + ',' + (y + r0 * Math.sin(a)).toFixed(1) + ' L' + (x + r1 * Math.cos(a)).toFixed(1) + ',' + (y + r1 * Math.sin(a)).toFixed(1) + '"' + st(3.5, c) + '/>'; } return s; };
    const txt = (t, x, y, sz, c, rot) => '<text x="' + x + '" y="' + y + '" font-size="' + sz + '" fill="' + (c || INK) + '"' + (rot ? ' rot="' + rot + '"' : '') + '>' + t + '</text>';
    const steam = (x, y, s) => '<path transform="translate(' + x + ',' + y + ') scale(' + s + ')" d="M0,0 c-8,-4 -6,-14 2,-14 c2,-8 14,-8 15,0 c8,0 9,12 1,14 Z"' + FS('#fff', 3) + '/>';
    const gloom = () => { let s = ''; for (let i = 0; i < 6; i++) s += '<path d="M' + (66 + i * 13) + ',30 L' + (66 + i * 13) + ',' + (44 + (i % 2) * 6) + '"' + st(3, '#748ffc') + '/>'; return s; };
    const flame = (x, y, s) => '<path transform="translate(' + x + ',' + y + ') scale(' + s + ')" d="M0,14 C-12,12 -14,0 -6,-8 C-6,-2 -2,0 0,-2 C-2,-10 2,-16 6,-20 C6,-10 14,-6 12,4 C11,10 6,14 0,14 Z"' + FS('#ff922b', 2.6) + '/><path transform="translate(' + x + ',' + y + ') scale(' + s + ')" d="M0,11 C-5,10 -6,4 -2,0 C0,4 4,4 4,0 C7,4 6,10 0,11 Z" fill="#ffd43b"/>';
    const snot = (x, y) => '<circle cx="' + x + '" cy="' + y + '" r="11" fill="#e7f5ff" fill-opacity=".85" stroke="' + INK + '" stroke-width="2.5"/><path d="M' + (x - 4) + ',' + (y - 5) + ' q3,-3 6,-1"' + st(2, '#fff') + '/>';
    const orbit = () => { let s = '<ellipse cx="100" cy="40" rx="34" ry="8"' + st(2.2, '#fab005') + ' stroke-dasharray="5 5"/>'; [[68, 40], [100, 32], [132, 40]].forEach(p => { s += star(p[0], p[1], 7, 3, '#ffd43b'); }); return s; };
    const fountain = () => '<path d="M58,70 q-22,-26 -38,4"' + st(5, '#74c0fc') + '/><path d="M142,70 q22,-26 38,4"' + st(5, '#74c0fc') + '/><circle cx="20" cy="80" r="3.5" fill="#74c0fc"/><circle cx="180" cy="80" r="3.5" fill="#74c0fc"/>';
    const shake = (x, y) => '<path d="M' + x + ',' + y + ' q-4,6 0,12 q4,6 0,12"' + st(3) + '/><path d="M' + (x + 8) + ',' + (y + 4) + ' q-4,6 0,12"' + st(3) + '/>';
    const E = {
      smug: () => both(x => '<path d="M' + (x - 11) + ',' + (EY - 1) + ' A11,10 0 0 0 ' + (x + 11) + ',' + (EY - 1) + ' Z" fill="#fff" stroke="' + INK + '" stroke-width="3.5"/><circle cx="' + (x + 3) + '" cy="' + (EY + 3) + '" r="4" fill="' + INK + '"/><path d="M' + (x - 13) + ',' + (EY - 2) + ' L' + (x + 13) + ',' + (EY - 2) + '"' + st(5) + '/>'),
      side: () => both(x => '<path d="M' + (x - 12) + ',' + (EY - 1) + ' A12,9 0 0 0 ' + (x + 12) + ',' + (EY - 1) + ' Z" fill="#fff" stroke="' + INK + '" stroke-width="3.5"/><circle cx="' + (x + 8) + '" cy="' + (EY + 3) + '" r="3.6" fill="' + INK + '"/><path d="M' + (x - 13) + ',' + (EY - 2) + ' L' + (x + 13) + ',' + (EY - 4) + '"' + st(5) + '/>'),
      derp: () => '<circle cx="' + (L - 2) + '" cy="' + (EY - 2) + '" r="15" fill="#fff" stroke="' + INK + '" stroke-width="4"/><circle cx="' + (L - 8) + '" cy="' + (EY - 8) + '" r="3.5" fill="' + INK + '"/><circle cx="' + (RR + 2) + '" cy="' + (EY + 4) + '" r="8" fill="#fff" stroke="' + INK + '" stroke-width="3.5"/><circle cx="' + (RR + 5) + '" cy="' + (EY + 7) + '" r="2.6" fill="' + INK + '"/>',
      cross: () => both(x => '<path d="M' + (x - 8) + ',' + (EY - 8) + ' L' + (x + 8) + ',' + (EY + 8) + ' M' + (x + 8) + ',' + (EY - 8) + ' L' + (x - 8) + ',' + (EY + 8) + '"' + st(5) + '/>'),
      blank: () => both(x => '<ellipse cx="' + x + '" cy="' + (EY - 2) + '" rx="13" ry="16" fill="#fff" stroke="' + INK + '" stroke-width="4"/>'),
      tiny: () => '<circle cx="' + (L - 6) + '" cy="' + EY + '" r="2.6" fill="' + INK + '"/><circle cx="' + (RR + 6) + '" cy="' + EY + '" r="2.6" fill="' + INK + '"/>',
      pinpoint: () => both(x => '<circle cx="' + x + '" cy="' + EY + '" r="13" fill="#fff" stroke="' + INK + '" stroke-width="4"/><circle cx="' + x + '" cy="' + EY + '" r="1.8" fill="' + INK + '"/>') + lines(L, EY, 3, 17, 22, 150, 210) + lines(RR, EY, 3, 17, 22, -30, 30),
      evil: () => both((x, s) => '<path d="M' + (x - 11) + ',' + (EY - 4 * s) + ' Q' + x + ',' + (EY + 8) + ' ' + (x + 11) + ',' + (EY + 4 * s) + ' Z" fill="#fff" stroke="' + INK + '" stroke-width="3.5" stroke-linejoin="round"/><circle cx="' + x + '" cy="' + (EY + 2) + '" r="2.8" fill="' + INK + '"/>') + sparkle(RR + 13, EY - 10, 0.5, '#fff'),
      teary: () => both(x => '<path d="M' + (x - 10) + ',' + (EY - 4) + ' L' + (x + 10) + ',' + (EY + 2) + '"' + st(5) + '/>') + both((x, s) => '<path d="M' + (x + 2 * s) + ',' + (EY + 4) + ' q' + (-16 * s) + ',10 ' + (-30 * s) + ',4"' + st(5, '#74c0fc') + '/>'),
      mix: () => '<path d="M' + (L - 9) + ',' + (EY + 3) + ' Q' + L + ',' + (EY - 8) + ' ' + (L + 9) + ',' + (EY + 3) + '"' + st(5) + '/><circle cx="' + RR + '" cy="' + EY + '" r="11" fill="#fff" stroke="' + INK + '" stroke-width="3.5"/><circle cx="' + (RR - 3) + '" cy="' + (EY + 2) + '" r="4.5" fill="' + INK + '"/>',
      closed: () => both(x => '<path d="M' + (x - 10) + ',' + EY + ' L' + (x + 10) + ',' + EY + '"' + st(5) + '/>'),
      star: () => both(x => star(x, EY, 13, 5.5, '#ffd43b'))
    };
    const B = {
      angry: () => '<path d="M' + (L - 13) + ',' + (EY - 20) + ' L' + (L + 10) + ',' + (EY - 11) + '"' + st(5) + '/><path d="M' + (RR + 13) + ',' + (EY - 20) + ' L' + (RR - 10) + ',' + (EY - 11) + '"' + st(5) + '/>',
      worry: () => '<path d="M' + (L - 12) + ',' + (EY - 12) + ' L' + (L + 9) + ',' + (EY - 19) + '"' + st(4) + '/><path d="M' + (RR + 12) + ',' + (EY - 12) + ' L' + (RR - 9) + ',' + (EY - 19) + '"' + st(4) + '/>',
      one: () => '<path d="M' + (L - 12) + ',' + (EY - 16) + ' L' + (L + 10) + ',' + (EY - 14) + '"' + st(5) + '/><path d="M' + (RR - 12) + ',' + (EY - 22) + ' Q' + RR + ',' + (EY - 32) + ' ' + (RR + 12) + ',' + (EY - 24) + '"' + st(5) + '/>',
      lazy: () => '<path d="M' + (L - 12) + ',' + (EY - 14) + ' L' + (L + 10) + ',' + (EY - 14) + '"' + st(4.5) + '/><path d="M' + (RR - 10) + ',' + (EY - 14) + ' L' + (RR + 12) + ',' + (EY - 14) + '"' + st(4.5) + '/>'
    };
    const M = {
      tongue: () => '<path d="M84,' + (MY - 3) + ' Q100,' + (MY + 8) + ' 116,' + (MY - 3) + '"' + st(4.5) + '/><path d="M101,' + (MY + 3) + ' q2,16 11,13 q7,-3 1,-15"' + FS('#ff6b8b', 3.5) + '/><path d="M107,' + (MY + 6) + ' l1,7"' + st(2, '#c2255c') + '/>',
      troll: () => {
        let s = '<path d="M66,' + (MY - 14) + ' Q100,' + (MY + 26) + ' 134,' + (MY - 14) + ' Q100,' + (MY - 2) + ' 66,' + (MY - 14) + ' Z"' + FS('#fff') + '/>';
        for (let i = 1; i < 8; i++) { const x = 66 + i * 68 / 8; s += '<path d="M' + x.toFixed(1) + ',' + (MY - 8 + Math.abs(i - 4) * -1.4).toFixed(1) + ' L' + x.toFixed(1) + ',' + (MY + 9 - Math.abs(i - 4) * 3.4).toFixed(1) + '"' + st(2.2) + '/>'; }
        return s + '<path d="M68,' + (MY - 6) + ' Q100,' + (MY + 9) + ' 132,' + (MY - 6) + '"' + st(2.2) + '/><path d="M62,' + (MY - 18) + ' q-2,6 4,8 M138,' + (MY - 18) + ' q2,6 -4,8"' + st(3) + '/>';
      },
      pout: () => '<path d="M92,' + (MY - 1) + ' q4,-5 8,-1 q4,-4 8,1 q-4,7 -8,3 q-4,4 -8,-3 Z"' + FS('#ff8fab', 3.5) + '/>',
      drool: () => '<ellipse cx="100" cy="' + (MY + 1) + '" rx="10" ry="7" fill="#7a2848" stroke="' + INK + '" stroke-width="4"/><path d="M106,' + (MY + 6) + ' q2,10 0,18 a4,4 0 1 0 6,0 q-2,-6 -3,-17" fill="#a5d8ff" stroke="' + INK + '" stroke-width="2.5"/>',
      jaw: () => '<path d="M90,' + (MY - 6) + ' Q88,' + (MY + 30) + ' 100,' + (MY + 32) + ' Q112,' + (MY + 30) + ' 110,' + (MY - 6) + ' Z" fill="#7a2848" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/><path d="M94,' + (MY + 22) + ' q6,-5 12,0" fill="#ff8fab"/>',
      scream: () => '<path d="M80,' + (MY - 4) + ' q5,-6 10,0 t10,0 t10,0 t10,0 L118,' + (MY + 18) + ' q-5,6 -10,0 t-10,0 t-10,0 t-8,0 Z" fill="#7a2848" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/>',
      dizzy: () => '<path d="M86,' + (MY + 2) + ' q4.6,-6 9.3,0 t9.3,0 t9.3,0"' + st(4) + '/><path d="M106,' + (MY + 2) + ' q2,10 7,8 q4,-2 0,-9" fill="#ff6b8b" stroke="' + INK + '" stroke-width="3"/>',
      laugh: () => '<path d="M80,' + (MY - 8) + ' Q100,' + (MY + 22) + ' 120,' + (MY - 8) + ' Z" fill="#e8476b" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/><path d="M92,' + (MY + 6) + ' Q100,' + (MY - 1) + ' 108,' + (MY + 6) + ' Q100,' + (MY + 10) + ' 92,' + (MY + 6) + '" fill="#ff9eb5"/>',
      smirk: () => '<path d="M88,' + (MY + 2) + ' Q104,' + (MY + 8) + ' 116,' + (MY - 4) + '"' + st(4.5) + '/>',
      wail: () => '<path d="M84,' + (MY + 10) + ' Q100,' + (MY - 14) + ' 116,' + (MY + 10) + ' Z" fill="#7a2848" stroke="' + INK + '" stroke-width="4" stroke-linejoin="round"/>',
      flat: () => '<path d="M92,' + (MY + 1) + ' L108,' + (MY - 1) + '"' + st(4.5) + '/>',
      smallo: () => '<ellipse cx="100" cy="' + (MY + 1) + '" rx="4" ry="5" fill="' + INK + '"/>'
    };
    // [id, bubble, eyes, brows, mouth, fx]  (bubble, then fx, then the face: the mockup's order)
    const SET = [
      ['tongue', round('#fff9db'), 'mix', 'one', 'tongue', txt('Lêu lêu~', 150, 28, 20, '#f76707', 10) + blush()],
      ['smug', round('#ffffff'), 'smug', 'one', 'troll', txt('Hehe', 162, 34, 18, '#7048e8', 14) + sparkle(36, 40, 0.7)],
      ['derp', wavy('#f8f0fc'), 'derp', '', 'drool', txt('Ủa?', 160, 36, 22, '#9775fa', 12) + txt('?', 40, 44, 18, '#9775fa', -14)],
      ['side', round('#ffffff'), 'side', '', 'pout', txt('...', 160, 40, 22, '#868e96') + sweat(44, 56, 0.55)],
      ['rofl', spiky('#fff3bf'), 'teary', '', 'laugh', txt('HA HA HA', 100, 22, 18, '#f08c00', -6) + txt('HA', 172, 120, 14, '#f08c00', 18)],
      ['scared', spiky('#e7f5ff'), 'pinpoint', 'worry', 'scream', txt('Ối!!', 164, 34, 20, '#e03131', 12) + sweat(150, 64, 0.8) + shake(28, 52)],
      ['dizzy', wavy('#fff4e6'), 'cross', '', 'dizzy', orbit()],
      ['sulk', round('#fff0f6'), 'closed', 'angry', 'pout', txt('Hứ!', 160, 38, 22, '#e64980', 10) + steam(34, 46, 0.75) + hatch()],
      ['disdain', round('#f3f0ff'), 'closed', 'lazy', 'smirk', txt('Dễ ợt~', 154, 30, 20, '#7048e8', 8) + sparkle(38, 42, 0.8, '#e5dbff')],
      ['cry', wavy('#e7f5ff'), 'teary', 'worry', 'wail', fountain() + txt('Huhu', 100, 24, 19, '#1c7ed6')],
      ['greedy', round('#fff9db'), 'star', '', 'drool', txt('Ực!', 162, 38, 20, '#f08c00', 10) + sparkle(36, 44, 0.8, '#ffe066')],
      ['giveup', cloud('#f1f3f5'), 'tiny', 'lazy', 'flat', gloom() + txt('Bó tay~', 160, 150, 17, '#495057', -8)],
      ['sly', round('#e5dbff'), 'evil', 'angry', 'troll', txt('Hê hê hê', 100, 22, 19, '#5f3dc4', -6)],
      ['shock', spiky('#ffffff'), 'blank', '', 'jaw', txt('!?', 166, 42, 30, '#e03131', 12) + lines(100, 76, 5, 60, 68, -160, -20)],
      ['sleepy', cloud('#ffffff'), 'closed', 'lazy', 'smallo', snot(118, 88) + txt('Z', 150, 36, 18, '#4dabf7') + txt('z', 166, 24, 14, '#4dabf7')],
      ['crow', spiky('#fff4e6'), 'smug', 'one', 'troll', txt('Ò ó o~!', 100, 22, 20, '#e8590c', -4) + flame(30, 110, 0.9) + flame(170, 112, 0.9)]
    ];
    EMO_SVG = {};
    SET.forEach(s => { EMO_SVG[s[0]] = s[1] + s[5] + (s[3] ? B[s[3]]() : '') + E[s[2]]() + M[s[4]](); });
    return EMO_SVG;
  }
  /** draw an SVG-subset string (path / circle / ellipse / rect / polygon / text) at the current transform. flip = mirror the art left-right (the tail on the other side) but keep the text upright. */
  function emoDraw(x, svg, flip) {
    const re = /<(path|circle|ellipse|rect|polygon|text)\b([^>]*?)(?:\/>|>([^<]*)<\/text>)/g;
    let m;
    while ((m = re.exec(svg))) {
      const tag = m[1], at = {}, ar = /([\w-]+)="([^"]*)"/g;
      let q;
      while ((q = ar.exec(m[2]))) at[q[1]] = q[2];
      x.save();
      if (tag === 'text') {
        const rot = (+at.rot || 0) * (flip ? -1 : 1) * PI / 180, tx = flip ? EMO_VW - +at.x : +at.x, ty = +at.y;   // (mirrored position, mirrored lean, upright glyphs)
        x.translate(tx, ty); x.rotate(rot);
        x.font = 'bold ' + at['font-size'] + 'px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; x.lineWidth = 5;
        x.strokeStyle = '#fff'; x.strokeText(m[3], 0, 0);   // the white halo
        x.fillStyle = at.fill || INK; x.fillText(m[3], 0, 0);
        x.restore();
        continue;
      }
      if (flip) { x.translate(EMO_VW, 0); x.scale(-1, 1); }
      if (at.transform) { const tr = /(translate|scale|rotate)\(([^)]*)\)/g; let u; while ((u = tr.exec(at.transform))) { const a = u[2].split(/[\s,]+/).map(Number); if (u[1] === 'translate') x.translate(a[0], a[1] || 0); else if (u[1] === 'scale') x.scale(a[0], a.length > 1 ? a[1] : a[0]); else x.rotate(a[0] * PI / 180); } }
      let p;
      if (tag === 'path') p = new Path2D(at.d);
      else {
        p = new Path2D();
        if (tag === 'circle') p.arc(+at.cx, +at.cy, +at.r, 0, TAU);
        else if (tag === 'ellipse') p.ellipse(+at.cx, +at.cy, +at.rx, +at.ry, 0, 0, TAU);
        else if (tag === 'rect') { const rx = +at.x, ry = +at.y, rw = +at.width, rh = +at.height, r = Math.min(+at.rx || 0, rw / 2, rh / 2); p.moveTo(rx + r, ry); p.arcTo(rx + rw, ry, rx + rw, ry + rh, r); p.arcTo(rx + rw, ry + rh, rx, ry + rh, r); p.arcTo(rx, ry + rh, rx, ry, r); p.arcTo(rx, ry, rx + rw, ry, r); p.closePath(); }
        else { const n = at.points.split(/[\s,]+/).map(Number); p.moveTo(n[0], n[1]); for (let i = 2; i + 1 < n.length; i += 2) p.lineTo(n[i], n[i + 1]); p.closePath(); }
      }
      const op = at.opacity === undefined ? 1 : +at.opacity, fill = at.fill === undefined ? '#000' : at.fill;
      if (fill !== 'none') { x.globalAlpha = op * (at['fill-opacity'] === undefined ? 1 : +at['fill-opacity']); x.fillStyle = fill; x.fill(p); }
      if (at.stroke && at.stroke !== 'none') {
        x.globalAlpha = op; x.strokeStyle = at.stroke; x.lineWidth = +at['stroke-width'] || 1; x.lineCap = at['stroke-linecap'] || 'butt'; x.lineJoin = at['stroke-linejoin'] || 'miter';
        x.setLineDash(at['stroke-dasharray'] ? at['stroke-dasharray'].split(/[\s,]+/).map(Number) : []);
        x.stroke(p);
      }
      x.restore();
    }
  }
  /** the line boil: a low-frequency wave warp of the finished art (rows shifted sideways, then columns up / down), a different phase per variant */
  function emoWarp(src, ph, amp, fr) {
    const w = src.width, h = src.height, tmp = new OffscreenCanvas(w, h), out = new OffscreenCanvas(w, h), a = tmp.getContext('2d', { willReadFrequently: true }), b = out.getContext('2d', { willReadFrequently: true });
    for (let y = 0; y < h; y += 2) a.drawImage(src, 0, y, w, 2, amp * (Math.sin(y * fr + ph) + 0.6 * Math.sin(y * fr * 2.6 + ph * 1.7)) * 0.62, y, w, 2);
    for (let x = 0; x < w; x += 2) b.drawImage(tmp, x, 0, 2, h, x, amp * (Math.sin(x * fr * 1.1 + ph * 1.3) + 0.6 * Math.sin(x * fr * 2.9 + ph * 0.7)) * 0.62, 2, h);
    flushCtx(b);
    return out;
  }
  const emoSW = () => (EMO_VW + 2 * EMO_PAD) * EMO_U, emoSH = () => (EMO_VH + 2 * EMO_PAD) * EMO_U;   // the sprite's size in logical px
  const emoSide = who => (who === 'hero' ? 'R' : 'L');   // the hero is on the left: the bubble sits to his left (tail on the right); the enemy's bubble sits to his right (tail on the left)
  const emoKey = (id, side) => id + '|' + side + '|' + sc;
  /** PURE: where the sprite goes so that its tail tip is at (tx, ty), kept inside the screen, under the HP cards and above the answer panel */
  function emoPlace(side, tx, ty) {
    const w = emoSW(), h = emoSH(), ax = ((side === 'R' ? EMO_VW - EMO_TIP[0] : EMO_TIP[0]) + EMO_PAD) * EMO_U, ay = (EMO_TIP[1] + EMO_PAD) * EMO_U;
    let x = clamp(tx - ax, 4, LW - 4 - w);
    const y = clamp(ty - ay, EMO_TOP, EMO_BOT - h);
    if (y < 130) x = Math.min(x, 866 - w);   // (the Chạy button sits at x 870-950, y 92-126)
    return { x, y, w, h, ax, ay, tx: x + ax, ty: y + ay };
  }
  /** PURE: the reactions of a game event with their absolute start times: [{who, emo, t0, hold}] (unknown event or emotion -> nothing) */
  function emoResolve(ev, t0) {
    const rows = EMO_RULES[ev] || [];
    return rows.filter(r => EMO_NAMES[r.emo] && (r.who === 'hero' || r.who === 'enemy')).map(r => ({ who: r.who, emo: r.emo, t0: t0 + (r.delay || 0), hold: r.hold || 1.5 }));
  }
  /** queue the build of one bubble (3 idle jobs); no-op when it is cached or on its way. sync mode (tests): built at once */
  function emoQueue(id, side) {
    if (!EMO_ON || typeof Path2D === 'undefined' || !EMO_NAMES[id]) return;
    const key = emoKey(id, side);
    if (emoCache.has(key) || emoBuilding.has(key)) return;
    emoBuilding.add(key);
    const nv = LOWFX ? 2 : 3, step = k => {
      const ent = emoCache.get(key);
      if (!ent) return;
      if (k === 0) { // job 1: the art itself (at device resolution) + the first variant
        const kx = emoSW() * sc / (EMO_VW + 2 * EMO_PAD), cw = Math.max(8, Math.round(emoSW() * sc)), ch = Math.max(8, Math.round(emoSH() * sc));
        const c = new OffscreenCanvas(cw, ch), x = c.getContext('2d', { willReadFrequently: true });
        x.scale(cw / (EMO_VW + 2 * EMO_PAD), ch / (EMO_VH + 2 * EMO_PAD)); x.translate(EMO_PAD, EMO_PAD);
        emoDraw(x, emoDefs()[id], side === 'R');
        flushCtx(x);
        ent.base = c; ent.kx = kx;
      }
      if (!ent.base) return;
      const v = emoWarp(ent.base, k * 2.1 + 0.7, 1.3 * ent.kx, 0.16 / Math.max(0.5, ent.kx));
      ent.v.push(v); ent.bytes += v.width * v.height * 4; emoBytes += v.width * v.height * 4;
      if (k === nv - 1) {   // done: drop the art canvas, keep within the budget (never evict a bubble that is still building)
        ent.base = null; emoBuilding.delete(key);
        while (emoBytes > EMO_BUDGET && emoCache.size > 1) { let old = null; emoCache.forEach((e, kk) => { if (!old && !emoBuilding.has(kk) && e !== ent) old = kk; }); if (!old) break; emoBytes -= emoCache.get(old).bytes; emoCache.delete(old); }
      }
    };
    emoCache.set(key, { v: [], bytes: 0, base: null, kx: 1, used: 0 });
    for (let k = 0; k < nv; k++) {
      if (ASYNC) addJob('emo|' + key + '|' + k, () => step(k), false, false, '');
      else step(k);
    }
  }
  /** the bubble's sprite (null while it is not built); touching it keeps it in the cache (LRU) */
  function emoGet(id, side) {
    const key = emoKey(id, side), e = emoCache.get(key);
    if (!e) { emoQueue(id, side); return null; }
    emoCache.delete(key); emoCache.set(key, e);
    return e.v.length ? e : null;
  }
  function emoShow(who, id, t0, hold) {
    if (!EMO_ON || !EMO_NAMES[id] || (who !== 'hero' && who !== 'enemy')) return;
    emoPend.push({ who, id, t0, hold: hold > 0 ? hold : 1.5 });
    emoQueue(id, emoSide(who));
  }
  function emoWarm(list) {
    if (!EMO_ON) return;
    emoWanted = list.slice();
    emoWanted.forEach(p => { if (EMO_NAMES[p[0]]) emoQueue(p[0], emoSide(p[1])); });
  }
  function emoReset() { emoCache = new Map(); emoBytes = 0; emoBuilding = new Set(); emos.hero = emos.enemy = null; emoPend = []; if (EMO_ON) emoWarm(emoWanted); }   // (a resize / context restore dropped the caches and the queued jobs)
  /** per frame (end of drawBattle): promote the bubbles whose time came, then ONE drawImage per visible bubble */
  function drawEmos(t) {
    if (!EMO_ON) return;
    for (let i = emoPend.length - 1; i >= 0; i--) {
      const p = emoPend[i];
      if (t >= p.t0) { emos[p.who] = { id: p.id, t0: p.t0, hold: p.hold, wait: false }; emoPend.splice(i, 1); }
      else if (p.t0 - t > 30) emoPend.splice(i, 1);   // the clock went back (a replay): it will never come
    }
    ['hero', 'enemy'].forEach(who => {
      const e = emos[who];
      if (!e) return;
      const side = emoSide(who), ent = emoGet(e.id, side);
      let a = t - e.t0;
      if (!ent) { if (a > 8) emos[who] = null; else e.wait = true; return; }   // not built yet (idle jobs wait out an attack): the pop-in starts when it is ready
      if (e.wait) { e.wait = false; e.t0 = t; a = 0; }
      const life = 0.2 + e.hold + 0.3;
      if (a < 0) return;
      if (a > life) { emos[who] = null; return; }
      const k = clamp(a / 0.2, 0, 1), pop = lerp(0.25, 1, 1 - (1 - k) * (1 - k) * (1 - k)) * (1 + 0.1 * Math.sin(PI * k));   // 0.2 s pop-in from the tail tip, a small overshoot
      const al = clamp(a / 0.08, 0, 1) * (a > life - 0.3 ? smooth(clamp((life - a) / 0.3, 0, 1)) : 1);   // 0.3 s fade
      const bob = Math.sin(t * 3.4 + (who === 'hero' ? 0 : 1.9)) * 3 * smooth(clamp((a - 0.2) / 0.3, 0, 1));   // a gentle bob after the pop
      const pos = who === 'hero' ? emoPlace(side, HX + PH.dx - 55, BASE_Y - HERO_S * 0.3) : emoPlace(side, EX + PE.dx + eSize * 0.4, BASE_Y - eSize * 0.3);
      g.save();
      g.translate(pos.tx, pos.ty + bob);
      g.scale(pop, pop);
      g.globalAlpha = al;
      g.drawImage(ent.v[boilIdx(t) % ent.v.length], -pos.ax, -pos.ay, pos.w, pos.h);
      g.restore();
    });
  }
  function emoMsg(m) {
    switch (m.type) {
      case 'emoteCfg':
        EMO_ON = !!m.on;
        if (m.mb > 0) EMO_BUDGET = Math.max(EMO_BUDGET, m.mb * 1024 * 1024);   // (the preview page keeps all 16 + the auto set at once)
        if (EMO_ON) post({ type: 'emomap', rules: EMO_RULES, names: EMO_NAMES });
        else { emos.hero = emos.enemy = null; emoPend = []; }
        break;
      case 'emote': emoShow(m.who, m.id, +m.t0 || 0, +m.hold); break;
      case 'emoev': emoResolve(m.ev, +m.t0 || 0).forEach(r => emoShow(r.who, r.emo, r.t0, r.hold)); break;
      case 'emoteClear': emos.hero = emos.enemy = null; emoPend = []; break;
      case 'emowarm': emoWarm(m.list || []); break;
    }
  }
  function starBurst(x, y, r, n, a, colors, rot) {
    if (LOWFX) n = Math.max(3, Math.ceil(n * 0.55));   // low tier: fewer stars
    for (let i = 0; i < n; i++) {
      const ang = i / n * TAU + (rot || 0), rr = r * (0.4 + 0.6 * smooth(clamp(a * 1.6, 0, 1)));
      const sz = (9 + (i % 3) * 3) * (1 - clamp(a - 0.5, 0, 1) * 1.2);
      if (sz <= 0.5) continue;
      const px = x + Math.cos(ang) * rr, py = y + Math.sin(ang) * rr * 0.8;
      const p = starPts(px, py, sz, sz * 0.45, 5, ang);
      fill(p, colors[i % colors.length], 0);
      line(p, INK, 1.8, true);
    }
  }

  /* ========================= MAP ========================= */
  function drawTarget(tg, t) {
    const k = (t * 1.8) % 1;
    g.save();
    g.translate(tg.x, tg.y);
    g.lineWidth = 4; g.strokeStyle = '#ff6b6b'; g.globalAlpha = 1 - k;
    g.beginPath(); g.ellipse(0, 0, 10 + k * 20, (10 + k * 20) * 0.55, 0, 0, TAU); g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = '#ff6b6b'; g.beginPath(); g.ellipse(0, 0, 6, 3.4, 0, 0, TAU); g.fill();
    const by = -20 - 4 * Math.sin(t * 7);
    g.beginPath(); g.moveTo(-9, by - 12); g.lineTo(9, by - 12); g.lineTo(0, by); g.closePath();
    g.fillStyle = '#ff6b6b'; g.fill(); g.lineWidth = 2.6; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke();
    g.restore();
  }
  function drawGlows(t) {
    if (!stage || !stage.glows.length) return;
    g.save();
    g.globalCompositeOperation = 'lighter';
    stage.glows.forEach(o => {
      g.globalAlpha = 0.55 + 0.25 * Math.sin(t * 9 + o.ph) * Math.sin(t * 5.3 + o.ph * 2);
      g.drawImage(glowSprite(o.c), o.x - o.r, o.y - o.r, o.r * 2, o.r * 2);
    });
    g.restore();
  }
  function drawPortal(p, t) {
    const S = 150, cx = p.x, cy = p.y - 18, hrx = 44 * S / 200, hry = 62 * S / 200;
    const frame = portalSprite(p.active);
    if (p.active) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.55 + 0.2 * Math.sin(t * 4);
      g.drawImage(glowSprite('#74c0fc'), cx - 120, cy - 130, 240, 260);
      g.restore();
    }
    g.save();
    g.beginPath(); g.ellipse(cx, cy, hrx, hry, 0, 0, TAU); g.clip();
    if (p.active) {
      const gr = g.createRadialGradient(cx, cy, 2, cx, cy, hry);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, '#9bf6ff'); gr.addColorStop(1, '#845ef7');
      g.fillStyle = gr;
    } else g.fillStyle = '#7b8794';
    g.fillRect(cx - hrx, cy - hry, hrx * 2, hry * 2);
    g.lineCap = 'round'; g.lineWidth = 5; g.lineJoin = 'round';
    g.strokeStyle = p.active ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.22)';
    g.beginPath();
    for (let arm = 0; arm < 3; arm++) {
      for (let i = 0; i <= 22; i++) {
        const u = i / 22, a = t * (p.active ? 3.2 : 0.5) + arm * TAU / 3 + u * 5.2;
        const x = cx + Math.cos(a) * hrx * u * 1.05, y = cy + Math.sin(a) * hry * u * 1.05;
        if (i) g.lineTo(x, y); else g.moveTo(x, y);
      }
    }
    g.stroke();
    g.restore();
    g.drawImage(frame.v[0][0], cx - S / 2, cy - S / 2, S, S);
    if (p.active) {
      g.strokeStyle = '#ffffff'; g.lineWidth = 2.6; g.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = t * 1.7 + i * 1.05, x = cx + Math.cos(a) * (hrx + 38), y = cy + Math.sin(a) * (hry + 8), s = 4 + 2 * Math.sin(t * 6 + i);
        g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s);
      }
      g.stroke();
    }
  }
  function drawBarrier(b, t) {
    const S = 215, spr = propSprite('barrier', S, drawBarrier_);
    const k = 1 + 0.025 * Math.sin(t * 2.2);
    g.save();
    g.globalAlpha = 0.8 + 0.2 * Math.sin(t * 3.1);
    g.translate(b.x, b.y);
    g.scale(k, k);
    g.drawImage(spr.v[0][0], -S / 2, -S * 0.59 - 6, S, S);
    g.restore();
  }
  const drawBarrier_ = () => drawBarrierArt();

  function drawMapEntity(e, t, vi) {
    const o = e.o;
    switch (e.k) {
      case 'chest': {
        const S = 92;
        const locked = !o.open && !!o.locked;
        const spr = chestSprite(o.open, locked);
        // unlocked but unopened: little bounce + sparkles so kids notice it
        const bounce = !o.open && !locked ? -Math.abs(Math.sin(t * 4)) * 7 : 0;
        const sy = !o.open && !locked ? 1 + 0.04 * Math.sin(t * 8) : 1;
        g.save();
        g.translate(o.x, o.y + 30); g.scale(1 / sy, sy);
        g.drawImage(spr.v[0][0], -S / 2, bounce - S * 0.93, S, S);
        g.restore();
        if (!o.open && !locked) {
          g.strokeStyle = '#fff3bf'; g.lineWidth = 2.8; g.lineCap = 'round'; g.beginPath();
          for (let i = 0; i < 3; i++) {
            const s = 3 + 3 * Math.max(0, Math.sin(t * 5 + i * 2.1)), x = o.x + [-26, 24, 2][i], y = o.y + [-14, -30, -48][i] + bounce;
            g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s);
          }
          g.stroke();
        }
        break;
      }
      case 'portal': drawPortal(o, t); break;
      case 'boss': {
        const S = 160, spr = bossSprite(o.bossId, S), ph = phaseOf(o.bossId);
        const s = Math.sin(t * 3 + ph), im = idleMotion(spr, t, ph, S, 0.02);
        if (!o.sealed) drawAura(o.x, o.y + 2, S * 0.62, o.bossId === 'CU' ? 'CU' : o.theme || (stage && stage.theme) || 'meadow', t);
        drawChar(spr, o.x, o.y + S * 0.4, S, { vi, blink: blinkAt(t, ph), sx: im.sx, sy: im.sy, dy: spr.float ? im.dy : -2 * Math.abs(s),
          over: o.bossId === 'CU' && !o.sealed ? (top, size) => cuEyes(top, size, t) : null });
        break;
      }
      case 'barrier': drawBarrier(o, t); break;
      case 'mob': {
        const look = o.look, S = 88 * mobScale(look), spr = mobSprite(look, S), ph = phaseOf('m' + o.id);
        const mv = o.moving ? Math.sin(t * 9 + ph * 3) : Math.sin(t * 3 + ph);
        const fl = spr.float ? Math.sin(t * 2 + ph) * 5 * S / 200 - 4 : 0, sq = spr.float ? 0 : 1;
        if (look.sprite) tierRing(o.x, o.y + S * 0.4, S, look.tier, t);
        drawChar(spr, o.x, o.y + S * 0.4, S, {
          vi, blink: blinkAt(t, ph), flip: o.dir < 0 ? -1 : 1,
          dy: (o.moving ? -Math.abs(mv) * 5 : 0) + fl, sx: 1 + sq * (o.moving ? 0.05 : 0.02) * mv, sy: 1 - sq * (o.moving ? 0.05 : 0.02) * mv,
        });
        break;
      }
      case 'player': {
        const S = 92, spr = heroSprite(o.hero, S);
        const mv = o.moving ? Math.sin(t * 11) : Math.sin(t * 3);
        const fl = spr.float ? Math.sin(t * 2) * 5 * S / 200 - 4 : 0, sq = spr.float ? 0 : 1;
        drawChar(spr, o.x, o.y + S * 0.4, S, {
          vi, blink: blinkAt(t, 0), flip: o.dir < 0 ? -1 : 1,
          dy: (o.moving ? -Math.abs(mv) * 6 : 0) + fl, rot: o.moving ? mv * 0.05 : 0, sx: 1 + sq * (o.moving ? 0.05 : 0.02) * mv, sy: 1 - sq * (o.moving ? 0.05 : 0.02) * mv,
        });
        break;
      }
    }
  }

  const dyn = [];
  function drawMap(m, t) {
    if (stage && stage.floor) blitLayer(stage.floor, 0, 0);
    else { g.fillStyle = PAPER; g.fillRect(0, 0, LW, LH); }   // floor still queued
    const vi = boilIdx(t);
    if (m.target) drawTarget(m.target, t);
    dyn.length = 0;
    if (m.chest) dyn.push({ y: m.chest.y + 30, k: 'chest', o: m.chest });
    if (m.portal) dyn.push({ y: m.portal.y + 40, k: 'portal', o: m.portal });
    if (m.boss) {
      dyn.push({ y: m.boss.y + 64, k: 'boss', o: m.boss });
      if (m.boss.sealed) dyn.push({ y: m.boss.y + 66, k: 'barrier', o: m.boss });
    }
    (m.mobs || []).forEach(o => dyn.push({ y: o.y + 36, k: 'mob', o }));
    if (m.player) dyn.push({ y: m.player.y + 37, k: 'player', o: m.player });
    dyn.sort((a, b) => a.y - b.y);
    const items = stage ? stage.items : [];
    let i = 0;
    for (let j = 0; j < dyn.length; j++) {
      while (i < items.length && items[i].y <= dyn[j].y) {
        const it = items[i++], im = decorImg(it);
        if (im) g.drawImage(im, it.x - it.size / 2, it.y - it.size * 0.93, it.size, it.size);
      }
      drawMapEntity(dyn[j], t, vi);
    }
    while (i < items.length) {
      const it = items[i++], im = decorImg(it);
      if (im) g.drawImage(im, it.x - it.size / 2, it.y - it.size * 0.93, it.size, it.size);
    }
    drawGlows(t);
  }

  /* ========================= BATTLE ========================= */
  const HX = 250, EX = 705, BASE_Y = 408, HERO_S = 240, LUNGE = 250;
  const shakeAt = (x, amp) => (x > 0 && x < 0.4 ? Math.sin(x * 70) * amp * (1 - x / 0.4) : 0);
  const newPose = () => ({ dx: 0, dy: 0, rot: 0, sx: 1, sy: 1, alpha: 1, flash: null, wrot: 0, glow: 0 });
  const PH = newPose(), PE = newPose();
  let eFront = false, eSize = 190, eCenterY = 340, hCenterY = 330;

  function resetPose(p) { p.dx = 0; p.dy = 0; p.rot = 0; p.sx = 1; p.sy = 1; p.alpha = 1; p.flash = null; p.wrot = 0; p.glow = 0; }

  /* intensity (0..1, faster answer = stronger). Missing -> 0.9 when the label is "Siêu tốc!", else 0.35. */
  const fxInt = fx => (fx.kind !== 'playerAttack' ? 0 : clamp(fx.intensity !== undefined ? +fx.intensity || 0 : fx.label === 'Siêu tốc!' ? 0.9 : 0.35, 0, 1));
  const hitStopOf = iv => 0.02 + 0.1 * iv; // seconds, up to 120 ms: everything freezes on the impact frame (a faster answer hits harder and stops longer)
  const holdTime = (a, hs) => (a < 0.36 ? a : a < 0.36 + hs ? 0.36 : a - hs);
  /* Hero body offset of the lunge (px) at fx time a (hit-stop already applied). TWO clear beats, no dead stop between them:
     DASH a 0.07 - 0.27: a short lean back (a 0 - 0.07, eases to rest at the coil), then the dash to the striking spot (full reach, right in front of the enemy): it accelerates to a
     ~34 px/frame top speed and only brakes over the last ~3 frames (a 0.22 - 0.27), landing ON the spot with momentum; the weapon stays raised meanwhile.
     CHOP a 0.27 - 0.36: the body stays on the spot (a squash / forward lean carries the energy) while the weapon swings down fast (0.09 s) and hits at a = 0.36.
     Then the small pauses as before: the hit-stop (holdTime), a HOLD at full reach (a 0.36 - 0.52, the weapon stays down on the enemy), then the rebound (fast, settling at home by a = 0.88). */
  const LUNGE_LEAN = 10, LEAN_T = 0.07, ARR_T = 0.27, DECEL_T = 0.05, HOLD_T = 0.16, REBOUND_T = 0.36;
  function lungeDx(a, reach) {
    if (a <= 0) return 0;
    const R = LUNGE * reach;
    if (a < LEAN_T) { const u = a / LEAN_T; return -LUNGE_LEAN * u * (2 - u); }
    if (a < ARR_T) {
      const u = (a - LEAN_T) / (ARR_T - LEAN_T), uA = (ARR_T - DECEL_T - LEAN_T) / (ARR_T - LEAN_T), G1 = 0.8;   // accelerate (power 1.5) to 80 % of the way, then a cubic ease-out onto the spot
      let g;
      if (u < uA) g = G1 * Math.pow(u / uA, 1.5);
      else {
        const hh = 1 - uA, t = (u - uA) / hh, s1 = G1 * 1.5 / uA, t2 = t * t, t3 = t2 * t;
        g = (2 * t3 - 3 * t2 + 1) * G1 + (t3 - 2 * t2 + t) * hh * s1 + (-2 * t3 + 3 * t2);
      }
      return -LUNGE_LEAN + (R + LUNGE_LEAN) * g;
    }
    if (a < 0.36 + HOLD_T) return R;
    const r = Math.min(1, (a - 0.36 - HOLD_T) / REBOUND_T);
    return R * (1 - r) * (1 - r);
  }
  /** Whole-scene shake offset {x, y} (up to +-10 px at intensity 1) for ~0.28 s after the hit. */
  const shakeOut = { x: 0, y: 0, flash: 0, stop: false, stopT: 0 };
  function battleFxState(fxs, t) {
    shakeOut.x = 0; shakeOut.y = 0; shakeOut.flash = 0; shakeOut.stop = false;
    for (let i = 0; i < fxs.length; i++) {
      const f = fxs[i];
      if (f.kind === 'enemyAttack' && f.orb) {   // the orb smashes into the hero: a short screen shake
        const hit = t - f.t0 - 0.36;
        if (hit > 0 && hit < 0.3) { const k = 1 - hit / 0.3; shakeOut.x += Math.sin(hit * 90) * 8 * k; shakeOut.y += Math.cos(hit * 70) * 5 * k; }
        continue;
      }
      if (f.kind !== 'playerAttack') continue;
      const a = t - f.t0, hit = a - 0.36, iv = fxInt(f);
      if (hit > 0 && hit < 0.28 && iv > 0.12) {
        const k = 1 - hit / 0.28;
        shakeOut.x += Math.sin(hit * 95) * 10 * iv * k; shakeOut.y += Math.cos(hit * 77) * 6 * iv * k;
      }
      if (iv >= 0.3 && hit > 0 && hit < 0.14) shakeOut.flash = Math.max(shakeOut.flash, 0.5 * iv * (1 - hit / 0.14));
      if (hit > 0 && hit < hitStopOf(iv)) { shakeOut.stop = true; shakeOut.stopT = f.t0 + 0.36; }
    }
    return shakeOut;
  }
  function applyFx(fx, a, H, E, B) {
    const crit = fx.label === 'Siêu tốc!';
    switch (fx.kind) {
      case 'playerAttack': case 'playerWeak': case 'playerMiss': {
        const reach = fx.kind === 'playerAttack' ? 1 : fx.kind === 'playerWeak' ? 0.6 : 0.82;
        const iv = fxInt(fx);
        if (fx.kind === 'playerAttack') a = holdTime(a, hitStopOf(iv)); // hit-stop: everything freezes briefly at impact
        H.dx += lungeDx(a, reach);
        H.wrot += kf(a, [[0, -0.2], [LEAN_T, -1.2], [ARR_T, -1.0], [0.36, 1.0], [0.36 + HOLD_T, 1.0], [0.9, -0.2]]);   // (non-orb weapon: raised through the dash, down in the chop, held, then back)
        H.sy *= 1 + kf(a, [[0, 0], [LEAN_T, -0.05], [ARR_T, -0.07], [0.36, 0.06], [0.6, 0]]);   // squash on arrival (the energy is stored), stretch on the hit
        H.rot += kf(a, [[0.2, 0], [ARR_T, 0.06], [0.36, 0]]);   // a tiny forward lean at the arrival
        if (fx.kind === 'playerMiss') {
          E.dx += kf(a, [[0.3, 0], [0.42, 46], [0.85, 0]]);
          E.dy -= kf(a, [[0.3, 0], [0.42, 24], [0.85, 0]]);
        } else {
          const hit = a - 0.36;
          E.dx += shakeAt(hit, fx.kind === 'playerWeak' ? 5 : 8 + 18 * iv);
          if (hit > 0 && hit < 0.22) E.flash = [iv >= 0.8 ? '#ffe066' : '#ffffff', (fx.kind === 'playerWeak' ? 0.6 : 0.5 + 0.4 * iv) * (1 - hit / 0.22)];
          if (fx.kind === 'playerAttack') E.dx += kf(a, [[0.36, 0], [0.46, 4 + 40 * iv], [0.9, 0]]);
          E.sy *= 1 - (0.08 + 0.08 * iv) * kf(a, [[0.36, 0], [0.42, 1], [0.6, 0]]);
        }
        break;
      }
      case 'enemyAttack': case 'block': case 'dodge': {
        if (fx.orb) {   // the orb IS the attack: the villain only throws (wind-up back, then forward); the hero takes the hit at a = 0.36 (dodge: the jump peaks at a = 0.42)
          E.dx += kf(a, [[0, 0], [0.06, 10], [0.16, -14], [0.4, 0]]);
          const hit = a - 0.36;
          if (fx.kind === 'enemyAttack') {   // hit: knocked back, squashed, shaken, flashing white then red
            H.dx += shakeAt(hit, 7) - kf(a, [[0.36, 0], [0.44, 64], [0.62, 50], [0.95, 0]]);
            H.rot -= kf(a, [[0.36, 0], [0.44, 0.24], [0.62, 0.16], [0.95, 0]]);
            H.sy *= 1 + kf(a, [[0.36, 0], [0.42, -0.1], [0.6, 0.03], [0.8, 0]]);
            if (hit > 0 && hit < 0.45) H.flash = [hit < 0.07 || (hit > 0.16 && hit < 0.22) ? '#ffffff' : '#ff2d2d', 0.9 * (1 - hit / 0.45)];
          } else if (fx.kind === 'dodge') {
            H.dx -= kf(a, [[0.2, 0], [0.42, 34], [0.8, 0]]);
            H.dy -= kf(a, [[0.2, 0], [0.42, 84], [0.7, 0]]);
            H.rot -= kf(a, [[0.2, 0], [0.42, 0.3], [0.8, 0]]);
          }   // block: the hero stands perfectly still
          break;
        }
        const reach = (fx.kind === 'enemyAttack' ? 1 : 0.8) * (EX - HX - 190 - Math.max(0, eSize - 190) * 0.6) / (EX - HX - 190);
        eFront = true;
        E.dx -= kf(a, [[0, 0], [0.18, -14], [0.36, (EX - HX - 190) * reach], [0.5, (EX - HX - 190) * reach], [0.9, 0]]);
        E.sy *= 1 + kf(a, [[0.1, 0], [0.2, -0.06], [0.36, 0.06], [0.6, 0]]);
        const hit = a - 0.36;
        if (fx.kind === 'enemyAttack') {
          H.dx += shakeAt(hit, 12) - kf(a, [[0.36, 0], [0.44, 14], [0.9, 0]]);
          if (hit > 0 && hit < 0.3) H.flash = ['#ff2d2d', 0.7 * (1 - hit / 0.3)];
        } else if (fx.kind === 'block') {
          H.dx += shakeAt(hit, 3);
        } else {
          H.dx -= kf(a, [[0.26, 0], [0.42, 90], [0.8, 0]]);
          H.dy -= kf(a, [[0.26, 0], [0.4, 70], [0.55, 0]]);
          H.rot -= kf(a, [[0.26, 0], [0.42, 0.5], [0.8, 0]]);
        }
        break;
      }
      case 'heal':
        H.dy -= kf(a, [[0, 0], [0.15, 14], [0.4, 0]]);
        H.flash = ['#69db7c', 0.45 * Math.abs(Math.sin(a * 9)) * (1 - a / 1.2)];
        break;
      case 'levelUp':
        H.dy -= kf(a, [[0, 0], [0.2, 34], [0.45, 0], [0.6, 14], [0.75, 0]]);
        H.sy *= 1 + kf(a, [[0, 0], [0.08, -0.08], [0.2, 0.06], [0.45, 0]]);
        break;
      case 'enemyDefeated':
        E.rot += Math.sin(a * 30) * 0.05 * (1 - a);
        if (a > 0.3) { const k = clamp((a - 0.3) / 0.25, 0, 1); E.sx *= 1 - k; E.sy *= 1 - k; E.alpha = 1 - k; }
        if (a > 0.55) goneKey = B.key;
        break;
      case 'castQuestion':
        E.rot += Math.sin(a * 16) * 0.05;
        E.dy -= Math.abs(Math.sin(a * 8)) * 8;
        E.glow = 0.6 + 0.4 * Math.sin(a * 10);
        break;
    }
  }

  /** Combo badge near the hero: a spiky burst that grows with the streak; flame particles from combo 5. */
  function comboBadge(combo, a, hit) {
    const cx = 118, cy = 200, R = 32 + 5 * Math.min(combo, 11);
    const col = combo >= 8 ? '#e64980' : combo >= 5 ? '#ff6b3d' : '#ffa94d';
    const life = 1.7, u = hit / life;   // readable: soft 0.2 s scale-in (no bang), a slow float up, ~1.3 s fully visible, a gentle 0.4 s fade (same timing as the damage number)
    if (u > 1) return;
    const k0 = clamp(hit / 0.2, 0, 1), pop = lerp(0.8, 1, 1 - (1 - k0) * (1 - k0) * (1 - k0));
    const al = clamp(hit / 0.12, 0, 1) * (hit > life - 0.4 ? smooth(clamp((life - hit) / 0.4, 0, 1)) : 1);
    g.save();
    g.globalAlpha = al;
    g.translate(cx, cy - 18 * (1 - (1 - u) * (1 - u))); g.rotate(-0.12 + Math.sin(hit * 14) * 0.03 * (1 - u)); g.scale(pop, pop);
    if (combo >= 5 && !LOWFX) { // flames rising from the badge (not on the low tier)
      const n = 6 + Math.min(combo, 12);
      for (let pass = 0; pass < 2; pass++) {
        g.beginPath();
        for (let i = 0; i < n; i++) {
          const ph = (a * 1.9 + i / n) % 1, x = (i / (n - 1) - 0.5) * R * 1.7 + Math.sin(a * 9 + i) * 5, y = -R * 0.55 - ph * R * 1.0, s = (R * 0.2 + 5) * (1 - ph) * (pass ? 0.6 : 1);
          g.moveTo(x - s, y + s); g.quadraticCurveTo(x - s * 0.6, y - s * 0.4, x + Math.sin(a * 7 + i) * 3, y - s * 2.2); g.quadraticCurveTo(x + s * 0.6, y - s * 0.4, x + s, y + s);
        }
        g.fillStyle = pass ? '#ffe066' : '#ff922b'; g.fill();
      }
    }
    const p = starPts(0, 0, R, R * 0.78, 14, hit * 0.8);
    fill(p, col, 0); line(p, INK, 3.4, true);
    inkText('COMBO', 0, -R * 0.42, Math.round(R * 0.3), '#ffffff', Math.max(4, R * 0.08));
    inkText('×' + combo, 0, R * 0.14, Math.round(R * 0.82), '#ffffff', Math.max(5, R * 0.16));
    g.restore();
  }

  function overlayFx(fx, a, B) {
    const crit = fx.label === 'Siêu tốc!', v = fx.value === undefined ? '' : String(fx.value);
    const ex = EX, ey = eCenterY, top = eCenterY - eSize * 0.55, hx = HX, hy = hCenterY;
    switch (fx.kind) {
      case 'playerAttack': case 'playerWeak': case 'playerMiss': {
        const reach = fx.kind === 'playerAttack' ? 1 : fx.kind === 'playerWeak' ? 0.6 : 0.82;
        const iv = fxInt(fx), isAtk = fx.kind === 'playerAttack', fast = iv >= 0.8, combo = isAtk ? fx.combo | 0 : 0;
        pxm('');
        if (a > 0.26 && a < 0.46 && !fx.orbCombo) { // weapon swoosh (gold and wider when fast; the orb combo draws its own crescent)
          const u = (a - 0.26) / 0.2, e1 = lerp(-1.5, 1.1, u), s1 = Math.max(-1.5, e1 - 1.3);
          g.lineCap = 'round';
          g.beginPath(); g.arc(HX + LUNGE * reach + 70, BASE_Y - 120, 120, s1, e1);
          g.strokeStyle = fast ? 'rgba(255,212,59,.55)' : 'rgba(116,192,252,.4)'; g.lineWidth = 20 + 22 * iv; g.stroke();
          g.beginPath(); g.arc(HX + LUNGE * reach + 70, BASE_Y - 120, 120, s1, e1);
          g.strokeStyle = '#ffffff'; g.lineWidth = 7 + 4 * iv; g.stroke();
          pxm('x:swoosh');
        }
        if (fx.kind === 'playerMiss') {
          if (a > 0.36 && a < 0.9) {
            popText(fx.label || 'Trượt!', ex, top - 4, a - 0.36, '#74c0fc', 52, { life: 0.9, rot: -0.08 });
          }
        } else {
          const hit = a - 0.36, small = fx.kind === 'playerWeak', ix = ex - 30, iy = ey - 8;
          if (isAtk && hit > 0) {
            if (hit < 0.26) { // impact star
              const k = Math.min(1, hit / 0.1) * (1 - Math.max(0, hit - 0.16) / 0.1), R = 36 + 46 * iv, p = starPts(ix, iy, R * k, R * 0.42 * k, 8, hit * 3);
              fill(p, fast ? '#ffd43b' : '#fff3bf', 0); line(p, INK, 3, true);
              pxm('x:istar');
            }
            if (iv >= 0.25 && hit < 0.34 && !LOWFX) { // radial speed lines (not on the low tier)
              const u = hit / 0.34, n = LOWFX ? 6 + Math.round(5 * iv) : 8 + Math.round(14 * iv), r0 = 50 + u * 110, len = 30 + 90 * iv;
              g.save(); g.globalAlpha = 1 - u; g.strokeStyle = fast ? '#fff3bf' : '#ffffff'; g.lineWidth = 3 + 5 * iv; g.lineCap = 'round'; g.beginPath();
              for (let i = 0; i < n; i++) { const an = i / n * TAU + 0.2 + (i % 2) * 0.05, rr = r0 + (i % 3) * 14; g.moveTo(ix + Math.cos(an) * rr, iy + Math.sin(an) * rr * 0.8); g.lineTo(ix + Math.cos(an) * (rr + len), iy + Math.sin(an) * (rr + len) * 0.8); }
              g.stroke(); g.restore();
              pxm('x:radial');
            }
            if (iv >= 0.4 && hit < 0.24 && !LOWFX) { // slash streak across the enemy (not on the low tier)
              const u = hit / 0.24, prog = Math.min(1, hit / 0.07), n = 10, wd = 7 + 20 * iv, x0 = ix - 150, y0 = iy - 110, x1 = ix + 150, y1 = iy + 100;
              const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, A = [], B2 = [];
              for (let i = 0; i <= n; i++) { const s = i / n * prog, w = wd * Math.sin(Math.PI * i / n), px = x0 + dx * s, py = y0 + dy * s; A.push([px + nx * w, py + ny * w]); B2.push([px - nx * w, py - ny * w]); }
              g.save(); g.globalAlpha = 1 - u * u; g.beginPath();
              A.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); B2.reverse().forEach(p => g.lineTo(p[0], p[1])); g.closePath();
              g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 4; g.strokeStyle = fast ? '#ffd43b' : '#74c0fc'; g.stroke(); g.restore();
              pxm('x:slash');
            }
            if (fast && hit < 0.45) { // shockwave rings
              for (let r = 0; r < (LOWFX ? 1 : 2); r++) {
                const u = clamp((hit - r * 0.07) / 0.38, 0, 1); if (u <= 0 || u >= 1) continue;
                g.save(); g.globalAlpha = 1 - u; g.lineWidth = 16 * (1 - u) + 3; g.strokeStyle = r ? '#ffd43b' : '#ffffff';
                g.beginPath(); g.ellipse(ix, iy, 40 + 440 * smooth(u), (40 + 440 * smooth(u)) * 0.62, 0, 0, TAU); g.stroke(); g.restore();
              }
              pxm('x:shock');
            }
            if (iv >= 0.2 && hit < 0.55) { // sparks flying out with gravity
              const n = LOWFX ? 4 + Math.round(6 * iv) : 6 + Math.round(16 * iv), u = hit / 0.55;
              g.save(); g.globalAlpha = 1 - u; g.strokeStyle = fast ? '#ffd43b' : '#fff3bf'; g.lineWidth = 3 + 2 * iv; g.lineCap = 'round'; g.beginPath();
              for (let i = 0; i < n; i++) {
                const an = i * 2.399 + 0.5, sp = 160 + (i % 5) * 60 + 200 * iv, x = ix + Math.cos(an) * sp * hit, y = iy + Math.sin(an) * sp * hit * 0.8 + 380 * hit * hit;
                g.moveTo(x, y); g.lineTo(x - Math.cos(an) * 12, y - Math.sin(an) * 10 - 4);
              }
              g.stroke(); g.restore();
              pxm('x:sparks');
            }
            starBurst(ix + 10, iy, 60 + 90 * iv, 4 + Math.round(9 * iv), hit * 1.2, fast ? ['#ffd43b', '#ff922b', '#ffffff'] : ['#fff3bf', '#74c0fc', '#ffffff'], 0.3);
            pxm('x:burst');
          } else if (hit > 0 && hit < 0.26) { // weak: small impact star
            const k = Math.min(1, hit / 0.1) * (1 - Math.max(0, hit - 0.16) / 0.1), p = starPts(ix, iy, 30 * k, 13 * k, 8, hit * 3);
            fill(p, '#fff3bf', 0); line(p, INK, 3, true);
          }
          const sz = dmgSize(iv, small);
          popText(v, ex, top, hit, small ? '#ced4da' : iv >= 0.8 ? '#ffd43b' : iv >= 0.35 ? '#ffa94d' : '#ffd8a8', sz, { life: small ? 1.3 : 1.7, rise: 60, soft: true, minTop: DMG_TOP });
          pxm('x:dmg');
          // (the speed label "Siêu tốc!" / "Nhanh!" is the DOM label #bt-speed: one copy, animated by the page's compositor)
          if (combo >= 3 && hit > 0) comboBadge(combo, a, hit);
          pxm('x:combo');
        }
        break;
      }
      case 'enemyAttack': {
        const hit = a - 0.36;
        if (hit > 0 && hit < 0.32 && !B.orb) { // claw slashes (with a skill orb the orb's impact burst is the hit)
          const k = Math.min(1, hit / 0.12);
          g.lineCap = 'round';
          for (let i = 0; i < 3; i++) {
            const x0 = hx - 50 + i * 34, y0 = hy - 70, x1 = x0 + 34 * k, y1 = y0 + 120 * k;
            g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1);
            g.strokeStyle = 'rgba(255,45,45,.85)'; g.lineWidth = 12; g.stroke();
            g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.stroke();
          }
        }
        popText('-' + v, hx, hy - 105, hit, '#ff4d4d', 84, { life: 1.0, rise: 56, minTop: DMG_TOP });
        break;
      }
      case 'block': {
        const hit = a - (fx.orb ? 0.36 : 0.34), a0 = fx.orb ? 0.12 : 0.34;   // with the orb the shield pops up just before the contact (a = 0.36) and flashes on it
        if (a > a0 && hit < 0.85) {
          const u = a - a0, k = u < 0.14 ? lerp(0.3, 1.2, u / 0.14) : u < 0.26 ? lerp(1.2, 1, (u - 0.14) / 0.12) : 1;
          const sp = [[-30, -34], [30, -34], [30, 6], [0, 42], [-30, 6]];
          g.save();
          g.translate(hx + (fx.orb ? 70 : 78), hy - 6); g.scale(k * 1.5, k * 1.5); g.globalAlpha = hit > 0.65 ? (0.85 - hit) / 0.2 : 1;
          shape(sp, '#4dabf7', { gap: 4, tint: 'a0' });
          fill(starPts(0, -6, 14, 6), '#ffffff', 0); line(starPts(0, -6, 14, 6), INK, 2, true);
          if (fx.orb && hit > 0 && hit < 0.24) { g.globalAlpha = 0.9 * (1 - hit / 0.24); fill(sp, '#ffffff', 0); }   // shield flash on contact
          g.restore();
          if (fx.orb && hit > 0 && hit < 0.4) {   // ring + element-coloured sparks at the contact point
            const v = hit / 0.4, cx = SHIELD_C[0] - 10, cy = SHIELD_C[1];
            g.save(); g.globalAlpha = 1 - v; g.strokeStyle = '#ffffff'; g.lineWidth = 8 * (1 - v) + 2; g.beginPath(); g.ellipse(cx, cy, 16 + 62 * smooth(v), (16 + 62 * smooth(v)) * 1.25, 0, 0, TAU); g.stroke();
            g.strokeStyle = fx.col || '#74c0fc'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath();
            for (let i = 0; i < 7; i++) { const an = -1.2 + i * 0.4, r0 = 30 + v * 70, r1 = r0 + 26; g.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0); g.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1); }
            g.stroke(); g.restore();
          }
        }
        popText('-' + v, hx - 4, hy - 118, hit, '#a5d8ff', 54, { life: 0.95, rise: 44, minTop: DMG_TOP });
        if (fx.label) popText(fx.label, hx, hy - 160, hit - 0.05, '#74c0fc', 30, { life: 0.9, rise: 40 });
        break;
      }
      case 'dodge': {
        if (a > 0.26 && a < 0.8) {
          g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 6; g.beginPath();
          for (let i = 0; i < 3; i++) { g.moveTo(hx + 60, hy - 60 + i * 34); g.lineTo(hx + 120 + i * 14, hy - 60 + i * 34); }
          g.stroke();
        }
        popText(fx.label || 'Né!', hx - 20, hy - 130, a - 0.28, '#8ce99a', 64, { life: 0.9, rise: 40, rot: -0.1 });
        break;
      }
      case 'heal': {
        for (let i = 0; i < 9; i++) {
          const ph = (a * 0.9 + i * 0.37) % 1, x = hx + Math.cos(i * 2.3) * 80, y = hy + 50 - ph * 170;
          g.globalAlpha = Math.sin(ph * PI);
          sparkle(x, y, 5 + (i % 3) * 2, i % 2 ? '#8ce99a' : '#ffffff');
        }
        g.globalAlpha = 1;
        popText('+' + v, hx, hy - 105, a - 0.08, '#51cf66', 68, { life: 1.1, rise: 60 });
        break;
      }
      case 'levelUp': {
        starBurst(hx, hy, 70 + a * 190, 12, a, ['#ffd43b', '#ff922b', '#f783ac', '#74c0fc'], a * 1.2);
        popText(fx.label || 'Lên cấp!', hx, hy - 150, a - 0.05, '#ffd43b', 70, { life: 1.15, rise: 40, rot: -0.06 });
        break;
      }
      case 'enemyDefeated': {
        if (a > 0.25) {
          const u = clamp((a - 0.25) / 0.7, 0, 1);
          g.lineWidth = 3.4; g.strokeStyle = INK; g.fillStyle = 'rgba(255,255,255,.92)';
          for (let i = 0; i < 8; i++) {
            const ang = i / 8 * TAU + 0.3, r = eSize * (0.1 + 0.42 * smooth(u)), pr = (16 + (i % 3) * 8) * (1 - u * 0.5);
            g.globalAlpha = 1 - u * u;
            g.beginPath(); g.arc(ex + Math.cos(ang) * r, ey + Math.sin(ang) * r * 0.8, pr, 0, TAU); g.fill(); g.stroke();
          }
          g.globalAlpha = 1;
          starBurst(ex, ey, 60 + u * 130, 7, u, ['#ffd43b', '#ffffff', '#f783ac'], 0.5);
        }
        break;
      }
      case 'castQuestion': {
        const sym = ['+', '−', '×', ':', '?'];
        for (let i = 0; i < 5; i++) {
          const ang = i / 5 * TAU + a * 2.4, r = eSize * 0.55 + 14 * Math.sin(a * 6 + i);
          g.globalAlpha = Math.min(1, a * 5) * (a > 0.95 ? Math.max(0, (1.2 - a) / 0.25) : 1);
          inkText(sym[i], ex + Math.cos(ang) * r, ey - 10 + Math.sin(ang) * r * 0.6, 44, ['#ffa94d', '#74c0fc', '#f783ac', '#8ce99a', '#ffd43b'][i], 8);
        }
        g.globalAlpha = 1;
        break;
      }
    }
  }

  /* ========================= SKILL ORB (battle v2) =========================
     The monster's question is an element orb: a comet trail, a crayon rim with particles, ONE line of equation, an urgency ring that pulses faster and
     redder as time runs out, and a spotlight (the scene dims, the hero stays lit during the combo). Everything is cached once per element and drawn
     per frame with blits and transforms only (cache = the sized-glow LRU, counted in its byte budget). The banner above the orb is DOM (game.js).
     scene.battle.orb = { id, el, pal, eq, ox, oy, rx, ry, t0, chg, fly, frac, out }  out = { kind: 'hit'|'wrong'|'dodge'|'fade', t0, flyAt, hitAt, endAt, block } (absolute clock seconds)
     Cast (u = seconds after t0): 0..chg a small orb charges BEHIND the villain, chg..chg+fly it flies to (ox, oy) growing 0.15 -> 1 (ease-out, comet trail); the game opens the question at chg+fly.
     Wrong answer: the orb shakes red 0.3 s, flies at the hero (flyAt..hitAt), hits (burst, shake, knock-back via the enemyAttack fx) or hits the shield (kind 'wrong' + block) and
     dissolves into particles (drawHit); dodge: flies straight on, off-screen to the left. The follow-up (the hero's weak attack / miss) starts after.
     Correct answer = 2-move combo with the small pauses (seconds after out.t0; L = PerfTier.COMBO_LUNGE, 0.86 now): 0-.14 weapon low, .14-.36 up-swing (orb shatters .225), .36-L the HOLD
     ("gong suc": the weapon trembles at the apex while the charge riser builds), L the lunge fx starts (playerAttack, orbCombo; its hit is 0.36 later). TWO beats: the DASH (L+.07 - L+.27, after a
     short lean back) carries the hero right in front of the enemy with the weapon still raised (afterimages trail it, it brakes only over the last ~3 frames), then the CHOP (L+.27 - L+.36, 0.09 s)
     swings the weapon down onto the hit at L+.36 (1.22); hit-stop (0.02-0.12 s by intensity), a hold at full reach (0.16 s), then the rebound, hero back ~hit+0.52 (+ hit-stop), dim fades
     hit+0.42 - hit+0.82 (the game starts the next round at hit + 1.3). */
  const ORB_HERO = { x: HX + 8, y: 296 };
  const COMBO_LUNGE_W = PerfTier.COMBO_LUNGE, COMBO_HIT = COMBO_LUNGE_W + 0.36, COMBO_ARR = COMBO_HIT - 0.09, COMBO_END = COMBO_HIT + 0.68, ATK_VI_END = COMBO_END, SWK = 1.25, CRES_R = 141, CRES_SPAN = 130, CRES_W = 54, CRES_TIP = -95;
  const SHIELD_C = [HX + 122, ORB_HERO.y - 8];   // where the orb meets the hero's shield (block); the hero itself is hit at ORB_HIT
  const ORB_HIT = [HX + 24, ORB_HERO.y - 4];
  const OS = { on: false, dim: 0, red: 0, vis: false, x: 0, y: 0, s: 1, a: 1, shake: 0, flash: 0, crack: false, trail: 1, ring: 1, cs: -1, burst: -1, burstBig: false, hx: 0, hy: 0, c: -1, cw: undefined, topA: 0, glowA: 0, dTop: 0, back: false, glowC: 0, txtA: 1, ang: 0 };
  const orbRt = { id: 0, last: 0, pp: 0, sp: 0 };
  let orbFit = { key: '', fs: 44 }, orbMeas = null;
  function lin(a, keys) {
    if (a <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) if (a <= keys[i][0]) { const k0 = keys[i - 1], k1 = keys[i]; return k0[1] + (k1[1] - k0[1]) * (a - k0[0]) / (k1[0] - k0[0]); }
    return keys[keys.length - 1][1];
  }
  /** cached design-space layer (w x h logical px painted once at device scale, kept in the sized-glow LRU). null while its build is queued (async mode). */
  function orbLayer(key, w, h, paint, hi, grain) {
    const wPx = Math.max(1, Math.round(w * sc)), hPx = Math.max(1, Math.round(h * sc));
    if (!sizedGl.has(key + '|' + wPx + 'x' + hPx) && ASYNC && drawing) { addJob('ol|' + key + '|' + wPx, () => orbLayer(key, w, h, paint, hi, grain), hi !== false); return null; }
    return sizedGlow(key, wPx, hPx, (gx, pw, ph) => {
      const prev = ctx, pt = T, pb = BLINK, ps = seed;
      ctx = gx; gx.setTransform(pw / w, 0, 0, ph / h, 0, 0); T = 0.3; BLINK = false; seed = 4242 + (strHash(key) % 9973);
      try { paint(); } catch (e) { console.error('orb layer ' + key + ': ' + (e && e.stack)); } finally { ctx = prev; T = pt; BLINK = pb; seed = ps; }
      if (grain) waxGrain(gx, pw, ph, 1, 'destination-out', 0.12);   // crayon: scrape the wax (art layers only, not glows / rings)
    });
  }
  /** closed Catmull-Rom through p, k points per span (smooth outlines out of few control points) */
  function crSmooth(p, k) {
    const n = p.length, out = [];
    k = k || 4;
    for (let i = 0; i < n; i++) {
      const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n];
      for (let j = 0; j < k; j++) {
        const t = j / k, t2 = t * t, t3 = t2 * t, q = [0, 0];
        for (let d = 0; d < 2; d++) q[d] = 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3);
        out.push(q);
      }
    }
    return out;
  }
  /** crayon shape: solid colour, white hatching, ink outline */
  function cr(pts, color, lw, noHatch) {
    fill(pts, color, 0.5);
    if (!noHatch) { ctx.save(); ctx.globalAlpha = 0.32; hatch(pts, '#ffffff', 0.66, 8, 2.4); ctx.restore(); }
    line(pts, INK, lw === undefined ? 4.5 : lw, true);
  }
  const scl = (p, s) => p.map(q => [q[0] * s, q[1] * s]);
  const DROP = [[0, -1.35], [0.38, -0.55], [0.78, 0.2], [0.45, 0.82], [0, 0.95], [-0.45, 0.82], [-0.78, 0.2], [-0.38, -0.55]];
  const LEAF = [[0, -1.25], [0.5, -0.5], [0.55, 0.4], [0, 1.1], [-0.55, 0.4], [-0.5, -0.5]];
  const BOLT = [[0.3, -1.6], [-0.6, 0.15], [-0.05, 0.15], [-0.35, 1.6], [0.62, -0.35], [0.06, -0.35]];
  const SHARD = [[0, -1.7], [0.5, -0.1], [0.12, 1.6], [-0.5, 0.1]];
  const spk = s => { const p = []; for (let i = 0; i < 8; i++) { const a = i / 8 * TAU - PI / 2, k = (i % 2 ? 0.32 : 1) * s; p.push([Math.cos(a) * k, Math.sin(a) * k]); } return p; };
  function bubble(s, col) { cr(ell(0, 0, s, s, 18), col, 3.6, true); ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.ellipse(-s * 0.35, -s * 0.38, s * 0.22, s * 0.12, -0.6, 0, TAU); ctx.fill(); ctx.restore(); }
  function snow(s) {
    ctx.save(); ctx.lineCap = 'round';
    [[INK, 8], ['#ffffff', 3.6]].forEach(([c, w]) => {
      ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath();
      for (let a = 0; a < 3; a++) {
        const an = a * PI / 3 + 0.1, co = Math.cos(an), si = Math.sin(an);
        ctx.moveTo(-co * s, -si * s); ctx.lineTo(co * s, si * s);
        [-0.55, 0.55].forEach(pp => [-1, 1].forEach(sd => { const bx = co * s * pp, by = si * s * pp, ba = an + sd * 0.8 + (pp < 0 ? PI : 0); ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(ba) * s * 0.36, by + Math.sin(ba) * s * 0.36); }));
      }
      ctx.stroke();
    });
    ctx.restore();
  }
  const PART_ROT = { fire: () => true, water: () => false, leaf: () => true, ice: i => i % 3 === 1, dark: i => i % 3 === 0, poison: () => false, lightning: i => i % 3 !== 2 };   // points outwards (else a small tilt)
  /** one rim particle (centred on 0,0 in the current transform) */
  function orbParticle(el, i, s, pal) {
    const m = i % 3;
    switch (el) {
      case 'fire': cr(crSmooth(scl(DROP, s)), pal.main, 4.5); cr(crSmooth(scl(DROP, s * 0.5).map(q => [q[0], q[1] + 5])), pal.light, 2, true); return true;
      case 'water': if (m === 1) bubble(s * 0.7, '#e7f5ff'); else { cr(crSmooth(scl(DROP, s * 0.85)), pal.main, 4.5); ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.ellipse(-s * 0.25, s * 0.1, s * 0.12, s * 0.22, 0, 0, TAU); ctx.fill(); ctx.restore(); } return false;
      case 'leaf': cr(crSmooth(scl(LEAF, s * 0.95)), i % 2 ? pal.main : '#8ce99a', 4.5); line([[0, -s * 0.8], [0, s * 0.8]], '#2b8a3e', 2.4); return true;
      case 'ice': if (m === 1) { cr(scl(SHARD, s * 0.8), '#a5f3fc', 4.5); return true; } snow(s * 0.9); return false;
      case 'dark':
        if (m === 0) { cr(crSmooth([[-s * 1.2, s * 0.3], [-s * 0.4, -s * 0.4], [s * 0.5, -s * 0.5], [s * 1.2, -s * 0.5], [s * 0.4, -s * 0.05], [-s * 0.4, s * 0.3]]), i % 2 ? '#5f3dc4' : '#2b1a4a', 4.5); return true; }
        if (m === 1) { cr(ell(0, 0, s * 0.7, s * 0.48, 14), '#ffffff', 3.6, true); fill(ell(s * 0.06, 0, s * 0.26, s * 0.26, 10), '#be4bdb', 0); line(ell(s * 0.06, 0, s * 0.26, s * 0.26, 10), INK, 2, true); return false; }
        cr(spk(s * 0.8), '#e5dbff', 4, true); return false;
      case 'poison': if (m === 1) { ctx.save(); ctx.rotate(PI); cr(crSmooth(scl(DROP, s * 0.8)), '#be4bdb', 4.5); ctx.restore(); } else bubble(s * 0.72, m === 0 ? '#94d82d' : '#da77f2'); return false;
      default: if (m === 2) { cr(spk(s * 0.8), '#ffffff', 4, true); return false; } cr(scl(BOLT, s * 0.9), i % 2 ? '#ffd43b' : '#fff3bf', 4.5, true); return true;
    }
  }
  /** orb body: halo, rim, dashed ring, paper window, highlight, 15 particles round the rim (the equation is NOT in here: it is blitted live) */
  function paintOrb(el, pal, rx, ry) {
    const BW = 2 * (rx + 30), BH = 2 * (ry + 30), cx = BW / 2, cy = BH / 2, N = 15;
    ctx.save(); ctx.globalAlpha = 0.4; fill(ell(cx, cy, rx + 22, ry + 16, 36), pal.light, 0); ctx.restore();
    cr(ell(cx, cy, rx, ry, 36), pal.main, 7);
    ctx.save(); ctx.strokeStyle = pal.ring; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.setLineDash([34, 20]); ctx.beginPath(); ctx.ellipse(cx, cy, rx - 14, ry - 14, 0, 0, TAU); ctx.stroke(); ctx.restore();
    cr(ell(cx, cy, rx - 36, ry - 30, 36), pal.pale, 5);
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.ellipse(cx - rx * 0.62, cy - ry * 0.55, 30, 11, -0.52, 0, TAU); ctx.fill(); ctx.restore();
    for (let i = 0; i < N; i++) {
      const a = -PI / 2 + i / N * TAU + 0.12, px = Math.cos(a) * (rx + 12), py = Math.sin(a) * (ry + 10) * (Math.sin(a) > 0.3 ? 0.8 : 1);
      ctx.save(); ctx.translate(cx + px, cy + py); ctx.rotate(PART_ROT[el](i) ? Math.atan2(Math.sin(a) * (rx + 12), Math.cos(a) * (ry + 10)) + PI / 2 : (((i * 37) % 30) - 15) * PI / 180);
      orbParticle(el, i, 17 + (i % 3) * 5, pal);
      ctx.restore();
    }
  }
  const swooshPts = (x0, y0, x1, y1, w) => {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, P = (t, o) => [x0 + dx * t + nx * o, y0 + dy * t + ny * o];
    return crSmooth([P(0, -w / 2), P(0.45, -w * 0.4), P(0.8, -w * 0.15), P(1, 0), P(0.8, w * 0.15), P(0.45, w * 0.4), P(0, w / 2), P(-0.06, 0)]);
  };
  const TRAIL_W = 270, TRAIL_H = 200;   // box x: [rx-80, rx+190] y: [-100, 100] round the orb centre
  function paintTrail(pal, rx) {
    const X = v => v - (rx - 80), Y = v => v + 100, S = (x0, y0, x1, y1, w, c) => cr(swooshPts(X(x0), Y(y0), X(x1), Y(y1), w), c, 4.5);
    S(rx - 70, -24, rx + 150, -66, 62, pal.trail[0]); S(rx - 70, 4, rx + 170, 2, 50, pal.trail[1]); S(rx - 70, 32, rx + 140, 70, 42, pal.trail[2]);
    ctx.save(); ctx.translate(X(rx + 128), Y(-40)); cr(ell(0, 0, 8, 8, 10), pal.light, 3, true); ctx.restore();
    ctx.save(); ctx.translate(X(rx + 100), Y(62)); cr(ell(0, 0, 6, 6, 10), pal.light, 3, true); ctx.restore();
  }
  /* crescent trail "Ɔ": thick at the leading tip, thin tail behind, speed lines along the cut. Pivot-centred geometry; the tip nominally at CRES_TIP degrees. */
  let cresG = null;
  function cresGeom() {
    if (cresG) return cresG;
    const n = 18, L = [], Rr = [], R0 = CRES_R + 6, pad = 16;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const acc = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
    for (let i = 0; i <= n; i++) {
      const sN = i / n, ang = (CRES_TIP + CRES_SPAN * sN) * PI / 180, w = CRES_W * Math.pow(1 - sN, 1.15) * Math.min(1, (sN + 0.015) / 0.09);
      const a = [Math.cos(ang) * (R0 + w * 0.6), Math.sin(ang) * (R0 + w * 0.6)], b = [Math.cos(ang) * (R0 - w * 0.4), Math.sin(ang) * (R0 - w * 0.4)];
      L.push(a); Rr.push(b); acc(a[0] * 1.14, a[1] * 1.14); acc(b[0], b[1]);
    }
    const lines = [];
    for (let i = 0; i < 4; i++) { const a2 = (CRES_TIP + CRES_SPAN * (0.12 + 0.19 * i)) * PI / 180, r = R0 + 44 + (i % 2) * 10, bx = Math.cos(a2) * r, by = Math.sin(a2) * r; lines.push([bx, by, bx, by - 34]); acc(bx, by - 34); acc(bx, by); }
    cresG = { poly: L.concat(Rr.reverse()), lines, ox: -x0 + pad, oy: -y0 + pad, w: Math.ceil(x1 - x0 + 2 * pad), h: Math.ceil(y1 - y0 + 2 * pad) };
    return cresG;
  }
  function paintCres() {
    const G = cresGeom(), P = G.poly.map(p => [p[0] + G.ox, p[1] + G.oy]);
    ctx.save(); ctx.lineCap = 'round';
    G.lines.forEach(l => { [[INK, 8], ['#ffffff', 3.5]].forEach(([c, w]) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(l[0] + G.ox, l[1] + G.oy); ctx.lineTo(l[2] + G.ox, l[3] + G.oy); ctx.stroke(); }); });
    ctx.globalAlpha = 0.55; ctx.fillStyle = '#ffd43b'; ctx.beginPath();
    P.forEach((p, i) => { const x = (p[0] - G.ox) * 1.14 + G.ox, y = (p[1] - G.oy) * 1.14 + G.oy; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.fill();
    ctx.restore();
    fill(P, '#ffffff', 0.4); line(P, INK, 4, true);
  }
  /** the hero's line-art sprite washed with the element colour (cached once per hero + colour, 2 draws): the afterimages of the dash are plain blits of it */
  function heroGhostSprite(hspr, code, col) {
    if (!hspr || hspr.ph) return null;
    const s = cached('hgh|' + code + '|' + col, hspr.px, px => {
      const c = new OffscreenCanvas(px, px), x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(hspr.v[0][0], 0, 0, px, px);
      x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.6; x.fillStyle = col; x.fillRect(0, 0, px, px);
      flushCtx(x);
      // the opaque bounding box: the afterimage blits only that part (a CPU-raster blit costs per destination pixel, and most of the 240 px box is empty)
      let x0 = px, y0 = px, x1 = 0, y1 = 0;
      try {
        const d = x.getImageData(0, 0, px, px).data;
        for (let yy = 0; yy < px; yy++) for (let xx = 0; xx < px; xx++) if (d[(yy * px + xx) * 4 + 3] > 12) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
      } catch (e) { x0 = 0; y0 = 0; x1 = px - 1; y1 = px - 1; }
      if (x1 < x0) { x0 = 0; y0 = 0; x1 = px - 1; y1 = px - 1; }
      x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(px - 1, x1 + 2); y1 = Math.min(px - 1, y1 + 2);
      return { px, v: [[c, c]], bb: [x0, y0, x1 - x0 + 1, y1 - y0 + 1] };
    });
    return s.ph ? null : s;
  }
  /* Afterimages of the dash (the lunge of playerAttack / playerWeak): copies of the hero (+ weapon) at where he was DT, 2 DT ... earlier, behind him; only while he moves fast forward (a copy shows
     only once it trails him by >= 8 px). When he lands (a = ARR_T) the copies stay where they are and fade out over GH_FADE (~0.14 s, through the chop). Positions come from the same lungeDx()
     curve as the body: no new per-frame path work, just N blits. */
  const GH_FADE = 0.14;
  const GH = { on: false, ae: 0, reach: 1, vis: 0 };
  function ghostState(fxs, t) {
    for (let i = 0; i < fxs.length; i++) {
      const f = fxs[i];
      if (f.kind !== 'playerAttack' && f.kind !== 'playerWeak') continue;
      const a = t - f.t0;
      if (a <= 0.1 || a >= ARR_T + GH_FADE) continue;
      GH.on = true; GH.reach = f.kind === 'playerAttack' ? 1 : 0.6;
      GH.ae = f.kind === 'playerAttack' ? holdTime(a, hitStopOf(fxInt(f))) : a;
      GH.vis = smooth(clamp((a - 0.1) / 0.1, 0, 1)) * (1 - clamp((a - ARR_T) / GH_FADE, 0, 1));
      return GH;
    }
    return null;
  }
  /** silhouette ring round a hero sprite (crayon glow outline while the hero is lit above the dim) */
  function heroGlowSprite(hspr, code) {
    if (!hspr || hspr.ph) return null;
    const s = cached('hg|' + code, hspr.px, px => {
      const base = hspr.v[0][0], c = new OffscreenCanvas(px, px), x = c.getContext('2d', { willReadFrequently: true });
      const sil = new OffscreenCanvas(px, px), sx = sil.getContext('2d', { willReadFrequently: true });
      sx.drawImage(base, 0, 0, px, px); sx.globalCompositeOperation = 'source-in'; sx.fillStyle = '#ffe066'; sx.fillRect(0, 0, px, px);
      const r = Math.max(2, Math.round(px / 200 * 5));
      for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; x.drawImage(sil, Math.cos(a) * r, Math.sin(a) * r); }
      flushCtx(x);
      return { px, v: [[c, c]] };
    });
    return s.ph ? null : s;
  }
  const HOLD_KF = (() => { const k = [[0.36, -5]], v = [-3, -8, -4, -7, -3, -6]; let i = 0; for (let c = 0.44; c < COMBO_LUNGE_W - 0.02; c += 0.08) k.push([c, v[i++ % v.length]]); k.push([COMBO_LUNGE_W, -5], [COMBO_LUNGE_W + LEAN_T, -5]); return k; })();   // the hold's tremble (whatever its length)
  /** weapon rotation (deg, clockwise from "head up") and scale at combo time c (s after the answer, hit-stop aware) */
  function comboRot(c) {
    if (c < 0.1) return 125 + 40 * c;
    if (c < 0.14) return 129 - 100 * (c - 0.1);
    if (c < 0.36) { const u = (c - 0.14) / 0.22; return 125 - 130 * u * (2 - u); }   // up-swing: fast from the start, eases into the apex (-5 at .36)
    if (c < COMBO_LUNGE_W + LEAN_T) return lin(c, HOLD_KF);   // the hold ("gong suc"): the raised weapon trembles at the apex
    if (c < COMBO_ARR) return -5 + 10 * Math.pow((c - COMBO_LUNGE_W - LEAN_T) / (COMBO_ARR - COMBO_LUNGE_W - LEAN_T), 1.5);   // the dash: the weapon stays raised (a slow 10 deg drift, speeding up a little), no chop yet
    if (c < COMBO_HIT) return 5 + 100 * Math.pow((c - COMBO_ARR) / (COMBO_HIT - COMBO_ARR), 1.8);   // the chop: only after the arrival, 0.09 s, accelerates to its top speed AT the impact
    return lin(c, [[COMBO_HIT, 105], [COMBO_HIT + 0.12, 96], [COMBO_END, 0]]);
  }
  const comboScale = c => lin(c, [[COMBO_HIT + 0.12, SWK], [COMBO_END, 1]]);
  function orbFitFs(eq, ew, maxFs) {
    const key = eq + '|' + ew + '|' + maxFs;   // (maxFs follows the orb height: the next orb's prewarm shares this one-entry cache)
    if (orbFit.key === key) return orbFit.fs;
    if (!orbMeas) orbMeas = new OffscreenCanvas(8, 8).getContext('2d');
    let fs = maxFs;
    for (; fs > 16; fs -= 1) { orbMeas.font = 'bold ' + fs + 'px ' + FONT; if (orbMeas.measureText(eq).width <= ew) break; }
    orbFit = { key, fs };
    return fs;
  }
  /** cast flight progress 0..1 -> position / scale progress: slow start (far away), fastest late, soft landing with a small overshoot that settles back to exactly 1 */
  const castEase = p => {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    return 0.5 - 0.5 * Math.cos(PI * Math.pow(p, 1.35)) + 0.05 * Math.sin(PI * clamp((p - 0.78) / 0.22, 0, 1));
  };
  const ORB_COLS = { mid: '#ffd43b', red: '#ff3b30' };
  /** all time-driven numbers of the orb for this frame -> OS */
  function orbState(o, t, fxs, fx0) {
    const os = OS, out = o.out, u = Math.max(0, t - o.t0);
    os.on = true; os.vis = true; os.s = 1; os.a = 1; os.shake = 0; os.flash = 0; os.crack = false; os.trail = 1; os.ring = 1; os.cs = -1; os.burst = -1; os.burstBig = false;
    os.c = -1; os.cw = undefined; os.topA = 0; os.glowA = 0; os.dTop = 0; os.red = 0; os.back = false; os.glowC = 0; os.txtA = 1; os.ang = 0;
    // cast: 0..chg the villain charges a SMALL orb BEHIND itself (glow round the villain, the orb peeks out at its side), chg..arr the orb flies to the middle
    // (ease-out, scale 0.15 -> 1, with the comet trail) and settles; the equation fades in over the end of the flight. The game opens the question at arr.
    const chg = o.chg === undefined ? 0.3 : o.chg, fl = o.fly === undefined ? 0.5 : o.fly, arr = chg + fl;
    if (u < chg) {
      const k = smooth(u / chg);
      os.back = true; os.x = EX - eSize * 0.42; os.y = eCenterY - 4; os.s = lerp(0.06, 0.15, k); os.a = clamp(u / 0.08, 0, 1); os.glowC = k; os.trail = 0; os.txtA = 0;
    } else if (u < arr) {
      // ONE straight line from the villain to the question spot: position and scale are both affine in the same progress e, so the orb "comes at you" along the line
      // (perspective look: slow and small far away, quicker and bigger as it nears, a ~2 % overshoot that settles into the final spot). No arc, no sideways drift.
      const p = (u - chg) / fl, e = castEase(p), x0 = EX - eSize * 0.42, y0 = eCenterY - 4;
      os.x = lerp(x0, o.ox, e); os.y = lerp(y0, o.oy, e); os.s = lerp(0.15, 1, e); os.glowC = 1 - p; os.txtA = clamp((p - 0.3) / 0.35, 0, 1);
      os.ang = Math.atan2(y0 - o.oy, x0 - o.ox) * (1 - smooth(clamp((p - 0.7) / 0.3, 0, 1)));   // the comet tail points back along the line (it swings level while the orb settles)
    } else { os.x = o.ox; os.y = o.oy + Math.round((-3.5 - 3.5 * Math.cos(t * 2.618)) * smooth(clamp((u - arr) / 0.3, 0, 1))); }   // (the idle bob fades in: no jump at arrival)
    let dim = smooth(clamp((u - chg) / (fl * 0.9), 0, 1));
    const f = o.frac === undefined ? 1 : o.frac;
    os.red = clamp((0.45 - f) / 0.25, 0, 1);
    if (out) {
      const c = t - out.t0;
      os.ring = 1 - clamp(c / 0.09, 0, 1);
      if (out.kind === 'hit') {
        os.c = c; os.trail = 1 - clamp((c - 0.08) / 0.12, 0, 1);
        if (c > 0.06 && c < 0.32) os.shake = Math.sin((c - 0.06) * 60) * 4 * (1 - (c - 0.06) / 0.26);
        os.crack = c >= 0.18 && c < 0.225; os.vis = c < 0.225; os.cs = c - 0.225;
        dim *= c < COMBO_HIT + 0.42 ? 1 : 1 - clamp((c - COMBO_HIT - 0.42) / 0.4, 0, 1);
        const ct = c < COMBO_END;
        if (ct) { os.topA = clamp(c / 0.1, 0, 1) * (c > COMBO_END - 0.08 ? (COMBO_END - c) / 0.08 : 1); os.glowA = lin(c, [[0, 0], [0.106, 1], [COMBO_END - 0.23, 1], [COMBO_END, 0]]); }
        // hit-stop aware time for the weapon: the combo clock minus the hit-stop time spent so far (the lunge fx carries an explicit t0 = out.t0 + COMBO_LUNGE: no timer-lateness jump)
        let cw = c;
        for (let i = 0; i < fxs.length; i++) { const f2 = fxs[i]; if (f2.kind === 'playerAttack' && f2.orbCombo && t >= f2.t0) { const a2 = t - f2.t0; cw = c - (a2 - holdTime(a2, hitStopOf(fxInt(f2)))); } }
        os.cw = cw;
      } else if (out.kind === 'wrong') {
        if (c < 0.3) { os.shake = c < 0.26 ? Math.sin(c * 60) * 6 * (1 - c / 0.26) : 0; os.flash = c < 0.15 ? c / 0.15 * 0.8 : 0.8 * (1 - (c - 0.15) / 0.15); }
        // the orb flies at the hero (or at his shield) and dissolves on contact; the contact point + burst are drawn by drawHit
        const fa = (t - out.flyAt) / (out.hitAt - out.flyAt), tg = out.block ? SHIELD_C : ORB_HIT;
        if (fa > 0) { const p = clamp(fa, 0, 1), e = p * p * (1.3 - 0.3 * p); os.x = lerp(o.ox, tg[0], e); os.y = lerp(o.oy, tg[1], e); os.s = lerp(1, p >= 0.97 ? 0.3 : 0.42, e); }
        if (t >= out.hitAt) { os.vis = false; os.burst = t - out.hitAt; os.burstBig = !out.block; os.hx = tg[0]; os.hy = tg[1]; }
        dim *= 1 - clamp((t - (out.hitAt - 0.12)) / 0.5, 0, 1);
      } else if (out.kind === 'dodge') {
        if (c < 0.3) { os.shake = c < 0.26 ? Math.sin(c * 60) * 6 * (1 - c / 0.26) : 0; os.flash = c < 0.15 ? c / 0.15 * 0.8 : 0.8 * (1 - (c - 0.15) / 0.15); }
        // dodge: the orb flies STRAIGHT on and off the screen past the hero (to the left edge), no fizzle; the hero jumps over it (drawn on top of the orb)
        const fa = (t - out.flyAt) / (out.endAt - out.flyAt);
        if (fa > 0) {
          const p = clamp(fa, 0, 1), e = Math.pow(p, 1.3);
          os.x = lerp(o.ox, -175, e); os.y = lerp(o.oy, ORB_HERO.y + 124, e); os.s = lerp(1, 0.42, smooth(clamp(p * 2, 0, 1)));
          os.dTop = clamp(fa * 2.5, 0, 1);
          if (p >= 1) os.vis = false;
        }
        dim *= 1 - clamp((t - (out.flyAt + 0.25)) / 0.45, 0, 1);
      } else {
        os.vis = t < out.endAt + 0.3; os.a *= 1 - clamp((t - out.endAt) / 0.3, 0, 1);
        dim *= 1 - clamp((t - out.endAt) / 0.4, 0, 1);
      }
    } else {
      // urgency phases: pulse period / spin period shrink as time runs low; integrated so a change never makes the ring jump
      const dt = orbRt.id === o.id ? clamp(t - orbRt.last, 0, 0.2) : 0;
      if (orbRt.id !== o.id) { orbRt.id = o.id; orbRt.pp = 0; orbRt.sp = 0; }
      orbRt.pp += dt / lin(f, [[0, 0.4], [0.25, 0.5], [0.7, 1.3], [1, 2.4]]); orbRt.sp += dt / lin(f, [[0, 0.8], [0.25, 0.9], [0.7, 2.4], [1, 4.6]]);
    }
    orbRt.last = t;
    if (out && orbRt.id !== o.id) { orbRt.id = o.id; }
    os.dim = clamp(dim, 0, 1);
    return os;
  }
  /** spotlight: the scene dims (a flat translucent fill: far cheaper per frame than a full-scene gradient blit); it turns redder as time runs out. The orb's own halo is the soft hole. */
  function drawSpot(o, os) {
    if (os.dim < 0.01) return;
    const k = os.red, r = Math.round(lerp(22, 70, k)), gg = Math.round(lerp(10, 6, k)), bb = Math.round(lerp(46, 22, k));
    g.fillStyle = 'rgba(' + r + ',' + gg + ',' + bb + ',' + (os.dim * lerp(0.42, 0.46, k)).toFixed(3) + ')';
    g.fillRect(-12, -12, 984, 452);
  }
  /** charge-up: an element-coloured glow pulses round the villain (drawn BEHIND it, with the small orb) while the cast starts */
  const haloCol = o => (o && o.pal ? o.pal.main : '#b197fc');
  const haloPx = () => Math.max(16, Math.round(eSize * 1.6 * sc / 16) * 16);
  function drawCharge(o, os, t) {   // same bitmap as the villain's castQuestion halo (drawEnemy): one sized-glow entry, not two
    const hc = haloCol(o), gp = haloPx();
    blitSnapped(softGlow('g' + hc, gp, gp, paintGlowAt(hc)), EX, eCenterY, 0.9 * os.glowC * (0.8 + 0.2 * Math.sin(t * 32)), 'lighter');
  }
  const ringCol = (pal, k) => (k === 0 ? pal.ring : k === 1 ? ORB_COLS.mid : ORB_COLS.red);
  /** the orb itself (trail, body + equation, urgency ring + streak, flash / crack), then the shatter shards / impact bursts */
  function drawOrb(o, os, t) {
    const rx = o.rx, ry = o.ry, pal = o.pal, BW = 2 * (rx + 30), BH = 2 * (ry + 30);
    if (os.vis) {
      const body = orbLayer('orb|' + o.el + '|' + ry, BW, BH, () => paintOrb(o.el, pal, rx, ry), true, true);
      if (body) {
        const calm = os.s === 1 && os.a === 1 && os.cs < 0, bx = os.x + os.shake, by = os.y;
        const trail = os.trail > 0.02 ? orbLayer('trail|' + o.el, TRAIL_W, TRAIL_H, () => paintTrail(pal, rx), true, true) : null;
        if (trail) {
          const ph = (t / 0.35) % 2, wob = Math.round(lerp(10, -4, smooth(ph < 1 ? ph : 2 - ph)));
          if (calm || (os.s > 0.9 && os.ang === 0)) blitSnapped(trail, Math.round(bx) + rx + 55 + wob, Math.round(by), os.trail * os.a, 'source-over');
          else { g.save(); g.globalAlpha = os.trail * os.a; g.translate(bx, by); if (os.ang) g.rotate(os.ang); g.scale(os.s, os.s); g.drawImage(trail, rx - 80 + wob, -100, TRAIL_W, TRAIL_H); g.restore(); }
        }
        const fs = orbFitFs(o.eq, (rx - 36) * 2 * 0.92, Math.min(44, Math.floor((ry - 30) * 2 * 0.62 * 0.95)));
        if (calm) {
          blitSnapped(body, Math.round(bx), Math.round(by), 1, 'source-over');
          inkText(o.eq, Math.round(bx), Math.round(by), fs, INK, 1.6);
        } else {
          g.save(); g.globalAlpha = os.a; g.translate(bx, by); g.scale(os.s, os.s);
          g.drawImage(body, -BW / 2, -BH / 2, BW, BH);
          if (os.txtA > 0.02) { g.globalAlpha = os.a * os.txtA; inkText(o.eq, 0, 0, fs, INK, 1.6); }   // the equation fades in over the end of the cast flight
          g.restore();
        }
        if (os.flash > 0.01) {   // wrong answer: red flash over the rim
          g.save(); g.globalAlpha = os.flash; g.translate(bx, by); g.scale(os.s, os.s);
          g.fillStyle = 'rgba(255,59,48,.45)'; g.strokeStyle = '#ff3b30'; g.lineWidth = 8; g.beginPath(); g.ellipse(0, 0, rx - 3, ry - 3, 0, 0, TAU); g.fill(); g.stroke(); g.restore();
        }
        if (os.crack) {
          const ox = bx, oy = by;
          g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
          [[12, '#ffffff'], [5, INK]].forEach(([w, c]) => {
            g.strokeStyle = c; g.lineWidth = w; g.beginPath();
            g.moveTo(ox - 6, oy - ry + 10); g.lineTo(ox + 22, oy - ry * 0.5); g.lineTo(ox - 10, oy - 6); g.lineTo(ox + 26, oy + ry * 0.45); g.lineTo(ox + 4, oy + ry - 8);
            g.moveTo(ox - 10, oy - 6); g.lineTo(ox - rx * 0.55, oy - ry * 0.3); g.moveTo(ox + 22, oy - ry * 0.5); g.lineTo(ox + rx * 0.5, oy - ry * 0.7); g.moveTo(ox + 26, oy + ry * 0.45); g.lineTo(ox + rx * 0.6, oy + ry * 0.2);
            g.stroke();
          });
          g.restore();
        }
        // urgency: two pulsing glow rings + a light streak running round the rim (cached sprites, scale / rotate / alpha only)
        if (os.ring > 0.02 && !os.crack && os.s > 0.9) {
          if (PERF2) flushCtx(g);
          const pr0 = PERF2 ? performance.now() : 0;
          const f = o.frac === undefined ? 1 : o.frac;
          const w3 = f >= 0.8 ? [1, 0, 0] : f > 0.55 ? [(f - 0.55) / 0.25, 1 - (f - 0.55) / 0.25, 0] : f > 0.3 ? [0, (f - 0.3) / 0.25, 1 - (f - 0.3) / 0.25] : [0, 0, 1];
          // thin ellipse strokes (a few hundred px of coverage): far cheaper than blitting the transparent bounding box of a ring sprite
          g.lineCap = 'round';
          for (let k = 0; k < 3; k++) {
            if (w3[k] < 0.03) continue;
            const col = ringCol(pal, k);
            g.strokeStyle = col;
            for (let r = 0; r < 2; r++) {
              const ph = (orbRt.pp + r * 0.5) % 1, e = 1 - (1 - ph) * (1 - ph), sS = 0.97 + 0.12 * e, al = 0.9 * (1 - e) * w3[k] * os.ring * os.a;
              if (al < 0.02) continue;
              g.beginPath(); g.ellipse(bx, by, (rx + 10) * sS, (ry + 8) * sS, 0, 0, TAU);
              g.globalAlpha = al * 0.85; g.lineWidth = r ? 5 : 14; g.stroke();
            }
            if (w3[k] > 0.3) {   // light streak running round the rim (a circle squashed to the orb's ellipse)
              g.save(); g.translate(bx, by); g.scale((rx - 6) / 100, (ry - 6) / 100); g.rotate(orbRt.sp * TAU);
              g.globalAlpha = os.ring * os.a * 0.55; g.lineWidth = 20; g.beginPath(); g.arc(0, 0, 100, 0, TAU * 0.2); g.stroke();
              g.globalAlpha = os.ring * os.a; g.strokeStyle = '#ffffff'; g.lineWidth = 10; g.beginPath(); g.arc(0, 0, 100, TAU * 0.1, TAU * 0.2); g.stroke();
              g.restore();
            }
          }
          g.globalAlpha = 1;
          if (PERF2) { flushCtx(g); pf('o:ring', pr0); }
        }
      }
    }
    if (os.cs >= 0) {   // the orb broke: expanding ring + element-coloured shards
      const cs = os.cs, ox = o.ox, oy = o.oy;
      if (cs < 0.46) {
        const u = cs / 0.46, s = lerp(0.35, 1.7, u);
        g.save(); g.globalAlpha = 0.9 * (1 - u);
        g.strokeStyle = pal.light; g.lineWidth = 12; g.beginPath(); g.ellipse(ox, oy, rx * 0.8 * s, ry * 0.8 * s, 0, 0, TAU); g.stroke();
        g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.ellipse(ox, oy, rx * 0.8 * s, ry * 0.8 * s, 0, 0, TAU); g.stroke(); g.restore();
      }
      if (cs < 0.72) {
        const r = mulberry(77), cols = [pal.main, pal.light, pal.pale, pal.ring === '#ffffff' ? pal.light : pal.ring, pal.main, pal.light], uu = cs / 0.72, e = 1 - Math.pow(1 - uu, 1.8);
        const nSh = LOWFX ? 6 : 11;   // (low tier: 6 shards; the same random stream, so the look of the rest is unchanged)
        for (let i = 0; i < nSh; i++) {
          const s = 30 + r() * 34, a = i / 11 * TAU + r() * 0.5, k = 0.5 + r() * 0.6, j = [r(), r(), r(), r(), r(), r()];
          const vx = Math.cos(a) * (190 + r() * 160) * (rx / 200) + 40, vy = Math.sin(a) * (130 + r() * 110) * (ry / 120) - 30, rot = (r() - 0.5) * 560;
          const px = e < 0.4 ? vx * 0.55 * e / 0.4 : vx * (0.55 + 0.45 * (e - 0.4) / 0.6), py = e < 0.4 ? vy * 0.55 * e / 0.4 : (vy + 150 * k) * ((e - 0.4) / 0.6) + vy * 0.55 * (1 - (e - 0.4) / 0.6) ;
          const tri = [[0, -s * 0.6], [s * 0.55, s * 0.4], [-s * 0.35, s * 0.55]].map((p, n) => [p[0] + (j[n] - 0.5) * 8, p[1] + (j[n + 3] - 0.5) * 8]);
          g.save(); g.globalAlpha = uu < 0.6 ? 1 : 1 - (uu - 0.6) / 0.4; g.translate(ox + px, oy + py); g.rotate(rot * e * PI / 180); g.scale(lerp(0.7, 0.95, e), lerp(0.7, 0.95, e));
          fill(tri, cols[i % cols.length], 0); line(tri, INK, 4.2, true); g.restore();
        }
      }
    }
    if (os.burst >= 0 && os.burst < 0.8) drawHit(o, os);
  }
  /** the orb touched the hero (big burst) or his shield (small burst) and DISSOLVES: an element-coloured burst star + shock ring, then element-coloured particles that drift and fade.
      os.burst = seconds since contact, (os.hx, os.hy) = the contact point. Plain fills / strokes only (a few dozen ops for ~0.8 s). */
  function drawHit(o, os) {
    const pal = o.pal, u = os.burst, big = os.burstBig, cx = os.hx, cy = os.hy;
    if (u < 0.2) {   // contact flash: element-coloured glow
      const gp = Math.max(16, Math.round((LOWFX ? 190 : 300) * sc / 16) * 16);   // low tier: a smaller glow blit
      blitSnapped(softGlow('g' + pal.light, gp, gp, paintGlowAt(pal.light)), cx, cy, (big ? 1 : 0.8) * (1 - u / 0.2), 'lighter');
    }
    if (u < 0.42) {   // burst star in the element colour + a shock ring (+ radial lines on a hero hit)
      const v = u / 0.42, k = v < 0.35 ? lerp(0.3, 1.15, v / 0.35) : lerp(1.15, 1.3, (v - 0.35) / 0.65), R = big ? 92 : 50, al = 1 - clamp((v - 0.35) / 0.65, 0, 1);
      g.save(); g.globalAlpha = al; g.translate(cx, cy);
      if (big) {
        g.strokeStyle = pal.light; g.lineWidth = 9 * (1 - v) + 2; g.beginPath(); g.ellipse(0, 0, 24 + 120 * smooth(v), (24 + 120 * smooth(v)) * 0.8, 0, 0, TAU); g.stroke();
        g.strokeStyle = pal.main; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath();
        for (let i = 0; i < 9; i++) { const an = i / 9 * TAU + 0.3, r0 = 70 + v * 90, r1 = r0 + 36 + (i % 3) * 14; g.moveTo(Math.cos(an) * r0, Math.sin(an) * r0 * 0.85); g.lineTo(Math.cos(an) * r1, Math.sin(an) * r1 * 0.85); }
        g.stroke();
      }
      g.scale(k, k);
      let p = starPts(0, 0, R, R * 0.82, big ? 10 : 8, 0.2); fill(p, pal.main, 0); line(p, INK, 5, true);
      p = starPts(0, 0, R * 0.62, R * 0.52, big ? 9 : 7, 0.5); fill(p, pal.light, 0); line(p, INK, 3, true);
      p = starPts(0, 0, R * 0.3, R * 0.27, 8, 0.1); fill(p, '#ffffff', 0); line(p, INK, 2.4, true);
      g.restore();
    }
    if (u > 0.05 && u < 0.8) {   // dissolve: particles in the element's colours spray back, float up and fade out
      const v = (u - 0.05) / 0.75, e = 1 - Math.pow(1 - v, 2), r = mulberry(31), n = LOWFX ? (big ? 9 : 6) : big ? 20 : 14, cols = [pal.main, pal.light, pal.pale, pal.ring === '#ffffff' ? pal.light : pal.ring];
      g.save();
      for (let i = 0; i < n; i++) {
        const an = i / n * TAU + r() * 0.5, sp = (50 + r() * 130) * (big ? 1.15 : 0.9), s0 = 8 + r() * 11, kind = i % 3;
        const px = cx + Math.cos(an) * sp * e + 34 * e, py = cy + Math.sin(an) * sp * e * 0.8 - 46 * v + 50 * v * v, s = s0 * (1 - v * 0.55);
        g.globalAlpha = 1 - v * v * v; g.save(); g.translate(px, py); g.rotate(an + v * 2);
        const pts = kind === 0 ? [[0, -s * 1.3], [s * 0.8, 0], [0, s * 1.3], [-s * 0.8, 0]] : kind === 1 ? ell(0, 0, s, s, 8) : starPts(0, 0, s * 1.2, s * 0.5, 4, 0);
        fill(pts, cols[i % cols.length], 0); line(pts, INK, 2.6, true); g.restore();
      }
      g.restore();
    }
  }
  /** weapon + crescents of the combo, drawn in the hero's transform space (pivot = the hand) */
  function drawCombo(os, ws, px, py) {
    const c = os.cw !== undefined ? os.cw : os.c, G = cresGeom();
    const rot = comboRot(c), ak = clamp(c / 0.05, 0, 1);
    if (ws) {
      g.save(); g.translate(px, py); g.rotate(rot * PI / 180); const sw = comboScale(c); g.scale(sw, sw); g.globalAlpha = ak;
      g.drawImage(ws.v[0][0], -75, -127.5, 150, 150);
      g.restore();
    }
    if (PERF2) flushCtx(g);
    const c0 = PERF2 ? performance.now() : 0;
    const cres = orbLayer('cres', G.w, G.h, paintCres, false, true);
    if (!cres) return;
    const crAt = (a, mirror, th) => {   // a = alpha; the sprite is pivot-anchored at (G.ox, G.oy)
      if (a < 0.02) return;
      g.save(); g.globalAlpha = a; g.translate(px, py); g.rotate(th * PI / 180); if (mirror) g.scale(1, -1); g.drawImage(cres, -G.ox, -G.oy, G.w, G.h); g.restore();
    };
    if (c > 0.14 && c < 0.47) crAt(lin(c, [[0.14, 0], [0.232, 1], [0.358, 1], [0.47, 0]]), false, rot + 5);
    const cEnd = LOWFX ? 0.05 : 0.12;   // (low tier: the chop crescent is gone right after the impact: one big rotated blit less in the impact frames)
    if (c > COMBO_ARR && c < COMBO_HIT + cEnd) crAt(lin(c, [[COMBO_ARR, 0], [COMBO_ARR + 0.04, 1], [COMBO_HIT + 0.01, 1], [COMBO_HIT + cEnd, 0]]), true, rot - 185);
    if (PERF2) { flushCtx(g); pf('o:cres', c0); }
  }

  let orbPreKey = '';
  /** idle-time build of the next orb's art (the element is known as soon as the answer is submitted) */
  function orbPrewarm(pre) {
    const key = pre.el + '|' + stageGen + '|' + sc + '|' + (pre.eq || '') + '|' + (pre.ry || 0);
    if (key === orbPreKey) return;
    orbPreKey = key;
    const pal = pre.pal, rx = 215;
    if (pre.eq) {   // the equation text at its final size, so the first flight frame that shows it (and the arrival) is a plain blit, never a build
      const fs = orbFitFs(pre.eq, ((pre.rx || rx) - 36) * 2 * 0.92, Math.min(44, Math.floor(((pre.ry || 110) - 30) * 2 * 0.62 * 0.95)));
      inkWarm(pre.eq, fs, INK, 1.6);
    }
    [110, 84].forEach(ry => {
      orbLayer('orb|' + pre.el + '|' + ry, 2 * (rx + 30), 2 * (ry + 30), () => paintOrb(pre.el, pal, rx, ry), false, true);
    });
    orbLayer('trail|' + pre.el, TRAIL_W, TRAIL_H, () => paintTrail(pal, rx), false, true);
    const G = cresGeom(); orbLayer('cres', G.w, G.h, paintCres, false, true);
  }
  function drawBattle(b, t) {
    const fxs = b.fx || [];
    const st = battleFxState(fxs, t);
    const shaking = st.x !== 0 || st.y !== 0;
    g.save();
    const pb0 = PERF2 ? performance.now() : 0;
    const bd = getBackdrop(b.theme || 'meadow', b.dungeon, true);
    if (bd && shaking) blitLayerEdges(bd, st.x, st.y);   // the still copy only where the shifted one leaves a strip (a full 1:1 layer blit is 1-3 ms on a phone)
    else if (bd) blitLayer(bd, 0, 0);
    else { g.fillStyle = PAPER; g.fillRect(0, 0, LW, LH); }   // backdrop still queued
    if (shaking) {
      if (bd) {
        g.save(); g.beginPath(); g.rect(0, 0, LW, LH); g.clip();   // keep the shifted copy out of the letterbox bars
        blitLayer(bd, st.x, st.y);
        g.restore();
      }
      g.translate(st.x, st.y);
    }   // shifted 1:1 copy over the still one (the scaled-up variant cost ~13 ms per frame)
    const en = b.enemy || {}, isBoss = !!en.bossId;
    const key = isBoss ? 'b' + en.bossId : 'm' + (en.mob ? mobKey(en.mob) : '?');
    const info = { key, orb: b.orb || null };
    if (b.enemyHpFrac > 0 && goneKey === key) goneKey = null;
    resetPose(PH); resetPose(PE); eFront = false;
    for (let i = 0; i < fxs.length; i++) {
      const a = t - fxs[i].t0, k = fxs[i].kind;
      if (a >= 0 && a <= 1.3) applyFx(fxs[i], a, PH, PE, info);
      if (a < 0.9 && (k === 'playerAttack' || k === 'playerWeak' || k === 'playerMiss')) atkHold = true;   // (queued fx, a < 0, count too: the lunge of the orb combo starts COMBO_LUNGE after the answer)
    }
    if (b.orb && b.orb.out && b.orb.out.kind === 'hit' && t - b.orb.out.t0 < COMBO_HIT + 0.66) atkHold = true;   // (until the hero is home: hit-stop <= 0.12 + the 0.16 hold + the 0.36 rebound)
    if (PERF2) { flushCtx(g); pf('b:backdrop', pb0); }
    // sprites
    const hero = b.player || {}, vi = boilIdx(t), tE = st.stop ? st.stopT : t; // enemy idle freezes during hit-stop
    eSize = isBoss ? 290 : 190 * (en.mob ? mobScale(en.mob) : 1);
    eCenterY = BASE_Y - eSize * 0.45; hCenterY = BASE_Y - HERO_S * 0.45;
    const hspr = heroSprite(hero.hero || 'sao', HERO_S);
    const espr = isBoss ? bossSprite(en.bossId, eSize) : en.mob ? mobSprite(en.mob, eSize) : null;
    const fainted = hero.hpFrac !== undefined && hero.hpFrac <= 0;
    const idle = Math.sin(t * 3), hFl = hspr.float;
    const eFlip = (isBoss ? FACES_RIGHT[en.bossId] || CAST_FACES_RIGHT[en.bossId] : en.mob && en.mob.sprite && CAST_FACES_RIGHT[en.mob.sprite]) ? -1 : 1;
    const calm = !!(b.orb && b.orb.t0 !== undefined && t - b.orb.t0 > (b.orb.chg === undefined ? 0.3 : b.orb.chg) + (b.orb.fly === undefined ? 0.5 : b.orb.fly) + 0.05 && !b.orb.out);   // question up and nothing happening: the scene sits still under the spotlight
    const drawEnemy = () => {
      if (!espr || (goneKey === key && b.enemyHpFrac <= 0)) return;
      if (isBoss && b.enemyHpFrac > 0) drawAura(EX + PE.dx, eCenterY + PE.dy + 6, eSize * 0.62, en.bossId === 'CU' ? 'CU' : b.theme || 'meadow', t);
      else if (en.mob && en.mob.sprite && b.enemyHpFrac > 0) tierRing(EX + PE.dx, BASE_Y + PE.dy, eSize, en.mob.tier, t);
      if (PE.glow > 0) {   // pre-sized halo, whole-pixel 1:1 blit (a ~700 px scaled 'lighter' blit was ~5 ms); with an orb it is element-coloured
        const hc = haloCol(b.orb);   // and shares ONE bitmap with the cast charge glow (drawCharge): two ~1300 px glows overflowed the lowMem SIZED_BUDGET and thrashed the orb layers
        blitSnapped(softGlow('g' + hc, haloPx(), haloPx(), paintGlowAt(hc)), EX, eCenterY, PE.glow * 0.8, 'lighter');
      }
      const eFl = espr.float, eIdle = Math.sin(tE * 3.4 + 1);
      drawChar(espr, EX, BASE_Y, eSize, {
        vi, blink: blinkAt(t, 1.3), flip: eFlip,
        dx: PE.dx, dy: PE.dy + (eFl ? Math.sin(tE * 2) * 5 * eSize / 200 - 6 : eIdle * 3), rot: PE.rot, sx: PE.sx, sy: PE.sy * (eFl || calm ? 1 : 1 + 0.015 * eIdle), alpha: PE.alpha, flash: PE.flash, snap: calm,
        over: en.bossId === 'CU' && b.enemyHpFrac > 0 ? (top, size) => cuEyes(top, size, t) : null,
      });
    };
    const orb = b.orb || null;
    const os = orb ? orbState(orb, t, fxs) : null;
    const hvi = orb && orb.out && orb.out.kind === 'hit' && t - orb.out.t0 < ATK_VI_END ? 0 : vi;   // the hero's line boil freezes through the whole attack (answer -> settled): fast motion is not stepped at 7.5 fps; it resumes after
    const gh = ghostState(fxs, t);
    const hghost = os || gh ? heroGhostSprite(hspr, heroCode(hero.hero || 'sao'), orb && orb.pal ? orb.pal.main : '#74c0fc') : null;   // looked up (and queued once) while the orb is up, so it is ready when the dash starts
    const comboOn = !!(os && os.c >= 0 && os.c < COMBO_END);
    const hglow = os && !LOWFX ? heroGlowSprite(hspr, heroCode(hero.hero || 'sao')) : null;   // (low tier: no glow ring round the lit hero: 12 sprite draws to build + 1 blit per frame)   // looked up (and queued once) while the orb is up, so it is ready when the combo starts
    /* mode: 'idle' = the equipped weapon at rest, 'none' = body only, 'combo' = the weapon swung round the hand + crescents (skill orb combo). alpha < 1: a lit copy fading in over the dim */
    const drawHero = (alpha, glowA, mode) => {
      const bob = hFl ? Math.sin(t * 2) * 5 * HERO_S / 200 - 6 : idle * 3;
      if (PERF2 && mode === 'combo') flushCtx(g);
      const q0 = PERF2 ? performance.now() : 0;
      if (glowA > 0.01 && hglow) drawChar(hglow, HX, BASE_Y, HERO_S, { vi: 0, dx: PH.dx, dy: PH.dy + bob, rot: PH.rot, sx: PH.sx, sy: PH.sy * (hFl ? 1 : 1 + 0.015 * idle), alpha: glowA });
      if (PERF2 && mode === 'combo') { flushCtx(g); pf('o:hglow', q0); }
      const q1 = PERF2 ? performance.now() : 0;
      drawChar(hspr, HX, BASE_Y, HERO_S, {
        vi: hvi, blink: blinkAt(t, 0) || fainted, dx: PH.dx, dy: PH.dy + (fainted ? 30 : bob), rot: PH.rot + (fainted ? -1.25 : 0),
        sx: PH.sx, sy: PH.sy * (hFl || calm ? 1 : 1 + 0.015 * idle), alpha: fainted ? 0.8 : alpha, flash: PH.flash, snap: calm,
      });
      if (PERF2 && mode === 'combo') { flushCtx(g); pf('o:hbody', q1); }
      if (mode === 'none') return;
      const ws = hero.weapon && !fainted ? weaponSprite(hero.weapon, 150) : null, W = 150;
      if (mode === 'combo') { drawCombo(os, ws && !ws.ph ? ws : null, HX + PH.dx + HERO_S * 0.25, BASE_Y + PH.dy - HERO_S * 0.225 + bob); return; }
      if (ws && !ws.ph) {
        g.save();
        if (alpha < 1) g.globalAlpha = alpha;
        g.translate(HX + PH.dx + HERO_S * 0.25, BASE_Y + PH.dy - HERO_S * 0.225 + bob);
        g.rotate(-0.25 + PH.wrot + PH.rot + 0.04 * idle);
        g.drawImage(ws.v[0][0], -W * 0.5, -W * 0.85, W, W);
        weaponShimmer(hero.weapon.rarity | 0, t, W);
        g.restore();
      }
    };
    /* afterimages: hero (+ weapon in the combo) copies behind the hero, drawn just before the hero itself */
    const drawGhosts = combo => {
      if (!hghost) return;
      if (PERF2) flushCtx(g);
      const q0 = PERF2 ? performance.now() : 0;
      const N = LOWFX ? 2 : 3, DT = LOWFX ? 0.055 : 0.04, cur = lungeDx(GH.ae, GH.reach), aG = Math.min(GH.ae, ARR_T), img = hghost.v[0][0], bb = hghost.bb, iw = img.width, ih = img.height;
      const bob = hFl ? Math.sin(t * 2) * 5 * HERO_S / 200 - 6 : idle * 3, ws = combo && hero.weapon && !fainted ? weaponSprite(hero.weapon, 150) : null;
      const c = combo && os ? (os.cw !== undefined ? os.cw : os.c) : 0, m = g.getTransform();
      for (let k = N; k >= 1; k--) {   // oldest (faintest) first: the newest copy sits on top
        const gap = cur - lungeDx(aG - k * DT, GH.reach);
        if (gap < 8) continue;
        const al = GH.vis * 0.45 * (1 - (k - 1) / (N + 0.6)) * Math.min(1, gap / (26 * k));
        if (al < 0.02) continue;
        g.globalAlpha = al;
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0);   // whole-device-pixel 1:1 blit of the opaque box (no resampling: the fast path on CPU raster)
        g.drawImage(img, bb[0], bb[1], bb[2], bb[3], Math.round(Math.round(m.e + (HX + PH.dx - gap) * m.a) - iw / 2) + bb[0], Math.round(Math.round(m.f + (BASE_Y + PH.dy + bob) * m.d) - ih * 0.93) + bb[1], bb[2], bb[3]);
        g.restore();
        if (ws && !ws.ph && k <= 1) {
          const ck = Math.min(c, COMBO_ARR) - k * DT;   // frozen with its body copy at the arrival (no ghost chop 30-60 px behind the hero)
          g.save(); g.translate(HX + PH.dx - gap + HERO_S * 0.25, BASE_Y + PH.dy - HERO_S * 0.225 + bob); g.rotate(comboRot(ck) * PI / 180); const sw = comboScale(ck); g.scale(sw, sw);
          g.globalAlpha = al * 0.8; g.drawImage(ws.v[0][0], -75, -127.5, 150, 150); g.restore();
        }
      }
      g.globalAlpha = 1;
      if (PERF2) { flushCtx(g); pf('x:after', q0); }
    };
    if (PERF2) flushCtx(g);
    const ps0 = PERF2 ? performance.now() : 0;
    if (os && os.glowC > 0.01) drawCharge(orb, os, t);       // cast charge-up: the glow and the small orb sit BEHIND the villain
    if (os && os.back) drawOrb(orb, os, t);
    if (comboOn) { drawEnemy(); if (os.topA < 0.999) drawHero(1, 0, 'none'); }   // dimmed body stays under the spotlight while the lit copy fades in; once that copy (swinging weapon on top, drawn below) is fully opaque the dim one under it is invisible: not drawn
    else if (eFront) { drawHero(1, 0, 'idle'); drawEnemy(); } else { drawEnemy(); if (gh) drawGhosts(false); drawHero(1, 0, 'idle'); }
    if (PERF2) { flushCtx(g); pf('b:sprites', ps0); }
    if (os) {
      if (b.orbPre) orbPrewarm(b.orbPre);
      if (b.atkPre) atkPrewarm(b.atkPre);
      if (PERF2) flushCtx(g);   // ?perf=2: rasterise before / after each part so its cost is measurable (canvas 2D records lazily)
      const p0 = PERF2 ? performance.now() : 0;
      drawSpot(orb, os);
      if (PERF2) { flushCtx(g); pf('o:spot', p0); }
      const p1 = PERF2 ? performance.now() : 0;
      if (!os.back) drawOrb(orb, os, t);
      if (PERF2) { flushCtx(g); pf('o:orb', p1); }
      const ph0 = PERF2 ? performance.now() : 0;
      if (comboOn) { if (gh) drawGhosts(true); drawHero(os.topA, os.glowA, 'combo'); }
      else if (os.dTop > 0.01) drawHero(os.dTop, 0, 'idle');
      if (PERF2) { flushCtx(g); pf('o:hero', ph0); }
    } else { if (b.orbPre) orbPrewarm(b.orbPre); if (b.atkPre) atkPrewarm(b.atkPre); }
    if (fainted) { // dizzy stars
      for (let i = 0; i < 3; i++) {
        const ang = t * 3 + i * 2.1;
        const p = starPts(HX + Math.cos(ang) * 60, BASE_Y - 70 + Math.sin(ang) * 18, 10, 4.5);
        fill(p, '#ffd43b', 0); line(p, INK, 1.8, true);
      }
    }
    drawEmos(t);   // (preview only: emotion bubbles, one blit each, under the floating numbers; nothing happens while EMO_ON is false)
    const pv0 = PERF2 ? performance.now() : 0;
    for (let i = 0; i < fxs.length; i++) {
      const a = t - fxs[i].t0;
      if (a >= 0 && a <= (fxs[i].kind === 'playerAttack' || fxs[i].kind === 'playerWeak' ? 2.2 : 1.5)) overlayFx(fxs[i], a, info);
    }
    if (PERF2) { flushCtx(g); pf('b:fx', pv0); }
    g.restore();
    if (st.flash > 0.01 && !LOWFX) { g.fillStyle = 'rgba(255,255,255,' + st.flash.toFixed(3) + ')'; g.fillRect(0, 0, LW, LH); } // white impact flash (one short, <= .5 alpha)
  }
  /** Weapon shimmer drawn in the weapon's local space: pulsing glow (Rare+) and, for Legend, twinkles plus a shine sweep. */
  function weaponShimmer(rar, t, W) {
    if (rar < 2) return;
    const c = RARITY_COL[clamp(rar, 0, 4)];
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.25 + 0.18 * Math.sin(t * 4) + (rar >= 4 ? 0.15 : 0);
    g.drawImage(glowSprite(c), -W * 0.75, -W * 0.85 - W * 0.3, W * 1.5, W * 1.5);
    if (rar >= 4) {
      const k = (t * 0.9) % 1.6; // diagonal shine band sweeping up the blade
      g.globalAlpha = 0.8 * Math.max(0, 1 - Math.abs(k - 0.5) * 2);
      g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.lineCap = 'round';
      g.beginPath(); const y = -W * 0.05 - k * W * 0.7; g.moveTo(-W * 0.16, y + W * 0.07); g.lineTo(W * 0.16, y - W * 0.07); g.stroke();
      g.strokeStyle = '#ffe8cc'; g.lineWidth = 2.5; g.globalAlpha = 1; g.beginPath();
      for (let i = 0; i < 4; i++) {
        const s = Math.max(0, Math.sin(t * 5 + i * 1.7)) * W * 0.06, x = Math.cos(i * 2.1 + 0.5) * W * 0.34, y = -W * 0.4 + Math.sin(i * 1.3) * W * 0.35;
        g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s);
      }
      g.stroke();
    }
    g.restore();
  }

  /* ========================= OVERWORLD (region map for stage select) =========================
     The background (sea, two regions, border, road bed, decor, landmarks, labels) is rendered ONCE per world into a
     cached layer (byte-capped LRU, owTrim) and blitted 1:1 at whole device pixels. Live per frame: road dots, node marks,
     boss aura, dust, star pops, lock break, hero. Layout comes from the 'world' message (js/overworld.js layoutMsg). */
  const OWP = {   // sea, wave, shore, region A [land, alt, detail], region B [land, alt, detail], road bed, border band [colour, foam, width, dash, gap], bridge
    meadow: { sea: '#bfe9fa', wave: '#8cc9e6', shore: '#f0e2b0', a: ['#b9eb8f', '#9fdc78', '#5fae5a'], b: ['#c9bfd8', '#aea2c6', '#6f6690'], bed: '#f4e3b5', band: ['#8fd3f4', '#ffffff', 34, 16, 22], bridge: '#c08552' },
    forest: { sea: '#ddd5ef', wave: '#b9acdc', shore: '#cdb98a', a: ['#aad08f', '#92bd7e', '#4f7f55'], b: ['#9a8cbc', '#8479a8', '#51447a'], bed: '#dcc9a2', band: ['#5b8a4d', '#8ce99a', 30, 0, 17], bridge: '#8d5a2b' },
    beach: { sea: '#86d9ec', wave: '#4fb8d6', shore: '#fff0c4', a: ['#f7e6b0', '#efd58f', '#c9a45e'], b: ['#86bdb5', '#6fa8a2', '#3f7d7d'], bed: '#fff4d2', band: ['#ff9e9e', '#ffffff', 30, 14, 20], bridge: '#c08552' },
    volcano: { sea: '#efb6a0', wave: '#dc8a6b', shore: '#6a463b', a: ['#b0674f', '#9a5642', '#5a2f26'], b: ['#6b4444', '#573636', '#2f1a1a'], bed: '#d9a583', band: ['#ff922b', '#ffe066', 34, 12, 20], bridge: '#6d4c41' },
    fortress: { sea: '#c6d3dc', wave: '#9fb4c0', shore: '#98a6ad', a: ['#bccbd0', '#a6b8be', '#6a8690'], b: ['#99a2b3', '#838da1', '#4e5870'], bed: '#d6dbe0', band: ['#8d96a0', '#dee2e6', 26, 12, 12], bridge: '#d9a441' }
  };
  const OW_DECOR = {
    meadow: ['tree', 'flower', 'candy', 'rock'], forest: ['mushroom', 'pine', 'stump', 'fern'], beach: ['palm', 'shell', 'coral', 'rock'],
    volcano: ['lavarock', 'crystal', 'deadtree', 'vent'], fortress: ['gear', 'pipe', 'crate', 'lamp']
  };
  const OW_DECOR_S = { tree: 70, pine: 70, palm: 72, mushroom: 56, candy: 58, deadtree: 66, vent: 58, crystal: 60, gear: 56, pipe: 58, pillar: 60, flower: 40, shell: 36, fern: 40 };
  let owLayouts = new Map(), owLayers = new Map(), owBytes = 0, owTick = 0, owActive = 0, owNewest = 0;
  let OW_BUDGET = 40 * 1024 * 1024;   // lowered on phones (init message: lowMem)

  function owPt(ch, u) {
    const cum = ch.cum, n = cum.length;
    u = clamp(u, 0, cum[n - 1]);
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= u) lo = m; else hi = m; }
    const f = (u - cum[lo]) / ((cum[hi] - cum[lo]) || 1), p = ch.pts;
    return { x: p[2 * lo] + (p[2 * hi] - p[2 * lo]) * f, y: p[2 * lo + 1] + (p[2 * hi + 1] - p[2 * lo + 1]) * f, dx: p[2 * hi] - p[2 * lo], dy: p[2 * hi + 1] - p[2 * lo + 1] };
  }
  /** road piece i -> [u0, u1] (0..6 node i->i+1, 7 exit, 8 entry), same convention as Overworld.roadRange */
  function owRange(ch, i) { return i === 8 ? [0, ch.nodeU[0]] : i === 7 ? [ch.nodeU[7], ch.total] : [ch.nodeU[i], ch.nodeU[i + 1]]; }
  /** adds the part [u0, u1] of the road to the current path */
  function owTrace(c2, ch, u0, u1) {
    const a = owPt(ch, u0);
    c2.moveTo(a.x, a.y);
    for (let i = 0; i < ch.cum.length; i++) if (ch.cum[i] > u0 && ch.cum[i] < u1) c2.lineTo(ch.pts[2 * i], ch.pts[2 * i + 1]);
    const b = owPt(ch, u1);
    c2.lineTo(b.x, b.y);
  }
  function owInLand(circ, x, y, m) {
    for (let i = 0; i < circ.length; i++) { const c = circ[i], dx = x - c[0], dy = y - c[1], r = c[2] - m; if (dx * dx + dy * dy < r * r) return true; }
    return false;
  }

  /* ---- landmark building blocks (local coordinates: the door is (0,0), buildings rise to negative y) ---- */
  const owShadow = (x, y, w) => hatch(ell(x, y, w, 6, 14), 'rgba(43,26,74,.28)', 0.3, 4, 1.4);
  function owDecor(kind, theme, x, by, S) {   // a DECOR sprite drawn directly (not cached) at scale S, feet at (x, by)
    ctx.save(); ctx.translate(x - S / 2, by - S * 0.93); ctx.scale(S / 200, S / 200);
    const k0 = OUTLINE_K; OUTLINE_K = clamp(1 / (S / 200), 1, 2.8);
    try { (DECOR[kind] || DECOR.rock)(theme); } finally { OUTLINE_K = k0; ctx.restore(); }
  }
  function owHut(x, by, w, h, wall, roof) {
    shape(rectPts(x - w / 2, by - h, x + w / 2, by), wall, { gap: 5 });
    shape([[x - w / 2 - 7, by - h + 3], [x, by - h - h * 0.8], [x + w / 2 + 7, by - h + 3]], roof, { gap: 4 });
    shape(rectPts(x - 5, by - h * 0.6, x + 5, by), '#8d5a2b', { gap: 3 });
    blob(x + w * 0.27, by - h * 0.55, 4.5, 4.5, '#fff3bf', { gap: 3, n: 8 });
  }
  function owTower(x, by, w, h, wall, roof, o) {   // roof: null = battlements; colour = cone roof
    o = o || {};
    shape(rectPts(x - w / 2, by - h, x + w / 2, by), wall, { gap: 5 });
    if (roof) shape([[x - w / 2 - 6, by - h + 2], [x, by - h - w * (o.cone || 0.9)], [x + w / 2 + 6, by - h + 2]], roof, { gap: 4 });
    else for (let i = 0; i < 3; i++) shape(rectPts(x - w / 2 + i * w / 2.4, by - h - 11, x - w / 2 + i * w / 2.4 + w / 4, by - h), wall, { gap: 4 });
    if (o.door !== false) shape(ell(x, by, w * 0.2, w * 0.3, 10, PI, PI * 2), o.doorCol || '#2b2640', { tint: 'ff', noHatch: true });
    const wc = o.win || '#ffe066';
    for (let k = 1; k <= (o.wins || 2); k++) blob(x, by - h * (0.3 + 0.55 * k / ((o.wins || 2) + 1)) - 4, 5, 7, wc, { gap: 3, n: 8 });
  }
  function owMound(x, by, w, h, rock, mouth, glow) {
    shape(ell(x, by - 4, w, h, 22, PI, PI * 2), rock, { gap: 5 });
    shape(ell(x, by - 4, w * 0.4, h * 0.62, 14, PI, PI * 2), '#2b2640', { tint: 'ff', noHatch: true });
    if (glow) fill(ell(x, by - 4, w * 0.26, h * 0.4, 10, PI, PI * 2), glow, 1);
    line([[x - w * 0.8, by - h * 0.5], [x - w * 0.55, by - h * 0.72]], '#ffffff', 2); line([[x + w * 0.5, by - h * 0.75], [x + w * 0.7, by - h * 0.5]], '#ffffff', 2);
  }
  function owPond(x, y, rx, ry, col) { shape(ell(x, y, rx, ry, 22), col, { gap: 5, tint: '90' }); line(ell(x - rx * 0.2, y - ry * 0.1, rx * 0.4, ry * 0.3, 8, PI * 1.1, PI * 1.9), '#ffffff', 2.2); }
  function owSmoke(x, y, s) { shape(cloudPts(x, y, 14 * s, 9 * s), '#e9ecef', { gap: 8, tint: '60' }); shape(cloudPts(x + 6 * s, y - 16 * s, 10 * s, 7 * s), '#e9ecef', { gap: 8, tint: '60' }); }
  function owPlanks(x1, y1, x2, y2, w, col) {   // a short wooden walkway
    const n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 9)), nx = -(y2 - y1), ny = x2 - x1, nl = Math.hypot(nx, ny) || 1;
    for (let i = 0; i <= n; i++) { const px = lerp(x1, x2, i / n), py = lerp(y1, y2, i / n), ux = nx / nl * w / 2, uy = ny / nl * w / 2; line([[px - ux, py - uy], [px + ux, py + uy]], col, 7); line([[px - ux, py - uy], [px + ux, py + uy]], INK, 1.6); }
  }
  function owWeb(x, y, r) {
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; line([[x, y], [x + Math.cos(a) * r, y + Math.sin(a) * r]], '#f1f3f5', 2); }
    for (let k = 1; k <= 3; k++) { const pts = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * TAU, rr = r * k / 3 * (i % 2 ? 0.82 : 1); pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]); } line(pts, '#f1f3f5', 1.8); }
  }
  function owBolt(x, y, s) { shape([[x, y], [x + 6 * s, y], [x + 1 * s, y + 12 * s], [x + 8 * s, y + 12 * s], [x - 5 * s, y + 30 * s], [x - 1 * s, y + 16 * s], [x - 7 * s, y + 16 * s]], '#ffe066', { gap: 3 }); }
  function owFlag(x, by, h, col) { line([[x, by], [x, by - h]], INK, 3); shape([[x, by - h], [x + 20, by - h + 6], [x, by - h + 13]], col, { gap: 3 }); }
  function owCrate(x, by, s) { shape(rectPts(x - s / 2, by - s, x + s / 2, by), '#c08552', { gap: 4 }); line([[x - s / 2, by - s], [x + s / 2, by]], '#8d5a2b', 2.4); }
  function owGlow(x, y, r, col) { ctx.save(); const gr = ctx.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, rgba(col, 0.7)); gr.addColorStop(1, rgba(col, 0)); ctx.fillStyle = gr; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore(); }

  const OW_LM = {   // landmark painters, (theme) -> draws at the local origin
    // ---- boss lairs drawn to match the area's boss (rat king, frog king, crab king, penguin general, pharaoh cat, wasp queen)
    ratden() {   // sewer mound + a big cheese wedge
      owShadow(0, -2, 76); owMound(0, 0, 62, 44, '#a3a8b0', '#2b2640', null);
      shape([[-30, -46], [34, -46], [34, -76]], '#ffd43b', { gap: 4 }); line([[-30, -46], [34, -76]], INK, 2);
      [[10, -54, 5, 4], [24, -52, 4, 3.4], [-8, -49, 4, 3]].forEach(([x, y, rx, ry]) => blob(x, y, rx, ry, '#f59f00', { gap: 3, n: 8 }));
      shape(rectPts(-84, -26, -56, -8), '#868e96', { gap: 4 }); shape(ell(-56, -17, 5, 9, 10), '#2b2640', { tint: 'ff', noHatch: true }); blob(-60, -2, 6, 3.4, '#8ce99a', { gap: 3, n: 8 });
    },
    frogpond() {   // toxic swamp with lily pads, reeds and a golden crown
      owShadow(0, -2, 76); owPond(0, -14, 76, 26, '#69db7c');
      [[-40, -18, 14, 5], [36, -8, 12, 4.6], [6, -22, 10, 3.8]].forEach(([x, y, rx, ry]) => blob(x, y, rx, ry, '#2f9e44', { gap: 3, n: 10 }));
      [[-10, -30, 4], [14, -34, 3.2], [48, -24, 3.6]].forEach(([x, y, r]) => { fill(ell(x, y, r, r, 8), '#d8f5a2', 0.55); line(ell(x, y, r, r, 8), INK, 1.4, true); });
      for (let i = 0; i < 3; i++) { line([[-72 + i * 7, -6], [-74 + i * 7, -50 - i * 6]], '#5c940d', 3.4); blob(-74 + i * 7, -54 - i * 6, 3.4, 8, '#8d5a2b', { gap: 3, n: 8 }); }
      shape([[26, -14], [28, -34], [35, -24], [41, -38], [47, -24], [54, -34], [56, -14]], '#ffd43b', { gap: 3 });
    },
    crabcastle() {   // sand castle with two big red claws
      owShadow(0, -2, 80);
      owTower(-52, -2, 30, 58, '#f1d9a0', null, { door: false, wins: 1, win: '#74c0fc' }); owTower(52, -2, 30, 58, '#f1d9a0', null, { door: false, wins: 1, win: '#74c0fc' });
      owTower(0, -2, 66, 92, '#f6e3b4', null, { doorCol: '#2b2640', wins: 2, win: '#74c0fc' });
      [-1, 1].forEach(sg => { shape([[sg * 34, -88], [sg * 56, -112], [sg * 50, -128], [sg * 40, -116], [sg * 36, -134], [sg * 24, -118], [sg * 22, -96]], '#ff6b6b', { gap: 3 }); });
      owDecor('shell', 'beach', 70, 2, 30);
    },
    icefort() {   // snowy ice fort with a penguin flag
      owShadow(0, -2, 84);
      shape([[-84, -2], [-58, -62], [-34, -2]], '#a5d8ff', { gap: 4 }); shape([[34, -2], [60, -70], [86, -2]], '#a5d8ff', { gap: 4 });
      owTower(-34, -2, 28, 62, '#d0ebff', '#74c0fc', { door: false, wins: 1, win: '#ffe066' }); owTower(34, -2, 28, 62, '#d0ebff', '#74c0fc', { door: false, wins: 1, win: '#ffe066' });
      owTower(0, -2, 52, 88, '#e7f5ff', null, { doorCol: '#2b2640', wins: 2, win: '#74c0fc' });
      owFlag(0, -100, 34, '#1c7ed6'); blob(6, -118, 6, 8, '#2b2640', { gap: 3, n: 8, tint: 'ff' }); blob(7, -116, 3, 5, '#ffffff', { gap: 2, n: 8 });
      shape(cloudPts(-50, 2, 30, 8), '#ffffff', { gap: 8, tint: '70' }); shape(cloudPts(52, 2, 28, 7), '#ffffff', { gap: 8, tint: '70' });
    },
    pyramid() {   // sandy pyramid with cat ears on top
      owShadow(0, -2, 88);
      shape([[-74, -2], [0, -108], [74, -2]], '#ecc66f', { gap: 5 }); shape([[0, -108], [74, -2], [20, -2]], '#c99a3b', { gap: 5, tint: '80' });
      [-34, -66].forEach(y => line([[-74 * (1 + y / 108), y], [74 * (1 + y / 108), y]], 'rgba(43,26,74,.45)', 2));
      shape([[-14, -100], [-12, -128], [-2, -108]], '#ecc66f', { gap: 3 }); shape([[14, -100], [12, -128], [2, -108]], '#ecc66f', { gap: 3 });
      shape(ell(0, -2, 16, 24, 10, PI, PI * 2), '#2b2640', { tint: 'ff', noHatch: true }); fill(ell(0, -2, 8, 12, 8, PI, PI * 2), '#ffd43b', 0.9);
      owGlow(0, -112, 50, '#ffd43b'); owDecor('deadtree', 'volcano', -86, 0, 56);
    },
    hive() {   // a mechanical golden beehive with a gear and a bee
      owShadow(0, -2, 70);
      shape(ell(0, -50, 50, 58, 22), '#ffd43b', { gap: 5 });
      [-82, -62, -42, -22].forEach(y => { const w = 50 * Math.sqrt(Math.max(0, 1 - Math.pow((y + 50) / 58, 2))); line([[-w, y], [w, y]], '#c27803', 3.2); });
      shape([[-6, -108], [6, -108], [4, -98], [-4, -98]], '#8d5a2b', { gap: 3 });
      shape(ell(0, -2, 14, 20, 10, PI, PI * 2), '#2b2640', { tint: 'ff', noHatch: true });
      owDecor('gear', 'fortress', 58, -2, 44);
      blob(-62, -70, 8, 6, '#ffd43b', { gap: 3, n: 8 }); line([[-66, -75], [-62, -64]], INK, 2.4); line([[-60, -76], [-58, -65]], INK, 2.4); shape(ell(-66, -82, 7, 4, 8), '#e7f5ff', { gap: 3, tint: '90' });
    },
    // ---- meadow
    village() { owHut(-36, -4, 42, 32, '#fff1c9', '#f783ac'); owHut(30, -10, 38, 28, '#ffe8cc', '#74c0fc'); owDecor('flower', 'meadow', 62, -2, 34); owDecor('tree', 'meadow', -72, -8, 58); owFlag(4, -34, 34, '#ff6b6b'); },
    orchard() { owDecor('tree', 'meadow', -44, -2, 70); owDecor('candy', 'meadow', 0, 2, 66); owDecor('tree', 'meadow', 46, -4, 66); owDecor('flower', 'meadow', -8, 4, 34); },
    bridge() { owPond(0, -14, 70, 26, '#74c0fc'); owPlanks(-62, -14, 62, -14, 26, '#c08552'); line([[-62, -26], [62, -26]], INK, 3); line([[-62, -2], [62, -2]], INK, 3); [[-40, -22, 11], [36, -6, 9]].forEach(([x, y, r]) => blob(x, y, r, r * 0.5, '#51cf66', { gap: 3, n: 10 })); owDecor('tree', 'meadow', -78, -2, 56); },
    cave() { owMound(0, 0, 66, 52, '#aaa4b8', '#2b2640', null); blob(-30, -2, 14, 8, '#8ce99a', { gap: 3 }); blob(38, -4, 12, 7, '#8ce99a', { gap: 3 }); },
    grotto() { owMound(-4, 0, 58, 40, '#b4aecb'); crystal(-46, -2, 12, 46, '#f783ac'); crystal(48, -2, 14, 62, '#74c0fc'); crystal(66, -2, 9, 34, '#da77f2'); sparkle(-52, -64, 6, '#ffffff'); sparkle(54, -80, 5, '#ffffff'); },
    slimepool() { owPond(0, -14, 70, 24, '#69db7c'); [[-34, -22, 6], [10, -10, 5], [38, -24, 7]].forEach(([x, y, r]) => { blob(x, y, r, r, '#b2f2bb', { gap: 3, n: 10 }); }); blob(-6, -40, 24, 22, '#51cf66', { gap: 4 }); eye(-14, -42, 6, { pupil: 0.5 }); eye(2, -42, 6, { pupil: 0.5 }); smile(-6, -34, 7, 0.5); owDecor('rock', 'meadow', 72, -2, 40); },
    slimefort() {
      owShadow(0, -2, 84);
      owTower(-56, -2, 32, 78, '#7f6fa8', '#5f3dc4', { door: false, wins: 1 }); owTower(56, -2, 32, 78, '#7f6fa8', '#5f3dc4', { door: false, wins: 1 });
      owTower(0, -2, 76, 104, '#8a79b5', null, { doorCol: '#2b2640', wins: 2, win: '#8ce99a' });
      blob(0, -112, 40, 10, '#69db7c', { gap: 4 }); [[-28, -104, 7, 16], [-4, -106, 6, 22], [20, -104, 8, 14]].forEach(([x, y, rx, ry]) => blob(x, y + ry * 0.4, rx, ry * 0.5, '#69db7c', { gap: 3, n: 10 }));
      owFlag(0, -120, 34, '#5f3dc4');
    },
    // ---- forest
    mushvillage() { owDecor('mushroom', 'forest', -38, -2, 86); owDecor('mushroom', 'forest', 34, -6, 66); owDecor('mushroom', 'forest', 70, 0, 38); shape(rectPts(-44, -22, -32, -2), '#8d5a2b', { gap: 3 }); blob(-38, -50, 4, 5, '#fff3bf', { n: 8 }); },
    pinegrove() { owDecor('pine', 'forest', -42, -4, 80); owDecor('pine', 'forest', 40, -2, 76); owDecor('pine', 'forest', 0, 4, 92); shape(rectPts(66, -28, 70, -2), '#6c757d', { gap: 3 }); shape([[60, -28], [76, -28], [72, -42], [64, -42]], '#ffe066', { gap: 3 }); },
    stumpcamp() { owDecor('stump', 'forest', -34, 0, 76); shape([[26, -2], [58, -2], [42, -46]], '#f783ac', { gap: 4 }); shape([[38, -2], [46, -2], [42, -20]], '#8d5a2b', { gap: 3 }); shape([[-4, -2], [14, -2], [5, -22]], '#ff922b', { gap: 3 }); shape([[2, -2], [8, -2], [5, -12]], '#ffe066', { gap: 2, tint: 'ff' }); owDecor('fern', 'forest', 70, 0, 38); },
    ruingate() { owDecor('pillar', 'forest', -40, 0, 92); owDecor('pillar', 'forest', 40, 0, 92); shape([...ell(0, -62, 46, 22, 14, PI, PI * 2), [46, -52], [-46, -52]], '#9a94b4', { gap: 5 }); shape(ell(0, -62, 30, 14, 12, PI, PI * 2), '#2b2640', { tint: 'ff', noHatch: true }); shape(cloudPts(-10, -4, 40, 9), '#ffffff', { gap: 8, tint: '50' }); },
    cauldron() { owHut(-48, -2, 38, 30, '#e5dbff', '#845ef7'); shape(ell(30, -18, 34, 26, 20), '#495057', { gap: 5 }); blob(30, -34, 30, 8, '#8ce99a', { gap: 3, n: 14 }); [[20, -46, 4], [34, -52, 5], [42, -44, 3]].forEach(([x, y, r]) => { fill(ell(x, y, r, r, 8), '#b2f2bb', 0.4); line(ell(x, y, r, r, 8), INK, 1.4, true); }); shape([[12, -2], [48, -2], [38, -12], [22, -12]], '#ff922b', { gap: 3 }); },
    moonwell() { shape(ell(0, -14, 52, 24, 22), '#adb5bd', { gap: 5 }); shape(ell(0, -18, 40, 16, 20), '#bac8ff', { gap: 3, tint: 'a0' }); owGlow(0, -26, 54, '#e0e7ff'); shape(starPts(0, -64, 14, 6), '#ffe066', { gap: 3 }); sparkle(-34, -50, 6, '#ffffff'); sparkle(38, -44, 5, '#ffffff'); owDecor('mushroom', 'forest', -66, 0, 40); },
    witchtower() {
      owShadow(0, -2, 60);
      shape(rectPts(-30, -118, 30, -2), '#7950f2', { gap: 5 });
      shape([[-40, -112], [0, -190], [40, -112]], '#5f3dc4', { gap: 4 }); shape(starPts(0, -196, 11, 5), '#ffe066', { gap: 3 });
      shape(ell(0, -2, 13, 20, 10, PI, PI * 2), '#2b2640', { tint: 'ff', noHatch: true });
      [[-2, -96], [0, -62]].forEach(([x, y]) => blob(x, y, 6, 9, '#ffe066', { gap: 3, n: 8 }));
      shape([[14, -122], [24, -138], [28, -122]], '#2b2640', { tint: 'ff', noHatch: true }); blob(22, -118, 9, 7, '#2b2640', { tint: 'ff', noHatch: true });
    },
    // ---- beach
    dock() { owPond(8, -8, 74, 22, '#4dabf7'); owPlanks(-70, -26, 36, -26, 18, '#c08552'); owHut(-52, -30, 34, 26, '#fff1c9', '#ff8787'); shape([[26, -10], [66, -10], [58, 0], [34, 0]], '#e8590c', { gap: 4 }); line([[46, -10], [46, -38]], INK, 2.6); shape([[46, -38], [60, -16], [46, -16]], '#ffffff', { gap: 3 }); },
    palmcove() { owDecor('palm', 'beach', -40, 0, 92); owDecor('palm', 'beach', 40, -4, 82); owDecor('shell', 'beach', 6, 2, 34); line([[-26, -34], [28, -30]], '#f783ac', 4); },
    lighthouse() {
      owShadow(0, -2, 52); shape([[-24, -2], [24, -2], [15, -112], [-15, -112]], '#ffffff', { gap: 5 });
      [[-2, -36], [-36, -70], [-70, -104]].forEach(([a, b, c]) => shape([[-24 + (-a - 2) * 0.1, a], [24 - (-a - 2) * 0.1, a], [24 - (-b - 2) * 0.1, b], [-24 + (-b - 2) * 0.1, b]], '#ff6b6b', { gap: 5, opaque: false }));
      shape(rectPts(-20, -126, 20, -112), '#495057', { gap: 4 }); shape(rectPts(-14, -146, 14, -126), '#ffe066', { gap: 3 }); shape([[-20, -146], [0, -162], [20, -146]], '#ff6b6b', { gap: 4 }); owGlow(0, -136, 60, '#fff3bf');
      owDecor('rock', 'beach', -48, 0, 44);
    },
    seacave() { owMound(0, 0, 66, 50, '#8a9bb3'); shape(cloudPts(-40, 2, 30, 8), '#ffffff', { gap: 8, tint: '70' }); shape(cloudPts(42, 2, 26, 7), '#ffffff', { gap: 8, tint: '70' }); owDecor('shell', 'beach', 70, 2, 30); },
    coralgarden() { owDecor('coral', 'beach', -42, 0, 74); owDecor('coral', 'beach', 6, 4, 86); owDecor('coral', 'beach', 52, -2, 66); owDecor('shell', 'beach', -76, 2, 28); },
    sunkentreasure() { owPond(0, -12, 72, 26, '#4dabf7'); ctx.save(); ctx.translate(-26, -10); ctx.scale(0.42, 0.42); ctx.translate(-100, -186); drawChest(false, false); ctx.restore(); line([[34, -48], [34, -14]], INK, 4); line(ell(34, -52, 8, 6, 10, PI, 2 * PI), INK, 3.4); line([[22, -22], [46, -22]], INK, 3.4); [[-4, -46, 4], [10, -58, 5], [-20, -62, 3]].forEach(([x, y, r]) => line(ell(x, y, r, r, 8), '#ffffff', 1.8, true)); },
    // ---- volcano
    lavavillage() { owHut(-40, -4, 44, 32, '#d9b382', '#c92a2a'); owHut(34, -8, 38, 28, '#cfa97b', '#e8590c'); owSmoke(-32, -52, 1); owDecor('lavarock', 'volcano', 72, -2, 44); },
    hotspring() { owPond(-6, -16, 68, 26, '#3bc9db'); owPond(46, -6, 28, 12, '#66d9e8'); owSmoke(-26, -50, 1.1); owSmoke(30, -40, 0.9); owDecor('lavarock', 'volcano', -74, -2, 46); },
    rockbridge() { owPond(0, -14, 72, 26, '#ff922b'); blob(0, -14, 40, 12, '#ffe066', { gap: 3, opaque: false }); shape([[-70, -22], [-30, -44], [30, -44], [70, -22], [70, -10], [30, -30], [-30, -30], [-70, -10]], '#8d6e63', { gap: 4 }); owDecor('vent', 'volcano', 74, -2, 46); },
    stormlair() {
      owShadow(0, -2, 70); shape([[-60, -2], [-34, -64], [-8, -80], [24, -60], [60, -2]], '#6d4c41', { gap: 4 });
      shape(ell(0, -118, 62, 26, 22), '#495057', { gap: 4 }); shape(ell(-40, -104, 30, 18, 14), '#343a40', { gap: 4 }); shape(ell(40, -108, 28, 17, 14), '#343a40', { gap: 4 });
      owBolt(-14, -96, 1.4); owBolt(26, -94, 1.1); owGlow(0, -96, 56, '#ffe066');
    },
    lavacave() { owMound(0, 0, 66, 52, '#7b4a3d', '#2b2640', '#ff922b'); line([[-40, -4], [-34, -20], [-44, -32]], '#ff922b', 3.4); line([[44, -6], [38, -24]], '#ffa94d', 3); owGlow(0, -16, 50, '#ff922b'); },
    crystalmine() { owDecor('crystal', 'volcano', -30, 0, 92); owMound(38, 0, 36, 30, '#8d6e63'); shape(rectPts(14, -32, 20, -2), '#8d5a2b', { gap: 3 }); shape(rectPts(56, -32, 62, -2), '#8d5a2b', { gap: 3 }); shape(rectPts(12, -38, 64, -30), '#8d5a2b', { gap: 3 }); },
    forge() { shape(rectPts(-44, -50, 22, -2), '#8d6e63', { gap: 5 }); shape([[-52, -50], [-11, -78], [30, -50]], '#c92a2a', { gap: 4 }); shape(rectPts(-6, -96, 8, -64), '#6c757d', { gap: 3 }); owSmoke(2, -108, 1); shape(ell(-11, -2, 15, 22, 10, PI, PI * 2), '#ff922b', { tint: 'ff' }); shape([[34, -2], [64, -2], [58, -14], [40, -14]], '#495057', { gap: 3 }); shape(rectPts(44, -22, 56, -14), '#495057', { gap: 3 }); },
    // ---- fortress
    gatehouse() { owTower(-52, -2, 32, 66, '#adb5bd', null, { door: false }); owTower(52, -2, 32, 66, '#adb5bd', null, { door: false }); shape(rectPts(-40, -52, 40, -2), '#9aa7ad', { gap: 5 }); shape(ell(0, -2, 22, 34, 14, PI, PI * 2), '#2b2640', { tint: 'ff', noHatch: true }); for (let x = -16; x <= 16; x += 8) line([[x, -34], [x, -4]], '#6c757d', 2); owFlag(-52, -78, 28, '#f03e3e'); },
    workshop() { owDecor('gear', 'fortress', -36, 0, 78); owDecor('gear', 'fortress', 22, -6, 56); shape(rectPts(40, -36, 78, -2), '#adb5bd', { gap: 5 }); shape([[34, -36], [59, -52], [84, -36]], '#d9a441', { gap: 4 }); },
    pipeyard() { owDecor('pipe', 'fortress', -40, 0, 84); owDecor('pipe', 'fortress', 8, -4, 70); owCrate(48, -2, 26); owCrate(70, 0, 22); },
    labdoor() { shape(ell(0, -2, 62, 46, 22, PI, PI * 2), '#9aa7ad', { gap: 5 }); shape(rectPts(-18, -34, 18, -2), '#495057', { gap: 4 }); for (let y = -30; y < -4; y += 8) line([[-16, y], [16, y]], '#868e96', 2); owDecor('lamp', 'fortress', 48, 0, 56); blob(-36, -40, 6, 6, '#51cf66', { gap: 3, n: 8 }); },
    generator() { shape(rectPts(-30, -26, 30, -2), '#868e96', { gap: 4 }); line([[0, -26], [0, -76]], INK, 7); line([[0, -26], [0, -76]], '#d9a441', 4); blob(0, -86, 18, 18, '#e5dbff', { gap: 3 }); owGlow(0, -86, 52, '#74c0fc'); line([[-14, -96], [-6, -82], [-14, -78], [-2, -70]], '#74c0fc', 2.6); line([[12, -98], [4, -84], [14, -80]], '#ffe066', 2.6); owCrate(54, -2, 22); },
    conveyor() { shape(rectPts(-62, -22, 62, -4), '#495057', { gap: 4 }); for (let x = -54; x <= 54; x += 18) blob(x, -13, 6, 6, '#adb5bd', { gap: 3, n: 8 }); owCrate(-30, -22, 24); owCrate(20, -22, 20); owDecor('gear', 'fortress', 0, -40, 40); },
    labtower() {
      owShadow(0, -2, 66); owTower(0, -2, 64, 104, '#7c8aa5', null, { wins: 3, win: '#74c0fc', doorCol: '#2b2640' });
      owDecor('gear', 'fortress', 0, -102, 60); line([[0, -134], [0, -168]], INK, 4); blob(0, -172, 6, 6, '#ff6b6b', { gap: 3, n: 8 }); owGlow(0, -172, 30, '#ff6b6b'); owSmoke(30, -120, 0.9);
    }
  };

  function drawOwBackground(L) {
    const P = OWP[L.theme] || OWP.meadow, ch = L.chain, N = L.nodes, sd = strHash('ow' + L.w), rnd = mulberry(sd | 1);
    seed = 1 + (sd % 100000) * 7;
    const uB = (ch.nodeU[3] + ch.nodeU[4]) / 2, bp = owPt(ch, uB);
    const bxOf = y => bp.x + 24 * Math.sin((y - bp.y) / 65);
    const road = () => { ctx.beginPath(); for (let i = 0; i < ch.cum.length; i++) { if (i) ctx.lineTo(ch.pts[2 * i], ch.pts[2 * i + 1]); else ctx.moveTo(ch.pts[0], ch.pts[1]); } };
    ctx.fillStyle = P.sea; ctx.fillRect(0, 0, LW, LH);
    // land = union of circles around the nodes and along the road, per region
    const cA = [], cB = [];
    for (let i = 0; i < ch.cum.length; i += 7) ((ch.cum[i] < uB) ? cA : cB).push([ch.pts[2 * i], ch.pts[2 * i + 1], 50 + rnd() * 16]);
    N.forEach((n, i) => (i < 4 ? cA : cB).push([n.x, n.y - 26, 98 + rnd() * 24]));
    for (let k = 0; k < 26; k++) { const i = k % 8, n = N[i], an = rnd() * TAU, d = 70 + rnd() * 80; (i < 4 ? cA : cB).push([n.x + Math.cos(an) * d, n.y - 24 + Math.sin(an) * d * 0.8, 62 + rnd() * 36]); }
    const side = isA => { ctx.beginPath(); ctx.moveTo(isA ? -30 : LW + 30, -30); for (let y = -30; y <= LH + 30; y += 15) ctx.lineTo(bxOf(y), y); ctx.lineTo(isA ? -30 : LW + 30, LH + 30); ctx.closePath(); };
    // sea waves
    ctx.strokeStyle = P.wave; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.beginPath();
    for (let i = 0, n = 0; i < 400 && n < 70; i++) {
      const x = rnd() * LW, y = rnd() * LH;
      if (owInLand(cA, x, y, -34) || owInLand(cB, x, y, -34)) continue;
      n++; ctx.moveTo(x - 14, y); ctx.quadraticCurveTo(x - 7, y - 6, x, y); ctx.quadraticCurveTo(x + 7, y + 6, x + 14, y);
    }
    ctx.stroke();
    [[cA, P.a, true], [cB, P.b, false]].forEach(([circ, col, isA]) => {
      const path = () => { ctx.beginPath(); circ.forEach(c => { ctx.moveTo(c[0] + c[2], c[1]); ctx.arc(c[0], c[1], c[2], 0, TAU); }); };
      ctx.save(); side(isA); ctx.clip();
      ctx.lineJoin = 'round';
      path(); ctx.strokeStyle = INK; ctx.lineWidth = 2 * 17; ctx.stroke();
      path(); ctx.strokeStyle = P.shore; ctx.lineWidth = 2 * 14; ctx.stroke();
      path(); ctx.fillStyle = col[0]; ctx.fill();
      ctx.save(); path(); ctx.clip();
      ctx.fillStyle = rgba(col[1], 0.55);   // soft patches
      for (let k = 0; k < 12; k++) { const c = circ[Math.floor(rnd() * circ.length)]; ctx.beginPath(); ctx.ellipse(c[0] + (rnd() - 0.5) * 60, c[1] + (rnd() - 0.5) * 60, 28 + rnd() * 40, 14 + rnd() * 22, rnd() * 3, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = rgba(col[1], 0.7); ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath();   // crayon hatching
      for (let d = -700; d < 1500; d += 15) { const x0 = d + J(3), x1 = d - 620 + J(3); ctx.moveTo(x0, -10); ctx.quadraticCurveTo((x0 + x1) / 2 + J(8), 300 + J(8), x1, 610); }
      ctx.stroke();
      ctx.strokeStyle = col[2]; ctx.lineWidth = 2.4; ctx.beginPath();   // tufts
      for (let i = 0, n = 0; i < 500 && n < 80; i++) { const x = rnd() * LW, y = rnd() * LH; if (owInLand(circ, x, y, 18)) { n++; tuft(x, y); } }
      ctx.stroke();
      ctx.restore();
      ctx.restore();
    });
    // border band between the two regions (river / hedge / reef / lava / wall)
    const bd = P.band, bandPath = () => { ctx.beginPath(); for (let y = -30; y <= LH + 30; y += 15) { if (y === -30) ctx.moveTo(bxOf(y), y); else ctx.lineTo(bxOf(y), y); } };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    bandPath(); ctx.strokeStyle = INK; ctx.lineWidth = bd[2] + 6; ctx.stroke();
    bandPath(); ctx.strokeStyle = bd[0]; ctx.lineWidth = bd[2]; ctx.stroke();
    if (bd[3]) { bandPath(); ctx.setLineDash([bd[3], bd[4]]); ctx.strokeStyle = bd[1]; ctx.lineWidth = 4; ctx.stroke(); ctx.setLineDash([]); }
    else { bandPath(); ctx.setLineDash([0, bd[4]]); ctx.strokeStyle = bd[1]; ctx.lineWidth = bd[2] * 0.55; ctx.stroke(); ctx.setLineDash([]); }
    // road bed (the whole road; the live layer paints the unlocked part with bright dots)
    road(); ctx.strokeStyle = 'rgba(43,26,74,.55)'; ctx.lineWidth = 27; ctx.stroke();
    road(); ctx.strokeStyle = P.bed; ctx.lineWidth = 22; ctx.stroke();
    road(); ctx.setLineDash([0, 15]); ctx.strokeStyle = 'rgba(90,70,60,.30)'; ctx.lineWidth = 5; ctx.stroke(); ctx.setLineDash([]);
    // bridge / gate over the border
    const q = owPt(ch, uB), q2 = owPt(ch, uB + 6), ang = Math.atan2(q2.y - q.y, q2.x - q.x), hw = bd[2] / 2 + 16;
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(ang);
    shape(rectPts(-hw, -17, hw, 17), P.bridge, { gap: 4 });
    for (let x = -hw + 8; x < hw; x += 9) line([[x, -16], [x, 16]], 'rgba(43,26,74,.55)', 1.6);
    line([[-hw, -19], [hw, -19]], INK, 3.4); line([[-hw, 19], [hw, 19]], INK, 3.4);
    [-hw, hw].forEach(x => { dot(x, -19, 4.5); dot(x, 19, 4.5); });
    ctx.restore();
    // decor (region A outdoors; region B adds dungeon pieces), kept off the road and the landmarks
    const roadD = (x, y) => { let m = 1e9; for (let i = 0; i < ch.cum.length; i += 3) { const dx = x - ch.pts[2 * i], dy = y - ch.pts[2 * i + 1]; const d2 = dx * dx + dy * dy; if (d2 < m) m = d2; } return Math.sqrt(m); };
    const placed = [], kindsA = OW_DECOR[L.theme] || OW_DECOR.meadow, kindsB = kindsA.concat(['pillar', 'torch', 'bones', 'rock']);
    for (let i = 0, nA = 0, nB = 0; i < 900 && (nA < 15 || nB < 15); i++) {
      const isA = nA < 15 && (nB >= 15 || i % 2 === 0), x = 36 + rnd() * 888, y = 100 + rnd() * 480, bxv = bxOf(y);
      if (isA ? (x > bxv - 38 || !owInLand(cA, x, y, 20)) : (x < bxv + 38 || !owInLand(cB, x, y, 20))) continue;
      if (y > 560 || N.some(n => Math.abs(x - n.x) < 80 && y > n.y - 130 && y < n.y + 80)) continue;
      if (placed.some(p => Math.hypot(p.x - x, (p.y - y) * 1.3) < 62) || roadD(x, y) < 44) continue;
      const kinds = isA ? kindsA : kindsB, kind = kinds[Math.floor(rnd() * kinds.length)];
      placed.push({ x, y, kind }); if (isA) nA++; else nB++;
    }
    placed.sort((a, b) => a.y - b.y);
    placed.forEach(p => { const S = OW_DECOR_S[p.kind] || 50; owShadow(p.x, p.y, S * 0.3); owDecor(p.kind, L.theme, p.x, p.y, S); });
    // landmarks
    const order = N.map((n, i) => i).sort((a, b) => N[a].y - N[b].y);
    order.forEach(i => {
      const n = N[i], fn = OW_LM[n.kind];
      ctx.save(); ctx.translate(n.x, n.y);
      owShadow(0, -2, 62);
      try { if (fn) fn(); } catch (e) { console.error('landmark ' + n.kind + ': ' + (e && e.message)); }
      ctx.restore();
    });
    // signpost at the exit (the name labels are separate small sprites drawn over the live road, see owMakeLabel)
    if (L.w < 5) {
      let ei = 0;
      for (let i = 0; i < ch.cum.length; i++) if (ch.cum[i] >= ch.nodeU[7] && ch.pts[2 * i] >= 916) { ei = i; break; }
      const ex = ei ? { x: ch.pts[2 * ei], y: ch.pts[2 * ei + 1] } : owPt(ch, ch.nodeU[7] + (ch.total - ch.nodeU[7]) * 0.5);
      line([[ex.x, ex.y - 8], [ex.x, ex.y - 52]], INK, 4);
      shape([[ex.x - 34, ex.y - 84], [ex.x + 26, ex.y - 84], [ex.x + 40, ex.y - 70], [ex.x + 26, ex.y - 56], [ex.x - 34, ex.y - 56]], '#ffe8a3', { gap: 4 });
      ctx.font = 'bold 15px ' + FONT; ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('Level ' + (L.w + 1), ex.x - 2, ex.y - 70);
    }
    if (L.regions) {   // region ribbons
      ctx.font = 'bold 14px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      [[L.regions[0], (N[0].x + N[3].x) / 2], [L.regions[1], (N[4].x + N[7].x) / 2]].forEach(([txt, x]) => {
        const tw = ctx.measureText(txt).width + 26;
        ctx.fillStyle = '#ffd43b'; ctx.strokeStyle = INK; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(x - tw / 2, 66); ctx.lineTo(x + tw / 2, 66); ctx.lineTo(x + tw / 2 + 10, 78); ctx.lineTo(x + tw / 2, 90); ctx.lineTo(x - tw / 2, 90); ctx.lineTo(x - tw / 2 - 10, 78); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = INK; ctx.fillText(txt, x, 78.5);
      });
    }
  }

  /** area name tag ("1-3 Cầu Bánh Quy") as a small sprite: drawn over the live road so the dots never cross the text */
  function owMakeLabel(w, n, k) {
    const txt = w + '-' + (k + 1) + ' ' + n.name;
    if (!inkMeasure) inkMeasure = new OffscreenCanvas(8, 8).getContext('2d');
    inkMeasure.font = 'bold 15px ' + FONT;
    const tw = Math.ceil(inkMeasure.measureText(txt).width + 14), W2 = tw + 6, H2 = 28;
    const c = new OffscreenCanvas(Math.max(1, Math.round(W2 * sc)), Math.max(1, Math.round(H2 * sc))), x = c.getContext('2d', { willReadFrequently: true });
    x.scale(c.width / W2, c.height / H2);
    x.font = 'bold 15px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
    x.fillStyle = 'rgba(255,250,240,.94)'; x.strokeStyle = INK; x.lineWidth = 2.4;
    x.beginPath(); if (x.roundRect) x.roundRect(3, 3, tw, 22, 8); else x.rect(3, 3, tw, 22); x.fill(); x.stroke();
    x.fillStyle = INK; x.fillText(txt, W2 / 2, 14.5);
    return { c, w: W2, h: H2 };
  }
  /** The world's cached background, or null while its build job is queued (async mode). */
  function owLayerPeek(L) {
    const e = owLayers.get(L.w);
    if (!e && ASYNC) { addJob('ow|' + L.w, () => owLayer(L), true); return null; }
    return owLayer(L);
  }
  function owLayer(L) {
    let e = owLayers.get(L.w);
    if (!e) {
      const c = renderLayer(() => drawOwBackground(L), 0.5);
      e = { c, bytes: c.width * c.height * 4, used: 0, labels: L.nodes.map((n, k) => owMakeLabel(L.w, n, k)) };
      e.labels.forEach(l => { e.bytes += l.c.width * l.c.height * 4; });
      owLayers.set(L.w, e); owBytes += e.bytes; owNewest = L.w;
    }
    e.used = ++owTick;
    owTrim();
    return e.c;
  }
  /** LRU by bytes: least recently used world layers go first; the world being shown and the one just built are never dropped */
  function owTrim() {
    while (owBytes > OW_BUDGET && owLayers.size > 1) {
      let key = 0, best = 1e18;
      owLayers.forEach((e, k) => { if (k !== owActive && k !== owNewest && e.used < best) { best = e.used; key = k; } });
      if (!key) return;
      owBytes -= owLayers.get(key).bytes; owLayers.delete(key);
    }
  }

  /* ---- live overworld pieces ---- */
  function owLockSprite() { return propSprite('owLock', 40, () => { line(ell(100, 82, 28, 36, 12, PI, PI * 2), INK, 9); line(ell(100, 82, 28, 36, 12, PI, PI * 2), '#ced4da', 5); shape(rectPts(60, 80, 140, 150), '#fcc419', { gap: 5 }); dot(100, 108, 7); line([[100, 112], [100, 130]], INK, 5); }); }
  function owStarSprite(on) { return propSprite(on ? 'owStarOn' : 'owStarOff', 26, () => { const p = starPts(100, 106, 88, 38); shape(p, on ? '#ffd43b' : '#dee2e6', { gap: on ? 4 : 5, tint: on ? 'ff' : '60' }); }); }
  function owStarAt(x, y, on, s, a) {
    const spr = owStarSprite(on), S = 26 * s;
    g.save(); if (a !== undefined) g.globalAlpha = a; g.drawImage(spr.v[0][0], x - S / 2, y - S / 2, S, S); g.restore();
  }
  function owDrawRoads(L, o, t) {
    const ch = L.chain;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash([0, 14]);
    g.beginPath();
    let tip = null;
    for (let i = 0; i < 9; i++) {
      const p = o.roads[i] || 0;
      if (p <= 0) continue;
      const r = owRange(ch, i), u1 = r[0] + (r[1] - r[0]) * Math.min(1, p);
      owTrace(g, ch, r[0], u1);
      if (p < 1) tip = owPt(ch, u1);
    }
    g.strokeStyle = '#a0522d'; g.lineWidth = 7.5; g.stroke();
    g.strokeStyle = '#ffe8a3'; g.lineWidth = 3.4; g.stroke();
    g.restore();
    if (tip) {   // the crayon tip that draws the road
      const k = 1 + 0.2 * Math.sin(t * 20);
      g.save(); g.translate(tip.x, tip.y); g.scale(k, k);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(-5, -20); g.lineTo(5, -20); g.closePath(); g.fillStyle = '#ff6b6b'; g.fill(); g.lineWidth = 2.4; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke();
      g.fillStyle = '#ffd43b'; g.fillRect(-5, -34, 10, 14); g.strokeRect(-5, -34, 10, 14);
      g.restore();
      g.save(); g.strokeStyle = '#fff3bf'; g.lineWidth = 2.6; g.lineCap = 'round'; g.beginPath();
      for (let i = 0; i < 4; i++) { const a = t * 6 + i * 1.6, rr = 12 + 6 * Math.sin(t * 9 + i); g.moveTo(tip.x + Math.cos(a) * rr, tip.y + Math.sin(a) * rr * 0.6 - 4); g.lineTo(tip.x + Math.cos(a) * (rr + 5), tip.y + Math.sin(a) * (rr + 5) * 0.6 - 4); }
      g.stroke(); g.restore();
    }
  }
  function owBreakFx(x, y, a) {   // lock cracks, shakes, bursts into shards + stars
    if (a < 0.42) { const spr = owLockSprite(), S = 40, sh = Math.sin(a * 90) * 3 * (a / 0.42); g.drawImage(spr.v[0][0], x - S / 2 + sh, y - S / 2, S, S); return; }
    const k = (a - 0.42) / 0.58;
    g.save(); g.globalAlpha = clamp(1.4 - k * 1.4, 0, 1);
    for (let i = 0; i < 7; i++) {
      const ang = i / 7 * TAU + 0.4, d = 8 + 40 * k, px = x + Math.cos(ang) * d, py = y + Math.sin(ang) * d * 0.8 + 30 * k * k;
      g.save(); g.translate(px, py); g.rotate(ang + k * 5); g.fillStyle = i % 2 ? '#fcc419' : '#ced4da'; g.fillRect(-6, -4, 12, 8); g.lineWidth = 2; g.strokeStyle = INK; g.strokeRect(-6, -4, 12, 8); g.restore();
    }
    g.restore();
    starBurst(x, y - 6, 34, 6, k, ['#ffd43b', '#ffffff', '#ff8787'], 0.3);
  }
  function owNodes(L, o, t) {
    const lock = owLockSprite();
    for (let i = 0; i < 8; i++) {
      const n = L.nodes[i], s = o.nodes[i];
      if (!s) continue;
      if (s.state === 'next') {
        const k = 0.5 + 0.5 * Math.sin(t * 4);
        g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.35 + 0.25 * k; g.drawImage(glowSprite('#ffd43b'), n.x - 54, n.y - 40, 108, 66); g.restore();
        g.save(); g.strokeStyle = '#ffd43b'; g.lineWidth = 5; g.beginPath(); g.ellipse(n.x, n.y + 2, 30 + 5 * k, 11 + 2 * k, 0, 0, TAU); g.stroke();
        g.strokeStyle = INK; g.lineWidth = 1.8; g.beginPath(); g.ellipse(n.x, n.y + 2, 36 + 5 * k, 14 + 2 * k, 0, 0, TAU); g.stroke(); g.restore();
      }
      if (s.boss && (s.state === 'open' || s.state === 'next')) {
        drawAura(n.x, n.y - 34, 52, L.theme, t, 0.5);
        const S = 62, spr = bossSprite(s.boss, S), ph = phaseOf(s.boss), im = idleMotion(spr, t, ph, S, 0.03);
        drawChar(spr, n.x + 58, n.y + 4, S, { vi: boilIdx(t), blink: blinkAt(t, ph), sx: im.sx, sy: im.sy, dy: spr.float ? im.dy : -2 * Math.abs(Math.sin(t * 3 + ph)), flip: -1 });
      }
      if (s.state === 'locked') {
        const wob = Math.sin(t * 2 + i) * 1.5;
        g.save(); g.fillStyle = 'rgba(255,250,240,.5)'; g.beginPath(); g.ellipse(n.x, n.y - 36, 26, 24, 0, 0, TAU); g.fill(); g.restore();
        g.drawImage(lock.v[0][0], n.x - 20 + wob, n.y - 56, 40, 40);
      } else if (s.state === 'cleared' || s.stars > 0) {
        for (let j = 0; j < 3; j++) owStarAt(n.x + (j - 1) * 25, n.y + 49 - (j === 1 ? 3 : 0), j < s.stars, 1);
      }
    }
    if (o.exitLocked && L.w < 5) {
      const p = owPt(L.chain, L.chain.nodeU[7] + (L.chain.total - L.chain.nodeU[7]) * 0.22);
      g.drawImage(lock.v[0][0], p.x - 20, p.y - 40, 40, 40);
    }
    if (o.brk) {
      const b = o.brk, p = b.node >= 0 ? { x: L.nodes[b.node].x, y: L.nodes[b.node].y - 36 } : (() => { const e = owPt(L.chain, L.chain.nodeU[7] + (L.chain.total - L.chain.nodeU[7]) * 0.22); return { x: e.x, y: e.y - 20 }; })();
      owBreakFx(p.x, p.y, b.a);
    }
  }
  function owPops(L, o) {
    (o.pops || []).forEach(pp => {
      const n = L.nodes[pp.node];
      for (let j = 0; j < pp.n; j++) {
        const a = pp.a - j * 0.14;
        if (a < 0) continue;
        const k = clamp(a / 0.5, 0, 1), tx = n.x + (j - 1) * 25, ty = n.y + 49 - (j === 1 ? 3 : 0);
        const x = lerp(n.x, tx, smooth(k)), y = lerp(n.y - 70, ty, smooth(k)) - 70 * Math.sin(k * PI), sz = k < 1 ? 1.3 + 0.7 * Math.sin(k * PI) : 1 + 0.5 * Math.max(0, 1 - (a - 0.5) / 0.2);
        owStarAt(x, y, true, sz);
        if (a > 0.5 && a < 0.9) starBurst(tx, ty, 26, 5, (a - 0.5) / 0.4, ['#ffd43b', '#ffffff'], j);
      }
    });
  }
  function owDust(o) {
    (o.dust || []).forEach(d => {
      const k = clamp(d.a / 0.55, 0, 1);
      g.save(); g.globalAlpha = (1 - k) * 0.9; g.fillStyle = '#fff6dc'; g.strokeStyle = 'rgba(43,26,74,.6)'; g.lineWidth = 1.6;
      [[-5, 0, 4], [3, -3, 5], [8, 1, 3.4]].forEach(([dx, dy, r]) => { const rr = (r + 7 * k) * 0.9; g.beginPath(); g.arc(d.x + dx * (1 + k), d.y + dy - k * 9, rr, 0, TAU); g.fill(); g.stroke(); });
      g.restore();
    });
  }
  function owHero(h, t) {
    const S = 80, spr = heroSprite(h.hero, S), ph = t * 12.5, lift = h.moving ? Math.abs(Math.sin(ph)) : 0, sq = h.moving ? Math.pow(1 - lift, 3) : 0;
    const idle = Math.sin(t * 3), fl = spr.float ? Math.sin(t * 2) * 5 * S / 200 - 4 : 0, fq = spr.float ? 0 : 1;
    const pop = clamp(h.pop === undefined ? 1 : h.pop, 0, 1), ps = pop < 1 ? 1 + 0.25 * Math.sin(pop * PI) - (1 - pop) * 0.6 : 1;
    g.save(); g.fillStyle = 'rgba(43,26,74,.28)'; g.beginPath(); g.ellipse(h.x, h.y + 3, (22 - lift * 5) * ps, (7 - lift * 2) * ps, 0, 0, TAU); g.fill(); g.restore();
    drawChar(spr, h.x, h.y + 5, S, {
      vi: boilIdx(t), blink: blinkAt(t, 0), flip: h.dir < 0 ? -1 : 1, alpha: Math.min(1, pop * 2.2),
      dy: -lift * 11 + fl - (1 - pop) * 26, rot: h.moving ? Math.sin(ph) * 0.07 : 0,
      sx: ps * (h.moving ? 1 + 0.12 * sq - 0.05 * lift : 1 + fq * 0.02 * idle), sy: ps * (h.moving ? 1 - 0.14 * sq + 0.08 * lift : 1 - fq * 0.02 * idle)
    });
  }
  function drawOverworld(o, t) {
    const L = owLayouts.get(o.world);
    if (!L) { g.fillStyle = PAPER; g.fillRect(0, 0, LW, LH); return; }
    owActive = L.w;
    const lay = owLayerPeek(L);
    if (!lay) { g.fillStyle = PAPER; g.fillRect(0, 0, LW, LH); return; }   // background still queued
    blitLayer(lay, 0, 0);
    owDrawRoads(L, o, t);
    owLayers.get(L.w).labels.forEach((l, k) => { g.drawImage(l.c, L.nodes[k].x - l.w / 2, L.nodes[k].y + 10, l.w, l.h); });
    owNodes(L, o, t);
    owDust(o);
    owPops(L, o);
    if (o.hero) owHero(o.hero, t);
    if (o.fade > 0.003) { g.fillStyle = 'rgba(255,250,240,' + Math.min(1, o.fade) + ')'; g.fillRect(0, 0, LW, LH); }
  }

  /* ========================= INTRO CUTSCENE (scene mode 'intro', js/intro.js) =========================
     scene = { mode:'intro', t: seconds since the beat started, intro: { beat 0..7, star: hero code | null, cast: [4 hero codes] } }.
     Pure function of (beat, t): stop-motion = poses held for 1/8..1/10 s (smf), boil from the cached sprites (3 seeds), cut-out wobble (hz).
     Backgrounds are pre-rendered per name ('day', 'night', ...) as 1120 px wide layers (960 + pan room) and blitted 1:1 at whole device pixels;
     only the characters, digits and a few strokes are drawn live. Layers and sprites come from the idle job queue (tag 'intro'). */
  const IN_W = 1120, IN_PANMAX = 150;
  const IN_BG = ['day', 'night', 'night', 'nightDim', 'chaos', 'hall', 'road', 'title'];   // background layer of each beat
  const IN_FILL = { day: '#cfe8ff', night: '#3a2c6e', chaos: '#6a2a7a', hall: '#e8c9a0', road: '#ffd8a8', title: '#ffe066', nightDim: '#3a2c6e', lab: '#1d1638', kingdom: '#cfe8ff', kingdomGrey: '#9aa3b5' };
  const IN_HERO_S = 150, IN_BOSS_S = 150, IN_CU_S = 230, IN_MOB_S = 92;
  const IN_LORDS = ['V01', 'V10', 'V46', 'V40', 'V50'];          // the 5 main bosses = the holders of the 5 Ngọc Số shards
  const IN_MOBS = ['V08', 'V22', 'V21', 'V05', 'V26', 'V28'];
  const IN_ORB = ['#ff6fb5', '#51cf66', '#22d3ee', '#ff5a1f', '#19e6c8'];
  const IN_DIG = ['#ff8787', '#ffd43b', '#69db7c', '#74c0fc', '#b197fc', '#ffa94d'];
  const IN_GEM = { x: 500, y: 128, r: 58 };   // the Ngọc Số: a pentagon gem made of 5 numbered shards (colours IN_ORB)
  let inLayers = new Map(), inBytes = 0, inTick = 0, IN_BUDGET = 48 * 1024 * 1024, inCur = '';   // inCur: the layer of the beat on screen, never evicted
  const smf = (t, fps) => Math.floor(t * fps + 1e-6) / fps;                              // hold each pose for 1/fps s
  const hz = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };   // deterministic noise 0..1
  const hopAt = (q, ph, rate, h) => { const p = (((q * rate + ph) % 1) + 1) % 1; return p < 0.4 ? Math.sin(p / 0.4 * PI) * h : 0; };
  const inPop = (bt, t0) => { const u = (bt - t0) / 0.5; return u <= 0 ? 0 : u >= 1 ? 1 : [0.35, 0.8, 1.15, 1.05, 1][Math.floor(u * 5)]; };   // 5-frame stop-motion pop-in

  /* ---- backgrounds (layer coordinates, IN_W x 600) ---- */
  function inSky(c0, c1, y1) { const gr = ctx.createLinearGradient(0, 0, 0, y1 || LH); gr.addColorStop(0, c0); gr.addColorStop(1, c1); ctx.fillStyle = gr; ctx.fillRect(0, 0, IN_W, LH); }
  function inHills(col, y, amp, rnd, n, o) {
    const pts = [[-20, LH + 10]];
    for (let i = 0; i <= n; i++) pts.push([-20 + i * (IN_W + 40) / n, y - amp * (0.3 + 0.7 * Math.pow(Math.sin(i * 1.3 + rnd() * 2), 2))]);
    pts.push([IN_W + 20, LH + 10]);
    shape(pts, col, Object.assign({ gap: 9, tint: '55', hw: 1.8 }, o || {}));
  }
  /** dark land: a solid fill first (a paper base would show through as pale stripes), then a faint lighter hatch */
  function inDark(pts, col, hcol, o) { fill(pts, col, 0); shape(pts, hcol, Object.assign({ opaque: false, tint: '00', gap: 9, hw: 1.6, ink: rgba(hcol, 0.6), w: 2.4 }, o || {})); }
  function inHillsD(col, hcol, y, amp, rnd, n) {
    const pts = [[-20, LH + 10]];
    for (let i = 0; i <= n; i++) pts.push([-20 + i * (IN_W + 40) / n, y - amp * (0.3 + 0.7 * Math.pow(Math.sin(i * 1.3 + rnd() * 2), 2))]);
    pts.push([IN_W + 20, LH + 10]);
    inDark(pts, col, hcol);
  }
  function inTufts(rnd, col, n, y0, y1) {
    ctx.strokeStyle = col; ctx.lineWidth = 2.4; ctx.lineCap = 'round'; ctx.beginPath();
    for (let i = 0; i < n; i++) tuft(rnd() * IN_W, y0 + rnd() * (y1 - y0));
    ctx.stroke();
  }
  function inCastle(cx, by, wall, roof, roof2, win) {
    owTower(cx - 100, by, 54, 92, wall, roof, { door: false, wins: 1, win: win });
    owTower(cx + 100, by, 54, 92, wall, roof, { door: false, wins: 1, win: win });
    owTower(cx, by, 96, 128, wall, null, { wins: 2, win: win, doorCol: '#4a2c1a' });
    owTower(cx, by - 128, 50, 66, wall, roof2, { door: false, wins: 1, win: win, cone: 1.1 });
    owFlag(cx, by - 128 - 66 - 52, 36, '#ffd43b');
  }
  function inBgDay() {
    const rnd = mulberry(77); seed = 11;
    inSky('#8fd3ff', '#fff3bf', 360);
    const sx = 170, sy = 105;
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; line([[sx + Math.cos(a) * 62, sy + Math.sin(a) * 62], [sx + Math.cos(a) * 88, sy + Math.sin(a) * 88]], '#ffa94d', 4); }
    blob(sx, sy, 46, 46, '#ffd43b', { gap: 4, tint: 'a0' });
    dot(sx - 15, sy - 6, 4); dot(sx + 15, sy - 6, 4); smile(sx, sy + 8, 18);
    [[450, 95, 1.0], [740, 62, 0.8], [1010, 125, 1.1]].forEach(c => bigCloud(c[0], c[1], c[2]));
    inHills('#b2f2bb', 350, 40, rnd, 7);
    inCastle(800, 342, '#fff0f6', '#ff8787', '#7950f2', '#ffe066');
    txt('1+2=3', 800, 300, 22, '#7048e8', 0);
    inHills('#8ce99a', 410, 26, rnd, 6);
    shape([[790, 344], [812, 344], [900, 430], [980, 610], [610, 610], [740, 430]], '#ffe8a3', { gap: 7, tint: '70' });
    shape(rectPts(-20, 420, IN_W + 20, 612), '#7fe08f', { gap: 7, tint: '50', angle: 0.1 });
    inTufts(rnd, '#2f9e44', 70, 430, 600);
    owDecor('tree', 'meadow', 64, 424, 150); owDecor('tree', 'meadow', 1040, 436, 120); owDecor('tree', 'meadow', 330, 418, 70);
    for (let i = 0; i < 9; i++) owDecor(i % 3 ? 'flower' : 'candy', 'meadow', 40 + rnd() * 1040, 462 + rnd() * 40, 34 + rnd() * 10);
    shape(rectPts(604, 468, 616, 520), '#a9744f', { gap: 4 });   // signpost with numbers
    shape(rectPts(580, 452, 640, 480), '#ffd8a8', { gap: 4 }); txt('1 2 3', 610, 473, 18, '#2b1a4a', 0);
  }
  function inBgNight() {
    const rnd = mulberry(91); seed = 17;
    inSky('#1b1340', '#7048a8', 350);
    for (let i = 0; i < 34; i++) sparkle(rnd() * IN_W, 10 + rnd() * 250, 2 + rnd() * 3, '#fff3bf');
    inHillsD('#43357a', '#6a58b0', 352, 40, rnd, 7);
    inCastle(800, 342, '#5b4a92', '#3a2a5e', '#3a2a5e', '#ffe066');
    inHillsD('#3a2d70', '#5b4a9c', 412, 26, rnd, 6);
    inDark(rectPts(-20, 420, IN_W + 20, 612), '#30265c', '#54449a', { angle: 0.1 });
    inTufts(rnd, '#6a58b0', 60, 430, 600);
    owDecor('deadtree', 'volcano', 70, 430, 150); owDecor('deadtree', 'volcano', 1030, 440, 120);
    for (let i = 0; i < 5; i++) owDecor('crystal', 'volcano', 150 + rnd() * 850, 470 + rnd() * 40, 38);
  }
  function inBgChaos() {
    const rnd = mulberry(33); seed = 23;
    inSky('#3d1a5c', '#a5246b', 430);
    [[220, 190, 1], [700, 150, -1], [930, 340, 1]].forEach(s => {
      const pts = [];
      for (let k = 0; k < 40; k++) { const a = k * 0.36 * s[2], r = 6 + k * 2.8; pts.push([s[0] + Math.cos(a) * r, s[1] + Math.sin(a) * r * 0.9]); }
      line(pts, '#ffd43b', 5); line(pts, '#ff8fb8', 2);
    });
    ctx.strokeStyle = '#ff8787'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
    for (let i = 0; i < 26; i++) { const x = rnd() * IN_W, y = 30 + rnd() * 360; ctx.moveTo(x, y); ctx.lineTo(x + 14, y - 12); ctx.lineTo(x + 24, y + 6); ctx.lineTo(x + 38, y - 8); }
    ctx.stroke();
    inDark(rectPts(-20, 432, IN_W + 20, 612), '#34174f', '#6a3a96', { angle: 0.1 });
    inTufts(rnd, '#8e5bc8', 40, 440, 600);
  }
  function inBgHall() {
    const rnd = mulberry(55); seed = 31;
    ctx.fillStyle = '#e8c9a0'; ctx.fillRect(0, 0, IN_W, LH);
    ctx.strokeStyle = 'rgba(120,70,30,.3)'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
    for (let x = 0; x < IN_W; x += 70) { ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + J(8), 200, x + J(4), 400); }
    ctx.stroke();
    shape(rectPts(-10, 400, IN_W + 10, LH + 10), '#b9824f', { gap: 8, tint: '60', angle: 0.05 });
    ctx.strokeStyle = 'rgba(90,50,20,.45)'; ctx.lineWidth = 3; ctx.beginPath();
    for (let i = -2; i < 16; i++) { ctx.moveTo(560 + (i - 6) * 40, 400); ctx.lineTo(560 + (i - 6) * 120, 610); }
    ctx.stroke();
    shape(ell(300, 478, 290, 32, 24), '#ff8787', { gap: 7, tint: '70' });
    const arch = (x, y, w, h) => {   // window with the sky behind
      shape([[x - w / 2, y + h], [x - w / 2, y + 20]].concat(ell(x, y + 20, w / 2, 26, 12, PI, PI * 2), [[x + w / 2, y + h]]), '#a5d8ff', { gap: 6, tint: '90' });
      line([[x, y - 6], [x, y + h]], INK, 4); line([[x - w / 2, y + h * 0.5], [x + w / 2, y + h * 0.5]], INK, 4);
    };
    arch(470, 60, 120, 190); arch(1040, 60, 120, 190);
    shape(rectPts(60, 70, 400, 255), '#2f6f4f', { gap: 6, tint: '90', w: 5 });   // chalkboard
    shape(rectPts(52, 62, 408, 70), '#a9744f', { gap: 4 });
    txt('2 + 3 = 5', 230, 130, 38, '#fffaf0', 0); txt('7 − 4 = 3', 230, 180, 38, '#ffec99', 0); txt('3 × 3 = 9', 230, 230, 34, '#fffaf0', 0);
    shape([[820, 30], [940, 30], [940, 230], [880, 200], [820, 230]], '#e03131', { gap: 5 });   // guild banner
    shape(starPts(880, 100, 38, 17), '#ffd43b', { gap: 4 });
    txt('5', 880, 190, 40, '#fffaf0', 0);
    line([[600, 0], [600, 70]], INK, 3); blob(600, 90, 22, 22, '#ffe066', { gap: 4, tint: 'c0' });
    shape(rectPts(548, 408, 732, 450), '#a9744f', { gap: 5 });   // Thầy Cú's perch
    shape(ell(640, 408, 92, 12, 18), '#c08552', { gap: 4 });
  }
  const inRoad = u => {   // the road to the horizon (layer coords)
    const m = 1 - u, A = [200, 620], B = [260, 430], C = [700, 470], D = [800, 262];
    return { x: m * m * m * A[0] + 3 * m * m * u * B[0] + 3 * m * u * u * C[0] + u * u * u * D[0], y: m * m * m * A[1] + 3 * m * m * u * B[1] + 3 * m * u * u * C[1] + u * u * u * D[1] };
  };
  function inBgRoad() {
    const rnd = mulberry(63); seed = 41;
    inSky('#7fc8ff', '#ffe066', 270);
    const sx = 800, sy = 262;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, IN_W, 268); ctx.clip();
    for (let i = 0; i < 14; i++) { const a = PI + i / 13 * PI; line([[sx + Math.cos(a) * 70, sy + Math.sin(a) * 70], [sx + Math.cos(a) * 120, sy + Math.sin(a) * 120]], '#ffa94d', 4); }
    blob(sx, sy, 56, 56, '#ffa94d', { gap: 4, tint: 'b0' });
    ctx.restore();
    [[200, 70, 1.1], [560, 110, 0.8]].forEach(c => bigCloud(c[0], c[1], c[2], '#fff3bf'));
    inHills('#c0a3e8', 285, 50, rnd, 8, { tint: '70' });
    // the five lands, far away: candy village, mushroom, palm, volcano, gear tower
    const lm = [[330, 292, () => owHut(0, 0, 42, 32, '#fff1c9', '#f783ac')], [420, 288, () => owDecor('mushroom', 'forest', 0, 0, 74)],
      [510, 292, () => owDecor('palm', 'beach', 0, 0, 80)], [600, 288, () => owMound(0, 0, 54, 44, '#8a5a44', '#2b2640', '#ff922b')],
      [690, 292, () => owTower(0, 0, 40, 72, '#adb5bd', null)]];
    lm.forEach((l, i) => { ctx.save(); ctx.translate(l[0], l[1]); ctx.scale(0.78, 0.78); l[2](); ctx.restore(); txt(String(i + 1), l[0], l[1] + 24, 20, '#2b1a4a', 0); });
    inHills('#8ce99a', 330, 24, rnd, 7);
    shape(rectPts(-20, 332, IN_W + 20, 612), '#7fe08f', { gap: 7, tint: '50', angle: 0.1 });
    const L = [], Rr = [];
    for (let i = 0; i <= 30; i++) { const u = i / 30, p = inRoad(u), w = 92 * Math.pow(1 - u, 1.1) + 5; L.push([p.x - w, p.y]); Rr.push([p.x + w, p.y]); }
    shape(L.concat(Rr.reverse()), '#ffe8a3', { gap: 7, tint: '80' });
    for (let i = 3; i < 30; i += 3) { const p = inRoad(i / 30), w = 40 * (1 - i / 30); line([[p.x - w * 0.3, p.y], [p.x + w * 0.3, p.y]], '#f2b866', 4); }
    inTufts(rnd, '#2f9e44', 80, 340, 600);
    owDecor('tree', 'meadow', 40, 470, 150); owDecor('tree', 'meadow', 1060, 420, 110); owDecor('tree', 'meadow', 120, 400, 80);
    for (let i = 0; i < 8; i++) owDecor(i % 2 ? 'flower' : 'candy', 'meadow', 30 + rnd() * 1060, 440 + rnd() * 60, 34);
  }
  function inBgTitle() {
    const rnd = mulberry(29); seed = 47;
    inSky('#ffec99', '#ffa94d', 400);
    for (let i = 0; i < 16; i++) { const a0 = i / 16 * TAU, a1 = a0 + TAU / 32; fill([[560, 330], [560 + Math.cos(a0) * 900, 330 + Math.sin(a0) * 900], [560 + Math.cos(a1) * 900, 330 + Math.sin(a1) * 900]], 'rgba(255,255,255,.34)', 0); }
    for (let i = 0; i < 22; i++) sparkle(rnd() * IN_W, 20 + rnd() * 330, 3 + rnd() * 4, '#fff');
    inHills('#8ce99a', 380, 30, rnd, 6);
    shape(rectPts(-20, 424, IN_W + 20, 612), '#69db7c', { gap: 7, tint: '50', angle: 0.1 });
    inTufts(rnd, '#2f9e44', 60, 436, 600);
    owDecor('tree', 'meadow', 60, 430, 130); owDecor('tree', 'meadow', 1040, 436, 120);
  }
  const IN_BGFN = { day: inBgDay, night: inBgNight, chaos: inBgChaos, hall: inBgHall, road: inBgRoad, title: inBgTitle, lab: inBgLab, kingdom: inBgKingdom };
  function inBuild(name) {
    let e = inLayers.get(name);
    if (!e) {
      const c = name === 'kingdomGrey' ? inGreyOf(inBuild('kingdom')) : name === 'nightDim' ? inDimOf(inBuild('night')) : renderLayer(IN_BGFN[name], 0.55, IN_W);
      e = { c, bytes: c.width * c.height * 4, used: 0 };
      inLayers.set(name, e); inBytes += e.bytes;
    }
    e.used = ++inTick;
    inTrim(name);
    return e.c;
  }
  /** LRU by bytes (inBytes also counts the title cards, which are not evicted); the layer just built or touched (keep) and the one on screen are never dropped */
  function inTrim(keep) {
    while (inBytes > IN_BUDGET && inLayers.size > 1) {
      let key = '', best = 1e18;
      inLayers.forEach((x, k) => { if (k !== keep && k !== inCur && x.used < best) { best = x.used; key = k; } });
      if (!key) break;
      inBytes -= inLayers.get(key).bytes; inLayers.delete(key);
    }
  }
  /* inOff: after 'introend' a frame of the old intro scene can still be drawn before the next scene arrives; it must not queue layer / card builds
     again (they would stay in memory until the next intro). Cleared by 'introwarm' and by a new intro scene. */
  let inOff = false;
  function inQueue(name, hi) { if (!inOff) addJob('in|' + name, () => inBuild(name), !!hi, false, 'intro'); }
  function inLayerPeek(name) {
    const e = inLayers.get(name);
    if (e) { e.used = ++inTick; return e.c; }
    if (ASYNC) { inQueue(name, true); return null; }
    return inBuild(name);
  }
  /** 'introwarm' message: queue the first beats' layers and the cast sprites before they are needed (async mode only). */
  function inWarm(m) {
    if (!cv || !ASYNC) return;
    const cast = (m.cast || []).slice(0, 4);
    const pj = jobPre, ph = wantHi;
    inOff = false;
    warming = true; jobPre = 'intro';
    try {
      if (m.kind === 'cu' || m.kind === 'end') {   // the Thầy Cú appearance / the ending: their own layers + the cast
        const one = Math.round(IN_W * sc) * Math.round(LH * sc) * 4;
        wantHi = true; inQueue(m.kind === 'cu' ? 'lab' : 'kingdomGrey', true); cast.forEach(c => heroSprite(c, IN_HERO_S)); bossSprite('CU', IN_CU_S);
        wantHi = false;
        if (m.kind === 'end') { if (3 * one <= IN_BUDGET) inQueue('kingdom', false); if (4 * one <= IN_BUDGET) inQueue('title', false); }
        return;
      }
      wantHi = true; inQueue('day', true); cast.forEach(c => heroSprite(c, IN_HERO_S)); inCloudSpr();
      wantHi = false; if (2 * Math.round(IN_W * sc) * Math.round(LH * sc) * 4 <= IN_BUDGET) inQueue('night', false);
      IN_LORDS.forEach(c => bossSprite(c, IN_BOSS_S));
      IN_MOBS.forEach(c => mobSprite({ sprite: c, tier: 0 }, IN_MOB_S));
      bossSprite('CU', IN_CU_S);
      IN_CARD_TXT.forEach((t, i) => addJob('in|cardink|' + i, () => inCardInk(i), false, false, 'intro'));
      for (let k = -2; k <= 2; k++) addJob('in|card|' + k, () => inCardBuild(k), false, false, 'intro');
    } catch (e) { console.error('intro warm: ' + (e && e.message)); } finally { warming = false; wantHi = ph; jobPre = pj; }
  }
  function inEnd() { inLayers = new Map(); inBytes = 0; inCur = ''; cancelTag('intro'); inSilC.clear(); inCards = new Map(); inOff = true; }
  /* The last beat's title ("VƯƠNG QUỐC SỐ HỌC", 4 big outlined texts that sway a little): the 4 texts are baked into ONE card per sway angle (5 steps of 0.0125 rad,
     built as idle jobs), so a frame is 1 whole-pixel blit instead of 4 rotated blits of 800 px wide sprites (that was ~40% of the beat's frame time). */
  const IN_CARD = { x: -390, y: -70, w: 780, h: 250, step: 0.0125 };
  let inCards = new Map();   // the built cards are counted in inBytes (they share IN_BUDGET with the layers, but are never evicted by inTrim)
  const inCardPx = () => Math.max(1, Math.round(IN_CARD.w * sc)) * Math.max(1, Math.round(IN_CARD.h * sc)) * 4;
  /** the 5 cards fit next to one full layer (the title beat's): else (big screens on lowMem) the 4 live texts are drawn, as before */
  const inCardFits = () => Math.round(IN_W * sc) * Math.round(LH * sc) * 4 + 5 * inCardPx() <= IN_BUDGET;
  const IN_CARD_TXT = [['VƯƠNG QUỐC', 4, 5, 80, '#ff8fb8', 16], ['VƯƠNG QUỐC', 0, 0, 80, '#ffd43b', 12], ['SỐ HỌC', 4, 98, 100, '#ff8fb8', 18], ['SỐ HỌC', 0, 93, 100, '#ffd43b', 14]];
  /** builds the cached ink sprite of one card text (an idle job per text: each is 5-20 ms) by "drawing" it onto a scratch canvas */
  function inCardInk(i) {
    const pg = g, x = new OffscreenCanvas(4, 4).getContext('2d'), t = IN_CARD_TXT[i];
    try { g = x; x.setTransform(sc, 0, 0, sc, 0, 0); inkText(t[0], t[1], t[2], t[3], t[4], t[5]); } finally { g = pg; }
  }
  function inCardBuild(k) {
    if (inCards.has(k) || !inCardFits()) return;
    const nb = inCardPx();
    if (inCur !== 'title' && inBytes + nb > IN_BUDGET) return;   // warmed early: only into free budget (never evicts a layer a coming beat needs); the title beat builds it, dropping old layers
    const pt0 = performance.now(), c = new OffscreenCanvas(Math.max(1, Math.round(IN_CARD.w * sc)), Math.max(1, Math.round(IN_CARD.h * sc))), x = c.getContext('2d', { willReadFrequently: true });
    const pg = g;
    try {
      g = x;   // inkText draws into the card
      x.setTransform(sc, 0, 0, sc, -IN_CARD.x * sc, -IN_CARD.y * sc); x.rotate(k * IN_CARD.step);
      IN_CARD_TXT.forEach(t => inkText(t[0], t[1], t[2], t[3], t[4], t[5]));
    } finally { g = pg; }
    flushCtx(x);
    inCards.set(k, c); inBytes += nb; inTrim('');
    pf('card ' + k, pt0); bacc(pt0);
  }
  /** draws the card of sway step k centred on (cx, cy) at scale s; false = not built yet */
  function inCardDraw(k, cx, cy, s) {
    const c = inCards.get(k);
    if (!c) return false;
    if (s === 1) {   // whole-pixel 1:1 blit (the fast path)
      const m = g.getTransform();
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(c, Math.round(m.e + (cx + IN_CARD.x) * m.a), Math.round(m.f + (cy + IN_CARD.y) * m.d));
      g.restore();
    } else { g.save(); g.translate(cx, cy); g.scale(s, s); g.drawImage(c, IN_CARD.x, IN_CARD.y, IN_CARD.w, IN_CARD.h); g.restore(); }
    return true;
  }

  /* ---- live drawing helpers ---- */
  const inCloudSpr = () => propSprite('inCloud', 160, () => shape(cloudPts(100, 100, 82, 32, 4, 0.14), '#ffffff', { gap: 10, tint: '60' }));
  /** a soft radial glow (w x h logical px, centre cx, cy): painted ONCE at device size and blitted 1:1 on whole pixels (the 96 px glowSprite scaled up 3-5x was 1-2 ms per glow on CPU raster) */
  function inGlow(color, cx, cy, w, h, a) {
    if (LOWFX) { w *= 0.72; h *= 0.72; }   // low tier: a smaller glow blit (area -48 %)
    const pw = Math.max(16, Math.round(w * sc / 8) * 8), ph = Math.max(16, Math.round(h * sc / 8) * 8);
    blitSnapped(softGlow('ig' + color, pw, ph, paintGlowAt(color)), cx, cy, a, 'source-over');
  }
  function inDigit(s, x, y, size, color, rot, a) {
    if (a <= 0) return;
    g.save(); g.translate(x, y); if (rot) g.rotate(rot); if (a < 1) g.globalAlpha = a;
    inkText(s, 0, 0, size, color, Math.max(5, Math.round(size * 0.2)));
    g.restore();
  }
  /** a cached cast sprite with the paper cut-out look: held poses (8 fps), tiny random wobble, boil seed changes with the pose */
  function inChar(spr, x, base, size, bt, o) {
    o = o || NO;
    const id = o.id | 0, n = Math.floor(bt * 8), w = hz(n, id + 3) - 0.5, br = Math.sin(smf(bt, 6) * 3 + id) * 0.025, lift = o.lift || 0;
    const fl = spr.float ? Math.sin(smf(bt, 8) * 2 + id) * 5 * size / 200 - 4 : 0;
    g.fillStyle = 'rgba(43,26,74,.26)'; g.beginPath();
    g.ellipse(x + (o.dx || 0), base + 3, size * 0.2 * (1 - Math.min(lift, 60) / 200), size * 0.05, 0, 0, TAU); g.fill();
    drawChar(spr, x + (o.dx || 0) + w * 1.6, base - lift + fl, size, {
      vi: n % 3, blink: blinkAt(bt, id * 0.9), flip: o.flip || 1, rot: o.rot || 0, alpha: o.alpha, over: o.over,   // (no extra +-1.4 deg wobble rotation: a rotated draw is 2x a scale-only one on CPU raster; the 8 fps position jitter + boil stay)
      sx: (o.sx || 1) * (1 + br), sy: (o.sy || 1) * (1 - br)
    });
  }
  const inKid = (o, i) => heroSprite(o.cast[i % o.cast.length], IN_HERO_S);
  const inKidS = (o, i) => (o.star && i === 0 ? 156 : 140);
  function inKidAt(o, i, x, base, bt, e) {
    e = e || NO;
    inChar(inKid(o, i), x, base, e.size || inKidS(o, i), bt, { id: i, flip: e.flip, lift: e.lift, dx: e.dx, sx: e.sx, sy: e.sy, rot: e.rot });
  }
  const inGemV = (i, r) => { const a = -PI / 2 + i * TAU / 5; return [Math.cos(a) * r, Math.sin(a) * r]; };
  const inShardC = (i, r) => { const a = inGemV(i, r), b = inGemV(i + 1, r); return [(a[0] + b[0]) * 0.36, (a[1] + b[1]) * 0.36]; };   // centre of shard i
  /** shard i (0..4) of a gem of radius r, drawn around its own centre (px, py), turned by rot; num = its number on the face */
  function inShard(i, r, px, py, rot, alpha, num) {
    const a = inGemV(i, r), b = inGemV(i + 1, r), c = inShardC(i, r), m = [(a[0] + b[0]) * 0.55, (a[1] + b[1]) * 0.55];
    g.save(); g.translate(px, py); if (rot) g.rotate(rot); if (alpha < 1) g.globalAlpha = alpha;
    g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-c[0], -c[1]); g.lineTo(a[0] - c[0], a[1] - c[1]); g.lineTo(m[0] - c[0], m[1] - c[1]); g.lineTo(b[0] - c[0], b[1] - c[1]); g.closePath();
    g.fillStyle = IN_ORB[i]; g.fill();
    g.beginPath(); g.moveTo(-c[0], -c[1]); g.lineTo(a[0] - c[0], a[1] - c[1]); g.lineTo(m[0] - c[0], m[1] - c[1]); g.closePath();
    g.fillStyle = 'rgba(255,255,255,.38)'; g.fill();
    g.beginPath(); g.moveTo(-c[0], -c[1]); g.lineTo(a[0] - c[0], a[1] - c[1]); g.lineTo(m[0] - c[0], m[1] - c[1]); g.lineTo(b[0] - c[0], b[1] - c[1]); g.closePath();
    g.strokeStyle = INK; g.lineWidth = 4; g.stroke();
    if (num) inkText(String(i + 1), 0, 2, Math.max(16, r * 0.55), '#fffaf0', 6);
    g.restore();
  }
  /** the whole gem (bt = clock for the bob/sparkle), `shake` jitters it just before it breaks */
  function inGem(bt, shake, at) {   // at: { x, y, r, num } = another place / size (the ending), num = numbers on the 5 shards
    const q = smf(bt, 6), jx = shake ? (hz(Math.floor(bt * 14), 1) - 0.5) * 9 * shake : 0, jy = shake ? (hz(Math.floor(bt * 14), 2) - 0.5) * 9 * shake : 0;
    const R = at ? at.r : IN_GEM.r, x = (at ? at.x : IN_GEM.x) + jx, y = (at ? at.y : IN_GEM.y) + Math.sin(q * 2.2) * 5 + jy, k = R / IN_GEM.r;
    inGlow('#ffe066', x, y, 230 * k, 230 * k, 0.6 + 0.12 * Math.sin(q * 3));
    for (let i = 0; i < 5; i++) { const c = inShardC(i, R); inShard(i, R, x + c[0], y + c[1], 0, 1, !!(at && at.num)); }
    const st = Math.floor(q * 3) % 3;   // a twinkle on one corner
    starBurst(x + inGemV(st * 2, R)[0], y + inGemV(st * 2, R)[1], 20 * k, 4, (q * 2) % 1, ['#ffffff', '#fff3bf'], q);
  }
  /** the dark hole of wrong numbers the Quái Lỗi hop out of */
  function inVortex(bt, glow) {
    const x = 505, y = 205, q = smf(bt, 8), w = Math.sin(q * 2.4) * 5;
    inGlow('#cc5de8', x, y, 420, 260, glow);
    g.beginPath(); g.ellipse(x, y, 112 + w, 46 - w * 0.4, 0, 0, TAU); g.fillStyle = '#2a0a4a'; g.fill();
    g.strokeStyle = INK; g.lineWidth = 8; g.stroke(); g.strokeStyle = '#f06595'; g.lineWidth = 4; g.stroke();
    g.strokeStyle = '#e599f7'; g.lineWidth = 3; g.lineCap = 'round';
    for (let k = 0; k < 3; k++) { const a0 = q * 2.5 + k * 2.1; g.beginPath(); g.ellipse(x, y, 74 - k * 18, 28 - k * 7, 0, a0, a0 + 1.3); g.stroke(); }
  }
  function inWrongSign(x, y, s) {   // a red cross: "this sum is WRONG"
    g.save(); g.translate(x, y); g.scale(s, s); g.lineCap = 'round';
    g.strokeStyle = INK; g.lineWidth = 11; g.beginPath(); g.moveTo(-12, -12); g.lineTo(12, 12); g.moveTo(12, -12); g.lineTo(-12, 12); g.stroke();
    g.strokeStyle = '#ff6b6b'; g.lineWidth = 6; g.stroke();
    g.restore();
  }

  /* ---- the beats: (time inside the beat, scene.intro) ---- */
  function inBeat0(bt, o) {
    const q = smf(bt, 8), pan = inPan(0, bt);
    inGlow('#ffe066', 170 - pan, 105, 260, 260, 0.5 + 0.12 * Math.sin(smf(bt, 5) * 3));
    const cl = inCloudSpr();   // (the 64 px placeholder blob is not blitted 1:1: no cloud until the sprite is built)
    if (!cl.ph) [[260, 84], [640, 150]].forEach((c, i) => blitSnapped(cl.v[0][0], c[0] + smf(bt, 5) * (6 + i * 3), c[1], 1, 'source-over'));   // native size, whole pixels (the fast path)
    const D = [['1', 120, 215], ['+', 250, 150], ['2', 370, 245], ['3', 520, 270], ['=', 630, 235], ['5', 700, 95], ['×', 150, 120], ['7', 800, 190], ['9', 340, 90]];
    D.forEach((d, i) => inDigit(d[0], d[1] + Math.sin(q * 1.1 + i * 1.7) * 22, d[2] + Math.cos(q * 1.5 + i) * 14, 38 + (i % 3) * 6, IN_DIG[i % 6], Math.sin(q * 1.3 + i * 2) * 0.18, clamp((bt - 0.12 * i) / 0.4, 0, 1)));
    inGem(bt, 0);
    for (let i = 0; i < 4; i++) inKidAt(o, i, 170 + i * 135, 444 + (i % 2) * 10, bt, { lift: hopAt(q, i * 0.27, 0.9, 20), sy: 1 + (hopAt(q, i * 0.27, 0.9, 1) > 0 ? 0.05 : 0) });
  }
  function inBeat1(bt, o) {
    const q = smf(bt, 10), u = smooth(clamp(smf(bt - 0.5, 10) / 2.6, 0, 1));
    if (bt <= 0.5) inGem(bt, clamp(bt / 0.5, 0, 1));   // the gem trembles, then breaks into its 5 shards that fly away
    else for (let i = 0; i < 5; i++) {
      const c = inShardC(i, IN_GEM.r), len = Math.hypot(c[0], c[1]), dx = c[0] / len, dy = c[1] / len, d = u * 640;
      inShard(i, IN_GEM.r, IN_GEM.x + c[0] * (1 + u) + dx * d, IN_GEM.y + c[1] * (1 + u) + dy * d - Math.sin(u * PI) * 50, u * (3 + i) * (i % 2 ? 1 : -1), 1, false);
    }
    const fl = bt > 0.45 && bt < 0.72 ? 0.5 * (1 - Math.abs(bt - 0.58) / 0.14) : 0;
    if (fl > 0.02) { g.fillStyle = 'rgba(255,255,255,' + fl.toFixed(2) + ')'; g.fillRect(-20, -20, LW + 40, LH + 40); }
    for (let i = 0; i < 6; i++) {   // the friendly numbers are blown away
      const u = clamp((bt - 0.9 - i * 0.12) / 1.6, 0, 1);
      if (u <= 0 || u >= 1) continue;
      inDigit(String((i * 3 + 1) % 10), 300 + i * 80 + u * 520, 190 + i * 22 - Math.sin(u * PI) * 60 + (hz(Math.floor(bt * 10), i) - 0.5) * 8, 40, IN_DIG[i], q * 2.2 + i, 1 - u * u);
    }
    const X = [190, 330, 640, 780];
    for (let i = 0; i < 4; i++) {
      const dx = bt > 0.6 ? (hz(Math.floor(bt * 12), i + 7) - 0.5) * 5 : 0, by = 446 + (i % 2) * 8;
      inKidAt(o, i, X[i], by, bt, { flip: i < 2 ? 1 : -1, dx: dx, lift: bt > 1.1 ? hopAt(q, i * 0.2, 1.1, 14) : 0, sy: bt > 0.6 ? 0.94 : 1, sx: bt > 0.6 ? 1.05 : 1 });
      if (bt > 1.3 + i * 0.15) {
        g.save(); g.globalAlpha = clamp((bt - 1.3 - i * 0.15) / 0.2, 0, 1);
        inkText('!', X[i] + 4, by - 128 - Math.abs(Math.sin(q * 5 + i)) * 6, 46, '#ff6b6b', 7);
        g.restore();
      }
    }
  }
  function inBeat2(bt, o) {
    const q = smf(bt, 10);
    inVortex(bt, 0.65 + 0.15 * Math.sin(smf(bt, 6) * 3));
    const M = [[330, 428], [430, 462], [530, 412], [630, 462], [730, 416], [840, 454]];
    for (let i = 0; i < 2; i++) inKidAt(o, i, 92 + i * 100, 468 + i * 8, bt, { flip: 1, dx: (hz(Math.floor(bt * 12), i) - 0.5) * 4, sy: 0.94 });
    M.forEach((m, i) => {
      const t0 = 0.5 + i * 0.55;
      if (q < t0) return;
      const u = clamp((q - t0) / 0.7, 0, 1);
      const x = lerp(505, m[0], u), y = lerp(205, m[1], smooth(u)) - Math.sin(u * PI) * 70, s = (0.4 + 0.6 * smooth(u)) * (1 + (i % 3) * 0.1);
      const land = u >= 1 ? Math.max(0, 1 - (q - t0 - 0.7) * 3) : 0, bounce = u >= 1 ? hopAt(q, i * 0.31, 0.8, 12) : 0;
      inChar(mobSprite({ sprite: IN_MOBS[i], tier: 0 }, IN_MOB_S), x, y, IN_MOB_S * s * 1.45, bt, { id: i + 9, flip: m[0] < 505 ? -1 : 1, lift: bounce, sy: 1 - land * 0.18, sx: 1 + land * 0.12 });
    });
    [['2 + 2 = 5', 290, 2.9, 255], ['9 − 4 = 2', 650, 3.5, 205], ['3 × 3 = 6', 815, 4.1, 262]].forEach((e, k) => {
      const s = inPop(bt, e[2]);
      if (!s) return;
      const y = e[3] + Math.sin(smf(bt, 6) * 2 + k) * 3;
      g.save(); g.translate(e[1], y); g.scale(s, s); g.rotate((k - 1) * 0.05); inkText(e[0], 0, 0, 34, '#fff3bf', 8); g.restore();
      inWrongSign(e[1] + 92 * s, y - 20, s * 0.8);
    });
  }
  function inBeat3(bt, o) {
    IN_LORDS.forEach((code, i) => {   // (the dark tint over the night sky is baked into the 'nightDim' layer)
      const t0 = 0.5 + i * 0.85, s = inPop(bt, t0), x = 130 + i * 175, base = 430 + (i % 2 ? 8 : -6);
      if (!s) return;
      inChar(bossSprite(code, IN_BOSS_S), x, base, IN_BOSS_S, bt, { id: i + 20, sx: s, sy: s, flip: CAST_FACES_RIGHT[code] ? -1 : 1 });
      const a = bt - t0;
      if (a < 0.8) starBurst(x, base - 60, 70, 6, a, ['#ffffff', '#ffd43b', '#ff8fb8'], 0);
      const oa = clamp((bt - t0 - 0.35) / 0.4, 0, 1);
      if (oa > 0) {   // the Ngọc Số shard this boss holds: a glowing shard with its number
        const oy = base - IN_BOSS_S - 30 - Math.sin(smf(bt, 6) * 2.4 + i) * 6, col = IN_ORB[i];
        inGlow(col, x, oy, 124, 124, 0.75 * oa);
        inShard(i, 50 * (0.4 + 0.6 * oa), x, oy, Math.sin(smf(bt, 6) * 1.6 + i) * 0.12, 1, oa >= 1);
      }
    });
    const hs = inPop(bt, 4.9);
    if (hs) { g.save(); g.translate(480, 152); g.scale(hs, hs); g.rotate(Math.sin(smf(bt, 8) * 2) * 0.06); inkText('Há há há!', 0, 0, 40, '#ff6b6b', 9); g.restore(); }
  }
  const IN_EQ = ['1 + 1 = 5', '2 × 3 = 9', '7 − 2 = 1', '4 + 4 = 3', '9 : 3 = 6', '5 − 1 = 8'];
  function inBeat4(bt, o) {
    const q = smf(bt, 8);
    for (let i = 0; i < 16; i++) {
      const a = 0.6 + hz(i, 1) * 1.8, r = 40 + hz(i, 2) * 110, cx = 60 + hz(i, 3) * 840, cy = 60 + hz(i, 4) * 270;
      const x = cx + Math.sin(q * a + i) * r * 0.8, y = cy + Math.cos(q * a * 1.3 + i * 2) * r * 0.5, s = 30 + (i % 3) * 11;
      inDigit(i % 5 === 4 ? ['+', '=', '×', '−'][i % 4] : String(i % 10), x, y, s, IN_DIG[i % 6], Math.sin(q * a * 1.7 + i) * 0.9, clamp((bt - 0.06 * i) / 0.3, 0, 1));
    }
    const eq = bt < 2.6 ? IN_EQ[0] : IN_EQ[Math.floor(bt * 2.5) % IN_EQ.length], j = Math.floor(bt * 10), eg = inPop(bt, 0.3);
    if (eg) {
      g.save(); g.translate(480 + (hz(j, 3) - 0.5) * 8, 195 + (hz(j, 4) - 0.5) * 8); g.rotate((hz(j, 5) - 0.5) * 0.1);
      g.scale(eg, eg); inkText(eq, 0, 0, 66, '#ffe066', 14); g.restore();
    }
    for (let i = 0; i < 4; i++) {
      const x = 170 + i * 200, base = 450 + (i % 2) * 8, sh = (hz(Math.floor(bt * 12), i + 2) - 0.5) * 7;
      inKidAt(o, i, x, base, bt, { dx: sh, lift: hopAt(q, i * 0.4, 0.7, 10), rot: Math.sin(q * 3 + i) * 0.06 });
      g.save(); g.translate(x + 28, base - 128 - Math.abs(Math.sin(q * 2.2 + i)) * 8); g.rotate(Math.sin(q * 2 + i) * 0.2); inkText('?', 0, 0, 46, '#fff3bf', 8); g.restore();
    }
  }
  function inBeat5(bt, o) {
    const q = smf(bt, 8), step = smooth(clamp((bt - 3.6) / 0.9, 0, 1));
    inChar(bossSprite('CU', IN_CU_S), 640, 404, IN_CU_S, bt, { id: 31, lift: hopAt(q, 0, 1.2, 12), rot: Math.sin(q * 2.4) * 0.05 });
    for (let k = 0; k < 3; k++) {   // calling out: sound arcs from the beak
      const u = (smf(bt, 6) * 1.4 + k / 3) % 1, r = 28 + u * 130;
      g.beginPath(); g.arc(612, 300, r, PI * 0.78, PI * 1.22);
      g.strokeStyle = 'rgba(43,26,74,' + (1 - u).toFixed(2) + ')'; g.lineWidth = 11; g.lineCap = 'round'; g.stroke();
      g.strokeStyle = 'rgba(255,212,59,' + (1 - u).toFixed(2) + ')'; g.lineWidth = 6; g.stroke();
    }
    for (let i = 0; i < 4; i++) {
      let lift = 0, dx = 0;
      if (o.star) { if (i === 0) { lift = bt > 3.2 ? hopAt(q, 0, 1.4, 38) : 0; dx = 46 * step; } }
      else if (bt > 2.8 + i * 0.4 && bt < 4.4 + i * 0.4) lift = hopAt(q, 0, 1.0, 26);
      inKidAt(o, i, 110 + i * 125, 452 + (i % 2) * 8, bt, { lift: lift, dx: dx });
    }
    if (o.star && bt > 3.2) starBurst(110 + 46 * step, 300, 74, 8, (bt - 3.2) % 1.3, ['#ffd43b', '#ffffff', '#ff8fb8'], q);
  }
  function inBeat6(bt, o) {
    const q = smf(bt, 8), pan = inPan(6, bt), u0 = 0.45, uu = u0 + 0.43 * smooth(clamp((bt - 0.7) / 4.6, 0, 1));
    [3, 2, 1, 0].forEach(i => {   // far to near
      const u = clamp(uu - [0, 0.03, 0.05, 0.085][i], 0.2, 0.9), p = inRoad(u), k = (u - u0) / 0.43;
      const size = lerp(190, 100, clamp(k, 0, 1)) * (o.star && i === 0 ? 1.1 : 0.85), side = [0, -100, 96, -195][i] * (1 - u * 0.5);
      const walking = bt > 0.7 && bt < 5.4, hp = walking ? hopAt(q, i * 0.15, 3, 1) : 0;
      inChar(inKid(o, i), p.x - pan + side, p.y, size, bt, { id: i, lift: hp * 10 * size / 150, sy: 1 + (hp > 0 ? 0.05 : 0) });
    });
    for (let i = 0; i < 5; i++) {   // the 5 numbered shards to win back glow over the road
      const a = clamp((bt - 0.3 - i * 0.2) / 0.3, 0, 1), sx = 190 + i * 145, sy = 74 + Math.sin(q * 1.8 + i * 1.3) * 7;
      if (a <= 0) continue;
      inGlow(IN_ORB[i], sx, sy, 112, 112, 0.6 * a);
      inShard(i, 40, sx, sy, Math.sin(q * 1.2 + i) * 0.1, a, true);
    }
    const owl = inRoad(clamp(uu + 0.06, 0, 0.95));   // Thầy Cú flies ahead as the guide
    inChar(bossSprite('CU', IN_CU_S), owl.x - pan - 70, owl.y - 120 - Math.sin(q * 2.5) * 6, 96, bt, { id: 40, rot: Math.sin(q * 3) * 0.08 });
  }
  function inBeat7(bt, o) {
    const q = smf(bt, 8);
    for (let i = 0; i < 5; i++) {
      const s = inPop(bt, 0.2 + i * 0.1);
      if (s) inChar(bossSprite(IN_LORDS[i], IN_BOSS_S), 200 + i * 140, 385, 84, bt, { id: 20 + i, sx: s, sy: s, alpha: 0.9, flip: CAST_FACES_RIGHT[IN_LORDS[i]] ? -1 : 1 });
    }
    inChar(bossSprite('CU', IN_CU_S), 790, 440, 190, bt, { id: 31, lift: hopAt(q, 0.5, 1.0, 10) });
    const X = [480, 330, 640, 180];
    [3, 1, 2, 0].forEach(i => inKidAt(o, i, X[i], 452 + (i % 2) * 6, bt, { lift: hopAt(q, i * 0.25, 1.1, i === 0 ? 30 : 18), size: i === 0 ? 190 : 150 }));
    const s = inPop(bt, 0.35);
    if (s) {
      const rot = Math.sin(smf(bt, 6) * 2) * 0.025, ck = clamp(Math.round(rot / IN_CARD.step), -2, 2);
      if (!ASYNC && !inCards.has(ck)) inCardBuild(ck);
      if (!inCardDraw(ck, 480, 100, s)) {   // the card is still being built (async): the 4 live texts, as before
        if (ASYNC && !inOff && inCardFits()) addJob('in|card|' + ck, () => inCardBuild(ck), true, false, 'intro');
        g.save(); g.translate(480, 100); g.rotate(rot); g.scale(s, s);
        inkText('VƯƠNG QUỐC', 4, 5, 80, '#ff8fb8', 16); inkText('VƯƠNG QUỐC', 0, 0, 80, '#ffd43b', 12);
        inkText('SỐ HỌC', 4, 98, 100, '#ff8fb8', 18); inkText('SỐ HỌC', 0, 93, 100, '#ffd43b', 14);
        g.restore();
      }
    }
    for (let i = 0; i < 20; i += LOWFX ? 2 : 1) {   // confetti numbers (low tier: every other one)
      if (bt <= 0.3 + i * 0.05) continue;
      const y = ((q * (60 + (i % 4) * 14) + i * 61) % 700) - 60, x = 30 + i * 47 + Math.sin(q * 2 + i) * 14;
      inDigit(String(i % 10), x, y, 30, IN_DIG[i % 6], Math.sin(q * 3 + i) * 0.6, 1);
    }
  }
  const IN_BEATFN = [inBeat0, inBeat1, inBeat2, inBeat3, inBeat4, inBeat5, inBeat6, inBeat7];
  /** camera pan (whole logical px, held 1/8 s): slow drifts that follow the action */
  function inPan(b, bt) {
    const k = smf(bt, 8);
    const f = [() => 150 * smooth(clamp(k / 6.5, 0, 1)), () => 150 - 70 * smooth(clamp(k / 6, 0, 1)), () => 80 - 30 * smooth(clamp(k / 6.5, 0, 1)),
      () => 50, () => 0, () => 0, () => 140 * smooth(clamp(k / 6, 0, 1)), () => 0][b];
    return Math.round(Math.min(IN_PANMAX, f()));
  }
  function drawIntro(o, t) {
    if (o.kind === 'cu') { drawCu(o, t); return; }      // the Thầy Cú appearance (one continuous timeline, see below)
    if (o.kind === 'end') { drawEnd(o, t); return; }    // the ending cutscene
    const b = clamp(o.beat | 0, 0, IN_BEATFN.length - 1), bt = Math.max(0, t), nm = IN_BG[b], pan = inPan(b, bt);
    inCur = nm;
    const lay0 = inLayerPeek(nm), nx = IN_BG[b + 1];
    const dimLive = !lay0 && nm === 'nightDim' && inLayers.has('night'), lay = dimLive ? inLayers.get('night').c : lay0;   // 'nightDim' still queued (a tap skipped beat 2): the night layer + the live tint
    // the next beat's background is built while this one plays, but only if it fits next to the current one (big tablet screens on lowMem: no ping-pong)
    if (nx && nx !== nm && !inLayers.has(nx) && inBytes + Math.round(IN_W * sc) * Math.round(LH * sc) * 4 <= IN_BUDGET) inQueue(nx, false);
    const jx = (hz(Math.floor(bt * 6), 9) < 0.5 ? 0 : 1) / sc;     // paper wobble: the background trembles by one device pixel
    const sh = b === 1 && bt > 0.5 && bt < 2.6, shx = sh ? (hz(Math.floor(bt * 14), 5) - 0.5) * 6 : 0, shy = sh ? (hz(Math.floor(bt * 14), 6) - 0.5) * 6 : 0;
    g.save(); g.translate(shx, shy);
    if (!lay) { g.fillStyle = IN_FILL[nm]; g.fillRect(-20, -20, LW + 40, LH + 40); }
    else if (b === 1) {   // the peaceful day sky turns to dusk as the gem is stolen
      const day = inLayers.get('day'), da = day ? smooth(clamp((bt - 0.5) / 0.9, 0, 1)) : 1;
      if (day && da < 1) blitLayer(day.c, -pan - jx, 0);   // the day sky is only seen while the dusk fades in
      if (da > 0) { g.globalAlpha = da; blitLayer(lay, -pan - jx, 0); g.globalAlpha = 1; }
    } else blitLayer(lay, -pan - jx, 0);
    if (dimLive) { g.fillStyle = 'rgba(30,0,50,.18)'; g.fillRect(-20, -20, LW + 40, LH + 40); }
    IN_BEATFN[b](bt, o);
    g.restore();
    const fa = clamp(1 - bt / 0.3, 0, 1);
    if (fa > 0.003) { g.fillStyle = 'rgba(255,250,240,' + fa.toFixed(3) + ')'; g.fillRect(-20, -20, LW + 40, LH + 40); }
  }

  /* ========================= THẦY CÚ APPEARS + THE ENDING (scene.intro.kind 'cu' | 'end', js/intro.js SCENES) =========================
     'cu':  ONE continuous timeline tt = intro.T0 + t (T0 = start of the beat), about 5.6 s, over the dark lab layer. Per frame only blits and a few strokes:
            the owl silhouette (a cached dark copy of the Thầy Cú sprite), cached feather sprites, one sized beam halo; eyes / glasses are drawn in the sprite's `over`.
     'end': 5 beats (gem, colour returns, party, legend, HẾT card). Backgrounds: 'kingdomGrey' (built once from 'kingdom' by desaturating it), 'kingdom', 'title'.
            The colour wave is a rect clip of the colour layer over the grey one (a rect clip stays on the fast path). */
  const CU_X = 590, CU_BASE = 412, CU_S = 250;       // he stands high enough that his face stays above the dialogue box (it covers y > 355)
  const GX = 480, GY = 158, GR = 64;                 // the whole Ngọc Số in the ending
  const IN_END_BG = ['kingdomGrey', 'kingdomGrey', 'kingdom', 'title', 'title'];
  const IN_LANDS = [130, 330, 530, 730, 930];        // x of the 5 areas on the kingdom panorama

  function inBgLab() {
    const rnd = mulberry(404); seed = 53;
    ctx.fillStyle = '#17112e'; ctx.fillRect(0, 0, IN_W, LH);
    inDark(rectPts(-20, -10, IN_W + 20, 402), '#281f4c', '#3c3272', { gap: 11 });
    ctx.strokeStyle = 'rgba(130,110,210,.30)'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
    for (let x = 70; x < IN_W; x += 150) { ctx.moveTo(x, 50); ctx.lineTo(x + J(4), 398); }
    ctx.stroke();
    line([[-20, 40], [IN_W + 20, 40]], INK, 18); line([[-20, 40], [IN_W + 20, 40]], '#5b4a92', 11); line([[-20, 36], [IN_W + 20, 36]], '#9a8be0', 3);
    [[270, 190, '#ff6b6b'], [760, 190, '#74c0fc']].forEach(m => {   // two big monitors: "404"
      shape(rectPts(m[0] - 132, m[1] - 84, m[0] + 132, m[1] + 84), '#3b3270', { gap: 6, w: 5 });
      shape(rectPts(m[0] - 114, m[1] - 68, m[0] + 114, m[1] + 68), '#0c2331', { gap: 5, tint: '90', w: 3 });
      txt('404', m[0], m[1] + 22, 68, m[2], 0);
      ctx.strokeStyle = 'rgba(170,235,255,.5)'; ctx.lineWidth = 3; ctx.beginPath();
      ctx.moveTo(m[0] - 114, m[1] - 22); ctx.lineTo(m[0] - 44, m[1] - 26); ctx.lineTo(m[0] - 34, m[1] - 8); ctx.lineTo(m[0] + 114, m[1] - 14); ctx.stroke();
    });
    [70, 1050].forEach(x => {   // server racks with lamps
      shape(rectPts(x - 50, 120, x + 50, 402), '#3f3578', { gap: 6, w: 5 });
      for (let r = 0; r < 8; r++) {
        shape(rectPts(x - 42, 134 + r * 33, x + 42, 158 + r * 33), '#241c4a', { gap: 4 });
        for (let k = 0; k < 4; k++) dot(x - 30 + k * 14, 146 + r * 33, 3.2, IN_DIG[(r + k * 2) % 6]);
      }
    });
    inDark(rectPts(-20, 402, IN_W + 20, 612), '#221a47', '#40347d', { angle: 0.1 });
    ctx.strokeStyle = 'rgba(150,130,230,.28)'; ctx.lineWidth = 3; ctx.beginPath();
    for (let i = -4; i < 16; i++) { ctx.moveTo(560 + (i - 6) * 40, 402); ctx.lineTo(560 + (i - 6) * 130, 610); }
    for (let y = 432; y < 600; y += 46) { ctx.moveTo(0, y); ctx.lineTo(IN_W, y); }
    ctx.stroke();
    fill(ell(560, 505, 190, 34, 26), 'rgba(8,4,20,.55)', 0);   // the scorch mark where Lỗi 404 fell
    for (let i = 0; i < 46; i++) {   // its pixels, left on the floor
      const x = 340 + rnd() * 440, y = 430 + rnd() * 140, s = 5 + rnd() * 9;
      ctx.fillStyle = IN_DIG[i % 6]; ctx.fillRect(x, y, s, s); ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.strokeRect(x, y, s, s);
    }
  }
  function inBgKingdom() {
    const rnd = mulberry(808); seed = 59;
    inSky('#8fd3ff', '#fff3bf', 340);
    ['#ff8787', '#ffa94d', '#ffe066', '#8ce99a', '#74c0fc', '#b197fc'].forEach((c, k) => {   // a rainbow over the five areas
      ctx.strokeStyle = rgba(c, 0.5); ctx.lineWidth = 15; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.arc(530, 420, 350 - k * 15, PI * 1.07, PI * 1.93); ctx.stroke();
    });
    const sx = 150, sy = 90;
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; line([[sx + Math.cos(a) * 58, sy + Math.sin(a) * 58], [sx + Math.cos(a) * 82, sy + Math.sin(a) * 82]], '#ffa94d', 4); }
    blob(sx, sy, 44, 44, '#ffd43b', { gap: 4, tint: 'a0' }); dot(sx - 14, sy - 6, 4); dot(sx + 14, sy - 6, 4); smile(sx, sy + 8, 17);
    [[430, 70, 1.0], [760, 50, 0.8], [1040, 110, 1.0]].forEach(c => bigCloud(c[0], c[1], c[2]));
    for (let i = 0; i < 18; i++) sparkle(rnd() * IN_W, 10 + rnd() * 220, 2 + rnd() * 3, '#ffffff');
    inHills('#b2f2bb', 330, 36, rnd, 8);
    const ground = ['#8ce99a', '#52b36d', '#ffe8a3', '#b4806a', '#b8bfc7'];
    IN_LANDS.forEach((x, i) => shape(ell(x, 396, 112, 34, 26), ground[i], { gap: 7, tint: '70' }));
    shape(rectPts(440, 386, 624, 414), '#74c0fc', { gap: 6, tint: '80' });                 // the sea in front of the palm beach
    const L = [() => owHut(0, 0, 42, 32, '#fff1c9', '#f783ac'), () => owDecor('mushroom', 'forest', 0, 0, 74), () => owDecor('palm', 'beach', 0, 0, 80),
      () => owMound(0, 0, 54, 44, '#8a5a44', '#2b2640', '#ff922b'), () => owTower(0, 0, 40, 72, '#adb5bd', null)];
    IN_LANDS.forEach((x, i) => { ctx.save(); ctx.translate(x, 394); ctx.scale(1.5, 1.5); L[i](); ctx.restore(); });
    owDecor('candy', 'meadow', 62, 398, 40); owDecor('candy', 'meadow', 205, 400, 36); owDecor('mushroom', 'forest', 262, 398, 56); owDecor('palm', 'beach', 618, 396, 80);
    inHills('#8ce99a', 436, 20, rnd, 6);
    shape(rectPts(-20, 428, IN_W + 20, 612), '#7fe08f', { gap: 7, tint: '50', angle: 0.1 });
    inTufts(rnd, '#2f9e44', 70, 440, 600);
    owDecor('tree', 'meadow', 40, 440, 150); owDecor('tree', 'meadow', 1080, 444, 130);
    for (let i = 0; i < 14; i++) owDecor(i % 3 ? 'flower' : 'candy', 'meadow', 30 + rnd() * 1060, 470 + rnd() * 110, 32 + rnd() * 10);
    IN_LANDS.forEach((x, i) => { shape(rectPts(x - 3, 432, x + 3, 470), '#a9744f', { gap: 4 }); shape(rectPts(x - 22, 414, x + 22, 438), '#ffd8a8', { gap: 4 }); txt(String(i + 1), x, 433, 20, '#2b1a4a', 0); });
  }
  /** the colour layer without its colour: a cool, dull grey (built once from the finished colour layer) */
  function inGreyOf(src) {
    const c = new OffscreenCanvas(src.width, src.height), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(src, 0, 0);
    const im = x.getImageData(0, 0, c.width, c.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;
      d[i] = l * 0.74 + 24; d[i + 1] = l * 0.78 + 28; d[i + 2] = l * 0.9 + 40;
    }
    x.putImageData(im, 0, 0); flushCtx(x);
    return c;
  }
  /** the night layer under the lords' dark tint (beat 3): the tint is baked in once instead of a full-screen alpha fill every frame */
  function inDimOf(src) {
    const c = new OffscreenCanvas(src.width, src.height), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(src, 0, 0); x.fillStyle = 'rgba(30,0,50,.18)'; x.fillRect(0, 0, c.width, c.height); flushCtx(x);
    return c;
  }
  /** a cast sprite as a dark cut-out (same layout as the sprite, so drawChar takes it): built once per sprite, only from the real sprite (not the placeholder) */
  const inSilC = new Map();
  function inSil(spr) {
    if (!spr || spr.ph) return spr;
    let s = inSilC.get(spr);
    if (!s) {
      const v = spr.v.map(pair => {
        const c0 = pair[0], c = new OffscreenCanvas(c0.width, c0.height), x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(c0, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#140a28'; x.fillRect(0, 0, c.width, c.height); flushCtx(x);
        return [c, c];
      });
      s = { px: spr.px, v, float: spr.float }; inSilC.set(spr, s);
    }
    return s;
  }
  const inFeatherSpr = () => propSprite('inFeather', 100, () => {
    shape(ellR(100, 104, 26, 76, 0), '#d8a765', { gap: 5, tint: 'b0' });
    shape(ellR(100, 118, 12, 50, 0), '#f3d9a8', { gap: 4, tint: 'b0' });
    line([[100, 22], [100, 184]], '#7a4b22', 3.6);
    for (let k = 0; k < 4; k++) { line([[100, 76 + k * 24], [84, 58 + k * 24]], '#7a4b22', 2); line([[100, 76 + k * 24], [116, 58 + k * 24]], '#7a4b22', 2); }
  });
  const paintBeam = (x, w, h) => {   // the spotlight from the ceiling: a cone, brighter towards the floor
    const gr = x.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, 'rgba(255,246,200,0)'); gr.addColorStop(0.3, 'rgba(255,240,170,.16)'); gr.addColorStop(1, 'rgba(255,226,130,.30)');
    x.fillStyle = gr;
    for (let k = 0; k < 4; k++) {   // 4 nested cones = a soft edge (brighter core)
      const f = 1 - k * 0.2, c = w / 2, hw = w * 0.1 * f, bw = w / 2 * f;
      x.beginPath(); x.moveTo(c - hw, 0); x.lineTo(c + hw, 0); x.lineTo(c + bw, h); x.lineTo(c - bw, h); x.closePath(); x.fill();
    }
  };
  const inQ = v => Math.max(16, Math.round(v * sc / 16) * 16);
  function inFeathers(tt, t0, a) {
    const spr = inFeatherSpr().v[0][0], q = smf(tt, 10);
    for (let i = 0; i < 11; i++) {
      const u = (tt - t0 - hz(i, 21) * 1.1) / 2.6;
      if (u <= 0 || u >= 1) continue;
      const x = 110 + hz(i, 22) * 740 + Math.sin(q * 1.9 + i * 2.1) * 46 + u * 40, y = -50 + u * 580, sz = 66 + hz(i, 23) * 40;
      g.save(); g.translate(x, y); g.rotate(Math.sin(q * 2.2 + i) * 0.9 + i); g.globalAlpha = a * (u > 0.85 ? (1 - u) / 0.15 : 1);
      g.drawImage(spr, -sz / 2, -sz / 2, sz, sz); g.restore();
    }
  }
  /** over (sprite space, origin = feet): the owl's eyes and glasses. real = the coloured sprite is drawn (its own eyes), only the glare is added */
  function inCuFace(top, size, tt, real) {
    const k = size / 200, e = real ? 1 : smooth(clamp((tt - 2.7) / 0.25, 0, 1)), sw = clamp((tt - (real ? 3.75 : 3.0)) / 0.5, 0, 1);
    if (e <= 0) return;
    g.save();
    [80, 120].forEach((ex, n) => {
      const x = (ex - 100) * k, y = top + 98 * k;
      if (!real) {
        g.globalAlpha = (0.55 + 0.2 * Math.sin(smf(tt, 10) * 5)) * e; g.drawImage(glowSprite('#ffd43b'), x - 40 * k, y - 40 * k, 80 * k, 80 * k);
        g.globalAlpha = e; g.fillStyle = '#ffe066'; g.beginPath(); g.arc(x, y, 12 * k, 0, TAU); g.fill();
        g.fillStyle = '#140a28'; g.beginPath(); g.ellipse(x, y, 3.2 * k, 9 * k, 0, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(215,238,255,.85)'; g.lineWidth = 3.2 * k; g.beginPath(); g.arc(x, y, 18 * k, 0, TAU); g.stroke();
      }
      if (sw > 0 && sw < 1) {   // the glare crosses the lens
        g.globalAlpha = 1; g.save(); g.beginPath(); g.arc(x, y, 18 * k, 0, TAU); g.clip();
        g.fillStyle = 'rgba(255,255,255,.88)'; g.translate(x + (sw * 2 - 1) * 28 * k, y); g.rotate(0.6); g.fillRect(-4 * k, -32 * k, 8 * k, 64 * k); g.restore();
      }
      if (n === 0 && sw > 0.35 && sw < 1) {   // 4-point star on the left lens
        const s = (1 - Math.abs(sw - 0.65) / 0.35) * 24 * k;
        if (s > 1) { g.globalAlpha = 1; fill(starPts(x - 6 * k, y - 8 * k, s, s * 0.22, 4, 0), '#ffffff', 0); }
      }
    });
    g.restore();
  }
  function drawCu(o, t) {
    const tt = (o.T0 || 0) + Math.max(0, t), q = smf(tt, 12), kq = smf(tt, 8);
    inCur = 'lab';
    const lay = inLayerPeek('lab'), sk = tt > 2.1 && tt < 2.5 ? 1 - (tt - 2.1) / 0.4 : 0;
    g.save();
    if (sk) g.translate((hz(Math.floor(tt * 22), 5) - 0.5) * 10 * sk, (hz(Math.floor(tt * 22), 6) - 0.5) * 8 * sk);
    if (!lay) { g.fillStyle = IN_FILL.lab; g.fillRect(-20, -20, LW + 40, LH + 40); } else blitLayer(lay, 0, 0);
    if (tt < 1.4) {   // the last pixels of Lỗi 404 drift down
      for (let i = 0; i < 22; i++) {
        const u = (tt * 0.9 + hz(i, 31)) % 1, x = 330 + hz(i, 32) * 460, y = 80 + u * 380;
        g.globalAlpha = Math.max(0, 1 - tt / 1.4) * (1 - u * 0.5); g.fillStyle = IN_DIG[i % 6]; g.fillRect(Math.round(x), Math.round(y), 7, 7);
      }
      g.globalAlpha = 1;
    }
    const hop = i => (tt > 3.75 ? hopAt(kq, i * 0.3, 1.5, 22) : 0), land = tt > 2.1 && tt < 2.4;
    inKidAt(o, 0, 150, 470, tt, { lift: hop(0), sy: land ? 0.93 : 1 });
    inKidAt(o, 1, 282, 482, tt, { lift: hop(1), sy: land ? 0.93 : 1 });
    const dark = tt < 3.6 ? 0.74 * smooth(clamp(tt / 1.0, 0, 1)) : lerp(0.74, 0.42, smooth(clamp((tt - 3.6) / 0.6, 0, 1)));
    if (dark > 0.004) { g.fillStyle = 'rgba(14,6,34,' + dark.toFixed(3) + ')'; g.fillRect(-20, -20, LW + 40, LH + 40); }
    if (tt > 1.2) {   // the spotlight
      const ba = smooth(clamp((tt - 1.2) / 0.8, 0, 1)) * (tt > 3.6 ? 1 : 0.72) * (0.92 + 0.08 * Math.sin(q * 3));
      blitSnapped(sizedGlow('inBeam', inQ(300), inQ(600), paintBeam), CU_X, 300, ba, 'source-over');
      g.globalAlpha = 0.75 * ba; g.drawImage(glowSprite('#fff3bf'), CU_X - 150, CU_BASE - 22, 300, 60); g.globalAlpha = 1;
    }
    inFeathers(tt, 1.0, 1);
    // the owl: falls in as a silhouette, lands, eyes + glasses gleam, then the light shows him (full colour) holding the last shard
    const cuS = bossSprite('CU', IN_CU_S);
    if (tt > 1.45) {
      const u = clamp((tt - 1.45) / 0.65, 0, 1), fall = u < 1, y = lerp(-170, CU_BASE, u * u), after = tt - 2.1;
      const sq = after > 0 && after < 0.3 ? 0.18 * (1 - after / 0.3) : 0, pose = { id: 31, lift: 0, sx: 1 + sq * 0.7, sy: fall ? 1.1 : 1 - sq, rot: fall ? Math.sin(q * 3) * 0.12 : Math.sin(kq * 1.4) * 0.03 };
      if (fall) for (let k = 0; k < 5; k++) { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(CU_X + (k - 2) * 38 + hz(k, 3) * 10, y - 260 - hz(k, 4) * 60); g.lineTo(CU_X + (k - 2) * 38, y - 150); g.stroke(); }
      const real = smooth(clamp((tt - 3.6) / 0.25, 0, 1)), rs = Math.floor(real * 3) / 3;
      if (rs < 1) inChar(inSil(cuS), CU_X, y, CU_S, tt, Object.assign({ over: (top, size) => inCuFace(top, size, tt, false) }, pose));
      if (rs > 0) inChar(cuS, CU_X, y, CU_S, tt, Object.assign({ alpha: rs, over: (top, size) => inCuFace(top, size, tt, true) }, pose));
      if (after > 0 && after < 0.8) starBurst(CU_X, CU_BASE - 14, 100, 10, after / 0.8, ['#e5dcff', '#ffffff', '#d8a765'], 0);
    }
    if (tt > 3.6) {   // the last Ngọc Số shard (number 5) in his wing
      const s = inPop(tt, 3.6), sx = CU_X - 82, sy = CU_BASE - 112 + Math.sin(kq * 2.4) * 5;
      if (s) {
        g.globalAlpha = 0.85; g.drawImage(glowSprite(IN_ORB[4]), sx - 100 * s, sy - 100 * s, 200 * s, 200 * s); g.globalAlpha = 1;
        inShard(4, 62 * s, sx, sy, Math.sin(kq * 1.6) * 0.14, 1, s >= 1);
        starBurst(sx, sy, 70, 8, ((tt - 3.6) * 0.8) % 1, ['#ffffff', '#19e6c8', '#fff3bf'], kq);
      }
      const fl = tt < 3.95 ? 0.7 * (1 - (tt - 3.6) / 0.35) : 0;
      if (fl > 0.02) { g.fillStyle = 'rgba(255,255,255,' + fl.toFixed(2) + ')'; g.fillRect(-20, -20, LW + 40, LH + 40); }
      for (let i = 0; i < 2; i++) if (tt > 3.9 + i * 0.12) { g.save(); inkText('!', 150 + i * 132 + 6, 330 + i * 12 - Math.abs(Math.sin(kq * 5 + i)) * 7, 50, '#ff6b6b', 7); g.restore(); }
    }
    g.restore();
  }

  /* ---- the ending ---- */
  const END_FLY = [[-90, 380], [110, -90], [480, -100], [850, -90], [1050, 380]];   // where the 5 shards come from (the 5 areas)
  const END_JOIN = 2.7;
  function endPan(b, bt) { const k = smf(bt, 8); return b === 0 ? 60 : b === 1 ? Math.round(60 + 50 * smooth(clamp(k / 5.2, 0, 1))) : b === 2 ? 110 : 0; }
  function endRays(a, alpha) {   // light spreading from the gem
    const gr = smooth(clamp(a / 2.4, 0, 1)), q = smf(a, 10), L = 380 + 520 * gr;
    for (let k = 0; k < 10; k++) {
      const an = k / 10 * TAU + q * 0.12, w = 0.07 + 0.02 * Math.sin(q * 2 + k);
      g.beginPath(); g.moveTo(GX, GY); g.lineTo(GX + Math.cos(an - w) * L, GY + Math.sin(an - w) * L); g.lineTo(GX + Math.cos(an + w) * L, GY + Math.sin(an + w) * L); g.closePath();
      g.fillStyle = 'rgba(255,240,170,' + (0.20 * alpha * gr).toFixed(3) + ')'; g.fill();
    }
    g.lineWidth = 6;
    for (let k = 0; k < 3; k++) {
      const u = ((a * 0.42 + k / 3) % 1), r = 60 + u * 700 * gr;
      g.strokeStyle = 'rgba(255,246,190,' + (0.65 * alpha * (1 - u) * gr).toFixed(3) + ')'; g.beginPath(); g.arc(GX, GY, r, 0, TAU); g.stroke();
    }
  }
  function endCast(o, bt, P, hopF) {   // P: [[who (cast index | 'cu'), x, base, size, flip]]
    P.forEach((p, n) => {
      const lift = hopF ? hopF(n) : 0;
      if (p[0] === 'cu') inChar(bossSprite('CU', IN_CU_S), p[1], p[2], p[3], bt, { id: 31, lift: lift, flip: p[4] });
      else inKidAt(o, p[0], p[1], p[2], bt, { size: p[3], lift: lift, flip: p[4] });
    });
  }
  function endConfetti(bt, n, t0) {
    const q = smf(bt, 8);
    for (let i = 0; i < n; i++) {
      if (bt <= t0 + i * 0.05) continue;
      const y = ((q * (60 + (i % 4) * 14) + i * 61) % 700) - 60, x = 30 + i * (900 / n) + Math.sin(q * 2 + i) * 14;
      inDigit(i % 4 === 3 ? ['+', '=', '×', '−'][(i >> 2) % 4] : String(i % 10), x, y, 30, IN_DIG[i % 6], Math.sin(q * 3 + i) * 0.6, 1);
    }
  }
  const END_ROW0 = [[2, 120, 474, 140, 1], [1, 290, 480, 150, 1], [0, 480, 472, 170, 1], [3, 660, 480, 140, -1], ['cu', 830, 470, 190, -1]];
  function endBeat0(bt, o) {
    const q = smf(bt, 8), R = GR, jn = bt - END_JOIN;
    g.fillStyle = 'rgba(30,24,70,' + (0.34 * (1 - smooth(clamp(jn / 1.2, 0, 1)))).toFixed(3) + ')'; g.fillRect(-20, -20, LW + 40, LH + 40);
    for (let i = 0; i < 5; i++) {   // the 5 shards fly in from the 5 areas
      const t0 = 0.3 + i * 0.12, u = clamp((bt - t0) / 1.9, 0, 1), e = smooth(u), c = inShardC(i, R);
      const x = lerp(END_FLY[i][0], GX + c[0], e), y = lerp(END_FLY[i][1], GY + c[1], e) - Math.sin(u * PI) * 70;
      if (bt < END_JOIN) {
        g.globalAlpha = 0.8; g.drawImage(glowSprite(IN_ORB[i]), x - 66, y - 66, 132, 132);
        for (let k = 1; k <= 3; k++) {   // a short trail
          const u2 = clamp(u - k * 0.05, 0, 1), e2 = smooth(u2);
          g.globalAlpha = 0.28 / k; g.drawImage(glowSprite(IN_ORB[i]), lerp(END_FLY[i][0], GX + c[0], e2) - 30, lerp(END_FLY[i][1], GY + c[1], e2) - Math.sin(u2 * PI) * 70 - 30, 60, 60);
        }
        g.globalAlpha = 1;
        inShard(i, R, x, y, (1 - e) * (3 + i) * (i % 2 ? 1 : -1), 1, true);
      }
    }
    if (bt >= END_JOIN) { endRays(jn, 1); inGem(bt - END_JOIN, 0, { x: GX, y: GY, r: R, num: true }); }
    const fl = jn > -0.05 && jn < 0.5 ? 0.85 * (1 - Math.max(0, jn) / 0.5) : 0;
    if (fl > 0.02) { g.fillStyle = 'rgba(255,255,255,' + fl.toFixed(2) + ')'; g.fillRect(-20, -20, LW + 40, LH + 40); }
    endCast(o, bt, END_ROW0, n => (bt > END_JOIN + 0.3 ? hopAt(q, n * 0.2, 1.1, 16) : 0));
  }
  function endBeat1(bt, o) {
    const q = smf(bt, 8), sweep = -30 + 1040 * smooth(clamp(bt / 4.4, 0, 1));
    endRays(3, 0.9);
    inGem(bt, 0, { x: GX, y: GY, r: GR, num: true });
    if (sweep > 0 && sweep < 1000) {
      blitSnapped(sizedGlow('inBand', inQ(170), inQ(640), paintGlowAt('#fff3bf')), sweep, 300, 0.85, 'source-over');
      for (let k = 0; k < 5; k++) { const y = 120 + hz(k + Math.floor(bt * 6), 7) * 360; sparkle(sweep + (hz(k, 8) - 0.5) * 60, y, 7 + hz(k, 9) * 7, '#ffffff'); }
    }
    [['1 + 2 = 3', 190, 300], ['5 − 2 = 3', 480, 322], ['4 × 2 = 8', 780, 296]].forEach((e, i) => {   // the numbers are right again
      const s = inPop(bt, 1.6 + i * 1.1);
      if (!s) return;
      g.save(); g.translate(e[1], e[2] + Math.sin(q * 1.6 + i) * 4); g.scale(s, s); g.rotate((i - 1) * 0.04); inkText(e[0], 0, 0, 38, '#fff3bf', 8); g.restore();
    });
    endCast(o, bt, END_ROW0, n => (sweep > END_ROW0[n][1] + 20 ? hopAt(q, n * 0.2, 1.1, 18) : 0));
  }
  function endBeat2(bt, o) {
    const q = smf(bt, 8), s0 = inPop(bt, 0.1);
    if (s0) inGem(bt, 0, { x: GX, y: 92, r: 50 * s0, num: true });
    const FX = [[200, 150], [760, 120], [480, 230], [120, 270], [860, 260], [330, 100]];
    FX.forEach((f, k) => { const a = (bt - 0.5 - k * 0.8) / 1.3; if (a > 0 && a < 1) starBurst(f[0], f[1], 100, 12, a, ['#ffd43b', '#ff8fb8', '#74c0fc', '#ffffff'], k); });
    endConfetti(bt, 22, 0.2);
    // the hero and the rival jump together, the friends and Thầy Cú cheer
    endCast(o, bt, [[2, 120, 452, 150, 1], [1, 300, 462, 170, 1], [0, 490, 468, 200, 1], [3, 660, 462, 150, -1], ['cu', 820, 458, 200, -1]],
      n => hopAt(q, n < 2 ? 0.1 : n * 0.23, n < 2 ? 1.5 : 1.1, n === 0 ? 40 : 24));
  }
  function endMedal(bt, x, y) {   // the rank S badge
    const s = inPop(bt, 0.3), q = smf(bt, 8);
    if (!s) return;
    g.save(); g.translate(x, y + Math.sin(q * 2) * 5); g.scale(s, s); g.rotate(Math.sin(q * 1.6) * 0.05);
    g.globalAlpha = 0.8; g.drawImage(glowSprite('#ffe066'), -120, -120, 240, 240); g.globalAlpha = 1;
    const st = starPts(0, 0, 80, 42, 5);
    fill(st, '#ffd43b', 0); line(st, INK, 5, true);
    g.beginPath(); g.arc(0, 4, 33, 0, TAU); g.fillStyle = '#ff8fb8'; g.fill(); g.lineWidth = 4; g.strokeStyle = INK; g.stroke();
    inkText('S', 0, 4, 54, '#fffaf0', 9);
    g.restore();
  }
  function endBeat3(bt, o) {
    const q = smf(bt, 8);
    endConfetti(bt, 20, 0.4);
    endCast(o, bt, [[2, 110, 440, 130, 1], [3, 850, 440, 130, -1], [1, 270, 452, 170, 1], ['cu', 700, 448, 210, -1], [0, 480, 462, 230, 1]],
      n => (n === 4 ? hopAt(q, 0.2, 1.0, 14) : bt > 1.0 ? hopAt(q, n * 0.25, 1.2, 18) : 0));
    endMedal(bt, 480, 118);
    if (bt > 0.5 && bt < 2.2) starBurst(480, 118, 120, 12, (bt - 0.5) / 1.7, ['#ffffff', '#ffd43b', '#ff8fb8'], q);
  }
  function endBeat4(bt, o) {
    const q = smf(bt, 8), s = inPop(bt, 0.15);
    endConfetti(bt, 24, 0.1);
    endCast(o, bt, [[2, 130, 384, 150, 1], [1, 310, 390, 160, 1], [0, 490, 392, 200, 1], [3, 665, 390, 150, -1], ['cu', 830, 386, 190, -1]],
      n => hopAt(q, n * 0.19, 0.9, n === 2 ? 22 : 14));
    if (s) {
      g.save(); g.translate(480, 100); g.rotate(Math.sin(smf(bt, 6) * 2) * 0.025); g.scale(s, s);
      inkText('HẾT', 5, 6, 130, '#ff8fb8', 22); inkText('HẾT', 0, 0, 130, '#ffd43b', 18);
      g.restore();
    }
    for (let k = 0; k < 4; k++) { const a = (bt - 0.8 - k * 1.1) / 1.4; if (a > 0 && a < 1) starBurst([140, 820, 330, 640][k], [190, 170, 230, 210][k], 80, 10, a, ['#ffd43b', '#ff8fb8', '#74c0fc', '#ffffff'], k); }
  }
  function drawEnd(o, t) {
    const b = clamp(o.beat | 0, 0, 4), bt = Math.max(0, t), nm = IN_END_BG[b], pan = endPan(b, bt);
    inCur = nm;
    const lay = inLayerPeek(nm), one = Math.round(IN_W * sc) * Math.round(LH * sc) * 4;
    const nx = b < 2 ? 'kingdom' : b === 2 ? 'title' : '';
    if (nx && !inLayers.has(nx) && inBytes + one <= IN_BUDGET) inQueue(nx, false);
    if (!lay) { g.fillStyle = IN_FILL[nm]; g.fillRect(-20, -20, LW + 40, LH + 40); } else blitLayer(lay, -pan, 0);
    if (b === 1) {   // the colour wave: the colour layer, clipped to what the light has reached
      const col = inLayers.get('kingdom'), sx = -30 + 1040 * smooth(clamp(bt / 4.4, 0, 1));
      if (col) { col.used = ++inTick; g.save(); g.beginPath(); g.rect(0, 0, Math.max(0, sx), LH); g.clip(); blitLayer(col.c, -pan, 0); g.restore(); }
    }
    if (b === 0) endBeat0(bt, o); else if (b === 1) endBeat1(bt, o); else if (b === 2) endBeat2(bt, o); else if (b === 3) endBeat3(bt, o); else endBeat4(bt, o);
    const fa = clamp(1 - bt / 0.3, 0, 1);
    if (fa > 0.003 && b !== 1) { g.fillStyle = 'rgba(255,250,240,' + fa.toFixed(3) + ')'; g.fillRect(-20, -20, LW + 40, LH + 40); }
  }

  /* ========================= ICONS ========================= */
  /** what: {hero:'H23'|oldId} | {boss:'V40'|'CU'|oldId} | {mob:{sprite:'V08',tier}|oldMobLook} | {weapon:{type, rarity 0..4}}.
   *  glow (message-level `glow:true` or what.glow): rarity-coloured halo + rays behind the item (fusion reveal). */
  function makeIcon(what, size, glow) {
    size = Math.max(16, size | 0 || 96);
    const c = new OffscreenCanvas(size, size), prev = ctx;
    ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.setTransform(size / 200, 0, 0, size / 200, 0, 0);
    const hc = what.hero ? heroCode(what.hero) : '';
    T = ((hc && T_OVERRIDE[hc]) || (what.hero && T_OVERRIDE[what.hero]) || [0.3])[0]; BLINK = false; seed = 7;
    // character portraits (dialog, HUD, hero select): the pale look came from the crayon recipe at small size: a 40 % colour wash on a paper base, ink lines
    // thinner than 1 px after scaling, and the wax grain scraping ~1/3 of every pixel (ink included). Portraits get a strong wash, bolder outlines and a light grain.
    const chr = !!(what.hero || what.boss || what.mob), s0 = size / 200;
    const k0 = OUTLINE_K, w0 = WASH;
    if (chr) { OUTLINE_K = clamp(0.9 / s0, 1.2, 2.2); WASH = 0.62; }
    try {
      if (glow || what.glow) {
        const col = what.weapon ? RARITY_COL[clamp(what.weapon.rarity | 0, 0, 4)] : '#ffd43b';
        const gr = ctx.createRadialGradient(100, 100, 6, 100, 100, 100);
        gr.addColorStop(0, rgba(col, 0.9)); gr.addColorStop(0.45, rgba(col, 0.5)); gr.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = gr; ctx.fillRect(0, 0, 200, 200);
        ctx.strokeStyle = rgba(mix(col, '#ffffff', 0.5), 0.8); ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
        for (let i = 0; i < 16; i++) { const an = i / 16 * TAU, r0 = 62 + (i % 2) * 6, r1 = 90 + (i % 3) * 5; ctx.moveTo(100 + Math.cos(an) * r0, 100 + Math.sin(an) * r0); ctx.lineTo(100 + Math.cos(an) * r1, 100 + Math.sin(an) * r1); }
        ctx.stroke();
      }
      if (what.hero) (castDraw(hc) || HERO_DRAW[what.hero] || fallbackDraw)();
      else if (what.boss) (castDraw(what.boss) || BOSS_DRAW[what.boss] || fallbackDraw)();
      else if (what.mob) { if (what.mob.sprite) (castDraw(what.mob.sprite) || fallbackDraw)(); else drawMob(what.mob); }
      else if (what.weapon) {
        if (what.weapon.type !== 'mystery') { ctx.translate(100, 100); ctx.rotate(0.62); ctx.scale(0.82, 0.82); ctx.translate(-100, -100); }
        drawWeapon(what.weapon.type, what.weapon.rarity | 0);
      }
    } catch (e) { console.error('icon error', e && e.message); }
    OUTLINE_K = k0; WASH = w0;
    waxGrain(ctx, size, size, 0, 'destination-out', chr ? 0.3 : 1, Math.max(0.6, Math.min(grainScale * 1.2, grainScale * size / 300)));
    flushCtx(ctx);
    ctx = prev;
    return c;
  }

  /* ========================= FRAME LOOP ========================= */
  let tOverride = null, firstDraw = null;
  let cost = 4, FPS = 30, effFps = 30, rafSeen = false, lastTs = 0, lastFrameAt = 0, frames = 0, drawSum = 0, drawN = 0;
  /* device tier (js/perftier.js, a copy of PerfTier travels with the worker): decides the FPS the governor starts at, whether 60 is allowed and, on 'low', how much of the
     heaviest effects is drawn (LOWFX). tier comes from ?tier= / the cached value / the start-up benchmark below, and is refined from the real cost every ~30 s of play. */
  let tier = 'mid', tierSrc = 'default', tierPin = false, fpsCeil = 60, benchScore = 0, benchMs = 0, hwPrior = 0;
  const boostSt = PerfTier.boostNew();   // attack / cast windows run at 60 while their frames fit (PerfTier.boostStep); effFps = what the loop uses, FPS = the governor's cap
  let calmN = 0, hotN = 0, slowN = 0, bpHotN = 0, sinceSkip = 99, no60Until = 0, bpRate = 0, bpSkips = 0, winSum = 0, winN = 0, winAt = 0, downs60 = 0;
  const PLAY_WIN_MS = 30000;
  const RES_LOW = 0.75;
  let resK = 1;
  let LOWFX = false;   // true while tier === 'low': fewer particles / smaller glows in the hit bursts, the orb shatter and the intro (high / mid draw exactly as before)
  function setTier(t, src, startFps) {
    tier = t; tierSrc = src; LOWFX = t === 'low';
    const rk = LOWFX ? RES_LOW : 1;   // low tier: the backing store is 0.75x per side (the page scales it up): ~44 % fewer pixels to rasterise
    if (rk !== resK) { resK = rk; if (cv && sizedOnce) applySize({ cssW: cssW, cssH: cssH, dpr: lastDpr }, true); }
    if (startFps) { FPS = Math.min(PerfTier.startFps(t), fpsCeil); calmN = 0; hotN = 0; }
    else if (t !== 'high') FPS = Math.min(FPS, 30);   // demoted from high: leave 60 (the governor takes it from here)
  }
  /* start-up benchmark: ~12 synthetic frames shaped like a busy battle frame (a big backdrop blit, 9 sprite blits, 2 additive glows, ~22 ellipse / polyline strokes,
     2 outlined texts, then a read-back flush) drawn on a scratch canvas of the real backing size. 35th-percentile ms x SLOW (test hook) = the score (same units as `cost`). */
  function runBench() {
    const t00 = performance.now();
    let sc2 = null, x = null, big = null, spr = null, gl = null;
    try {
      const W = Math.max(64, bw), H = Math.max(64, bh), s = Math.max(0.2, Math.min(W / LW, H / LH));
      sc2 = new OffscreenCanvas(W, H); x = sc2.getContext('2d', { willReadFrequently: true, alpha: false });
      big = new OffscreenCanvas(W, H); const bg = big.getContext('2d', { willReadFrequently: true });
      bg.fillStyle = '#8ce99a'; bg.fillRect(0, 0, W, H); bg.fillStyle = '#69db7c'; for (let i = 0; i < 40; i++) bg.fillRect((i * 97) % W, (i * 53) % H, 60 * s, 40 * s);
      const sw = Math.max(8, Math.round(160 * s)); spr = new OffscreenCanvas(sw, sw); const sg = spr.getContext('2d', { willReadFrequently: true });
      sg.fillStyle = '#ffd43b'; sg.beginPath(); sg.arc(sw / 2, sw / 2, sw * 0.42, 0, TAU); sg.fill(); sg.strokeStyle = INK; sg.lineWidth = 5 * s; sg.stroke();
      const gw = Math.max(16, Math.round(300 * s)); gl = new OffscreenCanvas(gw, gw); const gg = gl.getContext('2d', { willReadFrequently: true });
      const gr = gg.createRadialGradient(gw / 2, gw / 2, 2, gw / 2, gw / 2, gw / 2); gr.addColorStop(0, 'rgba(255,220,120,.9)'); gr.addColorStop(1, 'rgba(255,220,120,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, gw, gw);
      flushCtx(x); flushCtx(bg); flushCtx(sg); flushCtx(gg);
      const times = [];
      for (let it = 0; it < 14 && (it < 6 || performance.now() - t00 < 500); it++) {
        const a0 = performance.now();
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
        x.fillStyle = PAPER; x.fillRect(0, 0, W, H);
        x.drawImage(big, 0, 0);
        x.setTransform(s, 0, 0, s, 0, 0);
        for (let i = 0; i < 9; i++) {
          x.save(); x.globalAlpha = 0.6 + (i % 3) * 0.2; x.translate(80 + (i * 53) % 800, 120 + (i * 37) % 380); if (i % 4 === 0) x.rotate(0.3 + i * 0.05);
          x.drawImage(spr, -80, -80, 120, 120); x.restore();
        }
        x.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 2; i++) { x.globalAlpha = 0.8; x.drawImage(gl, 240 + i * 280, 150 + (i % 2) * 120, 220, 220); }
        x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
        x.lineCap = 'round'; x.lineJoin = 'round';
        for (let i = 0; i < 22; i++) {
          x.beginPath();
          if (i % 5 === 0) { x.moveTo(40 + i * 20, 60); for (let k = 1; k < 24; k++) x.lineTo(40 + i * 20 + k * 11, 60 + Math.sin(k * 0.7 + i) * 30 + k * 6); }
          else x.ellipse(60 + (i * 71) % 840, 90 + (i * 43) % 420, 26 + (i % 5) * 9, 18 + (i % 4) * 7, i * 0.2, 0, TAU);
          if (i % 2) { x.fillStyle = i % 3 ? '#fff3bf' : '#a5d8ff'; x.fill(); }
          x.strokeStyle = INK; x.lineWidth = 3 + (i % 3) * 2; x.stroke();
        }
        x.font = '700 44px sans-serif'; x.textAlign = 'center'; x.lineWidth = 7; x.strokeStyle = INK; x.fillStyle = '#ffffff';
        for (let i = 0; i < 2; i++) { x.strokeText('12+' + i, 200 + i * 190, 300 + (i % 2) * 40); x.fillText('12+' + i, 200 + i * 190, 300 + (i % 2) * 40); }
        flushCtx(x);
        const d = performance.now() - a0;
        if (it >= 2) times.push(d);   // the first two iterations warm up the raster pipeline
      }
      times.sort((p, q) => p - q);
      benchScore = times.length ? times[Math.floor((times.length - 1) * 0.35)] * SLOW : 0;   // the 35th percentile: a burst of other work on the device does not make it look slower
    } catch (e) { benchScore = 0; console.error('bench failed: ' + (e && e.message)); }
    sc2 = x = big = spr = gl = null;
    benchMs = performance.now() - t00;
    return benchScore;
  }
  let benchTries = 0;
  function tryBench() {
    if (stopped) return;
    if ((paused || !scene) && benchTries++ < 40) { setTimeout(tryBench, 500); return; }   // not while hidden / before the first scene
    const sco = runBench();
    const t = PerfTier.classify(sco, hwPrior);
    if (!tierPin) setTier(t, 'bench', true);
    postTier('bench');
  }
  function postTier(src) {
    post({ type: 'tier', tier: tier, score: Math.round(benchScore * 10) / 10, cost: winN ? winSum / winN : cost, src: src, benchMs: Math.round(benchMs) });
  }
  /* ~30 s of play (or the page being hidden): fold the measured steady cost into the tier and hand the result to the page (it caches it) */
  function playWindow(final) {
    if (!winN || (final && winN < 60)) { winSum = 0; winN = 0; winAt = 0; return; }
    if (!tierPin) { const t = PerfTier.refine(tier, { cost: winSum / winN, n: winN }); if (t !== tier) setTier(t, 'play', false); }
    postTier('play');
    winSum = 0; winN = 0; winAt = 0;
  }
  /* bitmap mode (Android WebView): we draw into our OWN OffscreenCanvas and ship every frame to the page as an
     ImageBitmap; the page shows it on the visible canvas. No transferControlToOffscreen placeholder is involved. */
  let FTMSG = false;   // preview page (?debug&pv): in transfer mode the worker reports each drawn frame ({type:'ft'}) so the page can graph the frame times
  let bmpMode = false, benching = false, inflight = 0, lastPostAt = 0, totalFrames = 0, sentFirst = false, lastDpr = 1, lowMem = false;
  const hasRaf = typeof self.requestAnimationFrame === 'function';
  /* test hook (init message slow:N): busy-wait so every unit of worker work takes N times longer = a phone N times slower than this PC */
  let SLOW = 1, spunMs = 0;
  function slowDown(s0, spun0) {
    if (SLOW <= 1) return;
    const real = performance.now() - s0 - (spunMs - spun0), until = performance.now() + real * (SLOW - 1);
    spunMs += real * (SLOW - 1);
    while (performance.now() < until) { /* spin */ }
  }

  function frame() {
    if (!g || paused || stopped) return;
    const t0 = performance.now(), spun0 = spunMs;
    if (bmpMode && !benching && inflight >= 2) { // the page has not shown the last frames yet: do not pile up 9 MB bitmaps
      if (t0 - lastPostAt > 1500) inflight = 0; else { lastFrameAt = t0; if (totalFrames > 60) bpRate = bpRate * 0.98 + 0.02; bpSkips++; sinceSkip = 0; return; }
    }
    bpRate *= 0.98;   // share of recent frame slots lost to page back-pressure (the 60 FPS rule watches it)
    lastFrameAt = t0;
    ctx = g;
    if (bmpMode) { // transferToImageBitmap() leaves an empty canvas: repaint the letterbox colour every frame
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      g.fillStyle = PAPER; g.fillRect(0, 0, bw, bh);
    }
    g.setTransform(sc, 0, 0, sc, ox, oy);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    buildMs = 0; drawing = true; atkHold = false;
    const age = scene && typeof scene.w === 'number' ? (performance.timeOrigin + t0 - scene.w) / 1000 : NaN;   // seconds since the page stamped this scene (wall clock: immune to the message sitting in a busy event loop)
    const t = tOverride !== null ? tOverride : scene && typeof scene.t === 'number' ? scene.t + (scene.k === undefined ? 1 : scene.k) * Math.min(0.1, age >= -0.05 && age < 5 ? Math.max(0, age) : (t0 - sceneAt) / 1000) : t0 / 1000;   // (scene.k: debug only, the game's clock scale: 0 while held, speed= when slowed)
    seed = 1000 + boilIdx(t) * 7919; // same jitter for the whole boil period
    BLINK = false;
    try {
      if (scene && scene.mode === 'map' && scene.map) drawMap(scene.map, t);
      else if (scene && scene.mode === 'battle' && scene.battle) drawBattle(scene.battle, t);
      else if (scene && scene.mode === 'overworld' && scene.ow) drawOverworld(scene.ow, t);
      else if (scene && scene.mode === 'intro' && scene.intro) drawIntro(scene.intro, t);
      else { g.fillStyle = PAPER; g.fillRect(0, 0, LW, LH); }
    } catch (e) { console.error('frame error', e && e.stack); post({ type: 'error', msg: String(e && e.stack) }); }
    drawing = false;
    const tA = performance.now();
    try { g.getImageData(0, 0, 1, 1); } catch (e) { /* flush so the measured cost includes rasterisation */ }
    const tB = performance.now();
    if (SLOW > 1) slowDown(t0, spun0);
    if (bmpMode) {
      try {
        const bmp = cv.transferToImageBitmap();
        if (benching) bmp.close();
        else { inflight++; lastPostAt = performance.now(); post({ type: 'frame', bitmap: bmp, n: totalFrames + 1 }, [bmp]); }
      } catch (e) { post({ type: 'fatal', msg: 'transferToImageBitmap: ' + (e && e.message) }); paused = true; }
    }
    totalFrames++;
    if (FTMSG && !bmpMode) post({ type: 'ft', t: Math.round((performance.timeOrigin + performance.now()) * 10) / 10, n: totalFrames });
    if (!sentFirst) { sentFirst = true; post({ type: 'firstframe', bmp: bmpMode }); }
    const dt = performance.now() - t0;
    // the governor sees the steady drawing cost: a one-off cache build (sync mode) is not a reason to drop to 15 FPS for a few seconds
    if (totalFrames > 4 || SLOW > 1) cost = cost * 0.85 + Math.max(1, dt - buildMs) * 0.15;   // (the first frame is the cold start: 100-300 ms of one-off set-up, not a speed sample)
    if (scene && firstDraw === null) firstDraw = dt;
    drawSum += dt; drawN++; frames++;
    // the FPS ladder (PerfTier.nextFps): slower at once; faster only when clearly fast again (no 15 <-> 20 flapping); 60 only on the 'high' tier while the cost stays under ~6 ms
    // and (bitmap mode) the page keeps up with the frames; it is left when the cost stays over ~12 ms for 24 frames or the page stays behind for 30 frames, and not tried again for 10 s
    calmN = cost < PerfTier.FPS_UP60 && bpRate < PerfTier.BP_UP ? calmN + 1 : 0;
    hotN = cost > PerfTier.FPS_DOWN60 ? hotN + 1 : 0;
    slowN = cost > PerfTier.DOWN20 ? slowN + 1 : 0;
    sinceSkip++;
    bpHotN = bpRate > PerfTier.BP_DOWN && sinceSkip < 12 ? bpHotN + 1 : 0;   // (the page is STILL skipping: a one-off stall of the page - e.g. a 0.5 s main-thread hitch - leaves bpRate high for a while, it decays, and is no reason to leave 60)
    const nf = totalFrames < 8 ? FPS : Math.min(fpsCeil, PerfTier.nextFps(FPS, cost, { tier: tier, calm: calmN >= PerfTier.CALM_FRAMES, bp: bpRate, lock: performance.now() < no60Until, hot: hotN, slowN: slowN, bpHot: bpHotN }));   // (the first frames are warm-up: no decisions)
    if (nf !== FPS && PERF) PERF.push(['gov ' + FPS + '>' + nf, Math.round(cost * 10) / 10, Math.round(performance.timeOrigin + t0), 'hot=' + hotN, 'bp=' + Math.round(bpRate * 100) / 100]);
    if (nf !== FPS) { if (FPS === 60) { no60Until = performance.now() + PerfTier.LOCK60_MS; downs60++; } FPS = nf; calmN = 0; hotN = 0; }
    effFps = benching || !scene ? FPS : PerfTier.boostStep(boostSt, { kind: scene.mode === 'battle' && scene.battle ? PerfTier.boostKind(scene.battle.orb, t) : '', base: FPS, cost: cost, dt: Math.max(1, dt - buildMs), now: performance.now(), bpHot: bpHotN });
    if (!benching && scene) { const ww = FPS / effFps; winSum += Math.max(1, dt - buildMs) * ww; winN += ww; if (!winAt) winAt = t0; else if (t0 - winAt > PLAY_WIN_MS) playWindow(false); }   // (ww: a boosted / held window weighs per second like the rest of play: twice as many attack frames at 60 must not tip the 30 s tier refine)
    if (ASYNC && (jobsHi.length || jobsLo.length)) { // queued cache builds: a few ms after each frame, more when the frame was cheap
      const p0 = performance.now(), sp0 = spunMs;
      pumpJobs(Math.max(0, Math.min(30, 1000 / effFps - dt - 6)) / SLOW);   // (SLOW = test hook: the budget is device time)
      if (SLOW > 1) slowDown(p0, sp0);
    }
    if (PERF) PERF.push(['F' + effFps, Math.round(dt * 10) / 10, Math.round(performance.timeOrigin + t0), scene ? scene.mode : '-', Math.round((tA - t0) * 10) / 10, Math.round((tB - tA) * 10) / 10, Math.round((performance.now() - tB) * 10) / 10, bpSkips, Math.round(bpRate * 100)]);
  }
  // rAF is the normal driver. If it stalls (headless Chrome fires it once, then goes silent while the page is
  // not presented) the watchdog below switches to a setTimeout loop; any later rAF callback switches back.
  let fallback = false, stopped = false, ivWatch = 0, ivStats = 0;
  function loop(ts) {
    if (stopped) return;
    rafSeen = true; fallback = false;
    self.requestAnimationFrame(loop);
    if (ts - lastTs < 1000 / effFps - 3) return;
    lastTs = ts;
    frame();
  }
  function timerLoop() {
    if (!fallback || stopped) return;
    frame();
    setTimeout(timerLoop, paused ? 250 : 1000 / effFps);
  }
  function startLoop(statsMs) {
    frame();
    if (hasRaf) self.requestAnimationFrame(loop);
    ivWatch = setInterval(() => { // watchdog: no frame for 500 ms while not paused -> rAF is not firing
      if (!stopped && !fallback && !paused && performance.now() - lastFrameAt > 500) { fallback = true; timerLoop(); }
    }, 250);
    ivStats = setInterval(() => {
      post({ type: 'stats', avgMs: drawN ? drawSum / drawN : 0, fps: frames * 1000 / statsMs, FPS, raf: rafSeen, total: totalFrames, bw: bw, bh: bh, dpr: lastDpr, bmp: bmpMode, lowMem: lowMem, tier: tier, tierSrc: tierSrc, score: Math.round(benchScore * 10) / 10, cost: Math.round(cost * 10) / 10, bp: Math.round(bpRate * 1000) / 1000, skips: bpSkips, inflight: inflight, downs60: downs60, eff: effFps, boosts: boostSt.boosts, aborts: boostSt.aborts, est: boostSt.est });
      drawSum = 0; drawN = 0; frames = 0;
      if (PERF && PERF.length) { post({ type: 'perf', rows: PERF.splice(0, PERF.length) }); }
    }, statsMs);
  }

  let sizedOnce = false;
  function applySize(m, force) {
    const ncw = m.cssW || cssW, nch = m.cssH || cssH;
    const d = Math.min(Math.max(m.dpr || 1, 1), 2), de = resK < 1 ? Math.max(1, d * resK) : d;   // de: effective backing scale (low tier: 0.75x, never below 1)
    const nbw = Math.max(1, Math.round(ncw * de)), nbh = Math.max(1, Math.round(nch * de));
    cssW = ncw; cssH = nch;
    // same backing size and dpr (system-bar / immersive resize events): keep every cache, no hitch
    if (sizedOnce && !force && nbw === bw && nbh === bh && d === lastDpr) return;
    sizedOnce = true;
    lastDpr = d;
    bw = nbw; bh = nbh;
    cv.width = bw; cv.height = bh;
    sc = Math.min(bw / LW, bh / LH);
    grainScale = Math.max(0.8, 0.667 * sc);
    ox = Math.round((bw - LW * sc) / 2); oy = Math.round((bh - LH * sc) / 2);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = PAPER; g.fillRect(0, 0, bw, bh); // letterbox colour (painted once)
    sprites = new Map(); spriteBytes = 0; backdrops = new Map(); glows = new Map(); sizedGl = new Map(); sizedBytes = 0; inkCache = new Map(); inkBytes = 0; atkPreKey = ''; warmKey = ''; stage = null;
    inLayers = new Map(); inBytes = 0; inCards = new Map(); inSilC.clear();   // (silhouettes are keyed by the old-scale sprites)
    owLayers = new Map(); owBytes = 0;   // overworld layers are rebuilt lazily at the new scale (layouts are kept)
    clearJobs(); preStages.clear(); grainFull = null; PH_ = null; emoReset();
    pendingIcons.forEach(queueIcon);
    if (stageMsg) stage = makeStage(stageMsg, true);
  }

  /* GPU/canvas context loss: the bitmap is gone, so rebuild every cache and redraw (applySize does both) */
  function watchContext() {
    try {
      cv.addEventListener('contextlost', () => { post({ type: 'log', level: 'error', text: 'canvas contextlost' }); });
      cv.addEventListener('contextrestored', () => {
        post({ type: 'log', level: 'error', text: 'canvas contextrestored: caches rebuilt' });
        try { applySize({ cssW: cssW, cssH: cssH, dpr: lastDpr }, true); } catch (e) { console.error('restore failed', e && e.message); }
      });
    } catch (e) { /* OffscreenCanvas without these events: nothing to do */ }
  }

  function runIcon(m) {
    const c = makeIcon(m.what || {}, m.size, !!m.glow);
    createImageBitmap(c).then(bmp => post({ type: 'icon', reqId: m.reqId, bitmap: bmp }, [bmp]), err => relay('error', 'icon bitmap: ' + (err && err.message)));
  }
  const pendingIcons = new Map();   // reqId -> message, until its job ran (a resize / context restore clears the queue: they are queued again)
  function queueIcon(m) {
    pendingIcons.set(m.reqId, m);
    addJob('icon|' + m.reqId, () => { pendingIcons.delete(m.reqId); runIcon(m); }, true, true, '');   // front: the page gives up on an icon after 6 s
  }
  const onMsg = e => { const s0 = performance.now(), sp0 = spunMs; onMsg0(e); if (SLOW > 1 && e.data && e.data.type !== 'ack') slowDown(s0, sp0); };
  const onMsg0 = e => {
    const m = e.data;
    switch (m.type) {
      case 'init':
        try {
          bmpMode = m.mode === 'bitmap';
          lowMem = !!m.lowMem;
          hwPrior = +m.prior || 0;
          tierPin = m.tierSrc === 'url';   // ?tier=: fixed for testing (no benchmark, no refining, FPS never above the tier's start value)
          if (tierPin) fpsCeil = PerfTier.startFps(m.tier);
          setTier(m.tier === 'low' || m.tier === 'high' ? m.tier : 'mid', m.tierSrc || 'default', true);
          if (m.perf) PERF = [];
          FTMSG = !!m.ft;
          PERF2 = +m.perf === 2;
          ASYNC = !!m.async;
          SLOW = +m.slow || 1;
          if (lowMem) { SPRITE_BUDGET = 48 * 1024 * 1024; INK_BUDGET = 8 * 1024 * 1024; SIZED_BUDGET = 12 * 1024 * 1024; OW_BUDGET = 16 * 1024 * 1024; IN_BUDGET = 20 * 1024 * 1024; EMO_BUDGET = 6 * 1024 * 1024; }
          cv = bmpMode ? new OffscreenCanvas(1, 1) : m.canvas;
          g = cv.getContext('2d', { willReadFrequently: true, alpha: false });
          if (!g) throw new Error('getContext(2d) returned null');
          watchContext();
          applySize(m);
          startLoop(m.statsMs || 2000); // statsMs: optional test hook (default 2 s)
          post({ type: 'ready', bmp: bmpMode, lowMem: lowMem, tier: tier, tierSrc: tierSrc });
          if (m.bench && !tierPin) setTimeout(tryBench, 800);   // no cached tier yet: measure the device while the first screen shows
        } catch (err) { post({ type: 'fatal', msg: 'init: ' + (err && (err.stack || err.message || err)) }); }
        break;
      case 'ack': if (inflight > 0) inflight--; break;
      case 'stop': stopped = true; paused = true; clearInterval(ivWatch); clearInterval(ivStats); break;   // main-thread instance replaced by a newer one
      case 'resize': if (cv) applySize(m); break;
      case 'bench': { // test hook: time n frames of the current scene back-to-back
        benching = true;
        for (let i = 0; i < 3; i++) { tOverride = (scene ? scene.t : 0) + i / 30; frame(); }
        let sum = 0; const per = [];
        for (let i = 0; i < m.n; i++) { tOverride = (scene ? scene.t : 0) + (i + 3) / 30; const s0 = performance.now(); frame(); const d = performance.now() - s0; sum += d; per.push(d); }
        tOverride = null; benching = false;
        per.sort((a, b) => a - b);
        post({ type: 'stats', bench: true, avgMs: sum / m.n, medMs: per[per.length >> 1], p90Ms: per[Math.floor(per.length * 0.9)], fps: 0, raf: rafSeen, firstMs: firstDraw });
        break;
      }
      case 'visibility': paused = !!m.hidden; if (paused) playWindow(true); break;   // (the page caches the tier as it was when the kid left)
      case 'prestage': {   // the stage the kid is about to enter (overworld panel): build its art as idle work
        if (!cv || !ASYNC || !m.stage) break;
        const key = stageKey(m.stage);
        if (!preStages.has(key) && !(stage && stage.key === key)) {
          if (preStages.size >= 2) { const old = preStages.keys().next().value; preStages.delete(old); cancelTag(old); }
          jobPre = key; wantHi = false;
          try { preStages.set(key, makeStage(m.stage, false)); queueWarm(m.warm, key); } finally { jobPre = ''; wantHi = true; }
        }
        break;
      }
      case 'stage': {
        stageMsg = m.stage;
        sizedGl = new Map(); sizedBytes = 0; inkCache = new Map(); inkBytes = 0; atkPreKey = ''; warmKey = '';   // per-stage caches (the ink warm-up guards with them)
        const key = stageKey(stageMsg), pre = preStages.get(key);
        onNewStage(key, new Set((stageMsg.decor || []).map(d => decorKey(d, stageMsg.theme || 'meadow'))));
        const pt0 = performance.now();
        if (cv) {
          preStages.clear(); cancelStale(key);   // other prestages / leftovers of the previous stage are dead weight now
          stage = pre || makeStage(stageMsg, true);
          if (pre) promoteTag(key); else queueWarm(m.warm, key);   // prestaged: whatever is still queued is needed now
        }
        pf('buildStage', pt0);
        post({ type: 'cachestat', bytes: cacheBytes(), sprites: sprites.size, spriteBytes: spriteBytes });
        break;
      }
      case 'world':   // overworld layout (js/overworld.js layoutMsg + regions): build its cached background now, not mid-cutscene
        owLayouts.set(m.world.w, m.world);
        if (cv && g && !m.lazy) {   // lazy = replay after a render fallback: layouts only, backgrounds are built when drawn
          const build = () => { const b0 = performance.now(); try { owLayer(m.world); } catch (e) { console.error('overworld build: ' + (e && e.stack)); } post({ type: 'cachestat', bytes: cacheBytes(), sprites: sprites.size, spriteBytes: spriteBytes, ow: owLayers.size, owBytes: owBytes, owMs: Math.round(performance.now() - b0) }); };
          if (ASYNC) addJob('ow|' + m.world.w, build, true); else build();
        }
        break;
      case 'scene':
        scene = m.scene; sceneAt = performance.now();
        if (scene && scene.mode === 'intro') inOff = false;
        prewarmAura(scene);
        if (!scene || scene.mode !== 'battle') goneKey = null;
        // safety net: if neither rAF nor the timer loop has drawn for >100 ms (stalled worker timers),
        // draw now so the screen is never left blank. In a normal browser the loop draws every ~33 ms.
        if (sceneAt - lastFrameAt > 100) frame();
        break;
      case 'introwarm': inWarm(m); break;   // story intro: build the first backgrounds + cast sprites as idle work
      case 'introend': inEnd(); break;      // story intro over: free its layers, cancel what is still queued
      case 'emoteCfg': case 'emote': case 'emoev': case 'emoteClear': case 'emowarm': emoMsg(m); break;   // emotion bubbles (preview page; off in play)
      case 'icon': {
        if (ASYNC) queueIcon(m); else runIcon(m);   // async: between frames, not in the middle of one
        break;
      }
    }
  };
  if (host && host.expose) host.expose({ EMO_RULES, EMO_NAMES, emoPlace, emoResolve, emoDefs, emoSide, emoSW, emoSH, dmgSize });   // (pure helpers for tests.html)
  if (host) host.handler = onMsg; else self.onmessage = onMsg;
}
