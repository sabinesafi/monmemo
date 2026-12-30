// Tests de la logique de MonMémo (récurrences, rappels, récap). Lancer : npm test
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

process.env.TZ = 'Europe/Paris';
const ctx = { Math, Date, Intl, String, Number, Array, Object, JSON, Set };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../www/logic.js', import.meta.url), 'utf8'), ctx);
const MM = ctx.MM;
const T = s => new Date(s).getTime();
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok -', name); };

test('chaque lundi à 16h', () => {
  const r = { type: 'weekly', wd: 1, time: '16:00' };
  assert.equal(MM.occAfter(r, T('2026-12-08T10:00')), T('2026-12-14T16:00'));
});
test('premier jeudi du mois, heure par défaut 9h', () => {
  const r = { type: 'mnth', nth: 1, wd: 4, time: '' };
  assert.equal(MM.occAfter(r, T('2026-12-08T10:00')), T('2027-01-07T09:00'));
});
test('dernier vendredi du mois', () => {
  const r = { type: 'mnth', nth: -1, wd: 5, time: '18:00' };
  assert.equal(MM.occAfter(r, T('2026-12-08T10:00')), T('2026-12-25T18:00'));
});
test('un mardi sur 2', () => {
  const r = { type: 'nweeks', n: 2, wd: 2, time: '09:30', anchor: T('2026-12-08T00:00') };
  assert.equal(MM.occAfter(r, T('2026-12-08T10:00')), T('2026-12-22T09:30'));
});
test('le 31 de chaque mois tombe le dernier jour des mois courts', () => {
  const r = { type: 'mdate', day: 31, time: '08:00' };
  assert.equal(MM.occAfter(r, T('2027-02-01T00:00')), T('2027-02-28T08:00'));
});
test("passage à l'heure d'été : l'heure reste 9h", () => {
  const r = { type: 'daily', time: '09:00' };
  assert.equal(MM.occAfter(r, T('2027-03-28T08:00')), T('2027-03-28T09:00'));
});
test('occurrence non honorée remplacée par la suivante (R4)', () => {
  const t = { done: false, rem: [], rec: { type: 'weekly', wd: 1, time: '16:00' }, base: T('2026-11-30T16:00'), next: T('2026-11-30T16:00') };
  MM.norm(t, T('2026-12-08T10:00'));
  assert.equal(t.next, T('2026-12-07T16:00'));
  assert.equal(MM.status(t, T('2026-12-08T10:00')), 'over');
});
test('« Fait » sur une récurrente ne coche que cette occurrence', () => {
  const t = { done: false, rem: [], rec: { type: 'weekly', wd: 1, time: '16:00' }, base: T('2026-12-07T16:00'), next: T('2026-12-07T16:00') };
  MM.markDone(t, T('2026-12-08T10:00'));
  assert.equal(t.done, false);
  assert.equal(t.next, T('2026-12-14T16:00'));
});
test('supprimer seulement cette occurrence : la suivante prend sa place, rien n’est coché', () => {
  const t = { done: false, rem: [], rec: { type: 'weekly', wd: 1, time: '16:00' }, base: T('2026-12-21T16:00'), next: T('2026-12-21T16:00') };
  assert.equal(MM.skipOccurrence(t, T('2026-12-20T10:00')), T('2026-12-28T16:00'));
  assert.deepEqual([t.done, t.base, t.next], [false, T('2026-12-28T16:00'), T('2026-12-28T16:00')]);
  assert.equal(t.doneAt, undefined);
});
test('supprimer seulement cette occurrence : une occurrence reportée ou en attente est remplacée par la suivante de la série', () => {
  const rec = { type: 'weekly', wd: 1, time: '16:00' };
  const reportee = { done: false, rem: [], rec, base: T('2026-12-21T16:00'), next: T('2026-12-22T09:00') };
  MM.skipOccurrence(reportee, T('2026-12-20T10:00'));
  assert.equal(reportee.next, T('2026-12-28T16:00'), 'le report est oublié, la série reprend');
  const attente = { done: false, rem: [], rec, base: T('2026-12-21T16:00'), next: T('2026-12-21T16:00') };
  MM.skipOccurrence(attente, T('2026-12-23T10:00'));
  assert.equal(attente.next, T('2026-12-28T16:00'));
  assert.equal(MM.status(attente, T('2026-12-23T10:00')), 'up', 'plus en attente');
});
test('supprimer seulement cette occurrence : sans effet sur une tâche non répétée', () => {
  const t = { done: false, rec: null, rem: [{ id: 'a', at: T('2026-12-21T09:00') }] };
  assert.equal(MM.skipOccurrence(t, T('2026-12-20T10:00')), null);
  assert.deepEqual([t.done, t.rem[0].at], [false, T('2026-12-21T09:00')]);
});
test('report +1h, puis demain même heure', () => {
  const now = T('2026-12-08T10:00');
  const t = { done: false, rec: null, rem: [{ id: 'a', at: T('2026-12-08T09:00') }] };
  assert.equal(MM.postpone(t, 'h', null, T('2026-12-08T09:00'), now), T('2026-12-08T11:00'));
  assert.equal(MM.postpone(t, 'd', null, null, now), T('2026-12-09T11:00'));
});
test('tâche avec un rappel passé et un rappel à venir : non honorée', () => {
  const t = { done: false, rec: null, rem: [{ id: 'a', at: T('2026-12-07T09:00') }, { id: 'b', at: T('2026-12-10T09:00') }] };
  assert.equal(MM.status(t, T('2026-12-08T10:00')), 'over');
});
test('récap de 9h : prévoit les rappels qui passeront dans la nuit', () => {
  const now = T('2026-12-08T22:00');
  const tasks = [
    { id: '1', title: 'Plombier', done: false, rec: null, rem: [{ id: 'a', at: T('2026-12-09T03:00') }] },
    { id: '2', title: 'Dentiste', done: false, rec: null, rem: [{ id: 'b', at: T('2026-12-09T14:00') }] },
    { id: '3', title: 'Facture', done: true, rec: null, rem: [{ id: 'c', at: T('2026-12-08T09:00') }] },
  ];
  const recaps = MM.desiredNotifications(tasks, now).filter(x => x.kind === 'recap');
  const first = recaps.find(x => x.at === T('2026-12-09T09:00'));
  assert.ok(first, 'un récap demain 9h');
  assert.deepEqual([...first.inboxList], ['Plombier']);
});
test('un rappel prévu pile à 9h ne figure pas dans le récap de 9h', () => {
  const tasks = [{ id: '1', title: 'Pile à 9h', done: false, rec: null, rem: [{ id: 'a', at: T('2026-12-09T09:00') }] }];
  const r = MM.desiredNotifications(tasks, T('2026-12-08T22:00')).filter(x => x.kind === 'recap');
  assert.equal(r.some(x => x.at === T('2026-12-09T09:00')), false);
  assert.ok(r.some(x => x.at === T('2026-12-10T09:00')), 'mais bien le lendemain s’il n’est pas fait');
});
test('pas de récap quand rien n’est en retard', () => {
  const tasks = [{ id: '1', title: 'Plus tard', done: false, rec: null, rem: [{ id: 'a', at: T('2027-06-01T09:00') }] }];
  assert.equal(MM.desiredNotifications(tasks, T('2026-12-08T10:00')).filter(x => x.kind === 'recap').length, 0);
});
test('récurrente : plusieurs occurrences programmées à l’avance', () => {
  const t = { id: 'r', title: 'Point', done: false, rem: [], rec: { type: 'weekly', wd: 1, time: '16:00' }, base: null, next: null };
  const now = T('2026-12-08T10:00');
  MM.norm(t, now);
  const occ = MM.desiredNotifications([t], now).filter(x => x.kind === 't');
  assert.ok(occ.length >= 8 && occ.length <= 10);
  assert.equal(occ[0].at, T('2026-12-14T16:00'));
});
test('identifiants de notification : entiers 32 bits positifs et stables', () => {
  const a = MM.nid('t|x|1'), b = MM.nid('t|x|1'), c = MM.nid('t|x|2');
  assert.equal(a, b); assert.notEqual(a, c);
  assert.ok(Number.isInteger(a) && a > 0 && a <= 2147483647);
});
test('import : sauvegarde valide acceptée, même avec un BOM', () => {
  const ok = JSON.stringify({ app: 'MonMémo', version: 1, tasks: [{ id: 'a', title: 'Pain', rem: [] }] });
  assert.equal(MM.parseBackup(ok).data.tasks.length, 1);
  assert.equal(MM.parseBackup('\uFEFF' + ok).data.tasks.length, 1);
});
test('import : fichiers invalides refusés', () => {
  assert.equal(MM.parseBackup('pas du json').state, 'bad');
  assert.equal(MM.parseBackup('{}').state, 'bad');
  assert.equal(MM.parseBackup('null').state, 'bad');
  assert.equal(MM.parseBackup('[]').state, 'bad');
  assert.equal(MM.parseBackup(JSON.stringify({ tasks: [{ id: 1, title: 'x', rem: [] }] })).state, 'bad');
});
test('import : le sélecteur de fichier ne filtre pas par type', () => {
  const html = readFileSync(new URL('../www/index.html', import.meta.url), 'utf8');
  const input = html.match(/<input[^>]*id="impFile"[^>]*>/);
  assert.ok(input, 'champ impFile introuvable');
  assert.ok(!/\saccept=/.test(input[0]), 'un attribut accept grise les sauvegardes reçues par mail sur Android');
});
test('stockage du téléphone : vide, lisible ou illisible', () => {
  assert.equal(MM.readStored(null).state, 'empty');
  assert.equal(MM.readStored('').state, 'empty');
  const ok = MM.readStored(JSON.stringify({ version: 1, tasks: [{ id: 'a', title: 'Pain', rem: [] }] }));
  assert.equal(ok.state, 'ok');
  assert.equal(ok.data.tasks[0].title, 'Pain');
  // Données abîmées : surtout pas « vide », sinon l'appli repartirait de zéro et écraserait tout.
  assert.equal(MM.readStored('{"version":1,"tasks":[{"id":"a"').state, 'bad');
  assert.equal(MM.readStored('{"version":1}').state, 'bad');
  assert.equal(MM.readStored('null').state, 'bad');
});
test('réconciliation : rien à faire quand tout est déjà programmé', () => {
  const now = T('2026-12-08T10:00');
  const want = [{ id: 1, at: T('2026-12-09T09:00') }];
  const plan = MM.syncPlan(want, [{ id: 1, extra: { at: T('2026-12-09T09:00') } }], now);
  assert.deepEqual([...plan.cancel], []);
  assert.deepEqual([...plan.add], []);
});
test('réconciliation : programme ce qui manque, annule ce qui n’est plus voulu', () => {
  const now = T('2026-12-08T10:00');
  const want = [{ id: 1, at: T('2026-12-09T09:00') }, { id: 2, at: T('2026-12-10T09:00') }];
  const pending = [{ id: 1, extra: { at: T('2026-12-09T09:00') } }, { id: 3, extra: { at: T('2026-12-11T09:00') } }];
  const plan = MM.syncPlan(want, pending, now);
  assert.deepEqual([...plan.cancel], [3]);
  assert.deepEqual(plan.add.map(w => w.id), [2]);
});
test('réconciliation : ne touche ni à un rappel en train d’arriver ni à une notification inconnue', () => {
  const now = T('2026-12-08T10:00');
  const pending = [{ id: 4, extra: { at: T('2026-12-08T09:59') } }, { id: 5 }];
  assert.deepEqual([...MM.syncPlan([], pending, now).cancel], []);
});
test('volet : retire les notifications des tâches faites, supprimées ou reportées', () => {
  const now = T('2026-12-08T10:00');
  const tasks = [
    { id: 'retard', done: false, rec: null, rem: [{ id: 'a', at: T('2026-12-08T09:00') }] },
    { id: 'faite', done: true, rec: null, rem: [{ id: 'b', at: T('2026-12-08T09:00') }] },
    { id: 'reportee', done: false, rec: null, rem: [{ id: 'c', at: T('2026-12-08T11:00') }] },
  ];
  const nmap = { 10: 'retard', 11: 'faite', 12: 'reportee', 13: 'supprimee' };
  const delivered = [10, 11, 12, 13, 99].map(id => ({ id }));
  assert.deepEqual([...MM.deliveredToRemove(delivered, tasks, nmap, now)], [11, 12, 13]);
});
test('volet : ce qui est remis après avoir été effacé par Android', () => {
  const now = T('2026-12-08T10:00'), t9 = T('2026-12-08T09:00'), t8 = T('2026-12-08T08:00');
  const once = (id, ...times) => ({ id, title: id, done: false, rec: null, rem: times.map((at, i) => ({ id: 'r' + i, at })) });
  const card = (id, taskId, at) => ({ id, extra: { k: 't', taskId, at } });
  const plan = (tasks, arrived, delivered = [], nmap = {}, all = false) => MM.restorePlan(tasks, arrived, delivered, nmap, now, all);
  const ids = p => [...p.show].map(w => w.taskId);
  assert.deepEqual(ids(plan([once('a', t9), once('balayee', t9)], [card(1, 'a', t9)])), ['a']);
  assert.deepEqual(ids(plan([once('a', t9), once('balayee', t9)], [card(1, 'a', t9)], [], {}, true)), ['a', 'balayee']);
  assert.deepEqual(ids(plan([once('a', t9)], [card(1, 'a', t9)], [{ id: 1 }], { 1: 'a' }, true)), [], 'encore affichée');
  const two = plan([once('a', t8, t9)], [card(1, 'a', t8), card(2, 'a', t9)]);
  assert.deepEqual([...two.show].map(w => w.at), [t9], 'une par tâche, le dernier rappel manqué');
  const old = plan([{ ...once('faite', t9), done: true }, once('reportee', T('2026-12-09T09:00'))], [card(1, 'faite', t9), card(2, 'reportee', t9), { id: 3, extra: { k: 'recap', at: t9 } }], [], {}, true);
  assert.deepEqual(ids(old), [], 'ni faite, ni reportée, ni récap');
  assert.deepEqual([...old.forget], [1, 2, 3], 'fiches périmées oubliées');
  const justNow = now - 30e3;
  const arriving = plan([once('a', justNow)], [card(1, 'a', justNow)], [], {}, true);
  assert.deepEqual([ids(arriving), [...arriving.forget]], [[], []], 'en train d’arriver : on n’y touche pas');
  const daily = { id: 'q', title: 'q', done: false, rem: [], rec: { type: 'daily', time: '09:00' }, base: t9, next: t9 };
  assert.deepEqual(ids(plan([daily], [card(1, 'q', t9)])), ['q'], 'tâche répétée');
});
test('notification du téléphone : boutons sur les rappels de tâche, pas sur le récap', () => {
  const at = T('2026-12-09T09:00');
  const t = MM.toNative({ kind: 't', id: 1, taskId: 'a', at, title: 'Pain', body: 'Complet' }, 'rappels');
  assert.equal(t.actionTypeId, 'rappel');
  assert.equal(t.channelId, 'rappels');
  assert.equal(t.largeBody, 'Complet');
  assert.equal(t.schedule.at.getTime(), at);
  assert.equal(t.schedule.allowWhileIdle, true);
  assert.equal(t.extra.taskId, 'a');
  const r = MM.toNative({ kind: 'recap', id: 2, at, title: 'Récap', body: 'Pain', inboxList: ['Pain'] }, 'rappels');
  assert.equal(r.actionTypeId, undefined);
  assert.equal(r.largeBody, undefined);
});

