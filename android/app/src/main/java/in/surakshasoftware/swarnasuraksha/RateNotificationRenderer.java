package in.surakshasoftware.swarnasuraksha;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.net.Uri;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * Draws and posts the premium "gold & silver rates updated" notification:
 * a heads-up banner with the 24K price, and an expanded rate card (drawn here with Canvas, so it always shows
 * the exact prices that were just published, with no image hosting needed).
 *
 * Used by RateMessagingService (real alerts from the server) and RateNotifierPlugin (in-app test buttons),
 * so a test shows exactly what a customer will receive.
 */
final class RateNotificationRenderer {

    /** Extra on the notification's tap intent: the in-app path to open (e.g. /personal). */
    static final String EXTRA_OPEN_URL = "ss_open_url";

    /** Real alerts replace each other (same tag + id). Test alerts use their own tag so all three looks can sit side by side. */
    private static final int NOTIFICATION_ID = 7002;
    private static final String TAG_REAL = "rate_update";
    private static final String TAG_TEST_PREFIX = "rate_update_test_";

    private static final int GOLD = 0xFFC9A227;

    private RateNotificationRenderer() {}

    // ------------------------------------------------------------------------------------------------
    // Data
    // ------------------------------------------------------------------------------------------------

    static final class Alert {
        String style = "premium";
        String title = "";
        String body = "";
        /** INR per gram, GST included (same figures as the rates screen). */
        double gold24k;
        double gold22k;
        double silver;
        /** Silver per 10 grams (what the card shows). 0 = work it out from the per-gram price. */
        double silver10;
        /** Change since the previous alert, in rupees. 0 = unchanged or unknown (nothing is drawn). */
        double d24;
        double d22;
        double dsi;
        /** Silver change per 10 grams. 0 = work it out from the per-gram change. */
        double dsi10;
        long updatedAtMillis;
        String url = "/personal";
        boolean test;

        /** Silver price per 10 grams. */
        double silverPer10() {
            return silver10 > 0 ? silver10 : silver * 10d;
        }

        /** Silver change per 10 grams. */
        double silverChangePer10() {
            return dsi10 != 0 ? dsi10 : dsi * 10d;
        }

        boolean valid() {
            return gold24k > 0 && silverPer10() > 0;
        }

        /** Builds an alert from the FCM data map sent by supabase/functions/_shared/rate-alert.ts. Null if unusable. */
        static Alert fromData(Map<String, String> data) {
            if (data == null) return null;
            Alert a = new Alert();
            a.style = normalizeStyle(data.get("style"));
            a.gold24k = num(data.get("gold24k"));
            a.gold22k = num(data.get("gold22k"));
            a.silver = num(data.get("silver"));
            a.silver10 = num(data.get("silver10"));
            a.d24 = num(data.get("d24"));
            a.d22 = num(data.get("d22"));
            a.dsi = num(data.get("dsi"));
            a.dsi10 = num(data.get("dsi10"));
            long ms = (long) num(data.get("updated_ms"));
            a.updatedAtMillis = ms > 0 ? ms : System.currentTimeMillis();
            a.test = "1".equals(data.get("test"));
            String title = data.get("title");
            String body = data.get("body");
            a.title = title == null ? "" : title;
            a.body = body == null ? "" : body;
            String url = data.get("url");
            a.url = safeUrl(url);
            if (a.title.isEmpty()) a.title = "24K Gold " + inr(a.gold24k) + "/g";
            if (a.body.isEmpty()) a.body = "Silver " + inr(a.silverPer10()) + "/10g";
            return a.valid() ? a : null;
        }
    }

    /** Only in-app paths are accepted from a notification payload. */
    static String safeUrl(String url) {
        if (url != null && url.matches("^/(personal|dashboard)(/.*)?$")) return url;
        return "/personal";
    }

    static String normalizeStyle(String style) {
        if ("royal".equals(style) || "ivory".equals(style) || "premium".equals(style)) return style;
        return "premium";
    }

