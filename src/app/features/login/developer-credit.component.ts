import { Component, inject } from '@angular/core';
import { LOGIN_COPY, copyText } from '../../core/ui/auth-copy';
import { UiPrefsService } from '../../core/ui/ui-prefs.service';

@Component({
  standalone: true,
  selector: 'app-developer-credit',
  template: `
    <footer data-no-translate>
      <a href="https://www.surakshasoftware.in/" target="_blank" rel="noopener noreferrer">
        {{credit}} <strong>Suraksha Software</strong>
      </a>
    </footer>
  `,
  styles: [`
    footer { display: flex; justify-content: center; margin: 16px auto 0; padding: 0 8px; text-align: center; }
    a { padding: 10px 0; color: #665334; font-size: 12px; line-height: 1.5; text-decoration: none; }
    strong { color: #754908; text-decoration: underline; text-underline-offset: 3px; white-space: nowrap; }
  `]
})
export class DeveloperCreditComponent {
  private ui = inject(UiPrefsService);
  get credit() { return copyText(LOGIN_COPY, this.ui.language, 'devBy'); }
}
