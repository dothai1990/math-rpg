/* story.js - all story text and name data (Vietnamese, kid-friendly).
   Theme: NGỌC SỐ. Liên Minh Phản Diện cướp Ngọc Số của Vương Quốc Số và đập vỡ thành 5 mảnh; Quái Lỗi (sinh ra từ phép tính sai) tràn ra; Đội Chiến Binh Số lấy lại 5 mảnh.
   v4: heroes / villains come from the cast (js/cast/part-*.js, sprite codes H01..H50, V01..V50, CU). Twist: Thầy Cú đứng sau vụ trộm Ngọc Số (giữ mảnh cuối).
   Dialog line = { who, text }.
   who: 'hero' (the hero the player picked) | 'mentor' (Thầy Cú) | 'rival' (a random other hero, chosen on New Game and stored in save.rival; see castOf in game.js)
        | a boss code ('V31', ..., 'CU') | 'core' | 'alarm' | 'narr'.
   Text may contain {hero}, {mentor}, {rival} (replaced with the current names). */
window.Story = {

  // recurring cast: the mentor is fixed; the rival is NOT here (random hero per playthrough, save.rival, resolved by castOf in game.js)
  mentor: { hero: 'CU', name: 'Thầy Cú' },

  // old hero ids (v1..v3 saves) -> cast codes
  oldHeroes: { sao: 'H01', tho: 'H02', robot: 'H03', meo: 'H04', cun: 'H05', nam: 'H06', rua: 'H07', khunglong: 'H08', giot: 'H09', cu: 'H01' },

  // Chiến Binh ranks: F at the start; each world's main boss is the exam for the next rank; S after the ending.
  rankOrder: ['F', 'E', 'D', 'C', 'B', 'A', 'S'],
  ranks: {
    F: { title: 'Tân Binh', color: '#868e96' },
    E: { title: 'Chiến Binh Tập Sự', color: '#74b816' },
    D: { title: 'Chiến Binh Đồng', color: '#d9822b' },
    C: { title: 'Chiến Binh Bạc', color: '#4dabf7' },
    B: { title: 'Chiến Binh Vàng', color: '#f59f00' },
    A: { title: 'Chiến Binh Ưu Tú', color: '#e03131' },
    S: { title: 'Chiến Binh Huyền Thoại', color: '#9c36b5' }
  },

  ui: {
    titleSub: 'Gia nhập Đội Chiến Binh Số! ⚔',
    coreName: 'Mảnh Ngọc Số',
    coreIcon: '💎',
    coreTip: 'Mảnh Ngọc Số: đánh bại trùm mỗi vùng để lấy một mảnh và ghép lại Ngọc Số',
    loreTab: '📖 Nhật Ký & Mảnh Ngọc',
    loreEmpty: 'Đánh bại trùm nhỏ để nhận trang Nhật Ký Số Học!',
    loreNew: '📖 Trang Nhật Ký Số Học mới!',
    loreBtn: 'Đã đọc!',
    promoteToast: 'THĂNG HẠNG: {rank}!',
    battleIntro: '⚠ Phát hiện Quái Lỗi: {name}!',
    battleIntroSmall: '⚠ Phát hiện Quái Lỗi',
    // battle skill orb: banner line above the skill name, answer-panel hint line (random pool, never the same line twice in a row)
    skillCast: '{name} tung chiêu',
    continueBattle: 'Tiếp tục trận đấu!',
    // v5: hint dialogue after a wrong answer / the Thẻ Gợi Ý card (speaker = Thầy Cú, or the rival in the final fight). {a} = the answer
    hintDlg: {
      echo: 'vọng vào từ xa',
      wrongMentor: ['Hãy nhẩm thế này nhé, tân binh…', 'Đừng nản chí! Nghe ta chỉ cách nhẩm nào…', 'Sai một chút cũng không sao. Ta nhẩm cùng trò nhé…'],
      wrongRival: ['Hừ, nghe cho kỹ nhé, mình chỉ cách nhẩm một lần thôi đấy…', 'Này, cậu sai rồi! Làm thế này nè…'],
      noStepsMentor: 'Đáp án là {a}. Lần sau nhẩm kỹ hơn nhé, tân binh!',
      noStepsRival: 'Đáp án là {a} đấy. Nhớ lấy nhé, cậu!',
      cardMentor: 'Làm lần lượt từng bước dưới này, rồi tính nốt bước cuối là ra đáp án. Trò làm được!',
      cardRival: 'Được rồi, mình chỉ cho! Làm theo từng bước này là ra ngay thôi, cố lên!',
      cardNone: 'Câu này chưa có gợi ý. Đọc kỹ đề, nhẩm từng chút một là ra thôi!',
      answer: 'Đáp án đúng: {a}',
      cont: 'Tiếp tục ▶', got: 'Đã hiểu ✔'
    },
    hints: [
      'Bình tĩnh, bạn làm được mà!', 'Mỗi đáp án đúng là một đòn tấn công!', 'Sức mạnh nằm trong phép tính!', 'Nhanh tay, chiến thắng đang gần!',
      'Cố lên, bạn đang làm rất tốt!', 'Đừng bỏ cuộc, anh hùng!', 'Tin vào bản thân nhé, bạn mạnh lắm!', 'Cố lên! Quái vật đang run sợ rồi!',
      'Từng bước một, bạn sẽ thắng!', 'Cả vương quốc đang cổ vũ bạn!'
    ],
    hintWrong: 'Sai cũng không sao, thử lại nào!',
    hintLow: 'Nhanh lên, sắp hết giờ rồi! ⏳'
  },

  // mini = stage 4 of area 1, boss = stage 4 of area 2 (sprite codes from the cast)
  worlds: {
    1: { theme: 'meadow', grade: 1, name: 'Vùng Đồng Kẹo', dungeon: 'Hang Thạch Nhầy', mini: 'V31', boss: 'V01', emoji: '🍬' },
    2: { theme: 'forest', grade: 2, name: 'Rừng Nấm Sương', dungeon: 'Tháp Phù Thủy Mèo Mun', mini: 'V24', boss: 'V10', emoji: '🍄' },
    3: { theme: 'beach', grade: 3, name: 'Bờ San Hô Gãy', dungeon: 'Vực Đáy Biển', mini: 'V47', boss: 'V46', emoji: '🐚' },
    4: { theme: 'volcano', grade: 4, name: 'Núi Lửa Gầm', dungeon: 'Lõi Dung Nham', mini: 'V17', boss: 'V40', emoji: '🌋' },
    5: { theme: 'fortress', grade: 5, name: 'Pháo Đài Bánh Răng', dungeon: 'Phòng Thí Nghiệm Ngầm', mini: 'V38', boss: 'V50', emoji: '⚙️' }
  },

  // mob sprite codes per world: area 1 / area 2 (names come from the cast)
  mobs: {
    1: [['V08', 'V22', 'V21', 'V05'], ['V26', 'V28', 'V15', 'V30']],
    2: [['V07', 'V27', 'V19', 'V18'], ['V48', 'V29', 'V41', 'V04']],
    3: [['V09', 'V12', 'V32', 'V02'], ['V39', 'V14', 'V33', 'V43']],
    4: [['V06', 'V13', 'V44', 'V16'], ['V36', 'V20', 'V37', 'V23']],
    5: [['V03', 'V35', 'V42', 'V49'], ['V34', 'V11', 'V25', 'V45']]
  },

  // name = short name (used in battle text), title = boss title shown in dialogs / battle intro
  bosses: {
    V31: { name: 'Vua Chuột Cống', title: 'Lính Gác Cống Ngầm', attacks: ['Hạt Bí Liên Hoàn', 'Cú Lăn Cộng Dồn', 'Đuôi Chuột Quất Vèo', 'Nhát Cắn Trừ Bớt', 'Cống Ngầm Phun Trào', 'Răng Chuột Số Lẻ', 'Râu Chuột Số Chẵn'] },
    V01: { name: 'Gloomo', title: 'Chúa Tể Thạch Nhầy', attacks: ['Bong Bóng Cộng Dồn', 'Sóng Thạch Cộng Trừ', 'Mưa Thạch Nhầy', 'Bong Bóng Thạch Nổ Tung', 'Thạch Tan Trừ Bớt', 'Thạch Xếp Dãy Số'] },
    V24: { name: 'Vua Ếch Độc', title: 'Hoàng Đế Đầm Lầy', attacks: ['Cú Ợ Bong Bóng', 'Lưỡi Ếch Cộng Dồn', 'Vũng Độc Trừ Bớt', 'Tiếng Ếch Ộp Ộp', 'Ếch Nhảy Dãy Số'] },
    V10: { name: 'Phù Thủy Mèo Mun', title: 'Chúa Tể Sương Mù', attacks: ['Bùa Nhân Đôi', 'Chổi Bay Vù Vù', 'Vạc Thuốc Phép Chia', 'Mèo Mun Xù Lông', 'Bùa Dãy Số Ma Thuật', 'Vạc Thuốc Cộng Dồn', 'Bùa Trừ Biến Mất', 'Chổi Bay Phép Nhân', 'Bùa Đổi Đơn Vị'] },
    V47: { name: 'Cua Hoàng Đế', title: 'Vua Bãi San Hô', attacks: ['Càng Kẹp Phép Nhân', 'Sóng Cát Chia Đôi', 'Cú Ngoắc Số Lớn', 'Bọt Biển Tung Tóe', 'Ốc Biển Xoay Tít', 'Càng Cua Cộng Dồn', 'Cắp Cua Trừ Bớt', 'Nhát Kẹp Phân Số'] },
    V46: { name: 'Tướng Cánh Cụt Đế Chế', title: 'Tư Lệnh Vực Sâu', attacks: ['Đội Hình Phép Nhân', 'Trượt Băng Chia Đều', 'Cú Vỗ Cánh Số Lớn', 'Bão Tuyết Vù Vù', 'Cánh Cụt Lao Dốc', 'Đội Hình Dãy Số', 'Khối Băng Hình Học', 'Bão Tuyết Cộng Dồn', 'Băng Tan Trừ Bớt', 'Cú Trượt Đổi Đơn Vị'] },
    V17: { name: 'Ninja Quạ Đen', title: 'Bóng Đêm Núi Lửa', attacks: ['Phi Tiêu Số Lẻ', 'Cánh Quạ Che Trời', 'Lông Vũ Bay Vèo', 'Phi Tiêu Cộng Trừ', 'Bóng Phân Thân Cộng Dồn', 'Lướt Gió Trừ Bớt', 'Quạ Đen Đổi Đơn Vị'] },
    V40: { name: 'Pharaoh Mèo', title: 'Chúa Tể Lõi Dung Nham', attacks: ['Lời Nguyền Số Lớn', 'Kim Tự Tháp Phép Nhân', 'Mưa Cát Dung Nham', 'Xác Ướp Quấn Băng', 'Xác Ướp Cộng Dồn', 'Bùa Pharaoh Dãy Số', 'Kim Cương Trung Bình Cộng', 'Cát Vàng Phân Số'] },
    V38: { name: 'Nữ Hoàng Ong Bắp Cày', title: 'Chúa Tể Tổ Ong Máy', attacks: ['Vòi Châm Thập Phân', 'Đàn Ong Dấu Phẩy', 'Mật Ngọt Số Lẻ', 'Mật Ong Tràn Tổ', 'Đàn Ong Vo Ve', 'Vòi Châm Cộng Dồn', 'Mật Ong Phép Nhân', 'Tổ Ong Hình Học'] },
    V50: { name: 'Lỗi 404', title: 'Quái Lỗi Mạnh Nhất', attacks: ['Không Tìm Thấy Đáp Án', 'Màn Hình Xanh Số Lớn', 'Vòng Lặp Vô Tận', 'Mã Lỗi Đỏ Lòm', 'Virus Phần Trăm', 'Tốc Độ Mất Kiểm Soát', 'Mã Lỗi Phân Số', 'Bộ Nhớ Trung Bình Cộng', 'Hình Học Méo Mó'] },
    CU: { name: 'Thầy Cú', title: 'Kẻ Đứng Sau Vụ Trộm', attacks: ['Bài Kiểm Tra Tổng Hợp', 'Câu Hỏi Từ Level 1 Đến Level 5', 'Đề Thi Của Thầy'] }
  },

  // generic attack names used by wandering mobs. A name that mentions a maths idea (Cộng, Trừ, Phép Nhân, Số Lẻ ...) is only cast on a question
  // where that is TRUE (Story.attackRule below + Story.pickAttack); the others are thematic and fit every question.
  attacks: [
    'Mưa Thiên Thạch Số', 'Búng Con Số', 'Tia Đố Hóc Búa', 'Cú Bật Lò Xo', 'Gió Lốc Vù Vù',
    'Tia Cộng Dồn', 'Roi Lửa Phép Cộng', 'Cú Trừ Bất Ngờ', 'Mũi Tên Phép Trừ', 'Sóng Nước Cộng Trừ',
    'Đòn Phép Nhân', 'Tia Chớp Phép Nhân', 'Lốc Xoáy Phép Chia', 'Bom Băng Phép Chia',
    'Vòng Xoáy Phân Số', 'Bão Thập Phân', 'Nhát Chém Số Lẻ', 'Cú Đập Số Chẵn',
    'Cầu Thang Dãy Số', 'Cú Chém Phần Trăm', 'Tên Lửa Tốc Độ', 'Cú Đổi Đơn Vị', 'Đĩa Bay Trung Bình Cộng', 'Khối Hình Học Lăn Xả'
  ],

  // rookie entrance ceremony + first shard alarm
  intro: [
    { who: 'narr', text: 'Liên Minh Phản Diện đã cướp Ngọc Số và đập vỡ nó thành 5 mảnh! Các con số rối tung hết cả.' },
    { who: 'narr', text: 'Quái Lỗi, sinh ra từ phép tính SAI, tràn ra khắp Vương Quốc Số.' },
    { who: 'mentor', text: 'Chào tân binh! Ta là {mentor}, quân sư của Đội Trưởng. Chào mừng đến Đội Chiến Binh Số!' },
    { who: 'mentor', text: 'Sức mạnh của Chiến Binh Số là Số Lực. Mỗi đáp án ĐÚNG là một đòn đánh!' },
    { who: 'rival', text: 'Hừ, lại thêm một tân binh à? Mình là {rival}. Mình sẽ hạ trùm trước cậu!' },
    { who: 'hero', text: 'Tân binh thì sao? Thi đấu thôi! Mình sẽ đánh bại cả năm tên trùm cho cậu xem!' },
    { who: 'alarm', text: '🚨 BÁO ĐỘNG! Mảnh Ngọc Số đầu tiên đang nằm ở Vùng Đồng Kẹo!' },
    { who: 'mentor', text: 'Nhiệm vụ đầu tiên của hai trò đây. Lên đường thôi! Hãy giành lại mảnh Ngọc Số từ tay kẻ trấn giữ vùng này. Và nhớ lấy: đường càng xa, bóng tối càng dày, kẻ thù cũng càng đáng gờm.' }
  ],

  worldIntro: {
    1: [
      { who: 'narr', text: 'VÙNG ĐỒNG KẸO. Kẹo thơm khắp nơi, nhưng Ngọc Số vỡ rồi nên slime nổi loạn!' },
      { who: 'mentor', text: 'Vùng này toàn phép cộng và trừ. Trùm ở Hang Thạch Nhầy cứng đầu lắm, nhưng so với những gì đang chờ phía trước, hắn mới chỉ là phép thử đầu tiên thôi.' },
      { who: 'rival', text: 'Mình đi trước nhé! Trùm Gloomo là của mình… nếu cậu chậm chân!' }
    ],
    2: [
      { who: 'narr', text: 'RỪNG NẤM SƯƠNG. Sương trắng giăng kín, tiếng Quái Lỗi vang trong rừng.' },
      { who: 'mentor', text: 'Ở đây có phép nhân và chia. Tháp Phù Thủy giữ mảnh Ngọc Số thứ hai. Bùa chú nơi ấy dày đặc như sương, thứ phép mà Gloomo có nằm mơ cũng không chạm tới!' },
      { who: 'rival', text: 'Hạ Gloomo thì có gì ghê? Nghe đồn bùa của Phù Thủy Mèo Mun làm cả Đội Chiến Binh ngủ gục đấy. Đừng có đắc ý!' }
    ],
    3: [
      { who: 'narr', text: 'BỜ SAN HÔ GÃY. Sóng vỗ rì rào, nhưng biển đã mất hết ánh sáng lấp lánh.' },
      { who: 'mentor', text: 'Dưới Vực Đáy Biển có mảnh Ngọc Số thứ ba. Dân ven biển kể rằng một vị Tướng chỉ huy cả đạo quân ở đó. Cẩn thận nhé!' },
      { who: 'rival', text: 'Này… hôm qua cậu đánh cũng được đấy. Đừng nghĩ mình khen nhé! Hứ.' }
    ],
    4: [
      { who: 'narr', text: 'NÚI LỬA GẦM. Đá nóng hổi, lửa lập lòe đỏ rực khắp nơi.' },
      { who: 'mentor', text: 'Các mảnh ngọc đi đâu cũng như có ai chỉ đường. Hừm… thật lạ. Lõi Dung Nham giữ mảnh thứ tư. Lửa ở đó chưa từng tắt, và kẻ canh giữ nó cũng vậy. Tập trung!' },
      { who: 'rival', text: 'Hai ta ngang điểm rồi đấy. Lần này thi xem ai đánh nhanh hơn nhé, đối thủ!' }
    ],
    5: [
      { who: 'narr', text: 'PHÁO ĐÀI BÁNH RĂNG. Máy móc ầm ầm, mảnh Ngọc Số cuối cùng đang sáng lên trong pháo đài.' },
      { who: 'mentor', text: 'Mảnh cuối cùng, và nguồn gốc mọi rắc rối, nằm ở đây. Thứ canh giữ nó được tạo nên từ những phép tính khó nhất Vương Quốc. Ta… sẽ đứng đợi ở ngoài.' },
      { who: 'rival', text: 'Trận cuối rồi. Lần này mình không đua với cậu nữa. Mình đi CÙNG cậu!' },
      { who: 'hero', text: 'Đồng đội à? Quá tuyệt! Cùng xông lên nào!' }
    ]
  },

  // before / after lines for every mini boss and main boss.
  // mini bosses also have a lore page (Nhật Ký Số Học) hinting at who is really behind the theft.
  bossTalk: {
    V31: {
      before: [
        { who: 'V31', text: 'Chít chít! Dừng lại, tân binh! Cống này Liên Minh Phản Diện giao cho ta canh. Qua được phép tính của ta không?' },
        { who: 'hero', text: 'Số Lực của mình đã sẵn sàng! Đố đi nào!' }
      ],
      after: [
        { who: 'V31', text: 'Ối! Tân binh gì mà giỏi thế… Ta chui xuống cống đây!' },
        { who: 'narr', text: 'Vua Chuột Cống làm rơi một cuốn sổ. Trang Nhật Ký Số Học đầu tiên!' }
      ],
      lore: { title: 'NHẬT KÝ SỐ HỌC #1 - Vết Vỡ Rất Gọn', text: 'Ngọc Số không tự vỡ. Nó bị đập thành đúng 5 mảnh rất gọn, như có ai đã tính trước. Cạnh chỗ vỡ có một chiếc lông vũ nâu nhạt rơi lại. Mẹo: cộng là gộp lại, trừ là bớt đi!' }
    },
    V01: {
      before: [
        { who: 'V01', text: 'Bùm bùm! Ta là Gloomo, Chúa Tể Thạch Nhầy. Mảnh Ngọc Số đầu tiên là của ta!' },
        { who: 'V01', text: 'Một tân binh cũng đòi lấy mảnh ngọc của ta à? Nhào vô đi!' },
        { who: 'hero', text: 'Trả mảnh Ngọc Số đây! Mình sẽ ghép lại Ngọc Số cho Vương Quốc!' }
      ],
      after: [
        { who: 'V01', text: 'Ui da… Ta bị niêm phong rồi! Mảnh ngọc đây. Nhưng đừng vội mừng, tân binh… những kẻ đang chờ phía trước không hiền lành như ta đâu!' },
        { who: 'rival', text: 'Cái gì?! Cậu hạ Gloomo trước cả mình sao? Lần sau mình sẽ nhanh hơn!' },
        { who: 'narr', text: 'Bạn nhận được mảnh Ngọc Số thứ nhất! Viên ngọc đã sáng lên một chút…' }
      ]
    },
    V24: {
      before: [
        { who: 'V24', text: 'Ệch ệch! Ta là Vua Ếch Độc. Ao đầm này là của ta, ai bước vào là phải giải toán!' },
        { who: 'hero', text: 'Ếch to mồm đến mấy cũng không qua nổi phép tính của mình!' }
      ],
      after: [
        { who: 'V24', text: 'Ợ… ta thua rồi! Nhận trang Nhật Ký Số Học này đi rồi để ta yên!' }
      ],
      lore: { title: 'NHẬT KÝ SỐ HỌC #2 - Dấu Vết Số Lực', text: 'Nơi cất Ngọc Số còn lại Số Lực rất mạnh, mạnh hơn mọi Chiến Binh trong Đội. Kẻ này từng là một Chiến Binh Số! Còn nghe thấy tiếng "cú… cú…" nhè nhẹ trong đêm. Mẹo: nhân là cộng nhiều lần, học bảng 2 và bảng 5 trước.' }
    },
    V10: {
      before: [
        { who: 'V10', text: 'Meo meo! Ta là Phù Thủy Mèo Mun, Chúa Tể Sương Mù. Bùa của ta không ai phá nổi!' },
        { who: 'hero', text: 'Bùa nào cũng không qua được phép tính của mình!' }
      ],
      after: [
        { who: 'V10', text: 'Meo… Bùa của ta tan hết rồi. Mảnh Ngọc Số đây. Nhưng ngoài kia, sóng biển đang gọi tên một kẻ mà ngay cả bùa của ta cũng phải tránh đường!' },
        { who: 'rival', text: 'Hừm… tạm công nhận cậu không tệ. Chỉ TẠM THÔI nhé!' },
        { who: 'narr', text: 'Bạn nhận được mảnh Ngọc Số thứ hai! Sương mù tan dần…' }
      ]
    },
    V47: {
      before: [
        { who: 'V47', text: 'Kẹp kẹp! Ta là Cua Hoàng Đế. Bãi san hô này là vương quốc của ta!' },
        { who: 'hero', text: 'Mình đến để kiểm tra xem càng của bạn tính toán giỏi cỡ nào!' }
      ],
      after: [
        { who: 'V47', text: 'Càng ta gãy mất rồi! Ta bò về hang đây. Trang Nhật Ký Số Học cho trò đấy!' }
      ],
      lore: { title: 'NHẬT KÝ SỐ HỌC #3 - Chiến Binh Mạnh Nhất Biến Mất', text: 'Năm năm trước, Chiến Binh mạnh nhất của Đội rút khỏi chiến trường sau một thí nghiệm, tên ông bị xóa khỏi bảng vinh danh. Ông luôn nói: "Chiến Binh giỏi chưa đủ, phải giỏi hơn cả thầy." Mẹo: nhân chia trước, cộng trừ sau!' }
    },
    V46: {
      before: [
        { who: 'V46', text: 'Nghiêm! Ta là Tướng Cánh Cụt Đế Chế. Đội quân cánh cụt của ta chưa bao giờ thua phép tính!' },
        { who: 'hero', text: 'Hôm nay sẽ là lần đầu tiên, thưa Tướng quân!' }
      ],
      after: [
        { who: 'V46', text: 'Giải tán! Trò tính nhanh hơn cả đội hình của ta. Mảnh ngọc này cho trò. Nhưng nghe ta: nơi Núi Lửa kia, đến đá cũng phải tan chảy. Đừng chủ quan!' },
        { who: 'narr', text: 'Bạn nhận được mảnh Ngọc Số thứ ba! Sóng biển lại xanh trong.' }
      ]
    },
    V17: {
      before: [
        { who: 'V17', text: 'Quạ quạ! Ta là Ninja Quạ Đen. Nhanh như bóng, ai bắt được ta?' },
        { who: 'hero', text: 'Mình tính còn nhanh hơn bóng của bạn nữa!' }
      ],
      after: [
        { who: 'V17', text: 'Hự! Nhanh thật. Ta biến mất đây, nhưng trước đó nhận lấy Nhật Ký Số Học.' }
      ],
      lore: { title: 'NHẬT KÝ SỐ HỌC #4 - Tin Nhắn Bị Chặn', text: '"Đội đã quá an nhàn. Cần một bài kiểm tra thật khó cho thế hệ Chiến Binh mới." Kèm sơ đồ một cỗ máy khổng lồ dưới Pháo Đài, ký tên bằng hình hai con mắt tròn to. Mẹo: 25 × 4 = 100 và 125 × 8 = 1000!' }
    },
    V40: {
      before: [
        { who: 'V40', text: 'Meo oai! Ta là Pharaoh Mèo, chủ nhân Lõi Dung Nham. Kim tự tháp này giấu đầy bài toán khó!' },
        { who: 'hero', text: 'Mình dám! Mình sẽ lấy lại mảnh Ngọc Số của Vương Quốc!' }
      ],
      after: [
        { who: 'V40', text: 'Meo… Trò dũng cảm thật. Mảnh Ngọc Số đây, lửa của ta dịu rồi. Nhưng thứ đang chờ ở Pháo Đài… ngay cả ta cũng không dám đối mặt.' },
        { who: 'rival', text: 'Cậu làm được rồi! Mình… hơi nể cậu đấy. Hơi thôi nhé!' },
        { who: 'narr', text: 'Bạn nhận được mảnh Ngọc Số thứ tư! Núi lửa lặng dần…' }
      ]
    },
    V38: {
      before: [
        { who: 'V38', text: 'Vù vù! Ta là Nữ Hoàng Ong Bắp Cày. Ai bước vào tổ của ta phải giải xong mọi bài toán!' },
        { who: 'hero', text: 'Mình sẽ giải hết, không bị châm đâu!' },
        { who: 'rival', text: 'Cùng xông lên nào, đồng đội!' }
      ],
      after: [
        { who: 'V38', text: 'Ối, đôi cánh ta mỏi rồi… Nhận trang Nhật Ký Số Học cuối cùng đi. Cỗ máy ở tầng dưới đấy.' },
        { who: 'narr', text: 'Nữ Hoàng Ong bay đi, để lại trang Nhật Ký Số Học cuối cùng.' }
      ],
      lore: { title: 'NHẬT KÝ SỐ HỌC #5 - Bản Vẽ Cỗ Máy Lỗi 404', text: 'Bản vẽ viết tay bằng nét chữ rất quen, góc giấy có một dấu chân cú nhỏ xíu. Cỗ máy tạo ra Quái Lỗi 404 chỉ để THỬ sức các Chiến Binh, không phải để phá Vương Quốc. Mẹo: cộng trừ số thập phân nhớ thẳng hàng dấu phẩy!' }
    },
    V50: {
      before: [
        { who: 'V50', text: 'L… Lỗi 404… Không… tìm thấy… đối thủ xứng tầm. Khởi động… bài thử cuối!' },
        { who: 'hero', text: 'Quái Lỗi mạnh nhất đây rồi! Mình không lùi đâu!' },
        { who: 'rival', text: 'Cùng xông lên, đồng đội! Hai Chiến Binh mạnh hơn một cái máy!' }
      ],
      after: [
        { who: 'V50', text: 'Lỗi… 404… Đáp án… đã tìm thấy. Chương trình… kết thúc.' },
        { who: 'narr', text: 'Lỗi 404 vỡ thành những mảnh pixel lấp lánh, rơi lả tả xuống sàn Phòng Thí Nghiệm.' }
      ]
    },
    // the twist boss: fought right after Lỗi 404 on stage 39 (also met again on the map if the player ran away)
    CU: {
      before: [
        { who: 'CU', text: 'Chuẩn bị xong chưa, hai trò? Đây là bài kiểm tra tổng hợp: câu hỏi đủ mọi Level, từ 1 đến 5!' },
        { who: 'hero', text: 'Mình sẵn sàng, thưa thầy!' }
      ],
      after: [
        { who: 'CU', text: 'Hô hô… Đúng rồi. Từng đáp án đều đúng, từng đòn đều nhanh. Thầy thua rồi! Mảnh Ngọc Số cuối cùng đây. Thầy nhờ Lỗi 404 canh giữ nó giúp thầy.' },
        { who: 'narr', text: 'Luồng khí đen quanh Thầy Cú tan biến, đôi mắt thầy sáng ấm trở lại.' }
      ]
    }
  },

  // revealed right after Lỗi 404 falls on stage 39; followed immediately by the Thầy Cú battle
  cuReveal: [
    { who: 'narr', text: 'Trong Phòng Thí Nghiệm vang lên một tràng vỗ tay chậm rãi. Một cái bóng có đôi mắt tròn to bước ra, trên tay giữ mảnh Ngọc Số cuối cùng.' },
    { who: 'CU', text: 'Giỏi lắm, hai trò. Vượt qua cả Lỗi 404, cỗ máy do chính tay ta chế tạo.' },
    { who: 'hero', text: 'Thầy Cú?! Là thầy… đã lấy Ngọc Số sao?' },
    { who: 'rival', text: 'Không thể nào! Thầy là quân sư của Đội mà!' },
    { who: 'CU', text: 'Đúng vậy. Ta nhờ Liên Minh Phản Diện lấy Ngọc Số, rồi chế ra Quái Lỗi chỉ để THỬ sức các Chiến Binh. Ta không muốn hại ai, thầy muốn biết Đội có đủ mạnh để tự bảo vệ Vương Quốc không.' },
    { who: 'CU', text: 'Bây giờ là bài thử cuối cùng: bài kiểm tra tổng hợp, câu hỏi từ Level 1 đến Level 5. Thắng được thầy, các trò mới thật sự xứng đáng!' },
    { who: 'narr', text: 'Ánh sáng ấm áp từ bốn mảnh Ngọc Số hồi sức cho cả hai Chiến Binh. Trận đấu cuối cùng bắt đầu!' }
  ],

  // promotion after each main boss (world -> lines); the toast is added by game.js
  promo: {
    1: [
      { who: 'mentor', text: 'Mảnh Ngọc Số đầu tiên đã về tay! Nhưng đây mới là khởi đầu. Mảnh thứ hai nằm sau màn sương, nơi bùa chú từng khiến bao Chiến Binh phải quay về.' },
      { who: 'rival', text: 'Sương mù thì sao chứ? Mình không lùi đâu! Đi thôi!' }
    ],
    2: [
      { who: 'mentor', text: 'Xuất sắc! Mảnh thứ hai rồi. Nhưng hãy lắng nghe tiếng sóng: ở bờ biển phía trước, cả một đạo quân đang dàn trận chờ các trò.' }
    ],
    3: [
      { who: 'mentor', text: 'Mảnh thứ ba! Cả đạo quân cánh cụt cũng đã gục ngã. Giờ hãy siết chặt vũ khí, vì phía trước là ngọn núi lửa chưa bao giờ ngủ yên.' }
    ],
    4: [
      { who: 'mentor', text: 'Mảnh thứ tư! Chỉ còn một chặng cuối. Pháo Đài Bánh Răng đang chờ, và tiếng máy móc trong đó nghe như một lời thách đấu. Chuẩn bị tinh thần!' }
    ],
    5: [
      { who: 'mentor', text: 'Trò đã gom đủ năm mảnh Ngọc Số! Ngay cả những tên trùm mạnh nhất cũng không cản nổi trò.' }
    ]
  },

  // played after Thầy Cú is beaten, the 5th shard and the rank A promotion
  ending: [
    { who: 'narr', text: 'Năm mảnh Ngọc Số bay lên, ghép lại thành một viên ngọc sáng rực. Các con số trong Vương Quốc Số lại đúng như xưa.' },
    { who: 'mentor', text: 'Thế hệ mới đã vượt qua thầy rồi. Đội không hề yếu, Đội chỉ đang chờ những Chiến Binh như hai trò.' },
    { who: 'mentor', text: 'Thầy từng là Chiến Binh mạnh nhất của Đội. Hãy nhận huy hiệu của thầy, hai trò xứng đáng hơn thầy.' },
    { who: 'rival', text: 'Thầy lừa tụi con một vố to đấy nhé! Nhưng… cảm ơn thầy.' },
    { who: 'mentor', text: 'Từ nay thầy không làm bài thử nữa. Thầy sẽ là bạn đồng hành của các trò, đi đâu cũng có thầy.' },
    { who: 'hero', text: 'Chúng ta là Chiến Binh Số! Ngọc Số mà vỡ nữa, mình ghép lại hết!' },
    { who: 'narr', text: 'Tiếng cú kêu vang lên êm ái. Vương Quốc Số bình yên trở lại.' }
  ],

  // after the ending: promotion to rank S
  endingPromo: [
    { who: 'mentor', text: 'Theo lệnh Đội Trưởng: {hero} được phong danh hiệu Chiến Binh Huyền Thoại!' },
    { who: 'rival', text: 'Chúc mừng, bạn thân! Mình sẽ đuổi kịp cậu sớm thôi!' },
    { who: 'narr', text: 'HẾT. Bạn có thể chơi lại để kiếm thêm nhiều sao nhé!' }
  ],

  speakers: {
    core: { name: 'Mảnh Ngọc Số', emoji: '💎' },
    alarm: { name: 'Còi Báo Động', emoji: '🚨' },
    narr: { name: '', emoji: '📖' }
  }
};

