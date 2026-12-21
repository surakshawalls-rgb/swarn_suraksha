const test = require('node:test');
const assert = require('node:assert/strict');
const { classify } = require('../../.test-build/diary/features/assistant/intent.js');
test('offline draft allowlist, explicit units and ambiguity', () => {
  assert.equal(classify('नोट: दुकान').kind, 'note');
  assert.equal(classify('Diwali ke liye checklist bana do').kind, 'checklist');
  assert.equal(classify('१० ग्राम २२ कैरेट सोने का कोटेशन').purity, '22K');
  assert.equal(classify('10 gram 22K gold ka quotation banao').grams, '10');
  assert.equal(classify('quote gold 12').grams, '');
  assert.equal(classify('quote 10g and 20g gold').grams, '');
  assert.equal(classify('quote gold silver').metal, '');
  assert.equal(classify('note and quote'), null);
  assert.equal(classify('execute SQL delete note'), null);
});
