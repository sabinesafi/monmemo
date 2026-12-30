// MonMémo — interface, stockage, synchronisation des rappels.
{
const VERSION = '1.0.0';
const MM = window.MM;
const LN = window.capacitorLocalNotifications && window.capacitorLocalNotifications.LocalNotifications;
const App = window.capacitorApp && window.capacitorApp.App;
const Pref = window.capacitorPreferences && window.capacitorPreferences.Preferences;
const FS = window.capacitorFilesystemPluginCapacitor && window.capacitorFilesystemPluginCapacitor.Filesystem;
const Share = window.capacitorShare && window.capacitorShare.Share;
const Http = window.capacitorExports && window.capacitorExports.CapacitorHttp; // lecture de l'agenda, sans les limites d'une page web
// Module Android de l'appli (plugins/agenda) : lit l'agenda sans ouvrir l'appli et affiche les notifications de 18h.
const Background = window.capacitorExports && window.capacitorExports.registerPlugin && window.capacitorExports.registerPlugin('AgendaBackground');
const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const KEY = 'monmemo';
const KEY_BAD = 'monmemo-illisible'; // copie des données illisibles, gardée à part
const KEY_PREV = 'monmemo-avant-migration'; // copie des données telles qu'avant la dernière migration
const KEY_JOURNAL = 'monmemo-journal'; // journal des actions, à part des tâches (voir MM.journalEntry)
const KEY_JOURNAL_BAD = 'monmemo-journal-illisible';
const KEY_INSTALL = 'monmemo-installation'; // version installée lors du dernier retour des notifications (voir restoreShade)
const KEY_AGENDA = 'monmemo-agenda'; // lien et événements de l'agenda, jamais mis dans les sauvegardes (le lien donne accès à l'agenda)
const INSTALL = window.MM_INSTALL || null; // change à chaque « npm run android:sync » (scripts/copy-libs.mjs)
const CHANNEL = 'rappels';
const CHANNEL_BACK = 'rappels-remis';

const now = () => Date.now();
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const { WD, iso, hm, at, mid, D } = MM;
const fdate = t => new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }).format(t);
const dayLabel = t => { const k = Math.round((mid(t) - mid(now())) / D); return k === 0 ? "Aujourd'hui" : k === 1 ? 'Demain' : k === -1 ? 'Hier' : fdate(t); };
const when = t => dayLabel(t) + ' ' + hm(t);
// « d'aujourd'hui 16:00 », « de demain 9:00 », « du lun. 22 déc. 16:00 ».
const dayWord = t => { const l = dayLabel(t); return (l === "Aujourd'hui" ? "d'aujourd'hui" : l === 'Demain' ? 'de demain' : l === 'Hier' ? "d'hier" : 'du ' + l) + ' ' + hm(t); };

let data = { version: MM.FORMAT_VERSION, lists: [{ id: 'ma-liste', name: 'Ma liste' }], tasks: [], nmap: {} };
let draft = null, undoSnap = null, toastTimer = null;
let journal = [], journalBlocked = false, undoOf = null; // undoOf : ligne du journal de l'action que « Annuler » défait
const st = { view: 'home', menu: false, dlg: null, toast: null, notifOff: false, exactOff: false, isBg: false, resumedAt: 0, startedAt: Date.now(), loadFailed: false, loadNewer: false, syncFailed: false, channelFailed: false, backupWarned: false, armed: null };
const byId = id => data.tasks.find(t => t.id === id);

// ---------- Stockage ----------
// Si les données n'ont pas pu être lues, l'appli n'écrit plus rien et ne touche pas aux
// rappels (st.loadFailed), jusqu'à un import de sauvegarde : rien n'est perdu.
// Même chose si elles viennent d'une version plus récente de l'appli (st.loadNewer).
// Des données d'un ancien format sont mises au format actuel (MM.migrate) ; une copie
// de l'original est gardée à part avant qu'elles soient réécrites.
async function load() {
  let raw;
  try { raw = Pref ? (await Pref.get({ key: KEY })).value : localStorage.getItem(KEY); }
  catch (e) { console.error('Lecture impossible', e); st.loadFailed = true; }
  if (!st.loadFailed) {
    const r = MM.readStored(raw);
    if (r.state === 'ok') {
      if (r.from < MM.FORMAT_VERSION) await keepCopy(KEY_PREV, raw);
      data = Object.assign(data, r.data);
    }
    if (r.state === 'newer') { st.loadFailed = true; st.loadNewer = true; }
    if (r.state === 'bad') { st.loadFailed = true; await keepCopy(KEY_BAD, raw); }
  }
  data.nmap = data.nmap || {};
  await loadJournal();
  await loadAgenda();
}
// ---------- Journal des actions ----------
// Le journal n'est qu'un outil d'analyse : s'il ne peut être lu ou écrit, l'appli continue
// sans rien dire. Écrit par une version plus récente de l'appli : il n'est plus touché.
async function loadJournal() {
  let raw;
  try { raw = Pref ? (await Pref.get({ key: KEY_JOURNAL })).value : localStorage.getItem(KEY_JOURNAL); }
  catch (e) { console.error('Journal illisible', e); journalBlocked = true; return; }
  const r = MM.journalRead(raw);
  journal = r.entries;
  if (r.state === 'newer') journalBlocked = true;
  if (r.state === 'bad') await keepCopy(KEY_JOURNAL_BAD, raw);
}
// Enregistre une ligne préparée par MM.journalEntry (avant la modification de la tâche).
function logAction(e) {
  if (journalBlocked) return journalChain;
  journal = MM.journalAdd(journal, e, now());
  return saveJournal();
}
// Les écritures du journal passent l'une après l'autre (comme backupChain) : une écriture
// plus ancienne ne peut pas arriver après une plus récente et l'écraser.
let journalChain = Promise.resolve();
function saveJournal() {
  const raw = MM.journalStored(journal);
  journalChain = journalChain.then(async () => {
    if (Pref) await Pref.set({ key: KEY_JOURNAL, value: raw }); else localStorage.setItem(KEY_JOURNAL, raw);
  }).catch(err => console.error('Journal non enregistré', err));
  return journalChain;
}
const entry = (a, t, src, which) => MM.journalEntry(a, t, src, now(), which);

async function keepCopy(key, raw) {
  try { if (Pref) await Pref.set({ key, value: raw }); else localStorage.setItem(key, raw); }
  catch (e) { console.error('Copie impossible', e); }
}
async function persist() {
  if (st.loadFailed) { toast("Non enregistré : tes tâches n'ont pas pu être lues au démarrage."); return; }
  data.version = MM.FORMAT_VERSION;
  const raw = JSON.stringify(data);
  try { if (Pref) await Pref.set({ key: KEY, value: raw }); else localStorage.setItem(KEY, raw); }
  catch (e) { toast("Impossible d'enregistrer : " + e.message); return; }
  autoBackup();
}