// ---------- Format des données et migrations ----------
const v = (version, extra = {}) => ({ version, tasks: [{ id: 'a', title: 'Pain', rem: [] }], ...extra });
test('migration : données au format actuel lues telles quelles', () => {
  const r = MM.migrate(v(MM.FORMAT_VERSION));
  assert.equal(r.state, 'ok');
  assert.equal(r.from, MM.FORMAT_VERSION);
  assert.equal(r.data.tasks[0].title, 'Pain');
});
test('migration : données sans numéro de format lues comme du format 1', () => {
  const o = v(1); delete o.version;
  const r = MM.migrate(o);
  assert.equal(r.state, 'ok');
  assert.equal(r.from, 1);
  assert.equal(r.data.version, MM.FORMAT_VERSION);
});
test('migration : les étapes s’enchaînent dans l’ordre jusqu’au format visé', () => {
  const steps = {
    1: o => { o.trace = ['1→2']; return o; },
    2: o => { o.trace.push('2→3'); o.tasks.forEach(t => { t.tags = []; }); return o; },
  };
  const r = MM.migrate(v(1), steps, 3);
  assert.equal(r.state, 'ok');
  assert.equal(r.from, 1);
  assert.equal(r.data.version, 3);
  assert.equal(r.data.trace.join(' '), '1→2 2→3');
  assert.equal(r.data.tasks[0].tags.length, 0);
  // Déjà au format 2 : seule la 2e étape s'applique.
  assert.equal(MM.migrate(v(2, { trace: [] }), steps, 3).data.trace.join(' '), '2→3');
});
test('migration : l’objet d’origine n’est pas modifié', () => {
  const o = v(1);
  MM.migrate(o, { 1: d => { d.tasks[0].title = 'Changé'; return d; } }, 2);
  assert.equal(o.tasks[0].title, 'Pain');
  assert.equal(o.version, 1);
});
test('migration : données d’une version plus récente de l’appli signalées, pas lues', () => {
  const r = MM.migrate(v(MM.FORMAT_VERSION + 1));
  assert.equal(r.state, 'newer');
  assert.equal(r.data, undefined);
  assert.equal(MM.readStored(JSON.stringify(v(MM.FORMAT_VERSION + 1))).state, 'newer');
  assert.equal(MM.parseBackup(JSON.stringify(v(MM.FORMAT_VERSION + 1))).state, 'newer');
});
test('migration : numéro de format invalide, étape manquante ou en échec = illisible', () => {
  for (const bad of [0, -1, 1.5, '1', true]) assert.equal(MM.migrate(v(bad)).state, 'bad', String(bad));
  assert.equal(MM.migrate(v(1), {}, 2).state, 'bad');
  assert.equal(MM.migrate(v(1), { 1: () => { throw new Error('x'); } }, 2).state, 'bad');
  assert.equal(MM.migrate(v(1), { 1: () => ({ version: 2 }) }, 2).state, 'bad', 'résultat sans tâches');
});
test('migration : chaque étape prévue existe, de 1 jusqu’au format actuel', () => {
  for (let k = 1; k < MM.FORMAT_VERSION; k++) assert.equal(typeof MM.MIGRATIONS[k], 'function', `étape ${k}→${k + 1}`);
});
// Les exemples de scripts/fixtures/ représentent des sauvegardes réelles de chaque format :
// l'appli doit toujours savoir les lire, et en tirer des rappels.
const fixtures = readdirSync(new URL('./fixtures/', import.meta.url)).filter(f => f.endsWith('.json'));
test('anciennes données : il y a un exemple de sauvegarde et de téléphone pour chaque format', () => {
  for (let k = 1; k <= MM.FORMAT_VERSION; k++) {
    assert.ok(fixtures.includes(`sauvegarde-v${k}.json`), `sauvegarde-v${k}.json manquant`);
    assert.ok(fixtures.includes(`telephone-v${k}.json`), `telephone-v${k}.json manquant`);
  }
});
test('sauvegarde : le fichier produit se relit à l’import, sans perte', () => {
  const d = { lists: [{ id: 'ma-liste', name: 'Ma liste' }], tasks: [{ id: 'a', title: 'Notaire', note: '', rem: [{ id: 'r', at: T('2026-12-20T09:00') }] }], nmap: { x: 1 } };
  const r = MM.parseBackup(JSON.stringify(MM.backupObject(d, T('2026-12-16T12:00'))));
  assert.equal(r.state, 'ok');
  assert.deepEqual(r.data.tasks, d.tasks);
  assert.equal(r.data.exportedAt, new Date(T('2026-12-16T12:00')).toISOString());
});
test('copie automatique : un nom de fichier par jour, à la date du téléphone', () => {
  assert.equal(MM.autoBackupName(T('2026-12-16T00:30')), 'MonMemo-auto-2026-12-16.json');
  assert.equal(MM.autoBackupName(T('2026-12-16T23:30')), 'MonMemo-auto-2026-12-16.json');
});
test('copie automatique : garde les 7 plus récentes, ne touche à aucun autre fichier', () => {
  const days = Array.from({ length: 10 }, (_, i) => `MonMemo-auto-2026-12-${String(i + 1).padStart(2, '0')}.json`);
  const others = ['MonMemo-sauvegarde-2026-12-01.json', 'notes.txt', 'MonMemo-auto-2026-12-01.json.bak', 'MonMemo-auto-2026-12-02 (1).json'];
  const del = MM.autoBackupsToDelete([...others, ...days.slice().reverse()]);
  assert.equal(MM.AUTO_KEEP, 7);
  assert.deepEqual(del.sort(), days.slice(0, 3));
  assert.deepEqual(MM.autoBackupsToDelete(days.slice(0, 7)), []);
  assert.deepEqual(MM.autoBackupsToDelete(others), []);
});
test('copie automatique : liste de la plus récente à la plus ancienne, jour lu dans le nom', () => {
  const names = ['notes.txt', 'MonMemo-auto-2026-12-14.json', 'MonMemo-auto-2026-12-16.json', 'MonMemo-sauvegarde-2026-12-15.json'];
  assert.deepEqual(MM.autoBackupList(names), ['MonMemo-auto-2026-12-16.json', 'MonMemo-auto-2026-12-14.json']);
  assert.equal(MM.autoBackupDay('MonMemo-auto-2026-03-29.json'), T('2026-03-29T00:00'));
});
test('copie automatique : fichier numéroté quand celui du jour est verrouillé (réinstallation)', () => {
  assert.equal(MM.autoBackupName(T('2026-12-16T15:00'), 2), 'MonMemo-auto-2026-12-16-2.json');
  const names = ['MonMemo-auto-2026-12-15.json', 'MonMemo-auto-2026-12-16.json', 'MonMemo-auto-2026-12-16-10.json', 'MonMemo-auto-2026-12-16-2.json'];
  assert.deepEqual(MM.autoBackupList(names), ['MonMemo-auto-2026-12-16-10.json', 'MonMemo-auto-2026-12-16-2.json', 'MonMemo-auto-2026-12-16.json', 'MonMemo-auto-2026-12-15.json']);
  assert.equal(MM.autoBackupDay('MonMemo-auto-2026-12-16-2.json'), T('2026-12-16T00:00'));
});
for (const f of fixtures) {
  test(`anciennes données : ${f} reste lisible et donne des rappels`, () => {
    const text = readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8');
    const r = f.startsWith('sauvegarde') ? MM.parseBackup(text) : MM.readStored(text);
    assert.equal(r.state, 'ok');
    assert.equal(r.data.version, MM.FORMAT_VERSION);
    assert.equal(r.data.tasks.length, JSON.parse(text).tasks.length, 'aucune tâche perdue');
    const now = T('2026-12-16T12:00');
    r.data.tasks.forEach(t => MM.norm(t, now));
    const want = MM.desiredNotifications(r.data.tasks, now);
    assert.ok(want.some(w => w.kind === 't'), 'au moins un rappel programmé');
    assert.ok(want.every(w => Number.isFinite(w.at) && w.title), 'rappels complets');
  });
}
// ---------- Choix rapide du jour et de l'heure d'un rappel ----------
test('jours proposés : aujourd\'hui, demain, puis les jours de la semaine', () => {
  const days = MM.dayChoices(T('2026-12-16T22:30'));
  assert.equal(days.length, 6);
  assert.deepEqual([...days.map(d => d.label)], ["Aujourd'hui", 'Demain', 'Vendredi', 'Samedi', 'Dimanche', 'Lundi']);
  assert.equal(days[0].date, '2026-12-16');
  assert.equal(days[1].date, '2026-12-17');
  assert.equal(days[1].sub, 'jeu. 17');
  assert.equal(days[5].date, '2026-12-21');
});
test('jours proposés : passage au mois suivant et à l\'heure d\'été', () => {
  const days = MM.dayChoices(T('2027-03-27T08:00'));
  assert.deepEqual([...days.map(d => d.date)], ['2027-03-27', '2027-03-28', '2027-03-29', '2027-03-30', '2027-03-31', '2027-04-01']);
});
test('rappel proposé d\'office : demain 9h, même tard le soir', () => {
  assert.deepEqual({ ...MM.defaultRem(T('2026-12-31T23:50')) }, { date: '2027-01-01', time: '09:00' });
});
test('résumé d\'un rappel : le jour de la semaine en toutes lettres', () => {
  assert.equal(MM.remSummary('2026-12-17', '17:00'), 'jeudi 17 décembre à 17h00');
  assert.equal(MM.remSummary('2027-01-01', '09:05'), 'vendredi 1 janvier à 9h05');
  assert.equal(MM.remSummary('2027-01-01', ''), 'vendredi 1 janvier à 9h00', 'sans heure : 9h');
});
test('heures proposées : 9h à 19h, toutes les deux heures', () => {
  assert.deepEqual([...MM.QUICK_TIMES].map(x => MM.timeLabel(x, true)), ['9h', '11h', '13h', '15h', '17h', '19h']);
  assert.equal(MM.timeLabel('10:30', true), '10h30');
});
// ---------- Journal des actions ----------
test('journal : une ligne dit l’action, d’où elle vient, la tâche et le retard', () => {
  const t = { id: 'x', title: 'Test', done: false, rem: [{ id: 'r', at: T('2026-12-20T09:00') }], rec: null };
  const e = MM.journalEntry('fait', t, 'liste', T('2026-12-20T09:25'));
  assert.deepEqual({ ...e }, { at: T('2026-12-20T09:25'), a: 'fait', src: 'liste', id: 'x', title: 'Test', kind: 'unique', late: 25 });
  assert.equal(MM.journalEntry('fait', t, 'liste', T('2026-12-20T08:00')).late, undefined, 'pas en retard : pas de retard noté');
  assert.equal(MM.journalEntry('plus1h', t, 'notification', T('2026-12-20T10:00'), T('2026-12-20T09:50')).late, 10, 'depuis une notification : retard sur ce rappel-là');
});
test('journal : type de rappel, et à la création, le nombre de rappels et l’échéance', () => {
  const now = T('2026-12-20T10:00');
  const two = { id: 'x', title: 'Test', rem: [{ at: T('2026-12-21T09:00') }, { at: T('2026-12-20T12:00') }], rec: null };
  const e = MM.journalEntry('creer', two, 'ecran-tache', now);
  assert.deepEqual([e.kind, e.nRem, e.dans], ['unique', 2, 120]);
  const rec = { id: 'y', title: 'Test', rem: [], rec: { type: 'daily', time: '11:00' }, next: T('2026-12-20T11:00'), base: T('2026-12-20T11:00') };
  assert.deepEqual([MM.journalEntry('creer', rec, 'ecran-tache', now).kind, MM.journalEntry('creer', rec, 'ecran-tache', now).dans], ['repete', 60]);
  const none = MM.journalEntry('creer', { id: 'z', title: 'Test', rem: [], rec: null }, 'ecran-tache', now);
  assert.deepEqual([none.kind, none.nRem, none.dans], ['aucun', undefined, undefined]);
});
test('journal : les lignes de plus de 6 mois sont effacées', () => {
  const now = T('2026-12-20T10:00');
  const old = { at: now - (MM.JOURNAL_DAYS + 1) * MM.D }, recent = { at: now - 10 * MM.D }, e = { at: now };
  assert.deepEqual([...MM.journalAdd([old, recent], e, now).map(x => x.at)], [recent.at, now]);
});
test('journal : lecture du stockage (vide, lisible, illisible, plus récent)', () => {
  assert.equal(MM.journalRead(null).state, 'empty');
  assert.deepEqual(JSON.parse(JSON.stringify(MM.journalRead(MM.journalStored([{ at: 1 }])))), { state: 'ok', entries: [{ at: 1 }] });
  assert.equal(MM.journalRead('{').state, 'bad');
  assert.equal(MM.journalRead('{"entries":"non"}').state, 'bad');
  assert.equal(MM.journalRead(JSON.stringify({ version: MM.JOURNAL_VERSION + 1, entries: [] })).state, 'newer');
});
test('journal : réunion avec celui d’une sauvegarde, sans doublon, dans l’ordre, 6 mois au plus', () => {
  const now = T('2026-12-20T10:00');
  const e = (at, a, id) => ({ at: T(at), a, id });
  const mine = [e('2026-12-10T09:00', 'fait', 'x'), e('2026-12-20T09:00', 'plus1h', 'y')];
  const other = [e('2026-01-01T09:00', 'fait', 'w'), e('2026-12-01T09:00', 'demain', 'v'), e('2026-12-10T09:00', 'fait', 'x')];
  assert.deepEqual([...MM.journalMerge(mine, other, now).map(x => x.a + x.id)], ['demainv', 'faitx', 'plus1hy']);
});
test('sauvegarde : le journal y est copié et se relit ; ligne mal formée ignorée ; sauvegarde sans journal', () => {
  const d = { lists: [], tasks: [{ id: 'a', title: 'Pain', rem: [] }] };
  const j = [{ at: T('2026-12-20T09:00'), a: 'fait', id: 'a', title: 'Pain' }];
  const r = MM.parseBackup(JSON.stringify(MM.backupObject(d, T('2026-12-20T12:00'), j)));
  assert.deepEqual(JSON.parse(JSON.stringify(MM.backupJournal(r.data))), j);
  assert.equal(MM.backupJournal({ journal: [null, { a: 'fait' }, ...j] }).length, 1);
  assert.equal(MM.backupJournal({ journal: 'non' }).length, 0);
  const v1 = MM.parseBackup(JSON.stringify({ app: 'MonMémo', version: 1, tasks: d.tasks }));
  assert.equal(v1.state, 'ok');
  assert.deepEqual(JSON.parse(JSON.stringify(v1.data.tasks)), d.tasks);
  assert.equal(MM.backupJournal(v1.data).length, 0);
});
test('sauvegarde avec journal : reste au format 1, lisible par une logique qui ignore ce champ', () => {
  const d = { lists: [], tasks: [{ id: 'a', title: 'Pain', rem: [] }] };
  const o = MM.backupObject(d, T('2026-12-20T12:00'), [{ at: T('2026-12-20T09:00'), a: 'fait', id: 'a' }]);
  assert.equal(o.version, 1);
  const r = MM.migrate(JSON.parse(JSON.stringify(o)), {}, 1); // comme une version sans journal : aucune migration
  assert.equal(r.state, 'ok');
  assert.deepEqual(JSON.parse(JSON.stringify(r.data.tasks)), d.tasks);
});
test('journal : au plus 3 000 lignes, les plus anciennes s’effacent (ajout et réunion)', () => {
  const now = T('2026-12-20T10:00');
  const many = Array.from({ length: MM.JOURNAL_MAX }, (_, i) => ({ at: now - (MM.JOURNAL_MAX - i) * 1000, a: 'fait', id: 'x' + i }));
  assert.equal(MM.JOURNAL_MAX, 3000);
  const added = MM.journalAdd(many, { at: now, a: 'fait', id: 'neuf' }, now);
  assert.equal(added.length, 3000);
  assert.deepEqual([added[0].id, added[2999].id], ['x1', 'neuf']);
  const merged = MM.journalMerge(many, [{ at: now, a: 'fait', id: 'neuf' }], now);
  assert.deepEqual([merged.length, merged[0].id, merged[2999].id], [3000, 'x1', 'neuf']);
});
test('journal : l’empreinte d’une tâche change avec le titre, la note ou les rappels, pas sans', () => {
  const t = { title: 'Pain', note: '', rem: [{ id: 'r', at: 1 }], rec: null, base: 5, next: 5 };
  const p = MM.editPrint(t);
  assert.equal(MM.editPrint({ ...t, base: 9, next: 9 }), p);
  for (const ch of [{ title: 'Lait' }, { note: 'x' }, { rem: [{ id: 'r', at: 2 }] }, { rec: { type: 'daily' } }]) assert.notEqual(MM.editPrint({ ...t, ...ch }), p);
});
test('récap du matin : la notification porte le nombre de tâches listées', () => {
  const now = T('2026-12-20T07:00');
  const tasks = ['a', 'b'].map(id => ({ id, title: 'T' + id, done: false, rem: [{ id: 'r', at: T('2026-12-19T10:00') }], rec: null }));
  const recap = MM.desiredNotifications(tasks, now).find(w => w.kind === 'recap');
  assert.equal(MM.toNative(recap, 'c').extra.n, 2);
});
test('journal : le fichier exporté donne les dates en clair', () => {
  const x = MM.journalExport([{ at: T('2026-12-20T09:05'), a: 'plus1h', to: T('2026-12-20T10:05') }], T('2026-12-20T12:00'));
  assert.equal(x.kind, 'journal');
  assert.deepEqual([x.entries[0].quand, x.entries[0].vers, x.entries[0].a], ['2026-12-20 09:05', '2026-12-20 10:05', 'plus1h']);
});
test('journal : une occurrence supprimée est datée en clair dans le fichier exporté', () => {
  const x = MM.journalExport([{ at: T('2026-12-20T09:05'), a: 'sauter', occ: T('2026-12-21T16:00'), to: T('2026-12-28T16:00') }], T('2026-12-20T12:00'));
  assert.deepEqual([x.entries[0].occurrence, x.entries[0].vers], ['2026-12-21 16:00', '2026-12-28 16:00']);
});

