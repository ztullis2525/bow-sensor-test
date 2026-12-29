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
const { createScan } = require('./scan');
const { lookAt } = require('./screens');
const { createAuto } = require('./auto');
const { questMap } = require('./questmap');
const { guns, ammoFor } = require('./ammo');
const { tradeList, pickTrades, betterThanSelling } = require('./trades');
const { questItems } = require('./quests');

if (process.env.RAID_READY_DATA) app.setPath('userData', process.env.RAID_READY_DATA);
const file = (n) => path.join(app.getPath('userData'), n);
const DEFAULTS = { mode: 'pvp-season', owned: [], active: [], finished: [], done: [], traders: {}, stations: {}, auto: false, budget: 300000, faction: '', folder: '' };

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

// ---- Auto. Looks at the screen now and then, on this PC only. Pictures go to Claude just when your stash or task list is new.
const autoShots = new Map(); // id -> image
let watching = false, autoRun = createAuto();
const wrongTabs = new Set(); // Tabs that turned out not to be the task list.
const tellAuto = (() => { let was = ''; return (text, force) => { if (text !== was || force) { was = text; win?.webContents.send('auto', { text }); } }; })();
const gameOpen = async () => (await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 } })).some((s) => /^EscapeFromTarkov/i.test(s.name));
const grabAll = async (height) => (await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: height * 4, height } })).map((s) => s.thumbnail).filter((i) => !i.isEmpty());
function autoLook(img) {
  const { width, height } = img.getSize();
  const small = height === 720 ? img : img.resize({ height: 720, quality: 'good' }), s = small.getSize();
  const look = lookAt(small.toBitmap(), s.width, s.height);
  if (look.screen === 'tasks' && wrongTabs.has(Math.round(look.tab * 50))) look.screen = '';
  // Watch the stash itself, or the middle of the task list. The turning character on the left does not count.
  const area = look.screen === 'tasks' ? [0, 0.1, 1.15, 0.8] : [width / height - 0.61, 0.07, 0.6, 0.8];
  const [x, y, w, h] = area.map((v) => Math.round(v * s.height));
  const px = small.crop({ x: Math.max(0, x), y, width: Math.min(w, s.width - Math.max(0, x)), height: h }).resize({ width: 120, height: 160, quality: 'good' }).toBitmap(), grey = [];
  for (let i = 0; i < px.length; i += 4) grey.push((px[i] + px[i + 1] + px[i + 2]) / 3);
  return { look, grey };
}
const isBlack = (img) => { const px = img.resize({ width: 32, height: 18 }).toBitmap(); let n = 0; for (let i = 0; i < px.length; i += 4) n += px[i] + px[i + 1] + px[i + 2]; return n < px.length * 0.75 * 2; };
async function watchScreen() {
  if (watching) return;
  watching = true; autoRun = createAuto(); autoShots.clear();
  let openAt = -Infinity, open = false, black = 0;
  while (state.auto) {
    try {
      if (Date.now() - openAt > 10000) { open = await gameOpen(); openAt = Date.now(); }
      if (!open) { tellAuto('Auto is on. Waiting for Tarkov to start.'); await wait(5000); continue; }
      if (scan) { await wait(1000); continue; }
      const near = autoRun.busy(), frames = await grabAll(near ? 1440 : 720);
      if (!frames.length) throw new Error('The screen could not be captured.');
      const seen = frames.map((img) => ({ img, ...autoLook(img) })), hit = seen.find((s) => s.look.screen) || seen[0];
      black = frames.every(isBlack) ? black + 1 : 0;
      tellAuto(black > 10 ? 'Auto only sees a black screen. Set Tarkov\'s screen mode to Borderless.'
        : hit.look.screen === 'stash' ? 'Auto sees your stash. Scroll from top to bottom.' : hit.look.screen === 'tasks' ? 'Auto sees your tasks.' : 'Auto is on. Open your stash or tasks in Tarkov.');
      const r = autoRun.add(hit.look, hit.grey, Date.now());
      for (const id of r.drop || []) autoShots.delete(id);
      if (r.keep) {
        // The first look is a small picture; take a sharp one to read.
        const img = near ? hit.img : (await grabAll(1440))[seen.indexOf(hit)];
        if (img) autoShots.set(r.keep, img);
        while (autoShots.size > 40) autoShots.delete(autoShots.keys().next().value);
      }
      if (r.read) win?.webContents.send('autoRead', { job: r.read.job === 'stash' ? 'gear' : 'tasks', ids: r.read.ids, full: r.read.full, tab: r.read.tab });
    } catch (e) { tellAuto(`Auto had a problem: ${e.message}`); await wait(5000); }
    await wait(autoRun.busy() ? 350 : 2000);
  }
  watching = false; autoShots.clear(); tellAuto('');
}

