import { Component } from '@angular/core';
import { CalculatorShell } from './calculator/shell';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { IonicModule } from '@ionic/angular';
import { distinctUntilChanged, map } from 'rxjs';
import { UiPrefsService } from './core/ui/ui-prefs.service';
import { FieldValidationService } from './core/ui/field-validation.service';
import { RatePushService } from './core/notifications/rate-push.service';
import { AuthService } from './core/auth/auth.service';
import { BackService } from './core/navigation/back.service';

@Component({
  selector: 'ss-root',
  standalone: true,
  imports: [IonicModule,CalculatorShell],
  template: '<ion-app><ion-router-outlet></ion-router-outlet><ss-calculator/></ion-app>'
})
export class AppComponent {
  constructor(ui: UiPrefsService, validation: FieldValidationService, ratePush: RatePushService, auth: AuthService, back: BackService) {
    ui.start(); validation.start(); void ratePush.start();
    // Android back button / back gesture: close an open khata or details panel first, then go to the previous page,
    // and leave the app only from Home or the sign-in screen.
    if (Capacitor.isNativePlatform()) {
      void App.addListener('backButton', () => { if (!back.goBack()) void App.exitApp(); });
    }
    // Android app: as soon as someone is signed in, ask for notification permission once and register the phone for
    // rate alerts. Waits a moment so the dialog does not collide with the sign-in screen closing.
    auth.session$.pipe(map(session => session?.user?.id ?? null), distinctUntilChanged()).subscribe(userId => {
      if (userId) setTimeout(() => void ratePush.promptAfterLogin(), 2500);
    });
  }
}
