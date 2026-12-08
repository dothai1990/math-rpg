# Sinh icon launcher = nhân vật Mèo Mặt Nạ (hero 'meo') của game, vẽ kiểu bút sáp, trên nền kem-vàng ấm -> res/mipmap-*
# Chạy: python -I -X utf8 tools\make_icons.py        (cần Pillow + Microsoft Edge; đổi đường dẫn Edge bằng biến môi trường EDGE)
# Bước 1: Edge headless mở tools/meo_icon.html  -> render-worker.js của game vẽ hero 'meo' 1024 px, nền trong suốt, PNG base64 trong DOM.
# Bước 2: Pillow cắt sát hình mèo, đặt lên nền ấm và thu nhỏ ra mọi kích thước:
#   ic_launcher.png            48dp x mật độ  (icon cũ, API < 26: hình vuông bo góc + mèo cao ~84%)
#   ic_launcher_foreground.png 108dp x mật độ (adaptive icon: nền trong suốt, mèo cao ~57% = nằm gọn trong vòng tròn an toàn của mọi mặt nạ adaptive)
# Màu nền adaptive (res/values/colors.xml: icon_bg) phải trùng BG bên dưới.
import base64, os, re, shutil, subprocess, sys, tempfile
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, '..', 'res')
BG = (255, 226, 154, 255)   # #FFE29A  nền kem-vàng ấm, làm nổi mèo cam + mặt nạ xanh
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
EDGES = [os.environ.get('EDGE', ''), r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe', r'C:\Program Files\Microsoft\Edge\Application\msedge.exe']


def render_meo():
    edge = next((e for e in EDGES if e and os.path.exists(e)), None)
    if not edge:
        sys.exit('Không tìm thấy msedge.exe (đặt biến môi trường EDGE)')
    ud = tempfile.mkdtemp(prefix='meo_ud_')
    try:
        page = 'file:///' + os.path.join(HERE, 'meo_icon.html').replace('\\', '/') 
        out = subprocess.run([edge, '--headless', '--disable-gpu', '--user-data-dir=' + ud, '--virtual-time-budget=6000', '--dump-dom', page],
                             capture_output=True, timeout=120).stdout.decode('utf-8', 'replace')
    finally:
        shutil.rmtree(ud, ignore_errors=True)
    m = re.findall(r'<pre id="out">PNG:([A-Za-z0-9+/=]+)</pre>', out)
    if not m:
        sys.exit('Edge không trả về PNG (tăng --virtual-time-budget?)')
    png = os.path.join(tempfile.gettempdir(), 'meo_raw.png')
    open(png, 'wb').write(base64.b64decode(m[-1]))
    im = Image.open(png).convert('RGBA')
    return im.crop(im.getchannel('A').getbbox())            # cắt sát hình (kể cả bóng dưới chân)


def fit(cat, size, frac, bg=None):
    """Đặt mèo (cao frac * size) ở giữa ô size x size, trên nền bg (None = trong suốt)."""
    h = int(size * frac)
    w = max(1, round(cat.width * h / cat.height))
    s = cat.resize((w, h), Image.LANCZOS)
    im = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    im.alpha_composite(s, ((size - w) // 2, (size - h) // 2))
    if bg is None:
        return im
    base = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    ImageDraw.Draw(base).rounded_rectangle((0, 0, size - 1, size - 1), radius=int(size * 0.22), fill=bg)
    base.alpha_composite(im)
    return base


cat = render_meo()
for name, k in DENS.items():
    out = os.path.join(RES, 'mipmap-' + name)
    os.makedirs(out, exist_ok=True)
    fit(cat, int(108 * k), 0.57).save(os.path.join(out, 'ic_launcher_foreground.png'))
    fit(cat, int(48 * k), 0.84, BG).save(os.path.join(out, 'ic_launcher.png'))
fit(cat, 512, 0.84, BG).save(os.path.join(HERE, 'ic_launcher_512_preview.png'))
print('ok')
