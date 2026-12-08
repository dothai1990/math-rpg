#!/usr/bin/env bash
# Build APK "Vương Quốc Số Học" không cần Gradle/Android Studio (cùng quy trình với hanzi-game/android):
#   chép assets -> kiểm tra dòng dài -> aapt2 (tài nguyên + manifest) -> javac -> d8 -> jar uf assets -> zipalign -> apksigner
# Cách dùng:  bash build.sh   [VERSION_CODE] [VERSION_NAME]      (mặc định 1 / 1.0)
# Kết quả: ../dist/VuongQuocSoHoc-v<VERSION_NAME>.apk
# Cần: JDK 11+, SDK tối thiểu ở D:\Users\thaidv\android-sdk-mini\android-13 (build-tools 33.0.2 + platform 33),
#      keystore ở D:\Users\thaidv\touch-game-android\keystore (dùng chung, không chép vào dự án này).
set -euo pipefail
export PATH="/c/Program Files/Java/jdk-11/bin:$PATH"
cd "$(dirname "$0")"
SDK="${SDK:-/d/Users/thaidv/android-sdk-mini/android-13}"
KSDIR="${KSDIR:-/d/Users/thaidv/touch-game-android/keystore}"
WEB=..; DIST=../dist
VC="${1:-1}"; VN="${2:-1.0}"
JAR="$SDK/android.jar"; B=build
rm -rf "$B"/* "$B"/.[!.]* 2>/dev/null || true; rm -rf "$B" 2>/dev/null || true   # (a process may hold the folder itself on Windows: emptying it is enough)
mkdir -p "$B/gen" "$B/obj" "$B/dex" "$B/assets/web" "$DIST"

echo "[1/7] chép index.html + attack-preview.html + css/ (gồm intro.css) + js/ (gồm js/cast/, intro.js) + assets/voice/*.mp3 (không có nhạc ogg) vào assets/web (không có tests, docs, android, tools, _stubs, render-test)"
cp "$WEB/index.html" "$B/assets/web/"
cp "$WEB/attack-preview.html" "$B/assets/web/"   # trang xem thử đòn đánh (nút "Xem thử đòn đánh" trong Cài đặt); dùng game thật ở chế độ debug auto=battle, không đụng tới save
# index.html có <script src="assets/music/manifest.js"> (chỉ cho bản web desktop): bỏ dòng đó trong APK (không có assets/music; tránh lỗi [load] trong khung diag)
sed -i '/assets\/music\/manifest\.js/d' "$B/assets/web/index.html"
if grep -q "music/manifest" "$B/assets/web/index.html"; then echo "LỖI: index.html trong APK vẫn còn manifest.js" >&2; exit 1; fi
cp -r "$WEB/css" "$WEB/js" "$B/assets/web/"
# NHẠC: KHÔNG đóng gói assets/music vào APK (Google Drive chặn mọi APK chứa các file .ogg nhạc). Game tự render nhạc trên máy MỘT lần/bài
# rồi lưu IndexedDB (js/music.js). assets/music + tools/render_music.py vẫn nằm trong repo cho bản web desktop.
echo "Ghi chú: assets/music (ogg) không được đưa vào APK; nhạc render lúc chạy và cache trong IndexedDB"
mkdir -p "$B/assets/web/assets"
# lời dẫn truyện mở đầu (intro cutscene): assets/voice/intro-0..7.mp3 (python tools/make_intro_voice.py); thiếu thì intro vẫn chạy, chỉ không có tiếng
if [ -d "$WEB/assets/voice" ]; then cp -r "$WEB/assets/voice" "$B/assets/web/assets/"; else echo "CẢNH BÁO: không có assets/voice (intro sẽ không có lời dẫn)" >&2; fi

echo "[2/7] kiểm tra độ dài dòng (Drive/antivirus chặn JS một dòng khổng lồ vì tưởng bị làm rối mã)"
MAXLINE="${MAXLINE:-2000}"
LONG=$(find "$B/assets" \( -name '*.js' -o -name '*.html' \) -print0 | xargs -0 awk -v max="$MAXLINE" \
  'length($0) > max { printf "%s:%d: %d ký tự\n", FILENAME, FNR, length($0) }' || true)
if [ -n "$LONG" ]; then
  echo "CẢNH BÁO: có dòng dài hơn $MAXLINE ký tự (có thể bị bộ lọc chặn khi tải APK lên Drive):" >&2
  echo "$LONG" >&2
else
  echo "    OK: không có dòng nào dài hơn $MAXLINE ký tự"
fi

echo "[3/7] aapt2 compile + link"
"$SDK/aapt2.exe" compile --dir res -o "$B/res.zip"
MANIFEST=AndroidManifest.xml
if [ "${DEBUGGABLE:-0}" = "1" ]; then   # bản chẩn đoán: bật chrome://inspect (WebView.setWebContentsDebuggingEnabled chỉ chạy khi debuggable)
  sed 's|<application |<application android:debuggable="true" |' AndroidManifest.xml > "$B/AndroidManifest.debug.xml"; MANIFEST="$B/AndroidManifest.debug.xml"
fi
"$SDK/aapt2.exe" link -I "$JAR" --manifest "$MANIFEST" --java "$B/gen" \
  --min-sdk-version 24 --target-sdk-version 33 --version-code "$VC" --version-name "$VN" --replace-version \
  -o "$B/app.unsigned.apk" "$B/res.zip"

echo "[4/7] javac"
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$JAR" -Xlint:-options -d "$B/obj" \
  $(find src "$B/gen" -name '*.java')

echo "[5/7] d8"
java -cp "$SDK/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 24 --lib "$JAR" --output "$B/dex" $(find "$B/obj" -name '*.class')
(cd "$B/dex" && jar uf ../app.unsigned.apk classes.dex)
# thêm assets bằng jar (đường dẫn dùng "/"). File âm thanh (.ogg/.mp3) PHẢI lưu KHÔNG NÉN (STORED):
# nén deflate dữ liệu đã nén sẵn khiến Google Drive chặn upload APK (đã thử 2026-11-13: M3/M4/M5 bị chặn, M7 stored qua).
(cd "$B" && jar uf app.unsigned.apk $(find assets -type f ! -name '*.ogg' ! -name '*.mp3'))
AUD=$(cd "$B" && find assets -type f \( -name '*.ogg' -o -name '*.mp3' \))
if [ -n "$AUD" ]; then (cd "$B" && jar u0f app.unsigned.apk $AUD); fi
python -I -c "import sys,zipfile;z=zipfile.ZipFile(sys.argv[1]);bad=[i.filename for i in z.infolist() if i.filename.endswith(('.ogg','.mp3')) and i.compress_type!=0];print('Âm thanh STORED: OK' if not bad else 'LỖI: âm thanh bị nén: %d file'%len(bad));sys.exit(1 if bad else 0)" "$B/app.unsigned.apk"

echo "[6/7] zipalign"
"$SDK/zipalign.exe" -p -f 4 "$B/app.unsigned.apk" "$B/app.aligned.apk"

echo "[7/7] apksigner"
. <(tr -d '\r' < "$KSDIR/keystore.properties" | sed 's/^/KS_/')
OUT="$DIST/VuongQuocSoHoc-v$VN.apk"
java -jar "$SDK/lib/apksigner.jar" sign --ks "$KSDIR/$KS_storeFile" --ks-key-alias "$KS_keyAlias" \
  --ks-pass "pass:$KS_storePassword" --key-pass "pass:$KS_keyPassword" --out "$OUT" "$B/app.aligned.apk"
java -jar "$SDK/lib/apksigner.jar" verify --verbose "$OUT" | head -6
rm -f "$OUT.idsig"
ls -la "$OUT"
echo "Nhạc: không đóng gói (render lúc chạy, cache IndexedDB). Giọng đọc: $(ls "$B"/assets/web/assets/voice/*.mp3 2>/dev/null | wc -l) file .mp3"
