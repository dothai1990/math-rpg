# Đóng gói APK "Vương Quốc Số Học"

APK là vỏ WebView mở `web/index.html` trong assets (`index.html`, `css/` gồm `intro.css`, `js/` gồm `js/cast/` và `js/intro.js`, `assets/voice/*.mp3` = lời dẫn truyện mở đầu, tạo bằng `python tools/make_intro_voice.py`; KHÔNG có `assets/music`: Drive chặn APK chứa nhạc ogg, nên nhạc được render trên máy 1 lần/bài rồi cache trong IndexedDB). Chạy hoàn toàn offline, **không xin quyền INTERNET**. Không dùng Gradle. Package: `com.thaidv.mathrpg`.

## Build lại

Chạy trong Git Bash:

```bash
cd /d/Users/thaidv/math-rpg/android
bash build.sh            # mặc định versionCode 1, versionName 1.0
bash build.sh 4 1.3      # bản mới: tăng versionCode (số nguyên) và versionName (bản 1.3 = versionCode 4)
```

Kết quả: `dist\VuongQuocSoHoc-v<versionName>.apk` (ký bằng keystore chung của dự án touch-game-android, nên các bản cài đè lên nhau được miễn là cùng keystore và versionCode tăng dần).

`build.sh` tự: chép `index.html`, `css/`, `js/` vào assets, kiểm tra độ dài dòng, rồi aapt2, javac, d8, `jar uf` assets (đường dẫn dùng `/`), zipalign, apksigner. Không chép: `tests.html`, `render-test.html`, `docs/`, `_stubs/`, `android/`, `dist/`.

Cần sẵn: JDK 11 (`C:\Program Files\Java\jdk-11`), SDK tối thiểu `D:\Users\thaidv\android-sdk-mini\android-13`, keystore `D:\Users\thaidv\touch-game-android\keystore` (đổi bằng biến môi trường `SDK`, `KSDIR`).

## Kiểm tra dòng dài (bộ lọc Drive/antivirus)

Bước 2 của `build.sh` cảnh báo (không dừng build) nếu file `.js`/`.html` nào có dòng dài hơn 2000 ký tự, vì Google Drive và antivirus hay chặn JS một dòng khổng lồ như mã bị làm rối. Ngưỡng đổi bằng biến `MAXLINE`. Hiện dòng dài nhất là 394 ký tự (`js/game.js`).

## Cách hoạt động trên WebView

- Hướng màn hình: `sensorLandscape` (game thiết kế 960x600, tự co vừa cửa sổ, giữ tỉ lệ; dọc sẽ bị thu rất nhỏ).
- `MainActivity` bật JavaScript, `setDomStorageEnabled` (localStorage giữ save `mathrpg.save.v1`, `mathrpg.session.v1`, `mathrpg.seen.v1`), `setAllowFileAccess`, tự phát âm thanh không cần chạm trước. Không bật `AllowUniversalAccessFromFileURLs`: game không fetch/XHR file.
- Game vẽ bằng Web Worker tạo từ Blob URL + `OffscreenCanvas`. Trong APK (user agent có `MathRPG-Android`) dùng chế độ **bitmap**: worker vẽ vào OffscreenCanvas riêng rồi `transferToImageBitmap()` gửi từng khung về trang, trang hiện bằng `bitmaprenderer` (không dùng `transferControlToOffscreen`, vì canvas thay thế đó hay bị trống trên một số WebView). Máy tính vẫn dùng `transferControlToOffscreen`. Ép chế độ bằng `?render=bitmap|bitmap2d|main|transfer|auto` hoặc nút **Đổi chế độ** trong ô chẩn đoán (lưu `localStorage mathrpg.render`).
- Trên Android bộ nhớ đệm nhỏ hơn (sprite 48 MB, mực 8 MB, nền 12 MB) và DPR tối đa 2.
- Đường lui: nếu worker không gửi khung nào được trình bày trong 5 giây hoặc lỗi khi khởi động, game vẽ trên luồng chính (`RENDER_WORKER_MAIN(host)`), chậm hơn nhưng vẫn hiện hình.
- Ô chẩn đoán (`js/diag.js`) hiện góc dưới trái 20 giây đầu (sau đó còn nút ⚙ mờ ở góc, nhấn giữ 0,8 giây để mở lại) (và mãi nếu có lỗi hoặc chưa có khung hình): lỗi, chế độ vẽ, DPR, fps, số khung. chrome://inspect qua USB chỉ dùng được với bản debuggable: `DEBUGGABLE=1 bash build.sh 3 1.2` (thêm `android:debuggable="true"` vào manifest lúc build); bản thường (mặc định) tắt `setWebContentsDebuggingEnabled`. Nếu tiến trình render bị giết, app tải lại trang với `?rgone=N` và ô chẩn đoán báo.
- Toàn màn hình (immersive sticky), giữ màn hình sáng, tăng tốc phần cứng bật.
- Nút Back (game không có hook riêng nên dùng phím Escape ảo): đang có hộp thoại thì đóng hộp thoại; đang đánh trận thì bỏ qua; đang ở bản đồ thì mở menu tạm dừng; còn lại hỏi "Thoát game?". Tiến trình tự lưu bởi game (`saveSession` khi ẩn trang).
- Font: game dùng `Comic Sans MS` rồi `cursive`; Android không có Comic Sans nên dùng font cursive của máy (chưa kiểm tra hiển thị trên máy thật).

## Cài lên điện thoại

1. Chép `dist\VuongQuocSoHoc-v1.0.apk` sang điện thoại (cáp USB, Zalo, Drive...).
2. Mở file APK trên điện thoại. Nếu máy báo chặn, chọn **Cài đặt** rồi bật **Cho phép từ nguồn này** cho ứng dụng đang mở file, quay lại và bấm **Cài đặt**.
3. Mở "Vương Quốc Số Học".

Save (`localStorage`) nằm trong dữ liệu của app, mất khi gỡ app hoặc xóa dữ liệu ứng dụng.

## Khác

- Icon: `python -I -X utf8 tools\make_icons.py` (cần Pillow + Edge) vẽ hero Mèo Mặt Nạ bằng mã vẽ của game (`tools/meo_icon.html`, Edge headless) trên nền kem-vàng #FFE29A rồi ghi `res\mipmap-*` (`ic_launcher`, `ic_launcher_foreground`); màu nền adaptive = `icon_bg` trong `res/values/colors.xml`; bản xem thử `tools/ic_launcher_512_preview.png`.
- Chưa thử trên máy thật/emulator (máy build không có). Chỉ kiểm tra bằng `aapt2 dump badging`, danh sách file trong APK và đối chiếu mã Java với bản mẫu hanzi-game.
