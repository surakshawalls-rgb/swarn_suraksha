import {MonthComponent} from './month.component';
import { Input, OnInit, ViewChild, ElementRef } from '@angular/core';
import type { Intent } from '../assistant/intent';
import { FollowUpComponent } from './follow-up.component';
import { ActivatedRoute } from '@angular/router';
import { indiaDay, occurs, overdue } from './calendar';
import { DiaryAudioComponent } from './diary-audio.component';
import { workspaceFlags } from '../../core/workspace-flags';
import { Component, OnDestroy, HostListener, inject, ChangeDetectorRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Database } from '../../core/supabase/database.types';
import { CommonModule } from '@angular/common';
import { combineLatest, Subscription } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { WorkspaceService, BusinessWorkspace } from '../dashboard/workspace.service';
import { block, DiaryStore, Entry, Note, validContent } from './diary-store';

@Component({
  selector: 'ss-diary',
  standalone: true,
  imports: [CommonModule, FormsModule, DiaryAudioComponent, FollowUpComponent, MonthComponent],
  templateUrl: './diary.html',
  styleUrl: './diary.scss',
})
export class DiaryComponent implements OnDestroy, OnInit {
  @Input() initial?: Intent;
  @ViewChild('editor') editor?: ElementRef<HTMLElement>;
  ngOnInit() {
    const i = this.initial;
    if (!i) return;
    this.edit();
    const c = this.draft!.content;
    c.blocks = i.text
      .split(/\n/)
      .map((text) => ({ ...block(i.kind === 'checklist' ? 'check' : 'text'), text }));
    if (i.kind === 'event') {
      this.schedule(this.draft!);
      c.schedule!.day = '';
    }
  }
  readonly flags = workspaceFlags;
  readonly todayDate = indiaDay();
  calendar = inject(ActivatedRoute).snapshot.data['calendar'] === true;
  day = indiaDay();
  overdue = overdue;
  schedule(n: Note) {
    n.content.schedule = { day: this.day, time: '', repeat: 'none', state: 'scheduled' };
  }
  private auth = inject(AuthService);
  private workspace = inject(WorkspaceService);
  private cd = inject(ChangeDetectorRef);
  private store = new DiaryStore();
  private sub: Subscription;
  private epoch = 0;
  private uid = '';
  private partition = '';
  business: BusinessWorkspace | null = null;
  shared = false;
  busy = false;
  ready = false;
  status = '';
  entries: Entry[] = [];
  conflicts = new Map<string, Note>();
  draft?: Note;
  query = '';
  folder = 'notes';
  grid = true;
  showFilters = false;
  sortTitle = false;
  kind = '';
  block = block;
  kinds = ['text', 'heading', 'bold', 'italic', 'underline', 'bullet', 'number', 'link', 'check'];
  constructor() {
    this.sub = combineLatest([this.auth.session$, this.workspace.activeWorkspace$]).subscribe(
      ([session, business]) => {
        const uid = session?.user.id ?? '';
        if (this.uid === uid && this.business?.id === business?.id && this.business?.role === business?.role)
          return;
        this.uid = uid;
        this.business = business;
        this.scope(this.calendar && !!business);
      },
    );
  }
  ngOnDestroy() {
    this.epoch++;
    this.sub.unsubscribe();
    void this.store.close().catch(() => {});
  }
  scope(shared: boolean) {
    this.epoch++;
    this.shared = shared;
    this.partition = this.uid + '/' + (shared ? this.business?.id : 'personal');
    this.entries = [];
    this.conflicts.clear();
    this.draft = undefined;
    this.query = '';
    this.status = '';
    this.ready = this.busy = false;
    if (this.uid && (!shared || this.business)) void this.sync();
  }
  get visible() {
    const q = this.query.trim().toLocaleLowerCase();
    return this.entries
      .filter(
        ({ note: { content: c } }) =>
          c.folder === this.folder &&
          (!this.calendar || (c.schedule && occurs(c.schedule, this.day))) &&
          (!this.kind || c.blocks.some((b) => b.kind === this.kind)) &&
          [c.title, c.tags, ...c.blocks.map((b) => b.text)].join(' ').toLocaleLowerCase().includes(q),
      )
      .sort(
        ({ note: a }, { note: b }) =>
          (this.calendar
            ? (a.content.schedule?.time ?? '').localeCompare(b.content.schedule?.time ?? '')
            : 0) ||
          Number(b.content.pinned) - Number(a.content.pinned) ||
          (this.sortTitle
            ? a.content.title.localeCompare(b.content.title)
            : b.updated_at.localeCompare(a.updated_at)),
      );
  }
  canEdit(n: Note) {
    return (
      n.author_id === this.uid || (this.shared && ['owner', 'admin'].includes(this.business?.role ?? ''))
    );
  }
  async useServer(local: Note, server: Note) {
    if (this.busy || !confirm('Discard your pending edit and keep the server version?')) return;
    const epoch = this.epoch;
    this.busy = true;
    try {
      await this.store.write({ partition: this.partition, note: server, pending: false }, local.mutation);
      if (this.epoch !== epoch) return;
      this.busy = false;
      await this.sync();
    } catch {
      if (this.epoch === epoch) {
        this.status = 'Refresh to see the latest changes.';
        this.busy = false;
        this.cd.markForCheck();
      }
    }
  }
  edit(note?: Note) {
    this.draft = note
      ? structuredClone(note)
      : {
          id: crypto.randomUUID(),
          business_id: this.shared ? this.business!.id : null,
          author_id: this.uid,
          mutation: crypto.randomUUID(),
          version: 0,
          updated_at: new Date().toISOString(),
          content: {
            format: 1,
            title: '',
            tags: '',
            pinned: false,
            color: '#bc9046',
            folder: 'notes',
            blocks: [block()],
          },
        };
    if (this.calendar && !note) this.schedule(this.draft);
    if (this.calendar) requestAnimationFrame(() => this.editor?.nativeElement.scrollIntoView({block:'start'}));
  }
  async save(note: Note, replace?: string) {
    if (this.busy || !this.ready) return;
    const epoch = this.epoch;
    const copy = structuredClone(note);
    copy.mutation = crypto.randomUUID();
    copy.updated_at = new Date().toISOString();
    this.busy = true;
    try {
      await this.store.write({ partition: this.partition, note: copy, pending: true }, replace);
      if (epoch !== this.epoch) return;
      this.draft = undefined;
      this.busy = false;
      await this.sync();
    } catch {
      if (epoch === this.epoch) {
        this.busy = false;
        this.status = 'Could not queue this edit. Check storage or refresh for other edits.';
        this.cd.markForCheck();
      }
    }
  }
  @HostListener('window:online')
  async sync() {
    const client = this.workspace.client;
    if (!client || !this.uid || this.busy) return;
    const epoch = this.epoch,
      partition = this.partition,
      uid = this.uid;
    const bid = this.shared ? this.business!.id : null;
    this.busy = true;
    this.status = 'Syncing…';
    try {
      const local = await this.store.read(partition);
      if (epoch !== this.epoch) return;
      if (!bid) {
        this.entries = local;
        this.ready = true;
        this.cd.markForCheck();
      } else {
        const member = await client.rpc('is_business_member', { target_business_id: bid });
        if (epoch !== this.epoch) return;
        if (member.error || member.data !== true) throw Error('Access unavailable');
      }
      const remote = new Map<string, Note>();
      for (let start = 0; ; start += 100) {
        const query = client
          .from('ss_diary')
          .select('*')
          .order('id')
          .range(start, start + 99);
        const { data, error } = await (bid
          ? query.eq('business_id', bid)
          : query.is('business_id', null).eq('author_id', uid));
        if (epoch !== this.epoch) return;
        if (error) throw error;
        for (const row of data) {
          if (!validContent(row.content)) throw Error('Unsupported note');
          remote.set(row.id, { ...row, content: row.content });
        }
        if (data.length < 100) break;
      }
      this.conflicts.clear();
      let failed = false;
      for (const { note: n, pending } of local) {
        if (!pending) continue;
        if (epoch !== this.epoch || this.auth.user?.id !== uid) return;
        const { data, error } = await client
          .rpc('ss_save_diary', {
            p_id: n.id,
            p_business: bid,
            p_content: n.content,
            p_version: n.version,
            p_mutation: n.mutation,
            p_actor: uid,
          })
          .single<Database['public']['Tables']['ss_diary']['Row']>();
        if (epoch !== this.epoch) return;
        if (error || !data || !validContent(data.content)) {
          failed = true;
          const current = remote.get(n.id);
          if (error?.message === 'diary_conflict' && current) this.conflicts.set(n.id, current);
          if (bid && error?.code === '42501') {
            this.entries = [];
            this.ready = false;
            throw error;
          }
          continue;
        }
        const saved = { ...data, content: data.content };
        await this.store.write({ partition, note: saved, pending: false }, n.mutation);
        remote.set(n.id, saved);
      }
      if (!bid)
        for (const note of remote.values()) await this.store.write({ partition, note, pending: false });
      const rows = await this.store.read(partition);
      if (epoch !== this.epoch) return;
      const pending = rows.filter((e) => e.pending);
      this.entries = bid
        ? [
            ...pending,
            ...Array.from(remote.values())
              .filter((n) => !pending.some((e) => e.note.id === n.id))
              .map((note) => ({ partition, note, pending: false })),
          ]
        : rows;
      this.ready = true;
      this.status = failed ? 'Some edits need attention. Retry sync.' : pending.length ? 'Pending' : 'Synced';
    } catch {
      if (epoch === this.epoch) {
        if (bid) {
          this.ready = false;
          this.entries = [];
          this.draft = undefined;
        }
        this.status = bid
          ? 'Business access requires a connection. Queued edits are retained.'
          : 'Sync unavailable. Check connection and local storage.';
      }
    } finally {
      if (epoch === this.epoch) {
        this.busy = false;
        this.cd.markForCheck();
      }
    }
  }
}
