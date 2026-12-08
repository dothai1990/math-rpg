/* Part D: 20 new hero doodles for the Đội Chiến Binh Số (animals, food and living math objects). */
function CAST_PART_D(){
  /* ---------- local helpers (only pen-kit globals are available in the Worker) ---------- */
  const limb = (pts, c, w = 7) => { line(pts, INK, w + 3.5); line(pts, c, w); };
  const brows = (x, y, d, r) => {
    line([[x - d - r - 1, y - r - 5], [x - d + r, y - r - 2]], INK, 3);
    line([[x + d + r + 1, y - r - 5], [x + d - r, y - r - 2]], INK, 3);
  };
  const face = (x, y, d = 13, r = 6, mw = 6) => {
    eye(x - d, y, r, { pupil: .62 });
    eye(x + d, y, r, { pupil: .62 });
    brows(x, y, d, r);
    smile(x, y + r + 3, mw, .6);
  };
  const flame = (x, y, s, c1 = '#f76707', c2 = '#ffd43b') => {
    const f = 1 + .18 * W(9, x);
    shape([[x - 8 * s, y], [x - 10 * s, y - 10 * s], [x - 3 * s, y - 20 * s * f], [x - 2 * s, y - 28 * s * f],
      [x + 5 * s, y - 14 * s], [x + 11 * s, y - 20 * s * f], [x + 10 * s, y - 6 * s], [x + 7 * s, y]], c1, { gap: 3, angle: -.9 });
    shape([[x - 4 * s, y], [x - 4 * s, y - 8 * s], [x, y - 14 * s * f], [x + 5 * s, y - 6 * s], [x + 4 * s, y]], c2, { gap: 2.5, angle: -.9 });
  };
  const flake = (x, y, s, c = '#4dabf7') => {
    ctx.beginPath();
    for (let k = 0; k < 3; k++) {
      const a = k * PI / 3 + T * .8;
      ctx.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s);
      ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s);
    }
    ctx.strokeStyle = c; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.stroke();
  };
  const ticks = (x, y1, y2, step, len, dir = 1) => {
    ctx.beginPath();
    let k = 0;
    for (let y = y1; y <= y2; y += step, k++) {
      ctx.moveTo(x, y); ctx.lineTo(x + dir * (k % 5 === 0 ? len * 1.7 : k % 2 ? len * .7 : len), y);
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.stroke();
  };
  const pea = (cx, cy, r, band, k) => {
    const by = cy + 2.5 * W(3, k * 2);
    blob(cx, by, r, r, '#94d82d', { gap: 4, n: 18 });
    const tail = [[cx + r - 3, by - 7], [cx + r + 8, by - 5 + 4 * W(5, k)], [cx + r + 16, by - 11 + 5 * W(5, k + 1)]];
    limb(tail, band, 3.5);
    limb([[cx - r + 2, by - 7], [cx, by - 4], [cx + r - 2, by - 7]], band, 5);
    eye(cx - 7, by + 3, 4.6, { pupil: .62 });
    eye(cx + 7, by + 3, 4.6, { pupil: .62 });
    smile(cx, by + 9, 4.5, .6);
    return by;
  };

  const heroes = [
    /* 1 */
    { name: 'Chồn Ninja Gió', desc: 'Chồn ninja nhanh như gió, vung xoáy lốc cuốn bay mọi con số rối.', float: false, draw() {
      shadow(100, 50);
      limb(Array.from({ length: 14 }, (_, i) => [72 - i * 3.6, 158 - i * 4.5 + 5 * Math.sin(i * .6 + T * 4)]), '#c98a4b', 11);
      line(Array.from({ length: 44 }, (_, i) => { const a = i * .4 + T * 4, r = 3 + i * .7; return [160 + Math.cos(a) * r, 94 + Math.sin(a) * r * .95]; }), '#4dabf7', 2.8);
      [[20, 52], [14, 68]].forEach(([x, y], i) => line([[x + 4 * W(6, i), y], [x + 22, y]], '#a5d8ff', 2.2));
      blob(88, 180, 11, 7, '#364fc7', { gap: 4, n: 12 }); blob(112, 180, 11, 7, '#364fc7', { gap: 4, n: 12 });
      blob(100, 142, 25, 36, '#3b5bdb');
      shape(rectPts(76, 138, 124, 150), '#fab005', { gap: 3 });
      limb([[80, 128], [60, 142], [52, 156]], '#3b5bdb', 6); blob(50, 158, 6, 6, '#c98a4b', { gap: 3, n: 10 });
      limb([[122, 126], [140, 112], [150, 100]], '#3b5bdb', 6); blob(152, 98, 7, 7, '#c98a4b', { gap: 3, n: 10 });
      limb(Array.from({ length: 10 }, (_, i) => [98 - i * 8, 116 + i * 1.2 + 5 * Math.sin(i * .8 + T * 5)]), '#fa5252', 5);
      blob(76, 72, 8, 9, '#c98a4b', { gap: 4, n: 12 }); blob(124, 72, 8, 9, '#c98a4b', { gap: 4, n: 12 });
      blob(100, 94, 30, 24, '#c98a4b');
      blob(100, 104, 15, 9, '#f6e3c4', { noHatch: true });
      fill(ell(100, 100, 3, 2.4, 8), INK); smile(100, 104, 5, .5);
      limb(Array.from({ length: 8 }, (_, i) => [70 - i * 7, 85 + 4 * Math.sin(i * .9 + T * 6)]), '#12b886', 3);
      shape([[70, 80], [130, 80], [130, 90], [70, 90]], '#12b886', { gap: 3 });
      shape(rectPts(91, 79, 109, 91), '#ced4da', { gap: 3, w: 2 });
      line(ell(100, 85, 3.5, 3.5, 8, 0, PI * 1.5), INK, 1.8);
      eye(86, 98, 5.5, { pupil: .62 }); eye(114, 98, 5.5, { pupil: .62 });
    } },
    /* 2 */
    { name: 'Gấu Bắc Cực Thợ Rèn', desc: 'Chú gấu to khỏe rèn ra những thanh gươm, mỗi nhát búa đều tính đúng.', float: false, draw() {
      shadow(100, 62);
      shape([[18, 168], [62, 168], [56, 176], [50, 180], [50, 186], [30, 186], [30, 180], [24, 176]], '#495057', { gap: 4 });
      if (W(5) > 0) { sparkle(36, 158, 5, '#ff922b'); sparkle(54, 150, 3.5, '#fab005'); }
      blob(80, 181, 17, 8, '#8fb8dd', { gap: 6, tint: '18' }); blob(120, 181, 17, 8, '#8fb8dd', { gap: 6, tint: '18' });
      blob(100, 140, 42, 40, '#8fb8dd', { gap: 6, tint: '18' });
      shape([[72, 118], [128, 118], [134, 178], [66, 178]], '#a0622e', { gap: 4 });
      line([[76, 118], [88, 100]], '#a0622e', 3); line([[124, 118], [112, 100]], '#a0622e', 3);
      shape(rectPts(88, 146, 112, 164), '#8a5a32', { gap: 5, w: 2 });
      blob(62, 132, 11, 19, '#8fb8dd', { gap: 6, tint: '18' });
      limb([[132, 124], [146, 110]], '#8fb8dd', 11);
      ctx.save(); ctx.translate(148, 106); ctx.rotate(-.35 + .35 * W(4));
      limb([[0, 4], [0, -50]], '#a0622e', 4);
      shape(rectPts(-16, -66, 16, -44), '#868e96', { gap: 3 });
      ctx.restore();
      blob(148, 106, 10, 10, '#8fb8dd', { gap: 4, n: 12 });
      blob(70, 62, 9, 9, '#8fb8dd', { gap: 5, tint: '18', n: 12 }); blob(130, 62, 9, 9, '#8fb8dd', { gap: 5, tint: '18', n: 12 });
      blob(100, 86, 36, 30, '#8fb8dd', { gap: 6, tint: '18' });
      blob(88, 62, 9, 9, '#fab005', { gap: 3, n: 12 }); blob(112, 62, 9, 9, '#fab005', { gap: 3, n: 12 });
      blob(88, 62, 5, 5, '#a5d8ff', { noHatch: true, n: 10 }); blob(112, 62, 5, 5, '#a5d8ff', { noHatch: true, n: 10 });
      blob(100, 98, 16, 11, '#ffffff', { noHatch: true });
      fill(ell(100, 92, 5, 3.5, 8), INK); smile(100, 98, 6, .5);
      eye(85, 80, 5.5, { pupil: .62 }); eye(115, 80, 5.5, { pupil: .62 });
      brows(100, 80, 15, 5.5);
    } },
    /* 3 */
    { name: 'Sứa Ánh Sáng', desc: 'Nàng sứa phát sáng dịu dàng, chạm tay là hết đau và lấy lại sức.', float: true, draw() {
      const g = 62 + 5 * W(3);
      hatch(ell(100, 84, g, g * .9, 22), 'rgba(255,224,102,.35)', .3, 6, 3);
      hatch(ell(100, 84, g * .6, g * .55, 16), 'rgba(255,224,102,.45)', .3, 5, 3);
      [[60, '#f783ac'], [72, '#e599f7'], [128, '#e599f7'], [140, '#f783ac']].forEach(([x, c], k) => {
        limb(Array.from({ length: 8 }, (_, i) => [x + (k % 2 ? 1 : -1) * i * 1.2 + 6 * Math.sin(i * .9 + T * 3 + k), 100 + i * 10]), c, 4);
      });
      shape(heartPts(100, 140, 12 * (1 + .1 * W(5))), '#ff6b9d', { gap: 2.5, angle: .5 });
      limb([[80, 100], [78, 124], [90, 138]], '#e599f7', 4); limb([[120, 100], [122, 124], [110, 138]], '#e599f7', 4);
      const bell = ell(100, 88, 46, 44, 24, PI, PI * 2);
      for (let x = 146; x >= 54; x -= 11.5) bell.push([x, 90 + 5 * Math.abs(Math.sin(x / 9))]);
      shape(bell, '#e599f7', { gap: 5, tint: '40' });
      fill(ell(78, 56, 10, 5, 8), 'rgba(255,255,255,.8)');
      line(ell(100, 36, 18, 4, 12), '#fab005', 3.2);
      eye(84, 70, 7, { iris: '#7048e8' }); eye(116, 70, 7, { iris: '#7048e8' });
      brows(100, 70, 16, 7); smile(100, 80, 6, .6); cheek(70, 78); cheek(130, 78);
      sparkle(40, 60, 4 + 2 * W(4), '#40c057'); sparkle(160, 52, 5 + 2 * W(4, 2), '#40c057'); sparkle(150, 130, 4 + 2 * W(4, 4), '#fab005');
    } },
    /* 4 */
    { name: 'Tê Tê Lăn Tròn', desc: 'Chiến binh giáp vảy, cuộn tròn thành khiên lăn không gì phá nổi.', float: false, draw() {
      shadow(100, 56);
      limb([[64, 150], [40, 170], [16, 162]], '#a97c50', 12);
      blob(80, 182, 13, 6, '#8a6338', { gap: 4, n: 12 }); blob(110, 182, 13, 6, '#8a6338', { gap: 4, n: 12 });
      const bp = ell(96, 134, 38, 42, 22);
      shape(bp, '#a97c50', { gap: 5 });
      ctx.save(); poly(bp); ctx.clip();
      for (let r = 0; r < 6; r++) {
        const pts = [];
        for (let x = 46 + (r % 2) * 6; x < 140; x += 12) pts.push(...ell(x + 6, 104 + r * 12, 6, 6, 4, 0, PI));
        line(pts, '#6b4a2a', 2);
      }
      ctx.restore();
      limb(Array.from({ length: 9 }, (_, i) => [104 - i * 8, 114 + i * 1.5 + 4 * Math.sin(i * .8 + T * 5)]), '#fa5252', 5);
      blob(108, 84, 6, 6, '#c9a27a', { gap: 4, n: 10 });
      blob(120, 98, 18, 16, '#c9a27a', { gap: 5 });
      shape([[128, 90], [168, 106], [128, 114]], '#c9a27a', { gap: 4 });
      dot(167, 106, 3);
      eye(122, 94, 5.5, { pupil: .62 }); line([[114, 86], [128, 90]], INK, 3);
      line([[134, 110], [148, 109]], INK, 2);
      limb([[118, 132], [128, 140]], '#a97c50', 7);
      blob(142, 146, 25, 25, '#868e96', { gap: 4 });
      line(ell(142, 146, 16, 16, 16), INK, 2); line(ell(142, 146, 9, 9, 12), INK, 1.6);
      shape(starPts(142, 146, 9, 4, 5, -PI / 2 + T * .8), '#fab005', { gap: 2.5 });
      sparkle(172, 126, 3 + 2 * W(5), '#74c0fc');
    } },
    /* 5 */
    { name: 'Hà Mã Đô Vật', desc: 'Võ sĩ hà mã nặng ký, đai vàng trên eo, đô vật thắng bằng sức mạnh nhân đôi.', float: false, draw() {
      shadow(100, 62);
      const f = 3 * W(4);
      blob(80, 180, 15, 8, '#c92a2a', { gap: 4 }); blob(120, 180, 15, 8, '#c92a2a', { gap: 4 });
      blob(100, 142, 44, 38, '#9ea3d8');
      shape([[70, 118], [130, 118], [128, 170], [72, 170]], '#e03131', { gap: 4 });
      shape(rectPts(68, 140, 132, 156), '#fab005', { gap: 3 });
      shape(starPts(100, 148, 11, 5), '#fff3bf', { gap: 3 });
      limb([[68, 126], [44, 130], [40, 106 + f]], '#9ea3d8', 11); blob(40, 98 + f, 12, 12, '#e03131', { gap: 3, n: 12 });
      limb([[132, 126], [156, 130], [160, 106 + f]], '#9ea3d8', 11); blob(160, 98 + f, 12, 12, '#e03131', { gap: 3, n: 12 });
      blob(66, 62, 8, 8, '#9ea3d8', { gap: 5, n: 12 }); blob(134, 62, 8, 8, '#9ea3d8', { gap: 5, n: 12 });
      blob(100, 84, 40, 30, '#9ea3d8');
      blob(100, 100, 32, 17, '#f3b0c8', { gap: 5 });
      dot(88, 94, 2.5); dot(112, 94, 2.5);
      smile(100, 100, 15, .4);
      [[90, 106], [110, 106]].forEach(([x, y]) => { const t = rectPts(x - 3, y, x + 3, y + 7); fill(t, '#fff', 0); line(t, INK, 1.4, true); });
      eye(82, 70, 7, { pupil: .6 }); eye(118, 70, 7, { pupil: .6 }); brows(100, 70, 18, 7);
    } },
    /* 6 */
    { name: 'Chim Ruồi Tia Chớp', desc: 'Chú chim bé xíu vỗ cánh cả trăm lần mỗi giây, đến đích trước tiếng sấm.', float: true, draw() {
      [[20, 70], [10, 92], [22, 112]].forEach(([x, y], i) => line([[x + 8 * W(7, i), y], [x + 30, y]], '#74c0fc', 2.4));
      shape([[80, 104], [46, 118], [60, 124], [26, 152], [74, 128], [64, 122], [92, 114]], '#fcc419', { gap: 3, angle: -.5 });
      const fl = W(14);
      [[-1.0 + .6 * fl], [-.5 - .5 * fl]].forEach(([a]) => {
        ctx.save(); ctx.translate(96, 90); ctx.rotate(a);
        shape(ell(-2, -22, 9, 26, 12), '#74c0fc', { gap: 4, opaque: false, tint: '55' });
        ctx.restore();
      });
      shape(ellR(98, 102, 28, 16, -.5), '#20c997', { gap: 4 });
      blob(104, 112, 12, 7, '#ffe066', { noHatch: true });
      line([[104, 120], [106, 132]], INK, 2.4); line([[112, 118], [118, 130]], INK, 2.4);
      blob(124, 78, 15, 14, '#20c997', { gap: 4 });
      shape([[116, 68], [112, 50], [122, 60], [120, 42], [130, 64]], '#fcc419', { gap: 3 });
      line([[136, 80], [182, 98]], INK, 3.2); line([[136, 82], [180, 98]], '#343a40', 1.6);
      eye(126, 76, 5.5, { iris: '#e03131', pupil: .3 }); line([[118, 68], [132, 72]], INK, 3);
      sparkle(160, 56, 5 + 2 * W(6), '#fcc419'); sparkle(40, 90, 3 + 2 * W(6, 2), '#fcc419');
    } },
    /* 7 */
    { name: 'Kỳ Nhông Lửa', desc: 'Kỳ nhông lửa dũng cảm, thắp sáng hang tối bằng quả cầu lửa trên tay.', float: false, draw() {
      shadow(100, 70);
      limb([[78, 150], [50, 168], [26, 160], [18, 140]], '#f76707', 10);
      flame(18, 140, .9);
      blob(70, 176, 11, 8, '#d9480f', { gap: 4, n: 12 }); blob(92, 178, 11, 8, '#d9480f', { gap: 4, n: 12 });
      blob(120, 178, 11, 8, '#d9480f', { gap: 4, n: 12 });
      shape(ellR(98, 146, 46, 26, 0), '#f76707', { gap: 4 });
      blob(102, 160, 36, 9, '#ffd43b', { noHatch: true });
      [[78, 140], [96, 134], [114, 138], [88, 150]].forEach(([x, y]) => dot(x, y, 3.2));
      [76, 98, 120].forEach((x, i) => flame(x, 124 + i % 2 * 2, .55));
      limb([[132, 140], [154, 134], [162, 140]], '#f76707', 6);
      flame(168, 140, .85, '#ff922b', '#fff3bf');
      shape(ellR(142, 122, 26, 18, -.15), '#f76707', { gap: 4 });
      flame(138, 106, .45); flame(150, 108, .4);
      eye(150, 116, 7, { iris: '#ffd43b', pupil: .4 }); line([[142, 106], [158, 112]], INK, 3.2);
      line(ell(156, 130, 9, 4, 8, .2, PI - .2), INK, 2.2);
      dot(166, 122, 1.8);
    } },
    /* 8 */
    { name: 'Xương Rồng Cao Bồi', desc: 'Cao bồi sa mạc gai góc, quăng dây thòng lọng bắt gọn lời giải đúng.', float: false, draw() {
      shadow(100, 52);
      const a = W(3);
      limb([[76, 132], [52, 132], [48, 104]], '#51cf66', 12);
      limb([[124, 132], [146, 128], [150, 100]], '#51cf66', 12);
      limb([[150, 96], [166, 74]], '#c69c6d', 2.4);
      ctx.save(); ctx.translate(170, 60); ctx.rotate(.35 * a);
      line(ell(0, 0, 22, 10, 14), '#c69c6d', 3); ctx.restore();
      blob(88, 182, 12, 6, '#a0622e', { gap: 4, n: 12 }); blob(112, 182, 12, 6, '#a0622e', { gap: 4, n: 12 });
      blob(100, 128, 27, 50, '#51cf66');
      line([[88, 90], [86, 160]], '#2b8a3e', 2); line([[112, 90], [114, 160]], '#2b8a3e', 2);
      ctx.beginPath();
      [[70, 120, -6, -3], [72, 150, -6, 2], [130, 120, 6, -3], [128, 148, 6, 2], [46, 112, -5, -3], [152, 112, 5, -3], [76, 96, -5, -4]].forEach(([x, y, dx, dy]) => { ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy); });
      ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.stroke();
      shape([[78, 112], [122, 112], [100, 134]], '#e03131', { gap: 3 });
      shape(starPts(100, 152, 10, 4.5), '#fcc419', { gap: 2.5 });
      eye(90, 99, 5.5, { pupil: .62 }); eye(110, 99, 5.5, { pupil: .62 }); smile(100, 104, 5, .5);
      blob(100, 78, 42, 8, '#a0622e', { gap: 4 });
      shape([[76, 76], [80, 46], [92, 52], [100, 46], [108, 52], [120, 46], [124, 76]], '#a0622e', { gap: 4 });
      shape(rectPts(77, 64, 123, 74), '#e03131', { gap: 3 });
      blob(124, 52, 6, 6, '#f06595', { gap: 2.5, n: 10 });
    } },
    /* 9 */
    { name: 'Bánh Bao Siêu Nhân', desc: 'Bánh bao nóng hổi khoác áo choàng đỏ, bay đến cứu bữa sáng của cả nhà.', float: false, draw() {
      shadow(100, 56);
      const f1 = 4 * W(4), f2 = 5 * W(4, 1.5);
      line([[92, 76], [88 + 4 * W(2), 56], [96, 40]], '#ced4da', 3); line([[110, 78], [114 + 4 * W(2, 2), 58], [108, 42]], '#ced4da', 3);
      shape([[112, 98], [70, 102 + f1], [28, 120 + f2], [40, 134], [26, 148 + f1], [66, 148], [104, 152], [112, 130]], '#e03131', { gap: 4, angle: -.4 });
      blob(84, 180, 13, 7, '#e03131', { gap: 4, n: 12 }); blob(116, 180, 13, 7, '#e03131', { gap: 4, n: 12 });
      blob(100, 126, 48, 46, '#e8c9a0', { gap: 6, tint: '30' });
      for (let k = -2; k <= 2; k++) line([[100, 84], [100 + k * 7, 92], [100 + k * 13, 102]], '#c49a6c', 2);
      blob(100, 82, 8, 5, '#e8c9a0', { gap: 5, n: 10 });
      limb([[60, 138], [48, 146]], '#e8c9a0', 7); blob(46, 146, 7, 7, '#e03131', { gap: 3, n: 10 });
      limb([[142, 128], [162, 114], [166, 94]], '#e8c9a0', 7); blob(166, 90, 8, 8, '#e03131', { gap: 3, n: 10 });
      shape([[62, 112], [138, 112], [134, 132], [100, 126], [66, 132]], '#e03131', { gap: 3 });
      eye(84, 121, 6, { pupil: .62 }); eye(116, 121, 6, { pupil: .62 });
      smile(100, 138, 8, .6); cheek(70, 140); cheek(130, 140);
      shape(starPts(100, 164, 6, 2.8), '#fcc419', { gap: 2 });
    } },
    /* 10 */
    { name: 'Kem Ốc Quế Băng Giá', desc: 'Cây kem lạnh lùng mà ấm lòng, hô biến mọi rắc rối thành bông tuyết.', float: false, draw() {
      shadow(100, 46);
      limb([[92, 160], [88, 178]], '#e0a96d', 4); limb([[108, 160], [112, 178]], '#e0a96d', 4);
      blob(86, 182, 11, 5, '#339af0', { gap: 4, n: 12 }); blob(114, 182, 11, 5, '#339af0', { gap: 4, n: 12 });
      const cone = [[72, 108], [128, 108], [100, 166]];
      shape(cone, '#e0a96d', { gap: 5 }); hatch(cone, '#a0622e', -.8, 8, 1.6);
      limb([[130, 120], [152, 116]], '#74c0fc', 5); blob(156, 115, 7, 7, '#74c0fc', { gap: 3, n: 10 });
      flake(172 + 3 * W(3), 100 + 4 * W(4), 9, '#339af0'); flake(160, 70 + 4 * W(3, 2), 6, '#74c0fc');
      limb([[70, 118], [52, 128]], '#74c0fc', 5); blob(49, 130, 7, 7, '#74c0fc', { gap: 3, n: 10 });
      const sc = ell(100, 90, 46, 36, 22, PI, PI * 2);
      for (let x = 146; x >= 54; x -= 11.5) sc.push([x, 94 + 7 * Math.abs(Math.sin(x / 9))]);
      shape(sc, '#74c0fc', { gap: 5 });
      [[80, 64, '#fa5252'], [112, 66, '#fab005'], [124, 82, '#51cf66'], [70, 84, '#f06595']].forEach(([x, y, c]) => line([[x, y], [x + 4, y + 3]], c, 3));
      shape([[78, 60], [84, 38], [92, 58]], '#d0ebff', { gap: 3 }); shape([[92, 56], [100, 32], [108, 56]], '#d0ebff', { gap: 3 }); shape([[108, 58], [116, 38], [122, 60]], '#d0ebff', { gap: 3 });
      eye(86, 86, 6, { pupil: .62 }); eye(114, 86, 6, { pupil: .62 }); brows(100, 86, 14, 6); smile(100, 94, 7, .6);
    } },
    /* 11 */
    { name: 'Đèn Lồng Hy Vọng', desc: 'Linh hồn đèn lồng thắp sáng đêm tối, ánh lửa ấm nhắc: đừng bỏ cuộc!', float: true, draw() {
      const g = 78 + 5 * W(2.5);
      hatch(ell(100, 94, g, g * .9, 24), 'rgba(255,200,60,.3)', .3, 7, 3);
      [0, 1, 2].forEach(i => dot(52 + i * 48, 170 - ((T * 18 + i * 37) % 80), 2.2, '#ffa94d'));
      line(ell(100, 30, 9, 9, 10, PI, PI * 2), INK, 2.6);
      shape(rectPts(76, 34, 124, 46), '#fab005', { gap: 3 });
      shape(ell(100, 92, 50, 46, 24), '#f03e3e', { gap: 5 });
      blob(100, 92, 36, 36, '#ffe066', { gap: 3, tint: '60', n: 20 });
      line(ell(100, 92, 24, 46, 10, -PI / 2, PI / 2), '#c92a2a', 2); line(ell(100, 92, 24, 46, 10, PI / 2, PI * 1.5), '#c92a2a', 2);
      shape(rectPts(78, 136, 122, 146), '#fab005', { gap: 3 });
      limb([[100, 146], [100 + 5 * W(3), 162], [100 + 8 * W(3, 1), 180]], '#fa5252', 3); blob(100 + 8 * W(3, 1), 182, 5, 6, '#fab005', { gap: 2.5, n: 8 });
      limb([[52, 96], [38, 108]], '#f03e3e', 5); limb([[148, 96], [162, 82], [168, 62]], '#f03e3e', 5);
      shape(starPts(168, 54 + 2 * W(3), 10 + W(5), 4.5), '#fcc419', { gap: 2.5 });
      eye(86, 88, 6, { pupil: .62 }); eye(114, 88, 6, { pupil: .62 }); brows(100, 88, 14, 6); smile(100, 98, 7, .6);
      cheek(72, 100); cheek(128, 100);
    } },
    /* 12 */
    { name: 'Ba Hạt Đậu Ninja', desc: 'Ba anh em hạt đậu trong một vỏ, đội hình ninja chia nhau từng phép tính.', float: false, draw() {
      shadow(100, 80);
      pea(58, 106, 20, '#e03131', 0);
      const my = pea(100, 94, 23, '#339af0', 1);
      pea(142, 106, 20, '#fab005', 2);
      shape(starPts(100, my - 36, 9, 4, 4, T * 5), '#868e96', { gap: 3 });
      limb([[78, 100], [66, 84]], '#94d82d', 3.5); limb([[142, 92], [158, 84]], '#94d82d', 3.5);
      line([[160, 96], [164, 70]], '#ced4da', 3); shape([[158, 74], [166, 74], [162, 62]], '#ced4da', { gap: 3 });
      const pod = ell(100, 138, 82, 38, 24, 0, PI).concat(ell(100, 138, 82, 10, 12, PI, PI * 2));
      shape(pod, '#40c057', { gap: 5 });
      line([[100, 150], [100, 168]], '#2b8a3e', 2);
      line([[182, 138], [190, 126], [182, 118]], '#2b8a3e', 3);
    } },
    /* 13 */
    { name: 'Mặt Trăng Bé', desc: 'Trăng non đội mũ ngủ nhưng chẳng buồn ngủ, canh gác cả bầu trời đêm.', float: true, draw() {
      const outer = ell(100, 100, 48, 48, 28, .906, PI * 2 - .906);
      const inner = ell(134, 100, 38, 38, 22, 4.596, 1.687);
      const moon = outer.concat(inner);
      hatch(ell(100, 100, 72, 70, 20), 'rgba(255,224,102,.3)', .3, 7, 3);
      limb([[86, 144], [82, 164]], '#ffe066', 4); limb([[104, 146], [108, 166]], '#ffe066', 4);
      blob(80, 168, 8, 4, '#4263eb', { gap: 3, n: 10 }); blob(110, 170, 8, 4, '#4263eb', { gap: 3, n: 10 });
      shape(moon, '#fcc419', { gap: 5, tint: '44' });
      blob(62, 124, 5, 4, '#f08c00', { gap: 3, n: 8 }); blob(78, 130, 4, 3, '#f08c00', { gap: 3, n: 8 });
      eye(66, 98, 5.5, { pupil: .62 }); eye(84, 98, 5.5, { pupil: .62 }); brows(75, 98, 9, 5.5); smile(75, 110, 6, .6); cheek(60, 108);
      limb([[58, 120], [42, 112], [36, 96]], '#fcc419', 5);
      shape(starPts(34, 86, 11, 5, 5, -PI / 2 + .3 * W(3)), '#fff3bf', { gap: 2.5 });
      shape([[60, 64], [100, 52], [124, 28], [156, 34], [168, 58], [142, 46], [112, 68], [66, 74]], '#4263eb', { gap: 4, angle: -.5 });
      shape(ellR(84, 66, 28, 6, -.25, 14), '#ffffff', { gap: 4, tint: '10' });
      blob(168, 60 + 4 * W(3), 8, 8, '#ffffff', { gap: 3, tint: '10', n: 12 });
      sparkle(150, 100, 4 + 2 * W(4), '#74c0fc'); sparkle(158, 132, 3 + 2 * W(4, 2), '#fcc419'); sparkle(40, 50, 4 + 2 * W(4, 4), '#fcc419');
    } },
    /* 14 */
    { name: 'Bút Chì Thần', desc: 'Cây bút chì kỳ diệu vẽ gì thành thật, nét nào sai là tẩy sạch ngay.', float: false, draw() {
      shadow(100, 56);
      const sp = starPts(158, 62, 22, 9, 5);
      line(sp.slice(0, 2 + Math.floor((T * 3) % 9)), '#339af0', 3.2);
      limb([[124, 108], [144, 100], [152, 84]], '#fcc419', 5);
      limb([[82, 150], [70, 178]], '#fcc419', 5); limb([[118, 150], [130, 178]], '#fcc419', 5);
      blob(66, 182, 11, 5, '#e03131', { gap: 4, n: 12 }); blob(134, 182, 11, 5, '#e03131', { gap: 4, n: 12 });
      shape([[76, 150], [124, 150], [100, 178]], '#f1c78a', { gap: 4 });
      shape([[91, 168], [109, 168], [100, 181]], '#495057', { gap: 3 });
      shape(rectPts(76, 70, 124, 150), '#fcc419');
      line([[85, 72], [85, 148]], '#e8890c', 2); line([[115, 72], [115, 148]], '#e8890c', 2);
      limb([[76, 112], [58, 118], [52, 134]], '#fcc419', 5);
      shape([[76, 66]].concat(ell(100, 52, 24, 16, 12, PI, PI * 2), [[124, 66]]), '#f783ac', { gap: 4 });
      shape(rectPts(74, 62, 126, 76), '#adb5bd', { gap: 3 });
      eye(88, 102, 6, { pupil: .62 }); eye(112, 102, 6, { pupil: .62 }); brows(100, 102, 12, 6); smile(100, 114, 6, .6);
      cheek(80, 116); cheek(120, 116);
      sparkle(176, 36, 4 + 2 * W(5), '#339af0');
    } },
    /* 15 */
    { name: 'Máy Tính Siêu Nhân', desc: 'Máy tính bỏ túi khoác áo choàng, bấm nút là ra đáp án nhanh như chớp.', float: false, draw() {
      shadow(100, 56);
      shape([[72, 84], [128, 84], [166, 170 + 3 * W(4)], [140, 178 + 4 * W(4, 1)], [100, 168], [60, 178 + 4 * W(4, 2)], [34, 170 + 3 * W(4)]], '#e03131', { gap: 4, angle: -.4 });
      limb([[84, 158], [84, 176]], '#495057', 5); limb([[116, 158], [116, 176]], '#495057', 5);
      blob(80, 182, 12, 5, '#e03131', { gap: 4, n: 12 }); blob(120, 182, 12, 5, '#e03131', { gap: 4, n: 12 });
      limb([[68, 108], [46, 120], [42, 140]], '#868e96', 5); blob(42, 144, 7, 7, '#fab005', { gap: 3, n: 10 });
      limb([[132, 108], [152, 96], [154, 74]], '#868e96', 5); blob(154, 70, 8, 8, '#fab005', { gap: 3, n: 10 });
      shape(rectPts(66, 40, 134, 160), '#4c6ef5');
      shape(rectPts(74, 48, 126, 88), '#c0eb75', { gap: 6, tint: '60', w: 2.4 });
      eye(88, 64, 5.5, { pupil: .62 }); eye(112, 64, 5.5, { pupil: .62 }); brows(100, 64, 12, 5.5); smile(100, 76, 7, .6);
      const cols = ['#ffffff', '#ffffff', '#ffffff', '#ff922b'], ops = ['÷', '×', '+'];
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const x = 74 + c * 13.5, y = 98 + r * 19, p = rectPts(x, y, x + 11, y + 15);
        fill(p, cols[c], 0); line(p, INK, 1.8, true);
        if (c === 3) txt(ops[r], x + 5.5, y + 12.5, 12, INK, 0);
      }
      sparkle(172, 40, 4 + 2 * W(5), '#fab005');
    } },
    /* 16 */
    { name: 'Hiệp Sĩ Thước Kẻ', desc: 'Hiệp sĩ thước kẻ ngay thẳng, gươm đo chuẩn từng nét và khiên là thước đo góc.', float: false, draw() {
      shadow(100, 56);
      limb([[90, 156], [90, 178]], '#adb5bd', 5); limb([[110, 156], [110, 178]], '#adb5bd', 5);
      blob(86, 182, 12, 5, '#868e96', { gap: 4, n: 12 }); blob(114, 182, 12, 5, '#868e96', { gap: 4, n: 12 });
      shape(rectPts(82, 70, 118, 158), '#f0c36d', { gap: 5 });
      ticks(82, 80, 152, 6, 4, 1);
      txt('5', 104, 154, 9, INK, 0);
      limb([[120, 100], [136, 118]], '#adb5bd', 5);
      ctx.save(); ctx.translate(140, 118); ctx.rotate(.3);
      shape(rectPts(-4, -66, 4, -6), '#ced4da', { gap: 3, w: 2 });
      ticks(-4, -62, -10, 6, 3, 1);
      shape(rectPts(-13, -6, 13, 0), '#fab005', { gap: 3, w: 2 });
      ctx.restore();
      blob(140, 120, 6, 6, '#adb5bd', { gap: 3, n: 10 });
      sparkle(152 + 4 * W(2), 52, 3 + 2 * W(5), '#fff3bf');
      blob(78, 90, 10, 8, '#adb5bd', { gap: 3, n: 12 }); blob(122, 90, 10, 8, '#adb5bd', { gap: 3, n: 12 });
      limb([[80, 98], [68, 120]], '#adb5bd', 5);
      shape(ell(50, 140, 31, 31, 18, PI, PI * 2), '#74c0fc', { gap: 4 });
      line(ell(50, 140, 18, 18, 12, PI, PI * 2), INK, 1.6);
      ctx.beginPath(); for (let a = PI; a <= PI * 2 + .01; a += PI / 10) { ctx.moveTo(50 + Math.cos(a) * 25, 140 + Math.sin(a) * 25); ctx.lineTo(50 + Math.cos(a) * 31, 140 + Math.sin(a) * 31); }
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
      blob(70, 126, 6, 6, '#adb5bd', { gap: 3, n: 10 });
      shape([[100, 44], [108, 24], [136, 30], [118, 46]], '#e03131', { gap: 3 });
      shape([].concat(ell(100, 68, 25, 24, 14, PI, PI * 2), [[125, 74], [75, 74]]), '#adb5bd', { gap: 4 });
      line([[100, 52], [100, 80]], INK, 2.2);
      eye(90, 82, 5, { pupil: .62 }); eye(110, 82, 5, { pupil: .62 }); line([[84, 74], [96, 78]], INK, 3); line([[116, 74], [104, 78]], INK, 3);
      smile(100, 94, 5, .5);
    } },
    /* 17 */
    { name: 'Com-pa Vũ Công', desc: 'Vũ công com-pa xoay vòng duyên dáng, mỗi vòng quay vẽ nên một hình tròn hoàn hảo.', float: false, draw() {
      shadow(100, 56);
      const orb = T * 3;
      line(ell(100, 182, 52, 8, 20), '#f06595', 2.2, true);
      sparkle(100 + 52 * Math.cos(orb), 182 + 8 * Math.sin(orb), 5, '#f06595');
      ctx.save(); ctx.translate(100, 0); ctx.scale(Math.max(.35, Math.abs(W(1.3))), 1); ctx.translate(-100, 0);
      shape([[92, 56], [104, 62], [78, 160], [70, 160]], '#adb5bd', { gap: 4 });
      line([[74, 160], [66, 182]], INK, 2.6);
      shape([[96, 62], [108, 56], [132, 160], [124, 160]], '#f06595', { gap: 4 });
      shape([[124, 160], [132, 160], [130, 172], [128, 180]], '#495057', { gap: 3, w: 2 });
      shape([[84, 96], [116, 96], [134, 110], [100, 118], [66, 110]], '#faa2c1', { gap: 4 });
      limb([[84, 64], [64, 60 + 3 * W(3)], [68, 34]], '#adb5bd', 4); limb([[116, 64], [136, 60 + 3 * W(3, 1)], [132, 34]], '#adb5bd', 4);
      blob(68, 30, 6, 6, '#faa2c1', { gap: 3, n: 8 }); blob(132, 30, 6, 6, '#faa2c1', { gap: 3, n: 8 });
      blob(100, 30, 6, 9, '#495057', { gap: 3, n: 10 });
      blob(100, 58, 18, 18, '#fcc419', { gap: 3 });
      eye(92, 56, 4.6, { pupil: .62 }); eye(108, 56, 4.6, { pupil: .62 }); smile(100, 64, 4.5, .6); brows(100, 56, 8, 4.6);
      ctx.restore();
      sparkle(40, 80, 4 + 2 * W(5), '#faa2c1'); sparkle(166, 100, 4 + 2 * W(5, 2), '#fcc419');
    } },
    /* 18 */
    { name: 'Rubik Biến Hình', desc: 'Khối Rubik biến hình thành robot chiến đấu, xoay một vòng là giải xong câu đố.', float: false, draw() {
      shadow(100, 56);
      const ox = 6 * W(2.2), cols = ['#fa5252', '#fab005', '#40c057', '#339af0', '#ffffff', '#ff922b'];
      const m = [[1, 0, 3], [2, 4, 0], [3, 1, 5]];
      shape(rectPts(72, 138, 90, 168), '#495057', { gap: 4 }); shape(rectPts(110, 138, 128, 168), '#495057', { gap: 4 });
      shape(rectPts(66, 168, 94, 181), '#fab005', { gap: 3 }); shape(rectPts(106, 168, 134, 181), '#fab005', { gap: 3 });
      limb([[62, 92], [44, 104], [40, 120]], '#495057', 7); shape(rectPts(30, 120, 50, 140), '#fa5252', { gap: 4 });
      limb([[138, 92], [156, 84], [160, 66]], '#495057', 7); shape(rectPts(150, 44, 170, 64), '#339af0', { gap: 4 });
      shape([[138, 56], [152, 42], [152, 118], [138, 132]], '#1c7ed6', { gap: 4 });
      line([[145, 49], [145, 125]], INK, 1.4);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
        const x = 62 + c * 25.3 + (r === 0 ? ox : 0), y = 56 + r * 25.3;
        shape(rectPts(x + 1.5, y + 1.5, x + 23.8, y + 23.8), cols[m[r][c]], { gap: 4, w: 2.2 });
      }
      shape([[62 + ox, 56], [138 + ox, 56], [152 + ox, 42], [76 + ox, 42]], '#ff922b', { gap: 4 });
      line([[100, 42], [100, 26]], INK, 3); dot(100, 22, 5, '#e03131');
      eye(87, 92, 6.5, { pupil: .62 }); eye(113, 92, 6.5, { pupil: .62 }); brows(100, 92, 13, 6.5); smile(100, 108, 9, .6);
      sparkle(176, 108, 4 + 2 * W(5), '#fab005');
    } },
    /* 19 */
    { name: 'Số 7 May Mắn', desc: 'Con số 7 đỏ rực mang theo bốn lá cỏ và móng ngựa, đi đến đâu may mắn đến đó.', float: false, draw() {
      shadow(100, 52);
      limb([[90, 168], [88, 180]], '#f03e3e', 5); limb([[106, 168], [110, 180]], '#f03e3e', 5);
      blob(84, 184, 11, 5, '#fab005', { gap: 4, n: 12 }); blob(114, 184, 11, 5, '#fab005', { gap: 4, n: 12 });
      limb([[132, 108], [150, 116], [158, 122]], '#f03e3e', 5);
      limb(ell(162, 124, 13, 14, 14, -.5, PI + .5), '#ced4da', 6);
      limb([[108, 112], [90, 124]], '#f03e3e', 5); blob(88, 126, 6, 6, '#fab005', { gap: 3, n: 10 });
      const seven = [[56, 48], [146, 48], [150, 66], [112, 170], [84, 170], [116, 78], [56, 80]];
      shape(seven, '#f03e3e', { gap: 5 });
      line([[62, 54], [140, 54], [143, 62], [108, 160], [92, 160], [122, 72], [62, 72]], '#fcc419', 2.2, true);
      eye(82, 60, 6, { pupil: .62 }); eye(112, 60, 6, { pupil: .62 }); brows(97, 60, 15, 6); smile(97, 70, 5, .6);
      [[42, 36], [54, 36], [42, 48], [54, 48]].forEach(([x, y]) => blob(x, y, 7, 7, '#40c057', { gap: 3, n: 10 }));
      line([[48, 42], [50, 58]], '#2b8a3e', 2.4);
      sparkle(26, 70, 4 + 2 * W(5), '#fab005'); sparkle(170, 50, 5 + 2 * W(5, 2), '#fab005'); sparkle(150, 160, 4 + 2 * W(5, 4), '#fab005');
    } },
    /* 20 */
    { name: 'Chiến Binh Dấu Cộng', desc: 'Chiến binh dấu cộng cầm kiếm sáng, luôn gom thêm bạn bè và sức mạnh.', float: false, draw() {
      shadow(100, 56);
      for (let i = 0; i < 3; i++) { const a = T * 2 + i * 2.1; sparkle(100 + Math.cos(a) * 76, 100 + Math.sin(a) * 22 - 8, 4, '#339af0'); }
      shape(rectPts(157, 38, 165, 94), '#ced4da', { gap: 3, w: 2 });
      shape(rectPts(148, 92, 174, 98), '#fab005', { gap: 3, w: 2 });
      blob(88, 174, 13, 8, '#1c7ed6', { gap: 4, n: 12 }); blob(112, 174, 13, 8, '#1c7ed6', { gap: 4, n: 12 });
      shape([[80, 40], [120, 40], [120, 80], [160, 80], [160, 120], [120, 120], [120, 160], [80, 160], [80, 120], [40, 120], [40, 80], [80, 80]], '#e03131', { gap: 5 });
      line([[100, 124], [100, 162]], INK, 2.2);
      shape(rectPts(38, 82, 54, 118), '#fab005', { gap: 3 }); shape(rectPts(148, 82, 162, 118), '#fab005', { gap: 3 });
      shape(starPts(100, 100, 12, 5.5), '#fcc419', { gap: 2.5 });
      limb(Array.from({ length: 8 }, (_, i) => [78 - i * 7, 52 + 4 * Math.sin(i * .9 + T * 6)]), '#1c7ed6', 3);
      shape(rectPts(80, 46, 120, 55), '#1c7ed6', { gap: 3 });
      eye(91, 66, 5.5, { pupil: .62 }); eye(109, 66, 5.5, { pupil: .62 }); smile(100, 73, 5, .6);
      line([[84, 58], [96, 62]], INK, 2.6); line([[116, 58], [104, 62]], INK, 2.6);
    } }
  ];
  return { villains: [], heroes: heroes };
}
