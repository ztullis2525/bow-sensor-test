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
    await Promise.all([drawSell(), drawKit(), drawMaps()]);
  } catch (e) {
    info = null; allTasks = []; rows = [];
    $('#age').textContent = 'No prices loaded';
    $('#rows').replaceChildren(); $('#count').textContent = ''; $('#more').hidden = true;
    drawTasks(); $('#ranked').replaceChildren(); $('#kitList').replaceChildren(); $('#shop').replaceChildren();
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
async function read(job, ids, go) {
  if (reading) throw new Error('Still reading the last pictures. Try again in a moment.');
  reading = true;
  if (go) { go.disabled = true; go.textContent = 'Reading…'; }
  say('');
  try {
    const r = await app.readShots(job, ids);
    ids.forEach((i) => unticked.add(i));
    let note = '';
    if (job === 'gear') {
      const owned = new Map(S.owned.map((o) => [o.id, o]));
      // A new reading replaces the old count, so reading twice never doubles your stuff.
      for (const f of r.found) owned.set(f.id, f);
      await save({ owned: [...owned.values()] });
      note = `Found ${r.found.length} items. Check the list below.`;
      await drawKit();
    } else {
      await save({ active: [...new Set([...S.active, ...r.found])] });
      note = `Found ${r.found.length} tasks.`; $('#onlyMine').checked = true;
      drawTasks(); await drawMaps();
    }
    say(note + (r.unknown.length ? ` Could not place: ${r.unknown.join(', ')}.` : ''));
  } finally { reading = false; await drawShots(); }
}
const onScan = guard(async (s) => {
  const label = $('#scanState');
  $('#startScan').disabled = s.state !== 'done';
  if (s.state === 'soon') label.textContent = `Switch to Tarkov now. Starting in ${s.seconds} seconds.`;
  if (s.state === 'on') label.textContent = 'Taking pictures. Scroll slowly.';
  if (s.state !== 'done') return;
  label.textContent = '';
  if (s.error) throw new Error(s.error);
  if (!s.ids.length) return;
  $('[data-tab=kit]').click();
  label.textContent = `Reading ${s.ids.length} picture${s.ids.length === 1 ? '' : 's'}…`;
  try { await read('gear', s.ids); } finally { label.textContent = ''; }
});

// ---- Kit
const setOwned = async (owned) => { await save({ owned }); await drawKit(); };
const drawKit = guard(async () => {
  $('#owned').replaceChildren(...S.owned.map((o) => el('li', {}, icon(o.icon),
    el('span', { class: 'grow' }, o.name, o.sure === false && el('small', { class: 'warn' }, 'Not sure about this one')),
    el('input', { type: 'number', min: 1, value: o.count, ariaLabel: `How many ${o.name}` }),
    el('button', { class: 'quiet', onclick: guard(() => setOwned(S.owned.filter((x) => x.id !== o.id))) }, 'Remove'))));
  $('#owned').querySelectorAll('input').forEach((inp, i) => { inp.onchange = guard(() => setOwned(S.owned.map((x, j) => (i === j ? { ...x, sure: true, count: Math.max(1, Math.floor(+inp.value) || 1) } : x)))); });
  $('#clearOwned').hidden = !S.owned.length;
  if (!info) return;
  const inRaid = $('#inRaid').checked, k = await app.kit(inRaid);
  $('#kitList').replaceChildren(...k.kit.map((x) => el('li', {}, el('span', { class: 'slot' }, x.slot), icon(x.icon),
    el('span', { class: 'grow' }, x.count > 1 ? `${x.count} × ${x.name}` : x.name, x.note && el('small', {}, x.note)),
    x.need ? el('span', { class: 'buy' }, x.own ? `Buy ${x.need}` : 'Buy') : el('span', { class: 'dim' }, 'Have it'))));
  $('#missing').hidden = !k.missing.length;
  $('#missing').textContent = `Nothing found for: ${k.missing.join(', ')}.`;
  $('#shop').replaceChildren(...(k.shopping.length ? [el('h2', {}, `Shopping list, about ${rub(k.total)}`)] : []),
    ...k.shopping.flatMap((s) => [el('div', { class: 'shopT' }, el('span', {}, s.trader), el('span', {}, rub(s.total))),
      el('ul', { class: 'list' }, ...s.items.map((b) => el('li', {}, el('input', { type: 'checkbox', ariaLabel: `Bought ${b.name}` }), icon(b.icon),
        el('span', { class: 'grow' }, `${b.count} × ${b.name}`, el('small', {}, `Level ${b.level}${b.limit ? `, limit ${b.limit} per restock` : ''}`)), el('span', {}, rub(b.total)))))]));
});
const findHits = guard(async () => {
  const q = $('#addItem').value, hits = q.length > 1 ? await app.findItems(q) : [];
  if (q !== $('#addItem').value) return;
  $('#hits').replaceChildren(...hits.map((h) => el('button', { onclick: guard(async () => {
    $('#addItem').value = ''; $('#hits').replaceChildren();
    if (!S.owned.some((o) => o.id === h.id)) await setOwned([{ ...h, count: 1, sure: true }, ...S.owned]);
  }) }, icon(h.icon), h.name)));
});

// ---- Tasks and maps
function drawTasks() {
  const q = $('#tq').value.toLowerCase(), mine = $('#onlyMine').checked;
  const list = allTasks.filter((t) => (!mine || S.active.includes(t.id)) && `${t.name} ${t.trader}`.toLowerCase().includes(q));
  $('#taskList').replaceChildren(...list.map((t) => {
    const on = S.active.includes(t.id);
    return el('li', {}, el('span', { class: 'grow' }, el('label', {},
      el('input', { type: 'checkbox', checked: on, onchange: guard(async () => { await save({ active: on ? S.active.filter((i) => i !== t.id) : [...S.active, t.id] }); drawTasks(); await drawMaps(); }) }),
      ` ${t.name}`), el('small', {}, t.trader)));
  }));
}
const drawMaps = guard(async () => {
  if (!info) return;
  const got = await app.maps();
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (!got.length) {
    $('#ranked').replaceChildren(el('p', { class: 'dim' }, S.active.length ? 'None of your ticked tasks need a certain map. Any map works.' : 'Tick the tasks you have and the best map shows here.'));
    return;
  }
  $('#ranked').replaceChildren(...got.map((m, i) => el('details', { open: i === 0, class: i ? '' : 'first' },
    el('summary', {}, el('b', {}, m.name), el('span', {}, `can finish ${m.finish}, makes progress on ${plural(m.tasks, 'task')}`)),
    m.bring.length ? el('p', {}, `Bring: ${m.bring.map((b) => `${b.count} × ${b.name}`).join(', ')}`) : null,
    m.keys.length ? el('p', {}, `Keys: ${m.keys.join(', ')}`) : null,
    ...m.list.flatMap((t) => [el('h3', {}, `${t.name} (${t.trader})`),
      t.elsewhere ? el('small', { class: 'dim' }, `${plural(t.elsewhere, 'step')} on other maps`) : null,
      el('ul', {}, ...t.objectives.map((o) => el('li', {}, el('label', {}, el('input', { type: 'checkbox',
        onchange: guard(async () => { await save({ done: [...S.done, o.id] }); await drawMaps(); }) }),
      ` ${o.text}${o.count > 1 ? ` (${o.count})` : ''}`, o.anywhere && el('span', { class: 'dim' }, ' any map')))))].filter(Boolean)))));
  $('#ranked').append(el('button', { id: 'undo', class: 'quiet', hidden: !S.done.length, onclick: guard(async () => { await save({ done: S.done.slice(0, -1) }); await drawMaps(); }) }, 'Undo last finished step'));
});

// ---- Settings
function drawLevels() {
  $('#levels').replaceChildren(...info.traders.map(({ name: t, levels }) => el('label', {}, t, (() => {
    const s = el('select', { onchange: guard(async () => { await save({ traders: { ...S.traders, [t]: +s.value } }); await Promise.all([drawSell(), drawKit()]); }) },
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
}; });
$('#faction').onchange = guard(async () => { await save({ faction: $('#faction').value }); if (!info) return; allTasks = await app.tasks(); drawTasks(); await drawMaps(); });
$('#refresh').onclick = () => load(true);
$('#mode').onchange = guard(async () => { await save({ mode: $('#mode').value }); await load(); });
$('#q').oninput = drawSell; $('#trader').onchange = drawSell; $('#sort').onchange = drawSell; $('#more').onclick = moreRows;
$('#addItem').oninput = findHits; $('#clearOwned').onclick = guard(() => setOwned([]));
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
  if (job === 'gear') $('[data-tab=kit]').click();
  await drawShots();
  const go = $(`.shots[data-job=${job}] .bar button`);
  await read(job, ids, go);
}));
app.onScan(onScan);
$('#startScan').onclick = guard(() => app.startScan());
app.onShot(() => drawShots());

guard(async () => {
  S = await app.getState();
  $('#mode').replaceChildren(...Object.entries(MODE_NAMES).map(([v, n]) => el('option', { value: v, textContent: n })));
  $('#mode').value = S.mode; $('#faction').value = S.faction; $('#budget').value = S.budget; $('#onlyMine').checked = !!S.active.length;
  drawClaude(); await drawShots(); await drawKit(); await load();
})();