    private static double num(String value) {
        if (value == null || value.isEmpty()) return 0;
        try {
            double d = Double.parseDouble(value);
            return Double.isNaN(d) || Double.isInfinite(d) ? 0 : d;
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    // ------------------------------------------------------------------------------------------------
    // Posting
    // ------------------------------------------------------------------------------------------------

    /** Draws and shows the notification. Returns false only if nothing could be shown. Never throws. */
    @SuppressLint("MissingPermission")
    static boolean show(Context context, Alert alert) {
        try {
            if (alert == null || !alert.valid()) return false;
            NotificationManagerCompat manager = NotificationManagerCompat.from(context);
            if (!manager.areNotificationsEnabled()) return false;

            // The service can start in a fresh process where MainActivity never ran: make sure the chime channel exists.
            MainActivity.ensureRateChannel(context);

            String[] lines = alert.body.split("\n");
            String firstLine = lines.length > 0 ? lines[0] : alert.body;
            String secondLine = lines.length > 1 ? lines[1] : "";

            Intent open = new Intent(context, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            open.putExtra(EXTRA_OPEN_URL, alert.url);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
            PendingIntent tap = PendingIntent.getActivity(context, 1, open, flags);
            PendingIntent button = PendingIntent.getActivity(context, 2, new Intent(open), flags);

            Uri chime = Uri.parse(ContentResolver.SCHEME_ANDROID_RESOURCE + "://" + context.getPackageName() + "/" + R.raw.rate_chime);

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, MainActivity.RATE_CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_stat_rate)
                    .setColor(GOLD)
                    .setContentTitle(alert.title)
                    .setContentText(firstLine)
                    .setSubText("Rates updated \u00B7 " + timeText(alert.updatedAtMillis))
                    .setTicker(alert.title)
                    .setWhen(alert.updatedAtMillis)
                    .setShowWhen(true)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(false)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setContentIntent(tap)
                    // Android 7 only (Android 8+ takes sound, vibration and light from the channel).
                    .setSound(chime)
                    .setVibrate(MainActivity.RATE_VIBRATION)
                    .setLights(GOLD, 600, 1200)
                    .addAction(new NotificationCompat.Action.Builder(R.drawable.ic_stat_rate, "View today\u2019s rates", button).build());

            try {
                builder.setLargeIcon(drawCoin(192));
            } catch (Throwable ignored) {
                // optional decoration
            }

            boolean richCard = false;
            try {
                Bitmap card = drawCard(alert);
                builder.setStyle(new NotificationCompat.BigPictureStyle()
                        .bigPicture(card)
                        .bigLargeIcon((Bitmap) null)
                        .setBigContentTitle(alert.title)
                        .setSummaryText(secondLine.isEmpty() ? firstLine : secondLine));
                richCard = true;
            } catch (Throwable ignored) {
                // e.g. out of memory: fall back to plain expandable text below
            }
            if (!richCard) {
                builder.setStyle(new NotificationCompat.BigTextStyle().bigText(alert.body));
            }

            String tag = alert.test ? TAG_TEST_PREFIX + alert.style : TAG_REAL;
            manager.notify(tag, NOTIFICATION_ID, builder.build());
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private static String timeText(long millis) {
        SimpleDateFormat format = new SimpleDateFormat("h:mm a", Locale.ENGLISH);
        format.setTimeZone(TimeZone.getTimeZone("Asia/Kolkata"));
        return format.format(new Date(millis));
    }

    // ------------------------------------------------------------------------------------------------
    // Formatting
    // ------------------------------------------------------------------------------------------------

    /** Indian digit grouping with the rupee sign: 123456 -> ₹1,23,456.00 */
    static String inr(double value) {
        String s = String.format(Locale.US, "%.2f", Math.abs(value));
        int dot = s.indexOf('.');
        String intPart = s.substring(0, dot);
        String fraction = s.substring(dot);
        StringBuilder out = new StringBuilder();
        int len = intPart.length();
        if (len <= 3) {
            out.append(intPart);
        } else {
            String rest = intPart.substring(0, len - 3);
            for (int i = 0; i < rest.length(); i++) {
                if (i > 0 && (rest.length() - i) % 2 == 0) out.append(',');
                out.append(rest.charAt(i));
            }
            out.append(',').append(intPart.substring(len - 3));
        }
        return "\u20B9" + out + fraction;
    }

    // ------------------------------------------------------------------------------------------------
    // Colours for the three looks
    // ------------------------------------------------------------------------------------------------

    private static final class Palette {
        String name = "premium";
        int[] bg;
        int glow;
        String style() { return name; }
        int gold1, gold2, gold3;
        int brand, label, muted, line;
        int priceA, priceB;
        int up, down;
        int pillA, pillB, pillC, pillText;
        int tile, tileLine, silverA, silverB;
        int goldBarA, goldBarB, goldBarC, silverBarA, silverBarB, silverBarC;

        static Palette of(String style) {
            Palette p = new Palette();
            p.name = style;
            // Shared gold accents.
            p.gold1 = 0xFFF6E2A0;
            p.gold2 = GOLD;
            p.gold3 = 0xFF8F6E10;
            // Metal bars drawn next to each price.
            p.goldBarA = 0xFFFBE9A6; p.goldBarB = 0xFFD9AE2E; p.goldBarC = 0xFF8F6E10;
            p.silverBarA = 0xFFF7F9FC; p.silverBarB = 0xFFBCC5D2; p.silverBarC = 0xFF7C8796;
            p.silverA = 0xFFFFFFFF; p.silverB = 0xFFB9C2D0;
            if ("royal".equals(style)) {
                p.bg = new int[]{0xFF2B0510, 0xFF4D0F20, 0xFF7A1A36};
                p.glow = 0x66F5C86A;
                p.brand = 0xFFE9C95B;
                p.label = 0xFFFFEFD6;
                p.muted = 0xB3F0D9C8;
                p.line = 0x28FFFFFF;
                p.priceA = 0xFFFFF2C2;
                p.priceB = 0xFFE9B93A;
                p.up = 0xFF5CF29B;
                p.down = 0xFFFFA39B;
                p.pillA = 0xFFF6E2A0;
                p.pillB = 0xFFD9AE2E;
                p.pillC = 0xFFB88A14;
                p.pillText = 0xFF2B0510;
                p.tile = 0x1AFFFFFF;
                p.tileLine = 0x38F5C86A;
            } else if ("ivory".equals(style)) {
                p.bg = new int[]{0xFFFFFCF2, 0xFFF8EDCB, 0xFFEBD7A0};
                p.glow = 0x66FFFFFF;
                p.gold1 = 0xFFC9A227;
                p.gold2 = 0xFFA9811A;
                p.gold3 = 0xFF7A5A0C;
                p.brand = 0xFF7A5A0C;
                p.label = 0xFF3B2B07;
                p.muted = 0xB35B4510;
                p.line = 0x2A5B4510;
                p.priceA = 0xFF7A5A0C;
                p.priceB = 0xFFB8860B;
                p.up = 0xFF1E8E3E;
                p.down = 0xFFC62828;
                p.pillA = 0xFF3A2A06;
                p.pillB = 0xFF2A1F05;
                p.pillC = 0xFF1B1303;
                p.pillText = 0xFFF6E2A0;
                p.tile = 0x70FFFFFF;
                p.tileLine = 0x40A9811A;
                p.silverA = 0xFF5B6675;
                p.silverB = 0xFF39424F;
            } else { // premium: black & gold
                p.bg = new int[]{0xFF0B0A08, 0xFF1B150B, 0xFF2D2310};
                p.glow = 0x66F0CF6E;
                p.brand = 0xFFE9C95B;
                p.label = 0xFFF4EBD3;
                p.muted = 0xB3D8CFB8;
                p.line = 0x22FFFFFF;
                p.priceA = 0xFFFFF2C2;
                p.priceB = 0xFFE3B53A;
                p.up = 0xFF46E08A;
                p.down = 0xFFFF6B6B;
                p.pillA = 0xFFF6E2A0;
                p.pillB = 0xFFD9AE2E;
                p.pillC = 0xFFB88A14;
                p.pillText = 0xFF2A1F05;
                p.tile = 0x14FFFFFF;
                p.tileLine = 0x30F0CF6E;
            }
            return p;
        }
    }

    // ------------------------------------------------------------------------------------------------
    // Drawing
    // ------------------------------------------------------------------------------------------------

    private static final int W = 960;
    private static final int H = 480;
    private static final float PAD = 44f;

    private static Bitmap drawCard(Alert a) {
        Palette p = Palette.of(a.style);
        Bitmap bitmap = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);

        // Rounded card shape.
        Path clip = new Path();
        clip.addRoundRect(new RectF(0, 0, W, H), 30f, 30f, Path.Direction.CW);
        c.clipPath(clip);

        // Background gradient + soft glow in the top-right corner.
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(0, 0, W, H, p.bg, new float[]{0f, 0.55f, 1f}, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, W, H, paint);
        int glowEdge = p.glow & 0x00FFFFFF;
        paint.setShader(new RadialGradient(W * 0.9f, H * 0.04f, 430f, p.glow, glowEdge, Shader.TileMode.CLAMP));
        c.drawRect(0, 0, W, H, paint);
        paint.setShader(null);

        // Soft diagonal sheen, like light across polished metal.
        Path sheen = new Path();
        sheen.moveTo(W * 0.56f, 0);
        sheen.lineTo(W * 0.70f, 0);
        sheen.lineTo(W * 0.40f, H);
        sheen.lineTo(W * 0.26f, H);
        sheen.close();
        paint.setColor("ivory".equals(a.style) ? 0x38FFFFFF : 0x0DFFFFFF);
        c.drawPath(sheen, paint);

        // Fine gold border.
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(3f);
        paint.setShader(new LinearGradient(0, 0, W, H, new int[]{p.gold1, p.gold3, p.gold1}, null, Shader.TileMode.CLAMP));
        c.drawRoundRect(new RectF(9, 9, W - 9, H - 9), 22f, 22f, paint);
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);

        // Header: brand on the left, update time on the right.
        paint.setTypeface(Typeface.create(Typeface.SERIF, Typeface.BOLD));
        paint.setTextSize(27f);
        paint.setLetterSpacing(0.22f);
        paint.setColor(p.brand);
        paint.setTextAlign(Paint.Align.LEFT);
        String brand = "SWARNA SURAKSHA";
        c.drawText(brand, PAD, 74f, paint);
        float brandEnd = PAD + paint.measureText(brand);
        paint.setLetterSpacing(0f);

        paint.setColor(p.gold2);
        drawSparkle(c, brandEnd + 30f, 52f, 11f, paint);
        drawSparkle(c, brandEnd + 56f, 36f, 6f, paint);
        drawSparkle(c, brandEnd + 14f, 34f, 4f, paint);

        paint.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        paint.setTextSize(21f);
        paint.setColor(p.muted);
        paint.setTextAlign(Paint.Align.RIGHT);
        String updated = "UPDATED " + timeText(a.updatedAtMillis).toUpperCase(Locale.ENGLISH);
        c.drawText(updated, W - PAD, 72f, paint);
        // Small "live" dot with a soft halo.
        float dotX = W - PAD - paint.measureText(updated) - 20f;
        paint.setColor((p.up & 0x00FFFFFF) | 0x40000000);
        c.drawCircle(dotX, 65f, 11f, paint);
        paint.setColor(p.up);
        c.drawCircle(dotX, 65f, 5.5f, paint);

        // Divider.
        paint.setTextAlign(Paint.Align.LEFT);
        paint.setShader(new LinearGradient(PAD, 0, W - PAD, 0, new int[]{p.gold2, p.gold2 & 0x33FFFFFF}, null, Shader.TileMode.CLAMP));
        c.drawRect(PAD, 98f, W - PAD, 100f, paint);
        paint.setShader(null);

        // Two price tiles: 24K gold per gram, silver per 10 grams.
        drawTile(c, paint, p, 0, true, "24K GOLD", "per gram \u00B7 incl. GST", a.gold24k, a.d24);
        drawTile(c, paint, p, 1, false, "SILVER", "per 10 gram \u00B7 incl. GST", a.silverPer10(), a.silverChangePer10());

        // Call-to-action pill.
        RectF pill = new RectF(PAD, 408f, W - PAD, 454f);
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new LinearGradient(PAD, 0, W - PAD, 0, new int[]{p.pillA, p.pillB, p.pillC}, null, Shader.TileMode.CLAMP));
        c.drawRoundRect(pill, 25f, 25f, paint);
        paint.setShader(null);
        paint.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        paint.setTextSize(24f);
        paint.setLetterSpacing(0.1f);
        paint.setColor(p.pillText);
        paint.setTextAlign(Paint.Align.CENTER);
        c.drawText("TAP TO VIEW TODAY\u2019S RATES  \u2192", W / 2f, pill.centerY() + 8.5f, paint);
        paint.setLetterSpacing(0f);

        return bitmap;
    }

    private static void drawTile(Canvas c, Paint paint, Palette p, int index, boolean gold, String label, String unit, double price, double delta) {
        float top = 114f + index * 144f;
        float height = 132f;
        RectF tile = new RectF(PAD, top, W - PAD, top + height);

        // Glass tile: translucent fill, a lighter top half, and a fine outline.
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(p.tile);
        c.drawRoundRect(tile, 24f, 24f, paint);
        paint.setShader(new LinearGradient(0, top, 0, top + height * 0.55f, 0x14FFFFFF, 0x00FFFFFF, Shader.TileMode.CLAMP));
        c.drawRoundRect(tile, 24f, 24f, paint);
        paint.setShader(null);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(2f);
        paint.setColor(p.tileLine);
        c.drawRoundRect(tile, 24f, 24f, paint);
        paint.setStyle(Paint.Style.FILL);

        // Metal bar on the left.
        drawBar(c, paint, p, PAD + 28f, top + 33f, 122f, 66f, gold);

        // Label + unit.
        float textLeft = PAD + 28f + 122f + 30f;
        paint.setTextAlign(Paint.Align.LEFT);
        paint.setTypeface(Typeface.create("sans-serif-medium", Typeface.BOLD));
        paint.setTextSize(32f);
        paint.setLetterSpacing(0.05f);
        paint.setColor(p.label);
        c.drawText(label, textLeft, top + 60f, paint);
        paint.setLetterSpacing(0f);
        paint.setTypeface(Typeface.create("sans-serif", Typeface.NORMAL));
        paint.setTextSize(20f);
        paint.setColor(p.muted);
        c.drawText(unit, textLeft, top + 94f, paint);

        // Price, right-aligned with a metallic gradient. Shrinks if a very large number would reach the label.
        boolean hasDelta = Math.round(delta * 100) != 0;
        String text = inr(price);
        paint.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
        float size = 56f;
        paint.setTextSize(size);
        float maxWidth = 400f;
        float width = paint.measureText(text);
        if (width > maxWidth) {
            size = size * maxWidth / width;
            paint.setTextSize(size);
            width = paint.measureText(text);
        }
        float priceRight = W - PAD - 28f;
        float baseline = top + (hasDelta ? 68f : 82f);
        paint.setTextAlign(Paint.Align.RIGHT);
        int colorA = gold ? p.priceA : p.silverA;
        int colorB = gold ? p.priceB : p.silverB;
        paint.setShader(new LinearGradient(priceRight - width, baseline - size, priceRight, baseline, colorA, colorB, Shader.TileMode.CLAMP));
        c.drawText(text, priceRight, baseline, paint);
        paint.setShader(null);

        // Change since the previous alert: arrow + amount in a soft pill (nothing when unchanged / first alert).
        if (hasDelta) {
            boolean up = delta > 0;
            int color = up ? p.up : p.down;
            String amount = inr(Math.abs(delta));
            paint.setTypeface(Typeface.create("sans-serif", Typeface.BOLD));
            paint.setTextSize(24f);
            float textWidth = paint.measureText(amount);
            float chipRight = priceRight;
            float chipWidth = 14f + 16f + 8f + textWidth + 14f;
            float chipLeft = chipRight - chipWidth;
            RectF chip = new RectF(chipLeft, top + 82f, chipRight, top + 118f);
            paint.setStyle(Paint.Style.FILL);
            paint.setColor((color & 0x00FFFFFF) | 0x2E000000);
            c.drawRoundRect(chip, 18f, 18f, paint);

            paint.setColor(color);
            float triX = chipLeft + 14f;
            float triCy = chip.centerY();
            Path tri = new Path();
            if (up) {
                tri.moveTo(triX + 8f, triCy - 8f);
                tri.lineTo(triX + 16f, triCy + 7f);
                tri.lineTo(triX, triCy + 7f);
            } else {
                tri.moveTo(triX, triCy - 7f);
                tri.lineTo(triX + 16f, triCy - 7f);
                tri.lineTo(triX + 8f, triCy + 8f);
            }
            tri.close();
            c.drawPath(tri, paint);

            paint.setTextAlign(Paint.Align.LEFT);
            c.drawText(amount, triX + 16f + 8f, chip.centerY() + 8.5f, paint);
        }
    }

    /** A small polished ingot: shaded front, bright bevel on top, a glint, and a stamp ("24K" / "999"). */
    private static void drawBar(Canvas c, Paint paint, Palette p, float x, float y, float w, float h, boolean gold) {
        int a = gold ? p.goldBarA : p.silverBarA;
        int b = gold ? p.goldBarB : p.silverBarB;
        int d = gold ? p.goldBarC : p.silverBarC;
        float inset = 18f;

        // Soft shadow under the bar.
        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new RadialGradient(x + w / 2f, y + h + 5f, w * 0.62f,
                "ivory".equals(p.style()) ? 0x33000000 : 0x66000000, 0x00000000, Shader.TileMode.CLAMP));
        c.drawOval(new RectF(x - 6f, y + h - 3f, x + w + 6f, y + h + 15f), paint);
        paint.setShader(null);

        // Front face.
        Path front = new Path();
        front.moveTo(x + inset, y);
        front.lineTo(x + w - inset, y);
        front.lineTo(x + w, y + h);
        front.lineTo(x, y + h);
        front.close();
        paint.setShader(new LinearGradient(x, y, x + w, y + h, new int[]{a, b, d}, new float[]{0f, 0.5f, 1f}, Shader.TileMode.CLAMP));
        c.drawPath(front, paint);
        paint.setShader(null);

        // Bright top bevel.
        Path bevel = new Path();
        bevel.moveTo(x + inset, y);
        bevel.lineTo(x + w - inset, y);
        bevel.lineTo(x + w - inset - 7f, y + 13f);
        bevel.lineTo(x + inset + 7f, y + 13f);
        bevel.close();
        paint.setColor(0x88FFFFFF);
        c.drawPath(bevel, paint);

        // Glint.
        Path glint = new Path();
        glint.moveTo(x + 22f, y + 18f);
        glint.lineTo(x + 36f, y + 18f);
        glint.lineTo(x + 24f, y + h - 8f);
        glint.lineTo(x + 12f, y + h - 8f);
        glint.close();
        paint.setColor(0x55FFFFFF);
        c.drawPath(glint, paint);

        // Edge.
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(1.6f);
        paint.setColor((d & 0x00FFFFFF) | 0xAA000000);
        c.drawPath(front, paint);
        paint.setStyle(Paint.Style.FILL);

        // Stamp.
        paint.setTypeface(Typeface.create(Typeface.SERIF, Typeface.BOLD));
        paint.setTextSize(21f);
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setColor(gold ? 0xCC5A430A : 0xCC3E4856);
        c.drawText(gold ? "24K" : "999", x + w / 2f + 4f, y + h * 0.70f, paint);
    }

