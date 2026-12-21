import { Component, Input, OnDestroy, inject, ChangeDetectorRef, HostListener } from '@angular/core';
import { SupabaseService } from '../../core/supabase/supabase.service';
import { AuthService } from '../../core/auth/auth.service';
import type { Note } from './diary-store';

type Clip = { id: string; ext: string; blob: Blob };
type Remote = { id: string; path: string; ready: boolean };

@Component({
  selector: 'ss-diary-audio',
  standalone: true,
  styles: [
    `
      button {
        color: inherit;
        background: transparent;
        border: 1px solid var(--edge);
        background: var(--wash);
        font: 600 13px 'DM Sans',sans-serif;
        border-radius: 10px;
        min-height: 40px;
        padding: 6px 10px;
        margin: 3px 3px 3px 0;
      }
      audio {
        max-width: 100%;
      }
    `,
  ],
  template: `
    <button (click)="load()" [disabled]="busy">Voice notes</button>
    @if (open) {
      <p role="status">{{ message }}</p>
      @for (item of remote; track item.id) {
        @if (item.ready) {
          <button [disabled]="busy" (click)="play(item)">Play recording {{ $index + 1 }}</button>
        } @else {
          <span>Incomplete upload</span>
        }
        @if (editable) {
          <button [disabled]="busy" (click)="remove(item)">Delete recording</button>
        }
      }
      @if (url) {
        <audio controls [src]="url"></audio>
      }
      @if (editable) {
        @if (recorder) {
          <span>{{ seconds }} / 600 s</span>
          <button (click)="pause()">{{ recorder.state === 'paused' ? 'Resume' : 'Pause' }}</button>
          <button (click)="stop()">Stop</button>
        } @else if (clip) {
          <button [disabled]="busy" (click)="upload()">Upload recording</button>
          <button [disabled]="busy" (click)="discard()">Discard local recording</button>
        } @else {
          <button [disabled]="busy || remote.length >= 5" (click)="record()">
            Record · up to 10 min / 20 MB
          </button>
        }
      }
    }
  `,
})
export class DiaryAudioComponent implements OnDestroy {
  @Input({ required: true }) note!: Note;
  @Input() editable = false;
  private client = inject(SupabaseService).client!;
  private user = inject(AuthService).user!.id;
  private cd = inject(ChangeDetectorRef);
  private bucket = this.client.storage.from('ss-diary-audio');
  private timer?: number;
  private destroyed = false;
  private db?: IDBDatabase;
  open = false;
  busy = false;
  message = '';
  remote: Remote[] = [];
  recorder?: MediaRecorder;
  seconds = 0;
  clip?: Clip;
  url = '';
  private get key() {
    return [this.user, this.note.business_id ?? 'personal', this.note.id];
  }
  private async cache(mode: 'read' | 'save' | 'clear') {
    if (!this.db)
      this.db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('ss-diary-clips', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('clips');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    const tx = this.db.transaction('clips', 'readwrite');
    const store = tx.objectStore('clips');
    const result =
      mode === 'read'
        ? store.get(this.key)
        : mode === 'save'
          ? store.add(this.clip, this.key)
          : store.delete(this.key);
    return new Promise<Clip | undefined>((resolve, reject) => {
      tx.oncomplete = () => resolve(mode === 'read' ? result.result : undefined);
      tx.onabort = () => reject(tx.error);
    });
  }
  private async run(task: () => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.message = '';
    try {
      await task();
    } catch {
      this.message = 'Action failed. Check permissions, storage and connection, then retry.';
    } finally {
      this.busy = false;
      if (!this.destroyed) this.cd.markForCheck();
    }
  }
  private preview(value: string) {
    if (this.url.startsWith('blob:')) URL.revokeObjectURL(this.url);
    this.url = value;
  }
  private async refresh() {
    const { data, error } = await this.client
      .from('ss_diary_audio')
      .select('id,path,ready')
      .eq('note_id', this.note.id);
    if (error) throw error;
    this.remote = data;
  }
  load() {
    this.open = true;
    return this.run(async () => {
      if (this.editable) {
        this.clip ??= await this.cache('read');
        if (this.clip && !this.destroyed) this.preview(URL.createObjectURL(this.clip.blob));
      }
      await this.refresh();
    });
  }
  record() {
    return this.run(async () => {
      const mime = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((m) =>
        globalThis.MediaRecorder?.isTypeSupported(m),
      );
      if (!mime || !navigator.mediaDevices) {
        this.message = 'Recording unavailable on this device. Text notes remain available.';
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const release = () => stream.getTracks().forEach((t) => t.stop());
      if (this.destroyed) {
        release();
        return;
      }
      try {
        const rec = new MediaRecorder(stream, { mimeType: mime });
        const parts: Blob[] = [];
        let bytes = 0;
        this.seconds = 0;
        rec.ondataavailable = (e) => {
          bytes += e.data.size;
          parts.push(e.data);
          if (bytes >= 20971520) this.stop();
        };
        rec.onstop = async () => {
          release();
          window.clearInterval(this.timer);
          this.recorder = undefined;
          if (!bytes || bytes > 20971520) this.message = 'Recording empty or larger than 20 MB.';
          else {
            const blob = new Blob(parts, { type: mime });
            this.clip = { id: crypto.randomUUID(), ext: mime.split('/')[1], blob };
            if (!this.destroyed) this.preview(URL.createObjectURL(blob));
            this.busy = true;
            try {
              await this.cache('save');
              this.message = 'Saved on device. Upload when connected.';
            } catch {
              this.message = 'Recording only in memory. Upload before leaving.';
            } finally {
              this.busy = false;
              if (this.destroyed) this.db?.close();
            }
          }
          if (!this.destroyed) this.cd.markForCheck();
        };
        rec.start(1000);
        this.recorder = rec;
        this.timer = window.setInterval(() => {
          if (rec.state === 'recording' && ++this.seconds >= 600) this.stop();
          this.cd.markForCheck();
        }, 1000);
      } catch (error) {
        release();
        throw error;
      }
    });
  }
  pause() {
    if (this.recorder?.state === 'recording') this.recorder.pause();
    else if (this.recorder?.state === 'paused') this.recorder.resume();
  }
  @HostListener('window:pagehide')
  stop() {
    if (this.recorder && this.recorder.state !== 'inactive') this.recorder.stop();
  }
  private async action(id: string, ext: string, op: string) {
    const { data, error } = await this.client.rpc('ss_audio_action', {
      p_id: id,
      p_note: this.note.id,
      p_action: op,
      p_ext: ext,
    });
    if (error || !data) throw error;
    return data;
  }
  upload() {
    return this.run(async () => {
      const { id, ext, blob } = this.clip!;
      const path = await this.action(id, ext, 'reserve');
      const { error } = await this.bucket.upload(path, blob, { contentType: blob.type, upsert: false });
      // A retry can encounter a previously uploaded object after a lost response.
      if (error && String(error.statusCode) !== '409') throw error;
      await this.action(id, ext, 'confirm');
      await this.clear();
      await this.refresh();
    });
  }
  private async clear() {
    await this.cache('clear');
    this.clip = undefined;
    this.preview('');
  }
  discard() {
    if (confirm('Discard this local recording?')) void this.run(() => this.clear());
  }
  play(item: Remote) {
    return this.run(async () => {
      const { data, error } = await this.bucket.createSignedUrl(item.path, 300);
      if (error) throw error;
      this.preview(data.signedUrl);
    });
  }
  remove(item: Remote) {
    if (!confirm('Delete this recording from the diary?')) return;
    void this.run(async () => {
      const { error } = await this.bucket.remove([item.path]);
      if (error) throw error;
      await this.action(item.id, item.path.split('.').pop()!, 'forget');
      this.preview('');
      await this.refresh();
    });
  }
  ngOnDestroy() {
    this.destroyed = true;
    window.clearInterval(this.timer);
    if (this.recorder) this.stop();
    else this.db?.close();
    this.preview('');
  }
}
