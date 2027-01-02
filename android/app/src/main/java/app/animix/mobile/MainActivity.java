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
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.Manifest;
import android.content.pm.PackageManager;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.WebViewListener;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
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
    private volatile String pendingOAuthCallbackUrl = null;
    private volatile String pendingNotificationPayload = null;

    private static final int REQ_STORAGE_PERMISSION = 4201;
    private static final int REQ_NOTIFICATION_PERMISSION = 4202;
    private static final String ANIMIX_NOTIFY_CHANNEL_ID = "animix_alerts";
    private static final String EXTRA_ANIMIX_NOTIFY_PAYLOAD = "animix_notify_payload";
    private final ExecutorService downloadExecutor = Executors.newFixedThreadPool(2);
    private final ConcurrentHashMap<String, AtomicBoolean> downloadPauseFlags = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicBoolean> downloadCancelFlags = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, File> downloadActiveFiles = new ConcurrentHashMap<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        setTheme(R.style.AppTheme_NoActionBar);
        super.onCreate(savedInstanceState);

        configureSystemBars(false);
        setupWindowInsetsListener();
        createAnimixNotificationChannel();
        handleOAuthDeepLinkIntent(getIntent());
        handleNotificationIntent(getIntent());

        if (this.bridge != null && this.bridge.getWebView() != null) {
            configureWebView(this.bridge.getWebView());
            this.bridge.addWebViewListener(
                new WebViewListener() {
                    @Override
                    public void onPageLoaded(WebView webView) {
                        pushInsetsToWebView();
                        dispatchPendingOAuthCallback();
                        dispatchPendingNotificationTap();
                    }
                }
            );
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleOAuthDeepLinkIntent(intent);
        handleNotificationIntent(intent);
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
        for (AtomicBoolean flag : downloadPauseFlags.values()) {
            flag.set(true);
        }
        downloadExecutor.shutdownNow();
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_STORAGE_PERMISSION) {
            boolean granted = hasStoragePermissionInternal();
            emitStoragePermissionEvent(granted);
        } else if (requestCode == REQ_NOTIFICATION_PERMISSION) {
            boolean granted = hasNotificationPermissionInternal();
            emitNotificationPermissionEvent(granted);
        }
    }

    private String[] getRequiredStoragePermissions() {
        if (Build.VERSION.SDK_INT >= 33) {
            return new String[] { Manifest.permission.READ_MEDIA_VIDEO };
        }
        if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.P) {
            return new String[] {
                Manifest.permission.READ_EXTERNAL_STORAGE,
                Manifest.permission.WRITE_EXTERNAL_STORAGE
            };
        }
        return new String[] { Manifest.permission.READ_EXTERNAL_STORAGE };
    }

    private boolean hasStoragePermissionInternal() {
        String[] perms = getRequiredStoragePermissions();
        for (String perm : perms) {
            if (ContextCompat.checkSelfPermission(this, perm) != PackageManager.PERMISSION_GRANTED) {
                return false;
            }
        }
        return true;
    }

    private void emitStoragePermissionEvent(final boolean granted) {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        final WebView webView = this.bridge.getWebView();
        final String js =
            "(function(){window.dispatchEvent(new CustomEvent('animix-storage-permission',{detail:{granted:" +
            granted +
            "}}));})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private File getOrCreateAnimixDownloadsDir() {
        try {
            File appExtDir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (appExtDir != null) {
                File animixAppDir = new File(appExtDir, "Animix");
                if (animixAppDir.exists() || animixAppDir.mkdirs()) {
                    return animixAppDir;
                }
            }
        } catch (Exception ignored) {
        }
        try {
            File publicDownloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            if (publicDownloads != null) {
                File animixDir = new File(publicDownloads, "Animix");
                if (animixDir.exists() || animixDir.mkdirs()) {
                    File probe = new File(animixDir, ".write_test");
                    try (FileOutputStream fos = new FileOutputStream(probe)) {
                        fos.write(1);
                    }
                    //noinspection ResultOfMethodCallIgnored
                    probe.delete();
                    return animixDir;
                }
            }
        } catch (Exception ignored) {
        }
        File fallback = new File(getFilesDir(), "AnimixDownloads");
        if (!fallback.exists()) {
            //noinspection ResultOfMethodCallIgnored
            fallback.mkdirs();
        }
        return fallback;
    }

    private String sanitizeDownloadFilename(String rawName, String mimeType) {
        String clean = (rawName != null && !rawName.trim().isEmpty())
            ? rawName.trim()
            : "animix_episode.mp4";
        clean = clean.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").replaceAll("\\s+", " ").trim();
        if (clean.startsWith(".")) {
            clean = "animix_" + clean.substring(1);
        }
        if (clean.length() > 140) {
            int dot = clean.lastIndexOf('.');
            String ext = dot > 0 && clean.length() - dot <= 6 ? clean.substring(dot) : ".mp4";
            clean = clean.substring(0, 130) + ext;
        }
        if (!clean.contains(".")) {
            if (mimeType != null && mimeType.contains("matroska")) {
                clean += ".mkv";
            } else if (mimeType != null && mimeType.contains("webm")) {
                clean += ".webm";
            } else {
                clean += ".mp4";
            }
        }
        return clean;
    }

    private boolean isPathInsideAnimixDir(File file) {
        try {
            String target = file.getCanonicalPath();
            File appDir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (appDir != null) {
                String base = new File(appDir, "Animix").getCanonicalPath();
                if (target.startsWith(base + File.separator)) return true;
            }
            File pubDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
            if (pubDir != null) {
                String base = new File(pubDir, "Animix").getCanonicalPath();
                if (target.startsWith(base + File.separator)) return true;
            }
            String internalBase = new File(getFilesDir(), "AnimixDownloads").getCanonicalPath();
            return target.startsWith(internalBase + File.separator);
        } catch (Exception ignored) {
            return false;
        }
    }

    private String buildLocalPlaybackUrl(File file) {
        if (file == null || !file.exists()) return "";
        String serverUrl = (this.bridge != null && this.bridge.getServerUrl() != null)
            ? this.bridge.getServerUrl()
            : "https://localhost";
        String absPath = file.getAbsolutePath();
        if (!absPath.startsWith("/")) {
            absPath = "/" + absPath;
        }
        return serverUrl + "/_capacitor_file_" + absPath;
    }

    private void emitInAppDownloadEvent(
        final String id,
        final String status,
        final int progress,
        final long downloadedBytes,
        final long totalBytes,
        final String localPath,
        final String playbackUrl,
        final String folderPath,
        final String error
    ) {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        final WebView webView = this.bridge.getWebView();
        final String js =
            "(function(){window.dispatchEvent(new CustomEvent('animix-download-progress',{detail:{" +
            "id:" + JSONObject.quote(id != null ? id : "") + "," +
            "status:" + JSONObject.quote(status != null ? status : "downloading") + "," +
            "progress:" + progress + "," +
            "downloadedBytes:" + downloadedBytes + "," +
            "totalBytes:" + totalBytes + "," +
            "localPath:" + JSONObject.quote(localPath != null ? localPath : "") + "," +
            "playbackUrl:" + JSONObject.quote(playbackUrl != null ? playbackUrl : "") + "," +
            "folderPath:" + JSONObject.quote(folderPath != null ? folderPath : "") + "," +
            "error:" + JSONObject.quote(error != null ? error : "") +
            "}}));})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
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

    private void handleOAuthDeepLinkIntent(Intent intent) {
        if (intent == null) return;
        Uri uri = intent.getData();
        if (uri == null) return;
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (!"animix".equalsIgnoreCase(scheme) || !"auth".equalsIgnoreCase(host)) {
            return;
        }
        pendingOAuthCallbackUrl = uri.toString();
        intent.setData(null);
        dispatchPendingOAuthCallback();
    }

    private void dispatchPendingOAuthCallback() {
        final String callbackUrl = pendingOAuthCallbackUrl;
        if (callbackUrl == null || callbackUrl.isEmpty()) return;
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        final WebView webView = this.bridge.getWebView();
        final String js =
            "(function(){window.dispatchEvent(new CustomEvent('animix-oauth-callback',{detail:{url:" +
            JSONObject.quote(callbackUrl) +
            "}}));})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void createAnimixNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        try {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager == null) return;
            NotificationChannel channel = new NotificationChannel(
                ANIMIX_NOTIFY_CHANNEL_ID,
                "Alertas Animix",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Novos episódios, calendário e atualizações do aplicativo.");
            channel.enableVibration(true);
            manager.createNotificationChannel(channel);
        } catch (Exception ignored) {
        }
    }

    private boolean hasNotificationPermissionInternal() {
        boolean channelEnabled = NotificationManagerCompat.from(this).areNotificationsEnabled();
        if (Build.VERSION.SDK_INT >= 33) {
            return (
                channelEnabled &&
                ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) ==
                    PackageManager.PERMISSION_GRANTED
            );
        }
        return channelEnabled;
    }

    private void emitNotificationPermissionEvent(final boolean granted) {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        final WebView webView = this.bridge.getWebView();
        final String js =
            "(function(){window.dispatchEvent(new CustomEvent('animix-notification-permission',{detail:{granted:" +
            granted +
            "}}));})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void handleNotificationIntent(Intent intent) {
        if (intent == null) return;
        String payload = intent.getStringExtra(EXTRA_ANIMIX_NOTIFY_PAYLOAD);
        if (payload == null || payload.trim().isEmpty()) return;
        pendingNotificationPayload = payload;
        intent.removeExtra(EXTRA_ANIMIX_NOTIFY_PAYLOAD);
        dispatchPendingNotificationTap();
    }

    private void dispatchPendingNotificationTap() {
        final String payload = pendingNotificationPayload;
        if (payload == null || payload.isEmpty()) return;
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        final WebView webView = this.bridge.getWebView();
        final String js =
            "(function(){window.dispatchEvent(new CustomEvent('animix-notification-tap',{detail:{payload:" +
            JSONObject.quote(payload) +
            "}}));})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private boolean isAllowedNativeOAuthHttpUrl(String rawUrl) {
        if (rawUrl == null) return false;
        return (
            rawUrl.equals("https://myanimelist.net/v1/oauth2/token") ||
            rawUrl.startsWith("https://api.myanimelist.net/v2/")
        );
    }

    private void emitNativeHttpResult(
        final String requestId,
        final boolean ok,
        final int status,
        final String body,
        final String error
    ) {
        if (this.bridge == null || this.bridge.getWebView() == null) return;
        final WebView webView = this.bridge.getWebView();
        final String js =
            "(function(){window.dispatchEvent(new CustomEvent('animix-native-http',{detail:{" +
            "requestId:" + JSONObject.quote(requestId != null ? requestId : "") + "," +
            "ok:" + ok + "," +
            "status:" + status + "," +
            "body:" + JSONObject.quote(body != null ? body : "") + "," +
            "error:" + JSONObject.quote(error != null ? error : "") +
            "}}));})();";
        webView.post(() -> webView.evaluateJavascript(js, null));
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
        public boolean openExternalBrowser(final String rawUrl) {
            if (rawUrl == null) return false;
            String clean = rawUrl.trim();
            if (!clean.startsWith("https://") && !clean.startsWith("http://")) {
                return false;
            }
            runOnUiThread(() -> openExternalUrl(clean));
            return true;
        }

        @JavascriptInterface
        public boolean openCastSettings() {
            runOnUiThread(() -> {
                try {
                    Intent castIntent = new Intent(Settings.ACTION_CAST_SETTINGS);
                    castIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(castIntent);
                } catch (Exception e) {
                    try {
                        Intent fallback = new Intent(Settings.ACTION_DISPLAY_SETTINGS);
                        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(fallback);
                    } catch (Exception ignored) {
                        Toast.makeText(
                            MainActivity.this,
                            "Abra as configurações de Transmissão do seu celular.",
                            Toast.LENGTH_SHORT
                        ).show();
                    }
                }
            });
            return true;
        }

        @JavascriptInterface
        public boolean castMediaIntent(final String rawUrl, final String title, final String mimeType) {
            if (rawUrl == null) return false;
            final String clean = rawUrl.trim();
            if (!clean.startsWith("https://") && !clean.startsWith("http://")) {
                return false;
            }
            final String resolvedMime = (mimeType != null && !mimeType.trim().isEmpty())
                ? mimeType.trim()
                : "video/*";
            runOnUiThread(() -> {
                try {
                    Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                    viewIntent.setDataAndType(Uri.parse(clean), resolvedMime);
                    if (title != null && !title.trim().isEmpty()) {
                        viewIntent.putExtra("title", title.trim());
                        viewIntent.putExtra(Intent.EXTRA_TITLE, title.trim());
                    }
                    Intent chooser = Intent.createChooser(viewIntent, "Transmitir vídeo com...");
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(chooser);
                } catch (Exception e) {
                    openExternalUrl(clean);
                }
            });
            return true;
        }

        @JavascriptInterface
        public String consumePendingOAuthCallback() {
            String url = pendingOAuthCallbackUrl;
            pendingOAuthCallbackUrl = null;
            return url != null ? url : "";
        }

        @JavascriptInterface
        public boolean hasNotificationPermission() {
            return hasNotificationPermissionInternal();
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            if (hasNotificationPermissionInternal()) {
                emitNotificationPermissionEvent(true);
                return;
            }
            if (Build.VERSION.SDK_INT >= 33) {
                if (
                    ContextCompat.checkSelfPermission(
                        MainActivity.this,
                        Manifest.permission.POST_NOTIFICATIONS
                    ) != PackageManager.PERMISSION_GRANTED
                ) {
                    ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[] { Manifest.permission.POST_NOTIFICATIONS },
                        REQ_NOTIFICATION_PERMISSION
                    );
                    return;
                }
            }
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                } catch (Exception ignored) {
                    emitNotificationPermissionEvent(false);
                }
            });
        }

        @JavascriptInterface
        public boolean showSystemNotification(
            final String notifKey,
            final String title,
            final String body,
            final String payloadJson
        ) {
            if (!hasNotificationPermissionInternal()) {
                return false;
            }
            final String cleanTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Animix";
            final String cleanBody = body != null ? body.trim() : "";
            final String cleanKey = (notifKey != null && !notifKey.trim().isEmpty()) ? notifKey.trim() : cleanTitle;
            final int notifId = cleanKey.hashCode();

            try {
                createAnimixNotificationChannel();
                Intent tapIntent = new Intent(MainActivity.this, MainActivity.class);
                tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                if (payloadJson != null && !payloadJson.trim().isEmpty()) {
                    tapIntent.putExtra(EXTRA_ANIMIX_NOTIFY_PAYLOAD, payloadJson);
                }

                PendingIntent pendingIntent = PendingIntent.getActivity(
                    MainActivity.this,
                    notifId,
                    tapIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );

                int iconRes = getApplicationInfo().icon;
                if (iconRes == 0) {
                    iconRes = android.R.drawable.ic_dialog_info;
                }

                NotificationCompat.Builder builder = new NotificationCompat.Builder(
                    MainActivity.this,
                    ANIMIX_NOTIFY_CHANNEL_ID
                )
                    .setSmallIcon(iconRes)
                    .setContentTitle(cleanTitle)
                    .setContentText(cleanBody)
                    .setStyle(new NotificationCompat.BigTextStyle().bigText(cleanBody))
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setAutoCancel(true)
                    .setContentIntent(pendingIntent);

                NotificationManagerCompat.from(MainActivity.this).notify(notifId, builder.build());
                return true;
            } catch (SecurityException ignored) {
                return false;
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String consumePendingNotificationTap() {
            String payload = pendingNotificationPayload;
            pendingNotificationPayload = null;
            return payload != null ? payload : "";
        }

        @JavascriptInterface
        public boolean nativeOAuthHttpRequest(
            final String requestId,
            final String rawUrl,
            final String method,
            final String headersJson,
            final String body
        ) {
            if (requestId == null || requestId.trim().isEmpty() || !isAllowedNativeOAuthHttpUrl(rawUrl)) {
                emitNativeHttpResult(requestId, false, 403, "", "Endpoint não permitido.");
                return false;
            }
            final String cleanId = requestId.trim();
            final String upperMethod = method != null ? method.trim().toUpperCase(Locale.US) : "GET";
            final String cleanMethod =
                ("POST".equals(upperMethod) || "PUT".equals(upperMethod) || "PATCH".equals(upperMethod))
                    ? upperMethod
                    : "GET";

            downloadExecutor.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    URL url = new URL(rawUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod(cleanMethod);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(15000);
                    conn.setRequestProperty("User-Agent", "Animix-Android/1.0");

                    if (headersJson != null && !headersJson.trim().isEmpty()) {
                        JSONObject headers = new JSONObject(headersJson);
                        Iterator<String> keys = headers.keys();
                        while (keys.hasNext()) {
                            String k = keys.next();
                            String v = headers.optString(k, "");
                            if (!k.isEmpty() && !v.isEmpty()) {
                                conn.setRequestProperty(k, v);
                            }
                        }
                    }

                    if (
                        ("POST".equals(cleanMethod) || "PUT".equals(cleanMethod) || "PATCH".equals(cleanMethod)) &&
                        body != null
                    ) {
                        conn.setDoOutput(true);
                        byte[] payload = body.getBytes(StandardCharsets.UTF_8);
                        conn.setFixedLengthStreamingMode(payload.length);
                        try (OutputStream os = conn.getOutputStream()) {
                            os.write(payload);
                        }
                    }

                    int code = conn.getResponseCode();
                    InputStream stream = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    StringBuilder sb = new StringBuilder();
                    if (stream != null) {
                        try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                            String line;
                            while ((line = br.readLine()) != null) {
                                sb.append(line);
                            }
                        }
                    }
                    boolean ok = code >= 200 && code < 300;
                    emitNativeHttpResult(cleanId, ok, code, sb.toString(), "");
                } catch (Exception e) {
                    String msg = e.getMessage() != null && !e.getMessage().isEmpty()
                        ? e.getMessage()
                        : "Falha de rede ao conectar ao serviço.";
                    emitNativeHttpResult(cleanId, false, 0, "", msg);
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                }
            });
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
        public boolean hasStoragePermission() {
            return hasStoragePermissionInternal();
        }

        @JavascriptInterface
        public void requestStoragePermission() {
            runOnUiThread(() -> {
                if (hasStoragePermissionInternal()) {
                    emitStoragePermissionEvent(true);
                    return;
                }
                ActivityCompat.requestPermissions(
                    MainActivity.this,
                    getRequiredStoragePermissions(),
                    REQ_STORAGE_PERMISSION
                );
            });
        }

        @JavascriptInterface
        public String getDownloadsDirPath() {
            return getOrCreateAnimixDownloadsDir().getAbsolutePath();
        }

        @JavascriptInterface
        public String getLocalPlaybackUrl(final String localPath) {
            if (localPath == null || localPath.trim().isEmpty()) return "";
            File file = new File(localPath.trim());
            if (!file.exists() || !isPathInsideAnimixDir(file)) return "";
            return buildLocalPlaybackUrl(file);
        }

        @JavascriptInterface
        public boolean startInAppDownload(
            final String id,
            final String fileUrl,
            final String filename,
            final String title,
            final String mimeType
        ) {
            if (id == null || id.trim().isEmpty() || fileUrl == null || fileUrl.trim().isEmpty()) {
                return false;
            }
            final String cleanId = id.trim();
            final String cleanUrl = fileUrl.trim();
            if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
                emitInAppDownloadEvent(cleanId, "failed", 0, 0, 0, "", "", "", "Link inválido para download offline.");
                return false;
            }

            final File dir = getOrCreateAnimixDownloadsDir();
            final String folderPath = dir.getAbsolutePath();
            final String safeName = sanitizeDownloadFilename(filename, mimeType);
            final File destFile = new File(dir, safeName);

            final AtomicBoolean paused = new AtomicBoolean(false);
            final AtomicBoolean cancelled = new AtomicBoolean(false);
            downloadPauseFlags.put(cleanId, paused);
            downloadCancelFlags.put(cleanId, cancelled);
            downloadActiveFiles.put(cleanId, destFile);

            long existingBytes = destFile.exists() ? destFile.length() : 0L;
            emitInAppDownloadEvent(cleanId, "downloading", 0, existingBytes, 0, destFile.getAbsolutePath(), "", folderPath, "");

            downloadExecutor.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    String currentUrl = cleanUrl;
                    int redirects = 0;
                    int code = -1;
                    long resumeFrom = destFile.exists() ? destFile.length() : 0L;

                    while (redirects < 6) {
                        URL url = new URL(currentUrl);
                        conn = (HttpURLConnection) url.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(20000);
                        conn.setReadTimeout(45000);
                        conn.setRequestProperty("User-Agent", "Animix-Android/1.0");
                        if (resumeFrom > 0) {
                            conn.setRequestProperty("Range", "bytes=" + resumeFrom + "-");
                        }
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
                                throw new Exception("Redirecionamento inválido ao baixar.");
                            }
                            currentUrl = new URL(url, location).toString();
                            redirects++;
                            continue;
                        }
                        break;
                    }

                    if (conn == null || (code != HttpURLConnection.HTTP_OK && code != HttpURLConnection.HTTP_PARTIAL && code != 416)) {
                        throw new Exception("Servidor retornou HTTP " + code + ".");
                    }

                    if (code == 416 && destFile.exists() && destFile.length() > 1024) {
                        String pbUrl = buildLocalPlaybackUrl(destFile);
                        emitInAppDownloadEvent(cleanId, "completed", 100, destFile.length(), destFile.length(), destFile.getAbsolutePath(), pbUrl, folderPath, "");
                        return;
                    }

                    boolean append = (code == HttpURLConnection.HTTP_PARTIAL && resumeFrom > 0);
                    long contentLen = conn.getContentLengthLong();
                    long totalBytes = append
                        ? (contentLen > 0 ? resumeFrom + contentLen : 0L)
                        : (contentLen > 0 ? contentLen : 0L);

                    if (!append) {
                        resumeFrom = 0L;
                    }

                    try (InputStream in = conn.getInputStream();
                         RandomAccessFile raf = new RandomAccessFile(destFile, "rw")) {
                        if (append) {
                            raf.seek(resumeFrom);
                        } else {
                            raf.setLength(0L);
                        }

                        byte[] buffer = new byte[16384];
                        long downloaded = resumeFrom;
                        long lastEmitMs = 0;
                        int lastPercent = -1;
                        int read;
                        while ((read = in.read(buffer)) != -1) {
                            if (cancelled.get()) {
                                try {
                                    raf.close();
                                } catch (Exception ignored) {
                                }
                                if (destFile.exists() && isPathInsideAnimixDir(destFile)) {
                                    //noinspection ResultOfMethodCallIgnored
                                    destFile.delete();
                                }
                                emitInAppDownloadEvent(cleanId, "failed", 0, 0, totalBytes, "", "", folderPath, "Download cancelado.");
                                return;
                            }
                            if (paused.get()) {
                                int pPct = totalBytes > 0 ? (int) Math.min(99, (downloaded * 100L) / totalBytes) : 0;
                                emitInAppDownloadEvent(cleanId, "paused", pPct, downloaded, totalBytes, destFile.getAbsolutePath(), "", folderPath, "");
                                return;
                            }
                            raf.write(buffer, 0, read);
                            downloaded += read;
                            long now = System.currentTimeMillis();
                            int pct = totalBytes > 0 ? (int) Math.min(99, (downloaded * 100L) / totalBytes) : -1;
                            if (now - lastEmitMs > 280 || (pct >= 0 && pct != lastPercent && pct % 5 == 0)) {
                                lastEmitMs = now;
                                lastPercent = pct;
                                emitInAppDownloadEvent(cleanId, "downloading", Math.max(0, pct), downloaded, totalBytes, destFile.getAbsolutePath(), "", folderPath, "");
                            }
                        }
                        if (!destFile.exists() || destFile.length() < 1024) {
                            throw new Exception("O arquivo baixado ficou vazio ou incompleto.");
                        }
                        long finalLen = destFile.length();
                        String pbUrl = buildLocalPlaybackUrl(destFile);
                        emitInAppDownloadEvent(cleanId, "completed", 100, finalLen, Math.max(finalLen, totalBytes), destFile.getAbsolutePath(), pbUrl, folderPath, "");
                    }
                } catch (Exception e) {
                    if (cancelled.get()) {
                        if (destFile.exists() && isPathInsideAnimixDir(destFile)) {
                            //noinspection ResultOfMethodCallIgnored
                            destFile.delete();
                        }
                        emitInAppDownloadEvent(cleanId, "failed", 0, 0, 0, "", "", folderPath, "Download cancelado.");
                    } else if (paused.get()) {
                        long cur = destFile.exists() ? destFile.length() : 0L;
                        emitInAppDownloadEvent(cleanId, "paused", 0, cur, 0, destFile.getAbsolutePath(), "", folderPath, "");
                    } else {
                        String msg = e.getMessage() != null && !e.getMessage().isEmpty()
                            ? e.getMessage()
                            : "Falha ao baixar episódio.";
                        emitInAppDownloadEvent(cleanId, "failed", 0, destFile.exists() ? destFile.length() : 0L, 0, destFile.getAbsolutePath(), "", folderPath, msg);
                    }
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                    downloadPauseFlags.remove(cleanId);
                    downloadCancelFlags.remove(cleanId);
                    downloadActiveFiles.remove(cleanId);
                }
            });

            return true;
        }

        @JavascriptInterface
        public void pauseInAppDownload(final String id) {
            if (id == null) return;
            AtomicBoolean flag = downloadPauseFlags.get(id.trim());
            if (flag != null) {
                flag.set(true);
            }
        }

        @JavascriptInterface
        public void cancelInAppDownload(final String id) {
            if (id == null) return;
            String cleanId = id.trim();
            AtomicBoolean flag = downloadCancelFlags.get(cleanId);
            if (flag != null) {
                flag.set(true);
            }
            File f = downloadActiveFiles.get(cleanId);
            if (f != null && f.exists() && isPathInsideAnimixDir(f)) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
            }
        }

        @JavascriptInterface
        public boolean deleteInAppDownload(final String id, final String localPath) {
            if (id != null) {
                cancelInAppDownload(id);
            }
            if (localPath == null || localPath.trim().isEmpty()) {
                return true;
            }
            File f = new File(localPath.trim());
            if (!f.exists()) return true;
            if (!isPathInsideAnimixDir(f)) {
                return false;
            }
            return f.delete();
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
