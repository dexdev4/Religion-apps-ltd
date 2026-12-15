package com.religionapps.scriptureyear;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.activity.ComponentActivity;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

import org.json.JSONObject;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Shows the web app full screen. Files come from assets/www under Android's reserved https origin
 * (appassets.androidplatform.net), so ES modules, fetch() and localStorage behave as on the web and everything
 * works offline. Links to any other host open in the browser.
 */
public class MainActivity extends ComponentActivity {
    static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String START_URL = "https://" + HOST + "/index.html";

    private WebView webView;
    private NativeBridge bridge;
    private OnBackPressedCallback back;
    private Speech speech;

    /** Text waiting to be written once the reader has chosen where to save it. */
    private String pendingSave;
    /** The page's file input, waiting for the reader to pick a file. */
    private ValueCallback<Uri[]> pendingChooser;

    // Backups: the page cannot download a file inside the app, so it asks the system's "save as" screen.
    private final ActivityResultLauncher<String> saveDocument =
            registerForActivityResult(new ActivityResultContracts.CreateDocument("application/json"), uri -> {
                String text = pendingSave;
                pendingSave = null;
                String result = "cancelled";
                if (uri != null && text != null) {
                    try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                        if (out == null) throw new java.io.IOException("No output stream");
                        out.write(text.getBytes(StandardCharsets.UTF_8));
                        result = "saved";
                    } catch (Exception e) {
                        result = "failed";
                    }
                }
                dispatch("scriptureyear-file-saved", result);
            });

    // Restoring a backup: the page's file input opens the system file picker.
    private final ActivityResultLauncher<Intent> chooseFile =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), (ActivityResult result) -> {
                if (pendingChooser != null) {
                    pendingChooser.onReceiveValue(
                            WebChromeClient.FileChooserParams.parseResult(result.getResultCode(), result.getData()));
                    pendingChooser = null;
                }
            });

    private final ActivityResultLauncher<String> notificationPermission =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {
                ReminderSettings.prefs(this).edit().putBoolean("askedPermission", true).apply();
                sendNotificationStatus();
            });

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle savedInstanceState) {
        EdgeToEdge.enable(this);
        super.onCreate(savedInstanceState);

        WebViewAssetLoader.AssetsPathHandler assets = new WebViewAssetLoader.AssetsPathHandler(this);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/", path -> {
                    WebResourceResponse r = assets.handle("www/" + (path.isEmpty() ? "index.html" : path));
                    String mime = AssetTypes.mimeFor(path);
                    if (r != null && mime != null) r.setMimeType(mime);
                    return r;
                })
                .build();

        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        webView.setBackgroundColor(ContextCompat.getColor(this, R.color.window_background));
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        // Reading aloud with the app's voice starts after the text loads, a moment after the tap.
        s.setMediaPlaybackRequiresUserGesture(false);
        // The web app checks this marker to skip its service worker.
        s.setUserAgentString(s.getUserAgentString() + " ScriptureYearApp/2");

        bridge = new NativeBridge(this);
        webView.addJavascriptInterface(bridge, "ScriptureYearApp");

        webView.setWebViewClient(new WebViewClientCompat() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (HOST.equals(uri.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException ignored) {
                    // Nothing can open it; stay put.
                }
                return true;
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                back.setEnabled(view.canGoBack());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pushInsets();
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                // Android ended the page's process, most likely to free memory (the app's voice uses a fair
                // amount). Start the app's screen again rather than close the app.
                if (view == webView) {
                    ((ViewGroup) view.getParent()).removeView(view);
                    view.destroy();
                    webView = null;
                    recreate();
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingChooser != null) pendingChooser.onReceiveValue(null);
                pendingChooser = callback;
                // The only file input is Restore backup. Some file managers label .json files as plain text or
                // generic data, so those are offered too; the page checks the contents.
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*")
                        .putExtra(Intent.EXTRA_MIME_TYPES,
                                new String[] {"application/json", "text/plain", "application/octet-stream"});
                try {
                    chooseFile.launch(pick);
                } catch (ActivityNotFoundException e) {
                    pendingChooser = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });

        // Back steps through the app's screens; on the first screen the system takes over (predictive back).
        back = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) webView.goBack();
            }
        };
        getOnBackPressedDispatcher().addCallback(this, back);

        float density = getResources().getDisplayMetrics().density;
        ViewCompat.setOnApplyWindowInsetsListener(webView, (v, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout());
            boolean keyboard = insets.isVisible(WindowInsetsCompat.Type.ime());
            int imeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
            // With the keyboard up, shrink the page so the field being typed in stays in view.
            FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) v.getLayoutParams();
            int margin = keyboard ? imeBottom : 0;
            if (lp.bottomMargin != margin) {
                lp.bottomMargin = margin;
                v.setLayoutParams(lp);
            }
            bridge.setInsets(bars.top / density, bars.right / density,
                    keyboard ? 0 : bars.bottom / density, bars.left / density);
            pushInsets();
            return WindowInsetsCompat.CONSUMED;
        });

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(START_URL);
        }
        ReminderScheduler.createChannel(this);
    }

    /** Sets --native-inset-* on the page; global.css combines them with env(safe-area-inset-*). */
    private void pushInsets() {
        if (webView == null || bridge == null) return;
        webView.evaluateJavascript("(function(i,s){for(var k in i)s.setProperty('--native-inset-'+k,i[k]+'px')})("
                + bridge.insets() + ",document.documentElement.style)", null);
    }

    void applyTheme(boolean dark) {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(!dark);
        bars.setAppearanceLightNavigationBars(!dark);
        if (webView != null) webView.setBackgroundColor(dark ? 0xff12151c : 0xfff6f1e8);
    }

    String notificationStatus() {
        if (ReminderScheduler.canNotify(this)) return "granted";
        if (Build.VERSION.SDK_INT >= 33) {
            boolean asked = ReminderSettings.prefs(this).getBoolean("askedPermission", false);
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED
                    && (!asked || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                return "prompt";
            }
        }
        return "denied";
    }

    void requestNotificationPermission() {
        if ("prompt".equals(notificationStatus())) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS);
        } else {
            sendNotificationStatus();
        }
    }

    void openNotificationSettings() {
        Intent intent;
        if (Build.VERSION.SDK_INT >= 26) {
            intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
        } else {
            intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
        }
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            // Very unusual; nothing more to do.
        }
    }

    /** The speech engine, started the first time the page asks for it. Reports to the page as it reads. */
    synchronized Speech speech() {
        if (speech == null) {
            speech = new Speech(this, new Speech.Listener() {
                @Override
                public void onPart(int token, int index) {
                    runOnUiThread(() -> dispatch("scriptureyear-speech", "part:" + token + ":" + index));
                }

                @Override
                public void onDone(int token) {
                    runOnUiThread(() -> dispatch("scriptureyear-speech", "done:" + token));
                }

                @Override
                public void onStopped(int token) {
                    runOnUiThread(() -> dispatch("scriptureyear-speech", "stopped:" + token));
                }
            });
        }
        return speech;
    }

    /** On while the app's own voice reads, which (unlike the phone's voice) stops when the screen sleeps. */
    void keepScreenOn(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    /** Opens the phone's text-to-speech settings, where the reader picks the voice and installs voices. */
    void openSpeechSettings() {
        try {
            startActivity(new Intent("com.android.settings.TTS_SETTINGS"));
        } catch (ActivityNotFoundException e) {
            try {
                startActivity(new Intent(Settings.ACTION_SETTINGS));
            } catch (ActivityNotFoundException ignored) {
                // No settings app; nothing more to do.
            }
        }
    }

    /** Asks where to save a file, then writes the text there; a "scriptureyear-file-saved" event reports back. */
    void saveFile(String name, String text) {
        pendingSave = text;
        try {
            saveDocument.launch(name);
        } catch (ActivityNotFoundException e) {
            pendingSave = null;
            dispatch("scriptureyear-file-saved", "failed");
        }
    }

    private void dispatch(String event, String detail) {
        if (webView == null) return;
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('" + event + "',{detail:"
                + JSONObject.quote(detail) + "}))", null);
    }

    void share(String text) {
        Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
        try {
            startActivity(Intent.createChooser(send, null));
        } catch (ActivityNotFoundException ignored) {
            // No app can take shared text; nothing more to do.
        }
    }

    private void sendNotificationStatus() {
        if (webView == null) return;
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('scriptureyear-notifications',{detail:'"
                + notificationStatus() + "'}))", null);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        // The reader may have changed notification permission in system settings.
        sendNotificationStatus();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        synchronized (this) {
            if (speech != null) speech.shutdown();
            speech = null;
        }
        if (webView != null) {
            View parent = (View) webView.getParent();
            if (parent instanceof FrameLayout) ((FrameLayout) parent).removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
