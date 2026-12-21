import { Component, inject, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { workspaceFlags } from '../../core/workspace-flags';
import { DiaryComponent } from '../diary/diary.component';
import { QuotationsComponent } from '../quotations/quotations.component';
import { WorkspaceService } from '../dashboard/workspace.service';
import { classify, Intent } from './intent';

@Component({
  standalone: true,
  imports: [FormsModule, DiaryComponent, QuotationsComponent],
  styles: [
    `
      :host {
        display: block;
        padding: 16px;
        margin: auto;
        max-width: 52rem;
      }
      textarea,
      button,
      select {
        border: 1px solid #ae884a88;
        border-radius: 12px;
        background: transparent;
        color: inherit;
        padding: 12px;
        min-height: 44px;
      }
      textarea {
        display: block;
        width: 100%;
        margin: 16px 0;
      }
      button {
        margin: 8px;
      }
    `,
  ],
  template: `
    <h1>Swarna AI</h1>
    <p>On-device draft helper · No external AI service. Use your keyboard microphone for dictation.</p>
    @if (!opened) {
      <select aria-label="Language" [(ngModel)]="lang">
        <option value="en">English</option>
        <option value="hi">हिन्दी</option>
        <option value="mix">Hinglish</option>
      </select>
      <textarea
        maxlength="2000"
        rows="5"
        aria-label="Request"
        [placeholder]="copy[lang][0]"
        [(ngModel)]="text"
        (ngModelChange)="intent = null; checked = false"
      ></textarea>
      <button (click)="review()">{{ copy[lang][1] }}</button>
      @if (intent; as i) {
        <h2>{{ i.kind }}</h2>
        <p>{{ i.text }}</p>
        @if (i.kind === 'quote') {
          <p>
            {{ i.metal || 'Choose metal' }} · {{ i.grams || 'Choose weight' }} g ·
            {{ i.purity || 'Choose purity' }} · Enter rates and GST manually.
          </p>
        }
        @if (i.kind === 'event') {
          <p>Choose an exact date and time in the editor.</p>
        }
        @if (enabled(i)) {
          <button (click)="opened = true">{{ copy[lang][2] }}</button>
        } @else {
          <p>This feature is disabled or the metal needs clarification.</p>
        }
      } @else if (checked) {
        <p role="status">{{ copy[lang][3] }}</p>
      }
    } @else if (intent; as i) {
      @if (i.kind === 'quote') {
        <ss-quotations [initial]="i" />
      } @else {
        <ss-diary [initial]="i" />
      }
    }
  `,
})
export class AssistantComponent implements OnDestroy {
  lang: 'en' | 'hi' | 'mix' = 'en';
  text = '';
  intent: Intent | null = null;
  opened = false;
  checked = false;
  copy = {
    en: [
      'Note: Order new boxes',
      'Review',
      'Open editable draft',
      'Specify one note, checklist, meeting or estimate.',
    ],
    hi: ['नोट: नए डिब्बे मंगाएं', 'जाँचें', 'ड्राफ्ट खोलें', 'एक नोट, सूची, मीटिंग या कोटेशन चुनें।'],
    mix: [
      '10 gram 22K gold ka quotation banao',
      'Check karein',
      'Draft kholen',
      'Ek note, checklist, meeting ya quotation chunein.',
    ],
  };
  private sub = inject(WorkspaceService).activeWorkspace$.subscribe(() => {
    this.text = '';
    this.intent = null;
    this.checked = this.opened = false;
  });
  ngOnDestroy() {
    this.sub.unsubscribe();
  }
  review() {
    this.intent = classify(this.text);
    this.checked = true;
  }
  enabled(i: Intent) {
    return i.kind === 'quote'
      ? workspaceFlags.quotations && !!i.metal
      : workspaceFlags.diary && (i.kind !== 'event' || workspaceFlags.calendar);
  }
}
