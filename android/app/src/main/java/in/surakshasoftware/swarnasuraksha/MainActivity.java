package in.surakshasoftware.swarnasuraksha;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * Must match RATE_CHANNEL_ID in supabase/functions/_shared/fcm.ts.
     * Android freezes a channel's sound and vibration after it is first created on a phone,
     * so to change the chime or vibration later, ship a new id (e.g. rate_alerts_v2) in both places.
     */
    public static final String RATE_CHANNEL_ID = "rate_alerts_v1";

    /** wait, buzz, pause, buzz, pause, long buzz (ms). Same pattern as VIBRATE_TIMINGS in fcm.ts. */
    static final long[] RATE_VIBRATION = {0, 350, 150, 350, 150, 600};

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RateNotifierPlugin.class); // must happen before super.onCreate
        super.onCreate(savedInstanceState);
        ensureRateChannel(this);
        RateNotifierPlugin.handleIntent(getIntent()); // app opened by tapping a rate notification
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        RateNotifierPlugin.handleIntent(intent); // notification tapped while the app was already running
    }

    /** Creates the chime + vibration channel. Safe to call repeatedly and from a service (no Activity needed). */
    static void ensureRateChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return; // Android 7: sound and vibration come from each notification instead (see fcm.ts).
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }

        Uri chime = Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/" + R.raw.rate_chime);
        AudioAttributes audio = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();

        NotificationChannel channel = new NotificationChannel(
                RATE_CHANNEL_ID,
                "Gold & Silver rate alerts",
                NotificationManager.IMPORTANCE_HIGH); // HIGH = sound + pop-up banner
        channel.setDescription("Sound and vibration alert whenever gold and silver rates are updated.");
        channel.setSound(chime, audio);
        channel.enableVibration(true);
        channel.setVibrationPattern(RATE_VIBRATION);
        channel.enableLights(true);
        channel.setLightColor(Color.parseColor("#C9A227"));
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.setShowBadge(true);

        manager.createNotificationChannel(channel); // no-op if it already exists
    }
}