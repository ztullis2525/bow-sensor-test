const { app, BrowserWindow, ipcMain, dialog, clipboard, nativeImage, shell, desktopCapturer, screen, globalShortcut } = require('electron');
const fs = require('fs');
const path = require('path');
const { loadGame, shape } = require('./data');
const { sellList } = require('./sell');
const { buildKit } = require('./kit');
const { rankMaps, place } = require('./maps');
const { makeSpace } = require('./space');
const { matchItem, matchTask } = require('./match');
const { spawn } = require('child_process');
const { readShots, claudeStatus, findClaude } = require('./vision');
const { createScan, difference } = require('./scan');
const { lookAt, scrollBar, sameStrip, GEAR } = require('./screens');
const { applyReading, applyTasks, trusted } = require('./stash');
const { createAuto } = require('./auto');
const { questMap } = require('./questmap');
const { guns, ammoFor } = require('./ammo');
const { tradeList, pickTrades, betterThanSelling } = require('./trades');
const { questItems } = require('./quests');

if (process.env.RAID_READY_DATA) app.setPath('userData', process.env.RAID_READY_DATA);
const file = (n) => path.join(app.getPath('userData'), n);
const DEFAULTS = { mode: 'pvp-season', owned: [], active: [], finished: [], done: [], traders: {}, stations: {}, auto: false, screens: [], budget: 300000, faction: '', folder: '' };

let win, game, loaded, loadRun = 0, state, watcher;
const shots = new Map(); // id -> { name, image }

const readState = () => {
  try { return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file('state.json'), 'utf8')) }; } catch { return { ...DEFAULTS }; }
};
const saveState = () => {
  fs.writeFileSync(file('state.tmp'), JSON.stringify(state));
  fs.renameSync(file('state.tmp'), file('state.json'));
};
// ---- Screenshots. The game saves these itself; the app only looks in the folder.
const shotFolder = () => state.folder || path.join(app.getPath('documents'), 'Escape from Tarkov', 'Screenshots');
function addImage(id, name, img) {
  if (img.isEmpty()) return;
  const { width } = img.getSize();
  shots.set(id, { name, image: width > 2560 ? img.resize({ width: 2560, quality: 'best' }) : img });
  while (shots.size > 20) shots.delete(shots.keys().next().value);
  win?.webContents.send('shot');
}
function watchShots() {
  watcher?.close(); watcher = null;
  const dir = shotFolder();
  if (!fs.existsSync(dir)) return;
  const since = Date.now();
  watcher = fs.watch(dir, (_e, name) => {
    if (!name || !/\.(png|jpe?g)$/i.test(name)) return;
    // Wait a moment so the game has finished writing the file.
    setTimeout(() => {
      const f = path.join(dir, name);
      if (shots.has(f) || !fs.existsSync(f) || fs.statSync(f).mtimeMs < since - 2000) return;
      addImage(f, name, nativeImage.createFromPath(f));
    }, 700);
  });
  watcher.on('error', () => { watcher = null; });
}
const shotList = () => ({
  hotkey: hotkeyOn ? HOTKEY : '', folder: shotFolder(), watching: !!watcher,
  list: [...shots].map(([id, s]) => ({ id, name: s.name, thumb: s.image.resize({ width: 320 }).toDataURL() })),
});

// ---- Stash scan. Takes pictures of the screen, as a recorder would, while you scroll. It sends nothing to the game.
const HOTKEY = 'Ctrl+F9';
let scan = null, hotkeyOn = false;
const tell = (state, extra) => win?.webContents.send('scan', { state, ...extra });
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
function smallGrey(img) {
  const px = img.resize({ width: 160, height: 90, quality: 'good' }).toBitmap(), grey = [];
  for (let i = 0; i < px.length; i += 4) grey.push((px[i] + px[i + 1] + px[i + 2]) / 3);
  return grey;
}
async function runScan(delay = 0) {
  if (scan) { scan.stop = true; return; }
  const me = scan = { stop: false }, ids = [];
  let error = '';
  try {
    if (delay) { tell('soon', { seconds: delay / 1000 }); await wait(delay); }
    // The screen with the mouse on it is the one with the game.
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const { width, height } = display.size, k = Math.min(display.scaleFactor, 2560 / width);
    const thumbnailSize = { width: Math.round(width * k), height: Math.round(height * k) };
    const logic = createScan(Date.now());
    shell.beep(); tell('on');
    while (!me.stop) {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize });
      const img = (sources.find((s) => s.display_id === String(display.id)) || sources[0])?.thumbnail;
      if (!img || img.isEmpty()) throw new Error('The screen could not be captured.');
      const r = logic.add(smallGrey(img), Date.now());
      if (r.keep) { const id = `scan-${Date.now()}`; addImage(id, `Scan ${ids.length + 1}`, img); ids.push(id); }
      if (r.stop) break;
      await wait(350);
    }
    if (logic.allDark()) { ids.forEach((i) => shots.delete(i)); throw new Error('The pictures came out black. Set Tarkov\'s screen mode to Borderless and try again.'); }
  } catch (e) { error = e.message; }
  scan = null;
  shell.beep();
  tell('done', { ids: error ? [] : ids, error });
}

