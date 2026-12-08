package in.surakshasoftware.swarnasuraksha;

import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Bridge between the web app and RateNotificationRenderer:
 *  - show(...)              raises the premium rate notification right now (used by the in-app test buttons)
 *  - consumePendingOpen()   page the app was launched to by tapping a rate notification while it was closed
 *  - "rateNotificationOpened" event  the same, when the app was already running
 */
@CapacitorPlugin(name = "RateNotifier")
public class RateNotifierPlugin extends Plugin {

    private static RateNotifierPlugin instance;
    private static String pendingUrl;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void show(PluginCall call) {
        RateNotificationRenderer.Alert alert = new RateNotificationRenderer.Alert();
        alert.style = RateNotificationRenderer.normalizeStyle(call.getString("style"));
        alert.title = call.getString("title", "");
        alert.body = call.getString("body", "");
        alert.gold24k = number(call, "gold24k");
        alert.gold22k = number(call, "gold22k");
        alert.silver = number(call, "silver");
        alert.silver10 = number(call, "silver10");
        alert.d24 = number(call, "d24");
        alert.d22 = number(call, "d22");
        alert.dsi = number(call, "dsi");
        alert.dsi10 = number(call, "dsi10");
        long updated = (long) number(call, "updatedAtMs");
        alert.updatedAtMillis = updated > 0 ? updated : System.currentTimeMillis();
        alert.url = RateNotificationRenderer.safeUrl(call.getString("url"));
        alert.test = Boolean.TRUE.equals(call.getBoolean("test", false));

        if (!alert.valid()) {
            call.reject("Gold 24K and silver prices are required.");
            return;
        }

        boolean shown = RateNotificationRenderer.show(getContext(), alert);
        JSObject result = new JSObject();
        result.put("shown", shown);
        call.resolve(result);
    }

    @PluginMethod
    public void consumePendingOpen(PluginCall call) {
        JSObject result = new JSObject();
        String url = pendingUrl;
        pendingUrl = null;
        if (url != null) {
            result.put("url", url);
        }
        call.resolve(result);
    }

    /** Called by MainActivity for every launch / new intent. Picks out taps on a rate notification. */
    static void handleIntent(Intent intent) {
        if (intent == null) return;
        String url = intent.getStringExtra(RateNotificationRenderer.EXTRA_OPEN_URL);
        if (url == null || url.isEmpty()) return;
        intent.removeExtra(RateNotificationRenderer.EXTRA_OPEN_URL); // do not re-open after a rotation

        RateNotifierPlugin plugin = instance;
        if (plugin != null) {
            JSObject data = new JSObject();
            data.put("url", RateNotificationRenderer.safeUrl(url));
            // retained until the web layer has registered its listener (cold start)
            plugin.notifyListeners("rateNotificationOpened", data, true);
        } else {
            pendingUrl = RateNotificationRenderer.safeUrl(url);
        }
    }

    private static double number(PluginCall call, String name) {
        Double value = call.getDouble(name);
        if (value == null || value.isNaN() || value.isInfinite()) return 0;
        return value;
    }
}