import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needsPlan, covers, owed, PLANS, PREMIUM_THEMES, themeAllowed } from '../lib/plans.js';

test('price follows what is on the card', () => {
  assert.equal(needsPlan('gift', 'to=Sam&msg=Hi&note=Love&from=Mum'), 'free');
  assert.equal(needsPlan('gift', 'to=Sam&theme=midnight'), 'free');
  assert.equal(needsPlan('gift', 'to=Sam&theme=gold'), 'greeting');
  assert.equal(needsPlan('tree', 'to=Sam'), 'greeting');
  // Invitation details (date, time, details, photo, replies) are free: only the style and colour cost.
  assert.equal(needsPlan('gift', 'to=Sam&date=2026-12-24'), 'free');
  assert.equal(needsPlan('doors', 'to=Sam&l1=Place&v1=Home'), 'greeting');
  assert.equal(needsPlan('gift', 'to=Sam&wa=9779800000000'), 'free');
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

test('no card ever needs the old Rs 299 invitation package', () => {
  const all = 'to=Sam&date=2026-12-24&time=19:00&photo=https://x.test/p.jpg&wa=9779800000000&mail=a@b.co&l1=A&v1=B&l2=C&v2=D&l3=E&v3=F&l4=G&v4=H';
  assert.equal(needsPlan('gift', all), 'free');
  assert.equal(needsPlan('tree', all + '&theme=gold'), 'greeting');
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
  // A free gift card: a paid style or a premium colour adds Rs 99.
  assert.equal(priceChange(null, 'free', 'greeting'), '+Rs 99');
  assert.equal(priceChange(null, 'free', 'free'), 'Free');
  // A Rs 99 tree card: gold is already included.
  assert.equal(priceChange(null, 'greeting', 'greeting'), 'Included');
  // Already paid for a greeting card: going back to free costs nothing and is not called "Free".
  assert.equal(priceChange('greeting', 'greeting', 'free'), 'Included');
  // A card paid at the old Rs 299 invitation price keeps everything included.
  assert.equal(priceChange('invite', 'greeting', 'greeting'), 'Included');
});

test('the Santa layout is part of the Rs 99 greeting card, on any style', () => {
  assert.equal(needsPlan('gift', 'to=Sam&layout=santa'), 'greeting');
  assert.equal(needsPlan('globe', 'to=Sam&layout=santa'), 'greeting');
  assert.equal(needsPlan('gift', 'to=Sam&layout=classic'), 'free');
});
