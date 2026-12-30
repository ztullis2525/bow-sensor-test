const test = require('node:test');
const assert = require('node:assert');
const { sellList } = require('../src/sell');
const { buildKit } = require('../src/kit');
const { rankMaps } = require('../src/maps');
const { matchItem, matchTask } = require('../src/match');
const { shape } = require('../src/data');

const item = (id, kind, x = {}) => ({ id, name: id, shortName: id, kind, w: 1, h: 1, sell: [], buy: [], basePrice: 0, ...x });
const sold = (trader, rub, level = 1, task = null) => ({ trader, rub, level, task, limit: 0 });
const gun = (id, x) => item(id, 'weapon', { ammo: ['bad', 'good'], mags: ['mag'], ergo: 40, recoil: 80, rpm: 600, auto: true, ...x });
const base = [
  gun('ak'), item('bad', 'ammo', { pen: 10, damage: 60 }), item('good', 'ammo', { pen: 45, damage: 50 }),
  item('mag', 'magazine', { capacity: 30, ammo: ['bad', 'good'] }),
];
const by = (k, slot) => k.kit.find((x) => x.slot === slot);

test('sell list is dearest first and finds the best trader', () => {
  const items = [item('a', 'other', { sell: [{ trader: 'P', rub: 5 }, { trader: 'T', rub: 9 }] }),
    item('b', 'other', { w: 2, h: 2, sell: [{ trader: 'P', rub: 20 }] }), item('unsellable', 'other')];
  assert.deepEqual(sellList(items).map((r) => [r.id, r.trader, r.rub]), [['b', 'P', 20], ['a', 'T', 9]]);
  assert.equal(sellList(items, { sort: 'slot' })[0].id, 'a');
  assert.deepEqual(sellList(items, { trader: 'T' }).map((r) => r.id), ['a']);
});

test('in raid, uses only what you have and buys nothing', () => {
  const items = base.map((i) => ({ ...i, buy: [sold('P', 1)] }));
  const k = buildKit(items, [{ id: 'ak' }, { id: 'mag', count: 2 }, { id: 'bad', count: 60 }], { budget: 1e6, inRaid: true });
  assert.equal(by(k, 'Ammo').id, 'bad'); assert.equal(by(k, 'Magazines').count, 2);
  assert.equal(k.total, 0); assert.deepEqual(k.shopping, []);
});

test('ammo for a gun still shows when no spare magazine was seen', () => {
  const k = buildKit(base, [{ id: 'ak' }, { id: 'good', count: 120 }], { inRaid: true });
  assert.equal(by(k, 'Ammo').id, 'good'); assert.ok(k.missing.includes('Spare magazines'));
});

test('buys better ammo when the trader level allows it, counting what you own', () => {
  const items = base.map((i) => (i.id === 'good' ? { ...i, buy: [sold('P', 500, 3)] } : i.id === 'mag' ? { ...i, buy: [sold('P', 1000)] } : i));
  const own = [{ id: 'ak' }, { id: 'mag', count: 1 }, { id: 'good', count: 20 }, { id: 'bad', count: 90 }];
  const hi = buildKit(items, own, { budget: 1e5, traders: { P: 3 } });
  assert.equal(by(hi, 'Ammo').id, 'good'); assert.equal(by(hi, 'Ammo').need, 70);
  assert.equal(hi.total, 2 * 1000 + 70 * 500);
  assert.equal(by(buildKit(items, own, { budget: 1e5, traders: { P: 2 } }), 'Ammo').id, 'bad');
});

test('never spends over budget and never lists task locked offers', () => {
  const items = [...base.map((i) => ({ ...i, buy: [sold('P', 900)] })), item('vest', 'armor', { cls: 6, buy: [sold('P', 10, 1, 'task')] })];
  const k = buildKit(items, [], { budget: 50000 });
  assert.ok(k.total <= 50000); assert.ok(k.missing.includes('Body armor'));
});

test('armored rig and body armor are never worn together', () => {
  const items = [item('vest', 'armor', { cls: 4 }), item('prig', 'rig', { cls: 5, capacity: 20 }), item('rig', 'rig', { cls: 0, capacity: 16 })];
  const own = items.map((i) => ({ id: i.id }));
  const k = buildKit(items, own, {});
  assert.equal(by(k, 'Armored rig').id, 'prig'); assert.ok(!by(k, 'Body armor') && !by(k, 'Rig'));
  const k2 = buildKit([{ ...items[0], cls: 6 }, items[1], items[2]], own, {});
  assert.equal(by(k2, 'Body armor').id, 'vest'); assert.equal(by(k2, 'Rig').id, 'rig');
});

