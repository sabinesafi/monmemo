// Tests de la logique de MonMémo (récurrences, rappels, récap). Lancer : npm test
import { readFileSync } from 'node:fs';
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
  assert.equal(MM.parseBackup(ok).tasks.length, 1);
  assert.equal(MM.parseBackup('\uFEFF' + ok).tasks.length, 1);
});
test('import : fichiers invalides refusés', () => {
  assert.equal(MM.parseBackup('pas du json'), null);
  assert.equal(MM.parseBackup('{}'), null);
  assert.equal(MM.parseBackup('null'), null);
  assert.equal(MM.parseBackup(JSON.stringify({ tasks: [{ id: 1, title: 'x', rem: [] }] })), null);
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
console.log(`\n${n} tests réussis`);
