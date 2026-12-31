// Tests de www/app.js au démarrage, avec un faux téléphone (faux plugins Capacitor,
// fausse page). Vérifie ce que l'appli écrit et programme, sans interface réelle.
// Lancé par npm test, après test-logic.mjs.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

process.env.TZ = 'Europe/Paris';
const src = f => readFileSync(new URL('../www/' + f, import.meta.url), 'utf8');
const local = t => new Date(t).toLocaleString('sv-SE').slice(0, 16); // « 2027-01-04 09:00 »
const tick = () => new Promise(r => setTimeout(r, 20));

// Démarre l'appli sur un faux téléphone. stored : texte enregistré sous la clé « monmemo »
// (null = première utilisation). getFails : la lecture du stockage échoue.
// format : simule une future version de l'appli { version, migrations } (format des données).
// docs : fichiers déjà présents dans Documents/ du téléphone (chemin → contenu).
// locked : fichiers de Documents/ créés par une installation précédente de l'appli (écriture et suppression refusées).
// journal : texte enregistré sous la clé « monmemo-journal ».
// at : heure du téléphone au démarrage (sinon l'heure réelle), que setClock change ensuite.
// installed : repère de l'installation en cours (window.MM_INSTALL). exact : autorisation des alarmes exactes.
// before : autres textes enregistrés dans le téléphone (clé → texte).
// web : réponses d'Internet (adresse → { status, data }), une adresse absente échoue comme sans réseau. Modifiable.
// slowFirstJournalWrite : la première écriture du journal met plus de temps que les suivantes.
async function startApp({ stored = null, getFails = false, pending = [], delivered = [], fail = {}, format = null, docs = {}, locked = [], journal = null, slowFirstJournalWrite = false, at = null, installed = null, exact = 'granted', before = {}, web = {} } = {}) {
  let clock = at;
  class PhoneDate extends Date {
    constructor(...a) { if (a.length || clock == null) super(...a); else super(clock); }
    static now() { return clock ?? Date.now(); }
  }
  const phone = new Map(pending.map(n => [n.id, n])); // notifications programmées dans le téléphone
  const log = { set: [], cancel: [], schedule: [], removed: [], scroll: [] };
  const store = new Map(stored == null ? [] : [['monmemo', stored]]);
  if (journal != null) store.set('monmemo-journal', journal);
  for (const [k, v] of Object.entries(before)) store.set(k, v);
  const notifListeners = {};
  const Preferences = {
    async get({ key }) { if (getFails) throw new Error('lecture'); return { value: store.has(key) ? store.get(key) : null }; },
    async set({ key, value }) {
      if (key === 'monmemo-journal' && slowFirstJournalWrite) { slowFirstJournalWrite = false; await new Promise(r => setTimeout(r, 60)); }
      log.set.push(key); store.set(key, value);
    },
  };
  const LocalNotifications = {
    async getPending() { return { notifications: [...phone.values()] }; },
    async cancel({ notifications }) { log.cancel.push(...notifications); notifications.forEach(n => phone.delete(n.id)); },
    async schedule({ notifications }) { if (fail.schedule) throw new Error('programmation'); log.schedule.push(...notifications); notifications.forEach(n => { phone.set(n.id, n); if (n.schedule.at <= PhoneDate.now()) delivered.push({ id: n.id }); }); return {}; },
    async getAll({ state }) { assert.equal(state, 'TRIGGERED'); return { notifications: [...phone.values()].filter(n => n.extra && n.extra.at <= PhoneDate.now()) }; },
    async getDeliveredNotifications() { return { notifications: delivered }; },
    async removeDeliveredNotificationsById({ ids }) { log.removed.push(...ids); ids.forEach(id => { phone.delete(id); delivered = delivered.filter(n => n.id !== id); }); },
    async checkPermissions() { return { display: 'granted' }; },
    async requestPermissions() { return { display: 'granted' }; },
    async checkExactNotificationSetting() { return { exact_alarm: exact }; },
    async createChannel({ id }) { if (fail.channel) throw new Error('canal'); if (id === 'rappels') log.channel = (log.channel || 0) + 1; },
    async registerActionTypes() {}, addListener(type, fn) { notifListeners[type] = fn; },
  };
  const appListeners = {};
  const CapacitorHttp = { async get({ url }) { log.http = (log.http || 0) + 1; await tick(); if (!web[url]) throw new Error('réseau ' + url); return web[url]; } };
  // Module Android de l'agenda (plugins/agenda) : log.plan est le dernier programme de notifications reçu, null s'il est arrêté.
  const AgendaBackground = {
    async plan({ plan }) { if (fail.plan) throw new Error('module'); log.plan = JSON.parse(plan); }, async clear() { log.plan = null; },
    addListener(type, fn) { agendaListeners[type] = fn; },
  };
  const agendaListeners = {};
  const App = { addListener(type, fn) { appListeners[type] = fn; }, async minimizeApp() {} };
  const documents = new Map(Object.entries(docs));
  const inDocs = directory => assert.equal(directory, 'DOCUMENTS', 'copie automatique : dossier Documents');
  const Filesystem = {
    async writeFile({ path, data, directory }) { inDocs(directory); if (fail.write || locked.includes(path)) throw new Error('open failed: EACCES (Permission denied)'); documents.set(path, data); return { uri: 'file://' + path }; },
    async readdir({ path, directory }) { inDocs(directory); return { files: [...documents.keys()].filter(k => k.startsWith(path + '/')).map(k => ({ name: k.slice(path.length + 1) })) }; },
    async deleteFile({ path, directory }) { inDocs(directory); if (locked.includes(path)) throw new Error('EACCES'); documents.delete(path); },
    async readFile({ path, directory }) { inDocs(directory); if (!documents.has(path)) throw new Error('fichier absent'); return { data: documents.get(path) }; },
  };
  const els = new Map();
  const handlers = {}, winHandlers = {}, timers = []; // timers : jamais lancés d'eux-mêmes, voir runTimer
  const el = id => { if (!els.has(id)) els.set(id, { id, innerHTML: '', value: '', focus() {}, click() {}, scrollIntoView() { log.scrolledTo = id; } }); return els.get(id); };
  const ctx = {
    Math, Date: PhoneDate, Intl, String, Number, Array, Object, JSON, Set, Map, Promise, Error, RegExp,
    console: { log() {}, warn() {}, error() {} },
    setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout: id => { if (timers[id - 1]) timers[id - 1].cleared = true; }, setInterval: () => 0,
    scrollY: 0, scrollTo: (x, y) => { log.scroll.push(y); ctx.scrollY = y; },
    Capacitor: { isNativePlatform: () => true }, MM_INSTALL: installed,
    capacitorPreferences: { Preferences },
    capacitorLocalNotifications: { LocalNotifications },
    capacitorApp: { App },
    capacitorExports: { CapacitorHttp, registerPlugin: name => { assert.equal(name, 'AgendaBackground'); return AgendaBackground; } },
    capacitorFilesystemPluginCapacitor: { Filesystem },
    document: { getElementById: id => !id.startsWith('jour-') || el('view').innerHTML.includes(`id="${id}"`) ? el(id) : null, addEventListener(type, fn) { handlers[type] = fn; } },
  };
  ctx.addEventListener = (type, fn) => { winHandlers[type] = fn; };
  // Clavier : hauteur visible de la page, champ actif et positions à l'écran (voir openKeyboard).
  const rect = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });
  ctx.visualViewport = { height: 800, addEventListener(type, fn) { winHandlers['viewport-' + type] = fn; } };
  ctx.scrollBy = (x, dy) => { ctx.scrollY = Math.max(0, ctx.scrollY + dy); };
  ctx.document.querySelector = sel => sel === '.bar' ? rect(35, 96) : null;
  // Change la hauteur visible, le champ id étant actif et son bord haut à top pixels du haut de l'écran.
  const resizeView = (height, id, top) => { ctx.document.activeElement = { id, ...rect(top, top + 46) }; ctx.visualViewport.height = height; winHandlers['viewport-resize'](); };
  ctx.window = ctx.globalThis = ctx;
  vm.createContext(ctx);
  let logic = src('logic.js');
  if (format) {
    const line = /const FORMAT_VERSION = \d+;/;
    assert.ok(line.test(logic), 'FORMAT_VERSION introuvable dans logic.js');
    logic = logic.replace(line, `const FORMAT_VERSION = ${format.version};`);
  }
  vm.runInContext(logic, ctx);
  if (format) Object.assign(ctx.MM.MIGRATIONS, format.migrations);
  vm.runInContext(src('app.js'), ctx);
  for (let i = 0; i < 5; i++) await tick();
  // Simule le choix d'un fichier de sauvegarde puis « Remplacer mes données ».
  async function importBackup(text) {
    await handlers.change({ target: { id: 'impFile', files: [{ text: async () => text }] } });
    const button = { dataset: { act: 'import-ok' }, closest: () => null };
    handlers.click({ target: { closest: () => button } });
    for (let i = 0; i < 5; i++) await tick();
  }
  // Simule un appui sur un bouton de l'appli (data-act), dans le menu ⋮ s'il y est affiché.
  async function press(act, v, id) {
    const inMenu = String(el('menu').innerHTML).includes(`data-act="${act}"`);
    const button = { dataset: { act, v, id }, closest: sel => sel === '.menu' && inMenu ? {} : null };
    handlers.click({ target: { closest: () => button } });
    for (let i = 0; i < 5; i++) await tick();
  }
  const handlersChange = async file => { await handlers.change({ target: { id: 'impFile', files: [file] } }); await tick(); };
  // Simule un événement du doigt (pointerdown…) sur la ligne de la tâche id.
  // Chaque ligne (li) fait 400 pixels de large ; rows[id].firstElementChild.style montre son déplacement.
  const rows = {};
  const rowOf = id => rows[id] || (rows[id] = { dataset: { lp: id }, offsetWidth: 400, firstElementChild: { style: {} } });
  const pointer = (type, id, x = 0, y = 0) => handlers[type]({ clientX: x, clientY: y, target: { closest: sel => sel === '[data-lp]' ? rowOf(id) : null } });
  // Simule un appui sur le rond de la tâche id, dans sa ligne.
  const check = id => { const b = { dataset: { act: 'check', id }, closest: sel => sel === '.sw' ? rowOf(id) : null }; handlers.click({ target: { closest: () => b } }); };
  // Lance le dernier minuteur de cette durée (ms), comme si le temps avait passé.
  const waiting = ms => timers.filter(x => x.ms === ms && !x.cleared);
  const runTimer = ms => { const t = waiting(ms).pop(); assert.ok(t, 'minuteur de ' + ms + ' ms attendu'); t.cleared = true; t.fn(); };
  // Simule le choix d'une valeur dans le calendrier ou l'horloge d'Android (champ id).
  const change = async id => { handlers.change({ target: { id, matches: sel => sel.split(',').includes('#' + id) } }); await tick(); };
  // Simule un appui sur un bouton d'une notification (actionId : 'fait', 'plus1h', 'demain', 'tap').
  async function notif(actionId, extra) {
    notifListeners.localNotificationActionPerformed({ actionId, notification: { extra } });
    for (let i = 0; i < 5; i++) await tick();
  }
  const journalEntries = () => JSON.parse(store.get('monmemo-journal')).entries;
  // Rappels de tâche programmés dans le téléphone : [identifiant, « 2027-01-04 09:00 »], par date.
  const reminders = () => [...phone.values()].filter(n => n.extra && n.extra.k === 't').sort((a, b) => a.schedule.at - b.schedule.at).map(n => [n.id, local(n.schedule.at)]);
  const type = (id, value) => handlers.input({ target: { id, value } }); // saisie dans un champ
  const resume = async () => { appListeners.resume(); for (let i = 0; i < 5; i++) await tick(); }; // retour dans l'appli
  const openDay = async day => { await agendaListeners.openDay({ day }); }; // notification de l'agenda touchée
  const clearShade = () => { delivered = []; }; // Android vide le volet, les fiches restent
  return { openDay, type, resume, clearShade, reminders, setClock: t => { clock = t; }, log, store, notif, journalEntries, documents, importBackup, press, check, resizeView, handlersChange, fail, winHandlers, el, pointer, rowOf, runTimer, waiting, change, html: () => el('view').innerHTML + el('toast').innerHTML, dlg: () => el('dlg').innerHTML, scrollY: () => ctx.scrollY, setScroll: y => { ctx.scrollY = y; } };
}

