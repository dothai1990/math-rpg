/* Part 0: the original 20 doodle characters (Thầy Cú excluded: he is now the story mentor). */
function CAST_PART_0(){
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

return {villains:VILLAINS.map(c=>Object.assign(c,{existing:true})), heroes:HEROES.filter(h=>h.name!=="Cú Thông Thái").map(c=>Object.assign(c,{existing:true}))};
}