// ---- Auto. Looks at the screen now and then, on this PC only. Pictures go to Claude just when your stash or task list is new,
// or once when the app cannot tell which screen is open.
const autoShots = new Map(); // id -> { image, bar }
let watching = false, autoRun = createAuto(), autoStatus = { text: '', step: 'off' }, lastView = null, lastSeen = null, seenSpans = [];
const notThese = []; // Menu bars that turned out to be some other screen. Forgotten after 10 minutes, in case that was wrong.
const askedAt = [];
function tellAuto(text, step = 'wait') {
  if (text === autoStatus.text) return;
  autoStatus = { text, step };
  win?.webContents.send('auto', autoStatus);
  try { fs.appendFileSync(file('auto.log'), `${new Date().toISOString()} ${text}\n`); } catch { /* only a help for finding problems */ }
}
const gameOpen = async () => (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })).some((s) => /escape\s*from\s*tarkov/i.test(s.name));
const grabAll = async (height) => (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: height * 4, height } })).map((s) => s.thumbnail).filter((i) => !i.isEmpty());
const greyOf = (img, size) => { const px = img.resize({ ...size, quality: 'good' }).toBitmap(), g = []; for (let i = 0; i < px.length; i += 4) g.push(Math.round((px[i] + px[i + 1] + px[i + 2]) / 3)); return g; };
function autoLook(img) {
  const small = img.getSize().height === 720 ? img : img.resize({ height: 720, quality: 'good' }), s = small.getSize(), px = small.toBitmap();
  let look = lookAt(px, s.width, s.height);
  const strip = greyOf(small.crop({ x: 0, y: 0, width: s.width, height: 26 }), { width: 240, height: 6 });
  const learned = state.screens.find((k) => sameStrip(k.strip, strip));
  if (learned) look = { screen: learned.screen, bar: learned.screen === 'stash' ? look.bar || scrollBar(px, s.width, s.height) : null };
  else if (!look.screen && notThese.some((k) => Date.now() - k.at < 600000 && sameStrip(k.strip, strip))) look = { screen: '', other: true };
  // Watch the stash itself, or the task list. The turning character on the left does not count.
  const area = look.screen === 'tasks' ? [0, 0.1, 1.15, 0.8] : [s.width / s.height - 0.61, 0.07, 0.585, 0.8];
  const [x, y, w, h] = area.map((v) => Math.round(v * s.height)), left = Math.max(0, x);
  if (look.screen === 'stash') look = { ...look, gear: greyOf(small.crop({ x: 0, y: 0, width: Math.min(s.width, 814), height: 626 }), GEAR) };
  return { look, strip, small, grey: greyOf(small.crop({ x: left, y, width: Math.min(w, s.width - left), height: h }), { width: 120, height: 160 }) };
}
const isBlack = (img) => { const g = greyOf(img, { width: 32, height: 18 }); return g.reduce((a, b) => a + b, 0) / g.length < 2; };

// Shows Claude one small picture of a menu the app does not know, and remembers the answer.
async function learnScreen(view) {
  askedAt.push(Date.now());
  tellAuto('Auto is checking which screen this is…', 'look');
  const { shows } = await readShots('which', [view.small.toJPEG(85).toString('base64')]);
  if (shows === 'other') { notThese.push({ strip: view.strip, at: Date.now() }); while (notThese.length > 40) notThese.shift(); return; }
  state.screens = [...state.screens, { screen: shows, strip: view.strip }].slice(-12);
  saveState();
}

