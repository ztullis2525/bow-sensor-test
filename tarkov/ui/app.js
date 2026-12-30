/* global app */
const $ = (s) => document.querySelector(s);
const rub = (n) => `${Math.round(n).toLocaleString('en-US')} ₽`;
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === 'class') e.className = v; else e[k] = v; }
  e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
  return e;
}
const icon = (src) => el('img', { class: 'ic', src: src || '', alt: '', loading: 'lazy', onerror() { this.style.visibility = 'hidden'; } });

let S, info, allTasks = [], rows = [], shown = 0, unticked = new Set();
function say(text) { $('#msg').textContent = text || ''; $('#msg').hidden = !text; }
const guard = (f) => async (...a) => { try { await f(...a); } catch (e) { say(e.message.replace(/^Error: /, '')); } };
const save = async (patch) => { S = await app.setState(patch); };

const MODE_NAMES = { 'pvp-season': 'Season', regular: 'PvP', pve: 'PvE' };

const load = guard(async (force) => {
  $('#refresh').disabled = true; $('#age').textContent = 'Loading prices…';
  try {
    const got = await app.load(force);
    if (!got) return;
    info = got;
    say(info.stale ? 'Could not reach tarkov.dev, so these are saved prices.' : '');
    $('#age').textContent = `Prices from ${new Date(info.fetched).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
    const keep = $('#trader').value;
    $('#trader').replaceChildren(el('option', { value: '', textContent: 'Best trader' }), ...info.traders.filter((t) => t.buys).map((t) => el('option', { textContent: t.name, value: t.name })));
    $('#trader').value = info.traders.some((t) => t.buys && t.name === keep) ? keep : '';
    allTasks = await app.tasks();
    drawLevels(); drawTasks();
    await Promise.all([drawSell(), drawKit(), drawMaps(), drawSpace(), drawGuns(), drawTrades()]);
  } catch (e) {
    info = null; allTasks = []; rows = [];
    $('#age').textContent = 'No prices loaded';
    $('#rows').replaceChildren(); $('#count').textContent = ''; $('#more').hidden = true;
    drawTasks(); $('#ranked').replaceChildren(); $('#kitList').replaceChildren(); $('#shop').replaceChildren(); $('#space').replaceChildren();
    throw e;
  } finally { $('#refresh').disabled = false; }
});

// ---- Sell
let sellRun = 0;
const drawSell = guard(async () => {
  if (!info) return;
  const run = ++sellRun;
  const got = await app.sell({ search: $('#q').value, trader: $('#trader').value, sort: $('#sort').value });
  if (run !== sellRun) return;
  rows = got; shown = 0;
  $('#rows').replaceChildren(); $('#count').textContent = `${rows.length.toLocaleString()} items`;
  moreRows();
});
function moreRows() {
  $('#rows').append(...rows.slice(shown, shown + 100).map((r) => el('tr', {},
    el('td', {}, icon(r.icon)), el('td', {}, r.name),
    el('td', {}, r.trader),
    el('td', { class: 'n price' }, rub(r.rub), r.currency !== 'RUB' && el('small', { class: 'dim' }, ` (${r.price.toLocaleString()} ${r.currency})`)),
    el('td', { class: 'n' }, rub(r.perSlot)), el('td', { class: 'n' }, String(r.slots)))));
  shown += 100; $('#more').hidden = shown >= rows.length;
}

// ---- Screenshots, shared by the kit and map screens
const drawShots = guard(async () => {
  const s = await app.shots();
  $('#hotkey').textContent = s.hotkey || 'the button below (Ctrl+F9 is used by another app)';
  $('#folder').textContent = s.watching ? `Watching ${s.folder}` : `Not found: ${s.folder}`;
  for (const box of document.querySelectorAll('.shots')) {
    const gear = box.dataset.job === 'gear';
    const go = el('button', { disabled: !s.list.length, onclick: guard(() => read(box.dataset.job, [...box.querySelectorAll('.thumbs input:checked')].map((i) => i.value), go)) }, 'Read the ticked screenshots');
    box.replaceChildren(
      el('p', { class: 'dim' }, gear
        ? 'Or drop screenshots anywhere in this window and they are read right away. Pictures from the game\'s own screenshot key show up here too.'
        : 'Drop a screenshot of your task list here and it is read right away. You can also tick your tasks below.'),
      el('p', { class: 'warn', hidden: s.watching }, 'The game\'s screenshot folder was not found. Choose it in Settings, or add screenshots here.'),
      el('div', { class: 'thumbs' }, ...s.list.map((x) => el('label', { title: x.name },
        el('input', { type: 'checkbox', value: x.id, checked: !unticked.has(x.id), onchange() { this.checked ? unticked.delete(x.id) : unticked.add(x.id); } }),
        el('img', { src: x.thumb, alt: x.name })))),
      el('div', { class: 'bar' }, go,
        el('button', { onclick: guard(async () => { await app.addShots(); await drawShots(); }) }, 'Add files'),
        el('button', { onclick: paste }, 'Paste')));
  }
});
const paste = guard(async () => { await app.pasteShot(); say(''); await drawShots(); });
let reading = false;
async function read(job, ids, go, how = {}) {
  if (reading) throw new Error('Still reading the last pictures. Try again in a moment.');
  reading = true;
  if (go) { go.disabled = true; go.textContent = 'Reading…'; }
  if (!how.auto) say('');
  try {
    const loot = !how.auto && job === 'gear' && $('#loot').checked;
    const r = await app.readShots(job, ids, { ...how, loot });
    if (r.skip) return;
    ids.forEach((i) => unticked.add(i));
    const some = (l) => l.slice(0, 6).join(', ') + (l.length > 6 ? ` and ${l.length - 6} more` : '');
    const items = (l) => some(l.map((x) => (x.n > 1 ? `${x.n} × ${x.name}` : x.name)));
    let note;
    if (job === 'gear') {
      if (r.added.length || r.removed.length) await setOwned(r.owned); else await save({ owned: r.owned });
      if (!how.auto) $('#loot').checked = false;
      note = `${how.auto ? 'Auto read your stash.' : `Found ${r.count} items.`}${r.added.length ? ` Added: ${items(r.added)}.` : ''}${r.removed.length ? ` Removed: ${items(r.removed)}.` : ''}`;
      if (!r.added.length && !r.removed.length) note += ' Nothing changed.';
      if (how.auto && !r.placed) note += ' It could not see the scroll bar, so it did not remove anything.';
    } else {
      if (r.added.length || r.removed.length) questsBefore = { active: S.active, finished: S.finished };
      await save({ active: r.active, finished: r.finished });
      $('#undoQuests').hidden = !questsBefore; $('#onlyMine').checked = true;
      drawTasks(); await Promise.all([drawMaps(), drawSpace(), drawTrades()]);
      note = `${how.auto ? 'Auto read your task list' : 'Read your task list'}: ${r.count} task${r.count === 1 ? '' : 's'}.${r.added.length ? ` Added: ${some(r.added)}.` : ''}${r.removed.length ? ` Finished: ${some(r.removed)}.` : ''}`;
    }
    if (how.auto && r.story) note = 'Auto saw your tasks, but not the Side list. Click Side in Tarkov to show your quests.';
    if (how.auto) $('#autoLast').textContent = `${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}: ${note}`;
    say(note + (r.unknown.length ? ` Could not place: ${some(r.unknown)}.` : ''));
  } finally { reading = false; await drawShots(); }
}
let questsBefore = null;
const onScan = guard(async (s) => {
  const label = $('#scanState');
  $('#startScan').disabled = s.state !== 'done';
  if (s.state === 'soon') label.textContent = `Switch to Tarkov now. Starting in ${s.seconds} seconds.`;
  if (s.state === 'on') label.textContent = 'Taking pictures. Scroll slowly.';
  if (s.state !== 'done') return;
  label.textContent = '';
  if (s.error) throw new Error(s.error);
  if (!s.ids.length) return;
  $('[data-tab=stash]').click();
  label.textContent = `Reading ${s.ids.length} picture${s.ids.length === 1 ? '' : 's'}…`;
  try { await read('gear', s.ids, null, { whole: true }); } finally { label.textContent = ''; }
});

// ---- Auto. One reading at a time, in order: each may show a different part of the stash.
const autoNext = [];
const onAutoRead = guard(async (s) => {
  if (s) autoNext.push(s);
  if (!autoNext.length) return;
  if (reading || !info) { setTimeout(() => onAutoRead(), 1000); return; }
  const x = autoNext.shift();
  $('#autoBusy').textContent = `Reading ${x.ids.length} picture${x.ids.length === 1 ? '' : 's'}…`;
  try { await read(x.job, x.ids, null, { auto: true, strip: x.strip }); } catch (e) { $('#autoLast').textContent = `The last reading failed: ${e.message}`; throw e; }
  finally { $('#autoBusy').textContent = ''; if (autoNext.length) setTimeout(() => onAutoRead(), 300); }
});
const showAuto = (s) => { $('#autoBar').hidden = !s.text; $('#autoState').textContent = s.text; $('#autoBar').dataset.step = s.step; };
const onAutoView = (v) => {
  if (v.thumb) { $('#autoThumb').src = v.thumb; $('#autoThumb').hidden = false; }
  $('#autoSeen').textContent = v.seen ? `Last saw your ${v.seen.screen === 'stash' ? 'stash' : 'task list'} at ${new Date(v.seen.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
    : v.open ? 'Tarkov is running, but Auto has not seen your stash or tasks yet.' : 'Auto has not found Tarkov yet.';
};

// ---- Kit
let before = null;
const setOwned = async (owned, undo = false) => {
  before = undo ? null : S.owned;
  await save({ owned });
  $('#undoOwned').hidden = !before;
  await Promise.all([drawKit(), drawSpace(), drawGuns(), drawTrades()]);
};
// Adds or takes away items, as when you buy, sell or lose them.
const change = (list, sign) => {
  const owned = new Map(S.owned.map((o) => [o.id, { ...o }]));
  for (const { id, name, icon: pic, count } of list) {
    const o = owned.get(id) || { id, name, icon: pic, count: 0, sure: true };
    o.count += sign * count; if (sign > 0) o.ok = true;
    if (o.count > 0) owned.set(id, o); else owned.delete(id);
  }
  return setOwned([...owned.values()]);
};
const drawSpace = guard(async () => {
  if (!info) return;
  const r = await app.space(), room = (n) => `${n} slot${n === 1 ? '' : 's'}`;
  const line = (x, extra, button) => el('li', {}, icon(x.icon), el('span', { class: 'grow' }, `${x.count > 1 ? `${x.count} × ` : ''}${x.name}`, el('small', {}, extra)), button);
  const sold = (x) => el('button', { onclick: guard(() => change([x], -1)) }, 'Sold');
  // Marking a later quest as done stops the app from holding items for it.
  const already = (x) => el('button', { class: 'quiet', onclick: guard(async () => { await save({ finished: [...new Set([...S.finished, ...x.quests])] }); await drawSpace(); }) }, 'Quest already done');
  const quests = S.active.length
    ? r.quests.length ? [el('h3', {}, 'Items your quests need'), el('ul', { class: 'list' }, ...r.quests.map((x) => line({ ...x, count: 1 }, `${x.why}${x.found ? '. Must be found in raid' : ''}`,
      el('span', { class: x.have >= x.need ? 'dim' : 'buy' }, x.have >= x.need ? 'Have enough' : `Have ${x.have} of ${x.need}`))))] : []
    : [el('p', { class: 'warn' }, 'The app does not know your quests yet. Drop a screenshot of your task list on the Best map screen, so it never tells you to sell a quest item.')];
  if (!S.owned.length) { $('#space').replaceChildren(el('p', { class: 'dim' }, 'Scan your stash or add items, and this shows what to sell and to who.'), ...quests); return; }
  $('#space').replaceChildren(...quests,
    el('p', {}, r.slots ? `Sell all of this to free ${room(r.slots)} and make about ${rub(r.total)}. The biggest space wasters come first.` : 'Nothing here is safe to sell without a look. See below.'),
    ...r.sell.flatMap((s) => [
      el('h3', {}, el('span', {}, `${s.trader}: ${rub(s.total)}, ${room(s.slots)}`), el('button', { onclick: guard(() => change(s.items, -1)) }, 'Sold all')),
      el('ul', { class: 'list' }, ...s.items.map((x) => line(x, `${rub(x.total)}, ${room(x.slots)}${x.better ? `. ${x.better}` : ''}`, sold(x))))]),
    ...(r.maybe.length ? [el('h3', {}, 'Your call'), el('ul', { class: 'list' }, ...r.maybe.map((x) => line(x, `${x.why}. ${x.trader ? `${x.trader} pays ${rub(x.total)}, ${room(x.slots)}` : 'No trader buys it'}`, el('span', { class: 'bar' }, sold(x)))))] : []),
    ...(r.nobody.length ? [el('h3', {}, 'No trader buys these'), el('ul', { class: 'list' }, ...r.nobody.map((x) => line(x, room(x.slots))))] : []),
    ...(r.keep.length ? [el('h3', {}, 'Keep'), el('ul', { class: 'list' }, ...r.keep.map((x) => line(x, x.why, x.quests && already(x))))] : []));
});
const drawKit = guard(async () => {
  $('#owned').replaceChildren(...S.owned.map((o) => el('li', {}, icon(o.icon),
    el('span', { class: 'grow' }, o.name, o.sure === false && el('small', { class: 'warn' }, 'Not sure about this one')),
    el('input', { type: 'number', min: 1, value: o.count, ariaLabel: `How many ${o.name}` }),
    el('button', { class: 'quiet', onclick: guard(() => setOwned(S.owned.filter((x) => x.id !== o.id))) }, 'Remove'))));
  $('#owned').querySelectorAll('input').forEach((inp, i) => { inp.onchange = guard(() => setOwned(S.owned.map((x, j) => (i === j ? { ...x, sure: true, ok: true, count: Math.max(1, Math.floor(+inp.value) || 1) } : x)))); });
  $('#clearOwned').hidden = !S.owned.length;
  // Left over from before Auto looked. They are not used for your kit or selling until Auto sees them.
  const old = S.owned.some((o) => o.at?.length) ? S.owned.filter((o) => !o.ok && !o.at?.length) : [];
  $('#oldItems').hidden = !old.length;
  $('#oldItems').replaceChildren(el('p', {}, `${old.length} item${old.length === 1 ? ' is' : 's are'} from an older scan and Auto has not seen ${old.length === 1 ? 'it' : 'them'} yet, so ${old.length === 1 ? 'it is' : 'they are'} left out of your kit: ${old.slice(0, 5).map((o) => o.name).join(', ')}${old.length > 5 ? ` and ${old.length - 5} more` : ''}. Scroll your stash to the bottom once to check.`),
    el('button', { onclick: guard(() => setOwned(S.owned.filter((o) => !old.includes(o)))) }, 'Remove these'));
  if (!info) return;
  const inRaid = $('#inRaid').checked, k = await app.kit(inRaid);
  const where = (x) => { const at = S.owned.find((o) => o.id === x.id)?.at || []; const p = at.find((a) => a.p === 'worn') || at[0]; return !x.own ? '' : !p ? 'Have it' : p.p === 'worn' ? 'On you' : p.p === 'stash' ? 'In your stash' : 'In a case'; };
  $('#kitList').replaceChildren(...k.kit.map((x) => el('li', {}, el('span', { class: 'slot' }, x.slot), icon(x.icon),
    el('span', { class: 'grow' }, x.count > 1 ? `${x.count} × ${x.name}` : x.name, x.note && el('small', {}, x.note)),
    x.need ? el('span', { class: 'buy' }, x.own ? `Buy ${x.need}` : 'Buy') : el('span', { class: 'dim' }, where(x)))));
  $('#lostKit').hidden = !k.kit.some((x) => x.own);
  $('#lostKit').onclick = guard(async () => { await change(k.kit.filter((x) => x.own).map((x) => ({ ...x, count: x.own })), -1); say('Took that kit out of your stash. Here is the next best one.'); });
  $('#missing').hidden = !k.missing.length;
  $('#missing').textContent = `Nothing found for: ${k.missing.join(', ')}.`;
  $('#shop').replaceChildren(...(k.shopping.length ? [el('h2', {}, `Shopping list, about ${rub(k.total)}`)] : []),
    ...k.shopping.flatMap((s) => [el('div', { class: 'shopT' }, el('span', {}, s.trader), el('span', {}, rub(s.total))),
      el('ul', { class: 'list' }, ...s.items.map((b) => el('li', {}, icon(b.icon),
        el('span', { class: 'grow' }, `${b.count} × ${b.name}`, el('small', {}, `Level ${b.level}${b.limit ? `, limit ${b.limit} per restock` : ''}`)), el('span', {}, rub(b.total)), el('button', { onclick: guard(() => change([b], 1)) }, 'Bought'))))]));
});
const findHits = guard(async () => {
  const q = $('#addItem').value, hits = q.length > 1 ? await app.findItems(q) : [];
  if (q !== $('#addItem').value) return;
  $('#hits').replaceChildren(...hits.map((h) => el('button', { onclick: guard(async () => {
    $('#addItem').value = ''; $('#hits').replaceChildren();
    if (!S.owned.some((o) => o.id === h.id)) await setOwned([{ ...h, count: 1, sure: true, ok: true }, ...S.owned]);
  }) }, icon(h.icon), h.name)));
});

// ---- Tasks and maps
function drawTasks() {
  const q = $('#tq').value.toLowerCase(), mine = $('#onlyMine').checked;
  const list = allTasks.filter((t) => (!mine || S.active.includes(t.id)) && `${t.name} ${t.trader}`.toLowerCase().includes(q));
  $('#taskList').replaceChildren(...list.map((t) => {
    const on = S.active.includes(t.id);
    return el('li', {}, el('span', { class: 'grow' }, el('label', {},
      el('input', { type: 'checkbox', checked: on, onchange: guard(async () => { await save({ active: on ? S.active.filter((i) => i !== t.id) : [...S.active, t.id], finished: S.finished.filter((i) => i !== t.id) }); drawTasks(); await Promise.all([drawMaps(), drawSpace()]); }) }),
      ` ${t.name}`), el('small', {}, t.trader + (S.finished.includes(t.id) ? ', finished' : ''))),
    on && el('button', { onclick: guard(async () => { await save({ active: S.active.filter((i) => i !== t.id), finished: [...new Set([...S.finished, t.id])] }); drawTasks(); await Promise.all([drawMaps(), drawSpace()]); }) }, 'Finished'));
  }));
}
const drawMaps = guard(async () => {
  if (!info) return;
  const got = await app.maps();
  await drawWhere(got);
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (!got.length) {
    $('#ranked').replaceChildren(el('p', { class: 'dim' }, S.active.length ? 'None of your ticked tasks need a certain map. Any map works.' : 'Tick the tasks you have and the best map shows here.'));
    return;
  }
  $('#ranked').replaceChildren(...got.map((m, i) => el('details', { open: i === 0, class: i ? '' : 'first' },
    el('summary', {}, el('b', {}, m.name), el('span', {}, `can finish ${m.finish}, makes progress on ${plural(m.tasks, 'task')}`)),
    el('button', { onclick: guard(async () => { mapId = m.id; $('[data-tab=where]').click(); await drawWhere(); }) }, 'Show on the map'),
    m.bring.length ? el('p', {}, `Bring: ${m.bring.map((b) => `${b.count} × ${b.name}`).join(', ')}`) : null,
    m.keys.length ? el('p', {}, `Keys: ${m.keys.join(', ')}`) : null,
    ...m.list.flatMap((t) => [el('h3', {}, `${t.name} (${t.trader})`),
      t.elsewhere ? el('small', { class: 'dim' }, `${plural(t.elsewhere, 'step')} on other maps`) : null,
      el('ul', {}, ...t.objectives.map((o) => el('li', {}, el('label', {}, el('input', { type: 'checkbox',
        onchange: guard(async () => { await save({ done: [...S.done, o.id] }); await drawMaps(); }) }),
      ` ${o.text}${o.count > 1 ? ` (${o.count})` : ''}`, o.anywhere && el('span', { class: 'dim' }, ' any map')))))].filter(Boolean)))));
  $('#ranked').append(el('button', { id: 'undo', class: 'quiet', hidden: !S.done.length, onclick: guard(async () => { await save({ done: S.done.slice(0, -1) }); await drawMaps(); }) }, 'Undo last finished step'));
});

// ---- Quest map
const SVG = 'http://www.w3.org/2000/svg';
const sv = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
let mapId = '', mapData = null, view = null, picked = '';
const drawWhere = guard(async (ranked) => {
  if (!info) return;
  const list = await app.mapList(), best = ranked || await app.maps();
  if (!list.some((m) => m.id === mapId)) mapId = list.some((m) => m.id === best[0]?.id) ? best[0].id : 'customs';
  $('#mapPick').replaceChildren(...list.map((m) => { const b = best.find((x) => x.id === m.id); return el('option', { value: m.id, textContent: m.name + (b ? ` (${b.tasks})` : '') }); }));
  $('#mapPick').value = mapId;
  const was = mapData?.id;
  mapData = await app.questMap(mapId);
  if (!mapData) return;
  if (was !== mapData.id || !view) view = { x: 0, y: 0, w: mapData.size[0], h: mapData.size[1] };
  drawPins();
});
function drawPins() {
  const m = mapData, map = $('#map'), pins = [];
  const pin = (at, cls, label, title, step) => {
    // Pins on the same spot stand side by side.
    const near = step ? pins.filter((p) => p.step && Math.hypot(p.dataset.x - at[0], p.dataset.y - at[1]) < m.size[0] / 100).length : 0;
    const g = sv('g', { class: `pin ${cls}`, 'data-x': at[0], 'data-y': at[1], 'data-dx': near * 23 }, sv('title'), sv('circle', { r: step ? 11 : 6 }));
    g.firstChild.textContent = title;
    if (label) { const t = sv('text', step ? { y: 4 } : { y: -10 }); t.textContent = label; g.append(t); }
    if (step) g.onclick = () => { picked = picked === step.id ? '' : step.id; drawPins(); };
    g.step = !!step; pins.push(g);
  };
  const show = { pmc: $('#exPmc').checked, scav: $('#exScav').checked, shared: $('#exPmc').checked || $('#exScav').checked, transit: $('#exTransit').checked };
  for (const e of m.exits) if (show[e.who]) pin(e.at, e.who, e.name, `${e.name} (${{ pmc: 'PMC exit', scav: 'Scav exit', shared: 'shared exit', transit: 'transit' }[e.who]})`);
  for (const s of m.steps) for (const at of s.spots) pin(at, `step${picked && picked !== s.id ? ' off' : ''}`, String(s.n), `${s.quest}: ${s.text}`, s);
  const img = m.image && sv('image', { href: m.image, x: 0, y: 0, width: m.size[0], height: m.size[1], preserveAspectRatio: 'none' });
  if (img) img.onerror = () => { $('#mapNote').textContent = 'The map drawing could not be loaded. Check your internet. The pins are still right.'; };
  const old = map.querySelector('image'); // Keep the picture, so it does not blink.
  map.replaceChildren(...(m.image ? [old && old.getAttribute('href') === m.image ? old : img] : []), sv('g', { class: 'dots' }, ...m.dots.map(([cx, cy]) => sv('circle', { cx, cy, r: 1 }))), ...pins);
  $('#mapNote').textContent = m.image ? 'Scroll to zoom, drag to move. Map drawings and spots from tarkov.dev.' : 'There is no reliable drawing for this map, so the grey dots show where loot and spawns are. Scroll to zoom, drag to move.';
  const row = (s, n) => el('li', { class: picked === s.id ? 'picked' : '' }, el('span', { class: n ? 'num' : 'num none' }, n ? String(n) : '?'),
    n ? el('button', { class: 'grow plain', onclick: () => { picked = picked === s.id ? '' : s.id; drawPins(); } }, s.text, el('small', {}, `${s.quest} (${s.trader})${s.spots.length > 1 ? `, ${s.spots.length} possible spots` : ''}`))
      : el('span', { class: 'grow' }, s.text + (s.count > 1 ? ` (${s.count})` : ''), el('small', {}, `${s.quest} (${s.trader})`)),
    el('button', { onclick: guard(async () => { await save({ done: [...S.done, s.id] }); await drawMaps(); }) }, 'Done'));
  $('#mapSteps').replaceChildren(
    ...(m.steps.length ? [el('h2', {}, 'Where to go'), el('ul', { class: 'list' }, ...m.steps.map((s) => row(s, s.n)))] : []),
    ...(m.nowhere.length ? [el('h2', {}, 'No exact spot'), el('ul', { class: 'list' }, ...m.nowhere.map((s) => row(s, 0)))] : []),
    ...(!m.steps.length && !m.nowhere.length ? [el('p', { class: 'dim' }, S.active.length ? 'None of your quests need this map.' : 'Tick your quests on the Best map screen and they show here.')] : []));
  placeView();
}
// Pins stay the same size on screen however far you zoom.
function placeView() {
  if (!view) return;
  const map = $('#map'), box = map.getBoundingClientRect();
  map.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  const k = box.width ? Math.max(view.w / box.width, view.h / box.height) : view.w / 700;
  map.querySelectorAll('.pin').forEach((g) => g.setAttribute('transform', `translate(${g.dataset.x} ${g.dataset.y}) scale(${k}) translate(${g.dataset.dx} 0)`));
  map.querySelectorAll('.dots circle').forEach((c) => c.setAttribute('r', 1.6 * k));
}
function toMap(e) { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform($('#map').getScreenCTM().inverse()); return [p.x, p.y]; }
$('#map').addEventListener('wheel', (e) => {
  if (!view) return;
  e.preventDefault();
  const [x, y] = toMap(e), w = Math.min(mapData.size[0] * 1.2, Math.max(mapData.size[0] / 14, view.w * (e.deltaY > 0 ? 1.2 : 1 / 1.2))), f = w / view.w;
  view = { x: x - (x - view.x) * f, y: y - (y - view.y) * f, w, h: view.h * f };
  placeView();
}, { passive: false });
let drag = null;
$('#map').addEventListener('pointerdown', (e) => { if (view) drag = toMap(e); });
window.addEventListener('pointermove', (e) => { if (!drag) return; const [x, y] = toMap(e); view.x -= x - drag[0]; view.y -= y - drag[1]; placeView(); });
window.addEventListener('pointerup', () => { drag = null; });
window.addEventListener('resize', placeView);

// ---- Ammo
let gunId = '';
const drawGuns = guard(async () => {
  if (!info) return;
  const list = await app.guns(), mine = list.filter((g) => g.own);
  if (!list.some((g) => g.id === gunId)) gunId = (mine[0] || list.find((g) => /AK-74N/.test(g.name)) || list[0]).id;
  const group = (label, l) => { const g = el('optgroup', { label }); g.append(...l.map((x) => el('option', { value: x.id, textContent: x.name }))); return g; };
  $('#gun').replaceChildren(...(mine.length ? [group('In your stash', mine)] : []), group('All guns', list.filter((g) => !g.own)));
  $('#gun').value = gunId;
  await drawAmmo();
});
const drawAmmo = guard(async () => {
  const rows = await app.ammo(gunId);
  const way = (w) => `${{ buy: '', barter: 'Trade: ', craft: 'Craft: ' }[w.how]}${w.from} level ${w.level}${w.rub ? `, ${rub(w.rub)}` : ''}${w.quest ? `, after ${w.quest}` : ''}`;
  $('#rounds').replaceChildren(...rows.map((r) => el('tr', { class: r.best ? 'best' : '' }, el('td', {}, icon(r.icon)),
    el('td', {}, r.name, r.best && el('small', { class: 'buy' }, 'Best one you can buy now')),
    el('td', { class: 'n' }, String(r.pen)), el('td', { class: 'n' }, r.pellets > 1 ? `${r.pellets} × ${r.damage}` : String(r.damage)),
    el('td', { class: 'n' }, r.beats ? `Class ${r.beats}` : 'None'), el('td', { class: 'n' }, r.have ? String(r.have) : ''),
    el('td', {}, ...(r.ways.length ? r.ways.slice(0, 3).map((w) => el('div', { class: w.open ? '' : 'dim' }, way(w))) : [el('span', { class: 'dim' }, 'Only found in raid')])))));
});

// ---- Trades
const drawTrades = guard(async () => {
  if (!info) return;
  const viewing = $('#tradeView').value, { total, list } = await app.trades({ view: viewing, search: $('#tradeQ').value, locked: $('#tradeLocked').checked });
  $('#tradeCount').textContent = `${total.toLocaleString()} trades${total > list.length ? `, showing the best ${list.length}` : ''}`;
  const time = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
  const many = (n, name) => (n > 1 ? `${n} × ${name}` : name);
  $('#tradeList').replaceChildren(...(list.length ? list.map((t) => el('li', {}, icon(t.out.icon),
    el('span', { class: 'grow' }, el('b', {}, many(t.out.count, t.out.name)),
      el('small', {}, `${t.from} level ${t.level}${t.quest ? `, after ${t.quest}` : ''}${t.minutes ? `, takes ${time(t.minutes)}` : ''}${t.limit ? `, limit ${t.limit} per restock` : ''}`),
      el('div', {}, 'Give: ', ...t.inputs.flatMap((i, n) => [n ? ', ' : '', el('span', { class: i.need ? 'warn' : '' }, `${many(i.count, i.name)}${i.tool ? ' (you keep it)' : ''}${i.need ? ` (need ${i.need}${i.buy ? `, buy for ${rub(i.buy)}` : ', find in raid'})` : ''}`)])),
      t.questItem && el('small', { class: 'warn' }, 'Uses an item one of your quests needs')),
    el('span', { class: 'deal' }, el('b', { class: t.gain > 0 ? 'good' : 'dim' }, t.gain > 0 ? `${rub(t.gain)} more` : 'Sell instead'),
      el('small', {}, t.sellTo ? `Sells for ${rub(t.sells)} to ${t.sellTo}` : 'No trader buys it'), el('small', {}, t.cost ? `Your items are worth ${rub(t.cost)}` : 'No trader buys what you give'),
      t.saves > 0 && el('small', { class: 'good' }, `${rub(t.saves)} cheaper than buying it`))))
    : [el('li', { class: 'dim' }, !S.owned.length ? 'Scan your stash first, and this shows what is worth trading.' : 'Nothing here. Try another choice above, or set your trader and hideout levels in Settings.')]));
});

// ---- Settings
function drawLevels() {
  $('#stations').replaceChildren(...info.stations.map(({ name, levels }) => { const s = el('select', { onchange: guard(async () => { await save({ stations: { ...S.stations, [name]: +s.value } }); await Promise.all([drawAmmo(), drawTrades(), drawSpace()]); }) },
    ...Array.from({ length: levels + 1 }, (_, n) => el('option', { value: n, textContent: n ? `Level ${n}` : 'Not built', selected: (S.stations[name] || 0) === n }))); return el('label', {}, name, s); }));
  $('#levels').replaceChildren(...info.traders.map(({ name: t, levels }) => el('label', {}, t, (() => {
    const s = el('select', { onchange: guard(async () => { await save({ traders: { ...S.traders, [t]: +s.value } }); await Promise.all([drawSell(), drawKit(), drawSpace(), drawAmmo(), drawTrades()]); }) },
      ...Array.from({ length: levels }, (_, i) => i + 1).map((n) => el('option', { value: n, textContent: `Level ${n}`, selected: (S.traders[t] || 1) === n })));
    return s;
  })())));
}
const drawClaude = guard(async () => {
  $('#claudeState').textContent = 'Checking…';
  const st = await app.claudeStatus();
  $('#claudeState').textContent = { ready: 'Signed in and ready.', signedOut: 'Installed, but not signed in.', missing: 'Not set up on this PC yet.' }[st];
  $('#setUp').hidden = st === 'ready';
  $('#setUp').textContent = st === 'missing' ? 'Set up Claude' : 'Sign in';
});

document.querySelectorAll('nav button').forEach((b) => { b.onclick = () => {
  document.querySelectorAll('nav button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('main > section').forEach((s) => { s.hidden = s.id !== b.dataset.tab; });
  if (b.dataset.tab === 'where') placeView();
}; });
$('#faction').onchange = guard(async () => { await save({ faction: $('#faction').value }); if (!info) return; allTasks = await app.tasks(); drawTasks(); await drawMaps(); });
$('#refresh').onclick = () => load(true);
$('#mode').onchange = guard(async () => { await save({ mode: $('#mode').value }); await load(); });
$('#q').oninput = drawSell; $('#trader').onchange = drawSell; $('#sort').onchange = drawSell; $('#more').onclick = moreRows;
$('#addItem').oninput = findHits; $('#clearOwned').onclick = guard(() => setOwned([]));
$('#undoOwned').onclick = guard(() => setOwned(before, true));
$('#inRaid').onchange = drawKit;
$('#budget').onchange = guard(async () => { await save({ budget: Math.max(0, +$('#budget').value || 0) }); await drawKit(); });
$('#tq').oninput = drawTasks; $('#onlyMine').onchange = drawTasks;
$('#checkClaude').onclick = drawClaude;
$('#setUp').onclick = guard(async () => { await app.setUpClaude(); $('#claudeState').textContent = 'Follow the window that opened, then press Check again.'; });
$('#pickFolder').onclick = guard(async () => { await app.pickFolder(); await drawShots(); });
document.addEventListener('paste', (e) => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) paste(); });
// Drop screenshots anywhere: the task screen reads tasks, every other screen reads gear.
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', guard(async (e) => {
  e.preventDefault();
  const files = [...e.dataTransfer.files].slice(0, 12);
  if (!files.length) return;
  if (reading) throw new Error('Still reading the last pictures. Try again in a moment.');
  const job = $('#maps').hidden ? 'gear' : 'tasks';
  const ids = await app.dropShots(await Promise.all(files.map(async (f) => ({ name: f.name, data: await f.arrayBuffer() }))));
  if (job === 'gear') $('[data-tab=stash]').click();
  await drawShots();
  const go = $(`.shots[data-job=${job}] .bar button`);
  await read(job, ids, go);
}));
app.onScan(onScan);
app.onAuto(showAuto); app.onAutoView(onAutoView); app.autoStatus().then(showAuto);
$('#autoSave').onclick = guard(async () => { await app.saveView(); say('Saved a picture to your desktop.'); });
$('#autoAgain').onclick = guard(async () => { await app.forgetScreens(); say('Auto starts over. Open your stash in Tarkov.'); });
$('#undoQuests').onclick = guard(async () => { await save(questsBefore); questsBefore = null; $('#undoQuests').hidden = true; drawTasks(); await Promise.all([drawMaps(), drawSpace(), drawTrades()]); });
app.onAutoRead(onAutoRead);
$('#auto').onchange = guard(async () => { await save({ auto: $('#auto').checked }); });
$('#mapPick').onchange = guard(async () => { mapId = $('#mapPick').value; picked = ''; await drawWhere(); });
for (const id of ['#exPmc', '#exScav', '#exTransit']) $(id).onchange = () => mapData && drawPins();
$('#mapFit').onclick = () => { if (mapData) { view = { x: 0, y: 0, w: mapData.size[0], h: mapData.size[1] }; placeView(); } };
$('#gun').onchange = guard(async () => { gunId = $('#gun').value; await drawAmmo(); });
$('#tradeView').onchange = drawTrades; $('#tradeQ').oninput = drawTrades; $('#tradeLocked').onchange = drawTrades;
$('#startScan').onclick = guard(() => app.startScan());
app.onShot(() => drawShots());

guard(async () => {
  S = await app.getState();
  $('#mode').replaceChildren(...Object.entries(MODE_NAMES).map(([v, n]) => el('option', { value: v, textContent: n })));
  $('#mode').value = S.mode; $('#faction').value = S.faction; $('#auto').checked = S.auto; $('#budget').value = S.budget; $('#onlyMine').checked = !!S.active.length;
  drawClaude(); await drawShots(); await drawKit(); await load();
})();
