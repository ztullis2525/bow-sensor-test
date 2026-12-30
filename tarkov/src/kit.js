// Builds the best kit from what you own, then lists what to buy for the gaps.
const MAGS = 3;

// Past 55 penetration a round already goes through the best armor.
const ammoScore = (a) => Math.min(55, a.pen) * 1.3 + Math.min(120, a.damage * (a.pellets || 1)) * 0.25 + (a.velocity || 0) / 60;
// A gun that is not full auto fires about as fast as you can click; bolt actions are far slower.
const speed = (g) => (g.auto ? g.rpm : Math.min(g.rpm, 300));
const gunScore = (g) => (g.ergo || 0) / 8 + speed(g) / 30 - (g.recoil || 0) / 25;
const armorScore = (a) => a.cls * 100 + (a.durability || 0) / 2;

const classNote = (a) => `Class ${a.cls}${a.plates ? ' with its plates in' : ''}`;

function buildKit(items, owned, opts = {}) {
  const { traders = {}, budget = 0, inRaid = false } = opts;
  const byId = new Map(items.map((i) => [i.id, i]));
  const have = new Map();
  for (const o of owned) if (byId.has(o.id)) have.set(o.id, (have.get(o.id) || 0) + (o.count || 1));
  let left = inRaid ? 0 : budget;

  // Cheapest offer open to you. Offers locked behind a task are left out: we cannot tell if you did it.
  const offer = (it) => {
    if (inRaid) return null;
    const ok = it.buy.filter((b) => !b.task && (traders[b.trader] ?? 1) >= b.level);
    return ok.sort((a, b) => a.rub - b.rub)[0] || null;
  };
  const kit = [], buy = [], missing = [];
  const take = (slot, it, count, note) => {
    const own = Math.min(count, have.get(it.id) || 0);
    const need = count - own;
    if (own) have.set(it.id, have.get(it.id) - own);
    kit.push({ slot, id: it.id, name: it.name, shortName: it.shortName, icon: it.icon, count: own + need, own, need, note });
    if (need) {
      // Several of these can be over a trader's buy limit; the screen shows the limit.
      const o = offer(it);
      buy.push({ slot, id: it.id, name: it.name, icon: it.icon, count: need, trader: o.trader, level: o.level,
        limit: o.limit || 0, each: o.rub, total: o.rub * need });
      left -= o.rub * need;
    }
  };
  const ofKind = (kind, test = () => true) => items.filter((i) => i.kind === kind && test(i));
  const mine = (kind, test) => ofKind(kind, test).filter((i) => have.get(i.id) > 0);
  const top = (list, score) => list.reduce((a, b) => (!a || score(b) > score(a) ? b : a), null);

  // Money held back so the cheap basics later in the list can still be bought.
  const floor = new Map();
  const hold = (slot, kind, test) => {
    if (mine(kind, test).length) return;
    const cheapest = Math.min(...ofKind(kind, test).map((i) => offer(i)?.rub ?? Infinity));
    if (cheapest < Infinity) floor.set(slot, cheapest);
  };
  const spendable = () => Math.max(left - [...floor.values()].reduce((a, b) => a + b, 0), left / 2);

  // Best owned; else the best one a trader sells within this slot's share of the money.
  const pick = (slot, kind, score, share, test) => {
    floor.delete(slot);
    const own = top(mine(kind, test), score);
    if (own) { take(slot, own, 1); return own; }
    const cap = Math.min(spendable(), budget * share);
    const shop = top(ofKind(kind, test).filter((i) => { const o = offer(i); return o && o.rub <= cap; }), score);
    if (shop) { take(slot, shop, 1); return shop; }
    missing.push(slot);
    return null;
  };

  const plain = (i) => !i.cls, plated = (i) => i.cls > 0;
  if (!inRaid) {
    if (!mine('rig', plated).length) { hold('Body armor', 'armor'); hold('Rig', 'rig', plain); }
    hold('Helmet', 'helmet'); hold('Headset', 'headset'); hold('Backpack', 'backpack'); hold('Medkit', 'medkit');
    hold('Heavy bleed', 'bleed'); hold('Painkiller', 'painkiller');
  }

  // ---- Gun, magazines and ammo are chosen together.
  const gunMoney = Math.min(spendable(), budget * 0.55);
  const plan = (gun, gunCost) => {
    let best = null;
    for (const ammoId of gun.ammo) {
      const ammo = byId.get(ammoId);
      if (!ammo) continue;
      const fits = gun.mags.map((m) => byId.get(m)).filter((m) => m && (!m.ammo.length || m.ammo.includes(ammoId)));
      // Your own gun may already hold a magazine the screenshot cannot show, so ammo alone is a last resort.
      const options = gun.mags.length ? [...fits, ...(gunCost ? [] : [null])] : [null];
      for (const mag of options) {
        const ownMags = mag ? have.get(mag.id) || 0 : 0;
        const magOffer = mag && offer(mag);
        const nMags = mag ? (magOffer ? MAGS : Math.min(MAGS, ownMags)) : 0;
        if (mag && !nMags) continue;
        const loose = !mag && gun.mags.length > 0;
        const want = mag ? nMags * mag.capacity : loose ? 60 : 40;
        const ownAmmo = have.get(ammoId) || 0;
        const ammoOffer = offer(ammo);
        const rounds = ammoOffer ? want : Math.min(want, ownAmmo);
        if (!rounds) continue;
        const cost = gunCost + (mag ? Math.max(0, nMags - ownMags) * (magOffer ? magOffer.rub : 0) : 0)
          + Math.max(0, rounds - ownAmmo) * (ammoOffer ? ammoOffer.rub : 0);
        if (cost > gunMoney) continue;
        // Big magazines help up to 60 rounds; past that they are slow and heavy.
        const score = ammoScore(ammo) + gunScore(gun) + (mag ? Math.min(60, mag.capacity) / 6 + nMags * 2 : 0)
          - 70 * (1 - rounds / want) - (loose ? 40 : 0) - (budget ? (cost / budget) * 10 : 0);
        if (!best || score > best.score) best = { gun, ammo, mag, nMags, rounds, score, cost };
      }
    }
    return best;
  };
  const better = (list) => top(list.filter(Boolean), (p) => p.score);
  // A gun it could not read clearly is used only when there is no other.
  const unsure = new Set(owned.filter((o) => o.sure === false).map((o) => o.id)), guns = mine('weapon'), clear = guns.filter((g) => !unsure.has(g.id));
  let set = better(clear.map((g) => plan(g, 0))) || (clear.length ? null : better(guns.map((g) => plan(g, 0))));
  if (!set && !inRaid && !guns.length) {
    set = better(ofKind('weapon').map((g) => {
      const o = offer(g);
      return o && o.rub <= budget * 0.5 ? plan(g, o.rub) : null;
    }));
  }
  if (set) {
    take('Weapon', set.gun, 1);
    if (set.mag) take('Magazines', set.mag, set.nMags);
    else if (set.gun.mags.length) { kit[kit.length - 1].note = 'Check that it has a magazine in it'; missing.push('Spare magazines'); }
    take('Ammo', set.ammo, set.rounds, `${set.ammo.pen} penetration, ${set.ammo.damage}${set.ammo.pellets > 1 ? ` x ${set.ammo.pellets}` : ''} damage`);
  } else {
    const gun = top(clear.length ? clear : guns, gunScore);
    if (gun) { take('Weapon', gun, 1, 'No usable ammo and magazine found for this gun'); missing.push('Magazines', 'Ammo'); }
    else missing.push('Weapon');
  }

  // ---- Body armor with a plain rig, or an armored rig: never both.
  const vest = top(mine('armor'), armorScore), armRig = top(mine('rig', plated), armorScore);
  if (armRig && (!vest || armorScore(armRig) > armorScore(vest))) take('Armored rig', armRig, 1, classNote(armRig));
  else {
    const a = pick('Body armor', 'armor', armorScore, 0.3);
    if (a) kit[kit.length - 1].note = classNote(a);
    pick('Rig', 'rig', (i) => i.capacity, 0.1, plain);
  }

  const helmet = pick('Helmet', 'helmet', armorScore, 0.15);
  if (helmet) kit[kit.length - 1].note = `Class ${helmet.cls}`;
  if (helmet && helmet.blocksHeadset) kit[kit.length - 1].note += ', no headset fits under it';
  else pick('Headset', 'headset', (i) => i.basePrice, 0.1);
  pick('Backpack', 'backpack', (i) => i.capacity, 0.1);
  pick('Medkit', 'medkit', (i) => i.hp, 0.08);
  pick('Heavy bleed', 'bleed', (i) => (i.uses || 1), 0.03);
  pick('Painkiller', 'painkiller', (i) => i.uses || 1, 0.05);
  pick('Surgery kit', 'surgery', (i) => i.uses || 1, 0.08);
  pick('Grenade', 'grenade', (i) => i.damage || 1, 0.05);

  const shops = new Map();
  for (const b of buy) {
    if (!shops.has(b.trader)) shops.set(b.trader, { trader: b.trader, total: 0, items: [] });
    const s = shops.get(b.trader); s.items.push(b); s.total += b.total;
  }
  return { kit, missing, shopping: [...shops.values()].sort((a, b) => b.total - a.total),
    total: buy.reduce((s, b) => s + b.total, 0), left };
}

module.exports = { buildKit };