/* ---- battle skill orb: elements, attack -> element map, question split, hint picker (pure data / logic: tests.html covers it) ---- */
(function (S) {
  'use strict';
  /* palette of the 7 elements. main/light/ring/pale/trail = orb art (render worker); ban/txt/nm = banner (DOM); icon = badge emoji */
  S.elements = {
    fire:      { icon: '🔥', main: '#ff6b3d', light: '#ffd43b', ring: '#ffd43b', pale: '#fff4e0', ban: '#c2410c', txt: '#fff3bf', nm: '#ffe066', trail: ['#ff6b3d', '#ffd43b', '#e8590c'] },
    water:     { icon: '💧', main: '#4dabf7', light: '#99e9f2', ring: '#d0ebff', pale: '#e7f5ff', ban: '#1864ab', txt: '#e3fafc', nm: '#ffffff', trail: ['#4dabf7', '#99e9f2', '#1c7ed6'] },
    leaf:      { icon: '🍃', main: '#51cf66', light: '#c0eb75', ring: '#c0eb75', pale: '#f1fbe6', ban: '#2b8a3e', txt: '#f4fce3', nm: '#ffffff', trail: ['#51cf66', '#c0eb75', '#2f9e44'] },
    ice:       { icon: '❄️', main: '#66d9e8', light: '#e3fafc', ring: '#ffffff', pale: '#eafcff', ban: '#0b7285', txt: '#e3fafc', nm: '#ffffff', trail: ['#66d9e8', '#e3fafc', '#3bc9db'] },
    dark:      { icon: '🌙', main: '#5f3dc4', light: '#9775fa', ring: '#9775fa', pale: '#ece6fa', ban: '#2f2354', txt: '#e5dbff', nm: '#e5dbff', trail: ['#5f3dc4', '#2b1a4a', '#9775fa'] },
    poison:    { icon: '☠️', main: '#94d82d', light: '#d8f5a2', ring: '#be4bdb', pale: '#f4fbe4', ban: '#7b2cbf', txt: '#f3d9fa', nm: '#d8f5a2', trail: ['#94d82d', '#be4bdb', '#69a81a'] },
    lightning: { icon: '⚡', main: '#ffd43b', light: '#fff3bf', ring: '#ffffff', pale: '#fffbe6', ban: '#364fc7', txt: '#ffe066', nm: '#ffe066', trail: ['#ffd43b', '#fff3bf', '#fab005'] }
  };
  S.elementIds = ['fire', 'water', 'leaf', 'ice', 'dark', 'poison', 'lightning'];
  /* battle timing (seconds): intro = how long the villain-name banner stays before the first cast; a cast = the villain charges the orb BEHIND itself
     (charge), then the orb flies to the middle and grows (fly). The answer timer starts only when the orb has arrived (charge + fly). tests.html checks the ranges. */
  S.cast = { intro: 2.1, charge: 0.3, fly: 0.5 };
  /* explicit map: attack name -> element (by meaning; math-flavoured names take the closest thematic element) */
  S.attackElement = {
    // wandering mobs
    'Mưa Thiên Thạch Số': 'fire', 'Búng Con Số': 'water', 'Tia Đố Hóc Búa': 'lightning', 'Cú Bật Lò Xo': 'leaf', 'Gió Lốc Vù Vù': 'ice',
    'Tia Cộng Dồn': 'lightning', 'Roi Lửa Phép Cộng': 'fire', 'Cú Trừ Bất Ngờ': 'poison', 'Mũi Tên Phép Trừ': 'dark', 'Sóng Nước Cộng Trừ': 'water',
    'Đòn Phép Nhân': 'fire', 'Tia Chớp Phép Nhân': 'lightning', 'Lốc Xoáy Phép Chia': 'leaf', 'Bom Băng Phép Chia': 'ice',
    'Vòng Xoáy Phân Số': 'ice', 'Bão Thập Phân': 'poison', 'Nhát Chém Số Lẻ': 'dark', 'Cú Đập Số Chẵn': 'leaf',
    'Cầu Thang Dãy Số': 'ice', 'Cú Chém Phần Trăm': 'fire', 'Tên Lửa Tốc Độ': 'lightning', 'Cú Đổi Đơn Vị': 'water', 'Đĩa Bay Trung Bình Cộng': 'dark', 'Khối Hình Học Lăn Xả': 'leaf',
    // bosses
    // names added for the question kinds each boss really asks (Dãy, cộng, trừ, đổi đơn vị, phần trăm, tốc độ ...)
    'Răng Chuột Số Lẻ': 'dark', 'Râu Chuột Số Chẵn': 'poison', 'Bong Bóng Cộng Dồn': 'water', 'Thạch Tan Trừ Bớt': 'poison', 'Thạch Xếp Dãy Số': 'leaf', 'Lưỡi Ếch Cộng Dồn': 'leaf', 'Vũng Độc Trừ Bớt': 'poison', 'Ếch Nhảy Dãy Số': 'leaf', 'Bùa Dãy Số Ma Thuật': 'dark', 'Vạc Thuốc Cộng Dồn': 'poison', 'Bùa Trừ Biến Mất': 'dark', 'Chổi Bay Phép Nhân': 'lightning', 'Bùa Đổi Đơn Vị': 'dark', 'Càng Cua Cộng Dồn': 'water', 'Cắp Cua Trừ Bớt': 'fire', 'Nhát Kẹp Phân Số': 'water', 'Đội Hình Dãy Số': 'ice', 'Khối Băng Hình Học': 'ice', 'Bão Tuyết Cộng Dồn': 'ice', 'Băng Tan Trừ Bớt': 'water', 'Cú Trượt Đổi Đơn Vị': 'ice', 'Phi Tiêu Cộng Trừ': 'dark', 'Bóng Phân Thân Cộng Dồn': 'dark', 'Lướt Gió Trừ Bớt': 'leaf', 'Quạ Đen Đổi Đơn Vị': 'lightning', 'Xác Ướp Cộng Dồn': 'dark', 'Bùa Pharaoh Dãy Số': 'fire', 'Kim Cương Trung Bình Cộng': 'lightning', 'Cát Vàng Phân Số': 'fire', 'Vòi Châm Cộng Dồn': 'poison', 'Mật Ong Phép Nhân': 'leaf', 'Tổ Ong Hình Học': 'lightning', 'Virus Phần Trăm': 'poison', 'Tốc Độ Mất Kiểm Soát': 'lightning', 'Mã Lỗi Phân Số': 'dark', 'Bộ Nhớ Trung Bình Cộng': 'lightning', 'Hình Học Méo Mó': 'fire',
    'Hạt Bí Liên Hoàn': 'leaf', 'Cú Lăn Cộng Dồn': 'dark', 'Đuôi Chuột Quất Vèo': 'poison', 'Nhát Cắn Trừ Bớt': 'dark', 'Cống Ngầm Phun Trào': 'water',
    'Sóng Thạch Cộng Trừ': 'water', 'Mưa Thạch Nhầy': 'poison', 'Bong Bóng Thạch Nổ Tung': 'water',
    'Cú Ợ Bong Bóng': 'poison', 'Tiếng Ếch Ộp Ộp': 'leaf',
    'Bùa Nhân Đôi': 'dark', 'Chổi Bay Vù Vù': 'dark', 'Vạc Thuốc Phép Chia': 'poison', 'Mèo Mun Xù Lông': 'dark',
    'Càng Kẹp Phép Nhân': 'water', 'Sóng Cát Chia Đôi': 'water', 'Cú Ngoắc Số Lớn': 'water', 'Bọt Biển Tung Tóe': 'water', 'Ốc Biển Xoay Tít': 'ice',
    'Đội Hình Phép Nhân': 'ice', 'Trượt Băng Chia Đều': 'ice', 'Cú Vỗ Cánh Số Lớn': 'ice', 'Bão Tuyết Vù Vù': 'ice', 'Cánh Cụt Lao Dốc': 'water',
    'Phi Tiêu Số Lẻ': 'dark', 'Cánh Quạ Che Trời': 'dark', 'Lông Vũ Bay Vèo': 'leaf',
    'Lời Nguyền Số Lớn': 'dark', 'Kim Tự Tháp Phép Nhân': 'fire', 'Mưa Cát Dung Nham': 'fire', 'Xác Ướp Quấn Băng': 'dark',
    'Vòi Châm Thập Phân': 'poison', 'Đàn Ong Dấu Phẩy': 'lightning', 'Mật Ngọt Số Lẻ': 'leaf', 'Mật Ong Tràn Tổ': 'leaf', 'Đàn Ong Vo Ve': 'lightning',
    'Không Tìm Thấy Đáp Án': 'lightning', 'Màn Hình Xanh Số Lớn': 'lightning', 'Vòng Lặp Vô Tận': 'dark', 'Mã Lỗi Đỏ Lòm': 'fire',
    'Bài Kiểm Tra Tổng Hợp': 'lightning', 'Câu Hỏi Từ Level 1 Đến Level 5': 'dark', 'Đề Thi Của Thầy': 'fire'
  };
  /* fallbacks for an attack that is not in the map: by boss, then by world theme */
  S.bossElement = { V31: 'dark', V01: 'water', V24: 'poison', V10: 'dark', V47: 'water', V46: 'ice', V17: 'dark', V40: 'fire', V38: 'poison', V50: 'lightning', CU: 'lightning' };
  S.themeElement = { meadow: 'leaf', forest: 'poison', beach: 'water', volcano: 'fire', fortress: 'lightning' };
  S.elementOf = function (attack, bossId, theme) {
    return S.attackElement[attack] || S.bossElement[bossId] || S.themeElement[theme] || 'fire';
  };

  /* ---- attack name <-> question (the name must be TRUE for the question the kid sees) ----
     attackRule: attack name -> rule id. A name that is NOT listed says nothing about maths (thematic, e.g. "Mưa Thạch Nhầy") and fits every question.
     The rules read only what the kid sees (the "+", "−", "×", ":" signs, "tổng" / "hiệu", fractions "a/b", the decimal comma, the answer) and are tested by tests.html. */
  S.attackRule = {
    'Tia Cộng Dồn': 'add', 'Roi Lửa Phép Cộng': 'add', 'Cú Lăn Cộng Dồn': 'add', 'Bong Bóng Cộng Dồn': 'add', 'Lưỡi Ếch Cộng Dồn': 'add', 'Vạc Thuốc Cộng Dồn': 'add', 'Càng Cua Cộng Dồn': 'add',
    'Bão Tuyết Cộng Dồn': 'add', 'Bóng Phân Thân Cộng Dồn': 'add', 'Xác Ướp Cộng Dồn': 'add', 'Vòi Châm Cộng Dồn': 'add',
    'Cú Trừ Bất Ngờ': 'sub', 'Mũi Tên Phép Trừ': 'sub', 'Nhát Cắn Trừ Bớt': 'sub', 'Thạch Tan Trừ Bớt': 'sub', 'Vũng Độc Trừ Bớt': 'sub', 'Bùa Trừ Biến Mất': 'sub',
    'Cắp Cua Trừ Bớt': 'sub', 'Băng Tan Trừ Bớt': 'sub', 'Lướt Gió Trừ Bớt': 'sub',
    'Sóng Nước Cộng Trừ': 'addsub', 'Sóng Thạch Cộng Trừ': 'addsub', 'Phi Tiêu Cộng Trừ': 'addsub',
    'Đòn Phép Nhân': 'mul', 'Tia Chớp Phép Nhân': 'mul', 'Càng Kẹp Phép Nhân': 'mul', 'Đội Hình Phép Nhân': 'mul', 'Kim Tự Tháp Phép Nhân': 'mul', 'Chổi Bay Phép Nhân': 'mul', 'Mật Ong Phép Nhân': 'mul',
    'Lốc Xoáy Phép Chia': 'div', 'Bom Băng Phép Chia': 'div', 'Vạc Thuốc Phép Chia': 'div', 'Trượt Băng Chia Đều': 'div',
    'Bùa Nhân Đôi': 'double',
    'Sóng Cát Chia Đôi': 'half',
    'Vòng Xoáy Phân Số': 'frac', 'Nhát Kẹp Phân Số': 'frac', 'Cát Vàng Phân Số': 'frac', 'Mã Lỗi Phân Số': 'frac',
    'Bão Thập Phân': 'dec', 'Vòi Châm Thập Phân': 'dec', 'Đàn Ong Dấu Phẩy': 'dec',
    'Nhát Chém Số Lẻ': 'odd', 'Phi Tiêu Số Lẻ': 'odd', 'Mật Ngọt Số Lẻ': 'odd', 'Răng Chuột Số Lẻ': 'odd',
    'Cú Đập Số Chẵn': 'even', 'Râu Chuột Số Chẵn': 'even',
    'Cú Ngoắc Số Lớn': 'big', 'Cú Vỗ Cánh Số Lớn': 'big', 'Lời Nguyền Số Lớn': 'big', 'Màn Hình Xanh Số Lớn': 'big',
    'Cầu Thang Dãy Số': 'seq', 'Thạch Xếp Dãy Số': 'seq', 'Ếch Nhảy Dãy Số': 'seq', 'Bùa Dãy Số Ma Thuật': 'seq', 'Đội Hình Dãy Số': 'seq', 'Bùa Pharaoh Dãy Số': 'seq',
    'Cú Chém Phần Trăm': 'pct', 'Virus Phần Trăm': 'pct',
    'Tên Lửa Tốc Độ': 'motion', 'Tốc Độ Mất Kiểm Soát': 'motion',
    'Đĩa Bay Trung Bình Cộng': 'avg', 'Kim Cương Trung Bình Cộng': 'avg', 'Bộ Nhớ Trung Bình Cộng': 'avg',
    'Khối Hình Học Lăn Xả': 'geo', 'Khối Băng Hình Học': 'geo', 'Tổ Ong Hình Học': 'geo', 'Hình Học Méo Mó': 'geo',
    'Cú Đổi Đơn Vị': 'unit', 'Bùa Đổi Đơn Vị': 'unit', 'Cú Trượt Đổi Đơn Vị': 'unit', 'Quạ Đen Đổi Đơn Vị': 'unit'
  };
  /* what is TRUE about a question (MathGen problem: text, answer). seq = "Dãy …"; pct = a "%"; motion = km/h, m/s, vận tốc, quãng đường, "ngược chiều", "gặp sau"; avg = TBC / trung bình;
     geo = a shape (hình, HCN, tam giác, lập phương ...); unit = a conversion (2 different units, not a shape / speed / map scale). add / sub / addsub = the sign (or "tổng" / "hiệu") is in the question; mul = "×"; div = ":" (a map scale
     "Tỉ lệ 1 : 500" is not a division); double = "× 2" / "2 ×" / "a + a"; half = ": 2"; frac = "a/b"; dec = a decimal comma in the question or a non-whole answer;
     odd / even = the (whole) answer; big = the answer or a number in the question is >= 1000 */
  S.problemTags = function (p) {
    const t = String((p && p.text) || '').replace(/Tỉ lệ 1 : \d+/g, 'Tỉ lệ'), a = Number(p && p.answer);
    const whole = isFinite(a) && Math.abs(a - Math.round(a)) < 1e-9, m = /^(\d+) \+ (\d+)(?: =.*)?$/.exec(t);
    const nums = t.replace(/(\d) (?=\d{3}(?!\d))/g, '$1').match(/\d+/g) || [];
    let big = isFinite(a) && a >= 1000;
    nums.forEach(function (n) { if (Number(n) >= 1000) big = true; });
    const g = {
      add: t.indexOf('+') >= 0 || /[Tt]ổng/.test(t),
      sub: /[−-]/.test(t) || /[Hh]iệu/.test(t),
      mul: t.indexOf('×') >= 0,
      div: t.indexOf(' : ') >= 0 || /chia/.test(t),   // " : " with spaces (a list intro like "TBC 56: 52; 46" is not a division)
      double: /(^|[^\d,])2 ×|× 2(?![\d,])|[Gg]ấp đôi/.test(t) || !!(m && m[1] === m[2]),
      half: / : 2(?![\d,])|[Mm]ột nửa/.test(t),
      frac: /[\d?]\/[\d?]/.test(t),
      dec: /\d,\d/.test(t) || (isFinite(a) && !whole),
      odd: whole && Math.abs(Math.round(a)) % 2 === 1,
      even: whole && Math.abs(Math.round(a)) % 2 === 0,
      big: big,
      seq: /^Dãy /.test(t),
      pct: t.indexOf('%') >= 0,
      motion: /km\/h|m\/s|[Vv]ận tốc|[Qq]uãng đường|[Nn]gược chiều|[Gg]ặp sau/.test(t),
      avg: /TBC|[Tt]rung bình/.test(t),
      geo: /[Hh]ình|HCN|HHCN|[Tt]am giác|[Ll]ập phương|[Cc]hu vi|[Dd]iện tích|[Tt]hể tích/.test(t)
    };
    g.addsub = g.add || g.sub;
    // unit = a conversion: two different units in the question ("1 m 95 cm", "1 kg − 790 g = ? g"); shapes, speeds and map scales are not
    const us = {};
    t.split(/[\s=?,;()]+/).forEach(function (w) { if (S.UNIT_WORDS.indexOf(w) >= 0) us[w] = 1; });
    g.unit = !g.geo && !g.motion && t.indexOf('Tỉ lệ') < 0 && Object.keys(us).length >= 2;
    return g;
  };
  S.UNIT_WORDS = ['mm', 'cm', 'dm', 'm', 'km', 'g', 'kg', 'tạ', 'tấn', 'yến', 'ml', 'l', 'giờ', 'phút', 'giây', 'ngày', 'tuần', 'tháng', 'năm', 'kỉ', 'ha', 'cm²', 'dm²', 'm²', 'km²', 'cm³', 'dm³', 'm³'];
  /* true when the name is neutral (no rule) or its rule holds for the question */
  S.attackFits = function (name, prob) {
    const r = S.attackRule[name];
    return !r || !!S.problemTags(prob)[r];
  };
  /* Pick the attack name for a question that is already known: an operation / number-kind name that fits (the most specific one), else a weak-property name
     (odd / even / big), else a neutral (thematic) name; never a name whose rule is false for `prob`. `last` (the previous name) is avoided whenever another name
     of the same tier is left (otherwise it repeats). rng is any () => [0,1). Returns '' for an empty list. */
  S.pickAttack = function (attacks, prob, rng, last) {
    const r = rng || Math.random, tags = S.problemTags(prob), ops = [], opRank = [], prop = [], neutral = [];
    let top = -1;
    (attacks || []).forEach(function (n) {
      const rule = S.attackRule[n];
      if (!rule) { neutral.push(n); return; }
      if (!tags[rule]) return;
      if (S.PROP_RULES.indexOf(rule) >= 0) { prop.push(n); return; }
      // a kind of question (Dãy, %, speed, TBC, shape, units) and "Nhân Đôi" / "Chia Đôi" beat the plain operation names; "Cộng Trừ" only beats "Cộng" / "Trừ" when the question has both signs
      const rk = rule === 'addsub' ? (tags.add && tags.sub ? 1 : 0) : (S.KIND_RULES.indexOf(rule) >= 0 || rule === 'double' || rule === 'half' ? 2 : 1);
      ops.push(n); opRank.push(rk);
      if (rk > top) top = rk;
    });
    const best = ops.filter(function (n, i) { return opRank[i] === top; });
    /* tiers: 1 = the operation / kind of number (the kid notices it), 2 = a weak property of the answer (odd / even / big: only when no operation name fits,
       or now and then (S.PROP_CHANCE, 0 = never)), 3 = neutral. The previous name is skipped inside a tier whenever possible; a name that fits is never traded for a lower tier. */
    const tiers = S.PROP_CHANCE > 0 && ops.length && prop.length && r() < S.PROP_CHANCE ? [prop, best, neutral] : [best, prop, neutral];
    for (let i = 0; i < tiers.length; i++) {
      if (!tiers[i].length) continue;
      const other = tiers[i].filter(function (n) { return n !== last; }), l = other.length ? other : tiers[i];   // a tier whose only name is `last` repeats it rather than drop a tier
      return l[Math.floor(r() * l.length)];
    }
    return '';
  };
  S.PROP_RULES = ['odd', 'even', 'big'];   // weak, incidental properties of the answer: a lower tier than the operation names
  S.PROP_CHANCE = 0;                       // chance of a property name even when an operation name fits (0: an operation / kind name that fits is always used)
  S.KIND_RULES = ['seq', 'pct', 'motion', 'avg', 'geo', 'unit'];   // whole kinds of question: the most specific tier-1 rules

  /* hint line of the answer panel: random index, never equal to `last` */
  S.pickHint = function (last, r) {
    const n = S.ui.hints.length;
    let i = 0;
    for (let k = 0; k < 20; k++) {
      i = Math.floor((r || Math.random)() * n);
      if (i !== last || n < 2) return i;
    }
    return (last + 1) % n;
  };

  /* Split one MathGen question text into { words, eq }: eq = the equation shown on ONE line inside the orb, words = the sentence shown in the banner.
     Rules (checked against every real MathGen template by tests.html): pure maths (units / one-letter variables / "π" are maths) -> all in the orb;
     "X với a = N" -> orb "X = ?", banner "với a = N"; "Dãy 2, 4, ?, 8" -> orb the list; text ending in an answer slot ("= ?", "S = ? cm²", "là ?", "?")
     -> orb the slot (plus a leading operator part like "− 46"), banner the rest; "? + ? = 10, hai số ..." -> orb the leading equation; otherwise banner = all, orb = "?". */
  const EQ_MAX = 26, PURE_MAX = 32;   // chars: slot / list in the orb, whole pure equation in the orb
  const UNITS = 'km/h|m/s|cm²|dm²|km²|m²|cm³|dm³|m³|mm|cm|dm|km|kg|ha|ml|giờ|phút|giây|ngày|năm|tháng|tuần|thế kỉ|tấn|tạ|yến|lần|%|m|g|l';
  let UNIT_RE = null, SLOT_RE = null, ONE_RE = null, OP_RE = null, SEQ_RE = null, LEAD_RE = null, WITH_RE = null, NOTE_RE = null, LETTER_RE = null, OK = true;
  try {
    UNIT_RE = new RegExp('(?<![\\p{L}\\d])(?:' + UNITS + ')(?![\\p{L}])', 'giu');
    SLOT_RE = new RegExp('^(.*?)[\\s.,:;]*((?:(?<!\\p{L})\\p{L}\\s*|(?<!\\p{L})là\\s+)?[=?][\\s\\d.,/+\\-−×:÷()=?%²³]*(?:' + UNITS + ')?\\s*)$', 'u');
    // built from strings, not literals: a regex literal with \p{L} / lookbehind is a parse-time SyntaxError on old engines (the whole file would not load)
    ONE_RE = new RegExp('(?<!\\p{L})\\p{L}(?!\\p{L})', 'gu');
    OP_RE = new RegExp('^(.*\\p{L})\\s+((?:[+−×:÷]\\s*\\d[\\d ]*(?:,\\d+)?\\s*)+)$', 'u');
    SEQ_RE = new RegExp('^(\\p{L}+)\\s+([\\d?][\\d?\\s,;]*)$', 'u');
    LEAD_RE = new RegExp('^([^\\p{L}]*?[=?][^\\p{L}]*?),\\s*(\\p{L}.*)$', 'u');
    WITH_RE = new RegExp('^(.*\\S)\\s+với\\s+(.+)$', 'u');
    NOTE_RE = new RegExp('^(.*?)\\s*(\\(π[^)]*\\))\\s*$', 'u');
    LETTER_RE = new RegExp('\\p{L}', 'u');
  } catch (e) { OK = false; }   // very old WebView without \p{L} / lookbehind: the whole question goes to the banner
  const isMath = function (s) { return !LETTER_RE.test(s.replace(UNIT_RE, ' ').replace(ONE_RE, ' ')); };
  S.EQ_MAX = EQ_MAX; S.PURE_MAX = PURE_MAX;
  S.splitQ = function (text, unit) {
    let t = String(text || '').replace(/\s+/g, ' ').trim(), m, note = '';
    const fb = { words: t, eq: (/\?%/.test(t) ? '?%' : '?') + (unit ? ' ' + unit : '') };
    if (!OK || !t) return fb;
    if ((m = NOTE_RE.exec(t)) && m[1]) { note = m[2]; t = m[1]; }       // "(π = 3,14)" is a remark: banner
    const done = function (words, eq) { return { words: (words + (note ? ' ' + note : '')).trim(), eq: eq.trim() }; };
    if ((m = WITH_RE.exec(t)) && isMath(m[1])) return done('với ' + m[2], m[1] + ' = ?');
    if (!note && isMath(t) && t.length <= PURE_MAX) return { words: '', eq: t };
    if ((m = SEQ_RE.exec(t)) && m[2].length <= EQ_MAX) return done(m[1], m[2].replace(/[\s,;]+$/, ''));
    if ((m = SLOT_RE.exec(t)) && m[1].trim()) {
      let words = m[1].trim(), eq = m[2].trim();
      if (/^là\s/.test(eq)) { words += ' là'; eq = eq.replace(/^là\s+/, ''); }
      const o = OP_RE.exec(words);
      if (o && /^=\s*\?/.test(eq)) { words = o[1]; eq = o[2].trim() + ' ' + eq; }
      if (eq.length <= EQ_MAX) return done(words, eq);
    }
    if ((m = LEAD_RE.exec(t)) && m[1].length <= EQ_MAX) return done(m[2], m[1]);
    return fb;
  };
})(window.Story);