const obj = (id, maps, x = {}) => ({ id, type: 'visit', text: id, maps, count: 1, optional: false, ...x });
const maps = [{ id: 'customs', name: 'Customs' }, { id: 'woods', name: 'Woods' }, { id: 'factory', name: 'Factory' }, { id: 'night-factory', name: 'Night Factory' }];
test('best map is the one that finishes the most tasks', () => {
  const tasks = [
    { id: '1', name: '1', trader: 'P', objectives: [obj('a', ['customs']), obj('a2', [], { type: 'giveItem' })] },
    { id: '2', name: '2', trader: 'P', objectives: [obj('b', ['customs'])] },
    { id: '3', name: '3', trader: 'P', objectives: [obj('c', ['woods']), obj('d', ['customs'])] },
    { id: '4', name: '4', trader: 'P', objectives: [obj('e', ['woods'])] },
  ];
  const r = rankMaps(tasks, maps, ['1', '2', '3']);
  assert.deepEqual(r.map((m) => [m.id, m.finish, m.tasks]), [['customs', 2, 3], ['woods', 0, 1]]);
  assert.equal(rankMaps(tasks, maps, ['1', '2', '3'], ['d'])[1].finish, 1);
  assert.deepEqual(rankMaps(tasks, maps, []), []);
});
test('day and night versions of a map count once', () => {
  const r = rankMaps([{ id: '1', name: '1', trader: '', objectives: [obj('a', ['factory', 'night-factory'])] }], maps, ['1']);
  assert.deepEqual(r.map((m) => m.name), ['Factory']);
});

test('names from a screenshot find the right item and task', () => {
  const items = [item('1', 'medkit', { name: 'Salewa first aid kit', shortName: 'Salewa' }), item('2', 'other', { name: 'Sewing kit', shortName: 'SewKit' })];
  assert.equal(matchItem({ label: 'Salewa', fullName: 'Salewa first-aid kit' }, items).item.id, '1');
  assert.equal(matchItem({ label: 'Zzz', fullName: 'Something else' }, items), null);
  const t = [{ name: 'Gunsmith - Part 1' }, { name: 'Gunsmith - Part 11' }, { name: 'Gunsmith - Part 2' }];
  assert.equal(matchTask('Gunsmith – Part 11', t).name, 'Gunsmith - Part 11');
  assert.equal(matchTask('Gunsmith - Part 3', t), null);
});

test('bare receivers are not offered, and trader level raises the price', () => {
  const P = { id: 'p', name: 'pn', levels: [{ payRate: 0.4 }, { payRate: 0.5 }] };
  const offer = (n) => [{ trader: 'p', priceRUB: n, minTraderLevel: 1, buyLimit: 1 }];
  const it = (id, o) => ({ id, name: id, shortName: id, types: [], width: 1, height: 1, ...o });
  const raw = {
    traders: { data: { p: P }, text: { pn: 'Prapor' } }, maps: { data: { maps: {} }, text: {} }, tasks: { data: { tasks: {} }, text: {} },
    items: { text: {}, data: { items: {
      g: it('g', { types: ['gun'], properties: { propertiesType: 'ItemPropertiesWeapon', allowedAmmo: ['x'], slots: [{ required: true }] }, buyFromTrader: offer(100),
        sellToTrader: [{ trader: 'p', priceRUB: 400, price: 400, currency: 'RUB' }] }),
      s: it('s', { properties: { propertiesType: 'ItemPropertiesPreset', baseItem: 'g', default: true }, buyFromTrader: offer(300) }) } } },
  };
  const g = shape(raw, { Prapor: 2 }).items.find((i) => i.id === 'g');
  assert.deepEqual(g.buy.map((b) => b.rub), [300]); assert.equal(g.sell[0].rub, 500);
});

test('a stash scan keeps one picture per scroll stop and ends when you stop', () => {
  const { createScan, MAX_SHOTS } = require('../src/scan');
  const view = (n) => Array.from({ length: 50 }, (_, i) => ((i * 37 + n * 53) % 200) + 20);
  const s = createScan(0); let t = 0, kept = 0, stop = false;
  const show = (n, times) => { for (let i = 0; i < times && !stop; i++) { const r = s.add(view(n), t += 400); kept += r.keep; stop = r.stop; } };
  show(0, 3); show(1, 3); show(2, 3);
  assert.equal(kept, 3); assert.equal(stop, false);
  show(2, 30); assert.equal(kept, 3); assert.equal(stop, true); assert.equal(s.allDark(), false);
  const fast = createScan(0); let n = 0, r;
  do { r = fast.add(view(n), n * 400); n++; } while (!r.stop);
  assert.ok(n > MAX_SHOTS);
  const black = createScan(0); black.add(new Array(50).fill(0), 1); assert.equal(black.allDark(), true);
});

