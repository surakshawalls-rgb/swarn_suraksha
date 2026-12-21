require('fake-indexeddb/auto');
const test = require('node:test');
const assert = require('node:assert/strict');
const { DiaryStore, validContent, block } = require('../../.test-build/diary/features/diary/diary-store.js');

test('partitioned queue survives restart, rejects stale acknowledgements and parallel edits', async () => {
  const first = new DiaryStore();
  const entry = { partition: 'a/personal', pending: true, note: { id: 'abc', mutation: 'one', version: 0 } };
  await first.write(entry);
  await first.close();
  const next = new DiaryStore();
  assert.deepEqual(await next.read('a/personal'), [entry]);
  assert.deepEqual(await next.read('a/shop'), []);
  assert.deepEqual(await next.read('b/personal'), []);
  await assert.rejects(next.write(entry));
  await assert.rejects(next.write({ ...entry, pending: false }, 'two'));
  await next.write({ ...entry, pending: false, note: { ...entry.note, version: 1 } }, 'one');
  await next.write({ ...entry, pending: false });
  const [saved] = await next.read(entry.partition);
  assert.equal(saved.pending, false);
  assert.equal(saved.note.version, 1);
  await next.close();
});
test('rejects malformed documents and unknown formats', () => {
  const doc = {
    format: 1,
    title: 'सोना',
    tags: '',
    color: '#abc',
    pinned: false,
    folder: 'notes',
    blocks: [block()],
  };
  assert.ok(validContent(doc));
  assert.ok(!validContent({ ...doc, format: 2 }));
  assert.ok(!validContent({ ...doc, blocks: [null] }));
});
