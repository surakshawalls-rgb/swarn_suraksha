Copy each file to the SAME path inside your swarn_suraksha project (replace if it exists).

NEW files
  src/app/core/notifications/rate-notifier.ts
  android/app/src/main/java/in/surakshasoftware/swarnasuraksha/RateNotificationRenderer.java
  android/app/src/main/java/in/surakshasoftware/swarnasuraksha/RateMessagingService.java
  android/app/src/main/java/in/surakshasoftware/swarnasuraksha/RateNotifierPlugin.java
  tsconfig.push-tests.json      (npm test refers to it, but it was not in your zip; skip if you already have it)

CHANGED files
  src/app/app.component.ts
  src/app/core/notifications/rate-push.service.ts
  src/app/features/rates/rates.component.html
  android/app/src/main/java/in/surakshasoftware/swarnasuraksha/MainActivity.java
  android/app/src/main/AndroidManifest.xml
  android/app/build.gradle      (versionCode 2 / versionName 1.1 + firebase-messaging line)
  supabase/functions/_shared/rate-alert.ts
  supabase/functions/_shared/fcm.ts
  supabase/functions/_shared/rate-push.ts
  supabase/functions/send-rate-alert/index.ts
  tests/domain/rate-push.test.cjs

After copying:
  1) supabase functions deploy send-rate-alert nebula-rate-sync
  2) npx ng build && npx cap sync android
  3) Build + install the Android app (Android Studio > Run), sign in, allow notifications.
