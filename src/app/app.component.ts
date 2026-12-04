import { Component } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { distinctUntilChanged, map } from 'rxjs';
import { UiPrefsService } from './core/ui/ui-prefs.service';
import { FieldValidationService } from './core/ui/field-validation.service';
import { RatePushService } from './core/notifications/rate-push.service';
import { AuthService } from './core/auth/auth.service';

@Component({
  selector: 'ss-root',
  standalone: true,
  imports: [IonicModule],
  template: '<ion-app><ion-router-outlet></ion-router-outlet></ion-app>'
})
export class AppComponent {
  constructor(ui: UiPrefsService, validation: FieldValidationService, ratePush: RatePushService, auth: AuthService) {
    ui.start(); validation.start(); void ratePush.start();
    // Android app: as soon as someone is signed in, ask for notification permission once and register the phone for
    // rate alerts. Waits a moment so the dialog does not collide with the sign-in screen closing.
    auth.session$.pipe(map(session => session?.user?.id ?? null), distinctUntilChanged()).subscribe(userId => {
      if (userId) setTimeout(() => void ratePush.promptAfterLogin(), 2500);
    });
  }
}