process.env.UPSTASH_REDIS_REST_URL = '';
process.env.UPSTASH_REDIS_REST_TOKEN = '';
process.env.NEON_POSTGRES_URL = '';
process.env.DATABASE_URL = '';

const crypto = require('crypto');
const test = require('node:test');
const assert = require('node:assert/strict');

const store = require('../services/store');
const { getTaskConfig } = require('../services/examConfig');
const { reserveTheme } = require('../services/orchestrator');

test('only one caller wins a theme claim, and a different theme is still open', async () => {
  const results = await Promise.all([
    store.claimTheme('claim-test', 'harbour'),
    store.claimTheme('claim-test', 'harbour'),
    store.claimTheme('claim-test', 'harbour'),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(await store.claimTheme('claim-test', 'river'), true);
});

test('simultaneous reservations for IELTS Task 2 each get a different topic', async () => {
  // Pin the random pick so every parallel request first chooses the same topic. Without a claim they would all collide.
  const originalRandomInt = crypto.randomInt;
  crypto.randomInt = () => 0;
  try {
    const task = getTaskConfig('IELTS', 2, 'academic');
    const picks = await Promise.all(Array.from({ length: 6 }, () => reserveTheme('IELTS', task)));
    const themes = picks.map((pick) => `${pick.listKey}:${pick.theme}`);
    assert.equal(new Set(themes).size, themes.length, `duplicate topics: ${themes.join(' | ')}`);
  } finally {
    crypto.randomInt = originalRandomInt;
  }
});