test('reads the answer from Claude and reports failures', () => {
  const { parseResult } = require('../src/vision');
  const line = (o) => `{"type":"system"}\nnoise\n${JSON.stringify({ type: 'result', ...o })}\n`;
  assert.deepEqual(parseResult(line({ is_error: false, structured_output: { tasks: ['A'] } })), { tasks: ['A'] });
  assert.throws(() => parseResult(line({ is_error: true, result: 'Usage limit reached' })), /Usage limit reached/);
  assert.throws(() => parseResult(''), /Try again/);
});

test('make space sells by trader, worst use of room first, and keeps what matters', () => {
  const { makeSpace } = require('../src/space');
  const s = (trader, rub) => ({ sell: [{ trader, rub }] });
  const items = [item('junk', 'other', { ...s('Skier', 1000), w: 2, h: 2 }), item('gem', 'other', s('Skier', 9000)), item('case', 'other', { ...s('Ragman', 1e6), container: true }),
    item('bolts', 'other', s('Mechanic', 50)), item('flash', 'other', s('Mechanic', 70)), item('rock', 'other'), item('cash', 'other', { money: true }), gun('ak', s('Mechanic', 9999)), item('good', 'ammo', { ...s('Mechanic', 5), stack: 60 })];
  const task = (id, need, after = []) => ({ id, name: `T${id}`, after, objectives: [{ id: `o${id}`, count: 1, needs: [need] }] });
  const r = makeSpace({ items, owned: [['junk', 1], ['gem', 1], ['case', 1], ['bolts', 5], ['flash', 3], ['rock', 1], ['cash', 5], ['ak', 2], ['good', 90]].map(([id, count]) => ({ id, count })),
    tasks: [task('1', 'flash'), task('2', 'gem', [{ id: '9', done: true }]), { ...task('9', 'none'), after: [{ id: '8', done: true }] }, task('8', 'none')], active: ['1'], hideout: { bolts: 2 }, kit: [{ slot: 'Weapon', id: 'ak', own: 1 }] });
  assert.deepEqual(r.sell.map((x) => [x.trader, x.items.map((i) => [i.id, i.count])]), [['Mechanic', [['bolts', 3], ['flash', 2], ['ak', 1]]], ['Skier', [['junk', 1], ['gem', 1]]]]);
  assert.deepEqual(r.keep.map((x) => [x.id, x.count]), [['case', 1], ['flash', 1], ['ak', 1], ['good', 90]]);
  assert.deepEqual(r.maybe.map((x) => [x.id, x.count]), [['bolts', 2]]);
  assert.deepEqual(r.nobody.map((x) => x.id), ['rock']);
});

test('quests you are past are ignored, and the next ones are held for', () => {
  const { finishedTasks, questItems } = require('../src/quests');
  const q = (id, after, need) => ({ id, name: id, after: after.map((x) => ({ id: x, done: true })), objectives: [{ id: `o${id}`, count: 2, needs: [need] }] });
  const tasks = [q('a', [], 'ia'), q('b', ['a'], 'ib'), q('c', ['b'], 'ic'), q('d', ['c'], 'id'), q('e', ['d'], 'ie')];
  assert.deepEqual([...finishedTasks(tasks, ['c'])].sort(), ['a', 'b']);
  const keys = (g) => [[...g.now.keys()], [...g.soon.keys()]];
  assert.deepEqual(keys(questItems(tasks, ['b'])), [['ib'], ['ic', 'id']]); // two ahead, not three
  assert.deepEqual(keys(questItems(tasks, [], { finished: ['c'] })), [[], ['id', 'ie']]);
  assert.equal(questItems(tasks, ['c'], { done: ['oc'] }).now.size, 0);
  // Quests with no quest before them open at a trader level, after some of that level's quests.
  const gated = [[1, 0], [2, 0], [2, 2], [2, 5], [3, 0]].map(([traderLevel, traderQuests]) => {
    const n = `${traderLevel}-${traderQuests}`; return { ...q(n, [], n), trader: 'P', traderLevel, traderQuests };
  });
  assert.deepEqual(keys(questItems(gated, [], { traders: { P: 2 } })), [[], ['2-0', '2-2']]);
  assert.deepEqual(keys(questItems(gated, ['2-0'], { finished: ['2-2'], traders: { P: 2 } })), [['2-0'], []]);
  // Either of two quests opens it.
  const either = [q('x', [], 'ix'), q('y', [], 'iy'), { ...q('z', ['x', 'y'], 'iz'), any: true }];
  assert.deepEqual(keys(questItems(either, ['x'])), [['ix'], ['iz']]);
});

