// Tests de www/app.js au démarrage, avec un faux téléphone (faux plugins Capacitor,
// fausse page). Vérifie ce que l'appli écrit et programme, sans interface réelle.
// Lancé par npm test, après test-logic.mjs.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

process.env.TZ = 'Europe/Paris';
const src = f => readFileSync(new URL('../www/' + f, import.meta.url), 'utf8');
const tick = () => new Promise(r => setTimeout(r, 20));

// Démarre l'appli sur un faux téléphone. stored : texte enregistré sous la clé « monmemo »
// (null = première utilisation). getFails : la lecture du stockage échoue.
// format : simule une future version de l'appli { version, migrations } (format des données).
// docs : fichiers déjà présents dans Documents/ du téléphone (chemin → contenu).
// locked : fichiers de Documents/ créés par une installation précédente de l'appli (écriture et suppression refusées).
async function startApp({ stored = null, getFails = false, pending = [], delivered = [], fail = {}, format = null, docs = {}, locked = [] } = {}) {
  const log = { set: [], cancel: [], schedule: [], removed: [] };
  const store = new Map(stored == null ? [] : [['monmemo', stored]]);
  const Preferences = {
    async get({ key }) { if (getFails) throw new Error('lecture'); return { value: store.has(key) ? store.get(key) : null }; },
    async set({ key, value }) { log.set.push(key); store.set(key, value); },
  };
  const LocalNotifications = {
    async getPending() { return { notifications: pending }; },
    async cancel({ notifications }) { log.cancel.push(...notifications); },
    async schedule({ notifications }) { if (fail.schedule) throw new Error('programmation'); log.schedule.push(...notifications); return {}; },
    async getDeliveredNotifications() { return { notifications: delivered }; },
    async removeDeliveredNotificationsById({ ids }) { log.removed.push(...ids); },
    async checkPermissions() { return { display: 'granted' }; },
    async requestPermissions() { return { display: 'granted' }; },
    async checkExactNotificationSetting() { return { exact_alarm: 'granted' }; },
    async createChannel() { if (fail.channel) throw new Error('canal'); log.channel = (log.channel || 0) + 1; },
    async registerActionTypes() {}, addListener() {},
  };
  const App = { addListener() {}, async minimizeApp() {} };
  const documents = new Map(Object.entries(docs));
  const inDocs = directory => assert.equal(directory, 'DOCUMENTS', 'copie automatique : dossier Documents');
  const Filesystem = {
    async writeFile({ path, data, directory }) { inDocs(directory); if (fail.write || locked.includes(path)) throw new Error('open failed: EACCES (Permission denied)'); documents.set(path, data); return { uri: 'file://' + path }; },
    async readdir({ path, directory }) { inDocs(directory); return { files: [...documents.keys()].filter(k => k.startsWith(path + '/')).map(k => ({ name: k.slice(path.length + 1) })) }; },
    async deleteFile({ path, directory }) { inDocs(directory); if (locked.includes(path)) throw new Error('EACCES'); documents.delete(path); },
    async readFile({ path, directory }) { inDocs(directory); if (!documents.has(path)) throw new Error('fichier absent'); return { data: documents.get(path) }; },
  };
  const els = new Map();
  const handlers = {}, winHandlers = {};
  const el = id => { if (!els.has(id)) els.set(id, { id, innerHTML: '', value: '', focus() {}, click() {} }); return els.get(id); };
  const ctx = {
    Math, Date, Intl, String, Number, Array, Object, JSON, Set, Map, Promise, Error, RegExp,
    console: { log() {}, warn() {}, error() {} },
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    Capacitor: { isNativePlatform: () => true },
    capacitorPreferences: { Preferences },
    capacitorLocalNotifications: { LocalNotifications },
    capacitorApp: { App },
    capacitorFilesystemPluginCapacitor: { Filesystem },
    document: { getElementById: el, addEventListener(type, fn) { handlers[type] = fn; } },
  };
  ctx.addEventListener = (type, fn) => { winHandlers[type] = fn; };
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
  // Simule un appui sur un bouton de l'appli (data-act).
  async function press(act, v) {
    const button = { dataset: { act, v }, closest: () => null };
    handlers.click({ target: { closest: () => button } });
    for (let i = 0; i < 5; i++) await tick();
  }
  const handlersChange = async file => { await handlers.change({ target: { id: 'impFile', files: [file] } }); await tick(); };
  return { log, store, documents, importBackup, press, handlersChange, fail, winHandlers, html: () => el('view').innerHTML + el('toast').innerHTML, dlg: () => el('dlg').innerHTML };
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

console.log(`\n${n} tests réussis`);