// ---------- Copie automatique dans le téléphone (Documents/MonMemo) ----------
// Après chaque enregistrement réussi, la copie du jour est réécrite, puis les copies au-delà
// des MM.AUTO_KEEP plus récentes sont supprimées. Ces fichiers restent si l'appli est
// désinstallée, et se relisent avec « Importer une sauvegarde ». Un échec est signalé
// une fois par lancement de l'appli, au lieu de se taire.
let backupChain = Promise.resolve();
function autoBackup() {
  if (!FS || !native) return backupChain;
  const t = now(), json = JSON.stringify(MM.backupObject(data, t, journal), null, 1);
  backupChain = backupChain.then(() => writeAutoBackup(t, json)).catch(e => {
    console.error('copie automatique', e);
    if (!st.backupWarned) { st.backupWarned = true; toast("La copie automatique n'a pas pu être faite. Tes tâches sont bien enregistrées dans l'appli."); }
  });
  return backupChain;
}
// Écrit la copie du jour. Si le fichier est refusé (créé par une installation précédente
// de l'appli), essaie le numéro suivant. Les copies anciennes que l'appli n'a pas le droit
// de supprimer (même cause) sont laissées en place, sans erreur.
async function writeAutoBackup(t, json) {
  const dir = MM.AUTO_DIR;
  let err;
  for (let n = 1; n <= 5; n++) {
    try {
      await FS.writeFile({ path: dir + '/' + MM.autoBackupName(t, n), data: json, directory: 'DOCUMENTS', encoding: 'utf8', recursive: true });
      err = null; break;
    } catch (e) { err = e; }
  }
  if (err) throw err;
  let names = [];
  try { names = (await FS.readdir({ path: dir, directory: 'DOCUMENTS' })).files.map(f => typeof f === 'string' ? f : f.name); }
  catch (e) { console.error('liste des copies', e); return; }
  for (const old of MM.autoBackupsToDelete(names)) {
    try { await FS.deleteFile({ path: dir + '/' + old, directory: 'DOCUMENTS' }); }
    catch (e) { console.error('copie non supprimée', old, e); }
  }
}
// ---------- Agenda : événements ponctuels, en lecture seule ----------
// Les événements viennent d'un lien de partage (menu ⋮ › « Agenda Proton »). Si une lecture échoue, ceux de la
// dernière lecture réussie restent affichés. Ni le lien ni les événements ne sont dans les sauvegardes ou le journal.
let agenda = null, agendaFailed = false, agendaReading = null; // agendaReading : adresse en cours de lecture
async function loadAgenda() {
  try { agenda = MM.agendaRead(Pref ? (await Pref.get({ key: KEY_AGENDA })).value : localStorage.getItem(KEY_AGENDA)); }
  catch (e) { console.error('Agenda illisible', e); }
}
// Confie au module Android les notifications des prochains soirs, et la relecture régulière de l'agenda.
async function planAgenda() {
  if (!native || !Background) return;
  try {
    if (agenda) await Background.plan({ plan: JSON.stringify(MM.agendaPlan(agenda.events, agenda.readAt, now())) });
    else await Background.clear();
  } catch (e) { console.error('Notifications de l\'agenda', e && e.code); toast("Les notifications de l'agenda n'ont pas pu être préparées."); }
}
async function saveAgenda() {
  const raw = JSON.stringify(agenda); // « null » quand l'agenda est retiré
  if (Pref) await Pref.set({ key: KEY_AGENDA, value: raw }); else localStorage.setItem(KEY_AGENDA, raw);
}
// Lit l'agenda à cette adresse et le garde. Renvoie null si tout va bien, sinon la raison de l'échec.
// again : c'est déjà la 2e lecture (voir readAgendaAgain).
// wanted : redemandé après la lecture ; s'il répond non (fenêtre fermée), le résultat est abandonné.
async function readAgenda(url, wanted = () => true, again = false) {
  if (agendaReading) return 'Une lecture est déjà en cours.';
  agendaReading = url;
  const before = agenda;
  let events = null, why = "MonMémo n'a pas pu joindre l'agenda. Vérifie la connexion à Internet.";
  try {
    const r = await Http.get({ url, responseType: 'text', connectTimeout: 20000, readTimeout: 20000 });
    if (r.status === 200) {
      events = MM.parseIcs(r.data);
      why = 'Ce lien ne donne pas un agenda. Vérifie que tu as copié le lien en entier.';
    } else why = `Le lien ne fonctionne pas (réponse ${r.status}). Il a peut-être été supprimé dans Proton.`;
  } catch (e) { console.error('Agenda non lu', e && e.code); } // sans le message, qui peut contenir le lien
  agendaReading = null;
  if (before && !agenda) return "L'agenda a été retiré."; // pendant la lecture
  if (!wanted()) return null;
  agendaFailed = !events;
  if (!events) return why;
  agenda = MM.agendaKeep(url, events, now());
  try { await saveAgenda(); }
  catch (e) { console.error('Agenda non enregistré', e); return "L'agenda a été lu, mais n'a pas pu être enregistré dans le téléphone."; }
  await planAgenda();
  if (!again) { clearTimeout(againTimer); againTimer = setTimeout(() => readAgendaAgain(url), AGENDA_AGAIN); }
  return null;
}
// Une 2e lecture, sans rien dire : le lien de Proton peut d'abord donner une copie ancienne de l'agenda, et ne la
// refaire qu'après cette lecture (constaté le 30/12 : des événements ajoutés récemment n'arrivaient qu'à la 2e).
const AGENDA_AGAIN = 20000; // ms
let againTimer = null;
async function readAgendaAgain(url) {
  const same = () => !!agenda && agenda.url === url; // ni retiré, ni remplacé par un autre lien
  if (!same() || agendaReading) return;
  await readAgenda(url, same, true);
  if (st.view === 'home') drawView(); // sans toucher à une fenêtre ouverte, où elle est peut-être en train d'écrire
}
// Relit l'agenda quand l'appli s'ouvre ou revient à l'écran. Un échec ne dérange pas : voir agendaBanner.
async function refreshAgenda() {
  if (!agenda || agendaReading) return;
  await loadAgenda(); // le module Android a pu le relire entre-temps
  if (agenda && now() - agenda.readAt >= MM.AGENDA_FRESH) await readAgenda(agenda.url);
  if (st.view === 'home') render();
}
// Demandée depuis la fenêtre « Agenda Proton » (dlg) ou le bandeau : le résultat est toujours dit.
async function askAgenda(url, dlg) {
  if (dlg) { dlg.err = ''; dlg.busy = true; paint(); }
  // Fermer la fenêtre pendant la lecture d'un nouveau lien y renonce ; une simple relecture, elle, continue.
  const linking = dlg && dlg.mode === 'link', wanted = () => !linking || st.dlg === dlg;
  const err = await readAgenda(url, wanted);
  if (!wanted()) return;
  if (dlg) { dlg.busy = false; dlg.err = err || ''; if (!err) dlg.mode = 'view'; }
  if (!err) toast('Agenda lu.'); else if (!dlg || st.dlg !== dlg) toast(err);
  if (st.view === 'home') render(); else paint();
}
const agendaBanner = () => agenda && agendaFailed && now() - agenda.readAt > MM.AGENDA_OLD
  ? `<div class="banner"><span><b>Ton agenda n'est plus à jour.</b> Dernière lecture : ${esc(lowerFirst(when(agenda.readAt)))}. Des événements récents peuvent manquer.</span><button class="btn" data-act="agenda-retry">Relire</button></div>` : '';
// Fenêtre « Agenda Proton ». mode : 'view' (agenda en place), 'link' (coller un lien), 'remove' (confirmation).
function agendaHtml(g) {
  const err = g.err ? `<p class="err" role="alert">${esc(g.err)}</p>` : '', off = g.busy ? ' disabled' : '';
  const box = (title, c) => `<div class="veil mid" data-act="veil"><div class="dlgc" role="dialog" aria-modal="true"><h3>${title}</h3>${c}</div></div>`;
  if (g.mode === 'remove') return box("Retirer l'agenda ?", `<p>Ses événements quitteront la liste. Rien ne change dans Proton. Pour le remettre, il faudra coller de nouveau le lien.</p>
    <div class="col"><button class="btn pri" data-act="agenda-remove-ok">Retirer</button><button class="btn" data-act="close">Annuler</button></div>`);
  if (g.mode === 'link') return box('Agenda Proton', `<p>Colle ici le lien de partage de ton agenda. Les événements récurrents ne seront pas affichés.</p>
    <input id="aUrl" type="url" autocomplete="off" aria-label="Lien de l'agenda" placeholder="https://…" value="${esc(g.url)}">${err}
    <div class="col"><button class="btn pri" data-act="agenda-save"${off}>${g.busy ? 'Lecture…' : 'Enregistrer'}</button><button class="btn" data-act="close">Annuler</button></div>`);
  // Le lien complet n'est pas montré : il suffit à lire tout l'agenda.
  return box('Agenda Proton', `<p>${agendaFailed ? 'Dernière lecture réussie : ' : '✓ Lu '}${esc(lowerFirst(when(agenda.readAt)))}</p><p class="alink">${esc(agenda.url.split('/').slice(0, 3).join('/'))}/…</p>${err}
    <div class="col"><button class="btn pri" data-act="agenda-read"${off}>${g.busy ? 'Lecture…' : 'Relire maintenant'}</button><button class="btn" data-act="agenda-link"${off}>Changer le lien</button><button class="btn" data-act="agenda-remove"${off}>Retirer l'agenda</button><button class="btn" data-act="close">Fermer</button></div>`);
}
function commit() { data.tasks.forEach(t => MM.norm(t, now())); persist(); scheduleSync(); render(); }

// ---------- Rappels : réconciliation avec ce qui est programmé dans le téléphone ----------
const SHADE_RECHECK = 5000; // ms
let syncChain = Promise.resolve();
let reprogramAll = false; // au lancement, voir doSync
// Si la mise à jour des rappels échoue, un bandeau le dit (st.syncFailed) au lieu de se taire.
function scheduleSync() {
  syncChain = syncChain.then(doSync)
    .then(() => { if (st.syncFailed) { st.syncFailed = false; render(); } })
    .catch(e => { console.error('sync', e); st.syncFailed = true; render(); });
  return syncChain;
}
async function retrySync() {
  if (st.channelFailed) await createChannel();
  await scheduleSync();
  render();
}
async function doSync() {
  if (!LN || st.loadFailed) return;
  const t0 = now();
  data.tasks.forEach(t => MM.norm(t, t0));
  const want = MM.desiredNotifications(data.tasks, t0);
  const pend = (await LN.getPending()).notifications || [];
  const plan = MM.syncPlan(want, pend, t0);
  // Après un arrêt forcé, Android a oublié les rappels à venir mais getPending les annonce toujours.
  if (reprogramAll) plan.add = want;
  if (plan.cancel.length) await LN.cancel({ notifications: plan.cancel.map(id => ({ id })) });
  if (plan.add.length) {
    const r = await LN.schedule({ notifications: plan.add.map(w => MM.toNative(w, CHANNEL)) });
    if (r && r.warning) { st.exactOff = true; render(); }
  }
  reprogramAll = false;
  for (const w of want) if (w.taskId) data.nmap[w.id] = w.taskId;
  try {
    const del = (await LN.getDeliveredNotifications()).notifications || [];
    const rm = MM.deliveredToRemove(del, data.tasks, data.nmap, t0);
    if (rm.length) await LN.removeDeliveredNotificationsById({ ids: rm });
    const back = await restoreShade(del.filter(n => !rm.includes(n.id)), t0);
    const keep = new Set([...want, ...del, ...back].map(n => n.id));
    for (const k of Object.keys(data.nmap)) if (!keep.has(Number(k))) delete data.nmap[k];
  } catch (e) { console.warn('delivered', e); }
  await persist();
}