test('the name printed on a gun beats the guessed full name', () => {
  const gun = (id, shortName, name) => ({ ...item(id, 'weapon'), shortName, name });
  const items = [gun('n', 'AK-74N', 'Kalashnikov AK-74N 5.45x39 assault rifle'), gun('m', 'AK-74M', 'Kalashnikov AK-74M 5.45x39 assault rifle')];
  for (const [label, id] of [['AK-74N', 'n'], ['AK-74M', 'm']]) assert.equal(matchItem({ label, fullName: items[id === 'n' ? 1 : 0].name, kind: 'weapon' }, items).item.id, id);
});

test('a full name is enough when the label is cut off', () => {
  const items = [{ ...item('cms', 'surgery'), name: 'CMS surgical kit', shortName: 'CMS' }, { ...item('x', 'other'), name: 'Something else', shortName: 'Ssx' }];
  assert.equal(matchItem({ label: 'S', fullName: 'CMS surgical kit', kind: 'other' }, items).item.id, 'cms');
});

test('trades: counts what your items sell for, and holds back quest items', () => {
  const { tradeList, pickTrades, betterThanSelling } = require('../src/trades');
  const it = (id, rub, buy = []) => item(id, 'other', { sell: rub ? [{ trader: 'T', rub }] : [], buy });
  const game = { items: [it('bolt', 1000), it('tool', 9000), it('vest', 50000, [sold('R', 60000)]), it('nut', 500, [sold('P', 700)])], presets: [],
    barters: [{ id: 'b1', trader: 'R', level: 1, quest: '', in: [{ id: 'bolt', count: 3 }], out: { id: 'vest', count: 1 } },
      { id: 'b2', trader: 'R', level: 3, quest: '', in: [{ id: 'bolt', count: 1 }], out: { id: 'vest', count: 1 } }],
    crafts: [{ id: 'c1', station: 'Workbench', level: 1, quest: '', minutes: 90, in: [{ id: 'nut', count: 2 }, { id: 'tool', count: 1, tool: true }], out: { id: 'bolt', count: 4 } }] };
  const rows = tradeList(game, [{ id: 'bolt', count: 3 }, { id: 'tool', count: 1 }], { hideout: { Workbench: 1 } });
  const b1 = rows.find((r) => r.id === 'b1'), c1 = rows.find((r) => r.id === 'c1');
  assert.deepEqual([b1.cost, b1.gain, b1.saves, b1.ready], [3000, 47000, 57000, true]);
  assert.deepEqual([c1.cost, c1.gain, c1.ready, c1.short], [1400, 2600, false, 1]); // The tool is not used up.
  assert.deepEqual(pickTrades(rows).map((r) => r.id), ['b1']);
  assert.equal(betterThanSelling(rows).get('bolt').id, 'b1');
  const held = tradeList(game, [{ id: 'bolt', count: 3 }], { keep: new Map([['bolt', 2]]) });
  assert.equal(betterThanSelling(held).size, 0);
});

test('ammo: best round you can get now is marked', () => {
  const { ammoFor } = require('../src/ammo');
  const items = [gun('ak'), item('bad', 'ammo', { pen: 25, damage: 60, buy: [sold('P', 90)] }), item('good', 'ammo', { pen: 45, damage: 50, buy: [sold('P', 900, 4)] })];
  const game = { items, tasks: [], barters: [], crafts: [] };
  const best = (o) => ammoFor(game, 'ak', [], o).find((r) => r.best).id;
  assert.equal(best({}), 'bad'); assert.equal(best({ traders: { P: 4 } }), 'good');
  assert.deepEqual(ammoFor(game, 'ak', []).map((r) => r.beats), [4, 2]);
});

test('quest map: pins only open steps on that map, and merges day and night', () => {
  const { questMap } = require('../src/questmap');
  const maps = [{ id: 'factory', name: 'Factory', dots: [], exits: [{ name: 'Gate 3', who: 'pmc', x: 0, z: 0 }] }, { id: 'night-factory', name: 'Night Factory', dots: [], exits: [{ name: 'Gate 3', who: 'pmc', x: 1, z: 0 }] }];
  const spot = (map) => ({ map, x: 5, z: 5 });
  const tasks = [{ id: 't', name: 'T', trader: 'P', objectives: [
    { id: 'o1', type: 'visit', text: 'go', maps: ['factory'], spots: [spot('factory'), spot('night-factory')] },
    { id: 'o2', type: 'visit', text: 'done one', maps: ['factory'], spots: [spot('factory')] },
    { id: 'o3', type: 'shoot', text: 'kill', maps: ['factory'], spots: [] }, { id: 'o4', type: 'giveItem', text: 'menu', maps: [], spots: [] }] }];
  const m = questMap('factory', tasks, maps, ['t'], ['o2']);
  assert.deepEqual([m.steps.length, m.steps[0].spots.length, m.nowhere.map((s) => s.id), m.exits.length], [1, 1, ['o3'], 1]);
});