let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('ok -', name); };

const pendingReminder = { id: 42, title: 'Dentiste', extra: { k: 't', taskId: 'a', at: Date.now() + 864e5 } };

await test('démarrage normal : les tâches enregistrées sont lues et affichées', async () => {
  const saved = JSON.stringify({ version: 1, tasks: [{ id: 'a', title: 'Dentiste', done: false, rem: [{ id: 'r', at: Date.now() + 864e5 }], rec: null }] });
  const app = await startApp({ stored: saved });
  assert.ok(app.html().includes('Dentiste'));
});
await test('données illisibles au démarrage : rien n’est écrasé ni annulé', async () => {
  const corrupt = '{"version":1,"tasks":[{"id":"a","title":"Dent';
  const app = await startApp({ stored: corrupt, pending: [pendingReminder] });
  assert.equal(app.store.get('monmemo'), corrupt, 'les données d’origine doivent rester intactes');
  assert.deepEqual(app.log.cancel, [], 'aucun rappel ne doit être annulé');
  assert.ok(app.html().includes("n'ont pas pu être lues"), 'un message doit le dire');
});
await test('données illisibles : une copie est gardée à part', async () => {
  const corrupt = 'pas du json';
  const app = await startApp({ stored: corrupt });
  assert.equal(app.store.get('monmemo-illisible'), corrupt);
});
await test('lecture du stockage en échec : rien n’est écrasé ni annulé', async () => {
  const app = await startApp({ stored: '{"version":1,"tasks":[]}', getFails: true, pending: [pendingReminder] });
  assert.deepEqual(app.log.set, []);
  assert.deepEqual(app.log.cancel, []);
});
await test('données illisibles : l’import d’une sauvegarde remet tout en marche', async () => {
  const app = await startApp({ stored: 'pas du json' });
  await app.importBackup(JSON.stringify({ app: 'MonMémo', version: 1, tasks: [{ id: 'b', title: 'Pain', done: false, rem: [{ id: 'r', at: Date.now() + 864e5 }], rec: null }] }));
  assert.equal(JSON.parse(app.store.get('monmemo')).tasks[0].title, 'Pain');
  assert.equal(app.log.schedule.filter(x => x.extra.k === 't').length, 1, 'le rappel de la sauvegarde est programmé');
  assert.ok(!app.html().includes("n'ont pas pu être lues"));
});
await test('démarrage : programme les rappels manquants et annule ceux d’une tâche disparue', async () => {
  const at = Date.now() + 864e5;
  const saved = JSON.stringify({ version: 1, tasks: [{ id: 'a', title: 'Pain', done: false, rem: [{ id: 'r', at }], rec: null }] });
  const app = await startApp({ stored: saved, pending: [{ id: 42, extra: { k: 't', taskId: 'disparue', at } }] });
  assert.deepEqual(app.log.cancel.map(x => x.id), [42]);
  const reminders = app.log.schedule.filter(x => x.extra.k === 't');
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].title, 'Pain');
  assert.equal(reminders[0].actionTypeId, 'rappel');
});
await test('démarrage : retire du volet la notification d’une tâche déjà faite', async () => {
  const saved = JSON.stringify({ version: 1, nmap: { 7: 'a' }, tasks: [{ id: 'a', title: 'Pain', done: true, doneAt: Date.now(), rem: [{ id: 'r', at: Date.now() - 36e5 }], rec: null }] });
  const app = await startApp({ stored: saved, delivered: [{ id: 7 }] });
  assert.deepEqual(app.log.removed, [7]);
});
const oneTask = () => JSON.stringify({ version: 1, tasks: [{ id: 'a', title: 'Pain', done: false, rem: [{ id: 'r', at: Date.now() + 864e5 }], rec: null }] });
await test('rappels impossibles à programmer : un bandeau le dit, « Réessayer » le fait disparaître', async () => {
  const app = await startApp({ stored: oneTask(), fail: { schedule: true } });
  assert.ok(app.html().includes("Les rappels n'ont pas pu être mis à jour"));
  app.fail.schedule = false;
  await app.press('retry-sync');
  assert.ok(!app.html().includes("Les rappels n'ont pas pu être mis à jour"));
  assert.equal(app.log.schedule.filter(x => x.extra.k === 't').length, 1);
});
await test('canal de notification impossible à créer : bandeau, et « Réessayer » le recrée', async () => {
  const app = await startApp({ stored: oneTask(), fail: { channel: true } });
  assert.ok(app.html().includes("Les rappels n'ont pas pu être mis à jour"));
  app.fail.channel = false;
  await app.press('retry-sync');
  assert.equal(app.log.channel, 1);
  assert.ok(!app.html().includes("Les rappels n'ont pas pu être mis à jour"));
});
await test('erreur inattendue : un message s’affiche au lieu de rien', async () => {
  const app = await startApp({ stored: oneTask() });
  app.winHandlers.unhandledrejection({ reason: new Error('boum') });
  app.winHandlers.error({ message: 'boum 2' });
  assert.ok(app.html().includes('Erreur inattendue'));
});
await test('fichier d’import illisible : le message le distingue d’un mauvais fichier', async () => {
  const app = await startApp({ stored: oneTask() });
  await app.handlersChange({ text: async () => { throw new Error('lecture'); } });
  assert.ok(app.html().includes("Impossible de lire ce fichier"));
});
await test('mauvais fichier d’import : le message s’affiche tout de suite', async () => {
  const app = await startApp({ stored: oneTask() });
  await app.handlersChange({ text: async () => 'une photo' });
  assert.ok(app.html().includes('pas une sauvegarde MonMémo valide'));
});
await test('première utilisation : l’appli démarre vide et enregistre normalement', async () => {
  const app = await startApp({ stored: null });
  assert.ok(app.log.set.includes('monmemo'));
  assert.ok(!app.html().includes("n'ont pas pu être lues"));
});


// ---------- Format des données et migrations ----------
const FUTURE = { version: 2, migrations: { 1: o => { o.tasks.forEach(t => { t.migree = true; }); return o; } } };
await test('ancien format au démarrage : données migrées, enregistrées, et copie de l’original gardée', async () => {
  const old = oneTask();
  const app = await startApp({ stored: old, format: FUTURE });
  const saved = JSON.parse(app.store.get('monmemo'));
  assert.equal(saved.version, 2);
  assert.equal(saved.tasks[0].migree, true);
  assert.equal(app.store.get('monmemo-avant-migration'), old, 'copie exacte de l’original');
  assert.equal(app.log.schedule.filter(x => x.extra.k === 't').length, 1, 'les rappels restent programmés');
  assert.ok(!app.html().includes("n'ont pas pu être lues"));
});
await test('format actuel au démarrage : pas de copie avant migration', async () => {
  const app = await startApp({ stored: oneTask() });
  assert.ok(!app.store.has('monmemo-avant-migration'));
  assert.equal(JSON.parse(app.store.get('monmemo')).version, 1);
});
await test('données d’une version plus récente au démarrage : rien n’est écrit ni annulé, un bandeau le dit', async () => {
  const newer = JSON.stringify({ version: 99, tasks: [{ id: 'a', title: 'Pain', rem: [] }] });
  const app = await startApp({ stored: newer, pending: [pendingReminder] });
  assert.deepEqual(app.log.set, []);
  assert.deepEqual(app.log.cancel, []);
  assert.equal(app.store.get('monmemo'), newer);
  assert.ok(app.html().includes('version plus récente'));
  assert.ok(!app.html().includes("n'ont pas pu être lues"), 'pas le message des données abîmées');
});
await test('données d’une version plus récente : l’import d’une sauvegarde remet tout en marche', async () => {
  const app = await startApp({ stored: JSON.stringify({ version: 99, tasks: [] }) });
  await app.importBackup(oneTask());
  assert.equal(JSON.parse(app.store.get('monmemo')).tasks[0].title, 'Pain');
  assert.ok(!app.html().includes('version plus récente'));
});
await test('import d’une sauvegarde d’une version plus récente : refusée avec un message clair', async () => {
  const app = await startApp({ stored: oneTask() });
  await app.handlersChange({ text: async () => JSON.stringify({ app: 'MonMémo', version: 99, tasks: [] }) });
  assert.ok(app.html().includes('version plus récente'));
  assert.ok(!app.html().includes('Importer cette sauvegarde'));
});
await test('import d’une sauvegarde d’un ancien format : migrée avant d’être utilisée', async () => {
  const app = await startApp({ stored: oneTask(), format: FUTURE });
  await app.importBackup(JSON.stringify({ app: 'MonMémo', version: 1, tasks: [{ id: 'b', title: 'Lait', done: false, rem: [], rec: null }] }));
  const saved = JSON.parse(app.store.get('monmemo'));
  assert.equal(saved.version, 2);
  assert.equal(saved.tasks[0].title, 'Lait');
  assert.equal(saved.tasks[0].migree, true);
});


