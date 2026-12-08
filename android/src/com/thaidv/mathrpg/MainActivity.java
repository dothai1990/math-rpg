package com.thaidv.mathrpg;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Vỏ WebView tối giản cho game "Vương Quốc Số Học": web/ nằm trong assets, trang nạp bằng file:///android_asset/web/index.html.
 * Game vẽ bằng Web Worker (Blob URL) + OffscreenCanvas nên chạy nguyên trạng trong Android System WebView (Chromium).
 */
public class MainActivity extends Activity {
    private WebView web;
    private boolean exitDialogOpen = false;
    /** Số lần tiến trình render của WebView bị hệ thống giết (thiếu RAM). Static: sống qua recreate(). Trang hiện nó trong ô chẩn đoán. */
    private static int rendererGone = 0;
    private static long lastGoneAt = 0;   // sau 2 phút chạy ổn định thì đếm lại từ 0

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);   // không tắt màn hình khi đang chơi
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#3A2760"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                 // localStorage giữ save: mathrpg.save.v1 / session.v1 / seen.v1
        s.setAllowFileAccess(true);                   // file:///android_asset
        // AllowFileAccessFromFileURLs: bật cho bản cũ đọc (XHR) nhạc assets/music/*.ogg (APK hiện không đóng gói nhạc, music.js render + cache IndexedDB). App không có quyền INTERNET.
        // KHÔNG bật AllowUniversalAccessFromFileURLs.
        s.setAllowFileAccessFromFileURLs(true);
        s.setMediaPlaybackRequiresUserGesture(false); // âm thanh WebAudio (AudioContext) phát được ngay
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        // Đánh dấu cho trang biết đang chạy trong APK: game dùng chế độ vẽ "bitmap" (worker gửi ImageBitmap) thay cho transferControlToOffscreen.
        s.setUserAgentString(s.getUserAgentString() + " MathRPG-Android/1.14");
        // chrome://inspect qua cáp USB chỉ bật khi bản build có cờ debuggable (build.sh: DEBUGGABLE=1); bản phát hành thường thì tắt.
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setWebViewClient(new WebViewClient() {
            // Tiến trình render bị giết (thường do thiếu bộ nhớ): không để app sập; mở lại trang kèm ?rgone=N để ô chẩn đoán báo.
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                if (Build.VERSION.SDK_INT < 26) return false;
                if (v != web) return true;   // view cũ đã được xử lý
                long now = System.currentTimeMillis();
                if (lastGoneAt > 0 && now - lastGoneAt > 120000) rendererGone = 0;
                lastGoneAt = now;
                rendererGone++;
                if (v.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) v.getParent()).removeView(v);
                v.destroy();
                web = null;
                if (rendererGone > 3) { finish(); return true; }
                recreate();
                return true;
            }
        });
        setContentView(web);
        applyImmersive();
        if (state != null && rendererGone == 0) web.restoreState(state);
        else web.loadUrl("file:///android_asset/web/index.html" + (rendererGone > 0 ? "?rgone=" + rendererGone : ""));
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    private void applyImmersive() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            | View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersive();
    }

    /**
     * Game không có hook "back" riêng, nên dùng bàn phím ảo của game:
     *  - đang xem truyện mở đầu (.intro-ui): gửi phím Escape (bỏ qua truyện), không thoát;
     *  - đang có hộp thoại (#modals): gửi phím Escape (game tự đóng hộp thoại), không thoát;
     *  - đang đánh trận (#battle hiện): bỏ qua để bé không lỡ tay thoát giữa trận;
     *  - đang ở bản đồ (HUD hiện): bấm nút ⏸ để mở menu tạm dừng;
     *  - còn lại (màn tiêu đề/chọn nhân vật/chọn màn): hỏi xác nhận rồi thoát (tiến trình đã tự lưu).
     */
    private static final String BACK_JS =
        "(function(){try{"
        + "if(location.pathname.indexOf('attack-preview')>=0){location.href='index.html';return 'handled';}"   // trang xem thử đòn đánh: BACK = về game
        + "if(document.querySelector('.intro-ui')){window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));return 'handled';}"
        + "var m=document.getElementById('modals');"
        + "if(m&&m.children.length){window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));return 'handled';}"
        + "var b=document.getElementById('battle');"
        + "if(b&&!b.classList.contains('hidden'))return 'handled';"
        + "var h=document.getElementById('hud');"
        + "if(h&&!h.classList.contains('hidden')){var x=document.getElementById('hud-menu');if(x){x.click();return 'handled';}}"
        + "return 'exit';}catch(e){return 'exit';}})()";

    @Override
    public void onBackPressed() {
        if (web == null) { confirmExit(); return; }
        web.evaluateJavascript(BACK_JS, new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) {
                if (v != null && v.contains("handled")) return;
                confirmExit();
            }
        });
    }

    private void confirmExit() {
        if (exitDialogOpen || isFinishing()) return;
        exitDialogOpen = true;
        new AlertDialog.Builder(this)
            .setMessage("Thoát game?")
            .setPositiveButton("Thoát", new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface d, int w) { finish(); }
            })
            .setNegativeButton("Ở lại", null)
            .setOnDismissListener(new DialogInterface.OnDismissListener() {
                @Override public void onDismiss(DialogInterface d) { exitDialogOpen = false; applyImmersive(); }
            })
            .show();
    }

    @Override protected void onPause() { if (web != null) web.onPause(); super.onPause(); }
    @Override protected void onResume() { super.onResume(); if (web != null) web.onResume(); }
    @Override protected void onDestroy() { if (web != null) { web.destroy(); web = null; } super.onDestroy(); }
}