test('récap du matin : il parle de tâches « en attente »', () => {
  const now = T('2026-12-20T07:00');
  const one = [{ id: 'a', title: 'Ta', done: false, rem: [{ id: 'r', at: T('2026-12-19T10:00') }], rec: null }];
  const two = [...one, { ...one[0], id: 'b', title: 'Tb' }];
  assert.equal(MM.desiredNotifications(one, now).find(w => w.kind === 'recap').title, 'Récap du matin : 1 tâche en attente');
  assert.equal(MM.desiredNotifications(two, now).find(w => w.kind === 'recap').title, 'Récap du matin : 2 tâches en attente');
});
test('récap du matin : un récap programmé avec l’ancienne formulation est remplacé', () => {
  const now = T('2026-12-20T07:00'), T9 = T('2026-12-20T09:00');
  const tasks = [{ id: 'a', title: 'Ta', done: false, rem: [{ id: 'r', at: T('2026-12-19T10:00') }], rec: null }];
  const ancien = { id: MM.nid(`recap|${T9}|Ta`), extra: { k: 'recap', at: T9 } }; // identifiant d'avant le changement de titre
  const plan = MM.syncPlan(MM.desiredNotifications(tasks, now), [ancien], now);
  assert.deepEqual(plan.cancel, [ancien.id]);
  assert.ok(plan.add.some(w => w.kind === 'recap' && w.at === T9));
});
test('liste : première ligne non vide de la note', () => {
  assert.equal(MM.noteLine('\n  Code 1234  \nDeuxième ligne'), 'Code 1234 …', '« … » : la note continue');
  assert.equal(MM.noteLine('Une seule ligne\n  \n'), 'Une seule ligne', 'pas de « … » pour des lignes vides');
  assert.equal(MM.noteLine(''), '');
  assert.equal(MM.noteLine(undefined), '');
  assert.equal(MM.noteLine(' \n '), '');
});
test('balayage : un geste franchement horizontal vers la droite, sinon un défilement', () => {
  assert.equal(MM.swipeKind(5, 3), null, 'trop court pour décider');
  assert.equal(MM.swipeKind(30, 4), 'swipe');
  assert.equal(MM.swipeKind(30, 25), 'other', 'en diagonale : on laisse défiler');
  assert.equal(MM.swipeKind(2, 30), 'other', 'vertical : défilement');
  assert.equal(MM.swipeKind(-30, 0), 'other', 'vers la gauche : rien');
});
test('balayage : la tâche est faite au-delà de 40 % de la largeur', () => {
  assert.equal(MM.swipeDone(160, 400), true);
  assert.equal(MM.swipeDone(159, 400), false);
  assert.equal(MM.swipeDone(300, 0), false, 'largeur inconnue : rien');
});