async function watchScreen() {
  if (watching) return;
  watching = true; autoRun = createAuto(); autoShots.clear(); seenSpans = []; askedAt.length = 0;
  let checkAt = -Infinity, open = false, black = 0, claude = '', claudeAt = -Infinity, before = null, stillFor = 0;
  tellAuto('Auto is starting…');
  while (state.auto) {
    try {
      if (claude !== 'ready' && Date.now() - claudeAt > 20000) { claude = await claudeStatus(); claudeAt = Date.now(); }
      if (claude !== 'ready') { tellAuto(claude === 'missing' ? 'Auto cannot work yet: Claude is not set up. Open Settings and press Set up Claude.' : 'Auto cannot work yet: Claude is not signed in. Open Settings and press Sign in.', 'bad'); await wait(4000); continue; }
      if (Date.now() - checkAt > 10000) { open = await gameOpen(); checkAt = Date.now(); }
      if (scan) { await wait(1000); continue; }
      const near = autoRun.busy(), frames = await grabAll(near ? 1440 : 720);
      if (!frames.length) throw new Error('the screen could not be captured.');
      const seen = frames.map((img) => ({ img, ...autoLook(img) })), hit = seen.find((s) => s.look.screen) || seen[0], { screen: now } = hit.look;
      black = frames.every(isBlack) ? black + 1 : 0;
      const here = win?.isFocused() && !now; // You are looking at this app, so Tarkov may be hidden behind it.
      if (now || (open && !here)) lastView = hit.small;
      if (now) lastSeen = { screen: now, at: Date.now() };
      win?.webContents.send('autoView', { thumb: lastView ? `data:image/jpeg;base64,${lastView.resize({ width: 360 }).toJPEG(70).toString('base64')}` : '', seen: lastSeen, open });

      if (black > 5) tellAuto('Auto only sees a black screen. In Tarkov, open Settings, then Graphics, and set the screen mode to Borderless.', 'bad');
      else if (now === 'stash') tellAuto('Auto sees your stash.', 'good');
      else if (now === 'tasks') tellAuto('Auto sees your tasks. Click Side to show your quests.', 'good');
      else if (!open) tellAuto('Auto is on, but it cannot find Tarkov running yet.');
      else tellAuto('Auto is on. In Tarkov, click Character to show your stash, or open your Tasks.');

      const r = autoRun.add(hit.look, hit.grey, Date.now());
      for (const id of r.drop || []) autoShots.delete(id);
      if (r.keep) {
        // The first look is a small picture; take a sharp one to read.
        const image = near ? hit.img : (await grabAll(1440))[seen.indexOf(hit)];
        if (image) autoShots.set(r.keep, { image, bar: hit.look.bar || null });
        while (autoShots.size > 40) autoShots.delete(autoShots.keys().next().value);
      }
      if (r.read) win?.webContents.send('autoRead', { job: r.read.job === 'stash' ? 'gear' : 'tasks', ids: r.read.ids, strip: hit.look.screen ? hit.strip : null });

      // A menu that sits still and is not known yet: ask once. A raid keeps moving, so it is not asked about.
      const whole = greyOf(hit.small, { width: 96, height: 54 });
      stillFor = before && difference(whole, before) < 0.03 ? stillFor + 1 : 0; before = whole;
      const lately = askedAt.filter((t) => Date.now() - t < 3600000);
      if (!now && open && !here && !hit.look.other && black === 0 && stillFor >= 1 && claude === 'ready' && lately.length < 20 && Date.now() - (lately.at(-1) || 0) > 6000) await learnScreen(hit);
    } catch (e) { tellAuto(`Auto had a problem: ${e.message}`, 'bad'); await wait(5000); }
    await wait(autoRun.busy() ? 350 : 1500);
  }
  watching = false; autoShots.clear(); tellAuto('', 'off');
}

const need = () => { if (!game) throw new Error('Game data has not loaded yet. Press Refresh prices.'); return game; };

// What each trade is worth, holding back what your current quests still need.
const trades = () => {
  const { now } = questItems(myTasks(), state.active, { finished: state.finished, done: state.done, traders: state.traders });
  return tradeList(need(), trusted(state.owned), { traders: state.traders, hideout: state.stations, keep: new Map([...now].map(([id, n]) => [id, n.count])) });
};

// Some tasks come in a USEC and a BEAR version.
const myTasks = () => need().tasks.filter((t) => !t.faction || !state.faction || t.faction === state.faction);

