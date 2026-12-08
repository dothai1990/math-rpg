/* Part B: 20 new villains (Quai Loi / rift lords of "Doi Chien Binh So"). */
function CAST_PART_B(){
  const brow = (x1, y1, x2, y2, w) => line([[x1, y1], [x2, y2]], INK, w || 4.5);
  const villains = [

    /* 1 ---------------------------------------------------------------- */
    { name: 'Vua Chuột Cống', desc: 'Vua cống ngầm đội vương miện lon thiếc, ôm khư khư miếng pho mát to.', float: false, draw() {
      shadow(100, 58);
      const tw = Array.from({length: 10}, (_, i) => [128 + i * 5, 172 - i * 3 + 8 * Math.sin(i * .7 + T * 4)]);
      line(tw, INK, 5); line(tw, '#f783ac', 2.4);
      shape([[70, 108], [130, 108], [168, 184], [32, 184]], '#c92a2a', {gap: 4});
      blob(100, 152, 26, 30, '#868e96', {gap: 4});
      blob(100, 160, 14, 18, '#ffe3e3', {noHatch: true});
      blob(86, 182, 10, 5, '#f783ac', {gap: 3, n: 12}); blob(114, 182, 10, 5, '#f783ac', {gap: 3, n: 12});
      line([[76, 138], [62, 154]], '#868e96', 6);
      shape([[128, 150], [154, 134], [154, 156]], '#fcc419', {gap: 3});
      dot(146, 144, 2.4, INK); dot(141, 151, 1.8, INK);
      blob(100, 118, 34, 9, '#f1f3f5', {gap: 4, n: 16});
      blob(72, 80, 14, 14, '#868e96', {gap: 4, n: 14}); blob(128, 80, 14, 14, '#868e96', {gap: 4, n: 14});
      blob(72, 80, 8, 8, '#f783ac', {noHatch: true, tint: 'ff', n: 10}); blob(128, 80, 8, 8, '#f783ac', {noHatch: true, tint: 'ff', n: 10});
      blob(100, 98, 32, 26, '#868e96', {gap: 4});
      blob(100, 110, 14, 9, '#ffc9c9', {gap: 3, n: 14}); dot(100, 106, 3.5, '#e64980');
      eye(86, 92, 8, {iris: '#e03131'}); eye(114, 92, 8, {iris: '#e03131'});
      brow(74, 82, 94, 90, 5); brow(106, 90, 126, 82, 5);
      [-1, 1].forEach(s => {
        line([[100 + s * 14, 110], [100 + s * 40, 104 + 4 * W(5, s)]], INK, 1.4);
        line([[100 + s * 14, 114], [100 + s * 40, 118 + 4 * W(5, s + 2)]], INK, 1.4);
      });
      fill([[95, 115], [105, 115], [105, 126], [95, 126]], '#fff', .5); line([[95, 115], [95, 126], [105, 126], [105, 115]], INK, 1.8);
      const can = [[78, 76], [80, 46], [90, 56], [100, 42], [110, 56], [120, 46], [122, 76]];
      shape(can, '#adb5bd', {gap: 4});
      shape([[79, 62], [121, 62], [121, 70], [79, 70]], '#e03131', {gap: 3});
    }},

    /* 2 ---------------------------------------------------------------- */
    { name: 'Sứa Điện', desc: 'Sứa trôi lơ lửng, vòi tua tủa điện xẹt, ai chạm vào là tóc dựng ngược.', float: true, draw() {
      const zap = (T % 1.4) < .45;
      [60, 80, 100, 120, 140].forEach((x0, k) => {
        const pts = Array.from({length: 9}, (_, i) => [x0 + (k - 2) * i * 1.8 + 7 * Math.sin(i * .9 + T * 4 + k * 1.3), 112 + i * 9]);
        line(pts, INK, 5); line(pts, k % 2 ? '#74c0fc' : '#4dabf7', 2.6);
        if (zap && k % 2 === 0) line([[pts[8][0], 184], [pts[8][0] + 8, 190], [pts[8][0] - 3, 194], [pts[8][0] + 7, 200]], '#fcc419', 2.8);
      });
      const bell = ell(100, 84, 54, 46, 24, PI, 2 * PI);
      for (let x = 154; x >= 46; x -= 9) bell.push([x, 84 + 6 * Math.sin(x / 6 + T * 3)]);
      shape(bell, '#4dabf7', {gap: 4});
      blob(98, 62, 26, 14, '#e7f5ff', {noHatch: true, tint: 'ff'});
      dot(60, 90, 3.5, '#a5d8ff'); dot(140, 94, 3, '#a5d8ff');
      eye(82, 80, 9, {iris: '#ffd43b'}); eye(118, 80, 9, {iris: '#ffd43b'});
      brow(68, 66, 92, 74, 5); brow(108, 74, 132, 66, 5);
      blob(100, 100, 8, 5, '#1c3a6b', {noHatch: true, tint: 'ff', n: 10});
      line([[100, 40], [90, 28], [106, 22], [96, 6]], '#fcc419', 3);
      sparkle(36, 54, 4 + 2 * W(6)); sparkle(166, 48, 4 + 2 * W(6, 2));
      if (zap) { line([[46, 112], [34, 120], [42, 128], [30, 138]], '#fcc419', 2.6); line([[154, 112], [166, 120], [158, 128], [170, 138]], '#fcc419', 2.6); }
    }},

    /* 3 ---------------------------------------------------------------- */
    { name: 'Yeti Bão Tuyết', desc: 'Người tuyết lông xù gầm vang, gió lạnh thổi tung cả bài kiểm tra.', float: false, draw() {
      shadow(100, 62);
      for (let i = 0; i < 8; i++) dot((i * 53 + 20 * Math.sin(T + i)) % 200, (T * 40 + i * 29) % 190, 2.2, '#a5d8ff');
      blob(78, 180, 18, 8, '#e7f5ff', {gap: 4, n: 14}); blob(122, 180, 18, 8, '#e7f5ff', {gap: 4, n: 14});
      shape(ellR(52, 124, 14, 32, .5), '#e7f5ff', {gap: 4});
      shape(ellR(148, 116, 14, 32, -.6 + .2 * W(4)), '#e7f5ff', {gap: 4});
      const body = cloudPts(100, 134, 52, 46, 7, .08);
      shape(body, '#e7f5ff', {gap: 4}); shade(body, '#74c0fc', 150);
      line([[88, 140], [92, 150], [96, 140]], '#74c0fc', 2); line([[106, 150], [110, 160], [114, 150]], '#74c0fc', 2);
      blob(40, 150, 12, 11, '#e7f5ff', {gap: 4, n: 12});
      shape([[78, 56], [72, 28], [90, 50]], '#a5d8ff', {gap: 3}); shape([[122, 56], [128, 28], [110, 50]], '#a5d8ff', {gap: 3});
      shape(cloudPts(100, 82, 40, 34, 6, .1), '#e7f5ff', {gap: 4});
      blob(100, 88, 26, 22, '#a5d8ff', {gap: 4, tint: '55'});
      eye(88, 84, 8, {iris: '#1c7ed6'}); eye(112, 84, 8, {iris: '#1c7ed6'});
      brow(72, 68, 96, 79, 6.5); brow(104, 79, 128, 68, 6.5);
      blob(100, 106, 12, 8 + 2 * W(6), '#364fc7', {noHatch: true, tint: 'ff', n: 12});
      fangs(100, 100, [-6, 6], 3.5);
    }},

    /* 4 ---------------------------------------------------------------- */
    { name: 'Hiệp Sĩ Áo Giáp Gỉ', desc: 'Bộ giáp gỉ sét kêu cót két mỗi bước đi, vung kiếm cùn vẫn rất hăng.', float: false, draw() {
      shadow(100, 52);
      shape(rectPts(82, 150, 96, 178), '#868e96', {gap: 4}); shape(rectPts(104, 150, 118, 178), '#868e96', {gap: 4});
      blob(86, 182, 12, 5, '#6c757d', {gap: 3, n: 12}); blob(114, 182, 12, 5, '#6c757d', {gap: 3, n: 12});
      const a = .5 + .14 * W(3);
      const hx = 140, hy = 120, tx = hx + 50 * Math.sin(a), ty = hy - 50 * Math.cos(a);
      line([[hx, hy], [tx, ty]], INK, 7); line([[hx, hy], [tx, ty]], '#ced4da', 3.6);
      line([[hx - 8, hy - 6], [hx + 8, hy + 6]], '#d9480f', 4);
      dot(tx - 5, ty + 14, 2.4, '#d9480f');
      shape(rectPts(72, 102, 128, 154), '#adb5bd');
      line([[72, 140], [128, 140]], INK, 3);
      blob(86, 120, 9, 7, '#d9480f', {gap: 3, n: 10}); blob(116, 126, 7, 8, '#d9480f', {gap: 3, n: 10}); blob(98, 148, 8, 4, '#d9480f', {gap: 3, n: 10});
      blob(70, 108, 10, 9, '#868e96', {gap: 4, n: 12}); blob(130, 108, 10, 9, '#868e96', {gap: 4, n: 12});
      shape([[34, 108], [66, 108], [66, 136], [50, 158], [34, 136]], '#d9480f', {gap: 3.5});
      line([[50, 112], [50, 150]], INK, 2.4); line([[38, 124], [62, 124]], INK, 2.4);
      shape([[96, 46], [90, 28 + 3 * W(4)], [104, 20], [118, 30 + 3 * W(4)], [106, 48]], '#e03131', {gap: 3});
      const helm = ell(100, 74, 28, 28, 16, PI, 2 * PI).concat([[128, 98], [72, 98]]);
      shape(helm, '#adb5bd');
      shape(rectPts(76, 74, 124, 86), '#212529', {noHatch: true, tint: 'ff'});
      dot(90, 80, 3.4, '#fcc419'); dot(110, 80, 3.4, '#fcc419');
      brow(76, 66, 98, 74, 4); brow(102, 74, 124, 66, 4);
      [88, 100, 112].forEach(x => line([[x, 89], [x, 96]], INK, 1.8));
      blob(116, 62, 6, 5, '#d9480f', {gap: 3, n: 10});
      if ((T % 2) < .6) txt('ÉT ÉT!', 46, 62, 14, '#e8590c', -.3);
    }},

    /* 5 ---------------------------------------------------------------- */
    { name: 'Máy Hút Số', desc: 'Robot hút bụi khổng lồ, nuốt sạch mọi con số trên bảng và trong vở.', float: false, draw() {
      shadow(112, 60);
      ['7', '3', '+', '9', '÷'].forEach((c, i) => {
        const p = (T * .5 + i * .2) % 1, y0 = [60, 100, 170, 40, 150][i];
        txt(c, 4 + p * 40, y0 + (137 - y0) * p, 22 * (1 - p * .7), '#7048e8', p * 6);
      });
      line([[14, 122], [30, 130]], '#adb5bd', 1.6); line([[14, 150], [30, 144]], '#adb5bd', 1.6);
      line([[100, 138], [84, 162], [66, 156], [58, 140]], INK, 9); line([[100, 138], [84, 162], [66, 156], [58, 140]], '#868e96', 5);
      shape([[74, 126], [74, 148], [44, 164], [44, 110]], '#adb5bd', {gap: 4});
      blob(44, 137, 5, 26, '#212529', {noHatch: true, tint: 'ff', n: 12});
      line([[134, 70], [134, 48]], INK, 3); blob(134, 44, 5, 5, '#e03131', {gap: 2, n: 8});
      const tank = ell(134, 94, 36, 20, 12, PI, 2 * PI).concat([[170, 156], [98, 156]]);
      shape(tank, '#e8590c');
      shape(rectPts(108, 98, 160, 128), '#212529', {noHatch: true, tint: 'ff'});
      eye(124, 114, 8, {iris: '#fcc419'}); eye(146, 114, 8, {iris: '#fcc419'});
      line([[112, 102], [132, 108]], '#ffd43b', 3.4); line([[138, 108], [158, 102]], '#ffd43b', 3.4);
      [136, 142, 148].forEach(y => line([[112, y], [158, y]], INK, 2));
      blob(112, 170, 14, 14, '#343a40', {gap: 3, n: 14}); blob(158, 170, 14, 14, '#343a40', {gap: 3, n: 14});
      dot(112, 170, 4, '#adb5bd'); dot(158, 170, 4, '#adb5bd');
    }},

    /* 6 ---------------------------------------------------------------- */
    { name: 'Kền Kền Sa Mạc', desc: 'Kền kền đeo kính bay, chờ ai làm sai bài là sà xuống chấm điểm trừ.', float: false, draw() {
      shadow(100, 52);
      shape([[72, 160], [36, 184], [60, 188], [82, 176]], '#4a3728', {gap: 4});
      line([[90, 168], [90, 184]], INK, 4); line([[112, 168], [112, 184]], INK, 4);
      line([[82, 184], [100, 184]], '#fab005', 3); line([[104, 184], [122, 184]], '#fab005', 3);
      blob(100, 138, 42, 40, '#6f4e37', {gap: 4});
      shape(ellR(84, 140, 20, 34, .3), '#4a3728', {gap: 4});
      line([[76, 128], [86, 150]], '#6f4e37', 2); line([[86, 124], [96, 146]], '#6f4e37', 2);
      shape([[98, 100], [100, 64], [122, 62], [124, 100]], '#f4a6a0', {gap: 4});
      shape(cloudPts(106, 104, 28, 15, 7, .15), '#fff5e0', {gap: 5});
      ctx.save(); ctx.translate(2 * W(3), 1.5 * W(6));
      blob(114, 56, 20, 18, '#f4a6a0', {gap: 4, n: 18});
      shape([[130, 50], [152, 54], [156, 66], [146, 64], [148, 74], [130, 66]], '#fab005', {gap: 3});
      line([[94, 50], [108, 48]], '#6f4e37', 4);
      blob(118, 54, 11, 11, '#a5d8ff', {gap: 3, n: 14});
      eye(118, 54, 6, {iris: '#e03131'});
      brow(106, 42, 130, 48, 4.5);
      line([[111, 47], [115, 44]], '#fff', 2);
      ctx.restore();
    }},

    /* 7 ---------------------------------------------------------------- */
    { name: 'Tê Giác Thiết Giáp', desc: 'Tê giác mặc giáp thép, đâm sầm xuyên tường chỉ vì bị gọi là to xác.', float: false, draw() {
      shadow(100, 72);
      [[52, 72], [76, 96], [112, 132], [136, 156]].forEach(([a, b]) => shape(rectPts(a, 150, b, 182), '#5f6b7a', {gap: 4}));
      line([[40, 122], [26, 138], [30, 150]], INK, 4);
      const b = 1.5 * W(8);
      ctx.save(); ctx.translate(0, b);
      blob(98, 128, 60, 40, '#74839a');
      shape([[56, 98], [80, 86], [104, 84], [128, 90], [148, 102], [120, 106], [90, 106], [62, 110]], '#ced4da', {gap: 4});
      [[74, 98], [96, 96], [118, 98], [138, 104]].forEach(([x, y]) => dot(x, y, 2.4));
      line([[66, 122], [130, 122]], '#f08c00', 4);
      shape([[138, 98], [132, 80], [150, 92]], '#5f6b7a', {gap: 3});
      shape([[138, 102], [172, 108], [186, 138], [176, 156], [146, 152], [134, 132]], '#74839a');
      shape([[138, 100], [160, 96], [172, 108], [150, 114]], '#ced4da', {gap: 3});
      shape([[168, 112], [196, 82], [186, 128]], '#fcc419', {gap: 3});
      shape([[152, 106], [160, 86], [166, 110]], '#fcc419', {gap: 3});
      eye(156, 122, 6); brow(144, 108, 166, 116, 5);
      line([[150, 150], [172, 146]], INK, 2.6);
      ctx.restore();
      for (let i = 0; i < 3; i++) { const p = (T * 1.2 + i / 3) % 1; blob(188 + p * 8, 140 - p * 12, 3 + p * 5, 3 + p * 5, '#e9ecef', {noHatch: true, n: 10}); }
    }},

    /* 8 ---------------------------------------------------------------- */
    { name: 'Nữ Hoàng Ong Bắp Cày', desc: 'Nữ hoàng ong chúa kiêu kỳ, quyền trượng nhọn như cái kim chích mông.', float: true, draw() {
      const r = .6 + .15 * W(25);
      shape(ellR(68, 82, 34, 13, -r), '#74c0fc', {gap: 6, tint: '22'});
      shape(ellR(132, 82, 34, 13, r), '#74c0fc', {gap: 6, tint: '22'});
      shape([[95, 172], [100, 192], [105, 172]], '#343a40', {gap: 2.5});
      blob(100, 142, 24, 34, '#fcc419', {gap: 4});
      [130, 144, 158].forEach(y => line(ell(100, y - 6, 21, 7, 8, .15, PI - .15), INK, 5));
      line([[150, 96], [146, 170]], '#6f4e37', 3);
      shape([[142, 90], [150, 62], [158, 90]], '#e03131', {gap: 2.5});
      blob(150, 94, 6, 6, '#fab005', {gap: 2, n: 10});
      line([[116, 108], [142, 114]], INK, 4);
      blob(100, 104, 20, 18, '#343a40', {gap: 3});
      blob(100, 92, 18, 6, '#fcc419', {gap: 3, n: 12});
      blob(100, 66, 24, 22, '#fcc419', {gap: 4});
      line([[86, 50], [72, 36], [64, 24 + 3 * W(4)]], INK, 2.4); dot(64, 24 + 3 * W(4), 3);
      line([[114, 50], [128, 36], [136, 24 + 3 * W(4, 1)]], INK, 2.4); dot(136, 24 + 3 * W(4, 1), 3);
      eye(90, 66, 8, {iris: '#7048e8'}); eye(110, 66, 8, {iris: '#7048e8'});
      brow(78, 56, 94, 62, 4.5); brow(106, 62, 122, 56, 4.5);
      line(ell(100, 76, 8, 4, 8, .3, PI - .3), INK, 2.4);
      shape([[82, 52], [84, 30], [92, 42], [100, 24], [108, 42], [116, 30], [118, 52]], '#7048e8', {gap: 3});
      dot(100, 46, 2.5, '#fcc419');
    }},

    /* 9 ---------------------------------------------------------------- */
    { name: 'Kraken Tí Hon', desc: 'Quái biển bé tí ngồi trong xô nước, nhưng nổi cáu thì tạt ướt cả lớp.', float: false, draw() {
      shadow(100, 58);
      [-1, 1].forEach(s => {
        const pts = Array.from({length: 7}, (_, i) => [100 + s * (26 + i * i * 1.6) + 5 * Math.sin(i * .9 + T * 3 + s), 84 - i * 7 + i * i * .6]);
        line(pts, INK, 8); line(pts, '#9c36b5', 4.6);
      });
      blob(100, 100, 36, 32, '#9c36b5', {gap: 4});
      eye(86, 98, 10, {iris: '#ffd43b'}); eye(114, 98, 10, {iris: '#ffd43b'});
      brow(70, 82, 94, 90, 5.5); brow(106, 90, 130, 82, 5.5);
      shape([[93, 114], [107, 114], [100, 124]], '#f783ac', {noHatch: true, tint: 'ff'});
      line(ell(54, 142, 9, 12, 10, PI * .5, PI * 1.5), INK, 3); line(ell(146, 142, 9, 12, 10, -PI * .5, PI * .5), INK, 3);
      shape([[60, 128], [140, 128], [124, 184], [76, 184]], '#868e96', {gap: 4});
      shape(rectPts(54, 122, 146, 134), '#adb5bd', {gap: 4});
      line([[74, 150], [92, 154]], '#d9480f', 3); line([[110, 164], [124, 160]], '#d9480f', 3);
      [-1, 1].forEach(s => {
        const pts = Array.from({length: 8}, (_, i) => [100 + s * (46 + 2 * Math.sin(i * .8 + T * 3 + s)) + s * i * 2, 130 + i * 7]);
        line(pts, INK, 8.5); line(pts, '#9c36b5', 5);
        dot(pts[3][0] - s * 2, pts[3][1], 1.6, '#f1f3f5'); dot(pts[5][0] - s * 2, pts[5][1], 1.6, '#f1f3f5');
      });
      for (let i = 0; i < 3; i++) { const p = (T * .9 + i / 3) % 1; dot(70 + i * 30, 60 - p * 30, 3 * (1 - p) + 1, '#74c0fc'); }
    }},

    /* 10 --------------------------------------------------------------- */
    { name: 'Pharaoh Mèo', desc: 'Pharaoh mèo cổ đại đòi cả kim tự tháp nộp đồ ăn vặt mỗi ngày.', float: false, draw() {
      shadow(100, 52);
      const tail = Array.from({length: 10}, (_, i) => [132 + i * 3.4, 172 - i * 4 + 7 * Math.sin(i * .6 + T * 3)]);
      line(tail, INK, 7); line(tail, '#ff922b', 3.6);
      line([[150, 100], [152, 184]], '#fab005', 3);
      line(ell(150, 90, 6, 8, 10), '#fab005', 3); line([[142, 102], [158, 102]], '#fab005', 3);
      blob(100, 152, 36, 34, '#ff922b', {gap: 4});
      blob(100, 162, 18, 20, '#ffe8cc', {noHatch: true, tint: 'ff'});
      blob(84, 181, 12, 5, '#ff922b', {gap: 3, n: 12}); blob(116, 181, 12, 5, '#ff922b', {gap: 3, n: 12});
      shape([[66, 84], [56, 146], [78, 142], [80, 100]], '#fab005', {gap: 4});
      shape(mir([[66, 84], [56, 146], [78, 142], [80, 100]]), '#fab005', {gap: 4});
      [104, 118, 132].forEach(y => { line([[58, y], [78, y - 3]], '#1c7ed6', 3); line([[142, y], [122, y - 3]], '#1c7ed6', 3); });
      shape([[72, 126], [128, 126], [120, 144], [100, 152], [80, 144]], '#fcc419', {gap: 3});
      dot(86, 134, 2.4, '#1c7ed6'); dot(114, 134, 2.4, '#1c7ed6'); dot(100, 142, 2.4, '#e03131');
      blob(100, 88, 32, 28, '#ff922b', {gap: 4});
      shape([[66, 80], [72, 56], [100, 46], [128, 56], [134, 80], [124, 70], [100, 62], [76, 70]], '#fab005', {gap: 3, angle: -.7});
      shape([[72, 62], [70, 36], [90, 54]], '#ff922b', {gap: 3}); shape([[128, 62], [130, 36], [110, 54]], '#ff922b', {gap: 3});
      shape([[96, 66], [100, 48], [104, 66]], '#40c057', {gap: 2.5});
      eye(86, 90, 8, {iris: '#94d82d', slit: true}); eye(114, 90, 8, {iris: '#94d82d', slit: true});
      line([[76, 94], [64, 98]], INK, 3); line([[124, 94], [136, 98]], INK, 3);
      brow(74, 80, 94, 86, 4); brow(106, 86, 126, 80, 4);
      fill([[96, 99], [104, 99], [100, 104]], '#f783ac', .3);
      line(ell(95, 106, 5, 3, 6, .2, PI - .2), INK, 2); line(ell(105, 106, 5, 3, 6, .2, PI - .2), INK, 2);
      [-1, 1].forEach(s => line([[100 + s * 12, 102], [100 + s * 38, 98 + 3 * W(5, s)]], INK, 1.4));
      shape([[96, 112], [104, 112], [102, 130], [98, 130]], '#1c7ed6', {gap: 2.5});
    }},

    /* 11 --------------------------------------------------------------- */
    { name: 'Pháp Sư Gương', desc: 'Pháp sư mặt gương, soi ra điểm yếu của bạn rồi cười khúc khích.', float: false, draw() {
      shadow(100, 55);
      line([[154, 100], [154, 184]], '#8a5a32', 4);
      shape(starPts(154, 84, 15, 6, 4, T * 1.5), '#a5d8ff', {gap: 3});
      shape([[74, 106], [126, 106], [150, 184], [50, 184]], '#5f3dc4', {gap: 4});
      shape(starPts(84, 150, 7, 3, 5), '#fcc419', {noHatch: true, tint: 'ff'});
      shape(starPts(116, 166, 6, 2.6, 5), '#fcc419', {noHatch: true, tint: 'ff'});
      line([[124, 116], [148, 108]], '#5f3dc4', 9); blob(150, 108, 8, 8, '#dee2e6', {gap: 3, n: 10});
      shape([[52, 100], [52, 52], [100, 8], [148, 52], [148, 100]], '#5f3dc4', {gap: 4});
      blob(100, 68, 38, 46, '#fcc419', {gap: 4});
      blob(100, 18, 7, 7, '#fcc419', {gap: 3, n: 10}); blob(62, 68, 6, 6, '#fcc419', {gap: 3, n: 10}); blob(138, 68, 6, 6, '#fcc419', {gap: 3, n: 10});
      blob(100, 68, 30, 38, '#a5d8ff', {gap: 3, tint: '55'});
      ctx.save(); ctx.beginPath(); ctx.ellipse(100, 68, 30, 38, 0, 0, 7); ctx.clip();
      const sx = ((T * 30) % 110) - 40;
      line([[sx, 120], [sx + 40, 20]], 'rgba(255,255,255,.85)', 9); line([[sx + 18, 120], [sx + 58, 20]], 'rgba(255,255,255,.7)', 4);
      ctx.restore();
      eye(88, 62, 8, {iris: '#e64980'}); eye(112, 62, 8, {iris: '#e64980'});
      brow(76, 50, 94, 58, 4); brow(106, 58, 124, 50, 4);
      line(ell(100, 84, 12, 6, 8, .2, PI - .2), '#7048e8', 2.6);
      [[0, 1.5], [PI, 1.5]].forEach(([ph], k) => { const a = T * 1.5 + ph; shape(starPts(100 + 70 * Math.cos(a), 122 + 12 * Math.sin(a), 8, 3, 4, a), '#a5d8ff', {noHatch: true, tint: 'ff'}); });
    }},

    /* 12 --------------------------------------------------------------- */
    { name: 'Nam Châm Ác', desc: 'Nam châm móng ngựa hút sạch ốc vít, ai đeo đồ sắt là bị kéo bay theo.', float: false, draw() {
      shadow(100, 66);
      const outer = ell(100, 130, 64, 76, 24, PI, 2 * PI);
      const inner = ell(100, 130, 28, 40, 16, 2 * PI, PI);
      shape(outer.concat([[164, 184], [128, 184]], inner, [[72, 184], [36, 184]]), '#e03131');
      shape(rectPts(36, 158, 72, 186), '#ced4da', {gap: 4}); shape(rectPts(128, 158, 164, 186), '#ced4da', {gap: 4});
      txt('N', 54, 180, 15, '#e03131'); txt('S', 146, 180, 15, '#1c7ed6');
      eye(82, 78, 8, {iris: '#fcc419'}); eye(118, 78, 8, {iris: '#fcc419'});
      brow(68, 64, 92, 74, 5); brow(108, 74, 132, 64, 5);
      line([[88, 90], [94, 85], [100, 90], [106, 85], [112, 90]], INK, 2.6);
      [[4, 30], [196, 44], [100, 2]].forEach(([sx, sy], i) => {
        const p = (T * .4 + i / 3) % 1, x = sx + (100 - sx) * p, y = sy + (160 - sy) * p;
        blob(x, y, 5 * (1 - p * .4), 5 * (1 - p * .4), '#868e96', {noHatch: true, tint: 'ff', n: 6});
        line([[x - 3, y], [x + 3, y]], INK, 1.4);
      });
    }},

    /* 13 --------------------------------------------------------------- */
    { name: 'Tia Chớp Ma', desc: 'Con ma sét nhỏ xíu, vừa cười khúc khích vừa làm cả phòng mất điện.', float: true, draw() {
      shape(starPts(100, 78, 62, 40, 10, .4 * W(.8)), '#ffa94d', {gap: 4, angle: -.7});
      shape([[72, 100], [128, 100], [112, 128], [130, 128], [92, 188], [100, 148], [78, 148]], '#ffd43b', {gap: 3, angle: -.9});
      blob(52, 118, 9, 6, '#ffd43b', {gap: 3, n: 10}); blob(148, 118, 9, 6, '#ffd43b', {gap: 3, n: 10});
      blob(100, 78, 38, 34, '#ffd43b', {gap: 4});
      eye(86, 76, 10, {iris: '#e8590c'}); eye(114, 76, 10, {iris: '#e8590c'});
      brow(70, 60, 94, 69, 5.5); brow(106, 69, 130, 60, 5.5);
      blob(100, 98, 12, 7, '#3b1f0b', {noHatch: true, tint: 'ff', n: 12});
      fangs(100, 93, [-6, 6], 3.5);
      sparkle(34, 50, 5 + 3 * W(7)); sparkle(168, 134, 4 + 2 * W(7, 2));
      if ((T % .6) < .3) { line([[160, 36], [168, 46], [160, 54], [172, 66]], '#fcc419', 2.4); line([[36, 150], [28, 160], [38, 166], [30, 178]], '#fcc419', 2.4); }
    }},

    /* 14 --------------------------------------------------------------- */
    { name: 'Thiên Thạch Gầm', desc: 'Tảng đá lửa lao từ trời xuống, vừa rơi vừa gầm ầm ĩ cả bầu trời.', float: true, draw() {
      shape([[110, 86], [150, 66], [196, 22 + 6 * W(9)], [160, 92], [130, 112]], '#e8590c', {gap: 4});
      shape([[128, 110], [166, 100], [198, 80 + 6 * W(11)], [160, 126], [136, 134]], '#fd7e14', {gap: 4});
      shape([[116, 94], [150, 80], [182, 46 + 5 * W(13)], [152, 100]], '#fcc419', {gap: 3});
      dot(176, 30 + 6 * W(5), 2.4, '#fab005'); dot(186, 104 + 5 * W(6), 2.4, '#fab005');
      const rock = cloudPts(80, 122, 50, 46, 5, .1);
      shape(rock, '#8d7b68', {gap: 4}); shade(rock, '#5c4a3a', 140);
      blob(54, 98, 7, 5, '#5c4a3a', {gap: 3, n: 10}); blob(106, 94, 6, 4, '#5c4a3a', {gap: 3, n: 10}); blob(62, 152, 8, 5, '#5c4a3a', {gap: 3, n: 10});
      eye(66, 104, 10, {iris: '#ff6b6b'}); eye(98, 100, 10, {iris: '#ff6b6b'});
      brow(52, 88, 76, 98, 6); brow(88, 94, 112, 84, 6);
      const o = 4 * W(6);
      shape([[54, 128], [74, 124], [96, 128], [104, 142], [88, 158 + o], [64, 158 + o], [50, 146]], '#3b1f0b', {noHatch: true, tint: 'ff'});
      fangs(78, 126, [-12, 0, 12], 3.4);
      txt('GẦM!', 40, 50, 15 + 3 * W(8), '#e8590c', -.3);
    }},

    /* 15 --------------------------------------------------------------- */
    { name: 'Hố Đen Bé Con', desc: 'Hố đen tí hon hay giận dỗi, nuốt mất cây bút chì rồi giả vờ không biết.', float: true, draw() {
      const sp = Array.from({length: 36}, (_, i) => { const t = i / 35, a = t * PI * 3.2 + T * 2.2, r = 88 - t * 52; return [100 + Math.cos(a) * r, 108 + Math.sin(a) * r * .55]; });
      line(sp, '#be4bdb', 2);
      for (let i = 0; i < 4; i++) {
        const p = (T * .3 + i / 4) % 1, a = i * 1.7 + p * 4, r = 90 * (1 - p) + 30;
        sparkle(100 + Math.cos(a) * r, 108 + Math.sin(a) * r * .55, 3.5 * (1 - p) + .6);
      }
      line(ell(100, 108, 70, 18, 24), '#f783ac', 3);
      const b = ell(100, 104, 40, 38, 24);
      fill(b, '#25103f', 0); hatch(b, '#7048e8', .6, 5, 1.6); line(b, INK, 2.8, true);
      line(ell(100, 108, 70, 18, 24, 0, PI), '#f783ac', 3.6); line(ell(100, 110, 66, 16, 24, .1, PI - .1), '#fcc419', 1.6);
      eye(86, 96, 10, {iris: '#e599f7'}); eye(114, 96, 10, {iris: '#e599f7'});
      line([[72, 80], [94, 88]], '#f1f3f5', 4.5); line([[106, 88], [128, 80]], '#f1f3f5', 4.5);
      line(ell(100, 118, 8, 4, 8, .2, PI - .2), '#f1f3f5', 2.4);
      fangs(100, 118, [-4, 4], 2.4);
    }},

    /* 16 --------------------------------------------------------------- */
    { name: 'Tướng Cánh Cụt Đế Chế', desc: 'Tướng chim cánh cụt ngực đầy huy chương, ra lệnh thi hành kỷ luật băng giá.', float: false, draw() {
      shadow(100, 52);
      blob(84, 182, 14, 6, '#ff922b', {gap: 3, n: 12}); blob(116, 182, 14, 6, '#ff922b', {gap: 3, n: 12});
      shape(ellR(58, 130, 9, 26, .25), '#343a40', {gap: 3});
      blob(100, 128, 44, 54, '#343a40', {gap: 4});
      blob(100, 136, 30, 44, '#ffffff', {noHatch: true});
      [[84, 122], [100, 132], [116, 122]].forEach(([x, y], i) => {
        shape([[x - 3, y - 10], [x + 3, y - 10], [x + 3, y], [x - 3, y]], i === 1 ? '#1c7ed6' : '#e03131', {noHatch: true, tint: 'ff'});
        shape(starPts(x, y + 6, 6, 2.8), '#fcc419', {noHatch: true, tint: 'ff'});
      });
      blob(64, 98, 10, 5, '#fcc419', {gap: 3, n: 10}); blob(136, 98, 10, 5, '#fcc419', {gap: 3, n: 10});
      shape(ellR(140, 90, 9, 24, -.9 + .1 * W(4)), '#343a40', {gap: 3});
      blob(100, 72, 32, 28, '#343a40', {gap: 4});
      blob(100, 78, 24, 16, '#f1f3f5', {noHatch: true, tint: 'ff'});
      eye(90, 76, 7); eye(110, 76, 7);
      brow(78, 66, 96, 72, 5); brow(104, 72, 122, 66, 5);
      shape([[92, 86], [108, 86], [100, 96]], '#ff922b', {gap: 2.5});
      shape([[62, 58], [138, 58], [132, 34], [68, 34]], '#1c3a6b', {gap: 3});
      shape([[62, 58], [138, 58], [142, 65], [58, 65]], '#212529', {gap: 3});
      line([[66, 52], [134, 52]], '#fcc419', 4);
      shape(starPts(100, 44, 6, 2.8), '#fcc419', {noHatch: true, tint: 'ff'});
    }},

    /* 17 --------------------------------------------------------------- */
    { name: 'Cua Hoàng Đế', desc: 'Cua đội vương miện, càng khổng lồ kẹp là chẳng ai thoát khỏi lệnh vua.', float: false, draw() {
      shadow(100, 64);
      for (let i = 0; i < 3; i++) {
        const p = [[62, 142 + i * 8], [38 - i * 2, 150 + i * 9 + 2 * W(5, i)], [30 - i * 2, 178 + i * 2]];
        line(p, '#c92a2a', 5); line(mir(p), '#c92a2a', 5);
      }
      line([[140, 132], [160, 104]], INK, 9); line([[140, 132], [160, 104]], '#c92a2a', 5.5);
      line([[58, 134], [42, 118]], INK, 7); line([[58, 134], [42, 118]], '#c92a2a', 4);
      blob(100, 142, 56, 34, '#e03131', {gap: 4});
      [[76, 140], [124, 140], [100, 156]].forEach(([x, y]) => dot(x, y, 2.6, '#ffa8a8'));
      const a = .15 + .3 * Math.abs(W(3));
      ctx.save(); ctx.translate(160, 100); ctx.rotate(-.9);
      ctx.save(); ctx.rotate(-a); shape([[0, -10], [36, -12], [46, -2], [10, -2]], '#e03131', {gap: 3}); ctx.restore();
      ctx.save(); ctx.rotate(a); shape([[0, 10], [34, 12], [44, 4], [10, 2]], '#e03131', {gap: 3}); ctx.restore();
      blob(0, 0, 18, 16, '#e03131', {gap: 4});
      ctx.restore();
      blob(34, 112, 11, 9, '#e03131', {gap: 3, n: 12});
      line([[72, 118], [66, 94]], INK, 3); line([[128, 118], [134, 94]], INK, 3);
      eye(66, 86, 8, {iris: '#212529'}); eye(134, 86, 8, {iris: '#212529'});
      brow(54, 74, 74, 80, 4.5); brow(126, 80, 146, 74, 4.5);
      shape([[80, 116], [82, 94], [91, 106], [100, 90], [109, 106], [118, 94], [120, 116]], '#fcc419', {gap: 3});
      dot(100, 108, 3, '#4dabf7');
      frown(100, 132, 12, .6); fangs(100, 134, [-7, 7], 3.2);
    }},

    /* 18 --------------------------------------------------------------- */
    { name: 'Mũ Phù Thủy Sống', desc: 'Chiếc mũ phù thủy biết bay, vỗ cánh dơi và cắn đầu ai dám đội thử.', float: true, draw() {
      const wing = [[72, 100], [34, 80], [42, 96], [28, 104], [46, 112], [72, 118]];
      ctx.save(); ctx.translate(72, 110); ctx.scale(1, .8 + .3 * W(8)); ctx.translate(-72, -110);
      shape(wing, '#343a40', {gap: 4}); ctx.restore();
      ctx.save(); ctx.translate(128, 110); ctx.scale(1, .8 + .3 * W(8)); ctx.translate(-128, -110);
      shape(mir(wing), '#343a40', {gap: 4}); ctx.restore();
      const brim = Array.from({length: 25}, (_, i) => { const a = i / 24 * 2 * PI; return [100 + Math.cos(a) * 74, 152 + Math.sin(a) * (16 + 2 * Math.sin(a * 3 + T * 3))]; });
      shape(brim, '#5f3dc4', {gap: 4});
      const tx = 142 + 6 * W(2), ty = 38 + 3 * W(3);
      shape([[66, 148], [78, 100], [92, 62], [110, 36], [130, 26], [tx, ty], [126, 48], [118, 70], [126, 104], [138, 148]], '#7048e8', {gap: 4});
      shape([[70, 128], [128, 128], [132, 146], [66, 146]], '#fcc419', {gap: 3});
      shape(rectPts(92, 126, 108, 148), '#f08c00', {gap: 3});
      eye(94, 94, 8, {iris: '#ffd43b', slit: true}); eye(114, 94, 8, {iris: '#ffd43b', slit: true});
      brow(82, 82, 100, 88, 4.5); brow(108, 88, 124, 82, 4.5);
      shape([[90, 108], [120, 108], [114, 120], [96, 120]], '#3b1f0b', {noHatch: true, tint: 'ff'});
      fangs(105, 108, [-6, 6], 3);
      sparkle(tx + 10, ty - 8, 4 + 2 * W(6));
    }},

    /* 19 --------------------------------------------------------------- */
    { name: 'Nhện Máy Đào Hầm', desc: 'Nhện sắt mũi khoan xoay tít, đào hầm chui vào tận phòng kho báu.', float: false, draw() {
      shadow(100, 56);
      for (let i = 0; i < 3; i++) {
        const p = [[68, 90 + i * 8], [36 - i * 3, 76 + i * 10 + 3 * W(5, i)], [26 + i * 3, 176 + i * 3]];
        line(p, INK, 4.5); line(mir(p), INK, 4.5);
        dot(p[1][0], p[1][1], 3.4, '#f59f00'); dot(200 - p[1][0], p[1][1], 3.4, '#f59f00');
      }
      shape([[84, 112], [116, 112], [100, 178]], '#adb5bd', {gap: 4});
      for (let k = 0; k < 4; k++) {
        const y = 118 + ((k * 14 + T * 30) % 56), hw = 14 * (1 - (y - 118) / 58);
        line([[100 - hw, y], [100 + hw, y + 6]], '#e8590c', 3);
      }
      for (let i = 0; i < 3; i++) { const p = (T * 2 + i / 3) % 1; dot(100 + (i - 1) * 22 * p, 176 - 24 * p, 3, '#8a7a6a'); }
      blob(100, 86, 36, 32, '#f59f00', {gap: 4});
      dot(76, 100, 2.2); dot(124, 100, 2.2);
      shape(ell(100, 62, 22, 14, 10, PI, 2 * PI).concat([[122, 64], [78, 64]]), '#ffd43b', {gap: 3});
      blob(100, 54, 6, 5, '#ffffff', {noHatch: true, n: 10});
      eye(88, 88, 10, {iris: '#e03131'}); eye(112, 88, 10, {iris: '#e03131'});
      brow(72, 72, 94, 82, 5.5); brow(106, 82, 128, 72, 5.5);
      line([[88, 106], [94, 102], [100, 106], [106, 102], [112, 106]], INK, 2.4);
    }},

    /* 20 --------------------------------------------------------------- */
    { name: 'Lỗi 404', desc: 'Sinh vật lỗi hình ảnh, giật cục như pixel vỡ và biến mất khi bị nhìn.', float: false, draw() {
      const rows = ['...#....#...', '..##....##..', '.##########.', '############', '############', '############', '############', '.##########.', '#.########.#', '#..######..#', '...##..##...', '...##..##...', '..###..###..'];
      const S = 10, x0 = 40, y0 = 48;
      const hh = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
      const tk = Math.floor(T * 7);
      const sh = j => hh(j, tk) > .82 ? (hh(j, tk + 5) - .5) * 30 : 0;
      shadow(100, 55, 182);
      ctx.globalAlpha = .55;
      [['#f06595', -5], ['#22b8cf', 5]].forEach(([c, dx]) => {
        ctx.fillStyle = c;
        rows.forEach((r, j) => { for (let i = 0; i < 12; i++) if (r[i] === '#') ctx.fillRect(x0 + i * S + dx + sh(j), y0 + j * S, S, S); });
      });
      ctx.globalAlpha = 1;
      ctx.strokeStyle = INK; ctx.lineWidth = 1.6;
      rows.forEach((r, j) => {
        for (let i = 0; i < 12; i++) {
          if (r[i] !== '#' || hh(i * 3 + j, tk) > .94) continue;
          ctx.fillStyle = hh(i, j) > .85 ? '#22b8cf' : (j < 3 ? '#845ef7' : '#7048e8');
          ctx.fillRect(x0 + i * S + sh(j), y0 + j * S, S, S);
          ctx.strokeRect(x0 + i * S + sh(j), y0 + j * S, S, S);
        }
      });
      [[62, 88], [98, 88]].forEach(([x, y]) => {
        fill([[x, y], [x + 22, y], [x + 22, y + 22], [x, y + 22]], '#fff', .5);
        line([[x + 4, y + 4], [x + 18, y + 18]], '#e03131', 3.4); line([[x + 18, y + 4], [x + 4, y + 18]], '#e03131', 3.4);
      });
      brow(58, 80, 86, 86, 5); brow(114, 86, 142, 80, 5);
      line([[64, 122], [74, 128], [84, 120], [94, 128], [104, 120], [114, 128], [124, 120], [134, 126]], '#fff', 3);
      if (tk % 5 < 3) txt('404', 156 + (hh(tk, 1) - .5) * 8, 38, 22, '#e03131', .2);
      ctx.fillStyle = '#22b8cf'; ctx.fillRect(20 + (hh(tk, 2) * 14), 70 + (T * 20) % 60, 6, 6);
      ctx.fillStyle = '#f06595'; ctx.fillRect(170 - (hh(tk, 3) * 14), 110 + (T * 16) % 50, 6, 6);
    }}
  ];
  return { villains: villains, heroes: [] };
}