    /** Four-point sparkle. */
    private static void drawSparkle(Canvas c, float cx, float cy, float r, Paint paint) {
        Path s = new Path();
        s.moveTo(cx, cy - r);
        s.quadTo(cx, cy, cx + r, cy);
        s.quadTo(cx, cy, cx, cy + r);
        s.quadTo(cx, cy, cx - r, cy);
        s.quadTo(cx, cy, cx, cy - r);
        s.close();
        c.drawPath(s, paint);
    }

    /** Round gold coin with a rupee sign, used as the notification's large icon. */
    private static Bitmap drawCoin(int size) {
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        float r = size / 2f;

        paint.setStyle(Paint.Style.FILL);
        paint.setShader(new RadialGradient(size * 0.36f, size * 0.30f, size * 0.85f,
                new int[]{0xFFFFF1B8, 0xFFE2B93B, 0xFF9C7A12}, new float[]{0f, 0.55f, 1f}, Shader.TileMode.CLAMP));
        c.drawCircle(r, r, r - 2f, paint);
        paint.setShader(null);

        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(size * 0.035f);
        paint.setColor(0x80FFF6D0);
        c.drawCircle(r, r, r * 0.80f, paint);

        paint.setStyle(Paint.Style.FILL);
        paint.setTypeface(Typeface.create(Typeface.SERIF, Typeface.BOLD));
        paint.setTextSize(size * 0.56f);
        paint.setTextAlign(Paint.Align.CENTER);
        paint.setColor(0xFF5A430A);
        float baseline = r - (paint.descent() + paint.ascent()) / 2f;
        c.drawText("\u20B9", r, baseline, paint);
        return bitmap;
    }
}