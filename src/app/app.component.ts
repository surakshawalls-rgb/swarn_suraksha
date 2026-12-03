import { Component } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { UiPrefsService } from './core/ui/ui-prefs.service';
import { FieldValidationService } from './core/ui/field-validation.service';
import { RatePushService } from './core/notifications/rate-push.service';

@Component({
  selector: 'ss-root',
  standalone: true,
  imports: [IonicModule],
  template: '<ion-app><ion-router-outlet></ion-router-outlet></ion-app>'
})
export class AppComponent {
  constructor(ui: UiPrefsService, validation: FieldValidationService, ratePush: RatePushService) { ui.start(); validation.start(); void ratePush.start(); }
}