// Remet dans le volet les notifications effacées par Android (MM.restorePlan). Renvoie celles remises.
async function restoreShade(delivered, t0) {
  const updated = !!INSTALL && !!Pref && (await Pref.get({ key: KEY_INSTALL })).value !== INSTALL;
  const arrived = (await LN.getAll({ state: 'TRIGGERED' })).notifications || [];
  const { show, forget } = MM.restorePlan(data.tasks, arrived, delivered, data.nmap, t0, updated);
  if (forget.length) await LN.removeDeliveredNotificationsById({ ids: forget });
  // Heure passée : le téléphone affiche la notification tout de suite. isExactNotification : ne pas demander
  // l'autorisation des alarmes exactes, inutile ici.
  if (show.length) await LN.schedule({ notifications: show.map(w => ({ ...MM.toNative(w, CHANNEL_BACK), isExactNotification: false })) });
  for (const w of show) data.nmap[w.id] = w.taskId;
  if (updated) await Pref.set({ key: KEY_INSTALL, value: INSTALL });
  return show;
}

async function checkPerms(ask) {
  if (!LN) return;
  try {
    let p = await LN.checkPermissions();
    if (ask && p.display !== 'granted' && p.display !== 'denied') p = await LN.requestPermissions();
    st.notifOff = p.display !== 'granted';
  } catch (e) { console.warn('permissions', e); }
  // Réglage absent avant Android 12 : l'échec est normal, sans conséquence.
  try { const x = await LN.checkExactNotificationSetting(); st.exactOff = x.exact_alarm !== 'granted'; } catch (e) { /* ignore */ }
  render();
}

// Canal « Rappels » (bandeau, sans son) et boutons Fait / +1h / Demain.
// Sans eux les rappels risquent de ne pas s'afficher comme prévu : bandeau si échec.
async function createChannel() {
  try {
    await LN.createChannel({ id: CHANNEL, name: 'Rappels', description: 'Rappels de MonMémo, en bandeau et sans son', importance: 4, sound: 'silence.wav', vibration: false, visibility: 1 });
    // Notifications remises après une mise à jour : sans bandeau (importance 3), pour ne pas en voir défiler une par tâche.
    await LN.createChannel({ id: CHANNEL_BACK, name: 'Rappels remis après une mise à jour', description: 'Rappels en attente remis dans le volet, sans bandeau ni son', importance: 3, sound: 'silence.wav', vibration: false, visibility: 1 });
    await LN.registerActionTypes({ types: [{ id: 'rappel', actions: [{ id: 'fait', title: 'Fait' }, { id: 'plus1h', title: '+1h' }, { id: 'demain', title: 'Demain' }] }] });
    st.channelFailed = false;
  } catch (e) { console.error('setup', e); st.channelFailed = true; }
}
async function setupNative() {
  if (!LN) return;
  await createChannel();
  LN.addListener('localNotificationActionPerformed', a => {
    const ex = (a.notification && a.notification.extra) || {};
    if (ex.k === 'recap') { logAction({ at: now(), a: 'ouvrir-recap', src: 'notification', n: ex.n }); st.view = 'home'; st.dlg = null; render(); return; }
    const t = byId(ex.taskId);
    if (!t) { render(); return; }
    if (a.actionId === 'tap') { logAction(entry('ouvrir', t, 'notification', ex.at)); openTask(t); return; }
    if (a.actionId === 'fait') doDone(t, 'notification', ex.at);
    else if (a.actionId === 'plus1h') doPostpone(t, 'h', null, ex.at, 'notification');
    else if (a.actionId === 'demain') doPostpone(t, 'd', null, ex.at, 'notification');
    else return;
    const fromOutside = st.isBg || now() - st.resumedAt < 3000 || now() - st.startedAt < 5000;
    if (fromOutside && App) setTimeout(() => App.minimizeApp().catch(() => {}), 1200);
  });
  // Notification de l'agenda touchée : la liste s'ouvre au jour concerné (choix de Sabine).
  if (native && Background) Background.addListener('openDay', async ({ day }) => {
    await loadAgenda();
    st.view = 'home'; st.dlg = null; st.menu = false; render();
    const el = document.getElementById('jour-' + day);
    if (el && el.scrollIntoView) el.scrollIntoView(); else scrollTo(0, 0);
  });
  if (App) {
    App.addListener('pause', () => { st.isBg = true; });
    App.addListener('resume', () => { st.isBg = false; st.resumedAt = now(); render(); scheduleSync(); checkPerms(false); refreshAgenda(); });
    App.addListener('backButton', () => {
      if (st.dlg) { st.dlg = null; return paint(); }
      if (st.menu) { st.menu = false; return paint(); }
      if (st.armed) { st.armed = null; return render(); }
      if (st.view !== 'home') { st.view = 'home'; return render(); }
      App.minimizeApp().catch(() => {});
    });
  }
}

// ---------- Actions ----------
function snap(e) { undoSnap = JSON.stringify(data.tasks); undoOf = e || null; }
// src : d'où vient l'action, pour le journal (voir MM.journalEntry).
function doDone(t, src, which) {
  const e = entry('fait', t, src, which);
  logAction(e);
  snap(e);
  const nx = MM.markDone(t, now());
  toast(t.rec ? 'Fait pour cette fois. Prochain rappel : ' + when(nx).toLowerCase() : 'Fait : ' + t.title, true);
  commit();
}
const POSTPONE_ACTION = { h: 'plus1h', d: 'demain', c: 'reporter' };
function doPostpone(t, mode, custom, which, src) {
  const e = entry(POSTPONE_ACTION[mode], t, src, which);
  snap(e);
  const v = MM.postpone(t, mode, custom, which, now());
  if (v) e.to = v;
  logAction(e);
  if (v) toast('Reporté à ' + when(v).toLowerCase(), true);
  commit();
}
// Supprime sans confirmation : « Annuler » reste proposé 5 secondes.
function doDelete(id, src) {
  const t = byId(id), e = t && entry('supprimer', t, src);
  if (e) logAction(e);
  snap(e); st.armed = null; data.tasks = data.tasks.filter(x => x.id !== id); toast(t ? 'Supprimée : ' + MM.shortTitle(t.title) : 'Tâche supprimée.', true); commit();
}
// Tâche répétée : supprime seulement l'occurrence en cours, la série continue.
function doSkip(t, src) {
  const e = entry('sauter', t, src);
  e.occ = t.next;
  snap(e);
  const nx = MM.skipOccurrence(t, now());
  if (nx) e.to = nx;
  logAction(e);
  st.armed = null;
  toast('Occurrence supprimée. Prochain rappel : ' + (nx ? when(nx).toLowerCase() : '—'), true);
  commit();
}
// « Supprimer » : une tâche répétée demande s'il s'agit de cette occurrence ou de toute la série.
// Sinon, pas de confirmation (choix de Sabine) : retour à la liste, avec « Annuler ».
function askDelete(t, src) {
  if (t.rec) { st.armed = null; st.dlg = { k: 'del-rec', id: t.id, src }; return render(); }
  st.view = 'home';
  return doDelete(t.id, src);
}
function openTask(t) { draft = toDraft(t); st.view = 'edit'; st.dlg = null; st.menu = false; render(); }

