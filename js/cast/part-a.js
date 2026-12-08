/* Part A: 20 new villains (Quái Lỗi / rift lords of "Đội Chiến Binh Số"). */
function CAST_PART_A(){
  // local helpers (only pen-kit globals are used)
  const limb=(pts,c,w)=>{line(pts,INK,w+3.5);line(pts,c,w);};
  const brow=(x1,y1,x2,y2,w=5,c=INK)=>line([[x1,y1],[x2,y2]],c,w);
  const flame=(cx,cy,w,h,ph,sw)=>{
    const L=[],Rr=[];
    for(let i=0;i<=12;i++){
      const t=i/12,hw=w*Math.sin(PI*Math.pow(t,.75)),sx=(sw||6)*t*t*W(3,ph)+3*t*W(7,ph+1);
      const y=cy+h/2-h*t;
      L.push([cx-hw+sx,y]);Rr.push([cx+hw+sx,y]);
    }
    return L.concat(Rr.reverse());
  };

  const villains = [
    /* 1 */
    { name: 'Hiệp Sĩ Rỗng', desc: 'Bộ giáp trống không, chỉ còn hai đốm sáng xanh canh giữ cổng rạn nứt.', float: false, draw(){
      shadow(100,52);
      const bob=1.6*W(2);
      shape([[160,50],[168,50],[168,138],[164,146],[160,138]],'#ced4da',{gap:4,angle:.3});
      shape(rectPts(150,138,178,146),'#f59f00',{gap:3});
      line([[164,146],[164,166]],'#8d5524',5);
      shape(rectPts(78,146,95,176),'#6c757d',{gap:4});
      shape(rectPts(105,146,122,176),'#6c757d',{gap:4});
      blob(84,178,15,7,'#495057',{gap:4,n:12});blob(116,178,15,7,'#495057',{gap:4,n:12});
      limb([[68,106],[52,128],[64,150]],'#868e96',8);
      limb([[132,106],[148,126],[164,146]],'#868e96',8);
      shape([[68,96],[132,96],[124,152],[76,152]],'#868e96');
      blob(100,124,8,11,'#22d3ee',{gap:2.5,n:10});
      blob(64,98,17,12,'#adb5bd',{gap:4,n:14});blob(136,98,17,12,'#adb5bd',{gap:4,n:14});
      blob(100,96,15,5,'#212529',{noHatch:true,tint:'ff',n:10});
      ctx.save();ctx.translate(0,bob);
      shape([[100,26],[88,6],[110,10],[130,0],[122,28]],'#e03131',{gap:3.4,angle:-.7});
      shape([[70,42],[72,76],[82,92],[118,92],[128,76],[130,42],[118,26],[82,26]],'#adb5bd',{gap:4});
      shape(rectPts(76,48,124,76),'#212529',{noHatch:true,tint:'ff'});
      const gc='rgba(34,211,238,'+(.75+.25*W(6)).toFixed(2)+')';
      fill([[80,55],[98,62],[96,70],[80,66]],gc,.3);
      fill([[120,55],[102,62],[104,70],[120,66]],gc,.3);
      dot(89,63,1.8,'#fff');dot(111,63,1.8,'#fff');
      line([[100,26],[100,46]],INK,2.4);
      line([[90,82],[90,90]],INK,2);line([[100,82],[100,90]],INK,2);line([[110,82],[110,90]],INK,2);
      ctx.restore();
    }},
    /* 2 */
    { name: 'Bạch Tuộc Mực Tím', desc: 'Phun mực tím mù mịt, ai lạc vào là quên sạch bảng cửu chương.', float: false, draw(){
      shadow(100,66);
      const col='#9c36b5';
      [[62,26],[78,56],[92,84],[108,118],[122,146],[138,176]].forEach(([x0,x1],i)=>{
        const p=[];
        for(let k=0;k<=8;k++){const t=k/8;p.push([x0+(x1-x0)*t+8*Math.sin(t*5+T*3+i*1.1)*t,136+t*46]);}
        limb(p,col,9);
      });
      const body=ell(100,90,52,58,26);
      shape(body,col);shade(body,'#6f1d8a',100);
      fill(ell(70,58,7,14,10),'rgba(255,255,255,.6)');
      eye(80,96,14,{iris:'#ffd43b'});eye(120,96,14,{iris:'#ffd43b'});
      brow(62,74,92,86,6);brow(138,74,108,86,6);
      smile(100,122,15,.7);
      fangs(100,124,[-8,8],3);
      blob(160,52,8,6,'#3b1f5c',{noHatch:true,tint:'ff',n:10});
      blob(176,70,5,4,'#3b1f5c',{noHatch:true,tint:'ff',n:8});
      for(let i=0;i<3;i++){dot(40+i*8,80-((T*14+i*13)%40),2.5-i*.4,'#be4bdb');}
    }},
    /* 3 */
    { name: 'Golem Dung Nham', desc: 'Khối đá nóng bỏng, mỗi bước chân để lại vệt nham thạch đỏ rực.', float: false, draw(){
      shadow(100,68);
      const lava=(pts,w)=>{line(pts,'#e8590c',w+2.5);line(pts,'#ffd43b',w*(.6+.25*W(5)));};
      blob(36,142,20,24,'#5c4a42',{gap:4,n:12});blob(164,142,20,24,'#5c4a42',{gap:4,n:12});
      limb([[64,108],[44,126]],'#5c4a42',14);limb([[136,108],[156,126]],'#5c4a42',14);
      shape([[66,150],[134,150],[138,178],[118,184],[100,176],[82,184],[62,178]],'#495057',{gap:4});
      const b=[[60,84],[80,64],[120,64],[142,84],[138,128],[126,154],[74,154],[62,128]];
      shape(b,'#6b5b53',{gap:4});shade(b,'#3d3430',118);
      lava([[78,92],[88,108],[80,124],[92,142]],2.2);
      lava([[124,90],[112,110],[122,128],[110,146]],2.2);
      lava([[96,118],[104,128],[100,150]],1.8);
      lava([[28,138],[36,146],[30,156]],1.6);lava([[172,134],[164,144],[170,154]],1.6);
      blob(100,58,26,22,'#6b5b53',{gap:4,n:12});
      const fy=3*W(8);
      shape([[80,40],[78,20+fy],[90,32],[100,10-fy],[110,32],[122,20+fy],[120,40]],'#fd7e14',{gap:3,angle:-.8});
      shape([[92,40],[100,24-fy],[108,40]],'#ffd43b',{gap:2.5});
      fill([[80,56],[94,58],[92,66],[80,64]],'#ffd43b',.3);fill([[120,56],[106,58],[108,66],[120,64]],'#ffd43b',.3);
      brow(76,50,96,58,5);brow(124,50,104,58,5);
      lava([[88,72],[94,76],[100,72],[106,76],[112,72]],1.4);
      for(let i=0;i<2;i++)dot(36+i*128,170+((T*30+i*17)%14),2.4,'#fd7e14');
    }},
    /* 4 */
    { name: 'Pháp Sư Băng Giá', desc: 'Yeti đội mũ phù thủy, vung gậy là cả sân trường đóng băng.', float: false, draw(){
      shadow(100,56);
      line([[160,50],[156,184]],INK,5);line([[160,50],[156,184]],'#8d5524',2.6);
      shape([[160,20],[172,40],[160,62],[148,40]],'#74c0fc',{gap:3});
      sparkle(160,40,5+3*W(5),'#e7f5ff');
      const bd=cloudPts(100,140,50,42,7,.08);
      shape(bd,'#e7f5ff',{gap:5});shade(bd,'#a5d8ff',150);
      blob(76,180,16,8,'#a5d8ff',{gap:4,n:12});blob(124,180,16,8,'#a5d8ff',{gap:4,n:12});
      limb([[56,118],[40,142],[54,156]],'#e7f5ff',11);
      limb([[144,118],[156,132],[158,116]],'#e7f5ff',11);
      const hd=cloudPts(100,96,42,34,8,.07);
      shape(hd,'#e7f5ff',{gap:5});
      blob(100,100,27,22,'#4c6ef5',{gap:4,n:16});
      eye(88,98,8,{iris:'#22b8cf'});eye(112,98,8,{iris:'#22b8cf'});
      brow(76,86,94,92,5);brow(124,86,106,92,5);
      shape([[88,110],[100,114],[112,110],[110,120],[100,118],[90,120]],'#212529',{noHatch:true,tint:'ff'});
      fangs(100,111,[-7,7],3);
      shape([[58,72],[142,72],[118,44],[114,24],[130,12],[104,12],[88,42]],'#4263eb',{gap:4,angle:-.7});
      shape(ell(100,72,50,8,16),'#364fc7',{gap:4});
      sparkle(98,56,4,'#ffd43b');sparkle(112,44,3,'#ffd43b');
      for(let i=0;i<4;i++)dot(30+i*46,30+((T*18+i*23)%120),2,'#a5d8ff');
    }},
    /* 5 */
    { name: 'Rắn Ba Đầu', desc: 'Ba cái đầu cãi nhau không dứt, nhưng chung một ý định: bắt nạt bạn.', float: false, draw(){
      shadow(100,70);
      limb([[150,172],[184,168],[186,148]],'#2f9e44',8);
      blob(100,166,66,22,'#2f9e44');blob(100,160,40,13,'#8ce99a',{gap:4,n:14});
      const neck=(x0,hx,hy,col,ph)=>{
        const p=[];
        for(let i=0;i<=8;i++){const t=i/8;p.push([x0+(hx-x0)*t+6*Math.sin(t*3+T*2+ph)*t,150+(hy-150)*t]);}
        limb(p,col,12);
      };
      const hdx=ph=>6*W(2,ph);
      neck(80,46+hdx(0),74,'#37b24d',0);neck(100,100+hdx(2),44,'#7048e8',2);neck(120,154+hdx(4),76,'#f76707',4);
      // left head: goofy tongue
      let hx=46+hdx(0),hy=72;
      blob(hx,hy,17,13,'#37b24d',{gap:4,n:14});
      eye(hx-6,hy-4,5,{iris:'#ffd43b',slit:true});eye(hx+7,hy-4,5,{iris:'#ffd43b',slit:true});
      brow(hx-12,hy-12,hx-2,hy-9,3.5);brow(hx+13,hy-12,hx+3,hy-9,3.5);
      line([[hx,hy+9],[hx,hy+20],[hx-5,hy+25]],'#e03131',2.4);
      // center head: crowned boss
      hx=100+hdx(2);hy=42;
      blob(hx,hy,22,17,'#7048e8',{gap:4,n:14});
      shape([[hx-14,hy-12],[hx-14,hy-26],[hx-6,hy-18],[hx,hy-30],[hx+6,hy-18],[hx+14,hy-26],[hx+14,hy-12]],'#fcc419',{gap:3,angle:-.8});
      eye(hx-9,hy-1,6,{iris:'#fab005',slit:true});eye(hx+9,hy-1,6,{iris:'#fab005',slit:true});
      brow(hx-17,hy-10,hx-4,hy-5,4.5);brow(hx+17,hy-10,hx+4,hy-5,4.5);
      line([[hx-10,hy+9],[hx,hy+13],[hx+10,hy+9]],INK,2.4);fangs(hx,hy+10,[-6,6],3);
      // right head: too cool, sunglasses
      hx=154+hdx(4);hy=74;
      blob(hx,hy,17,13,'#f76707',{gap:4,n:14});
      shape(rectPts(hx-15,hy-8,hx+15,hy+1),'#212529',{noHatch:true,tint:'ff'});
      line([[hx-15,hy-4],[hx+15,hy-4]],INK,2);
      smile(hx,hy+3,8,.5);
      line([[hx,hy+11],[hx+2,hy+20],[hx+7,hy+24]],'#e03131',2.4);
    }},
    /* 6 */
    { name: 'Bọ Cạp Thép', desc: 'Càng sắt, đuôi mũi khoan cam rực, đi đâu cũng kêu lách cách.', float: false, draw(){
      shadow(100,70);
      const steel='#868e96';
      [78,98,118,138].forEach((x,i)=>line([[x,160],[x-8+(i%2?4:0),174],[x-14,185]],INK,4.2));
      const tp=[];
      for(let i=0;i<=8;i++){const t=i/8,a=PI/2-t*PI*1.28+.07*W(2);tp.push([138+Math.cos(a)*42,106+Math.sin(a)*40]);}
      limb(tp,'#6c757d',12);
      [2,4,6].forEach(k=>dot(tp[k][0],tp[k][1],2.4,'#ced4da'));
      const e=tp[8],q=tp[7],dx=e[0]-q[0],dy=e[1]-q[1],dl=Math.hypot(dx,dy),ux=dx/dl,uy=dy/dl;
      shape([[e[0]-uy*7,e[1]+ux*7],[e[0]+uy*7,e[1]-ux*7],[e[0]+ux*22,e[1]+uy*22]],'#ff6b00',{gap:2.6});
      blob(122,150,27,17,steel,{gap:4,n:14});blob(92,152,22,16,'#adb5bd',{gap:4,n:14});blob(62,150,23,18,'#6c757d',{gap:4,n:14});
      const op=4*W(5);
      limb([[46,148],[30,142],[24,124]],steel,8);
      blob(20,112-op,11,8,'#adb5bd',{gap:3.4,n:12});blob(26,126+op,11,7,'#868e96',{gap:3.4,n:12});
      limb([[46,164],[30,172],[18,166]],steel,8);
      blob(10,156-op,10,7,'#adb5bd',{gap:3.4,n:12});blob(12,172+op,10,6,'#868e96',{gap:3.4,n:12});
      eye(56,140,7,{iris:'#ff6b00'});eye(72,138,5.5,{iris:'#ff6b00'});
      brow(46,130,62,136,4);brow(80,130,68,134,3.5);
      fangs(60,160,[-4,4],2.6);
    }},
    /* 7 */
    { name: 'Ninja Quạ Đen', desc: 'Lướt trong bóng tối, khăn đỏ bay phần phật, phi tiêu nhanh hơn chớp.', float: false, draw(){
      shadow(100,50);
      const sc=[[72,104],[52,96+8*W(3)],[32,106+8*W(3,1)],[12,98+8*W(3,2)]];
      limb(sc,'#e03131',8);
      line([[90,166],[90,184],[82,186]],INK,4);line([[110,166],[110,184],[118,186]],INK,4);
      shape([[68,102],[30,120],[16,154],[34,146],[32,166],[52,152],[60,140],[68,140]],'#3b3f5c',{gap:4});
      shape([[132,100],[170,90],[186,64],[176,70],[172,54],[160,70],[140,84]],'#3b3f5c',{gap:4});
      blob(100,128,36,42,'#343a56',{gap:4});
      blob(100,138,20,28,'#6c7aa0',{gap:4,n:14});
      shape([[72,96],[128,96],[126,112],[74,112]],'#e03131',{gap:3.4});
      blob(100,70,30,28,'#343a56',{gap:4});
      shape([[70,56],[130,52],[131,66],[70,70]],'#e03131',{gap:3.4});
      shape(rectPts(88,56,112,68),'#adb5bd',{gap:3});
      line([[94,60],[106,64]],INK,2);line([[106,60],[94,64]],INK,2);
      eye(86,80,7,{iris:'#fab005',slit:true});eye(114,80,7,{iris:'#fab005',slit:true});
      brow(76,72,94,78,3.5);brow(124,72,106,78,3.5);
      shape([[92,86],[108,86],[100,104]],'#fab005',{gap:2.6});
      const rot=T*9;
      shape(starPts(176,44,15,5,4,rot),'#ced4da',{gap:3});
      dot(176,44,2.5,INK);
    }},
    /* 8 */
    { name: 'Cáo Lửa Chín Đuôi', desc: 'Chín cái đuôi cháy bập bùng, cười tinh quái trước khi lừa bạn.', float: false, draw(){
      shadow(100,64);
      for(let i=0;i<9;i++){
        const a=-PI+.15+i/8*(PI-.3)+.06*W(2.5,i);
        const dx=Math.cos(a),dy=Math.sin(a),px=-dy,py=dx,L=66+8*W(3,i*1.3);
        const bx=100+dx*20,by=150+dy*10,sw=6*W(6,i);
        shape([[bx-px*9,by-py*9],[bx+dx*L*.5-px*15,by+dy*L*.5-py*15],[bx+dx*L+px*sw,by+dy*L+py*sw],
          [bx+dx*L*.5+px*15,by+dy*L*.5+py*15],[bx+px*9,by+py*9]],i%2?'#ffa94d':'#f76707',{gap:6,tint:'55'});
      }
      blob(100,152,34,32,'#f76707',{gap:4});blob(100,158,18,22,'#fff3bf',{gap:4,n:14});
      blob(84,182,12,6,'#c2410c',{gap:4,n:10});blob(116,182,12,6,'#c2410c',{gap:4,n:10});
      shape([[66,100],[54,120],[80,114]],'#f76707',{gap:4});shape([[134,100],[146,120],[120,114]],'#f76707',{gap:4});
      shape([[72,88],[66,48],[94,74]],'#f76707',{gap:4});shape([[128,88],[134,48],[106,74]],'#f76707',{gap:4});
      shape([[74,80],[71,58],[86,74]],'#fff3bf',{gap:3,noHatch:true});shape([[126,80],[129,58],[114,74]],'#fff3bf',{gap:3,noHatch:true});
      blob(100,98,34,28,'#f76707',{gap:4});
      blob(100,110,17,12,'#fff3bf',{gap:4,n:14});
      dot(100,105,3.6);
      eye(85,94,7,{iris:'#ffd43b',slit:true});eye(115,94,7,{iris:'#ffd43b',slit:true});
      brow(74,84,94,90,4.5);brow(126,84,106,90,4.5);
      smile(100,112,9,.5);
    }},
    /* 9 */
    { name: 'Sói Trăng Xám', desc: 'Chỉ xuất hiện khi trăng tròn, đôi mắt xanh lạnh khiến ai cũng rùng mình.', float: false, draw(){
      shadow(100,60);
      const mp=1+.04*W(2);
      blob(100,72,56*mp,56*mp,'#ffe066',{gap:5,tint:'40'});
      blob(72,52,7,6,'#fab005',{gap:4,n:10});blob(130,88,9,7,'#fab005',{gap:4,n:10});
      sparkle(26,40,3+2*W(4),'#ffd43b');sparkle(176,34,3+2*W(4,2),'#ffd43b');sparkle(180,120,3+2*W(4,4),'#ffd43b');
      shape([[136,170],[168,160],[186,130],[170,140],[152,150],[132,152]].map(([x,y])=>[x+(y<150?4*W(3):0),y]),'#868e96',{gap:4});
      blob(100,152,40,34,'#868e96',{gap:4});blob(100,154,20,26,'#f1f3f5',{gap:4,n:14});
      blob(80,182,14,6,'#6c757d',{gap:4,n:10});blob(120,182,14,6,'#6c757d',{gap:4,n:10});
      shape([[70,84],[64,40],[94,66]],'#6c757d',{gap:3.6});shape([[130,84],[136,40],[106,66]],'#6c757d',{gap:3.6});
      shape([[62,100],[52,124],[78,114]],'#868e96',{gap:4});shape([[138,100],[148,124],[122,114]],'#868e96',{gap:4});
      blob(100,92,36,30,'#868e96',{gap:4});
      blob(100,110,18,13,'#f1f3f5',{gap:4,n:14});dot(100,104,4);
      eye(84,88,8,{iris:'#74c0fc',slit:true});eye(116,88,8,{iris:'#74c0fc',slit:true});
      brow(72,76,94,84,5);brow(128,76,106,84,5);
      line([[78,76],[86,94]],'#f1f3f5',2.2);
      line([[90,118],[100,122],[110,118]],INK,2.4);fangs(100,119,[-6,6],3.4);
    }},
    /* 10 */
    { name: 'Xác Ướp Băng Keo', desc: 'Quấn mình bằng cuộn băng keo vàng, vừa đi vừa vấp chân vào chính nó.', float: false, draw(){
      shadow(100,56);
      const bg='#f1e4c3';
      const loose=[[132,112],[150,120+8*W(3)],[164,134+8*W(3,1)],[176,128+10*W(3,2)]];
      limb(loose,'#f1e4c3',5);
      limb([[70,106],[44,98],[34,84]],bg,9);
      blob(26,74,12,12,'#fab005',{gap:3,n:12});blob(26,74,5,5,PAPER,{noHatch:true,n:8});
      blob(84,182,15,7,bg,{gap:4,n:10});blob(116,182,15,7,bg,{gap:4,n:10});
      const body=[[68,92],[132,92],[138,150],[128,176],[72,176],[62,150]];
      shape(body,bg,{gap:5});
      [104,116,128,140,152,164].forEach((y,i)=>line([[66-(i>1?2:0),y+(i%2?2:0)],[100,y-3],[134+(i>1?2:0),y+(i%2?-2:2)]],'#a6937c',2));
      shape(rectPts(86,120,114,142),'#adb5bd',{gap:4,angle:.3});
      line([[90,124],[110,138]],INK,2);line([[110,124],[90,138]],INK,2);
      blob(100,62,32,30,bg,{gap:5});
      line([[70,46],[130,40]],'#a6937c',2);line([[68,54],[132,50]],'#a6937c',2);line([[72,82],[128,86]],'#a6937c',2);
      shape([[84,34],[116,30],[118,38],[86,42]],'#f59f00',{gap:3});
      shape(rectPts(70,56,130,72),'#3b2f2f',{noHatch:true,tint:'ff'});
      eye(86,64,9,{iris:'#82c91e'});eye(116,65,5);
      brow(76,54,96,56,3.5,'#a6937c');
      line([[90,86],[100,80],[112,88]],INK,2.6);
    }},
    /* 11 */
    { name: 'Hề Lò Xo', desc: 'Bật tưng khỏi hộp quà, cười toe toét rồi hù bạn một cú nhớ đời.', float: false, draw(){
      shadow(100,56);
      const L=34+18*Math.abs(W(3)),hy=132-L-24;
      shape([[58,132],[44,112],[54,104],[72,128]],'#364fc7',{gap:4});
      const sp=[];
      for(let i=0;i<=10;i++)sp.push([100+(i%2?-15:15),132-L*i/10]);
      limb(sp,'#adb5bd',4);
      shape(rectPts(58,132,142,184),'#4263eb');
      shape(starPts(100,158,15,6,5),'#fcc419',{gap:3});
      limb([[142,160],[160,160]],'#adb5bd',4);blob(166,160,6,6,'#e03131',{gap:2.4,n:10});
      shape(cloudPts(100,hy+30,28,8,6,.2),'#f1f3f5',{gap:5});
      shape([[74,hy-12],[40,hy-26],[34,hy-46],[56,hy-36],[84,hy-24]],'#e03131',{gap:3.6});
      shape([[126,hy-12],[160,hy-26],[166,hy-46],[144,hy-36],[116,hy-24]],'#1c7ed6',{gap:3.6});
      shape([[86,hy-20],[100,hy-48],[114,hy-20]],'#fcc419',{gap:3.2});
      dot(34,hy-47,4,'#f59f00');dot(166,hy-47,4,'#f59f00');dot(100,hy-49,4,'#f59f00');
      blob(100,hy,30,26,'#ffe8cc',{gap:5,tint:'40'});
      eye(88,hy-3,8);eye(112,hy-3,8);
      brow(76,hy-16,94,hy-14,3.5);brow(106,hy-18,124,hy-10,3.5);
      blob(100,hy+8,7,7,'#e03131',{gap:2.4,n:10});
      cheek(76,hy+10);cheek(124,hy+10);
      fill(ell(100,hy+17,16,8,10,0,PI),'#7a1f3a',.5);
      line(ell(100,hy+17,16,8,10,0,PI),INK,2.4,true);
    }},
    /* 12 */
    { name: 'Gấu Bông Nổi Loạn', desc: 'Gấu bông chắp vá, mắt cúc áo, nổi loạn vì bị bỏ quên dưới gầm giường.', float: false, draw(){
      shadow(100,58);
      const br='#b9772f',cr='#f3d9a8';
      blob(76,176,16,10,br,{gap:4,n:12});blob(124,176,16,10,br,{gap:4,n:12});
      shape(ellR(52,132,11,22,.35,14),br,{gap:4});
      shape(ellR(148,116,11,22,2.6+.25*W(4),14),br,{gap:4});
      blob(100,140,40,40,br);blob(100,148,25,27,cr,{gap:4,n:14});
      shape(rectPts(88,138,114,160),'#f06595',{gap:3});
      line([[92,142],[110,156]],INK,1.8);line([[110,142],[92,156]],INK,1.8);
      dot(52,146,3,'#868e96');dot(48,138,3,'#868e96');dot(56,155,3,'#868e96');
      blob(66,56,15,15,br,{gap:4,n:12});blob(134,56,15,15,br,{gap:4,n:12});
      blob(66,57,7,7,'#f06595',{noHatch:true,n:8});
      shape([[126,42],[128,30],[134,40],[140,28],[144,44]],'#fff',{noHatch:true});
      blob(100,86,40,34,br);
      blob(100,100,18,13,cr,{gap:4,n:14});dot(100,95,4.4);
      line([[88,108],[96,106],[104,106],[112,108]],INK,2.4);
      dot(84,82,9,'#212529');line([[80,78],[88,86]],'#fff',2);line([[88,78],[80,86]],'#fff',2);
      eye(116,82,8);
      brow(70,68,92,74,5);brow(130,68,108,74,5);
      line([[64,70],[74,80],[70,86],[80,94]],INK,2.4);
      [[66,74],[72,84],[76,90]].forEach(([x,y])=>line([[x-3,y-3],[x+3,y+3]],INK,1.8));
    }},
    /* 13 */
    { name: 'Kẻ Trộm Giờ', desc: 'Con đồng hồ cát láu cá, rút từng hạt cát để ăn cắp thời gian của bạn.', float: false, draw(){
      shadow(100,50);
      const glass=[[68,38],[132,38],[128,72],[107,98],[107,102],[128,128],[132,164],[68,164],[72,128],[93,102],[93,98],[72,72]];
      line([[84,168],[84,182]],INK,5);line([[116,168],[116,182]],INK,5);
      blob(80,184,12,5,'#495057',{gap:4,n:10});blob(120,184,12,5,'#495057',{gap:4,n:10});
      limb([[68,100],[48,112],[44,130]],'#868e96',5);
      limb([[132,100],[152,112],[154,128]],'#868e96',5);
      shape(glass,'#a5d8ff',{gap:6,tint:'30'});
      const lv=60+20*(.5+.5*W(.6)),hw=y=>y<72?32-(y-38)*.06:28-(y-72)*.8;
      const sp=[[100-hw(lv),lv],[100+hw(lv),lv]];
      if(lv<72)sp.push([128,72]);
      sp.push([107,98],[93,98]);if(lv<72)sp.push([72,72]);
      shape(sp,'#ffd43b',{gap:4,angle:-.6,opaque:false,ink:'rgba(0,0,0,0)'});
      shape([[76,163],[124,163],[108,136],[100,128],[92,136]],'#ffd43b',{gap:4,angle:-.6,opaque:false,ink:'rgba(0,0,0,0)'});
      line([[100,100],[100,128]],'#f59f00',2.2);
      line(glass,INK,2.8,true);
      shape(rectPts(60,28,140,40),'#8d5524',{gap:4});shape(rectPts(60,162,140,174),'#8d5524',{gap:4});
      eye(86,58,8,{iris:'#e8590c'});eye(114,58,8,{iris:'#e8590c'});
      brow(74,46,94,52,4.5);brow(126,46,106,52,4.5);
      line([[88,76],[100,80],[112,74]],INK,2.6);
      blob(156,136,13,13,'#fcc419',{gap:3,n:14});
      line([[156,136],[156,128]],INK,2);line([[156,136],[162,138]],INK,2);
      line([[154,123],[154,112],[158,106]],INK,1.6);
    }},
    /* 14 */
    { name: 'Vua Ếch Độc', desc: 'Ếch tím đội vương miện, mỗi cú ợ đều để lại vũng chất độc xanh lè.', float: false, draw(){
      shadow(100,72);
      const pu='#7048e8';
      blob(34,180,18,7,pu,{gap:4,n:12});blob(166,180,18,7,pu,{gap:4,n:12});
      blob(52,160,25,20,pu,{gap:4});blob(148,160,25,20,pu,{gap:4});
      blob(100,140,58,42,pu);
      blob(100,152,36,28,'#d0bfff',{gap:4});
      blob(100,100,48,30,pu);
      blob(72,70,17,17,pu,{gap:4,n:16});blob(128,70,17,17,pu,{gap:4,n:16});
      eye(72,69,11,{iris:'#c0eb75',slit:true});eye(128,69,11,{iris:'#c0eb75',slit:true});
      brow(56,56,84,66,5);brow(144,56,116,66,5);
      line(ell(100,100,38,16,14,.12,PI-.12),INK,3);
      const sz=1+.1*W(3);
      blob(100,128,13*sz,9*sz,'#e5dbff',{gap:3,n:12});
      [[60,126],[140,124],[74,142],[128,146]].forEach(([x,y],i)=>blob(x,y,5,4.4,'#94d82d',{gap:2.2,n:8}));
      [[80,86],[121,88]].forEach(([x,y])=>blob(x,y,3.4,3,'#94d82d',{gap:2,n:8}));
      shape([[80,56],[78,32],[90,44],[100,26],[110,44],[122,32],[120,56]],'#fcc419',{gap:3,angle:-.8});
      dot(100,48,2.8,'#e03131');
      const dy=(T*30)%24;dot(66,108+dy,2.6,'#94d82d');dot(134,108+((T*30+12)%24),2.6,'#94d82d');
    }},
    /* 15 */
    { name: 'Quạ Máy Gián Điệp', desc: 'Quạ cơ khí cú ống kính đỏ, bay lượn khắp nơi để ghi lại bí mật của bạn.', float: true, draw(){
      const st='#495057',c=Math.cos(T*18);
      line([[100,138],[100,154]],INK,3);
      line([[84,150],[84,176],[76,178]],INK,4);line([[116,150],[116,176],[124,178]],INK,4);
      shape([[82,140],[118,140],[126,172],[100,164],[74,172]],'#343a40',{gap:4});
      shape([[72,100],[22,84],[8,104],[30,120],[72,124]],'#6c757d',{gap:4});
      shape([[128,100],[178,84],[192,104],[170,120],[128,124]],'#6c757d',{gap:4});
      [[24,76],[176,76]].forEach(([x,y])=>{
        line([[x,y],[x,86]],INK,3);
        fill(ell(x,y,20,3.5,10),'rgba(173,181,189,.5)',.6);
        line([[x-20*c,y],[x+20*c,y]],INK,3);dot(x,y,3.5,'#e03131');
      });
      blob(100,110,32,38,st,{gap:4});
      line([[84,102],[116,102]],'#22d3ee',2.6);line([[88,110],[112,110]],'#22d3ee',1.6);
      dot(80,126,2,'#ced4da');dot(120,126,2,'#ced4da');
      blob(100,66,24,22,st,{gap:4,n:16});
      line([[100,44],[100,30]],INK,2.6);dot(100,28,3.5,(T%1)<.5?'#ff4d4d':'#ffa8a8');
      eye(86,64,7,{iris:'#ff6b6b'});
      blob(116,64,10,10,'#212529',{noHatch:true,tint:'ff',n:12});
      blob(116,64,6,6,'#ff6b6b',{gap:2,n:10});dot(114,62,2,'#fff');
      brow(76,54,94,60,4);brow(126,54,108,58,4);
      shape([[92,74],[108,74],[100,92]],'#fab005',{gap:2.6});
    }},
    /* 16 */
    { name: 'Nấm Độc Đốm', desc: 'Nấm tím đốm xanh phả bào tử độc, ai ngửi phải sẽ hắt xì mãi không ngừng.', float: false, draw(){
      shadow(100,56);
      for(let i=0;i<4;i++){
        const r=(T*16+i*19)%64,x=70+i*22+6*Math.sin(T*2+i);
        dot(x,46-r*.6,2+r*.06,'rgba(116,184,22,'+(1-r/64).toFixed(2)+')');
      }
      shape([[70,186],[82,152],[84,112],[116,112],[118,152],[130,186]],'#f1e4c3',{gap:5});
      limb([[84,128],[68,138],[64,150]],'#f1e4c3',6);limb([[116,128],[132,138],[136,150]],'#f1e4c3',6);
      const cap=ell(100,108,68,62,24,PI,PI*2);
      for(let x=166,i=0;x>=34;x-=12,i++)cap.push([x,108+(i%2?7:-1)]);
      shape(cap,'#ae3ec9');shade(cap,'#862e9c',90);
      blob(66,74,10,7,'#c0eb75',{noHatch:true,tint:'ff',n:10});blob(100,52,12,8,'#c0eb75',{noHatch:true,tint:'ff',n:10});
      blob(136,72,9,7,'#c0eb75',{noHatch:true,tint:'ff',n:10});blob(114,92,6,5,'#c0eb75',{noHatch:true,tint:'ff',n:8});
      blob(54,96,5,4,'#c0eb75',{noHatch:true,tint:'ff',n:8});
      eye(88,132,8,{iris:'#82c91e'});eye(112,132,8,{iris:'#82c91e'});
      brow(76,120,94,126,5);brow(124,120,106,126,5);
      shape([[88,148],[112,148],[106,160],[94,160]],'#3b1f0b',{noHatch:true,tint:'ff'});
      fangs(100,148,[-6,6],3.4);
    }},
    /* 17 */
    { name: 'Cây Cổ Thụ Cau Có', desc: 'Cụ cây ngàn tuổi ghét ồn ào, ai làm rơi lá của cụ sẽ bị mắng cả buổi.', float: false, draw(){
      shadow(100,64);
      const sw=3*W(2);
      limb([[70,102],[44,94],[26,74]],'#8b5a2b',9);
      limb([[130,102],[156,92+sw],[174,70+sw]],'#8b5a2b',9);
      shape([[60,186],[72,130],[66,90],[78,64],[122,64],[134,90],[128,130],[142,186]],'#8b5a2b',{gap:4});
      blob(66,182,16,6,'#6d4420',{gap:4,n:10});blob(134,182,16,6,'#6d4420',{gap:4,n:10});
      line([[80,76],[76,110],[80,150]],'#5c3a1a',2.2);line([[120,76],[126,110],[122,150]],'#5c3a1a',2.2);
      blob(26,66,13,11,'#51cf66',{gap:4,n:10});blob(176+sw,62,13,11,'#51cf66',{gap:4,n:10});
      const cn=cloudPts(100+sw*.5,46,62,34,6,.14);
      shape(cn,'#2f9e44',{gap:5});shade(cn,'#1b6b2e',50);
      blob(100,98,2,2,'#5c3a1a',{noHatch:true,n:4});
      eye(86,98,10,{iris:'#fab005'});eye(114,98,10,{iris:'#fab005'});
      brow(70,84,96,94,7,'#3b1f0b');brow(130,84,104,94,7,'#3b1f0b');
      shape([[86,128],[100,122],[114,128],[108,140],[92,140]],'#3b1f0b',{noHatch:true,tint:'ff'});
      blob(72,134,5,8,'#5c3a1a',{noHatch:true,n:8});
      shape([[84,142],[116,142],[108,170],[100,156],[92,170]],'#74b816',{gap:4});
      for(let i=0;i<3;i++){const y=(T*20+i*28)%100;dot(40+i*60+10*Math.sin(T*2+i),30+y,3,'#82c91e');}
    }},
    /* 18 */
    { name: 'Tắc Kè Ảo Ảnh', desc: 'Biến đổi màu liên tục, một nửa người luôn tàng hình, khó bắt lắm đó!', float: false, draw(){
      shadow(100,66);
      const mint='#38d9a9',rb=k=>'hsl('+((T*50+k*60)%360).toFixed(0)+',85%,62%)';
      limb([[8,152],[100,148],[192,154]],'#8d5524',8);
      const a=.3+.12*W(3);
      ctx.save();ctx.globalAlpha=a;
      const tl=[];
      for(let i=0;i<=26;i++){const an=i*.3,r=34-i*1.15;tl.push([172+Math.cos(an-1.6)*r*.9-r*.1,112+Math.sin(an-1.6)*r]);}
      limb(tl,mint,8);
      blob(128,120,32,26,mint,{gap:4,n:16});
      limb([[134,138],[142,150]],mint,7);
      sparkle(150,96+4*W(4),3,'#e7f5ff');sparkle(112,100,3,'#e7f5ff');
      ctx.restore();
      limb([[84,136],[74,150]],mint,7);
      blob(90,122,32,26,mint,{gap:4,n:16});
      [[78,114],[92,108],[104,126],[84,130]].forEach(([x,y],i)=>blob(x,y,5,4.4,rb(i),{gap:2.4,n:8}));
      blob(58,106,24,19,mint,{gap:4,n:14});
      shape([[46,92],[58,66],[80,92]],'#20c997',{gap:3.2});
      blob(60,92,10,10,mint,{gap:3,n:12});
      eye(60,92,7,{iris:'#ffd43b',look:[2.5*W(1.3),0]});
      brow(50,82,70,88,4);
      line([[36,112],[44,116],[56,114]],INK,2.4);
      const len=Math.max(0,W(2))*46;
      if(len>6){line([[38,114],[38-len,112]],'#f783ac',3);dot(38-len,112,4.4,'#f783ac');}
    }},
    /* 19 */
    { name: 'Ma Trơi Lửa Xanh', desc: 'Ngọn lửa xanh lập lòe dẫn lối bạn vào rừng rồi quay lại cười khúc khích.', float: true, draw(){
      const o=flame(100,112,44,132,0,10);
      shape(o,'#228be6',{gap:4,tint:'40'});
      shape(flame(100,126,26,92,1,8),'#66d9e8',{gap:4,tint:'55'});
      shape(flame(100,140,12,50,2,6),'#e7f5ff',{noHatch:true,tint:'ff'});
      shape(flame(46,126,10,30,3,4),'#228be6',{gap:4});
      shape(flame(154,126,10,30,4,4),'#228be6',{gap:4});
      eye(86,118,10,{iris:'#1864ab'});eye(114,118,10,{iris:'#1864ab'});
      brow(72,102,94,110,5);brow(128,102,106,110,5);
      shape([[84,138],[100,146],[116,138],[110,154],[100,150],[90,154]],'#0b3d6b',{noHatch:true,tint:'ff'});
      fangs(100,139,[-8,8],3.2);
      for(let i=0;i<3;i++){const an=T*2+i*2.1;sparkle(100+Math.cos(an)*70,110+Math.sin(an)*50,3+W(5,i),'#99e9f2');}
    }},
    /* 20 */
    { name: 'Bóng Đổ Sao Chép', desc: 'Bóng tối biết nhân bản, bạn đối đầu một mà gặp ba, mắt trắng dã.', float: false, draw(){
      shadow(100,56);
      const bl=(cx,cy,s,al,ph)=>{
        ctx.save();ctx.globalAlpha=al;
        const p=[];
        for(let i=0;i<30;i++){
          const a=i/30*PI*2,sn=Math.sin(a),r=1+.06*Math.sin(a*5+T*3+ph);
          p.push([cx+Math.cos(a)*48*s*r,cy+sn*54*s*r+(sn>.5?7*s*Math.abs(Math.sin(a*6+T*2+ph)):0)]);
        }
        shape(p,'#4c3a8f',{gap:5,tint:'ff',ink:'#7c5cff'});
        const w='#ffffff';
        fill([[cx-34*s,cy-22*s],[cx-8*s,cy-8*s],[cx-12*s,cy+10*s],[cx-34*s,cy+2*s]],w,.4);
        fill([[cx+34*s,cy-22*s],[cx+8*s,cy-8*s],[cx+12*s,cy+10*s],[cx+34*s,cy+2*s]],w,.4);
        line([[cx-22*s,cy+26*s],[cx-12*s,cy+34*s],[cx-2*s,cy+26*s],[cx+8*s,cy+34*s],[cx+18*s,cy+26*s],[cx+24*s,cy+32*s]],w,2.4*s+.6);
        ctx.restore();
      };
      bl(44+8*W(2),118,.58,.5,1);
      bl(156-8*W(2),118,.58,.5,2);
      bl(100,104,1,1,0);
      const g=(T*3)%2<.15;
      if(g){fill(rectPts(150,60,160,66),'#fff',.2);fill(rectPts(36,70,44,74),'#fff',.2);}
    }}
  ];
  return { villains: villains, heroes: [] };
}
