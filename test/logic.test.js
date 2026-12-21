import test from 'node:test';
import assert from 'node:assert/strict';
import { targets, dietOk, weekly } from '../server/logic.js';
import { lookup, valid } from '../server/estimator.js';

test('targets', () => assert.equal(targets({ height: 162, weight: 55, goal: 'lean' }).protein_g, 99));

test('diet filter', () => {
  const egg = { name: 'Egg Bhurji', isVeg: false };
  assert.ok(dietOk(egg, 'egg'));
  assert.ok(!dietOk(egg, 'veg'));
  assert.ok(!dietOk({ name: 'Chicken Egg Roll', isVeg: false }, 'egg'));
  assert.ok(!dietOk({ name: 'Eggless Chicken Wrap', isVeg: false }, 'egg'));
});

test('lookup is schema valid; bad ranges rejected', () => {
  assert.ok(valid(lookup('Chicken Dum Biryani')));
  assert.ok(valid(lookup('Mystery Special')));
  assert.equal(lookup('Mystery Special').confidence, 'low');
  assert.ok(!valid({ ...lookup('Idli'), protein_min_g: 50 }));
});

test('lookup matches whole words', () => {
  assert.equal(lookup('Veggie Burger').confidence, 'low');
  assert.equal(lookup('Boiled Eggs (4 pcs)').protein_min_g, 22);
  assert.equal(lookup('Sprouts Chaat').protein_min_g, 9);
  assert.ok(!dietOk({ name: 'Egg and Bacon Roll', isVeg: false }, 'egg'));
});

test('weekly', () => {
  const now = new Date();
  const d = weekly([{ time: now.toISOString(), total: 100, items: [{ quantity: 2, estimate: { protein_min_g: 10, protein_max_g: 10 } }] }], 40, now);
  assert.equal(d.length, 7);
  assert.equal(d[6].protein, 20);
  assert.equal(d[6].rupeesPerG, 5);
});