test('message en bas : titre raccourci à 40 caractères', () => {
  assert.equal(MM.shortTitle('Pain'), 'Pain');
  const long = 'Appeler la mairie pour le dossier de la cantine scolaire';
  assert.equal(MM.shortTitle(long), 'Appeler la mairie pour le dossier de la…');
  assert.ok(MM.shortTitle(long).length <= 40);
});

test('journal « modifier » : on note ce qui a changé, pas les valeurs', () => {
  const base = { title: 'Pain', note: '', rec: null, rem: [{ id: 'r1', at: T('2026-12-21T13:00') }] };
  const chg = ch => [...MM.editChanges(MM.editParts(base), MM.editParts({ ...base, ...ch }))];
  assert.deepEqual(chg({}), []);
  assert.deepEqual(chg({ title: 'Pain complet' }), ['titre']);
  assert.deepEqual(chg({ note: 'x' }), ['note']);
  assert.deepEqual(chg({ rem: [{ id: 'r1', at: T('2026-12-22T13:00') }] }), ['date']);
  assert.deepEqual(chg({ rem: [{ id: 'r1', at: T('2026-12-21T15:00') }] }), ['heure']);
  assert.deepEqual(chg({ rem: [{ id: 'r1', at: T('2026-12-22T15:00') }] }), ['date', 'heure']);
  assert.deepEqual(chg({ rem: [...base.rem, { id: 'r2', at: T('2026-12-23T09:00') }] }), ['nb-rappels']);
  assert.deepEqual(chg({ rem: [] }), ['type-rappel']);
  const rep = { title: 'Sport', note: '', rem: [], rec: { type: 'weekly', wd: 1, time: '08:20' } };
  const chgRep = rec => [...MM.editChanges(MM.editParts(rep), MM.editParts({ ...rep, rec }))];
  assert.deepEqual(chgRep({ type: 'weekly', wd: 1, time: '09:00' }), ['heure']);
  assert.deepEqual(chgRep({ type: 'weekly', wd: 2, time: '08:20' }), ['frequence']);
  assert.deepEqual(chgRep({ type: 'daily', time: '09:00' }), ['heure', 'frequence']);
});

