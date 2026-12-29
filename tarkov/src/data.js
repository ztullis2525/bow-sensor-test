// Loads season, PvP or PvE data from tarkov.dev and turns it into the shapes the app uses.
const fs = require('fs');
const path = require('path');

const ORDER = require('./quest-order.json');

const HOST = 'https://json.tarkov.dev';
const MODES = ['pvp-season', 'regular', 'pve'];
const MAX_AGE = 60 * 60 * 1000;
const VERSION = 3;

async function get(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`tarkov.dev answered ${r.status}`);
  return (await r.json()).data;
}
async function download(mode) {
  const parts = ['items', 'tasks', 'maps', 'traders'];
  const all = await Promise.all(parts.flatMap((p) => [get(`${HOST}/${mode}/${p}`), get(`${HOST}/${mode}/${p}_en`)]));
  const raw = Object.fromEntries(parts.map((p, i) => [p, { data: all[i * 2], text: all[i * 2 + 1] }]));
  const [hideout, hideoutText, barters, crafts] = await Promise.all(['hideout', 'hideout_en', 'barters', 'crafts'].map((p) => get(`${HOST}/${mode}/${p}`)));
  Object.assign(raw, { hideout: { data: hideout, text: hideoutText }, barters, crafts });
  return raw;
}

const KIND = {
  ItemPropertiesWeapon: 'weapon', ItemPropertiesAmmo: 'ammo', ItemPropertiesMagazine: 'magazine',
  ItemPropertiesArmor: 'armor', ItemPropertiesChestRig: 'rig', ItemPropertiesBackpack: 'backpack',
  ItemPropertiesHeadphone: 'headset', ItemPropertiesMedKit: 'medkit', ItemPropertiesPainkiller: 'painkiller',
  ItemPropertiesSurgicalKit: 'surgery', ItemPropertiesPreset: 'preset',
};
const MONEY = new Set(['5449016a4bdc2d6f028b456f', '5696686a4bdc2da3298b456a', '569668774bdc2da2298b4568']);
// Flares and grenade launchers are not a main gun.
const NOT_GUNS = /^Caliber(26x75|40x46|40mmRU|30x29|20x1mm|127x108)/;
function kindOf(it) {
  const p = it.properties || {}, t = p.propertiesType;
  if (t === 'ItemPropertiesWeapon') return p.allowedAmmo?.length && !NOT_GUNS.test(p.caliber || '') ? 'weapon' : 'other';
  if (t === 'ItemPropertiesHelmet') return it.types.includes('helmet') && p.class > 0 ? 'helmet' : 'other';
  if (t === 'ItemPropertiesGrenade') return p.fragments > 0 ? 'grenade' : 'other';
  if (t === 'ItemPropertiesMedicalItem') return p.cures?.includes('HeavyBleeding') ? 'bleed' : 'other';
  return KIND[t] || 'other';
}

// What a quest needs first. tarkov.dev leaves this out for most quests, so the wiki's order fills it in.
function before(t) {
  const w = ORDER[t.id] || {};
  const known = (t.taskRequirements || []).map((r) => ({ id: r.task, done: r.status.every((s) => /^complete/.test(s)) }));
  const level = (t.traderRequirements || []).find((r) => r.requirementType === 'level' && r.trader === t.trader)?.value;
  return { after: known.length ? known : (w.after || []).map((id) => ({ id, done: !w.any && !w.accept })), any: !!w.any,
    traderLevel: w.ll || level || 0, traderQuests: w.n || 0 };
}

