package io.github.nthsaz.ultimodobre;

import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/** The game owns the whole display: no system bars, no dimming, and the back button is its Esc. */
public class MainActivity extends BridgeActivity {

    /** Answers false on the title screen, where there is nothing left to go back from. */
    private static final String BACK = "!!(window.systemBack && window.systemBack())";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView page = getBridge() == null ? null : getBridge().getWebView();
                if (page == null) {
                    finish();
                    return;
                }
                page.evaluateJavascript(BACK, handled -> {
                    if (!"true".equals(handled)) moveTaskToBack(true);
                });
            }
        });
    }

    /** Something came over the game (a call, the list of apps, another app) or went away. The page itself learns it late, or never. */
    private void tellActive(boolean on) {
        WebView page = getBridge() == null ? null : getBridge().getWebView();
        if (page != null) page.evaluateJavascript("window.systemActive && window.systemActive(" + on + ")", null);
    }

    @Override
    public void onPause() {
        tellActive(false);
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        tellActive(true);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (!hasFocus) return;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
    }
}
