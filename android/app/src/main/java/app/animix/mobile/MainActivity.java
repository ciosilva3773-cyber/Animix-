package app.animix.mobile;

import android.app.Dialog;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.provider.Settings;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.app.DownloadManager;
import android.content.Context;
import android.os.Environment;
import android.webkit.URLUtil;
import android.widget.Toast;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.WebViewListener;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private volatile float safeTopCss = 0f;
    private volatile float safeBottomCss = 0f;
    private volatile float safeLeftCss = 0f;
    private volatile float safeRightCss = 0f;
    private volatile int safeTopPx = 0;
    private volatile boolean isLandscapeMode = false;

    private Dialog authPopupDialog = null;
    private WebView authPopupWebView = null;

    private volatile File pendingApkFile = null;
    private volatile boolean apkDownloadInProgress = false;
    private volatile boolean waitingForInstallPermission = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        setTheme(R.style.AppTheme_NoActionBar);
        super.onCreate(savedInstanceState);

        configureSystemBars(false);
        setupWindowInsetsListener();

        if (this.bridge != null && this.bridge.getWebView() != null) {
            configureWebView(this.bridge.getWebView());
            this.bridge.addWebViewListener(
                new WebViewListener() {
                    @Override
                    public void onPageLoaded(WebView webView) {
                        pushInsetsToWebView();
                    }
                }
            );
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (waitingForInstallPermission && pendingApkFile != null && pendingApkFile.exists()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getPackageManager().canRequestPackageInstalls()) {
                waitingForInstallPermission = false;
                File fileToInstall = pendingApkFile;
                pendingApkFile = null;
                launchApkInstaller(fileToInstall);
            }
        }
    }

    @Override
    public void onDestroy() {
        dismissAuthPopup();
        super.onDestroy();
    }

    private void configureSystemBars(boolean landscapeImmersive) {
        Window window = getWindow();
        if (window == null) return;

        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.parseColor("#090909"));

        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            if (landscapeImmersive) {
                controller.hide(WindowInsetsCompat.Type.systemBars());
            } else {
                controller.show(WindowInsetsCompat.Type.systemBars());
            }
        }
    }

    private void setupWindowInsetsListener() {
        Window window = getWindow();
        if (window == null) return;
        View decor = window.getDecorView();
        ViewCompat.setOnApplyWindowInsetsListener(decor, (view, windowInsets) -> {
            Insets sys = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            Insets cutout = windowInsets.getInsets(WindowInsetsCompat.Type.displayCutout());
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());

            float density = getResources().getDisplayMetrics().density;
            if (density <= 0f) density = 1f;

            if (isLandscapeMode) {
                safeTopCss = cutout.top / density;
                safeBottomCss = cutout.bottom / density;
                safeLeftCss = cutout.left / density;
                safeRightCss = cutout.right / density;
            } else {
                safeTopPx = sys.top;
                safeTopCss = sys.top / density;
                safeBottomCss = Math.max(sys.bottom, ime.bottom) / density;
                safeLeftCss = sys.left / density;
                safeRightCss = sys.right / density;
            }

            pushInsetsToWebView();
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(decor);
    }

    private void pushInsetsToWebView() {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        final WebView webView = this.bridge.getWebView();
        final String js = String.format(
            Locale.US,
            "(function(){var r=document.documentElement.style;" +
            "r.setProperty('--animix-safe-top','%.2fpx');" +
            "r.setProperty('--animix-safe-bottom','%.2fpx');" +
            "r.setProperty('--animix-safe-left','%.2fpx');" +
            "r.setProperty('--animix-safe-right','%.2fpx');" +
            "window.dispatchEvent(new CustomEvent('animix-insets'));})();",
            safeTopCss,
            safeBottomCss,
            safeLeftCss,
            safeRightCss
        );
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private String cleanUserAgent(String rawUa) {
        if (rawUa == null) return null;
        return rawUa
            .replace("; wv)", ")")
            .replace("; wv", "")
            .replaceAll("Version/\\d+\\.\\d+\\s*", "");
    }

    private void configureWebView(WebView webView) {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        String ua = cleanUserAgent(settings.getUserAgentString());
        if (ua != null) {
            settings.setUserAgentString(ua);
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHapticFeedbackEnabled(false);
        webView.setLongClickable(false);
        webView.setOnLongClickListener(v -> {
            WebView.HitTestResult hit = webView.getHitTestResult();
            return hit == null || hit.getType() != WebView.HitTestResult.EDIT_TEXT_TYPE;
        });
        webView.addJavascriptInterface(new AnimixNativeBridge(), "AnimixNative");

        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            String guessed = URLUtil.guessFileName(url, contentDisposition, mimetype);
            downloadFileWithManager(url, guessed, guessed, mimetype);
        });

        webView.setWebChromeClient(
            new BridgeWebChromeClient(this.bridge) {
                @Override
                public boolean onCreateWindow(
                    WebView view,
                    boolean isDialog,
                    boolean isUserGesture,
                    Message resultMsg
                ) {
                    if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                        return false;
                    }

                    WebView.HitTestResult hit = view.getHitTestResult();
                    if (
                        hit != null &&
                        (hit.getType() == WebView.HitTestResult.SRC_ANCHOR_TYPE ||
                            hit.getType() == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE)
                    ) {
                        String tappedUrl = hit.getExtra();
                        if (tappedUrl != null && !isInAppAuthUrl(tappedUrl)) {
                            openExternalUrl(tappedUrl);
                            return false;
                        }
                    }

                    openAuthPopupWindow((WebView.WebViewTransport) resultMsg.obj, resultMsg);
                    return true;
                }

                @Override
                public void onCloseWindow(WebView window) {
                    dismissAuthPopup();
                }
            }
        );
    }

    private boolean isInAppAuthUrl(String url) {
        String lower = url.toLowerCase(Locale.US);
        return (
            lower.contains("firebaseapp.com") ||
            lower.contains("accounts.google.com") ||
            lower.contains("google.com") ||
            lower.contains("gstatic.com") ||
            lower.contains("web.app") ||
            lower.startsWith("https://localhost") ||
            lower.startsWith("http://localhost") ||
            lower.startsWith("about:blank")
        );
    }

    private void openExternalUrl(String url) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    private void openAuthPopupWindow(WebView.WebViewTransport transport, Message resultMsg) {
        dismissAuthPopup();

        Dialog dialog = new Dialog(this, R.style.AuthDialogTheme);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#090909"));
        root.setLayoutParams(
            new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );

        float density = getResources().getDisplayMetrics().density;
        if (density <= 0f) density = 1f;

        // Barra superior limpa e moderna de autenticação
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setLayoutParams(
            new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        );
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setBackgroundColor(Color.parseColor("#121214"));
        int padH = Math.round(16 * density);
        int padV = Math.round(10 * density);
        int topInset = Math.max(safeTopPx, Math.round(16 * density));
        header.setPadding(padH, topInset + padV, padH, padV);

        TextView titleView = new TextView(this);
        titleView.setText("Entrar com o Google");
        titleView.setSingleLine(true);
        titleView.setTextColor(Color.parseColor("#F5F5F7"));
        titleView.setTextSize(15f);
        titleView.setTypeface(null, android.graphics.Typeface.BOLD);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
            0,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            1f
        );
        titleView.setLayoutParams(titleParams);

        TextView closeBtn = new TextView(this);
        closeBtn.setText("✕ Cancelar");
        closeBtn.setTextColor(Color.parseColor("#FF4D5A"));
        closeBtn.setTextSize(14f);
        closeBtn.setTypeface(null, android.graphics.Typeface.BOLD);
        closeBtn.setPadding(Math.round(10 * density), Math.round(6 * density), Math.round(4 * density), Math.round(6 * density));
        closeBtn.setOnClickListener(v -> dismissAuthPopup());

        header.addView(titleView);
        header.addView(closeBtn);

        View divider = new View(this);
        divider.setBackgroundColor(Color.parseColor("#26262B"));
        divider.setLayoutParams(
            new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                Math.max(1, Math.round(1 * density))
            )
        );

        WebView popupWebView = new WebView(this);
        popupWebView.setBackgroundColor(Color.parseColor("#090909"));
        FrameLayout webHolder = new FrameLayout(this);
        webHolder.setBackgroundColor(Color.parseColor("#090909"));
        webHolder.setLayoutParams(
            new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
            )
        );
        webHolder.addView(
            popupWebView,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );

        WebSettings ps = popupWebView.getSettings();
        ps.setJavaScriptEnabled(true);
        ps.setDomStorageEnabled(true);
        ps.setDatabaseEnabled(true);
        ps.setSupportMultipleWindows(true);
        ps.setJavaScriptCanOpenWindowsAutomatically(true);
        ps.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        ps.setUserAgentString("Mozilla/5.0 (Linux; Android 15; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36");

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(popupWebView, true);

        popupWebView.setWebViewClient(
            new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri uri = request.getUrl();
                    if (uri == null) return false;
                    String scheme = uri.getScheme();
                    if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
                        return false;
                    }
                    openExternalUrl(uri.toString());
                    return true;
                }
            }
        );

        popupWebView.setWebChromeClient(
            new WebChromeClient() {
                @Override
                public void onCloseWindow(WebView window) {
                    dismissAuthPopup();
                }
            }
        );

        root.addView(header);
        root.addView(divider);
        root.addView(webHolder);
        dialog.setContentView(root);

        dialog.setOnKeyListener((dlg, keyCode, event) -> {
            if (keyCode == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP) {
                if (popupWebView.canGoBack()) {
                    popupWebView.goBack();
                } else {
                    dismissAuthPopup();
                }
                return true;
            }
            return false;
        });

        dialog.setOnDismissListener(dlg -> {
            CookieManager.getInstance().flush();
            if (authPopupWebView == popupWebView) {
                popupWebView.stopLoading();
                popupWebView.destroy();
                authPopupWebView = null;
            }
            if (authPopupDialog == dialog) {
                authPopupDialog = null;
            }
        });

        authPopupDialog = dialog;
        authPopupWebView = popupWebView;

        Window w = dialog.getWindow();
        if (w != null) {
            w.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
            w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.parseColor("#090909")));
            w.setStatusBarColor(Color.parseColor("#121214"));
            w.setNavigationBarColor(Color.parseColor("#090909"));
            WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
            if (c != null) {
                c.setAppearanceLightStatusBars(false);
                c.setAppearanceLightNavigationBars(false);
            }
        }
        dialog.show();
        if (dialog.getWindow() != null) {
            dialog.getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        }
        transport.setWebView(popupWebView);
        resultMsg.sendToTarget();
    }

    private void dismissAuthPopup() {
        runOnUiThread(() -> {
            if (authPopupDialog != null && authPopupDialog.isShowing()) {
                try {
                    authPopupDialog.dismiss();
                } catch (Exception ignored) {
                }
            }
            authPopupDialog = null;
        });
    }

    private final class AnimixNativeBridge {

        @JavascriptInterface
        public boolean isNativeApp() {
            return true;
        }

        @JavascriptInterface
        public String getSafeAreaInsetsJson() {
            return String.format(
                Locale.US,
                "{\"top\":%.2f,\"bottom\":%.2f,\"left\":%.2f,\"right\":%.2f}",
                safeTopCss,
                safeBottomCss,
                safeLeftCss,
                safeRightCss
            );
        }

        @JavascriptInterface
        public void setLandscapeMode(final boolean landscape) {
            runOnUiThread(() -> {
                isLandscapeMode = landscape;
                if (landscape) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    configureSystemBars(true);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
                    configureSystemBars(false);
                }
                Window window = getWindow();
                if (window != null) {
                    ViewCompat.requestApplyInsets(window.getDecorView());
                }
                pushInsetsToWebView();
            });
        }

        @JavascriptInterface
        public boolean downloadMedia(final String fileUrl, final String filename, final String title, final String mimeType) {
            return downloadFileWithManager(fileUrl, filename, title, mimeType);
        }

        @JavascriptInterface
        public void downloadAndInstallApk(final String fileUrl) {
            if (fileUrl == null || (!fileUrl.startsWith("https://") && !fileUrl.startsWith("http://"))) {
                emitUpdateStatus("error", 0, "Link de download do APK inválido.");
                return;
            }
            if (apkDownloadInProgress) {
                return;
            }
            apkDownloadInProgress = true;
            emitUpdateStatus("downloading", 0, "Conectando ao GitHub Releases...");

            new Thread(() -> {
                HttpURLConnection conn = null;
                try {
                    String currentUrl = fileUrl;
                    int redirects = 0;
                    int code = -1;

                    while (redirects < 6) {
                        URL url = new URL(currentUrl);
                        conn = (HttpURLConnection) url.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(20000);
                        conn.setReadTimeout(60000);
                        conn.setRequestProperty("User-Agent", "Animix-Updater/1.0");
                        conn.setRequestProperty("Accept", "application/octet-stream,*/*");
                        conn.connect();
                        code = conn.getResponseCode();

                        if (
                            code == HttpURLConnection.HTTP_MOVED_PERM ||
                            code == HttpURLConnection.HTTP_MOVED_TEMP ||
                            code == HttpURLConnection.HTTP_SEE_OTHER ||
                            code == 307 ||
                            code == 308
                        ) {
                            String location = conn.getHeaderField("Location");
                            conn.disconnect();
                            conn = null;
                            if (location == null || location.isEmpty()) {
                                throw new Exception("Redirecionamento inválido do servidor.");
                            }
                            URL nextUrl = new URL(url, location);
                            currentUrl = nextUrl.toString();
                            redirects++;
                            continue;
                        }
                        break;
                    }

                    if (code != HttpURLConnection.HTTP_OK || conn == null) {
                        throw new Exception("Servidor retornou HTTP " + code + " ao baixar o APK.");
                    }

                    long totalBytes = conn.getContentLengthLong();
                    File baseDir = getExternalCacheDir();
                    if (baseDir == null) {
                        baseDir = getCacheDir();
                    }
                    File file = new File(baseDir, "Animix-Update.apk");
                    if (file.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        file.delete();
                    }

                    try (InputStream in = conn.getInputStream();
                         FileOutputStream out = new FileOutputStream(file)) {
                        byte[] buffer = new byte[16384];
                        long downloaded = 0;
                        int lastPercent = -1;
                        long lastEmitMs = 0;
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            out.write(buffer, 0, read);
                            downloaded += read;
                            long now = System.currentTimeMillis();
                            if (totalBytes > 0) {
                                int percent = (int) Math.min(100, (downloaded * 100L) / totalBytes);
                                if (percent != lastPercent && (percent == 100 || now - lastEmitMs > 180)) {
                                    lastPercent = percent;
                                    lastEmitMs = now;
                                    emitUpdateStatus("downloading", percent, "Baixando atualização... " + percent + "%");
                                }
                            } else if (now - lastEmitMs > 350) {
                                lastEmitMs = now;
                                float mb = downloaded / (1024f * 1024f);
                                emitUpdateStatus("downloading", -1, String.format(Locale.US, "Baixando atualização... %.1f MB", mb));
                            }
                        }
                        out.flush();
                    }

                    if (!file.exists() || file.length() < 1024) {
                        throw new Exception("Arquivo APK baixado está vazio ou incompleto.");
                    }

                    apkDownloadInProgress = false;
                    launchApkInstaller(file);
                } catch (Exception e) {
                    apkDownloadInProgress = false;
                    String msg = e.getMessage() != null && !e.getMessage().isEmpty()
                        ? e.getMessage()
                        : "Falha ao baixar o APK.";
                    emitUpdateStatus("error", 0, msg);
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                }
            }).start();
        }
    }

    private void emitUpdateStatus(final String status, final int progress, final String message) {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        final WebView webView = this.bridge.getWebView();
        final String js =
            "(function(){window.dispatchEvent(new CustomEvent('animix-update-status',{detail:{status:" +
            JSONObject.quote(status) +
            ",progress:" +
            progress +
            ",message:" +
            JSONObject.quote(message != null ? message : "") +
            "}}));})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void launchApkInstaller(final File file) {
        runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                pendingApkFile = file;
                waitingForInstallPermission = true;
                emitUpdateStatus(
                    "permission_required",
                    100,
                    "Permita que o Animix instale apps desconhecidos. A instalação continuará ao voltar."
                );
                try {
                    Intent permIntent = new Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName())
                    );
                    permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(permIntent);
                } catch (Exception e) {
                    emitUpdateStatus(
                        "error",
                        0,
                        "Ative a permissão 'Instalar apps desconhecidos' nas configurações do Android."
                    );
                }
                return;
            }

            try {
                Uri apkUri = androidx.core.content.FileProvider.getUriForFile(
                    MainActivity.this,
                    getPackageName() + ".fileprovider",
                    file
                );
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                emitUpdateStatus("ready", 100, "Instalador aberto. Confirme a atualização no Android.");
                startActivity(intent);
            } catch (Exception e) {
                String msg = e.getMessage() != null ? e.getMessage() : "Não foi possível abrir o instalador.";
                emitUpdateStatus("error", 0, msg);
            }
        });
    }

    public boolean downloadFileWithManager(
        final String rawUrl,
        final String filename,
        final String title,
        final String mimeType
    ) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            return false;
        }
        final String fileUrl = rawUrl.trim();
        runOnUiThread(() -> {
            try {
                if (fileUrl.startsWith("magnet:") || fileUrl.startsWith("intent:")) {
                    openExternalUrl(fileUrl);
                    Toast.makeText(this, "Abrindo no gerenciador de torrents...", Toast.LENGTH_SHORT).show();
                    return;
                }

                Uri uri = Uri.parse(fileUrl);
                String cleanName = filename != null && !filename.trim().isEmpty()
                    ? filename.trim().replaceAll("[\\\\/:*?\"<>|]", "_")
                    : URLUtil.guessFileName(fileUrl, null, mimeType);

                if (!cleanName.contains(".")) {
                    cleanName += ".mp4";
                }

                DownloadManager.Request request = new DownloadManager.Request(uri);
                request.setTitle(title != null && !title.trim().isEmpty() ? title.trim() : cleanName);
                request.setDescription("Baixando no Animix...");
                request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, cleanName);
                request.setAllowedOverMetered(true);
                request.setAllowedOverRoaming(true);

                if (mimeType != null && !mimeType.trim().isEmpty()) {
                    request.setMimeType(mimeType.trim());
                } else if (cleanName.endsWith(".mp4")) {
                    request.setMimeType("video/mp4");
                } else if (cleanName.endsWith(".mkv")) {
                    request.setMimeType("video/x-matroska");
                }

                DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
                if (dm != null) {
                    dm.enqueue(request);
                    Toast.makeText(this, "Download iniciado: " + cleanName, Toast.LENGTH_LONG).show();
                } else {
                    openExternalUrl(fileUrl);
                }
            } catch (Exception e) {
                try {
                    openExternalUrl(fileUrl);
                } catch (Exception ignored) {
                }
            }
        });
        return true;
    }
}
