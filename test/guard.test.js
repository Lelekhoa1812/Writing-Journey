const test = require('node:test');
const assert = require('node:assert/strict');
const { knownTraps, ungroundedNumbers, contradictions } = require('../services/guard');

test('a number absent from every source is reported, a sourced one is not', () => {
  const sources = 'PTE essay 200 to 300 words. The student wrote 20 out of 26.';
  assert.deepEqual(ungroundedNumbers('You scored 73 out of 90.', sources), ['73', '90']);
  assert.deepEqual(ungroundedNumbers('The essay needs 200 to 300 words, and 20 out of 26 is good.', sources), []);
});

test('small numbers and decimals under ten are never flagged', () => {
  assert.deepEqual(ungroundedNumbers('You have 7 minutes and 3 bullets, so 0.5 per bullet.', 'nothing'), []);
});

test('known traps catch a TOEFL section described as 0 to 5 and averaged', () => {
  const reply = 'The Writing section is reported on a 0 to 5 scale (0, 0.5, 1). The tasks are then averaged.';
  assert.equal(knownTraps(reply, 'TOEFL').length, 2);
  assert.deepEqual(knownTraps('Each task is rated 0 to 5. The section is reported on a 1 to 6 band.', 'TOEFL'), []);
  assert.deepEqual(knownTraps('The section is reported on a 0 to 5 scale.', 'IELTS'), []);
});

test('a PTE half-band claim is caught but a denial is not', () => {
  assert.equal(knownTraps('PTE summary traits are half-bands.', 'PTE').length, 1);
  assert.deepEqual(knownTraps('PTE traits are not half-bands like IELTS.', 'PTE'), []);
});

test('a fact-check quote that is not in the reply is ignored', async () => {
  const client = { complete: async () => ({ text: '{"contradictions":["The sky is green and the grass is blue."]}' }) };
  assert.deepEqual(await contradictions({ client, reply: 'The essay is scored out of 5 points.', facts: 'x' }), []);
  const hit = { complete: async () => ({ text: '{"contradictions":["The essay is scored out of 9 points."]}' }) };
  assert.deepEqual(await contradictions({ client: hit, reply: 'The essay is scored out of 9 points.', facts: 'x' }), ['The essay is scored out of 9 points.']);
});

test('repairTraps swaps a repeated TOEFL error for the published fact', () => {
  const { repairTraps } = require('../services/guard');
  const out = repairTraps('TOEFL iBT Writing is reported on a 0 to 5 band in half steps. Plan your time well.', 'TOEFL');
  assert.match(out, /1 to 6 band/);
  assert.match(out, /Plan your time well/);
  assert.equal(repairTraps('The section is reported on a 1 to 6 band.', 'TOEFL'), 'The section is reported on a 1 to 6 band.');
});