const api = {
  async load(force) {
    const run = ++loadRun;
    const got = await loadGame(state.mode, app.getPath('userData'), force);
    if (run !== loadRun) return null; // The mode was changed while this was loading.
    loaded = got; game = shape(loaded.raw, state.traders);
    return { fetched: loaded.fetched, stale: loaded.stale, traders: game.traders, stations: game.stations };
  },
  sell: (o) => sellList(need().items, o),
  kit: (inRaid) => buildKit(need().items, trusted(state.owned), { traders: state.traders, budget: state.budget, inRaid }),
  questMap: (id) => questMap(id, myTasks(), game.maps, state.active, state.done),
  mapList: () => { const got = new Map(); for (const m of need().maps) { const p = place(m.id); if (m.id === p && m.dots.length > 20) got.set(p, m.name); } return [...got].map(([id, name]) => ({ id, name })); },
  guns: () => guns(need().items, trusted(state.owned)),
  ammo: (gun) => ammoFor(need(), gun, trusted(state.owned), { traders: state.traders, hideout: state.stations }),
  trades(o) { const got = pickTrades(trades(), o); return { total: got.length, list: got.slice(0, 100) }; },
  space() {
    const { kit } = buildKit(need().items, trusted(state.owned), { inRaid: true });
    const r = makeSpace({ items: game.items, owned: trusted(state.owned), tasks: myTasks(), active: state.active, finished: state.finished, traders: state.traders, done: state.done,
      hideout: game.hideout, kit, season: state.mode === 'pvp-season' });
    const better = betterThanSelling(trades());
    for (const x of r.sell.flatMap((s) => s.items)) {
      const b = better.get(x.id);
      if (b) x.better = `Worth more ${b.how === 'craft' ? 'crafted' : 'traded'}: ${b.out.count > 1 ? `${b.out.count} × ` : ''}${b.out.name} (${b.from})`;
    }
    return r;
  },
  tasks: () => myTasks().map((t) => ({ id: t.id, name: t.name, trader: t.trader })),
  maps: () => rankMaps(myTasks(), game.maps, state.active, state.done),
  findItems(q) {
    q = q.trim().toLowerCase();
    if (q.length < 2) return [];
    return need().items.filter((i) => `${i.shortName} ${i.name}`.toLowerCase().includes(q))
      .sort((a, b) => (b.shortName.toLowerCase() === q) - (a.shortName.toLowerCase() === q) || a.name.length - b.name.length)
      .slice(0, 12).map((i) => ({ id: i.id, name: i.name, shortName: i.shortName, icon: i.icon }));
  },
  getState: () => state,
  setState(patch) {
    for (const k of Object.keys(DEFAULTS)) if (k in patch && k !== 'folder' && k !== 'screens') state[k] = patch[k];
    if (patch.auto) watchScreen();
    if (patch.mode) { game = null; loadRun++; }
    else if (patch.traders && loaded) game = shape(loaded.raw, state.traders);
    saveState();
    return state;
  },
  claudeStatus: () => claudeStatus(),
  // Opens a window you can see, running Anthropic's own installer and sign-in.
  setUpClaude() {
    if (process.platform !== 'win32') throw new Error('This button only works on Windows.');
    const install = findClaude() ? '' : 'irm https://claude.ai/install.ps1 | iex; ';
    const script = `${install}$env:Path = "$env:USERPROFILE\\.local\\bin;$env:Path"; claude auth login; Write-Host "Done. You can close this window and go back to Raid Ready."`;
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    spawn('cmd.exe', ['/c', 'start', 'powershell.exe', '-NoExit', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { detached: true, stdio: 'ignore' }).unref();
  },
  shots: () => shotList(),
  startScan() { runScan(5000); },
  async addShots() {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Screenshots', extensions: ['png', 'jpg', 'jpeg'] }] });
    for (const f of r.filePaths) addImage(f, path.basename(f), nativeImage.createFromPath(f));
    return shotList();
  },
  dropShots(files) {
    const ids = [];
    for (const { name, data } of files) {
      const img = nativeImage.createFromBuffer(Buffer.from(data));
      if (img.isEmpty()) continue;
      const id = `drop-${Date.now()}-${ids.length}`;
      addImage(id, name, img); ids.push(id);
    }
    if (!ids.length) throw new Error('Those files are not PNG or JPG pictures.');
    return ids;
  },
  pasteShot() {
    const img = clipboard.readImage();
    if (img.isEmpty()) throw new Error('There is no picture on the clipboard.');
    addImage(`paste-${Date.now()}`, 'Pasted', img);
    return shotList();
  },
  async pickFolder() {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] });
    if (r.filePaths[0]) { state.folder = r.filePaths[0]; saveState(); watchShots(); }
    return shotList();
  },
  // how: { auto, whole, loot }. Answers with the new lists; the screen saves them, so they can be undone.
  async readShots(job, ids, how = {}) {
    need();
    const pics = how.auto ? ids.map((i) => autoShots.get(i)).filter(Boolean) : ids.filter((i) => shots.has(i)).map((i) => {
      const { image } = shots.get(i), look = autoLook(image).look;
      return { image, bar: look.screen === 'stash' ? look.bar : null };
    });
    if (how.auto) ids.forEach((i) => autoShots.delete(i));
    if (!pics.length) throw new Error('Pick at least one screenshot.');
    const want = job === 'gear' ? 'stash' : 'tasks';
    let got;
    try { got = await readShots(job, pics.map((p) => p.image.toJPEG(88).toString('base64')), !!how.auto); } catch (e) { if (how.auto) autoRun.forget(want); throw e; }
    if (how.auto && got.shows !== want) {
      // The app mistook this screen. Remember that, unless it is one Claude confirmed before.
      if (how.strip && got.shows === 'other') { state.screens = state.screens.filter((k) => !sameStrip(k.strip, how.strip)); saveState(); }
      return { skip: true };
    }
    const unknown = [];
    if (job === 'tasks') {
      const found = [];
      for (const n of got.tasks) { const t = matchTask(n, myTasks()); if (t) found.push(t.id); else unknown.push(n); }
      const r = applyTasks(state.active, state.finished, found, unknown, game.tasks, got.whole);
      const story = !got.sections.includes('side') && !got.sections.includes('all');
      const names = (l) => l.map((id) => game.tasks.find((t) => t.id === id)?.name).filter(Boolean);
      return { active: r.active, finished: r.finished, added: names(r.added), removed: names(r.removed), count: found.length, unknown, story };
    }
    const found = [];
    for (const g of got.items) {
      const m = matchItem(g, game.items);
      if (!m) { unknown.push(g.fullName || g.label); continue; }
      found.push({ id: m.item.id, name: m.item.name, icon: m.item.icon, count: Math.max(1, g.count), sure: m.sure,
        pic: Math.min(pics.length, Math.max(1, g.pic)) - 1, y: g.y / 100, place: g.place === 'case' ? `case:${g.caseTitle.trim().toLowerCase()}` : g.place });
    }
    if (how.loot) {
      const owned = new Map(state.owned.map((o) => [o.id, { ...o }]));
      for (const f of found) { const o = owned.get(f.id); if (o) o.count += f.count; else owned.set(f.id, { id: f.id, name: f.name, icon: f.icon, count: f.count, sure: f.sure, ok: true }); }
      return { owned: [...owned.values()], added: found.map((f) => ({ name: f.name, n: f.count })), removed: [], count: found.length, unknown };
    }
    const where = pics.map((p, i) => ({ bar: p.bar, covered: got.covered.includes(i + 1) }));
    // A scan you started yourself counts as the whole stash when no scroll bar was found to tell.
    const r = found.length ? applyReading(state.owned, found, where, { seen: seenSpans, whole: !!how.whole && where.every((w) => !w.bar), lower: !how.auto })
      : { owned: state.owned, added: [], removed: [], spans: [] };
    seenSpans = [...seenSpans, ...r.spans].slice(-60);
    return { owned: r.owned, added: r.added, removed: r.removed, count: new Set(found.map((f) => f.id)).size, unknown, placed: where.some((w) => w.bar) };
  },
  autoStatus: () => autoStatus,
  // Saves what Auto last saw to the desktop, to show someone who can help.
  saveView() {
    if (!lastView) throw new Error('Auto has not seen Tarkov yet. Turn Auto on, open your stash in Tarkov, then come back.');
    const f = path.join(app.getPath('desktop'), 'Raid Ready - what Auto sees.png');
    fs.writeFileSync(f, lastView.toPNG()); shell.showItemInFolder(f);
    return f;
  },
  forgetScreens() { state.screens = []; notThese.length = 0; askedAt.length = 0; autoRun.forget('stash'); autoRun.forget('tasks'); saveState(); },
};

for (const [name, fn] of Object.entries(api)) {
  ipcMain.handle(name, async (_e, ...a) => {
    try { return { value: await fn(...a) }; } catch (e) { return { error: e.message }; }
  });
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { win?.restore(); win?.focus(); });
  app.whenReady().then(() => {
    state = readState();
    win = new BrowserWindow({ width: 1280, height: 860, minWidth: 820, minHeight: 600, backgroundColor: '#14171a',
      autoHideMenuBar: true, title: 'Raid Ready',
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true } });
    win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.loadFile(path.join(__dirname, '../ui/index.html'));
    watchShots();
    if (state.auto) win.webContents.once('did-finish-load', () => watchScreen());
    hotkeyOn = globalShortcut.register(HOTKEY, () => runScan());
  });
  app.on('will-quit', () => globalShortcut.unregisterAll());
  app.on('window-all-closed', () => app.quit());
}