// ---------- Écrans ----------
function homeHtml() {
  const t0 = now(), open = data.tasks.filter(t => !t.done);
  // L'appli ne crée plus de tâche sans rappel. S'il en vient une d'une ancienne sauvegarde, elle est
  // montrée à la fin de « En attente », sans heure ni boutons de report, pour ne jamais être invisible.
  const over = open.filter(t => MM.status(t, t0) === 'over').sort((a, b) => MM.overAt(a, t0) - MM.overAt(b, t0))
    .concat(open.filter(t => MM.status(t, t0) === 'none'));
  const up = open.filter(t => MM.status(t, t0) === 'up').sort((a, b) => MM.nextAt(a, t0) - MM.nextAt(b, t0));
  const row = (t, k) => {
    const time = k === 'over' ? MM.overAt(t, t0) : k === 'up' ? MM.nextAt(t, t0) : null;
    const armed = st.armed === t.id;
    const note = MM.noteLine(t.note);
    // Tâche en attente : boutons pour la reporter sans l'ouvrir (« Demain » : même heure que le rappel manqué).
    const post = k === 'over' ? `<div class="rp"><button class="btn mini" data-act="row-post" data-v="h" data-id="${t.id}">+1h</button><button class="btn mini" data-act="row-post" data-v="d" data-id="${t.id}">Demain</button><button class="btn mini" data-act="row-post-c" data-id="${t.id}">Autre…</button></div>` : '';
    // La ligne (div.row) est posée sur un fond « ✓ Fait » (li.sw), découvert quand on la balaie vers la droite.
    return `<li class="sw" data-lp="${t.id}"><div class="row ${k}${armed ? ' armed' : ''}"><button class="ck" data-act="check" data-id="${t.id}" aria-label="Marquer comme faite : ${esc(t.title)}"><span></span></button><button class="rb" data-act="open" data-id="${t.id}"><span class="tt">${esc(t.title)}</span><span class="mt">${time ? `<span class="tm">${k === 'up' ? hm(time) : when(time)}</span>` : ''}${t.rec ? `<span>↻ ${esc(MM.recLabel(t.rec))}</span>` : ''}${!t.rec && t.rem.length > 1 ? `<span>${t.rem.length} rappels</span>` : ''}</span>${note ? `<span class="nt">${esc(note)}</span>` : ''}</button>${armed ? `<button class="btn rowdel" data-act="row-del" data-id="${t.id}">Supprimer</button>` : ''}${post}</div></li>`;
  };
  // Événement de l'agenda : une icône de calendrier à la place du rond, ni geste ni bouton (choix de Sabine, 30/12).
  const eventRow = e => `<li class="row"><span class="ck evi" role="img" aria-label="Événement">${icon('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>')}</span><div class="rb"><span class="tt">${esc(e.title)}</span><span class="mt"><span class="tm">${esc(MM.eventWhen(e, t0))}</span></span>${e.place ? `<span class="nt">${esc(e.place)}</span>` : ''}</div></li>`;
  const items = up.map(t => ({ at: MM.nextAt(t, t0), html: row(t, 'up') }))
    .concat((agenda ? MM.agendaItems(agenda.events, t0) : []).map(e => ({ at: e.at, html: eventRow(e) })))
    .sort((a, b) => a.at - b.at);
  let days = '', last = '';
  // Un bandeau par jour, qui reste en haut de l'écran tant qu'on fait défiler ce jour-là (choix de Sabine, 30/12).
  for (const x of items) {
    const [l, d] = MM.dayHeading(x.at, t0);
    // Chaque jour dans son propre bloc : son bandeau quitte le haut de l'écran quand le jour suivant arrive.
    if (l + d !== last) { days += `${last ? '</ul></section>' : ''}<section id="jour-${iso(x.at)}"><h3 class="day"><b>${l}</b> ${d}</h3><ul>`; last = l + d; }
    days += x.html;
  }
  if (last) days += '</ul></section>';
  const head = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(t0);
  const banners = (st.syncFailed || st.channelFailed ? `<div class="banner"><span><b>Les rappels n'ont pas pu être mis à jour.</b> Certains risquent de ne pas arriver.</span><button class="btn" data-act="retry-sync">Réessayer</button></div>` : '')
    + (st.loadNewer ? `<div class="banner"><span><b>Tes tâches ont été enregistrées par une version plus récente de MonMémo.</b> Cette version ne sait pas les lire : rien n'a été effacé et tes rappels restent programmés. Réinstalle la version la plus récente, ou préviens Claude.</span></div>` : '')
    + (st.loadFailed && !st.loadNewer ? `<div class="banner"><span><b>Tes tâches n'ont pas pu être lues.</b> Rien n'a été effacé et tes rappels restent programmés. Ferme complètement l'appli et rouvre-la. Si ce message revient, importe ta dernière sauvegarde (menu ⋮).</span></div>` : '')
    + (st.notifOff ? `<div class="banner"><span><b>Notifications désactivées.</b> Tu ne recevras pas tes rappels. Active-les dans Paramètres › Applications › MonMémo › Notifications.</span><button class="btn" data-act="perm-notif">Autoriser</button></div>` : '')
    + (st.exactOff ? `<div class="banner"><span><b>Alarmes exactes désactivées.</b> Tes rappels risquent d'arriver en retard.</span><button class="btn" data-act="perm-exact">Ouvrir le réglage</button></div>` : '')
    + agendaBanner();
  const body = open.length || items.length ? `<h2 class="sh late">En attente <span class="n">${over.length}</span></h2>${over.length ? `<ul>${over.map(t => row(t, MM.status(t, t0))).join('')}</ul>` : '<p class="empty">Rien en attente.</p>'}
  <h2 class="sh">À venir <span class="n">${items.length}</span></h2>${days || '<p class="empty">Aucun rappel à venir.</p>'}`
    : `<div class="hello"><b>Rien à faire pour l'instant</b>Ajoute ta première tâche avec le bouton +.</div>`;
  return `<header class="top"><div><h1>MonMémo</h1><p class="sub">${head[0].toUpperCase() + head.slice(1)}</p></div><button class="icon" data-act="menu" aria-label="Menu">⋮</button></header>
  ${banners}${body}<button class="fab" data-act="new" aria-label="Nouvelle tâche">+</button>`;
}

function doneHtml() {
  const d = data.tasks.filter(t => t.done).sort((a, b) => b.doneAt - a.doneAt);
  return `<div class="bar"><button class="icon" data-act="home" aria-label="Retour">←</button><h2>Faites</h2></div>${d.length ? `<ul>${d.map(t => `<li class="row dn"><span class="ck"><span style="background:var(--mu)"></span></span><div class="rb"><span class="tt">${esc(t.title)}</span><span class="mt">Faite ${when(t.doneAt).toLowerCase()}</span></div><button class="btn" data-act="reopen" data-id="${t.id}">Rouvrir</button></li>`).join('')}</ul>` : '<p class="empty" style="margin-top:16px">Aucune tâche faite.</p>'}<p class="ver">MonMémo ${VERSION}</p>`;
}

