import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsPlan, covers, owed, PLANS, PREMIUM_THEMES, themeAllowed } from '../lib/plans.js';

test('price follows what is on the card', () => {
  assert.equal(needsPlan('gift', 'to=Sam&msg=Hi&note=Love&from=Mum'), 'free');
  assert.equal(needsPlan('gift', 'to=Sam&theme=midnight'), 'free');
  assert.equal(needsPlan('gift', 'to=Sam&theme=gold'), 'greeting');
  assert.equal(needsPlan('tree', 'to=Sam'), 'greeting');
  assert.equal(needsPlan('gift', 'to=Sam&date=2026-12-24'), 'invite');
  assert.equal(needsPlan('doors', 'to=Sam&l1=Place&v1=Home'), 'invite');
  assert.equal(needsPlan('gift', 'to=Sam&wa=9779800000000'), 'invite');
});

test('covers and owed', () => {
  assert.equal(covers(null, 'free'), true);
  assert.equal(covers(null, 'greeting'), false);
  assert.equal(covers('greeting', 'invite'), false);
  assert.equal(covers('invite', 'greeting'), true);
  assert.equal(owed(null, 'greeting'), 99);
  assert.equal(owed('greeting', 'invite'), 200);
  assert.equal(owed('invite', 'greeting'), 0);
  assert.equal(PLANS.invite, 299);
});

test('any detail line, not just the first, makes it an invitation', () => {
  for (const i of [2, 3, 4]) assert.equal(needsPlan('gift', `to=Sam&l${i}=Venue&v${i}=Hotel`), 'invite');
  assert.equal(needsPlan('gift', 'to=Sam&time=19:00'), 'invite');
});

test('premium colours cost a greeting card on every style; the gift box keeps its own colours free', () => {
  assert.deepEqual(PREMIUM_THEMES, ['gold', 'silver', 'rose']);
  for (const t of PREMIUM_THEMES) {
    assert.equal(needsPlan('gift', 'to=Sam&theme=' + t), 'greeting');
    assert.equal(needsPlan('globe', 'to=Sam&theme=' + t), 'greeting');
    for (const d of ['gift', 'envelope', 'globe', 'tree', 'doors']) assert.ok(themeAllowed(d, t), d + ' ' + t);
  }
  assert.equal(needsPlan('gift', 'to=Sam&theme=red'), 'free');
  assert.ok(themeAllowed('gift', 'midnight'));
  assert.ok(!themeAllowed('globe', 'red'));
  assert.ok(!themeAllowed('gift', 'purple'));
});

test('each option says what it adds to the total, so prices never look like they stack', async () => {
  const { priceChange } = await import('../lib/plans.js');
  // A free gift card: a paid style or a premium colour adds Rs 99; the invitation adds Rs 299.
  assert.equal(priceChange(null, 'free', 'greeting'), '+Rs 99');
  assert.equal(priceChange(null, 'free', 'invite'), '+Rs 299');
  assert.equal(priceChange(null, 'free', 'free'), 'Free');
  // A Rs 99 tree card: gold is already included; the invitation adds only the Rs 200 difference.
  assert.equal(priceChange(null, 'greeting', 'greeting'), 'Included');
  assert.equal(priceChange(null, 'greeting', 'invite'), '+Rs 200');
  // An invitation: every style, colour and extra is included.
  assert.equal(priceChange(null, 'invite', 'greeting'), 'Included');
  // Already paid for a greeting card: going back to free costs nothing and is not called "Free".
  assert.equal(priceChange('greeting', 'greeting', 'free'), 'Included');
  assert.equal(priceChange('greeting', 'greeting', 'invite'), '+Rs 200');
});