// ---------- Copie automatique dans Documents/MonMemo ----------
const todayFile = () => {
  const d = new Date(); const p = x => String(x).padStart(2, '0');
  return `MonMemo/MonMemo-auto-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
};
await test('copie automatique : après un enregistrement, la copie du jour se relit à l’import', async () => {
  const app = await startApp({ stored: oneTask() });
  const r = app.documents.get(todayFile());
  assert.ok(r, 'la copie du jour existe');
  const o = JSON.parse(r);
  assert.equal(o.app, 'MonMémo');
  assert.equal(o.tasks[0].title, 'Pain');
});
await test('copie automatique : garde les 7 plus récentes et ne touche pas aux autres fichiers', async () => {
  const docs = { 'MonMemo/notes.txt': 'à moi', 'MonMemo/MonMemo-sauvegarde-2026-01-01.json': '{}' };
  for (let i = 1; i <= 8; i++) docs[`MonMemo/MonMemo-auto-2000-01-0${i}.json`] = '{}';
  const app = await startApp({ stored: oneTask(), docs });
  const autos = [...app.documents.keys()].filter(k => k.includes('-auto-')).sort();
  assert.equal(autos.length, 7);
  assert.ok(autos.includes(todayFile()));
  assert.ok(!autos.includes('MonMemo/MonMemo-auto-2000-01-02.json'), 'les plus anciennes sont supprimées');
  assert.equal(app.documents.get('MonMemo/notes.txt'), 'à moi');
  assert.ok(app.documents.has('MonMemo/MonMemo-sauvegarde-2026-01-01.json'));
});
await test('copie automatique : rien n’est écrit quand les données n’ont pas pu être lues', async () => {
  const app = await startApp({ stored: 'pas du json', docs: { 'MonMemo/MonMemo-auto-2000-01-01.json': '{}' } });
  assert.deepEqual([...app.documents.keys()], ['MonMemo/MonMemo-auto-2000-01-01.json']);
});
await test('copie automatique impossible : un message le dit, les données restent enregistrées', async () => {
  const app = await startApp({ stored: oneTask(), fail: { write: true } });
  assert.ok(app.html().includes('pas pu être faite. Tes tâches sont bien enregistrées'));
  assert.ok(!app.html().includes('EACCES'), 'pas de message technique');
  assert.ok(app.log.set.includes('monmemo'));
});

await test('restaurer une copie automatique : liste des copies, la plus récente d’abord, puis remplacement', async () => {
  const backup = (title, n) => JSON.stringify({ app: 'MonMémo', version: 1, exportedAt: '2026-12-10T20:00:00.000Z', tasks: Array.from({ length: n }, (_, i) => ({ id: 'x' + i, title: title + i, done: false, rem: [], rec: null })) });
  const docs = {
    'MonMemo/MonMemo-auto-2000-01-01.json': backup('Ancienne', 1),
    'MonMemo/MonMemo-auto-2000-01-03.json': backup('Récente', 3),
    'MonMemo/MonMemo-auto-2000-01-02.json': 'abîmé',
    'MonMemo/notes.txt': 'à moi',
  };
  const app = await startApp({ stored: oneTask(), docs });
  await app.press('autos');
  const list = app.dlg();
  assert.ok(list.indexOf('2000-01-03') < list.indexOf('2000-01-01'), 'la plus récente d’abord');
  assert.ok(list.includes('3 tâches') && list.includes('1 tâche<'), 'nombre de tâches affiché');
  assert.match(list, /data-v="MonMemo-auto-2000-01-02.json" disabled>[^<]*illisible/, 'copie abîmée signalée et non choisissable');
  assert.ok(!list.includes('notes.txt'));
  await app.press('auto-pick', 'MonMemo-auto-2000-01-03.json');
  assert.ok(app.dlg().includes('Importer cette sauvegarde ?') && app.dlg().includes('3 tâches'));
  await app.press('import-ok');
  assert.deepEqual(JSON.parse(app.store.get('monmemo')).tasks.map(t => t.title), ['Récente0', 'Récente1', 'Récente2']);
});
await test('restaurer une copie automatique : aucune copie visible, la fenêtre dit où chercher', async () => {
  const app = await startApp({ stored: 'pas du json' });
  await app.press('autos');
  assert.ok(app.dlg().includes('Aucune copie automatique trouvée'));
  assert.ok(app.dlg().includes('Documents › MonMemo'));
});

await test('copie automatique après réinstallation : fichier du jour verrouillé, copie numérotée, sans message', async () => {
  const today = todayFile();
  const docs = { [today]: oneTask() };
  for (let i = 1; i <= 8; i++) docs[`MonMemo/MonMemo-auto-2000-01-0${i}.json`] = '{}';
  const locked = Object.keys(docs);
  const app = await startApp({ stored: oneTask(), docs, locked });
  const second = today.replace('.json', '-2.json');
  assert.ok(app.documents.has(second), 'copie écrite sous le numéro 2');
  assert.ok(!app.html().includes('pas pu être faite'), 'aucun message');
  locked.forEach(f => assert.ok(app.documents.has(f), 'les copies de l’ancienne installation restent'));
  await app.press('autos');
  assert.ok(app.dlg().indexOf(second.slice(8)) < app.dlg().indexOf(today.slice(8) + '"'), 'la nouvelle copie est en tête de liste');
});

// ---------- Création d'un rappel : boutons des jours et des heures ----------
const dayAt = (days, h, m = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); d.setHours(h, m, 0, 0); return d.getTime(); };
const isoDay = days => { const d = new Date(dayAt(days, 12)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const twoTasks = () => JSON.stringify({ version: 1, tasks: ['a', 'b'].map(id => ({ id, title: 'Tâche ' + id, done: false, rem: [{ id: 'r' + id, at: Date.now() + 864e5 }], rec: null })) });
const remIds = html => [...new Set([...html.matchAll(/data-act="(?:open-rem|rem-day)" data-id="(\w+)"/g)].map(m => m[1]))];
const savedTask = app => JSON.parse(app.store.get('monmemo')).tasks.at(-1);
async function newTask(app, title = 'Test') { await app.press('new'); app.el('fTitle').value = title; }

await test('nouvelle tâche : demain 9h est déjà choisi, et le résumé dit le jour en toutes lettres', async () => {
  const app = await startApp();
  await newTask(app);
  const weekday = new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(dayAt(1, 12));
  assert.ok(app.html().includes(`Tu recevras le rappel<b>${weekday} `), 'résumé avec le jour de la semaine');
  assert.ok(app.html().includes(`data-act="rem-day" data-id="${remIds(app.html())[0]}" data-v="${isoDay(1)}" aria-pressed="true"`), 'Demain choisi');
  await app.press('save');
  assert.deepEqual(savedTask(app).rem.map(r => r.at), [dayAt(1, 9)]);
});
await test('rappel : un appui sur une heure puis un jour suffit', async () => {
  const app = await startApp();
  await newTask(app);
  const [id] = remIds(app.html());
  await app.press('rem-time', '17:00', id);
  await app.press('rem-day', isoDay(3), id);
  assert.ok(app.html().includes('à 17h00'));
  await app.press('save');
  assert.deepEqual(savedTask(app).rem.map(r => r.at), [dayAt(3, 17)]);
});
await test('rappel : « Autre heure… » prend la valeur choisie', async () => {
  const app = await startApp();
  await newTask(app);
  const [id] = remIds(app.html());
  app.el('rt-' + id).value = '10:30';
  await app.change('rt-' + id);
  assert.ok(app.html().includes('à 10h30'), 'résumé mis à jour');
  assert.ok(app.html().includes('<label class="pill on">10h30'), 'l’heure choisie remplace « Autre heure… »');
  await app.press('save');
  assert.deepEqual(savedTask(app).rem.map(r => r.at), [dayAt(1, 10, 30)]);
});
await test('« Autre jour… » : le calendrier dit le jour de la semaine et ne choisit que le jour', async () => {
  const app = await startApp();
  await newTask(app);
  const [id] = remIds(app.html());
  const long = n => new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(dayAt(n, 12));
  await app.press('cal', '', id);
  await app.press('cal-day', isoDay(20));
  const title = long(20)[0].toUpperCase() + long(20).slice(1);
  assert.ok(app.dlg().includes(`${title}</h3>`), 'jour en toutes lettres dans la fenêtre');
  assert.ok(!app.dlg().includes('cal-time') && !app.dlg().includes('9h00'), 'pas de choix d’heure dans le calendrier');
  assert.ok(!app.html().includes(long(20)), 'rien ne change dans la tâche avant de valider');
  await app.press('cal-ok');
  assert.equal(app.dlg(), '');
  assert.ok(app.html().includes(`${long(20)} à 9h00`), 'l’heure déjà choisie est gardée');
  await app.press('save');
  assert.deepEqual(savedTask(app).rem.map(r => r.at), [dayAt(20, 9)]);
});
await test('« Autre jour… » : « Annuler » garde le jour d’avant ; changer de mois ne choisit rien', async () => {
  const app = await startApp();
  await newTask(app);
  const [id] = remIds(app.html());
  await app.press('cal', '', id);
  const before = app.dlg();
  await app.press('cal-move', '1');
  assert.notEqual(app.dlg(), before);
  await app.press('cal-move', '-1');
  assert.equal(app.dlg(), before);
  await app.press('cal-day', isoDay(20));
  await app.press('close');
  await app.press('save');
  assert.deepEqual(savedTask(app).rem.map(r => r.at), [dayAt(1, 9)]);
});
await test('rappel : une horloge laissée vide ne remplace pas l’heure choisie', async () => {
  const app = await startApp();
  await newTask(app);
  const [id] = remIds(app.html());
  app.el('rt-' + id).value = '';
  await app.press('save');
  assert.deepEqual(savedTask(app).rem.map(r => r.at), [dayAt(1, 9)]);
});
await test('« + Ajouter un autre rappel » : le premier se replie, le nouveau part de demain 9h', async () => {
  const app = await startApp();
  await newTask(app);
  const [first] = remIds(app.html());
  await app.press('rem-time', '17:00', first);
  await app.press('add-rem');
  const ids = remIds(app.html());
  assert.equal(ids.length, 2);
  assert.ok(app.html().includes(`data-act="open-rem" data-id="${first}"`), 'le rappel 1 est replié');
  assert.ok(app.html().includes('Rappel 2 · Jour'));
  await app.press('open-rem', undefined, first);
  assert.ok(app.html().includes(`data-act="open-rem" data-id="${ids[1]}"`), 'toucher le rappel 1 replie le rappel 2');
  await app.press('save');
  assert.deepEqual(savedTask(app).rem.map(r => r.at), [dayAt(1, 17), dayAt(1, 9)]);
});
await test('rappel : « × » retire un rappel, mais jamais le dernier', async () => {
  const app = await startApp();
  await newTask(app);
  assert.ok(!app.html().includes('data-act="del-rem"'), 'un seul rappel : pas de ×');
  await app.press('add-rem');
  const ids = remIds(app.html());
  await app.press('del-rem', undefined, ids[0]);
  assert.deepEqual(remIds(app.html()), [ids[1]]);
  assert.ok(!app.html().includes('data-act="del-rem"'));
});
await test('tâche sans rappel : ni bouton « Aucun », ni section « Sans rappel »', async () => {
  const app = await startApp({ stored: twoTasks() });
  assert.ok(!app.html().includes('Sans rappel'));
  await app.press('new');
  assert.ok(!app.html().includes('Aucun'));
});
await test('tâche sans rappel d’une ancienne sauvegarde : visible, et demain 9h proposé à l’ouverture', async () => {
  const none = id => ({ id, title: 'Ancienne ' + id, done: false, rem: [], rec: null });
  const app = await startApp({ stored: JSON.stringify({ version: 1, tasks: [none('a'), none('b')] }) });
  assert.ok(app.html().includes('En attente <span class="n">2</span>'));
  assert.ok(app.html().includes('Ancienne a') && app.html().includes('Ancienne b'));
  assert.ok(!app.html().includes('data-act="row-post"'), 'rien à reporter');
  await app.press('open', undefined, 'a');
  app.el('fTitle').value = 'Ancienne a';
  await app.press('save');
  assert.deepEqual(JSON.parse(app.store.get('monmemo')).tasks.find(t => t.id === 'a').rem.map(r => r.at), [dayAt(1, 9)]);
});
await test('écran d’une tâche : « Annuler » (✕) et « Enregistrer » sont en haut', async () => {
  const app = await startApp();
  await newTask(app);
  const html = app.html();
  assert.ok(html.indexOf('data-act="save"') < html.indexOf('id="fTitle"'), 'Enregistrer avant le titre');
  assert.equal(html.split('data-act="save"').length, 2, 'un seul bouton Enregistrer');
  await app.press('home');
  assert.ok(!app.store.has('monmemo') || JSON.parse(app.store.get('monmemo')).tasks.length === 0, 'Annuler n’enregistre rien');
});

await test('« Enregistrer » sans titre : l’erreur est en haut de l’écran, donc on y remonte', async () => {
  const app = await startApp();
  await newTask(app, '');
  app.setScroll(300);
  await app.press('save');
  assert.ok(app.html().includes('Le titre est obligatoire'));
  assert.equal(app.scrollY(), 0);
});
await test('note : repliée à l’ouverture, un appui l’ouvre, et replier garde le texte', async () => {
  const app = await startApp();
  await newTask(app);
  assert.ok(app.html().includes('Ajouter une note') && !app.html().includes('id="fNote"'));
  await app.press('note');
  assert.ok(app.html().includes('id="fNote"'));
  app.el('fNote').value = 'Première ligne\nDeuxième';
  await app.press('note');
  assert.ok(app.html().includes('<span class="full">Première ligne\nDeuxième</span>') && !app.html().includes('id="fNote"'), 'toutes les lignes, sans champ');
  app.el('fNote').value = 'valeur périmée';
  await app.press('save');
  assert.equal(savedTask(app).note, 'Première ligne\nDeuxième', 'note repliée : enregistrée sans être relue');
});

await test('bulle du rappel : dit le résultat, s’éclaire seulement quand il change, et signale un rappel passé', async () => {
  const app = await startApp();
  await newTask(app);
  assert.ok(app.html().includes('Tu recevras le rappel') && !app.html().includes('prev changed'), 'rien à l’ouverture');
  await app.press('rem-time', '17:00', remIds(app.html())[0]);
  assert.ok(app.html().includes('prev changed') && app.html().includes('à 17h00</b>'));
  await app.press('note');
  assert.ok(!app.html().includes('prev changed'), 'le résultat n’a pas changé');
  await app.press('home');
  const old = await startApp({ stored: JSON.stringify({ version: 1, tasks: [{ id: 'p', title: 'Passée', done: false, rem: [{ id: 'x', at: Date.now() - 864e5 }], rec: null, base: null, next: null }] }) });
  await old.press('open', undefined, 'p');
  assert.ok(old.html().includes('Rappel déjà passé') && !old.html().includes('Tu recevras'));
});

await test('clavier : un champ caché sous l’en-tête est ramené dessous, sinon la page ne bouge pas', async () => {
  const app = await startApp();
  await newTask(app);
  app.setScroll(83); // Android a trop défilé : le titre (68) est sous le bas de l'en-tête (96)
  app.resizeView(482, 'fTitle', 68);
  app.runTimer(400);
  assert.equal(app.scrollY(), 0);
  app.setScroll(20);
  app.resizeView(400, 'fTitle', 131); // visible : on ne touche à rien
  app.runTimer(400);
  assert.equal(app.scrollY(), 20);
  const waiting = app.waiting(400).length;
  app.resizeView(800, 'fTitle', 68); // le clavier se ferme
  assert.equal(app.waiting(400).length, waiting);
});

// ---------- Appui long sur une tâche de la liste ----------
await test('appui long : « Supprimer » apparaît, et le relâchement n’ouvre pas la tâche', async () => {
  const app = await startApp({ stored: twoTasks() });
  app.pointer('pointerdown', 'a');
  app.runTimer(500);
  assert.ok(app.html().includes('data-act="row-del" data-id="a"'));
  app.pointer('pointerup', 'a');
  await app.press('open', undefined, 'a'); // le « clic » qui suit le relâchement
  assert.ok(app.html().includes('data-act="row-del" data-id="a"'), 'toujours sur la liste, bouton affiché');
});
await test('appui long : « Supprimer » supprime sans confirmation, « Annuler » la remet', async () => {
  const app = await startApp({ stored: twoTasks() });
  app.pointer('pointerdown', 'a');
  app.runTimer(500);
  app.pointer('pointerup', 'a');
  app.pointer('pointerdown', 'a'); // appui sur « Supprimer »
  await app.press('row-del', undefined, 'a');
  assert.equal(app.dlg(), '', 'pas de fenêtre de confirmation');
  assert.deepEqual(JSON.parse(app.store.get('monmemo')).tasks.map(t => t.id), ['b']);
  assert.ok(app.html().includes('Supprimée : Tâche a') && app.html().includes('data-act="undo"'), 'le message reprend le titre');
  await app.press('undo');
  assert.deepEqual(JSON.parse(app.store.get('monmemo')).tasks.map(t => t.id), ['a', 'b']);
});
await test('appui long : toucher ailleurs fait disparaître « Supprimer » sans rien faire d’autre', async () => {
  const app = await startApp({ stored: twoTasks() });
  app.pointer('pointerdown', 'a');
  app.runTimer(500);
  app.pointer('pointerdown', 'b'); // nouvel appui, court
  await app.press('check', undefined, 'b');
  assert.ok(!app.html().includes('data-act="row-del"'));
  assert.equal(JSON.parse(app.store.get('monmemo')).tasks.filter(t => t.done).length, 0, 'b n’est pas cochée');
});
await test('appui long : faire défiler la liste ne déclenche rien', async () => {
  const app = await startApp({ stored: twoTasks() });
  app.pointer('pointerdown', 'a', 0, 0);
  assert.equal(app.waiting(500).length, 1);
  app.pointer('pointermove', 'a', 0, 40);
  assert.equal(app.waiting(500).length, 0, 'l’appui long est abandonné');
  await app.press('open', undefined, 'a');
  assert.ok(app.html().includes('Tâche') && !app.html().includes('data-act="row-del"'), 'la tâche s’ouvre normalement');
});
// ---------- Liste : « En attente », note, boutons de report, balayage ----------
const stored = app => JSON.parse(app.store.get('monmemo')).tasks;
const lateTask = (extra = {}) => JSON.stringify({ version: 1, tasks: [
  { id: 'a', title: 'Tâche a', done: false, rem: [{ id: 'ra', at: Date.now() - 3 * 36e5 }], rec: null, ...extra },
  { id: 'b', title: 'Tâche b', done: false, rem: [{ id: 'rb', at: Date.now() + 864e5 }], rec: null }] });
await test('liste : la section des tâches en retard s’appelle « En attente »', async () => {
  const app = await startApp({ stored: lateTask() });
  assert.ok(app.html().includes('En attente') && !app.html().includes('Non honorées'));
  const vide = await startApp({ stored: twoTasks() });
  assert.ok(vide.html().includes('Rien en attente.'));
});
await test('liste : la première ligne de la note s’affiche au lieu du mot « Note »', async () => {
  const app = await startApp({ stored: lateTask({ note: 'Apporter le <dossier>\nseconde ligne' }) });
  assert.ok(app.html().includes('<span class="nt">Apporter le &lt;dossier&gt; …</span>'));
  assert.ok(!app.html().includes('seconde ligne') && !app.html().includes('<span>Note</span>'));
});
await test('liste : boutons de report seulement sous les tâches en attente', async () => {
  const app = await startApp({ stored: lateTask() });
  assert.ok(app.html().includes('data-act="row-post" data-v="h" data-id="a"'));
  assert.ok(!app.html().includes('data-id="b">+1h') && !app.html().includes('data-act="row-post" data-v="h" data-id="b"'));
});
await test('liste : « +1h » sur une tâche en attente la reporte, avec « Annuler » et une ligne au journal', async () => {
  const app = await startApp({ stored: lateTask() });
  const avant = stored(app);
  await app.press('row-post', 'h', 'a');
  const at = stored(app).find(t => t.id === 'a').rem[0].at;
  assert.ok(at > Date.now() + 55 * 60000 && at < Date.now() + 65 * 60000, 'dans une heure');
  assert.ok(app.html().includes('Reporté à') && app.html().includes('data-act="undo"'));
  const [e] = app.journalEntries();
  assert.deepEqual([e.a, e.src, e.late], ['plus1h', 'liste', 180]);
  await app.press('undo');
  assert.deepEqual(stored(app), avant);
});
await test('liste : « Demain » reporte au lendemain, à l’heure du rappel manqué', async () => {
  const app = await startApp({ stored: lateTask() });
  const manque = stored(app).find(t => t.id === 'a').rem[0].at;
  await app.press('row-post', 'd', 'a');
  const at = stored(app).find(t => t.id === 'a').rem[0].at, d = new Date(at), m = new Date(manque);
  assert.deepEqual([d.getHours(), d.getMinutes()], [m.getHours(), m.getMinutes()]);
  assert.equal(new Date(Date.now() + 864e5).toDateString(), d.toDateString(), 'demain');
  assert.deepEqual(app.journalEntries().map(e => e.a + '/' + e.src), ['demain/liste']);
});
await test('liste : « Autre… » ouvre la fenêtre « Reporter », notée « liste » dans le journal', async () => {
  const app = await startApp({ stored: lateTask() });
  await app.press('row-post-c', undefined, 'a');
  assert.ok(app.dlg().includes('data-act="post-c"'));
  await app.press('post', 'h');
  assert.deepEqual(app.journalEntries().map(e => e.a + '/' + e.src), ['plus1h/liste']);
  assert.equal(stored(app).find(t => t.id === 'a').rem[0].at > Date.now(), true);
});
await test('balayage vers la droite au-delà de 40 % : la tâche est faite, « Annuler » la remet', async () => {
  const app = await startApp({ stored: twoTasks() });
  app.pointer('pointerdown', 'a', 10, 100);
  app.pointer('pointermove', 'a', 100, 104);
  assert.equal(app.rowOf('a').firstElementChild.style.transform, 'translateX(90px)', 'la ligne suit le doigt');
  assert.equal(app.waiting(500).length, 0, 'pas d’appui long pendant un balayage');
  app.pointer('pointermove', 'a', 200, 104);
  app.pointer('pointerup', 'a', 200, 104);
  await app.press('open', undefined, 'a'); // le « clic » qui suit le relâchement n'ouvre pas la tâche
  assert.equal(app.rowOf('a').firstElementChild.style.transform, 'translateX(100%)', 'la ligne finit de glisser');
  assert.ok(!app.store.has('monmemo-journal'), '« ✓ Fait » reste visible un moment avant que la tâche soit faite');
  app.runTimer(500);
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(stored(app).find(t => t.id === 'a').done, true);
  assert.ok(app.html().includes('Fait : Tâche a') && app.html().includes('data-act="undo"'));
  assert.ok(!app.html().includes('id="fTitle"'), 'la tâche ne s’est pas ouverte');
  assert.deepEqual(app.journalEntries().map(e => e.a + '/' + e.src), ['fait/balayage']);
  await app.press('undo');
  assert.equal(stored(app).find(t => t.id === 'a').done, false);
});
await test('rond coché dans la liste : même animation que le balayage, et un double appui ne compte qu’une fois', async () => {
  const app = await startApp({ stored: JSON.stringify({ version: 1, tasks: [{ id: 'r', title: 'Répétée', done: false, rem: [], rec: { type: 'daily', time: '23:59' }, base: null, next: null }] }) });
  const next = () => JSON.parse(app.store.get('monmemo')).tasks[0].next;
  const before = next();
  app.check('r'); app.check('r');
  assert.equal(app.rowOf('r').firstElementChild.style.transform, 'translateX(100%)');
  assert.equal(next(), before, '« ✓ Fait » reste visible un moment avant que la tâche soit faite');
  assert.equal(app.waiting(500).length, 1);
  app.runTimer(500);
  await tick();
  assert.equal(new Date(next()).getDate(), new Date(before + 864e5).getDate(), 'une seule occurrence faite');
  assert.deepEqual(app.journalEntries().map(e => e.a + '/' + e.src), ['fait/liste']);
});
await test('balayage trop court : la ligne revient à sa place, rien n’est fait', async () => {
  const app = await startApp({ stored: twoTasks() });
  app.pointer('pointerdown', 'a', 10, 100);
  app.pointer('pointermove', 'a', 150, 100); // 140 px < 40 % de 400
  app.pointer('pointerup', 'a', 150, 100);
  assert.equal(app.rowOf('a').firstElementChild.style.transform, '');
  assert.equal(app.store.has('monmemo-journal'), false);
  assert.ok(!app.store.has('monmemo') || stored(app).every(t => !t.done));
});
await test('balayage : faire défiler la liste ou glisser vers la gauche ne fait rien', async () => {
  const app = await startApp({ stored: twoTasks() });
  app.pointer('pointerdown', 'a', 100, 100);
  app.pointer('pointermove', 'a', 110, 160); // défilement vertical
  app.pointer('pointermove', 'a', 350, 160); // puis vers la droite : trop tard, c'est un défilement
  app.pointer('pointerup', 'a', 350, 160);
  assert.equal(app.rowOf('a').firstElementChild.style.transform, undefined, 'la ligne n’a pas bougé');
  app.pointer('pointerdown', 'a', 300, 100);
  app.pointer('pointermove', 'a', 50, 100); // vers la gauche
  app.pointer('pointerup', 'a', 50, 100);
  assert.equal(app.store.has('monmemo-journal'), false, 'aucune action');
});
await test('balayage interrompu par le téléphone (pointercancel) : la ligne revient, rien n’est fait', async () => {
  const app = await startApp({ stored: twoTasks() });
  app.pointer('pointerdown', 'a', 10, 100);
  app.pointer('pointermove', 'a', 300, 100);
  app.pointer('pointercancel', 'a');
  assert.equal(app.rowOf('a').firstElementChild.style.transform, '');
  assert.equal(app.store.has('monmemo-journal'), false);
});
await test('balayage : sans effet quand « Supprimer » est affiché par un appui long', async () => {
  const app = await startApp({ stored: twoTasks() });
  app.pointer('pointerdown', 'a');
  app.runTimer(500);
  app.pointer('pointerup', 'a');
  app.pointer('pointerdown', 'b', 10, 100);
  app.pointer('pointermove', 'b', 300, 100);
  app.pointer('pointerup', 'b', 300, 100);
  assert.equal(app.store.has('monmemo-journal'), false);
});
// ---------- Tâche répétée : cette occurrence ou toute la série ----------
// Une tâche répétée tous les jours à 23h59 (l'occurrence en cours est donc aujourd'hui ou demain).
const recTask = () => JSON.stringify({ version: 1, tasks: [
  { id: 'r', title: 'Tâche répétée', done: false, rem: [], rec: { type: 'daily', time: '23:59' }, base: null, next: null },
  { id: 'b', title: 'Tâche b', done: false, rem: [{ id: 'rb', at: Date.now() + 864e5 }], rec: null }] });
await test('répétée, appui long : « Supprimer » demande cette occurrence ou toute la série', async () => {
  const app = await startApp({ stored: recTask() });
  await app.press('row-del', undefined, 'r');
  assert.ok(app.dlg().includes('data-act="del-occ"') && app.dlg().includes('data-act="del-all"') && app.dlg().includes('data-act="close"'));
  assert.ok(app.dlg().includes('Seulement cette fois') && app.dlg().includes('Supprimer « Tâche répétée » ?'));
  assert.ok(app.dlg().includes('class="veil mid"') && app.dlg().includes('class="dlgc"'), 'petite fenêtre au milieu de l’écran');
  assert.ok(app.dlg().includes('Tâche répétée : tous les jours à 23h59.') && app.dlg().includes('Prochain rappel :'));
  await app.press('close');
  assert.deepEqual(stored(app).map(t => t.id), ['r', 'b'], 'Annuler ne supprime rien');
});
await test('répétée : « Seulement celle-ci » garde la tâche, passe au rappel suivant, et « Annuler » la remet', async () => {
  const app = await startApp({ stored: recTask() });
  const avant = stored(app).find(t => t.id === 'r').next;
  await app.press('row-del', undefined, 'r');
  await app.press('del-occ');
  const r = stored(app).find(t => t.id === 'r');
  assert.equal(r.done, false);
  assert.ok(r.next - avant >= 23 * 36e5 && r.next - avant <= 25 * 36e5, 'rappel suivant : le lendemain');
  assert.ok(app.html().includes('Occurrence supprimée.') && app.html().includes('data-act="undo"'));
  const [e] = app.journalEntries();
  assert.deepEqual([e.a, e.src, e.id, e.occ, e.to], ['sauter', 'appui-long', 'r', avant, r.next]);
  await app.press('undo');
  assert.equal(stored(app).find(t => t.id === 'r').next, avant);
  assert.deepEqual(app.journalEntries().map(x => x.a + '/' + (x.undid || '')), ['sauter/', 'annuler/sauter']);
});
await test('répétée : « Toute la série » supprime la tâche', async () => {
  const app = await startApp({ stored: recTask() });
  await app.press('open', undefined, 'r');
  await app.press('f-del');
  assert.ok(app.dlg().includes('data-act="del-occ"'), 'même choix depuis l’écran de la tâche');
  await app.press('del-all');
  assert.deepEqual(stored(app).map(t => t.id), ['b']);
  assert.deepEqual(app.journalEntries().map(e => e.a + '/' + e.src), ['supprimer/ecran-tache']);
});
await test('défilement : l’écran d’une tâche s’ouvre en haut, et la liste retrouve sa position au retour', async () => {
  const app = await startApp({ stored: recTask() });
  app.setScroll(600); // liste défilée
  await app.press('open', undefined, 'r');
  assert.equal(app.scrollY(), 0, 'tâche ouverte en haut');
  app.setScroll(0); // en haut de l'écran de la tâche
  await app.press('home');
  assert.equal(app.scrollY(), 600, 'retour à la liste : même position qu’avant');
  app.setScroll(250);
  await app.press('new');
  assert.equal(app.scrollY(), 0, 'nouvelle tâche : en haut');
  await app.press('home');
  assert.equal(app.scrollY(), 250);
  app.setScroll(400);
  await app.press('check', undefined, 'b'); // une action dans la liste ne fait pas défiler
  assert.equal(app.scrollY(), 400);
});
await test('non répétée : « Supprimer la tâche » supprime sans confirmation et revient à la liste, « Annuler » la remet', async () => {
  const app = await startApp({ stored: recTask() });
  await app.press('open', undefined, 'b');
  await app.press('f-del');
  assert.equal(app.dlg(), '');
  assert.deepEqual(stored(app).map(t => t.id), ['r']);
  assert.ok(app.html().includes('Supprimée : Tâche b') && app.html().includes('data-act="undo"') && !app.html().includes('id="fTitle"'));
  assert.deepEqual(app.journalEntries().map(e => e.a + '/' + e.src), ['supprimer/ecran-tache']);
  await app.press('undo');
  assert.deepEqual(stored(app).map(t => t.id), ['r', 'b']);
});
// Tâche répétée chaque semaine, le jour de demain, à 9h : l'occurrence en cours est donc demain à 9h.
const inDays = (n, h = 9) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, 0, 0, 0); return d.getTime(); };
const weekTask = (more = {}) => JSON.stringify({ version: 1, tasks: [
  { id: 'w', title: 'Hebdo', done: false, rem: [], rec: { type: 'weekly', wd: new Date(inDays(1)).getDay(), time: '09:00' }, base: inDays(1), next: inDays(1), ...more },
  { id: 'b', title: 'Tâche b', done: false, rem: [{ id: 'rb', at: Date.now() + 864e5 }], rec: null }] });
const isoOf = t => { const d = new Date(t); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
// Ouvre la tâche répétée et recopie dans la fausse page ce que montrent ses champs.
async function openTask(app, id) {
  const { title, rec } = stored(app).find(t => t.id === id);
  await app.press('open', undefined, id);
  app.el('fTitle').value = title; app.el('rType').value = rec.type; app.el('rWd').value = String(rec.wd);
}
// Bulle « Prochain rappel » d'une tâche répétée › « Changer le jour » › jour › « Choisir ce jour ».
async function pickDay(app, day) {
  await app.press('cal', '', 'occ');
  await app.press('cal-day', day);
  await app.press('cal-ok');
}
await test('répétée : changer jour et heure puis « Seulement cette fois » ne déplace que ce rappel, et « Annuler » le remet', async () => {
  const app = await startApp({ stored: weekTask() });
  await openTask(app, 'w');
  assert.ok(app.html().includes('Changer le jour') && !app.html().includes('data-act="rem-day"') && !app.html().includes('data-act="f-post"'));
  await pickDay(app, isoOf(inDays(2)));
  await app.press('rem-time', '19:00', 'occ');
  await app.press('save');
  assert.ok(app.dlg().includes('Ce changement vaut pour…'));
  assert.equal(stored(app)[0].next, inDays(1), 'rien n’est enregistré avant le choix');
  await app.press('scope-once');
  assert.deepEqual([stored(app)[0].base, stored(app)[0].next], [inDays(1), inDays(2, 19)]);
  assert.equal(stored(app)[0].rec.wd, new Date(inDays(1)).getDay());
  assert.deepEqual(app.journalEntries().map(e => [e.a, e.to]), [['reporter', inDays(2, 19)]]);
  await app.press('undo');
  assert.equal(stored(app)[0].next, inDays(1));
});
await test('répétée : « Toute la série » change la fréquence dès ce rappel', async () => {
  const app = await startApp({ stored: weekTask() });
  await openTask(app, 'w');
  await pickDay(app, isoOf(inDays(2)));
  await app.press('save');
  await app.press('scope-all');
  const t = stored(app)[0];
  assert.deepEqual([t.rec.wd, t.base, t.next], [new Date(inDays(2)).getDay(), inDays(2), inDays(2)]);
  assert.deepEqual([...app.journalEntries()[0].chg], ['frequence']);
});
await test('répétée : « Annuler » dans la fenêtre garde l’écran ouvert et les choix', async () => {
  const app = await startApp({ stored: weekTask() });
  await openTask(app, 'w');
  await app.press('rem-time', '19:00', 'occ');
  await app.press('save');
  await app.press('close');
  assert.ok(app.dlg() === '' && app.html().includes('à 19h00</b>'));
  assert.equal(stored(app)[0].next, inDays(1));
});
await test('répétée : changer seulement le titre ne demande rien et garde un report en cours', async () => {
  const app = await startApp({ stored: weekTask({ next: inDays(3, 11) }) });
  await openTask(app, 'w');
  assert.ok(app.html().includes('Reporté cette fois. D\'habitude :'));
  app.el('fTitle').value = 'Nouveau titre';
  await app.press('save');
  const t = stored(app)[0];
  assert.deepEqual([app.dlg(), t.title, t.base, t.next], ['', 'Nouveau titre', inDays(1), inDays(3, 11)]);
  assert.deepEqual([...app.journalEntries()[0].chg], ['titre']);
});
await test('répétée : une nouvelle fréquence vaut pour toute la série, sans question', async () => {
  const app = await startApp({ stored: weekTask({ next: inDays(3, 11) }) });
  await openTask(app, 'w');
  app.el('rType').value = 'daily';
  await app.change('rType');
  assert.ok(app.html().includes('Une nouvelle fréquence vaut pour toute la série') && !app.html().includes('Changer le jour'));
  await app.press('save');
  const t = stored(app)[0];
  assert.deepEqual([app.dlg(), t.rec.type, t.rec.time, new Date(t.next).getHours()], ['', 'daily', '09:00', 9], 'l’heure de la série, pas celle du report');
});
await test('répétée tous les jours : seule l’heure se change ; une heure passée n’est possible que pour la série', async () => {
  const app = await startApp({ at: inDays(0, 12), stored: JSON.stringify({ version: 1, tasks: [{ id: 'w', title: 'Q', done: false, rem: [], rec: { type: 'daily', time: '00:00' }, base: inDays(0, 0), next: inDays(0, 0) }] }) });
  await openTask(app, 'w');
  assert.ok(!app.html().includes('Changer le jour') && app.html().includes('data-act="rem-time"'));
  app.el('rt-occ').value = '00:01';
  await app.change('rt-occ');
  await app.press('save');
  assert.match(app.dlg(), /scope-once" disabled/);
  assert.ok(app.dlg().includes('Impossible : cette heure est déjà passée.'));
  assert.ok(app.dlg().includes('Le rappel en attente reste à cocher.'));
  await app.press('scope-all');
  assert.equal(stored(app)[0].next, inDays(0, 0) + 60000, 'le rappel en attente le reste');
});
// Mardi 29 décembre 2026 ; tâche répétée chaque lundi à 9h, prochaine occurrence le 4 janvier.
const T = s => new Date(s).getTime();
const recAt = (rec, base, next = base) => JSON.stringify({ version: 1, tasks: [{ id: 'w', title: 'Série', done: false, rem: [], rec: { time: '09:00', ...rec }, base: T(base), next: T(next) }] });
const monday = next => recAt({ type: 'weekly', wd: 1 }, '2027-01-04T09:00', next);
// Ouvre la tâche, choisit un jour (facultatif) et une heure, enregistre, puis choisit la portée.
async function shift(app, day, time, scope) {
  await openTask(app, 'w');
  if (day) await pickDay(app, day);
  await app.press('rem-time', time, 'occ');
  await app.press('save');
  if (scope) await app.press(scope);
}
const dates = (app, n = 3) => app.reminders().slice(0, n).map(r => r[1]);
await test('répétée : « Changer le jour » s’ouvre sur le jour prévu, grise les jours trop loin, et « Annuler » ne change rien', async () => {
  const app = await startApp({ at: T('2026-12-29T10:00'), stored: monday() });
  await openTask(app, 'w');
  await app.press('cal', '', 'occ');
  const day = d => app.dlg().match(new RegExp(`<button[^>]*data-v="${d}"[^>]*>`))[0];
  assert.match(day('2027-01-04'), /aria-pressed="true"/);
  assert.ok(!day('2027-01-10').includes('disabled') && day('2027-01-11').includes('disabled'));
  await app.press('cal-day', '2027-01-06');
  await app.press('close');
  assert.ok(app.dlg() === '' && app.html().includes('lundi 4 janvier à 9h00</b>'));
  await pickDay(app, '2027-01-06');
  assert.ok(app.html().includes('mercredi 6 janvier à 9h00</b>'));
});
await test('répétée : « Seulement cette fois » est refusé si l’heure choisie passe pendant que la fenêtre est ouverte', async () => {
  const app = await startApp({ at: T('2026-12-29T08:58'), stored: recAt({ type: 'daily' }, '2026-12-29T09:00') });
  await shift(app, null, '08:59');
  assert.doesNotMatch(app.dlg(), /scope-once" disabled/);
  app.setClock(T('2026-12-29T09:00') + 1000);
  await app.press('scope-once');
  assert.match(app.dlg(), /scope-once" disabled/, 'la fenêtre reste ouverte et dit pourquoi');
  assert.ok(app.dlg().includes('Impossible : cette heure est déjà passée.'));
  assert.equal(local(stored(app)[0].next), '2026-12-29 09:00');
  assert.ok(!app.store.has('monmemo-journal'), 'aucune ligne « reporter »');
});
await test('répétée : après « Seulement cette fois », le téléphone n’a plus l’ancien rappel, et « Fait » reprend la série', async () => {
  const app = await startApp({ at: T('2026-12-29T10:00'), stored: monday() });
  assert.deepEqual(dates(app, 2), ['2027-01-04 09:00', '2027-01-11 09:00']);
  await shift(app, '2027-01-06', '19:00', 'scope-once');
  assert.deepEqual(dates(app), ['2027-01-06 19:00', '2027-01-11 09:00', '2027-01-18 09:00']);
  await app.press('check', undefined, 'w');
  assert.deepEqual(dates(app, 2), ['2027-01-11 09:00', '2027-01-18 09:00']);
});
await test('répétée : après « Toute la série », « Fait » continue au nouveau jour', async () => {
  const app = await startApp({ at: T('2026-12-29T10:00'), stored: monday() });
  await shift(app, '2027-01-06', '19:00', 'scope-all');
  assert.deepEqual(dates(app), ['2027-01-06 19:00', '2027-01-13 19:00', '2027-01-20 19:00']);
  await app.press('check', undefined, 'w');
  assert.deepEqual(dates(app, 2), ['2027-01-13 19:00', '2027-01-20 19:00']);
});
await test('répétée : un rappel déjà reporté peut l’être de nouveau', async () => {
  const app = await startApp({ at: T('2026-12-29T10:00'), stored: monday('2027-01-06T19:00') });
  await shift(app, '2027-01-07', '11:00', 'scope-once');
  assert.deepEqual(dates(app, 2), ['2027-01-07 11:00', '2027-01-11 09:00']);
});
await test('répétée : passer à « toutes les 2 semaines » garde le rappel prévu, comme l’écran l’annonce', async () => {
  const app = await startApp({ at: T('2026-12-29T10:00'), stored: recAt({ type: 'weekly', wd: 2 }, '2027-01-05T09:00') });
  await openTask(app, 'w');
  app.el('rType').value = 'nweeks'; app.el('rN').value = '2';
  await app.change('rType');
  assert.ok(app.html().includes('mar. 5 janv. 09:00'));
  await app.press('save');
  assert.deepEqual(dates(app), ['2027-01-05 09:00', '2027-01-19 09:00', '2027-02-02 09:00']);
});
await test('répétée en attente : changer la fréquence la laisse « En attente », et l’écran le dit', async () => {
  const app = await startApp({ at: T('2026-12-29T10:00'), stored: recAt({ type: 'weekly', wd: 1 }, '2026-12-28T09:00') });
  await openTask(app, 'w');
  app.el('rType').value = 'daily';
  await app.change('rType');
  assert.ok(app.html().includes('Le rappel en attente reste à cocher.') && app.html().includes('Demain 09:00'));
  await app.press('save');
  assert.ok(stored(app)[0].next <= T('2026-12-29T10:00'));
  assert.equal(dates(app, 1)[0], '2026-12-30 09:00');
});
await test('« Annuler » une suppression remet les mêmes notifications', async () => {
  const app = await startApp({ at: T('2026-12-29T10:00'), stored: monday('2027-01-06T19:00') });
  const before = app.reminders();
  await openTask(app, 'w');
  await app.press('f-del');
  await app.press('del-all');
  assert.deepEqual(app.reminders(), []);
  await app.press('undo');
  assert.ok(before.length > 0);
  assert.deepEqual(app.reminders(), before);
});
await test('écran d’une tâche existante : Marquer comme faite et Supprimer dans le menu ⋮, absent d’une nouvelle tâche', async () => {
  const app = await startApp({ stored: recTask() });
  const menu = () => app.el('menu').innerHTML;
  await app.press('open', undefined, 'b');
  assert.ok(remIds(app.html()).length === 1 && app.html().includes('data-act="rem-day"'), 'jour et heure visibles dès l’ouverture');
  assert.ok(!app.html().includes('data-act="f-del"') && !app.html().includes('data-act="f-done"'));
  await app.press('menu');
  assert.ok(menu().includes('data-act="f-del"') && menu().includes('data-act="f-done"') && !menu().includes('export'));
  await app.press('add-rem');
  assert.ok(menu() === '' && remIds(app.html()).length === 1, 'un appui à côté ferme le menu sans actionner le bouton dessous');
  await app.press('menu');
  await app.press('f-del');
  assert.equal(menu(), '', 'le menu se referme');
  await app.press('new');
  assert.ok(!app.html().includes('data-act="menu"'));
  await app.press('home');
  await app.press('menu');
  assert.ok(menu().includes('export') && !menu().includes('f-del'), 'le menu de la liste ne change pas');
});
// ---------- Journal des actions ----------
await test('journal : « Fait » dans la liste puis « Annuler » sont enregistrés, avec le titre', async () => {
  const app = await startApp({ stored: twoTasks() });
  await app.press('check', undefined, 'a');
  await app.press('undo');
  const [done, undo] = app.journalEntries();
  assert.deepEqual([done.a, done.src, done.id, done.title, done.kind], ['fait', 'liste', 'a', 'Tâche a', 'unique']);
  assert.deepEqual([undo.a, undo.undid, undo.id], ['annuler', 'fait', 'a']);
  assert.equal(JSON.parse(app.store.get('monmemo')).tasks.length, 2, 'les tâches ne contiennent pas le journal');
});
await test('journal : « +1h » depuis une notification, avec le retard et la nouvelle heure', async () => {
  const rappel = Date.now() - 40 * 60000;
  const stored = JSON.stringify({ version: 1, tasks: [{ id: 'a', title: 'Test', done: false, rem: [{ id: 'r', at: rappel }], rec: null }] });
  const app = await startApp({ stored });
  await app.notif('plus1h', { k: 't', taskId: 'a', at: rappel });
  const [e] = app.journalEntries();
  assert.deepEqual([e.a, e.src, e.late], ['plus1h', 'notification', 40]);
  assert.equal(e.to, JSON.parse(app.store.get('monmemo')).tasks[0].rem[0].at);
});
await test('journal : appui sur une notification, suppression par appui long', async () => {
  const app = await startApp({ stored: twoTasks() });
  await app.notif('tap', { k: 't', taskId: 'a', at: Date.now() });
  await app.press('home');
  await app.press('row-del', undefined, 'b');
  assert.deepEqual(app.journalEntries().map(e => e.a + '/' + e.src), ['ouvrir/notification', 'supprimer/appui-long']);
});
await test('journal : création d’une tâche, avec son type de rappel', async () => {
  const app = await startApp();
  await newTask(app, 'Test journal');
  await app.press('save');
  const [e] = app.journalEntries();
  assert.deepEqual([e.a, e.title, e.kind, e.nRem], ['creer', 'Test journal', 'unique', 1]);
  assert.ok(e.dans > 0, 'dans combien de minutes arrive le rappel');
});
await test('journal : écran de la tâche (modifier, fait) et « Rouvrir »', async () => {
  const app = await startApp({ stored: twoTasks() });
  await app.press('open', undefined, 'a');
  app.el('fTitle').value = 'Tâche a renommée';
  await app.press('save');
  await app.press('open', undefined, 'b');
  await app.press('f-done');
  await app.press('reopen', undefined, 'b');
  assert.deepEqual(app.journalEntries().map(e => e.a + '/' + e.src), ['modifier/ecran-tache', 'fait/ecran-tache', 'rouvrir/faites']);
  assert.equal(app.journalEntries()[0].title, 'Tâche a renommée', 'le titre au moment de l’action');
  assert.deepEqual([...app.journalEntries()[0].chg], ['titre'], 'ce qui a changé');
  assert.equal(JSON.parse(app.store.get('monmemo')).tasks.find(t => t.id === 'b').done, false);
});
await test('journal : la copie automatique contient le journal, y compris la création qui vient d’être faite', async () => {
  const app = await startApp();
  await newTask(app, 'Test copie');
  await app.press('save');
  const copy = JSON.parse(app.documents.get(todayFile()));
  assert.deepEqual(copy.journal.map(e => e.a + '/' + e.title), ['creer/Test copie']);
});
await test('journal : restaurer une sauvegarde ajoute son journal à celui du téléphone, sans doublon', async () => {
  const mine = { at: Date.now() - 60000, a: 'fait', src: 'liste', id: 'a', title: 'Tâche a', kind: 'unique' };
  const old = { at: Date.now() - 864e5, a: 'plus1h', src: 'notification', id: 'z', title: 'Ancienne', kind: 'unique' };
  const app = await startApp({ stored: twoTasks(), journal: JSON.stringify({ version: 1, entries: [mine] }) });
  await app.importBackup(JSON.stringify({ app: 'MonMémo', version: 1, tasks: [], journal: [old, mine] }));
  assert.deepEqual(app.journalEntries().filter(e => e.a !== 'importer').map(e => e.title), ['Ancienne', 'Tâche a']);
});
await test('journal : restaurer une sauvegarde sans journal garde celui du téléphone ; import et son annulation notés', async () => {
  const mine = { at: Date.now() - 60000, a: 'fait', src: 'liste', id: 'a', title: 'Tâche a', kind: 'unique' };
  const app = await startApp({ stored: twoTasks(), journal: JSON.stringify({ version: 1, entries: [mine] }) });
  await app.importBackup(JSON.stringify({ app: 'MonMémo', version: 1, tasks: [{ id: 'x', title: 'Pain', rem: [] }] }));
  await app.press('undo');
  assert.deepEqual(app.journalEntries().map(e => e.a + '/' + (e.n ?? e.undid ?? e.title)), ['fait/Tâche a', 'importer/1', 'annuler/importer']);
  assert.equal(JSON.parse(app.store.get('monmemo')).tasks.length, 2, 'l’import est bien annulé');
});
await test('journal : « Enregistrer » sans rien changer n’écrit pas de ligne « modifier »', async () => {
  const at = dayAt(2, 15); // un rappel à la minute près, comme ceux créés dans l'appli
  const app = await startApp({ stored: JSON.stringify({ version: 1, tasks: [{ id: 'a', title: 'Tâche a', note: 'Une note', done: false, rem: [{ id: 'r', at }], rec: null }] }) });
  await app.press('open', undefined, 'a');
  app.el('fTitle').value = 'Tâche a';
  await app.press('note');
  app.el('fNote').value = 'Une note';
  await app.press('save');
  assert.ok(!app.store.has('monmemo-journal'));
});
await test('journal : appui sur le récap du matin, avec le nombre de tâches listées', async () => {
  const app = await startApp({ stored: twoTasks() });
  await app.notif('tap', { k: 'recap', at: Date.now(), n: 3 });
  const [e] = app.journalEntries();
  assert.deepEqual([e.a, e.src, e.n], ['ouvrir-recap', 'notification', 3]);
});
await test('journal : deux actions rapprochées, la première écriture plus lente : les deux lignes restent', async () => {
  const app = await startApp({ stored: twoTasks(), slowFirstJournalWrite: true });
  app.press('check', undefined, 'a'); // pas d'attente : la 2e action arrive pendant la 1re écriture
  await app.press('check', undefined, 'b');
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(app.journalEntries().map(e => e.id), ['a', 'b']);
});
await test('journal illisible : une copie est gardée à part et un nouveau journal commence', async () => {
  const app = await startApp({ stored: twoTasks(), journal: 'pas du json' });
  await app.press('check', undefined, 'a');
  assert.equal(app.store.get('monmemo-journal-illisible'), 'pas du json');
  assert.deepEqual(app.journalEntries().map(e => e.a), ['fait']);
});
await test('journal d’une version plus récente : il n’est jamais réécrit', async () => {
  const futur = JSON.stringify({ version: 99, entries: [{ at: 1, a: 'inconnue' }] });
  const app = await startApp({ stored: twoTasks(), journal: futur });
  await app.press('check', undefined, 'a');
  assert.equal(app.store.get('monmemo-journal'), futur);
  assert.equal(JSON.parse(app.store.get('monmemo')).tasks.find(t => t.id === 'a').done, true, 'l’action elle-même est faite');
});

await test('page : les marges des barres du téléphone passent par --st et --sb, jamais par env() seul', async () => {
  // Bug : sur le téléphone, env(safe-area-inset-top) restait à 0 et le titre passait sous l'heure.
  const css = src('index.html').replace(/\/\*[\s\S]*?\*\//g, '').replace(/:root\{--st:[^}]*\}/, '');
  assert.ok(/--st:max\(env\(safe-area-inset-top,0px\),var\(--safe-area-inset-top,0px\)\)/.test(src('index.html')));
  assert.ok(!/env\(safe-area-inset/.test(css), 'env(safe-area-inset-…) utilisé directement');
});
await test('page : l’en-tête figé et le texte qui défile restent hors des barres du téléphone', async () => {
  // Bugs : l'en-tête « ← Tâche » se figeait à 0, à moitié caché sous la bande de l'heure ;
  // les tâches défilaient derrière les boutons de navigation, sans fond.
  const css = src('index.html');
  assert.ok(/\.bar\{[^}]*position:sticky;top:var\(--st\)/.test(css), 'en-tête figé sous la barre de l’heure');
  assert.ok(/body::before\{[^}]*top:0;[^}]*height:var\(--st\);background:var\(--bg\)/.test(css), 'bande opaque en haut');
  assert.ok(/body::after\{[^}]*bottom:0;[^}]*height:var\(--sb\);background:var\(--bg\)/.test(css), 'bande opaque en bas');
});

await test('liste : un bandeau par jour dans « À venir », qui reste en haut en faisant défiler', async () => {
  const app = await startApp({ stored: twoTasks() });
  assert.ok(/<h3 class="day"><b>Demain<\/b> [a-z]+ \d+ [a-zéû]+<\/h3>/.test(app.html()), 'Demain suivi de la date complète');
  assert.ok(/\.day\{position:sticky;top:var\(--st\)/.test(src('index.html')), 'bandeau collé sous la barre de l’heure');
});

// Volet vidé par Android : 4 tâches en attente, celle de « Banque » a été balayée (plus de fiche dans le téléphone).
const M10 = new Date('2027-01-04T10:00').getTime(), HOUR = 36e5;
const waitingTask = (id, title, when) => ({ id, title, note: '', done: false, rec: null, rem: [{ id: 'r' + id, at: when }] });
const record = (id, taskId, when) => ({ id, extra: { k: 't', taskId, at: when }, schedule: { at: new Date(when) } });
const shadeCase = (o = {}) => startApp({
  at: M10, installed: 'v2',
  stored: JSON.stringify({ version: 1, tasks: [waitingTask('p', 'Pain', M10 - HOUR), waitingTask('b', 'Banque', M10 - HOUR), waitingTask('f', 'Futur', M10 + HOUR)], nmap: {} }),
  pending: [record(501, 'p', M10 - HOUR)], ...o,
});
const back = app => app.log.schedule.filter(n => n.channelId === 'rappels-remis').map(n => n.title);
await test('mise à jour : les tâches en attente retrouvent leur notification, même balayées, une seule fois', async () => {
  // Bug : Android vide le volet à chaque mise à jour de l'appli, et rien ne remettait les notifications.
  const app = await shadeCase();
  assert.deepEqual(back(app), ['Pain', 'Banque']);
  const pain = app.log.schedule.find(n => n.title === 'Pain');
  assert.equal(pain.actionTypeId, 'rappel', 'avec les boutons Fait / +1h / Demain');
  assert.equal(pain.isExactNotification, false, 'sans ouvrir le réglage des alarmes exactes');
  app.runTimer(5000);
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(back(app), ['Pain', 'Banque'], 'rien de plus à la vérification suivante');
  assert.equal(app.store.get('monmemo-installation'), 'v2');
});
await test('mise à jour : le volet vidé juste après le lancement est rempli à la vérification suivante', async () => {
  const app = await shadeCase();
  app.clearShade();
  app.runTimer(5000);
  for (let i = 0; i < 5; i++) await tick();
  assert.deepEqual(back(app), ['Pain', 'Banque', 'Pain', 'Banque']);
});
await test('sans mise à jour (redémarrage) : seules les notifications effacées par Android reviennent, pas les balayées', async () => {
  const app = await shadeCase({ before: { 'monmemo-installation': 'v2' } });
  assert.deepEqual(back(app), ['Pain']);
});
await test('sans mise à jour et volet intact : rien ne revient', async () => {
  const app = await shadeCase({ before: { 'monmemo-installation': 'v2' }, delivered: [{ id: 501 }] });
  assert.deepEqual(back(app), []);
});
await test('cocher une tâche dont la notification a été remise la retire du volet', async () => {
  const app = await shadeCase();
  const id = app.log.schedule.find(n => n.title === 'Banque').id;
  await app.press('check', undefined, 'b');
  assert.ok(app.log.removed.includes(id));
});
await test('lancement : les rappels à venir sont reprogrammés, même annoncés par le téléphone', async () => {
  // Après un arrêt forcé, Android oublie les alarmes mais le plugin annonce toujours les rappels.
  const first = await shadeCase();
  const [id] = first.reminders().find(([, when]) => when === '2027-01-04 11:00');
  const futur = o => shadeCase({ pending: [record(id, 'f', M10 + HOUR)], ...o });
  const programmed = app => app.log.schedule.filter(n => n.id === id).length;
  assert.equal(programmed(await futur()), 1);
  assert.equal(programmed(await futur({ exact: 'denied' })), 0, 'sans alarmes exactes, programmer ouvrirait le réglage à chaque lancement');
});

// ---------- Agenda ----------
const LINK = 'https://agenda.exemple/api/abc/calendar.ics?cle=secret';
const N10 = new Date('2027-01-04T10:00').getTime();
const vevent = (title, day, extra = []) => ['BEGIN:VEVENT', 'UID:' + title, `DTSTART;TZID=Europe/Paris:${day}T103000`, `DTEND;TZID=Europe/Paris:${day}T111500`, 'SUMMARY:' + title, ...extra, 'END:VEVENT'];
const calendar = (...events) => ({ status: 200, data: ['BEGIN:VCALENDAR', ...events.flat(), 'END:VCALENDAR'].join('\n') });
const cal1 = () => calendar(vevent('Dentiste', '20270105', ['LOCATION:12 rue des Lilas']), vevent('Yoga', '20270106', ['RRULE:FREQ=WEEKLY']));
const taskAt = (title, when) => ({ id: title, title, done: false, rem: [{ id: 'r', at: new Date(when).getTime() }], rec: null });
const plantsAndBooks = JSON.stringify({ version: 1, tasks: [taskAt('Plantes', '2027-01-05T09:00'), taskAt('Livres', '2027-01-05T19:00')] });
const withAgenda = async (o = {}) => {
  const web = { [LINK]: cal1() };
  const app = await startApp({ stored: plantsAndBooks, at: N10, web, ...o });
  await app.press('agenda'); app.type('aUrl', LINK); await app.press('agenda-save');
  return { app, web };
};

await test('agenda : coller le lien range les événements ponctuels parmi les tâches, sans rond ni geste', async () => {
  const { app } = await withAgenda();
  const html = app.html(), pos = s => html.indexOf(`<span class="tt">${s}</span>`);
  assert.ok(pos('Plantes') > 0 && pos('Plantes') < pos('Dentiste') && pos('Dentiste') < pos('Livres'), 'rangé par heure');
  assert.equal(pos('Yoga'), -1, 'un événement récurrent n’est pas affiché');
  const row = html.slice(html.lastIndexOf('<li', pos('Dentiste')), html.indexOf('</li>', pos('Dentiste')));
  assert.ok(row.includes('10:30 – 11:15') && row.includes('12 rue des Lilas') && row.includes('aria-label="Événement"'));
  assert.ok(!/data-act|data-lp/.test(row));
  assert.ok(html.includes('À venir <span class="n">3</span>'));
  assert.equal((html.match(/<b>Demain<\/b>/g) || []).length, 1, 'un seul bandeau pour le jour');
});
await test('agenda : ni le lien ni les événements dans les sauvegardes, le journal ou les tâches, ni le lien à l’écran', async () => {
  const { app } = await withAgenda();
  await app.press('row-post', 'd', 'Plantes'); // enregistre les tâches et la copie automatique
  assert.ok(app.documents.size > 0);
  const elsewhere = [...app.documents.values(), app.store.get('monmemo'), app.store.get('monmemo-journal') || ''].join();
  assert.ok(!elsewhere.includes('secret') && !elsewhere.includes('Dentiste'));
  await app.press('agenda');
  assert.ok(app.dlg().includes('Lu ') && !app.dlg().includes('secret'));
});
await test('agenda : sans aucune tâche, les événements sont quand même affichés', async () => {
  const { app } = await withAgenda({ stored: null });
  assert.ok(app.html().includes('Dentiste') && !app.html().includes('Rien à faire'));
});
await test('agenda : un lien faux, supprimé ou sans réseau est refusé avec la raison, et la saisie est gardée', async () => {
  const app = await startApp({ stored: plantsAndBooks, at: N10, web: { 'https://x.fr/page': { status: 200, data: '<html></html>' }, 'https://x.fr/vieux': { status: 404, data: '' } } });
  await app.press('agenda');
  for (const [url, why] of [['bonjour', 'pas valide'], ['https://x.fr/page', 'ne donne pas un agenda'], ['https://x.fr/vieux', 'réponse 404'], ['https://x.fr/panne', 'joindre']]) {
    app.type('aUrl', url); await app.press('agenda-save');
    assert.ok(app.dlg().includes(why), url); assert.ok(app.dlg().includes(`value="${url}"`), url);
  }
  assert.ok(!app.store.has('monmemo-agenda'));
});
await test('agenda : relu au retour dans l’appli après une heure ; un échec garde les événements, signalé après 24 h', async () => {
  const { app, web } = await withAgenda();
  const reads = app.log.http;
  await app.resume();
  assert.equal(app.log.http, reads, 'lu il y a moins d’une heure');
  web[LINK] = calendar(vevent('Dentiste', '20270106'), vevent('Garage', '20270107'));
  app.setClock(N10 + 2 * 36e5); await app.resume();
  assert.ok(app.html().includes('Garage'));
  delete web[LINK];
  app.setClock(N10 + 5 * 36e5); await app.resume();
  assert.ok(app.html().includes('Garage') && !app.html().includes("n'est plus à jour"));
  app.setClock(N10 + 30 * 36e5); await app.resume();
  assert.ok(app.html().includes('Garage') && app.html().includes("n'est plus à jour"));
  web[LINK] = cal1(); await app.press('agenda-retry');
  assert.ok(!app.html().includes("n'est plus à jour"));
});
await test('agenda : gardé au redémarrage sans réseau, puis retiré', async () => {
  const { app: first } = await withAgenda();
  const app = await startApp({ stored: plantsAndBooks, at: N10 + 2 * 36e5, before: { 'monmemo-agenda': first.store.get('monmemo-agenda') } });
  assert.ok(app.html().includes('Dentiste'));
  await app.press('agenda'); await app.press('agenda-remove');
  assert.ok(app.html().includes('Dentiste'), 'rien n’est retiré avant la confirmation');
  await app.press('agenda-remove-ok');
  assert.ok(!app.html().includes('Dentiste'));
  assert.ok(!app.store.get('monmemo-agenda').includes('secret'));
});
await test('agenda : retiré pendant une lecture, il ne revient pas', async () => {
  const { app } = await withAgenda();
  app.press('agenda-retry'); await app.press('agenda-remove-ok');
  assert.ok(!app.html().includes('Dentiste') && app.store.get('monmemo-agenda') === 'null');
});

await test('agenda abîmé dans le téléphone : les tâches s’affichent et leurs rappels sont programmés', async () => {
  const app = await startApp({ stored: plantsAndBooks, at: N10, before: { 'monmemo-agenda': JSON.stringify({ version: 1, url: LINK, readAt: N10, events: [null] }) } });
  assert.ok(app.html().includes('Plantes'));
  assert.equal(app.reminders().length, 2);
});
await test('agenda : « Annuler » pendant la lecture d’un nouveau lien y renonce', async () => {
  const app = await startApp({ stored: plantsAndBooks, at: N10, web: { [LINK]: cal1() } });
  await app.press('agenda'); app.type('aUrl', LINK);
  app.press('agenda-save'); await app.press('close');
  assert.ok(!app.html().includes('Dentiste') && !app.html().includes('Agenda lu'));
  assert.ok(!app.store.has('monmemo-agenda'));
  await app.press('agenda'); app.type('aUrl', LINK); await app.press('agenda-save');
  assert.ok(app.html().includes('Dentiste'), 'un nouvel essai fonctionne');
});
await test('agenda : fermer la fenêtre pendant une relecture ne la perd pas', async () => {
  const { app, web } = await withAgenda();
  web[LINK] = calendar(vevent('Garage', '20270107'));
  await app.press('agenda'); app.press('agenda-read'); await app.press('close');
  assert.ok(app.html().includes('Garage'));
});
await test('agenda : un titre ou un lieu contenant du HTML s’affiche comme du texte', async () => {
  const { app } = await withAgenda({ web: { [LINK]: calendar(vevent('<img src=x onerror=1>', '20270105', ['LOCATION:<script>1</script>'])) } });
  assert.ok(app.html().includes('&lt;img') && !/<img|<script/.test(app.html()));
});
await test('agenda : relu une 2e fois peu après, car le lien peut d’abord donner une copie ancienne', async () => {
  const { app, web } = await withAgenda();
  web[LINK] = calendar(vevent('Dentiste', '20270105'), ['BEGIN:VEVENT', 'UID:s', 'DTSTART;VALUE=DATE:20270106', 'SUMMARY:Salon', 'END:VEVENT']);
  app.runTimer(20000);
  for (let i = 0; i < 5; i++) await tick();
  assert.ok(app.html().includes('Salon'), 'affiché sans rien toucher');
  assert.equal(app.log.http, 2);
  assert.equal(app.waiting(20000).length, 0, 'pas de 3e lecture');
  assert.ok(app.log.plan[0].title.includes('1 événement') && app.log.plan[1].lines[0][1] === 'Salon', 'les notifications suivent');
});
await test('agenda : la 2e lecture ne remet pas un agenda retiré, et laisse la fenêtre ouverte telle quelle', async () => {
  const { app } = await withAgenda();
  await app.press('agenda-link'); app.type('aUrl', 'https://en.cours');
  const before = app.dlg();
  app.el('dlg').innerHTML = before + '<!-- saisie en cours -->';
  app.runTimer(20000);
  for (let i = 0; i < 5; i++) await tick();
  assert.ok(app.dlg().endsWith('<!-- saisie en cours -->'), 'fenêtre redessinée pendant la saisie');
  await app.press('agenda-read'); await app.press('agenda-remove-ok');
  const reads = app.log.http;
  app.runTimer(20000);
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(app.log.http, reads);
  assert.equal(app.store.get('monmemo-agenda'), 'null');
});
await test('agenda : les notifications sont confiées au module à la lecture et au démarrage, et arrêtées au retrait', async () => {
  const { app } = await withAgenda();
  assert.equal(local(app.log.plan[0].at), '2027-01-04 18:00');
  assert.equal(app.log.plan[0].lines[0].join(' '), '10:30 Dentiste');
  const again = await startApp({ stored: plantsAndBooks, at: N10 + 36e4, before: { 'monmemo-agenda': app.store.get('monmemo-agenda') } });
  assert.equal(again.log.http, undefined, 'lu il y a moins d’une heure');
  assert.equal(again.log.plan[0].lines[0].join(' '), '10:30 Dentiste');
  await again.press('agenda-remove-ok');
  assert.equal(again.log.plan, null);
});
await test('sans agenda au démarrage : le module est arrêté, au cas où il ne l’aurait pas été au retrait', async () => {
  const app = await startApp({ stored: plantsAndBooks, at: N10, before: { 'monmemo-agenda': 'null' } });
  assert.equal(app.log.plan, null);
});
await test('agenda : module en échec, l’agenda est quand même lu et affiché, et un message le dit', async () => {
  const { app } = await withAgenda({ fail: { plan: true } });
  assert.ok(app.html().includes('Dentiste') && app.store.get('monmemo-agenda').includes('Dentiste'));
  const later = await startApp({ stored: plantsAndBooks, at: N10 + 36e4, fail: { plan: true }, before: { 'monmemo-agenda': app.store.get('monmemo-agenda') } });
  assert.ok(later.html().includes('pas pu être préparées'));
});
await test('agenda : relu par le module, l’appli reprend sa copie sans relire', async () => {
  const { app } = await withAgenda();
  const o = JSON.parse(app.store.get('monmemo-agenda')), t = N10 + 3 * 36e5;
  o.readAt = t - 6e5; o.events[0].title = 'Orthodontiste';
  app.store.set('monmemo-agenda', JSON.stringify(o));
  app.setClock(t); await app.resume();
  assert.ok(app.html().includes('Orthodontiste'));
  assert.equal(app.log.http, 1);
});
await test('agenda : toucher la notification ouvre la liste au jour voulu, même depuis une tâche', async () => {
  const { app } = await withAgenda();
  await app.press('edit', undefined, 'Plantes');
  await app.openDay('2027-01-05');
  assert.equal(app.log.scrolledTo, 'jour-2027-01-05');
  assert.ok(app.html().includes('Dentiste'));
  app.log.scrolledTo = null; app.setScroll(300);
  await app.openDay('2027-01-09');
  assert.equal(app.log.scrolledTo, null);
  assert.equal(app.scrollY(), 0, 'jour sans rien dans la liste : haut de la liste');
});
await test('sans agenda : aucun accès à Internet', async () => {
  const app = await startApp({ stored: plantsAndBooks, at: N10 });
  app.setClock(N10 + 5 * 36e5); await app.resume();
  assert.equal(app.log.http, undefined);
});

console.log(`\n${n} tests réussis`);