test('calendrier : semaines du lundi au dimanche, jours passés non proposés', () => {
  const now = T('2026-12-25T16:00');
  const dec = MM.calendarMonth(2026, 11, now);
  assert.equal(dec.title, 'Décembre 2026');
  assert.equal(dec.lead, 1, 'le 1er décembre 2026 est un mardi');
  assert.equal(dec.days.length, 31);
  assert.deepEqual(dec.days.filter(d => !d.off).map(d => d.n), [25, 26, 27, 28, 29, 30, 31]);
  assert.deepEqual([dec.days[25].weekend, dec.days[26].weekend, dec.days[27].weekend], [true, true, false]);
  const jan = MM.calendarMonth(2027, 0, now);
  assert.equal(jan.lead, 4);
  assert.deepEqual(MM.calendarMonth(2027, 0, now, '2027-01-04').days.filter(d => !d.off).map(d => d.n), [1, 2, 3, 4], 'jour limite');
  assert.deepEqual([jan.days[13].date, jan.days[13].label], ['2027-01-14', 'jeudi 14 janvier']);
  assert.equal(MM.calendarMonth(2028, 1, now).days.length, 29, 'année bissextile');
});

// ---------- Tâche répétée : cette fois, ou toute la série ----------
const occs = (r, from, n) => { const out = []; let t = from; for (let i = 0; i < n; i++) { t = MM.occAfter(r, t); out.push(MM.iso(t) + ' ' + MM.hm(t)); } return out; };
const series = (rec, next, base = next) => ({ id: 's', title: 'S', done: false, rem: [], rec: { time: '09:00', ...rec }, base: T(base), next: T(next) });
test('cette fois : possible seulement avant l’occurrence suivante, et pas dans le passé', () => {
  const now = T('2026-12-28T10:00'), t = series({ type: 'weekly', wd: 2 }, '2026-12-29T09:00');
  assert.equal(MM.lastDayFor(t, now), '2027-01-04');
  assert.equal(MM.lastDayFor(t, T('2027-01-05T07:00')), '2027-01-05', 'le jour de l’occurrence suivante, avant son heure');
  assert.equal(MM.onceProblem(t, T('2027-01-04T19:00'), now), null);
  assert.equal(MM.onceProblem(t, T('2027-01-05T09:00'), now), 'next');
  assert.equal(MM.onceProblem(t, T('2026-12-28T09:00'), now), 'past');
});
test('cette fois : après le rappel déplacé, la série reprend comme avant', () => {
  const t = series({ type: 'weekly', wd: 2 }, '2026-12-29T09:00');
  t.next = T('2026-12-31T19:00');
  const at = MM.desiredNotifications([t], T('2026-12-28T10:00')).filter(n => n.kind === 't').map(n => n.at);
  assert.deepEqual([...at.slice(0, 2)], [T('2026-12-31T19:00'), T('2027-01-05T09:00')]);
});
test('toute la série : le jour choisi devient celui de la fréquence, dès ce rappel', () => {
  const now = T('2026-12-28T10:00');
  const go = (rec, next, date, time) => { const t = series(rec, next), s = MM.shiftSeries(t, date, time, now); assert.equal(s.next, T(date + 'T' + time)); assert.ok(MM.matches(s.rec, new Date(s.base))); return [MM.recLabel(s.rec), ...occs(s.rec, s.base, 2)]; };
  assert.deepEqual(go({ type: 'weekly', wd: 2 }, '2026-12-29T09:00', '2026-12-31', '19:00'), ['Tous les jeudis à 19h00', '2027-01-07 19:00', '2027-01-14 19:00']);
  assert.deepEqual(go({ type: 'nweeks', wd: 2, n: 2, anchor: T('2026-12-29T00:00') }, '2026-12-29T09:00', '2027-01-07', '09:00'), ['Un jeudi sur 2 à 09h00', '2027-01-21 09:00', '2027-02-04 09:00']);
  assert.deepEqual(go({ type: 'mdate', day: 5 }, '2027-01-05T09:00', '2027-01-12', '09:00'), ['Tous les mois, le 12 à 09h00', '2027-02-12 09:00', '2027-03-12 09:00']);
  assert.deepEqual(go({ type: 'mnth', wd: 0, nth: 1 }, '2027-01-03T09:00', '2027-01-11', '09:00'), ['Le 2e lundi du mois à 09h00', '2027-02-08 09:00', '2027-03-08 09:00']);
  assert.deepEqual(go({ type: 'mnth', wd: 0, nth: 1 }, '2027-01-03T09:00', '2027-01-30', '09:00'), ['Le dernier samedi du mois à 09h00', '2027-02-27 09:00', '2027-03-27 09:00']);
  assert.deepEqual(go({ type: 'mnth', wd: 0, nth: -1 }, '2027-01-31T09:00', '2027-01-25', '09:00'), ['Le dernier lundi du mois à 09h00', '2027-02-22 09:00', '2027-03-29 09:00']);
});
test('toute la série : fin de mois, 5e jour de la semaine et changements d’heure', () => {
  const now = T('2026-12-29T10:00');
  const go = (rec, next, date, n) => { const s = MM.shiftSeries(series(rec, next), date, '09:00', now); return [MM.recLabel(s.rec), ...occs(s.rec, s.base, n)]; };
  assert.deepEqual(go({ type: 'mdate', day: 31 }, '2026-12-31T09:00', '2027-01-30', 2), ['Tous les mois, le 30 à 09h00', '2027-02-28 09:00', '2027-03-30 09:00']);
  assert.deepEqual(go({ type: 'mnth', wd: 5, nth: 4 }, '2027-01-22T09:00', '2027-01-29', 2), ['Le dernier vendredi du mois à 09h00', '2027-02-26 09:00', '2027-03-26 09:00']);
  // Heure d'été le 28 mars 2027, heure d'hiver le 31 octobre 2027.
  assert.deepEqual(go({ type: 'nweeks', wd: 1, n: 2, anchor: T('2027-03-15T00:00') }, '2027-03-15T09:00', '2027-03-16', 2), ['Un mardi sur 2 à 09h00', '2027-03-30 09:00', '2027-04-13 09:00']);
  assert.deepEqual(go({ type: 'weekly', wd: 5 }, '2027-10-29T09:00', '2027-10-30', 2), ['Tous les samedis à 09h00', '2027-11-06 09:00', '2027-11-13 09:00']);
});
test('toute la série : changer seulement l’heure garde la fréquence et le jour d’un report en cours', () => {
  const t = series({ type: 'weekly', wd: 2 }, '2026-12-31T09:00', '2026-12-29T09:00');
  const s = MM.shiftSeries(t, '2026-12-31', '18:00', T('2026-12-28T10:00'));
  assert.equal(MM.recLabel(s.rec), 'Tous les mardis à 18h00');
  assert.deepEqual([s.base, s.next], [T('2026-12-29T18:00'), T('2026-12-31T18:00')]);
});
test('toute la série : une heure déjà passée donne la prochaine occurrence', () => {
  const s = MM.shiftSeries(series({ type: 'daily' }, '2026-12-28T12:00'), '2026-12-28', '08:00', T('2026-12-28T10:00'));
  assert.deepEqual([s.base, s.next], [T('2026-12-29T08:00'), T('2026-12-29T08:00')]);
});
test('toute la série : un rappel en attente le reste quand l’heure change', () => {
  const now = T('2026-12-29T10:00'), t = series({ type: 'weekly', wd: 1 }, '2026-12-28T09:00');
  Object.assign(t, MM.shiftSeries(t, '2026-12-28', '18:00', now));
  MM.norm(t, now);
  assert.equal(MM.status(t, now), 'over');
  assert.equal(MM.markDone(t, now), T('2027-01-04T18:00'));
});
test('nouvelle fréquence : un rappel en attente le reste, et le suivant suit la nouvelle fréquence', () => {
  const now = T('2026-12-29T10:00'), t = series({ type: 'weekly', wd: 1 }, '2026-12-28T09:00');
  Object.assign(t, MM.changeRule(t, { type: 'mdate', day: 15, time: '09:00' }, now));
  MM.norm(t, now);
  assert.deepEqual([t.next, MM.status(t, now)], [T('2026-12-28T09:00'), 'over']);
  assert.equal(MM.markDone(t, now), T('2027-01-15T09:00'));
});
test('« toutes les N semaines » : part du rappel déjà prévu, sans le sauter', () => {
  const now = T('2026-12-29T10:00'), tue = { wd: 2, time: '09:00' };
  const go = (from, next, to, base = next) => { const s = MM.changeRule(series({ ...tue, ...from }, next, base), { ...tue, ...to }, now); return [MM.iso(s.next), ...occs(s.rec, s.next, 2).map(x => x.slice(0, 10))]; };
  const every = n => ({ type: 'nweeks', n, anchor: T('2027-01-05T00:00') });
  assert.deepEqual(go({ type: 'weekly' }, '2027-01-05T09:00', every(2)), ['2027-01-05', '2027-01-19', '2027-02-02']);
  assert.deepEqual(go(every(2), '2027-01-05T09:00', every(3)), ['2027-01-05', '2027-01-26', '2027-02-16']);
  assert.deepEqual(go(every(3), '2027-01-19T09:00', every(2)), ['2027-01-19', '2027-02-02', '2027-02-16'], 'pas de rappel ajouté avant celui prévu');
  // Autre jour de la semaine : à partir du prochain jeudi, comme avant.
  assert.deepEqual(go({ type: 'weekly' }, '2027-01-05T09:00', { ...every(2), wd: 4 }), ['2026-12-31', '2027-01-14', '2027-01-28']);
});
test('même fréquence : l’heure et les réglages d’un autre type ne comptent pas', () => {
  assert.ok(MM.sameRule({ type: 'daily', wd: 1, time: '09:00' }, { type: 'daily', wd: 3, time: '10:00' }));
  assert.ok(!MM.sameRule({ type: 'weekly', wd: 1 }, { type: 'weekly', wd: 3 }));
  assert.ok(!MM.sameRule({ type: 'daily' }, { type: 'weekly', wd: 3 }));
});