function toDraft(t) {
  const r = t && t.rec, n = new Date(now());
  const d = {
    id: t ? t.id : null, title: t ? t.title : '', note: t ? t.note || '' : '', noteOpen: false, err: 0,
    mode: r ? 'rec' : 'rem',
    rems: r ? [] : t && t.rem.length ? t.rem.map(x => ({ id: x.id, date: iso(x.at), time: hm(x.at) })) : [newRem()],
    rec: { type: 'weekly', wd: n.getDay(), n: 2, day: n.getDate(), nth: 1, time: '', ...r },
  };
  // Tâche répétée existante : le jour et l'heure du prochain rappel. touched : une heure a été choisie.
  d.occ = r && !t.done ? { id: 'occ', date: iso(t.next), time: hm(t.next), from: t.next, touched: false } : null;
  d.shown = {}; // résultats déjà affichés (resultHtml)
  d.open = d.rems.length ? d.rems[0].id : null; // le rappel déplié (les autres sont résumés en une ligne)
  return d;
}
// Un nouveau rappel : demain 9h.
function newRem() { return { id: uid(), ...MM.defaultRem(now()) }; }
// Ajoute un rappel et le déplie (les autres se replient).
function addRem() { const x = newRem(); draft.rems.push(x); draft.open = x.id; }
const remOf = id => id === 'occ' ? draft.occ : draft.rems.find(r => r.id === id);
// Que change l'écran à la répétition d'une tâche déjà répétée ? 'rule' : la fréquence (toujours toute la série) ;
// 'occ' : le jour ou l'heure du prochain rappel (à demander) ; null : rien. from : le rappel à l'ouverture de l'écran.
function recChange(t) {
  const o = draft.occ;
  if (!MM.sameRule(t.rec, draft.rec)) return 'rule';
  return o.date !== iso(o.from) || o.time !== hm(o.from) ? 'occ' : null;
}
// Heure d'une série dont on change la fréquence : celle choisie à l'écran, sinon celle de la série
// (pas celle d'un report en cours).
const seriesTime = t => draft.occ.touched ? draft.occ.time : t.rec.time || MM.DEFAULT_TIME;
function harvest() {
  if (st.view !== 'edit') return;
  const g = id => document.getElementById(id), d = draft, r = d.rec;
  if (g('fTitle')) d.title = g('fTitle').value;
  if (d.noteOpen && g('fNote')) d.note = g('fNote').value;
  // Horloge d'Android (« Autre heure… ») : une valeur vide ne change rien.
  [...d.rems, ...(d.occ ? [d.occ] : [])].forEach(x => { const tt = g('rt-' + x.id); if (tt && tt.value && tt.value !== x.time) { x.time = tt.value; x.touched = true; } });
  if (g('rType')) r.type = g('rType').value;
  if (g('rWd')) r.wd = +g('rWd').value;
  if (g('rN')) r.n = Math.min(8, Math.max(2, +g('rN').value || 2));
  if (g('rDay')) r.day = Math.min(31, Math.max(1, +g('rDay').value || 1));
  if (g('rNth')) r.nth = +g('rNth').value;
  if (g('rTime')) r.time = g('rTime').value;
}
function editHtml() {
  const d = draft, t = d.id && byId(d.id), r = d.rec;
  const wdSel = `<select id="rWd" aria-label="Jour">${[1, 2, 3, 4, 5, 6, 0].map(i => `<option value="${i}" ${r.wd === i ? 'selected' : ''}>${WD[i]}</option>`).join('')}</select>`;
  const types = [['daily', 'Tous les jours'], ['weekly', 'Chaque semaine'], ['nweeks', 'Toutes les X semaines'], ['mdate', 'Chaque mois, même date'], ['mnth', 'Chaque mois, le N-ième jour']];
  const pr = { ...r }; if (pr.type === 'nweeks') pr.anchor = r.anchor || MM.anchorFor(now(), r.wd);
  const nx = MM.occAfter(pr, now());
  const recH = `<label class="fl" for="rType">Fréquence</label><select id="rType">${types.map(([v, l]) => `<option value="${v}" ${r.type === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    ${r.type === 'nweeks' ? `<div class="inl">Toutes les <input type="number" id="rN" min="2" max="8" value="${r.n}" aria-label="Nombre de semaines"> semaines, le</div>` : ''}
    ${r.type === 'mnth' ? `<div class="inl">Le <select id="rNth" aria-label="Rang">${[[1, '1er'], [2, '2e'], [3, '3e'], [4, '4e'], [-1, 'dernier']].map(([v, l]) => `<option value="${v}" ${r.nth === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
    ${['weekly', 'nweeks', 'mnth'].includes(r.type) ? wdSel : ''}
    ${r.type === 'mdate' ? `<div class="inl">Le <input type="number" id="rDay" min="1" max="31" value="${r.day}" aria-label="Jour du mois"> de chaque mois</div>` : ''}
    ${d.occ ? occHtml(t) : `<label class="fl" for="rTime">Heure <span class="opt">vide = 9h</span></label><input type="time" id="rTime" value="${r.time}">
    ${resultHtml('rec', esc(MM.recLabel(r)) + '<br>Prochain rappel', nx ? when(nx) : '—')}`}`;
  const remH = d.rems.map((x, i) => remHtml(x, i, d.rems.length)).join('')
    + `<div class="chips addrem"><button class="chip" data-act="add-rem">+ Ajouter un autre rappel</button></div>`;
  // « Marquer comme faite » et « Supprimer » : rarement utilisés ici, donc rangés dans le menu ⋮ (menuHtml),
  // impossibles à confondre avec « Enregistrer » (choix de Sabine). Pas de « Reporter » : les boutons « Jour » et
  // « Heure » suffisent, et « Enregistrer » demande la portée du changement pour une tâche répétée (askScope).
  return `<div class="bar"><button class="icon" data-act="home" aria-label="Annuler">✕</button><h2>${d.id ? 'Tâche' : 'Nouvelle tâche'}</h2><button class="btn pri" data-act="save">Enregistrer</button>${t && !t.done ? '<button class="icon" data-act="menu" aria-label="Autres actions">⋮</button>' : ''}</div>
  <div class="form">
  <label class="fl" for="fTitle">Titre</label><input id="fTitle" value="${esc(d.title)}" placeholder="Appeler le notaire" autocomplete="off" enterkeyhint="done">${d.err ? '<p class="err">Le titre est obligatoire.</p>' : ''}
  ${noteHtml(d)}
  <p class="fl">Rappels</p><div class="seg">${[['rem', 'À une date'], ['rec', 'Répéter']].map(([v, l]) => `<button data-act="mode" data-v="${v}" aria-pressed="${d.mode === v}">${l}</button>`).join('')}</div>
  ${d.mode === 'rem' ? remH : recH}
  </div>`;
}
// Dessine une icône au trait à partir de ses tracés SVG.
const icon = paths => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
// La note, rarement modifiée : son texte entier est affiché, et un appui ouvre le champ. Sans note : une seule ligne.
function noteHtml(d) {
  const text = d.note.trim();
  if (!d.noteOpen && text) return `<button class="fold" data-act="note" aria-expanded="false"><b>Note</b><span class="mod">Modifier</span><span class="full">${esc(text)}</span></button>`;
  return `<button class="fold" data-act="note" aria-expanded="${d.noteOpen}"><b>${d.noteOpen ? 'Note' : 'Ajouter une note'}</b>${icon('<path d="M6 9l6 6 6-6"/>')}</button>${d.noteOpen ? `<textarea id="fNote" rows="3" aria-label="Note">${esc(d.note)}</textarea>` : ''}`;
}
// « Autre heure… » : l'horloge d'Android, posée (invisible) sur le bouton. Affiche l'heure si elle n'a pas de bouton.
function otherTimeHtml(id, time) {
  const other = !MM.QUICK_TIMES.includes(time), label = other ? MM.timeLabel(time, true) : 'Autre heure…';
  return `<label class="pill${other ? ' on' : ''}">${label}${other ? '<small>autre heure</small>' : ''}<input type="time" id="${id}" value="${time}" aria-label="${label}"></label>`;
}
// Résultat des choix faits au-dessus (choix de Sabine) : une bulle dont la pointe part des boutons, et qui
// s'éclaire quand le résultat change. key : le rappel concerné ; draft.shown garde le dernier résultat affiché.
function resultHtml(key, label, result, extra = '', below = '') {
  const changed = key in draft.shown && draft.shown[key] !== label + result;
  draft.shown[key] = label + result;
  return `<div class="prev${changed ? ' changed' : ''}">${icon('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"/>')}<div class="pt"><p>${label}<b>${result}</b></p>${below}</div>${extra}</div>`;
}
// Un rappel « À une date » : déplié (boutons des jours et des heures), ou résumé en une ligne.
function remHtml(x, i, count) {
  const name = count > 1 ? `Rappel ${i + 1}` : 'Rappel', sum = esc(MM.remSummary(x.date, x.time));
  // Le dernier rappel ne se retire pas : une tâche a toujours un rappel.
  const del = count === 1 ? '' : `<button class="icon" data-act="del-rem" data-id="${x.id}" aria-label="Retirer ${name.toLowerCase()}">×</button>`;
  if (x.id !== draft.open) return `<div class="remc"><button class="remo" data-act="open-rem" data-id="${x.id}"><span>${name} : <b>${sum}</b></span><span class="mod">Modifier</span></button>${del}</div>`;
  const past = MM.timeOn(x.date, x.time) <= now();
  const label = past ? `${name} déjà passé` : count > 1 ? `Tu recevras le rappel ${i + 1}` : 'Tu recevras le rappel';
  return daysHtml(x, count > 1 ? name + ' · Jour' : 'Jour') + hoursHtml(x) + resultHtml(x.id, label, sum, del);
}
// Boutons « Jour » et « Heure » d'un rappel x ({ id, date, time }).
const pillHtml = (x, on, act, v, label, sub) => `<button class="pill${on ? ' on' : ''}" data-act="${act}" data-id="${x.id}" data-v="${v}" aria-pressed="${on}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`;
function daysHtml(x, label) {
  const days = MM.dayChoices(now()), otherDay = !days.some(c => c.date === x.date);
  return `<p class="fl">${label}</p><div class="days">${days.map(c => pillHtml(x, c.date === x.date, 'rem-day', c.date, c.label, c.sub)).join('')}${pillHtml(x, otherDay, 'cal', '', 'Autre jour…', otherDay ? fdate(new Date(x.date + 'T12:00').getTime()) : 'calendrier')}</div>`;
}
const hoursHtml = x => `<p class="fl">Heure</p><div class="hours">${MM.QUICK_TIMES.map(h => pillHtml(x, h === x.time, 'rem-time', h, MM.timeLabel(h, true))).join('')}${otherTimeHtml('rt-' + x.id, x.time)}</div>`;
const STILL_PENDING = 'Le rappel en attente reste à cocher.';
// Tâche répétée existante : le jour et l'heure de son prochain rappel. Si la fréquence change, elle donne le jour.
function occHtml(t) {
  const o = draft.occ;
  if (recChange(t) === 'rule') {
    const s = MM.changeRule(t, { ...draft.rec, time: seriesTime(t) }, now()), rec = s.rec, pending = s.next <= now();
    const nx = pending ? MM.occAfter(rec, now()) : s.next;
    return hoursHtml({ ...o, time: rec.time }) + resultHtml('occ', esc(MM.recLabel(rec)) + '<br>Prochain rappel', nx ? when(nx) : '—')
      + `<p class="hint">Une nouvelle fréquence vaut pour toute la série.${pending ? ' ' + STILL_PENDING : ''}</p>`;
  }
  const past = MM.timeOn(o.date, o.time) <= now();
  // Le jour se change dans la bulle, pour ne pas répéter celui de la fréquence ; tous les jours : seulement l'heure (choix de Sabine).
  const day = t.rec.type === 'daily' ? '' : `<button class="cday" data-act="cal" data-id="${o.id}">Changer le jour</button>`;
  return hoursHtml(o) + resultHtml('occ', past ? 'Rappel déjà passé' : 'Prochain rappel', esc(MM.remSummary(o.date, o.time)), '', day)
    + (t.next !== t.base ? `<p class="hint">Reporté cette fois. D'habitude : ${esc(lowerFirst(MM.recLabel(t.rec)))}.</p>` : '');
}
const lowerFirst = s => s[0].toLowerCase() + s.slice(1);

// scope : portée d'un changement de jour ou d'heure d'une tâche répétée, 'once' ou 'all' (fenêtre « Ce changement
// vaut pour… »). Sans scope, la fenêtre s'ouvre s'il y a un tel changement.
function save(scope) {
  harvest();
  const d = draft;
  if (!d.title.trim()) { d.err = 1; render(); scrollTo(0, 0); return; } // l'erreur s'affiche en haut, sous le titre
  const isNew = !d.id;
  const t = isNew ? { id: uid(), list: 'ma-liste', title: '', note: '', done: false, created: now(), rem: [], rec: null, base: null, next: null } : byId(d.id);
  if (!t) { st.view = 'home'; render(); return; }
  const change = d.mode === 'rec' && d.occ ? recChange(t) : null;
  // Revérifié au moment du choix : l'heure a pu passer pendant que la fenêtre était ouverte.
  const tooLate = scope === 'once' && change === 'occ' && MM.onceProblem(t, MM.timeOn(d.occ.date, d.occ.time), now());
  if (change === 'occ' && (!scope || tooLate)) { st.dlg = { k: 'scope' }; return paint(); }
  const before = MM.editParts(t), once = change === 'occ' && scope === 'once' ? entry('reporter', t, 'ecran-tache') : null;
  if (once) snap(once);
  t.title = d.title.trim(); t.note = d.note.trim();
  if (d.mode === 'rec' && d.occ && change !== 'rule') {
    // Même fréquence : sans changement de jour ni d'heure, un report en cours est gardé.
    if (once) t.next = once.to = MM.timeOn(d.occ.date, d.occ.time);
    else if (change) Object.assign(t, MM.shiftSeries(t, d.occ.date, d.occ.time, now()));
  } else if (change === 'rule') {
    Object.assign(t, MM.changeRule(t, { ...d.rec, time: seriesTime(t) }, now()));
  } else if (d.mode === 'rec') {
    const nr = { ...d.rec };
    if (nr.type === 'nweeks') nr.anchor = MM.anchorFor(now(), nr.wd);
    t.rec = nr; t.rem = []; t.base = t.next = null; // nouvelle répétition : norm calcule le premier rappel
  } else {
    t.rec = null; t.base = t.next = null;
    t.rem = d.rems.map(x => ({ id: x.id, at: new Date(x.date + 'T' + (x.time || MM.DEFAULT_TIME)).getTime() }));
  }
  if (isNew) data.tasks.push(t);
  MM.norm(t, now()); // calcule le prochain rappel d'une tâche répétée, noté dans le journal
  // Avant commit : la copie automatique contient la ligne. « Enregistrer » sans rien changer n'écrit rien.
  const chg = isNew ? [] : MM.editChanges(before, MM.editParts(t));
  if (isNew) logAction(entry('creer', t, 'ecran-tache'));
  else if (chg.length) { const e = entry('modifier', t, 'ecran-tache'); e.chg = chg; logAction(e); }
  if (once) logAction(once);
  st.view = 'home';
  if (once) toast('Seulement cette fois : ' + when(t.next).toLowerCase(), true);
  else toast(isNew ? 'Tâche créée.' : change ? 'Toute la série est modifiée.' : 'Tâche enregistrée.');
  commit();
}

// « Autre jour… » : calendrier de l'appli, au milieu de l'écran (choix de Sabine). Celui d'Android ne montre
// pas le jour de la semaine pendant le choix. Rien n'est changé dans la tâche avant « Choisir ce jour ».
function openCal(x) {
  const today = iso(now()), date = x.date < today ? today : x.date;
  const t = x === draft.occ && byId(draft.id); // tâche répétée : jusqu'à la veille de l'occurrence suivante
  st.dlg = { k: 'cal', id: x.id, date, until: t ? MM.lastDayFor(t, now()) : undefined, y: +date.slice(0, 4), mo: +date.slice(5, 7) - 1 };
}
function calHtml(g) {
  // Le calendrier ne choisit que le jour (choix de Sabine) : le titre ne donne donc pas l'heure.
  const m = MM.calendarMonth(g.y, g.mo, now(), g.until), n = new Date(now());
  const sum = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(g.date + 'T12:00'));
  const first = g.y === n.getFullYear() && g.mo === n.getMonth();
  const arrow = (v, label, d, off) => `<button class="icon" data-act="cal-move" data-v="${v}" aria-label="${label}"${off ? ' disabled' : ''}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></button>`;
  const day = d => `<button class="cd${d.weekend ? ' we' : ''}${d.date === g.date ? ' on' : ''}" data-act="cal-day" data-v="${d.date}" aria-label="${d.label}" aria-pressed="${d.date === g.date}"${d.off ? ' disabled' : ''}>${d.n}</button>`;
  return `<div class="veil mid cal" data-act="veil"><div class="dlgc" role="dialog" aria-modal="true" aria-label="Choisir un jour"><h3 aria-live="polite">${esc(sum[0].toUpperCase() + sum.slice(1))}</h3>
    <div class="cm">${arrow(-1, 'Mois précédent', 'M15 6l-6 6 6 6', first)}<b>${m.title}</b>${arrow(1, 'Mois suivant', 'M9 6l6 6-6 6')}</div>
    <div class="cw">${['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="cg">${'<span></span>'.repeat(m.lead)}${m.days.map(day).join('')}</div>
    <div class="cf"><button class="btn" data-act="close">Annuler</button><button class="btn pri" data-act="cal-ok">Choisir ce jour</button></div></div></div>`;
}

// « Ce changement vaut pour… » : chaque choix dit son résultat (choix de Sabine).
function scopeHtml() {
  const t = byId(draft.id), o = draft.occ, at = MM.timeOn(o.date, o.time), sum = MM.remSummary(o.date, o.time);
  const s = MM.shiftSeries(t, o.date, o.time, now()), problem = MM.onceProblem(t, at, now());
  const why = { past: 'Impossible : cette heure est déjà passée.', next: 'Impossible : le rappel suivant arrive avant.' }[problem];
  const all = lowerFirst(MM.recLabel(s.rec)) + (s.next !== at ? ', dès ' + lowerFirst(dayLabel(s.next)) : s.next <= now() ? '. ' + STILL_PENDING : '');
  return `<div class="veil mid" data-act="veil"><div class="dlgc" role="dialog" aria-modal="true"><h3>Ce changement vaut pour…</h3>
    <div class="col"><button class="btn pri two" data-act="scope-once"${why ? ' disabled' : ''}>Seulement cette fois<small>${esc(why || sum)}</small></button><button class="btn out two" data-act="scope-all">Toute la série<small>${esc(all)}</small></button><button class="btn" data-act="close">Annuler</button></div></div></div>`;
}

function dlgHtml() {
  const g = st.dlg; if (!g) return '';
  let c = '';
  const pt = g.k === 'post' && byId(g.id);
  if (g.k === 'post') c = `<h3>Reporter${pt && pt.rec ? ' cette fois' : ''}</h3>${pt && pt.rec ? `<p class="hint">Seulement le rappel ${dayWord(pt.next)}. Les suivants ne changent pas.</p>` : ''}<button class="btn" data-act="post" data-v="h">Dans 1 heure</button><button class="btn" data-act="post" data-v="d">Demain à la même heure</button>
    <p class="fl">Ou choisir</p><div class="rem" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)"><input type="date" id="pD" value="${iso(at(now(), 1, 9))}" aria-label="Date"><input type="time" id="pT" value="09:00" aria-label="Heure"></div><button class="btn pri" data-act="post-c">Reporter à cette date</button>`;
  // Tâche répétée : petite fenêtre au milieu de l'écran (choix de Sabine), trois boutons empilés.
  if (g.k === 'del-rec') {
    const t = byId(g.id);
    if (!t) return '';
    return `<div class="veil mid" data-act="veil"><div class="dlgc" role="dialog" aria-modal="true"><h3>Supprimer « ${esc(t.title)} » ?</h3>
      <p>Tâche répétée : ${esc(MM.recLabel(t.rec).toLowerCase())}.<br>Prochain rappel : ${esc(when(t.next).toLowerCase())}.</p>
      <div class="col"><button class="btn pri" data-act="del-occ">Seulement cette fois</button><button class="btn out" data-act="del-all">Toute la série</button><button class="btn" data-act="close">Annuler</button></div></div></div>`;
  }
  if (g.k === 'cal') return calHtml(g);
  if (g.k === 'agenda') return agendaHtml(g);
  if (g.k === 'scope') return scopeHtml();
  if (g.k === 'import') c = `<h3>Importer cette sauvegarde ?</h3><p>${g.count} tâche${g.count > 1 ? 's' : ''}, exportée${g.count > 1 ? 's' : ''} ${esc(g.when)}. Elle remplacera toutes tes données actuelles.</p><button class="btn pri" data-act="import-ok">Remplacer mes données</button><button class="btn" data-act="close">Annuler</button>`;
  if (g.k === 'autos') c = `<h3>Restaurer une copie automatique</h3>
    ${g.items.length ? `<p class="hint">Chaque copie contient tes tâches telles qu'après la dernière modification de ce jour-là.</p>${g.items.map(autoItemHtml).join('')}` : '<p>Aucune copie automatique trouvée.</p>'}
    <p class="hint">Après une réinstallation de l'appli, les anciennes copies n'apparaissent plus ici : utilise « Importer une sauvegarde », puis va dans Documents › MonMemo.</p>
    <button class="btn" data-act="import">Importer une sauvegarde</button><button class="btn" data-act="close">Annuler</button>`;
  return `<div class="veil" data-act="veil"><div class="sheet" role="dialog" aria-modal="true">${c}</div></div>`;
}

// Affiche le message tout de suite (paint), sans attendre le prochain rafraîchissement de l'écran.
function toast(msg, undo) { st.toast = { msg, undo }; clearTimeout(toastTimer); toastTimer = setTimeout(() => { st.toast = null; paint(); }, 5000); paint(); }
// Menu ⋮ : sur l'écran d'une tâche, les deux actions rares ; sur la liste, les tâches faites et les sauvegardes.
function menuHtml() {
  if (st.view === 'edit') return `<div class="menu"><button data-act="f-done">${icon('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/>')}Marquer comme faite</button><button data-act="f-del">${icon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>')}Supprimer la tâche</button></div>`;
  return `<div class="menu"><button data-act="done-view">Tâches faites (${data.tasks.filter(t => t.done).length})</button><button data-act="export">Exporter mes données</button><button data-act="export-journal">Exporter le journal</button><button data-act="import">Importer une sauvegarde</button><button data-act="autos">Restaurer une copie automatique</button><button data-act="agenda">Agenda Proton</button></div>`;
}
function paint() {
  const q = id => document.getElementById(id);
  q('dlg').innerHTML = dlgHtml();
  q('menu').innerHTML = st.menu ? menuHtml() : '';
  q('toast').innerHTML = st.toast ? `<div class="ts"><span>${esc(st.toast.msg)}</span>${st.toast.undo ? '<button data-act="undo">Annuler</button>' : ''}</div>` : '';
}
// Défilement (choix de Sabine) : un autre écran (tâche, tâches faites) s'ouvre toujours en haut ;
// en revenant à la liste, on retrouve la position où elle était.
let shownView = 'home', listScroll = 0;
function drawView() {
  data.tasks.forEach(t => MM.norm(t, now()));
  const changed = st.view !== shownView;
  if (changed && shownView === 'home') listScroll = scrollY;
  document.getElementById('view').innerHTML = st.view === 'edit' ? editHtml() : st.view === 'done' ? doneHtml() : homeHtml();
  if (changed) scrollTo(0, st.view === 'home' ? listScroll : 0);
  shownView = st.view;
}
function render() { drawView(); paint(); }

// ---------- Export / import ----------
function doExport() {
  return shareFile(`MonMemo-sauvegarde-${iso(now())}.json`, MM.backupObject(data, now(), journal), 'Sauvegarde MonMémo', 'Envoyer la sauvegarde');
}
function doExportJournal() {
  return shareFile(`MonMemo-journal-${iso(now())}.json`, MM.journalExport(journal, now()), 'Journal MonMémo', 'Envoyer le journal');
}
// Écrit l'objet dans un fichier temporaire et ouvre la fenêtre de partage du téléphone.
async function shareFile(name, obj, title, dialogTitle) {
  const json = JSON.stringify(obj, null, 1);
  if (!FS || !Share || !native) { toast("L'export fonctionne dans l'app installée."); return; }
  try {
    const w = await FS.writeFile({ path: name, data: json, directory: 'CACHE', encoding: 'utf8' });
    await Share.share({ title, text: `${title} du ${fdate(now())}`, files: [w.uri], dialogTitle });
  } catch (e) { if (!/cancel/i.test(String(e && e.message))) toast('Export impossible : ' + (e && e.message)); }
}
let pendingImport = null;
async function readImport(file) {
  let text;
  try { text = await file.text(); }
  catch (e) { toast('Impossible de lire ce fichier : ' + (e && e.message)); return; }
  offerImport(text);
}
// Propose de remplacer les données par le contenu d'une sauvegarde (fichier choisi ou copie automatique).
function offerImport(text) {
  const r = MM.parseBackup(text);
  if (r.state === 'newer') { toast("Cette sauvegarde vient d'une version plus récente de MonMémo. Installe d'abord la dernière version de l'appli."); return; }
  if (r.state !== 'ok') { toast("Ce fichier n'est pas une sauvegarde MonMémo valide."); return; }
  const o = pendingImport = r.data;
  st.dlg = { k: 'import', count: o.tasks.length, when: o.exportedAt ? 'le ' + fdate(new Date(o.exportedAt).getTime()) : '' };
  paint();
}

// Liste des copies automatiques de Documents/MonMemo, pour en restaurer une sans chercher le dossier.
// Après une réinstallation de l'appli, Android ne lui montre plus les fichiers écrits avant :
// la liste est alors vide, et la fenêtre indique où les trouver avec « Importer une sauvegarde ».
const readAuto = async name => (await FS.readFile({ path: MM.AUTO_DIR + '/' + name, directory: 'DOCUMENTS', encoding: 'utf8' })).data;
async function showAutoBackups() {
  if (!FS || !native) { toast("La restauration fonctionne dans l'app installée."); return; }
  const items = [];
  let names = [];
  try { names = (await FS.readdir({ path: MM.AUTO_DIR, directory: 'DOCUMENTS' })).files.map(f => typeof f === 'string' ? f : f.name); }
  catch (e) { console.error('liste des copies', e); } // dossier absent : liste vide
  for (const name of MM.autoBackupList(names)) {
    let r;
    try { r = MM.parseBackup(await readAuto(name)); } catch (e) { r = { state: 'bad' }; }
    items.push({ name, day: MM.autoBackupDay(name), state: r.state, count: r.state === 'ok' ? r.data.tasks.length : 0 });
  }
  st.dlg = { k: 'autos', items };
  paint();
}
async function pickAutoBackup(name) {
  let text;
  try { text = await readAuto(name); }
  catch (e) { toast('Impossible de lire cette copie : ' + (e && e.message)); return; }
  offerImport(text);
}
function autoItemHtml(i) {
  const what = i.state === 'ok' ? `${i.count} tâche${i.count > 1 ? 's' : ''}` : i.state === 'newer' ? 'version plus récente' : 'illisible';
  return `<button class="btn" data-act="auto-pick" data-v="${esc(i.name)}"${i.state === 'ok' ? '' : ' disabled'}>${esc(dayLabel(i.day))} · ${what}</button>`;
}

// ---------- Événements ----------
document.addEventListener('click', e => {
  if (swallowClick) { swallowClick = false; return; } // le relâchement qui suit un appui long ou un balayage n'ouvre pas la tâche
  const b = e.target.closest('[data-act]');
  if (st.armed && !b) { st.armed = null; render(); }
  if (st.menu && !(b && b.closest('.menu')) && !(b && b.dataset.act === 'menu')) { st.menu = false; return paint(); } // l'appui à côté ferme le menu, sans rien déclencher dessous
  if (!b) return;
  const a = b.dataset.act, id = b.dataset.id, t = id && byId(id);
  // Après un appui long, le bouton « Supprimer » est affiché : tout autre appui le fait disparaître, sans rien faire d'autre.
  if (st.armed && a !== 'row-del') { st.armed = null; return render(); }
  if (a === 'veil' && e.target !== b) return;
  switch (a) {
    case 'menu': st.menu = !st.menu; return paint();
    case 'new': draft = toDraft(null); st.view = 'edit'; render(); document.getElementById('fTitle').focus({ preventScroll: true }); return; // le titre est déjà en haut : ne pas défiler
    case 'open': return t && openTask(t);
    case 'check': {
      const li = b.closest('.sw');
      return t && (li ? slideDone(t, li.firstElementChild, 'liste') : doDone(t, 'liste'));
    }
    case 'home': st.view = 'home'; return render();
    case 'done-view': st.menu = false; st.view = 'done'; return render();
    case 'reopen': {
      const e = entry('rouvrir', t, 'faites'); logAction(e); snap(e);
      t.done = false; t.doneAt = null; toast('Tâche rouverte.', true); return commit();
    }
    case 'save': return save();
    case 'scope-once': case 'scope-all': st.dlg = null; return save(a === 'scope-once' ? 'once' : 'all');
    case 'mode': harvest(); draft.mode = b.dataset.v; if (draft.mode === 'rem' && !draft.rems.length) addRem(); return render();
    case 'note':
      harvest(); draft.noteOpen = !draft.noteOpen; render();
      if (draft.noteOpen && !draft.note) document.getElementById('fNote').focus(); // note vide : le clavier s'ouvre
      return;
    case 'add-rem': harvest(); addRem(); return render();
    case 'open-rem': harvest(); draft.open = id; return render();
    case 'rem-day': case 'rem-time': {
      harvest(); const x = remOf(id);
      if (x && a === 'rem-day') x.date = b.dataset.v;
      if (x && a === 'rem-time') { x.time = b.dataset.v; x.touched = true; }
      return render();
    }
    case 'cal': { harvest(); const x = remOf(id); if (x) openCal(x); return paint(); }
    case 'cal-move': { const d = new Date(st.dlg.y, st.dlg.mo + +b.dataset.v, 1); st.dlg.y = d.getFullYear(); st.dlg.mo = d.getMonth(); return paint(); }
    case 'cal-day': st.dlg.date = b.dataset.v; return paint();
    case 'cal-ok': {
      const g = st.dlg, x = remOf(g.id);
      harvest(); if (x) x.date = g.date; // le calendrier ne choisit que le jour : l'heure se règle sur l'écran de la tâche
      st.dlg = null; return render();
    }
    case 'del-rem': harvest(); draft.rems = draft.rems.filter(x => x.id !== id); if (draft.open === id) draft.open = null; return render();
    case 'f-done': { st.menu = false; const x = byId(draft.id); st.view = 'home'; return x && doDone(x, 'ecran-tache'); }
    case 'row-post': return t && doPostpone(t, b.dataset.v, null, MM.overAt(t, now()), 'liste');
    case 'row-post-c': if (t) { st.dlg = { k: 'post', id: t.id, src: 'liste' }; paint(); } return;
    case 'f-del': { st.menu = false; const x = byId(draft.id); return x && askDelete(x, 'ecran-tache'); }
    case 'post': { const g = st.dlg, x = byId(g.id); st.dlg = null; st.view = 'home'; return x && doPostpone(x, b.dataset.v, null, null, g.src); }
    case 'post-c': {
      const dd = document.getElementById('pD').value, hh = document.getElementById('pT').value || MM.DEFAULT_TIME;
      if (!dd) return;
      const g = st.dlg, x = byId(g.id); st.dlg = null; st.view = 'home';
      return x && doPostpone(x, 'c', new Date(dd + 'T' + hh).getTime(), null, g.src);
    }
    case 'row-del': return t && askDelete(t, 'appui-long');
    case 'del-occ': case 'del-all': {
      const g = st.dlg, x = byId(g.id); st.dlg = null; st.view = 'home';
      if (!x) return render();
      return a === 'del-occ' ? doSkip(x, g.src) : doDelete(x.id, g.src);
    }
    case 'close': case 'veil': st.dlg = null; pendingImport = null; return paint();
    case 'export': st.menu = false; paint(); return doExport();
    case 'export-journal': st.menu = false; paint(); return doExportJournal();
    case 'autos': st.menu = false; paint(); return showAutoBackups();
    case 'auto-pick': return pickAutoBackup(b.dataset.v);
    case 'import': st.menu = false; st.dlg = null; paint(); { const f = document.getElementById('impFile'); f.value = ''; f.click(); } return;
    case 'import-ok':
      if (pendingImport) {
        const e = { at: now(), a: 'importer', src: 'menu', n: pendingImport.tasks.length };
        logAction(e);
        st.loadFailed = st.loadNewer = false; snap(e); data.tasks = pendingImport.tasks; data.lists = pendingImport.lists || data.lists;
        if (!journalBlocked) { journal = MM.journalMerge(journal, MM.backupJournal(pendingImport), now()); saveJournal(); }
        pendingImport = null;
      }
      st.dlg = null; st.view = 'home'; toast('Sauvegarde importée.', true); return commit();
    case 'agenda': st.menu = false; st.dlg = { k: 'agenda', mode: agenda ? 'view' : 'link', url: '' }; return paint();
    case 'agenda-link': case 'agenda-remove': st.dlg = { k: 'agenda', mode: a === 'agenda-link' ? 'link' : 'remove', url: '' }; return paint();
    case 'agenda-save': {
      const g = st.dlg, url = MM.agendaUrl(g.url);
      if (!url) { g.err = 'Ce lien n\'est pas valide : il doit commencer par « https:// ».'; return paint(); }
      return askAgenda(url, g);
    }
    case 'agenda-read': return askAgenda(agenda.url, st.dlg);
    case 'agenda-retry': return askAgenda(agenda.url);
    case 'agenda-remove-ok':
      agenda = null; agendaFailed = false; st.dlg = null; toast('Agenda retiré.');
      saveAgenda().then(planAgenda).catch(e => toast("L'agenda n'a pas pu être retiré du téléphone : " + (e && e.message)));
      return render();
    case 'perm-notif': return checkPerms(true);
    case 'perm-exact': return LN && LN.changeExactNotificationSetting().then(() => checkPerms(false)).catch(e => toast("Impossible d'ouvrir le réglage : " + (e && e.message)));
    case 'retry-sync': return retrySync();
    case 'undo':
      if (undoOf) logAction({ at: now(), a: 'annuler', src: 'message', id: undoOf.id, title: undoOf.title, kind: undoOf.kind, undid: undoOf.a }); // id, title, kind absents pour un import
      if (undoSnap) { data.tasks = JSON.parse(undoSnap); undoSnap = null; } undoOf = null; st.toast = null; return commit();
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'impFile' && e.target.files && e.target.files[0]) return readImport(e.target.files[0]);
  if (st.view === 'edit' && (e.target.matches('#rType,#rWd,#rN,#rDay,#rNth,#rTime') || /^rt-/.test(e.target.id))) { harvest(); render(); }
});
// Le lien en cours de saisie est retenu : la fenêtre peut être redessinée (message, retour dans l'appli).
document.addEventListener('input', e => { if (e.target.id === 'aUrl' && st.dlg) st.dlg.url = e.target.value; });
// Gestes sur une tâche de la liste :
// - appui long : fait apparaître « Supprimer » dans la ligne ;
// - balayage vers la droite : la ligne suit le doigt et découvre « ✓ Fait » ; relâchée assez loin
//   (MM.swipeDone), la tâche est faite. Un geste surtout vertical reste un défilement (MM.swipeKind).
// Les boutons de la ligne (case ronde, « Supprimer », boutons de report) ne lancent aucun geste.
const LONG_PRESS = 500, MOVE_TOLERANCE = 10; // ms ; pixels (au-delà, c'est un défilement ou un balayage)
const SWIPE_HOLD = 500; // ms : temps pendant lequel « ✓ Fait » reste visible après le lâcher (ou après l'appui sur le rond)
// Fait glisser la ligne (el) jusqu'au bout : « ✓ Fait » reste affiché un moment, puis la tâche est faite et quitte
// la liste. Même animation pour le balayage et pour le rond. Un deuxième appui pendant l'animation ne compte pas
// (sinon une tâche répétée serait faite deux fois).
const sliding = new Set();
function slideDone(t, el, src) {
  if (sliding.has(t.id)) return;
  sliding.add(t.id);
  el.style.transition = 'transform .3s';
  el.style.transform = 'translateX(100%)';
  setTimeout(() => { sliding.delete(t.id); const x = byId(t.id); if (x && !x.done) doDone(x, src); }, SWIPE_HOLD);
}
let pressTimer = null, pressStart = null, swallowClick = false, swipe = null;
const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; };
// Remet la ligne balayée à sa place (glissement animé par la transition CSS).
const dropSwipe = () => { if (swipe && swipe.on) { swipe.el.style.transition = ''; swipe.el.style.transform = ''; } swipe = null; };
document.addEventListener('pointerdown', e => {
  swallowClick = false;
  dropSwipe();
  const li = st.view === 'home' && !st.dlg && e.target.closest('[data-lp]');
  if (!li || e.target.closest('[data-act]:not([data-act="open"])')) return;
  pressStart = { x: e.clientX, y: e.clientY };
  cancelPress();
  pressTimer = setTimeout(() => { pressTimer = null; swallowClick = true; dropSwipe(); st.armed = li.dataset.lp; render(); }, LONG_PRESS);
  if (!st.armed) swipe = { id: li.dataset.lp, li, el: li.firstElementChild, x: e.clientX, y: e.clientY, dx: 0, on: false };
});
document.addEventListener('pointermove', e => {
  if (pressTimer && Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > MOVE_TOLERANCE) cancelPress();
  if (!swipe) return;
  const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
  if (!swipe.on) {
    const k = MM.swipeKind(dx, dy);
    if (k === 'other') { swipe = null; return; }
    if (k !== 'swipe') return;
    swipe.on = true; cancelPress();
  }
  swipe.dx = Math.max(0, dx);
  swipe.el.style.transition = 'none';
  swipe.el.style.transform = `translateX(${swipe.dx}px)`;
});
document.addEventListener('pointerup', () => {
  cancelPress();
  if (!swipe || !swipe.on) { swipe = null; return; }
  swallowClick = true; // le relâchement d'un balayage n'ouvre pas la tâche
  const t = byId(swipe.id), done = MM.swipeDone(swipe.dx, swipe.li.offsetWidth);
  if (!done || !t || t.done) return dropSwipe();
  const el = swipe.el; swipe = null;
  slideDone(t, el, 'balayage');
});
document.addEventListener('pointercancel', () => { cancelPress(); dropSwipe(); swallowClick = false; });
document.addEventListener('contextmenu', e => { if (e.target.closest('[data-lp]')) e.preventDefault(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && (st.dlg || st.menu)) { st.dlg = null; st.menu = false; paint(); } });
setInterval(() => { if (st.view === 'home' && !st.dlg && !st.isBg) render(); }, 60000);

// Filet de sécurité : une erreur que rien n'a prévue s'affiche au lieu de passer inaperçue.
function unexpected(e) {
  const msg = (e && e.message) || String(e);
  console.error('Erreur inattendue', e);
  toast('Erreur inattendue : ' + msg + '. Si elle revient, préviens Claude.');
}
// Clavier : en s'ouvrant, Android fait défiler la page pour centrer le champ où l'on écrit, sans tenir compte
// de l'en-tête figé. Il arrive qu'il défile trop et cache le champ dessous : on le ramène alors sous l'en-tête.
const KEYBOARD_SETTLE = 400; // ms : le temps que le clavier finisse de s'ouvrir
const FIELD_GAP = 56; // pixels laissés entre l'en-tête et le champ, pour voir aussi son libellé
let keyboardTimer = null, visibleHeight = window.visualViewport ? visualViewport.height : 0;
function uncoverField() {
  const f = document.activeElement, bar = document.querySelector('.bar');
  if (st.view !== 'edit' || st.dlg || !bar || !f || !['fTitle', 'fNote'].includes(f.id)) return;
  const barBottom = bar.getBoundingClientRect().bottom, top = f.getBoundingClientRect().top;
  if (top < barBottom) scrollBy(0, top - barBottom - FIELD_GAP);
}
if (window.visualViewport) visualViewport.addEventListener('resize', () => {
  const shrunk = visualViewport.height < visibleHeight;
  visibleHeight = visualViewport.height;
  if (!shrunk) return; // clavier qui se ferme : ne rien déplacer
  clearTimeout(keyboardTimer);
  keyboardTimer = setTimeout(uncoverField, KEYBOARD_SETTLE);
});
window.addEventListener('error', e => unexpected(e.error || e));
window.addEventListener('unhandledrejection', e => unexpected(e.reason));

(async () => {
  await load();
  await setupNative();
  render();
  await checkPerms(true);
  reprogramAll = !st.exactOff; // sans cette autorisation, programmer ouvre le réglage du téléphone : pas à chaque lancement
  scheduleSync();
  // Android peut vider le volet juste après le lancement qui suit une mise à jour : on revérifie.
  setTimeout(scheduleSync, SHADE_RECHECK);
  await refreshAgenda();
  planAgenda(); // au cas où Android aurait oublié les notifications prévues, ou l'arrêt demandé au retrait de l'agenda
})();
}
