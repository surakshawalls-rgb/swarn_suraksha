package in.surakshasoftware.swarnasuraksha;

import androidx.annotation.NonNull;

import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

/**
 * Receives Firebase Cloud Messaging pushes.
 *
 * Rate-alert pushes (data type "rate_update", sent by supabase/functions/_shared/rate-alert.ts) are drawn here as the
 * premium rate-card notification, even when the app is closed. Everything else, including token refreshes, goes to
 * Capacitor's own MessagingService (this class extends it), so other push behaviour is unchanged.
 */
public class RateMessagingService extends MessagingService {

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        Map<String, String> data = remoteMessage.getData();

        if (data != null && "rate_update".equals(data.get("type"))) {
            RateNotificationRenderer.Alert alert = RateNotificationRenderer.Alert.fromData(data);
            if (alert != null && RateNotificationRenderer.show(getApplicationContext(), alert)) {
                return; // shown as the premium notification: do not also hand it to Capacitor (would double up)
            }
        }

        super.onMessageReceived(remoteMessage); // any other message, or a rate alert we could not draw
    }
}