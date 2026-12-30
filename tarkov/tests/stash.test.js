const test = require('node:test');
const assert = require('node:assert');
const { applyReading, applyTasks, trusted } = require('../src/stash');

const TOP = 0.0736, TRACK = 0.7958;
const bar = (from) => [TOP + from * TRACK / 3, TOP + (from + 1) * TRACK / 3]; // A stash three screens long.
const see = (id, pic, y, count = 1, place = 'stash') => ({ id, name: id, icon: '', count, sure: true, pic, y: TOP + y * TRACK, place });
const counts = (r) => Object.fromEntries(r.owned.map((o) => [o.id, o.count]));
const start = () => applyReading([], [see('gun', 0, 0.2), see('bolts', 0, 0.8), see('bolts', 1, 0.5), see('ledx', 2, 0.5), see('vest', 0, 0.4, 1, 'worn')],
  [{ bar: bar(0) }, { bar: bar(1) }, { bar: bar(2) }]).owned;

test('one part of the stash: adds what is new there, removes what is gone there, leaves the rest', () => {
  assert.deepEqual(counts({ owned: start() }), { gun: 1, bolts: 2, ledx: 1, vest: 1 });
  const r = applyReading(start(), [see('bolts', 0, 0.8), see('key', 0, 0.3), see('vest', 0, 0.4, 1, 'worn')], [{ bar: bar(0) }]);
  assert.deepEqual(counts(r), { bolts: 2, ledx: 1, vest: 1, key: 1 });
  assert.deepEqual([r.added, r.removed], [[{ name: 'key', n: 1 }], [{ name: 'gun', n: 1 }]]);
});

test('nothing is removed where a window hides the stash, or where no scroll bar shows the place', () => {
  assert.equal(applyReading(start(), [see('key', 0, 0.3)], [{ bar: bar(0), covered: true }]).removed.length, 0);
  assert.equal(applyReading(start(), [see('key', 0, 0.3)], [{ bar: null }]).removed.length, 0);
});

test('items added by hand go once the whole stash has been seen without them', () => {
  const old = [{ id: 'ghost', name: 'ghost', count: 2 }];
  const a = applyReading(old, [see('gun', 0, 0.2)], [{ bar: bar(0) }]);
  assert.equal(counts(a).ghost, 2);
  const b = applyReading(a.owned, [see('ledx', 1, 0.5)], [{ bar: bar(1) }, { bar: bar(2) }], { seen: a.spans });
  assert.deepEqual(counts(b), { gun: 1, ledx: 1 });
  // Selling one by hand first does not confuse the next reading.
  const sold = start().map((o) => (o.id === 'bolts' ? { ...o, count: 1 } : o));
  assert.equal(counts(applyReading(sold, [see('gun', 0, 0.2), see('bolts', 0, 0.8)], [{ bar: bar(0) }])).bolts, 1);
});

test('quests: finished ones leave only when the whole list was seen', () => {
  const tasks = [{ id: 'a', name: 'Debut' }, { id: 'b', name: 'Shortage' }, { id: 'c', name: 'Supplier' }];
  assert.deepEqual(applyTasks(['a', 'b'], [], ['b', 'c'], [], tasks, true), { added: ['c'], removed: ['a'], active: ['b', 'c'], finished: ['a'] });
  assert.deepEqual(applyTasks(['a', 'b'], [], ['c'], [], tasks, false).active, ['a', 'b', 'c']);
  assert.deepEqual(applyTasks(['a', 'b'], [], ['c'], ['Debutt'], tasks, true).removed, ['b'], 'a name it could not read is not a finished quest');
});

test('old items Auto has not seen are not used, but ones you add yourself are', () => {
  const old = [{ id: 'oldgun', name: 'oldgun', count: 1 }, { id: 'gun', name: 'gun', count: 1 }];
  const r = applyReading(old, [see('gun', 0, 0.2)], [{ bar: bar(0) }]);
  assert.deepEqual(trusted([...r.owned, { id: 'bought', count: 1, ok: true }]).map((o) => o.id), ['gun', 'bought']);
  assert.equal(trusted(old).length, 2, 'without Auto everything counts');
});
