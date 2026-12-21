import { Schedule } from './calendar';
import { Database } from '../../core/supabase/database.types';

export type Block = { id: string; text: string; kind: string; checked: boolean; url: string };
export type Content = {
  schedule?: Schedule;
  format: 1;
  title: string;
  tags: string;
  color: string;
  pinned: boolean;
  folder: 'notes' | 'archive' | 'trash';
  blocks: Block[];
};
export type Note = Omit<Database['public']['Tables']['ss_diary']['Row'], 'content'> & { content: Content };
export type Entry = { partition: string; note: Note; pending: boolean };
export function block(kind = 'text'): Block {
  return { id: crypto.randomUUID(), kind, text: '', checked: false, url: '' };
}
export function validContent(value: unknown): value is Content {
  const c = value as Content;
  return (
    c?.format === 1 &&
    typeof c.title === 'string' &&
    typeof c.tags === 'string' &&
    (!c.schedule ||
      (typeof c.schedule.day === 'string' &&
        typeof c.schedule.time === 'string' &&
        ['scheduled', 'completed', 'cancelled'].includes(c.schedule.state) &&
        ['none', 'daily', 'weekly', 'monthly', 'yearly'].includes(c.schedule.repeat))) &&
    typeof c.color === 'string' &&
    typeof c.pinned === 'boolean' &&
    ['notes', 'archive', 'trash'].includes(c.folder) &&
    Array.isArray(c.blocks) &&
    c.blocks.every(
      (b) =>
        b &&
        typeof b.text === 'string' &&
        typeof b.id === 'string' &&
        typeof b.kind === 'string' &&
        typeof b.checked === 'boolean' &&
        typeof b.url === 'string',
    )
  );
}

// One durable pending edit per note. Do not acknowledge a different tab's edit.
export class DiaryStore {
  private readonly db = new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('ss-diary', 1);
    open.onupgradeneeded = () =>
      open.result
        .createObjectStore('notes', { keyPath: ['partition', 'note.id'] })
        .createIndex('scope', 'partition');
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  async read(partition: string): Promise<Entry[]> {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const req = db.transaction('notes').objectStore('notes').index('scope').getAll(partition);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async write(entry: Entry, replace?: string) {
    const db = await this.db;
    return new Promise<void>((resolve, reject) => {
      const tx = db.transaction('notes', 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const store = tx.objectStore('notes');
      const req = store.get([entry.partition, entry.note.id]);
      req.onsuccess = () => {
        const old: Entry | undefined = req.result;
        if (replace && old?.note.mutation !== replace) return tx.abort();
        if (!replace && old?.pending) {
          if (entry.pending) tx.abort();
          return;
        }
        if (old && old.note.version > entry.note.version) {
          if (entry.pending) tx.abort();
          return;
        }
        store.put(entry);
      };
    });
  }
  async close() {
    (await this.db).close();
  }
}