const need = () => { if (!game) throw new Error('Game data has not loaded yet. Press Refresh prices.'); return game; };

// What each trade is worth, holding back what your current quests still need.
const trades = () => {
  const { now } = questItems(myTasks(), state.active, { finished: state.finished, done: state.done, traders: state.traders });
  return tradeList(need(), state.owned, { traders: state.traders, hideout: state.stations, keep: new Map([...now].map(([id, n]) => [id, n.count])) });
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
  kit: (inRaid) => buildKit(need().items, state.owned, { traders: state.traders, budget: state.budget, inRaid }),
  questMap: (id) => questMap(id, myTasks(), game.maps, state.active, state.done),
  mapList: () => { const got = new Map(); for (const m of need().maps) { const p = place(m.id); if (m.id === p && m.dots.length > 20) got.set(p, m.name); } return [...got].map(([id, name]) => ({ id, name })); },
  guns: () => guns(need().items, state.owned),
  ammo: (gun) => ammoFor(need(), gun, state.owned, { traders: state.traders, hideout: state.stations }),
  trades(o) { const got = pickTrades(trades(), o); return { total: got.length, list: got.slice(0, 100) }; },
  space() {
    const { kit } = buildKit(need().items, state.owned, { inRaid: true });
    const r = makeSpace({ items: game.items, owned: state.owned, tasks: myTasks(), active: state.active, finished: state.finished, traders: state.traders, done: state.done,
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
    for (const k of Object.keys(DEFAULTS)) if (k in patch && k !== 'folder') state[k] = patch[k];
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
  async readShots(job, ids, auto) {
    const cut = auto && ids.map((i) => autoShots.get(i)).filter(Boolean).map((i) => i.toJPEG(88).toString('base64'));
    if (auto) ids.forEach((i) => autoShots.delete(i));
    need();
    const images = cut || ids.filter((i) => shots.has(i)).map((i) => shots.get(i).image.toJPEG(88).toString('base64'));
    if (!images.length) throw new Error('Pick at least one screenshot.');
    let got;
    try { got = await readShots(job, images, !!auto); } catch (e) { if (auto) autoRun.forget(job === 'gear' ? 'stash' : 'tasks'); throw e; }
    if (auto && got.shows !== (job === 'gear' ? 'stash' : 'tasks')) {
      if (job === 'tasks') wrongTabs.add(Math.round(auto.tab * 50));
      return { skip: true };
    }
    const unknown = [];
    if (job === 'tasks') {
      const found = [];
      for (const n of got.tasks) { const t = matchTask(n, myTasks()); if (t) found.push(t.id); else unknown.push(n); }
      return { found, unknown };
    }
    const found = new Map();
    for (const g of got.items) {
      const m = matchItem(g, game.items);
      if (!m) { unknown.push(g.fullName || g.label); continue; }
      const old = found.get(m.item.id);
      found.set(m.item.id, { id: m.item.id, name: m.item.name, icon: m.item.icon,
        count: Math.max(1, g.count) + (old ? old.count : 0), sure: m.sure && (!old || old.sure) });
    }
    return { found: [...found.values()], unknown };
  },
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
