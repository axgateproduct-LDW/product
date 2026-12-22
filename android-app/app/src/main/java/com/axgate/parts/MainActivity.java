package com.axgate.parts;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    static final String APP_URL = "https://axgateproduct-ldw.github.io/product/";
    static final int PICK = 1, PERM = 2;
    WebView web;
    ValueCallback<Uri[]> fileCb;
    String pName, pB64, pMime;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(17, 17, 17));
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " PartsInventoryApp/1.0");
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url.startsWith(APP_URL)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { }
                return true;
            }
            @Override
            public void onReceivedError(WebView v, int code, String desc, String failing) {
                if (failing != null && failing.startsWith(APP_URL)) v.loadDataWithBaseURL(null, errorPage(desc), "text/html", "utf-8", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try { startActivityForResult(Intent.createChooser(i, "백업 파일 선택"), PICK); }
                catch (Exception e) { fileCb = null; return false; }
                return true;
            }
        });
        if (state != null) web.restoreState(state); else web.loadUrl(APP_URL);
    }

    String errorPage(String desc) {
        return "<!DOCTYPE html><html lang='ko'><meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<body style='font-family:sans-serif;padding:32px;border-top:10px solid #111'>"
            + "<h1 style='font-size:28px'>부품 재고 관리</h1><p>앱 화면을 불러오지 못했습니다. 인터넷 연결을 확인하세요.</p>"
            + "<p style='color:#777;font-size:13px'>" + (desc == null ? "" : desc.replace("<", "&lt;")) + "</p>"
            + "<a href='" + APP_URL + "' style='display:inline-block;background:#e4002b;color:#fff;padding:14px 22px;text-decoration:none;font-weight:700'>다시 시도</a></body></html>";
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == PICK && fileCb != null) {
            Uri[] r = (res == RESULT_OK && data != null && data.getData() != null) ? new Uri[]{data.getData()} : null;
            fileCb.onReceiveValue(r);
            fileCb = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        if (req == PERM && pName != null) {
            if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) write(pName, pB64, pMime);
            else toast("저장 권한이 없어 파일을 저장하지 못했습니다.");
            pName = pB64 = pMime = null;
        }
    }

    void write(String name, String b64, String mime) {
        try {
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues v = new ContentValues();
                v.put("_display_name", name);
                v.put("mime_type", mime);
                v.put("relative_path", "Download/");
                Uri u = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                OutputStream os = getContentResolver().openOutputStream(u);
                os.write(bytes); os.close();
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                dir.mkdirs();
                FileOutputStream os = new FileOutputStream(new File(dir, name));
                os.write(bytes); os.close();
            }
            toast("다운로드 폴더에 저장했습니다: " + name);
        } catch (Exception e) {
            toast("파일을 저장하지 못했습니다: " + e.getMessage());
        }
    }

    void toast(final String m) {
        runOnUiThread(new Runnable() { public void run() { Toast.makeText(MainActivity.this, m, Toast.LENGTH_LONG).show(); } });
    }

    class Bridge {
        @JavascriptInterface
        public void save(final String name, final String b64, final String mime) {
            runOnUiThread(new Runnable() {
                public void run() {
                    if (Build.VERSION.SDK_INT < 29 && checkSelfPermission("android.permission.WRITE_EXTERNAL_STORAGE") != PackageManager.PERMISSION_GRANTED) {
                        pName = name; pB64 = b64; pMime = mime;
                        requestPermissions(new String[]{"android.permission.WRITE_EXTERNAL_STORAGE"}, PERM);
                    } else write(name, b64, mime);
                }
            });
        }
    }
}