test('liste : titre de chaque jour, sans redire le jour de la semaine au-delà de demain', () => {
  const now = T('2026-12-30T10:00');
  assert.deepEqual([...MM.dayHeading(T('2026-12-30T18:00'), now)], ["Aujourd'hui", 'mercredi 30 décembre']);
  assert.deepEqual([...MM.dayHeading(T('2026-12-31T09:00'), now)], ['Demain', 'jeudi 31 décembre']);
  assert.deepEqual([...MM.dayHeading(T('2027-01-02T11:00'), now)], ['Samedi', '2 janvier']);
});

// ---------- Agenda ----------
const ics = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flatMap(e => ['BEGIN:VEVENT', ...e, 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n');
const plain = x => JSON.parse(JSON.stringify(x)); // les objets de logic.js viennent d'un autre contexte
const titles = text => plain(MM.parseIcs(text).map(e => e.title));
const PARIS = 'DTSTART;TZID=Europe/Paris:';

test('agenda : un événement ponctuel est lu avec son heure, son lieu et son titre', () => {
  const [e] = plain(MM.parseIcs(ics(['UID:a', PARIS + '20270105T103000', 'DTEND;TZID=Europe/Paris:20270105T111500', 'SUMMARY:Dentiste\\, contrôle', 'LOCATION:12 rue des Lilas\\nParis'])));
  assert.deepEqual(e, { id: 'a', title: 'Dentiste, contrôle', place: '12 rue des Lilas Paris', start: T('2027-01-05T10:30'), end: T('2027-01-05T11:15'), allDay: false });
});
test('agenda : les séries sont écartées, même une séance déplacée', () => {
  assert.deepEqual(titles(ics(
    ['UID:y', PARIS + '20270106T180000', 'RRULE:FREQ=WEEKLY', 'SUMMARY:Yoga'],
    ['UID:y', 'RECURRENCE-ID;TZID=Europe/Paris:20270113T180000', PARIS + '20270113T190000', 'SUMMARY:Yoga déplacé'],
    ['UID:r', PARIS + '20270106T180000', 'RDATE:20270108T180000', 'SUMMARY:Dates en liste'],
    ['UID:c', PARIS + '20270106T180000', 'STATUS:CANCELLED', 'SUMMARY:Annulé'],
    ['UID:p', PARIS + '20270107T180000', 'SUMMARY:Ponctuel'])), ['Ponctuel']);
});
test('agenda : heure universelle, autre fuseau, fuseau inconnu, changement d’heure', () => {
  const start = l => MM.parseIcs(ics(['UID:a', l]))[0].start;
  assert.equal(start('DTSTART:20270705T083000Z'), T('2027-07-05T10:30'));
  assert.equal(start('DTSTART;TZID=America/New_York:20270105T090000'), T('2027-01-05T15:00'));
  assert.equal(start('DTSTART;TZID="Fuseau/Inconnu":20270105T090000'), T('2027-01-05T09:00'));
  assert.equal(start('DTSTART:20270105T090000'), T('2027-01-05T09:00'));
  assert.equal(start(PARIS + '20270328T033000'), T('2027-03-28T03:30')); // nuit du passage à l'heure d'été
  assert.equal(start(PARIS + '20271031T040000'), T('2027-10-31T04:00')); // et à l'heure d'hiver
});
test('agenda : journées entières, durées, événement sans fin ni titre', () => {
  const one = (...l) => plain(MM.parseIcs(ics(['UID:a', ...l]))[0]);
  const day = one('DTSTART;VALUE=DATE:20270107', 'DTEND;VALUE=DATE:20270108');
  assert.deepEqual([day.start, day.end, day.allDay, day.title], [T('2027-01-07T00:00'), T('2027-01-08T00:00'), true, '(sans titre)']);
  assert.equal(one('DTSTART;VALUE=DATE:20270107').end, T('2027-01-08T00:00'));
  assert.equal(one('DTSTART;VALUE=DATE:20270107', 'DURATION:P2D').end, T('2027-01-09T00:00'));
  assert.equal(one(PARIS + '20270107T100000', 'DURATION:PT1H30M').end, T('2027-01-07T11:30'));
  assert.equal(one(PARIS + '20270107T100000').end, T('2027-01-07T10:00'));
});
test('agenda : lignes coupées en deux et alarmes de l’événement', () => {
  const [e] = MM.parseIcs(ics(['UID:a', PARIS + '20270107T100000', 'BEGIN:VALARM', 'SUMMARY:Alarme', 'DURATION:PT5M', 'END:VALARM', 'SUMMARY:Visite du', '  garage', 'X-ESSAI;X="a:b":c']));
  assert.equal(e.title, 'Visite du garage');
  assert.equal(e.end, e.start);
});
test('agenda : un titre contenant un séparateur invisible (texte collé) est gardé', () => {
  assert.deepEqual(titles(ics(['UID:a', PARIS + '20270105T103000', 'SUMMARY:Dentiste\u2028contrôle'])), ['Dentiste\u2028contrôle'.replace(/\s+/g, ' ')]);
});
test('agenda : fichier tel que Proton l’écrit, avec la description du fuseau (elle a ses propres RRULE et DTSTART)', () => {
  const zone = ['BEGIN:VTIMEZONE', 'TZID:Europe/Paris', 'BEGIN:STANDARD', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'];
  const text = ics(
    ['UID:a@exemple', PARIS + '20270105T140000', 'DTEND;TZID=Europe/Paris:20270105T150000', 'SEQUENCE:0', 'STATUS:CONFIRMED', 'SUMMARY:Dentiste'],
    ['UID:y@exemple', PARIS + '20270107T180000', 'RRULE:FREQ=WEEKLY', 'STATUS:CONFIRMED', 'SUMMARY:Yoga'],
    ['UID:y@exemple', PARIS + '20270114T190000', 'SEQUENCE:1', 'RECURRENCE-ID;TZID=Europe/Paris:20270114T180000', 'STATUS:CONFIRMED', 'SUMMARY:Yoga'],
  ).replace('VERSION:2.0', ['VERSION:2.0', 'X-WR-TIMEZONE:Europe/Paris', 'REFRESH-INTERVAL;VALUE=DURATION:PT240M', ...zone].join('\r\n'));
  assert.deepEqual(plain(MM.parseIcs(text).map(e => [e.title, e.start])), [['Dentiste', T('2027-01-05T14:00')]]);
});
test('agenda : ce qui n’est pas un agenda complet est refusé, un agenda vide est accepté', () => {
  for (const bad of ['', null, '<html></html>', '{"Error":"x"}', ics(['UID:a', PARIS + '20270107T100000']).slice(0, -20)]) assert.equal(MM.parseIcs(bad), null);
  assert.deepEqual(plain(MM.parseIcs(ics())), []);
});
test('agenda : adresses acceptées', () => {
  assert.equal(MM.agendaUrl('  https://exemple.fr/a.ics?cle=1 \n'), 'https://exemple.fr/a.ics?cle=1');
  assert.equal(MM.agendaUrl('webcal://exemple.fr/a.ics'), 'https://exemple.fr/a.ics');
  for (const bad of ['', 'http://exemple.fr/a.ics', 'exemple.fr/a.ics', 'https://exemple.fr/a b', undefined]) assert.equal(MM.agendaUrl(bad), null);
});
test('agenda : la liste montre 30 jours, sans les événements terminés', () => {
  const now = T('2027-01-05T12:00');
  const e = (id, start, end, allDay = false) => ({ id, title: id, place: '', start: T(start), end: T(end), allDay });
  const all = [e('fini', '2027-01-05T10:00', '2027-01-05T11:00'), e('en cours', '2027-01-05T11:00', '2027-01-05T13:00'), e('salon', '2027-01-04T00:00', '2027-01-07T00:00', true),
    e('dernier', '2027-02-04T20:00', '2027-02-04T21:00'), e('trop loin', '2027-02-05T09:00', '2027-02-05T10:00')];
  const shown = MM.agendaItems(all, now);
  assert.deepEqual(plain(shown.map(x => x.id)), ['en cours', 'salon', 'dernier']);
  assert.equal(shown[1].at, T('2027-01-05T00:00'), 'commencé hier : rangé au début d’aujourd’hui');
  assert.deepEqual(plain(MM.agendaKeep('u', all, now).events.map(x => x.id)), ['en cours', 'salon', 'dernier', 'trop loin']);
});
test('agenda : horaires affichés', () => {
  const now = T('2027-01-05T12:00');
  const w = (start, end, allDay = false) => MM.eventWhen({ start: T(start), end: T(end), allDay }, now);
  assert.equal(w('2027-01-05T14:00', '2027-01-05T15:30'), '14:00 – 15:30');
  assert.equal(w('2027-01-05T22:00', '2027-01-06T00:00'), '22:00 – 00:00');
  assert.equal(w('2027-01-05T14:00', '2027-01-05T14:00'), '14:00');
  assert.equal(w('2027-01-07T00:00', '2027-01-08T00:00', true), 'Toute la journée');
  assert.equal(w('2027-01-07T00:00', '2027-01-10T00:00', true), "Jusqu'au sam. 9 janv.");
  assert.equal(w('2027-01-03T00:00', '2027-01-06T00:00', true), 'Toute la journée', 'dernier jour');
  assert.equal(w('2027-01-04T20:00', '2027-01-05T14:00'), "Jusqu'à 14:00");
  assert.equal(w('2027-01-05T20:00', '2027-01-07T10:00'), "20:00 jusqu'au jeu. 7 janv. 10:00");
});
test('agenda : données du téléphone illisibles ou d’une autre version ignorées', () => {
  for (const bad of [null, undefined, '', 'null', 'pas du json', '{"version":2,"url":"u","readAt":1,"events":[]}']) assert.equal(MM.agendaRead(bad), null);
  assert.equal(MM.agendaRead(JSON.stringify(MM.agendaKeep('u', [], 5))).readAt, 5);
});

test('agenda : un événement abîmé dans le téléphone est ignoré, les autres restent', () => {
  const good = { id: 'a', title: 'Dentiste', place: '', start: 10, end: 20, allDay: false };
  const o = MM.agendaRead(JSON.stringify({ version: 1, url: 'u', readAt: 5, events: [null, 3, {}, { ...good, start: null }, { ...good, title: 7 }, good] }));
  assert.deepEqual(plain(o.events), [good]);
});
test('agenda : un gros agenda ne recrée pas l’outil de calcul du fuseau à chaque date', () => {
  const real = ctx.Intl;
  let made = 0;
  ctx.Intl = { DateTimeFormat: function (...a) { made++; return new real.DateTimeFormat(...a); } };
  try { MM.parseIcs(ics(...Array.from({ length: 50 }, (_, i) => ['UID:' + i, 'DTSTART;TZID=Asia/Tokyo:20270105T100000']))); }
  finally { ctx.Intl = real; }
  assert.equal(made, 1);
});
test('agenda : réveillon et changement d’année', () => {
  const [e] = MM.parseIcs(ics(['UID:a', PARIS + '20261231T200000', 'DTEND;TZID=Europe/Paris:20270101T020000', 'SUMMARY:Réveillon']));
  assert.equal(MM.eventWhen(e, T('2026-12-30T10:00')), "20:00 jusqu'au ven. 1 janv. 02:00");
});
// ---------- Notifications de l'agenda ----------
const ev = (title, start, end, allDay = false) => ({ id: title, title, place: '', start: T(start), end: T(end), allDay });
// Notification prévue ce jour-là à 18h (undefined s'il n'y en a pas). MON : lundi 4 janvier 2027 à 10h, juste après une lecture.
const MON = T('2027-01-04T10:00');
const evening = (day, events, readAt = MON, now = MON) => plain(MM.agendaPlan(events, readAt, now)).find(n => n.at === T(day + 'T18:00'));

test('notification de la veille : les événements du lendemain, à 18h', () => {
  const n = evening('2027-01-04', [ev('Dentiste', '2027-01-05T10:30', '2027-01-05T11:15'), ev('Concert', '2027-01-05T20:00', '2027-01-05T22:00'), ev('Salon', '2027-01-06T00:00', '2027-01-07T00:00', true)]);
  assert.equal(n.title, 'Demain, mar. 5 : 2 événements');
  assert.deepEqual(n.lines, [['10:30', 'Dentiste'], ['20:00', 'Concert']]);
  assert.equal(n.foot, '');
  assert.equal(n.day, '2027-01-05');
  assert.equal(n.until, T('2027-01-05T00:00'), 'téléphone éteint à 18h : affichable jusqu’à minuit');
});
test('notification de la veille : journée entière, sur plusieurs jours, passé minuit', () => {
  const list = [ev('Stage', '2027-01-04T00:00', '2027-01-07T00:00', true), ev('Train de nuit', '2027-01-04T21:00', '2027-01-05T07:30'), ev('Salon', '2027-01-05T00:00', '2027-01-06T00:00', true)];
  const n = evening('2027-01-04', list);
  assert.deepEqual(n.lines, [['Journée', 'Stage'], ["Jusqu'à 07:30", 'Train de nuit'], ['Journée', 'Salon']]);
  assert.equal(n.day, '2027-01-05');
  assert.equal(evening('2027-01-05', list).title, 'Demain, mer. 6 : 1 événement', 'le stage dure encore');
  const wed = T('2027-01-06T10:00');
  assert.equal(evening('2027-01-06', list, wed, wed), undefined, 'le stage est fini');
});
test('notification de la veille : rien pour un lendemain vide, sauf si l’agenda n’a pas été relu depuis plus de 24 h', () => {
  assert.equal(evening('2027-01-04', []), undefined);
  const n = evening('2027-01-06', []);
  assert.equal(n.title, 'Demain, jeu. 7 : aucun événement connu');
  assert.equal(n.foot, 'Agenda lu lundi 4 à 10:00 : des ajouts récents peuvent manquer.');
});
test('notification du dimanche : un seul résumé, celui de la semaine, du lundi au dimanche', () => {
  const read = T('2027-01-10T15:00');
  const list = [ev('Stage', '2027-01-09T00:00', '2027-01-13T00:00', true), ev('Dentiste', '2027-01-12T10:30', '2027-01-12T11:15'), ev('Salon', '2027-01-14T00:00', '2027-01-15T00:00', true), ev('Voyage', '2027-01-16T00:00', '2027-01-19T00:00', true), ev('Fête', '2027-01-17T20:00', '2027-01-17T23:00'), ev('Trop tard', '2027-01-18T09:00', '2027-01-18T10:00')];
  const all = plain(MM.agendaPlan(list, read, read)).filter(n => n.at < T('2027-01-11T00:00'));
  assert.equal(all.length, 1);
  assert.equal(all[0].title, 'Ta semaine : 5 événements');
  assert.deepEqual(all[0].lines, [["Jusqu'au mar. 12", 'Stage'], ['mar. 12, 10:30', 'Dentiste'], ['jeu. 14', 'Salon (journée)'], ['sam. 16 au lun. 18', 'Voyage'], ['dim. 17, 20:00', 'Fête']]);
  assert.equal(all[0].day, '2027-01-11');
});
test('notification du dimanche : envoyée même si la semaine est vide', () => {
  const read = T('2027-01-10T15:00'), n = evening('2027-01-10', [], read, read);
  assert.equal(n.title, 'Ta semaine : aucun événement ponctuel');
  assert.deepEqual([n.lines, n.foot], [[], '']);
});
test('notifications de l’agenda : au plus 6 lignes, la dernière dit combien il en reste', () => {
  const many = k => Array.from({ length: k }, (_, i) => ev('E' + i, `2027-01-05T1${i}:00`, `2027-01-05T1${i}:30`));
  assert.equal(evening('2027-01-04', many(6)).lines.length, 6);
  const n = evening('2027-01-04', many(8));
  assert.equal(n.title, 'Demain, mar. 5 : 8 événements');
  assert.deepEqual([n.lines.length, n.lines[5]], [6, ['', '+ 3 autres']]);
});
test('notifications de l’agenda : 18h reste 18h au changement d’heure, et un soir passé n’est plus prévu', () => {
  const now = T('2027-03-27T19:00');
  const plan = plain(MM.agendaPlan([ev('Pique-nique', '2027-03-29T12:00', '2027-03-29T14:00')], now, now));
  assert.equal(plan[0].at, T('2027-03-28T18:00'));
  assert.equal(plan[0].title, 'Ta semaine : 1 événement');
});
test('lecture en arrière-plan : garde les événements et prépare les notifications', () => {
  const raw = JSON.stringify(MM.agendaKeep('https://a.fr/x', [], 5));
  const file = ics(['UID:a', PARIS + '20270105T103000', 'SUMMARY:Dentiste']);
  const o = JSON.parse(MM.agendaBackground(raw, file, MON)), kept = plain(MM.agendaRead(o.store));
  assert.deepEqual([kept.url, kept.readAt, kept.events.map(e => e.title)], ['https://a.fr/x', MON, ['Dentiste']]);
  assert.equal(o.plan[0].title, 'Demain, mar. 5 : 1 événement');
  assert.equal(MM.agendaBackground(raw, '<html>erreur</html>', MON), null, 'une page d’erreur n’efface rien');
  assert.equal(MM.agendaBackground('null', file, MON), null, 'agenda retiré');
});
test('Capacitor n’écrit rien dans le journal d’Android (le lien de l’agenda y serait en clair)', () => {
  const config = JSON.parse(readFileSync(new URL('../capacitor.config.json', import.meta.url), 'utf8'));
  assert.equal(config.loggingBehavior, 'none');
  assert.ok(!(config.android && config.android.loggingBehavior), 'ce réglage passerait avant');
});

console.log(`\n${n} tests réussis`);