function shape(raw, levels = {}) {
  const { data: I, text: iText } = raw.items;
  const tText = raw.traders.text;
  const traders = {};
  for (const t of Object.values(raw.traders.data)) {
    traders[t.id] = { name: tText[t.name] || t.normalizedName, rates: t.levels.map((l) => l.payRate) };
  }
  const src = Object.values(I.items);

  // Trader prices are given for level 1; a higher level pays more.
  const sellOf = (it) => (it.sellToTrader || []).filter((s) => traders[s.trader] && s.priceRUB > 1).map((s) => {
    const { name, rates } = traders[s.trader];
    const lvl = Math.min(levels[name] || 1, rates.length);
    const up = rates[0] ? rates[lvl - 1] / rates[0] : 1;
    return { trader: name, rub: Math.floor(s.priceRUB * up), price: Math.floor(s.price * up), currency: s.currency };
  });
  const buyOf = (it) => (it.buyFromTrader || []).filter((b) => traders[b.trader]).map((b) => ({
    trader: traders[b.trader].name, level: b.minTraderLevel || 1, rub: b.priceRUB, limit: b.buyLimit || 0, task: b.taskUnlock || null,
  }));

  const presets = new Map();
  for (const p of src) {
    const base = p.properties?.propertiesType === 'ItemPropertiesPreset' && p.properties.baseItem;
    if (base) { if (!presets.has(base)) presets.set(base, []); presets.get(base).push(p); }
  }

  const items = src.map((it) => {
    const p = it.properties || {}, kind = kindOf(it), mine = presets.get(it.id) || [];
    const whole = mine.find((x) => x.properties.default), std = whole?.properties || {};
    // Without its preset a gun is a bare receiver and a plate carrier has no plates, so only whole ones count.
    const partial = mine.length > 0 || (p.slots || []).some((s) => s.required);
    const out = {
      id: it.id, name: iText[it.name] || it.normalizedName, shortName: iText[it.shortName] || '', kind,
      // A stash holds whole guns, so size and price come from the standard build, not the bare frame.
      w: whole?.width || it.width, h: whole?.height || it.height, icon: it.iconLink, basePrice: it.basePrice || 0,
      sell: whole?.sellToTrader?.length ? sellOf(whole) : sellOf(it), stack: it.stackMaxSize || 1,
      container: it.types.includes('container'), food: it.types.includes('provisions'), key: it.types.includes('keys'), money: MONEY.has(it.id),
      buy: partial ? mine.flatMap(buyOf) : buyOf(it),
    };
    if (kind === 'weapon') Object.assign(out, {
      ammo: p.allowedAmmo, ergo: std.ergonomics ?? p.ergonomics, recoil: std.recoilVertical ?? p.recoilVertical,
      auto: !!p.fireModes?.some((m) => m === 'fullauto'), rpm: p.fireRate || 0,
      mags: (p.slots || []).find((s) => s.nameId === 'mod_magazine')?.filters?.allowedItems || [],
    });
    else if (kind === 'ammo') Object.assign(out, { pen: p.penetrationPower, damage: p.damage, velocity: p.initialSpeed, pellets: p.projectileCount || 1 });
    else if (kind === 'magazine') Object.assign(out, { capacity: p.capacity || 0, ammo: p.allowedAmmo || [] });
    else if (['armor', 'rig', 'helmet'].includes(kind)) Object.assign(out, {
      cls: p.class || 0, durability: p.durability || 0, capacity: p.capacity || 0, blocksHeadset: !!(it.blocksHeadphones || p.blocksHeadset),
      plates: (p.armorSlots || []).some((s) => s.allowedPlates?.length),
    });
    else if (kind === 'backpack') out.capacity = p.capacity || 0;
    else if (kind === 'medkit') out.hp = p.hitpoints || 0;
    else if (kind === 'grenade') out.damage = p.fragments || 0;
    else if (kind === 'preset') out.base = p.baseItem;
    else if (p.uses) out.uses = p.uses;
    return out;
  });
  const nameOf = new Map(items.map((i) => [i.id, i.name]));

  const mText = raw.maps.text, slug = {};
  const flat = (p) => ({ x: p.x, z: p.z });
  const maps = Object.values(raw.maps.data.maps).map((m) => {
    slug[m.id] = m.normalizedName;
    const spots = (list) => (list || []).filter((s) => s.position).map((s) => [Math.round(s.position.x), Math.round(s.position.z)]);
    return { id: m.normalizedName, name: mText[m.name] || m.normalizedName, dots: [...spots(m.lootContainers), ...spots(m.spawns)],
      exits: [...(m.extracts || []).filter((e) => e.position).map((e) => ({ name: mText[e.name] || e.name, who: e.faction, ...flat(e.position) })),
        ...(m.transits || []).filter((e) => e.position).map((e) => ({ name: mText[e.description] || 'Transit', who: 'transit', ...flat(e.position) }))] };
  });

  const qText = raw.tasks.text;
  const tasks = Object.values(raw.tasks.data.tasks).map((t) => ({
    id: t.id, name: qText[t.name] || t.normalizedName, trader: traders[t.trader]?.name || '',
    faction: /^(USEC|BEAR)$/.test(t.factionName) ? t.factionName : '',
    ...before(t),
    objectives: t.objectives.map((o) => {
      const where = o.maps?.length ? o.maps : t.map ? [t.map] : [];
      const need = o.type === 'mark' ? [o.markerItem] : o.type === 'plantItem' ? o.items : o.type === 'useItem' ? o.useAny : [];
      return {
        id: o.id, type: o.type, text: qText[o.description] || o.type, optional: !!o.optional, count: o.count || 1,
        maps: [...new Set(where.map((m) => slug[m]).filter(Boolean))],
        found: !!o.foundInRaid,
        spots: [...(o.zones || []).filter((z) => z.position).map((z) => ({ map: slug[z.map], ...flat(z.position) })),
          ...(o.possibleLocations || []).flatMap((l) => (l.positions || []).map((p) => ({ map: slug[l.map], ...flat(p) })))].filter((s) => s.map),
        needs: ['giveItem', 'plantItem'].includes(o.type) ? o.items || [] : o.type === 'mark' ? [o.markerItem] : [],
        // When any of several items will do, one name is enough.
        bring: need?.length && nameOf.has(need[0]) ? [{ name: nameOf.get(need[0]) + (need.length > 1 ? ' (or similar)' : ''), count: o.count || 1 }] : [],
        keys: (o.requiredKeys || []).map((any) => any.map((k) => nameOf.get(k)).filter(Boolean).join(' or ')).filter(Boolean),
      };
    }),
  })).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));

  const hideout = {};
  for (const st of Object.values(raw.hideout?.data || {})) for (const l of st.levels) for (const r of l.itemRequirements) {
    if (!MONEY.has(r.item)) hideout[r.item] = (hideout[r.item] || 0) + r.count;
  }

  const station = {}, hText = raw.hideout?.text || {}, stations = [];
  for (const st of Object.values(raw.hideout?.data || {})) station[st.id] = { name: hText[st.name] || st.normalizedName, levels: st.levels.length };
  const questName = new Map(tasks.map((t) => [t.id, t.name]));
  const quest = (id) => (id ? questName.get(id) || 'a quest' : '');
  const inputs = (list) => list.map((r) => ({ id: r.item, count: r.count, tool: !!r.attributes?.tool, note: r.attributes?.minLevel ? `level ${r.attributes.minLevel} or higher` : '' }));
  const barters = (raw.barters || []).filter((b) => traders[b.trader]).map((b) => ({ id: b.id, trader: traders[b.trader].name, level: b.minTraderLevel || 1,
    quest: quest(b.taskUnlock), limit: b.buyLimit || 0, in: inputs(b.requiredItems), out: { id: b.offeredItem.item, count: b.offeredItem.count } }));
  const crafts = (raw.crafts || []).filter((c) => station[c.station] && c.productItem && !c.requiredQuestItems?.length && !c.gameEditions?.length).map((c) => ({ id: c.id, station: station[c.station].name, level: c.level,
    quest: quest(c.taskUnlock), minutes: Math.round(c.duration / 60), in: inputs(c.requiredItems), out: { id: c.productItem.item, count: c.productItem.count } }));
  for (const s of Object.values(station)) if (crafts.some((c) => c.station === s.name)) stations.push(s);

  const sellers = new Set(items.flatMap((i) => i.sell.map((s) => s.trader)));
  const shops = new Set(items.flatMap((i) => i.buy.map((b) => b.trader)));
  return { items: items.filter((i) => i.kind !== 'preset'), tasks, maps, hideout, barters, crafts, stations, presets: items.filter((i) => i.kind === 'preset'),
    traders: Object.values(traders).filter((t) => sellers.has(t.name) || shops.has(t.name))
      .map((t) => ({ name: t.name, levels: t.rates.length, buys: sellers.has(t.name) })) };
}

async function loadGame(mode, dir, force) {
  if (!MODES.includes(mode)) mode = MODES[0];
  const f = path.join(dir, `prices-${mode}.json`);
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(f, 'utf8')); if (saved.version !== VERSION) saved = null; } catch { /* none yet */ }
  if (saved && !force && Date.now() - saved.fetched < MAX_AGE) return { raw: saved.raw, fetched: saved.fetched, stale: false };
  try {
    const raw = await download(mode), fetched = Date.now();
    shape(raw); // Never save something the app cannot read.
    fs.writeFileSync(`${f}.tmp`, JSON.stringify({ version: VERSION, fetched, raw }));
    fs.renameSync(`${f}.tmp`, f);
    return { raw, fetched, stale: false };
  } catch (e) {
    if (saved) return { raw: saved.raw, fetched: saved.fetched, stale: true };
    throw new Error(`Could not load prices from tarkov.dev. Check your internet, then press Refresh prices. (${e.message})`);
  }
}

module.exports = { loadGame, shape, download, MODES };
