// MonMémo — logique métier sans interface (dates, récurrences, rappels, récap).
// Toutes les fonctions reçoivent l'heure « now » en paramètre, pour être testables.
(function (root) {
  'use strict';
  const H = 3600e3, D = 864e5, MIN = 6e4;
  const WD = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const DEFAULT_TIME = '09:00';
  const RECAP_HOUR = 9;
  const RECAP_DAYS = 7;          // récaps programmés à l'avance
  const REC_MAX_OCC = 10;        // occurrences récurrentes programmées à l'avance (max)
  const REC_MAX_DAYS = 62;       // … sur cette période au plus

  const pad = n => String(n).padStart(2, '0');
  const mid = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const iso = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const at = (now, dayOffset, h, m = 0) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + dayOffset); d.setHours(h, m, 0, 0); return d.getTime(); };
  const roundMin = t => Math.round(t / MIN) * MIN;

  function matches(r, d) {
    const wd = d.getDay(), dt = d.getDate(), dim = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    switch (r.type) {
      case 'daily': return true;
      case 'weekly': return wd === r.wd;
      case 'nweeks': {
        if (wd !== r.wd) return false;
        const w = Math.round((mid(d) - mid(r.anchor)) / (7 * D));
        return ((w % r.n) + r.n) % r.n === 0;
      }
      case 'mdate': return dt === Math.min(r.day, dim);
      case 'mnth': return wd === r.wd && (r.nth === -1 ? dt + 7 > dim : Math.ceil(dt / 7) === r.nth);
      default: return false;
    }
  }
  // Première occurrence strictement après t.
  function occAfter(r, t) {
    const [h, m] = (r.time || DEFAULT_TIME).split(':').map(Number);
    const b = new Date(t); b.setHours(0, 0, 0, 0);
    for (let i = 0; i < 800; i++) {
      const c = new Date(b); c.setDate(b.getDate() + i); c.setHours(h, m, 0, 0);
      if (c.getTime() > t && matches(r, c)) return c.getTime();
    }
    return null;
  }
  function anchorFor(now, wd) { const d = new Date(now); d.setHours(0, 0, 0, 0); while (d.getDay() !== wd) d.setDate(d.getDate() + 1); return d.getTime(); }
  function recLabel(r) {
    const t = (r.time || DEFAULT_TIME).replace(':', 'h'), w = WD[r.wd];
    const s = r.type === 'daily' ? 'Tous les jours'
      : r.type === 'weekly' ? `Tous les ${w}s`
      : r.type === 'nweeks' ? `Un ${w} sur ${r.n}`
      : r.type === 'mdate' ? `Tous les mois, le ${r.day}`
      : `Le ${r.nth === 1 ? '1er' : r.nth === -1 ? 'dernier' : r.nth + 'e'} ${w} du mois`;
    return s + ' à ' + t;
  }

  // Récurrence : base = occurrence en cours (non décalée), next = heure du rappel en cours (éventuellement reportée).
  // Une occurrence non honorée est remplacée par la suivante quand celle-ci arrive (R4).
  function norm(t, now) {
    if (!t.rec || t.done) return t;
    if (t.next == null || t.base == null) t.base = t.next = occAfter(t.rec, now);
    let n = occAfter(t.rec, t.base);
    while (n && n <= now) { t.base = t.next = n; n = occAfter(t.rec, n); }
    return t;
  }
  function status(t, now) {
    if (t.done) return 'done';
    if (t.rec) return t.next <= now ? 'over' : 'up';
    if (!t.rem.length) return 'none';
    return t.rem.some(r => r.at <= now) ? 'over' : 'up';
  }
  const overAt = (t, now) => t.rec ? t.next : Math.min(...t.rem.filter(r => r.at <= now).map(r => r.at));
  const nextAt = (t, now) => t.rec ? t.next : Math.min(...t.rem.filter(r => r.at > now).map(r => r.at));

  // Une tâche sera-t-elle non honorée à l'instant T, si rien ne change d'ici là ?
  function overdueAt(t, T) {
    if (t.done) return false;
    if (t.rec) {
      let base = t.base, next = t.next, n = occAfter(t.rec, base);
      while (n && n <= T) { base = next = n; n = occAfter(t.rec, n); }
      return next != null && next <= T;
    }
    return t.rem.some(r => r.at <= T);
  }

  // Passe à l'occurrence suivante d'une tâche répétée (la série continue).
  function nextOccurrence(t, now) { t.base = t.next = occAfter(t.rec, t.base); norm(t, now); return t.next; }
  function markDone(t, now) {
    if (t.rec) return nextOccurrence(t, now);
    t.done = true; t.doneAt = now; return null;
  }
  // « Supprimer seulement cette occurrence » d'une tâche répétée : l'occurrence en cours
  // (celle de la liste, éventuellement reportée) disparaît sans être comptée comme faite,
  // et la suivante prend sa place. Renvoie l'heure du prochain rappel.
  function skipOccurrence(t, now) { return t.rec ? nextOccurrence(t, now) : null; }
  // ---------- Changer le jour ou l'heure du prochain rappel d'une tâche répétée ----------
  // Deux portées, demandées à l'enregistrement : « Seulement cette fois » (next seul change) ou « Toute la série ».
  const RULE_FIELDS = { daily: [], weekly: ['wd'], nweeks: ['wd', 'n'], mdate: ['day'], mnth: ['wd', 'nth'] };
  // Même fréquence ? (l'heure ne compte pas, ni les réglages d'un autre type de fréquence)
  const sameRule = (a, b) => a.type === b.type && RULE_FIELDS[a.type].every(k => a[k] === b[k]);
  const timeOn = (date, time) => new Date(date + 'T' + (time || DEFAULT_TIME)).getTime();
  // Dernier jour possible pour le prochain rappel : la veille de l'occurrence suivante. Plus tard, celle-ci
  // prendrait sa place (norm) et le report serait perdu. Aujourd'hui reste toujours possible.
  const lastDayFor = (t, now) => iso(Math.max(at(occAfter(t.rec, t.base), -1, 12), at(now, 0, 12)));
  // « Seulement cette fois » est-il possible à cette heure ? Sinon, la raison : 'past' ou 'next'.
  function onceProblem(t, when, now) { return when <= now ? 'past' : when >= occAfter(t.rec, t.base) ? 'next' : null; }
  // La fréquence dont une occurrence tombe à cette date (le mardi → le jeudi, le 5 du mois → le 12…).
  function ruleOn(rec, date) {
    const d = new Date(date + 'T12:00'), dt = d.getDate(), r = { ...rec };
    const lastWeek = dt + 7 > new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    if (r.type === 'weekly' || r.type === 'nweeks' || r.type === 'mnth') r.wd = d.getDay();
    if (r.type === 'nweeks') r.anchor = mid(d);
    if (r.type === 'mdate') r.day = dt;
    if (r.type === 'mnth') r.nth = dt > 28 || (rec.nth === -1 && lastWeek) ? -1 : Math.ceil(dt / 7);
    return r;
  }
  // « Toute la série » : la nouvelle répétition (rec, base, next), sans modifier la tâche. Si seule l'heure change,
  // la fréquence reste la même et un report en cours garde son jour.
  function shiftSeries(t, date, time, now) {
    const when = timeOn(date, time), moved = date !== iso(t.next);
    const rec = { ...(moved ? ruleOn(t.rec, date) : t.rec), time };
    // Un rappel en attente le reste jusqu'à ce qu'il soit coché (choix de Sabine), même si l'heure choisie est passée.
    if (when > now || t.next <= now) return { rec, base: moved ? when : timeOn(iso(t.base), time), next: when };
    const next = occAfter(rec, now); // heure déjà passée : la prochaine occurrence
    return { rec, base: next, next };
  }

  // Nouvelle fréquence d'une tâche déjà répétée : la nouvelle répétition (rec, base, next), sans modifier la tâche.
  function changeRule(t, rule, now) {
    const rec = { ...rule };
    delete rec.anchor;
    // « Toutes les N semaines », même jour de la semaine : on compte à partir du rappel déjà prévu, pour ne pas le sauter.
    const keep = rec.type === 'nweeks' && ['weekly', 'nweeks'].includes(t.rec.type) && t.rec.wd === rec.wd;
    if (rec.type === 'nweeks') rec.anchor = keep ? mid(t.base) : anchorFor(now, rec.wd);
    if (t.next <= now) return { rec, base: t.base, next: t.next }; // en attente : le reste, comme dans shiftSeries
    const next = occAfter(rec, keep ? Math.max(now, mid(t.base) - 1) : now);
    return { rec, base: next, next };
  }

  // mode : 'h' (+1 h), 'd' (demain même heure), 'c' (date choisie : custom). which : heure du rappel visé.
  function postpone(t, mode, custom, which, now) {
    const nt = b => {
      if (mode === 'h') return roundMin(now + H);
      if (mode === 'd') { const x = new Date(b), d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(x.getHours(), x.getMinutes(), 0, 0); return d.getTime(); }
      return custom;
    };
    if (t.rec) { t.next = nt(t.next); return t.next; }
    const s = [...t.rem].sort((a, b) => a.at - b.at);
    const r = t.rem.find(x => x.at === which) || s.find(x => x.at <= now) || s[0];
    if (!r) return null;
    r.at = nt(r.at); return r.at;
  }

  // Identifiant de notification stable (entier 32 bits positif) à partir d'une clé texte.
  function nid(key) {
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 1) || 1;
  }

  // Notification d'un rappel de tâche. r : le rappel visé, pour une tâche à une date (sans objet si elle se répète).
  function taskNotification(t, when, r) {
    const key = t.rec ? `t|${t.id}|${when}|${t.title}` : `t|${t.id}|${r.id}|${when}|${t.title}`;
    return { kind: 't', taskId: t.id, at: when, title: t.title, body: t.note || (t.rec ? recLabel(t.rec) : ''), id: nid(key) };
  }

  // Liste des notifications qui devraient être programmées à partir de maintenant.
  function desiredNotifications(tasks, now) {
    const out = [];
    for (const t of tasks) {
      if (t.done) continue;
      if (t.rec) {
        let times = [];
        if (t.next > now) times.push(t.next);
        let n = occAfter(t.rec, t.base), lim = now + REC_MAX_DAYS * D;
        while (n && n <= lim && times.length < REC_MAX_OCC) { if (n > now && !times.includes(n)) times.push(n); n = occAfter(t.rec, n); }
        for (const x of times) out.push(taskNotification(t, x));
      } else {
        for (const r of t.rem) if (r.at > now) out.push(taskNotification(t, r.at, r));
      }
    }
    for (let d = 0; d <= RECAP_DAYS; d++) {
      const T = at(now, d, RECAP_HOUR);
      if (T <= now) continue;
      // Strictement avant 9h : un rappel prévu pile à 9h arrive par sa propre notification.
      const list = tasks.filter(t => overdueAt(t, T - 1)).sort((a, b) => a.title.localeCompare(b.title, 'fr'));
      if (!list.length) continue;
      const titles = list.map(t => t.title), k = list.length;
      out.push({
        kind: 'recap', at: T, n: k,
        title: recapTitle(k),
        body: titles.slice(0, 5).join(' · ') + (k > 5 ? ` · +${k - 5} autres` : ''),
        inboxList: titles.slice(0, 5),
        summaryText: k > 5 ? `+${k - 5} autres` : undefined,
        // Le titre fait partie de l'identifiant : si sa formulation change, les récaps déjà programmés sont remplacés.
        id: nid(`recap|${T}|${recapTitle(k)}|${titles.join('|')}`),
      });
    }
    return out;
  }

  const recapTitle = k => `Récap du matin : ${k} tâche${k > 1 ? 's' : ''} en attente`;

  // Réconciliation : compare les notifications voulues (want) avec celles déjà programmées
  // dans le téléphone (pending). Renvoie les identifiants à annuler et les notifications à ajouter.
  // Une notification programmée dont l'heure est passée n'est pas annulée : elle est en train d'arriver.
  // Une notification sans extra.at ne vient pas de cette version de l'appli : on n'y touche pas.
  function syncPlan(want, pending, now) {
    const wantIds = new Set(want.map(w => w.id)), pendIds = new Set(pending.map(p => p.id));
    return {
      cancel: pending.filter(p => !wantIds.has(p.id) && p.extra && p.extra.at > now).map(p => p.id),
      add: want.filter(w => !pendIds.has(w.id)),
    };
  }

  // Notifications affichées dans le volet à retirer : celles d'une tâche supprimée, faite,
  // ou qui n'est plus en retard (reportée). nmap : identifiant de notification → identifiant de tâche.
  // Une notification inconnue de nmap (le récap du matin, par exemple) reste affichée.
  function deliveredToRemove(delivered, tasks, nmap, now) {
    const ids = [];
    for (const n of delivered) {
      const tid = nmap[n.id]; if (!tid) continue;
      const t = tasks.find(x => x.id === tid);
      if (!t || t.done || status(t, now) !== 'over') ids.push(n.id);
    }
    return ids;
  }

  // Notifications à remettre dans le volet. Android le vide à chaque mise à jour de l'appli et à chaque redémarrage.
  // arrived : rappels déjà arrivés dont le téléphone garde la fiche (elle disparaît si on balaie ou touche la
  // notification) ; delivered : notifications affichées. Une fiche sans notification affichée = effacée par Android.
  // all (après une mise à jour) : toutes les tâches en attente, même balayées (choix de Sabine) ; sinon, seulement
  // les effacées. Une notification par tâche, celle du dernier rappel manqué. show : à afficher ; forget : fiches périmées.
  const ARRIVAL_DELAY = 2 * 60e3; // un rappel plus récent est peut-être encore en train d'arriver : on n'y touche pas
  function restorePlan(tasks, arrived, delivered, nmap, now, all) {
    const shown = new Set(delivered.map(n => n.id)), shownTasks = new Set(delivered.map(n => nmap[n.id]));
    const settled = when => when <= now - ARRIVAL_DELAY;
    const erased = arrived.filter(n => n.extra && settled(n.extra.at) && !shown.has(n.id));
    const show = [];
    for (const t of tasks) {
      if (status(t, now) !== 'over' || shownTasks.has(t.id)) continue;
      const r = t.rec ? null : t.rem.filter(x => x.at <= now).reduce((a, b) => b.at > a.at ? b : a);
      const w = taskNotification(t, r ? r.at : t.next, r);
      if (settled(w.at) && (all || erased.some(n => n.extra.taskId === t.id && n.extra.at === w.at))) show.push(w);
    }
    const back = new Set(show.map(w => w.id));
    return { show, forget: erased.filter(n => !back.has(n.id)).map(n => n.id) };
  }

  // Notification voulue → ce qu'attend le plugin de notifications du téléphone.
  // Seuls les rappels de tâche ont les boutons Fait / +1h / Demain (actionTypeId), pas le récap.
  function toNative(w, channelId) {
    return {
      id: w.id, title: w.title, body: w.body || undefined,
      largeBody: w.kind === 't' && w.body ? w.body : undefined,
      inboxList: w.inboxList, summaryText: w.summaryText,
      channelId, actionTypeId: w.kind === 't' ? 'rappel' : undefined,
      extra: { k: w.kind, taskId: w.taskId, at: w.at, n: w.n },
      schedule: { at: new Date(w.at), allowWhileIdle: true },
    };
  }

  // ---------- Format des données et migrations ----------
  // FORMAT_VERSION : numéro du format des données (stockage du téléphone et sauvegardes).
  // Pour changer le format : passer FORMAT_VERSION à N+1, ajouter MIGRATIONS[N] qui transforme
  // des données au format N en données au format N+1, et ajouter dans scripts/fixtures/
  // un exemple de sauvegarde au format N+1 (les anciens exemples ne sont jamais supprimés).
  // Un champ facultatif, qu'une ancienne version ignore sans risque (comme `journal` dans les
  // sauvegardes), ne change pas le format.
  const FORMAT_VERSION = 1;
  const MIGRATIONS = {
    // 1: o => { … ; return o; },   // format 1 → format 2
  };

  // Met des données lues (objet JSON) au format actuel, sans modifier l'objet reçu.
  // 'ok' : data au format actuel, from = format d'origine ;
  // 'newer' : données d'une version plus récente de l'appli, qu'on ne sait pas lire sans risque ;
  // 'bad' : illisible (numéro de format invalide, migration en échec, forme incorrecte).
  // Les données sans numéro de format sont lues comme du format 1 (le seul qui ait existé sans lui).
  function migrate(o, migrations = MIGRATIONS, target = FORMAT_VERSION) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return { state: 'bad' };
    const from = o.version == null ? 1 : o.version;
    if (!Number.isInteger(from) || from < 1) return { state: 'bad' };
    if (from > target) return { state: 'newer', from };
    let d = JSON.parse(JSON.stringify(o));
    try {
      for (let v = from; v < target; v++) {
        if (typeof migrations[v] !== 'function') return { state: 'bad' };
        d = migrations[v](d);
        d.version = v + 1;
      }
    } catch (e) { return { state: 'bad' }; }
    d.version = target;
    return isValidData(d) ? { state: 'ok', data: d, from } : { state: 'bad' };
  }

  // Lit le texte d'un fichier de sauvegarde. Tolère un BOM en tête (ajouté par certaines
  // applis mail). Renvoie { state: 'ok', data } (au format actuel), ou l'état 'newer' ou 'bad'.
  function parseBackup(text) {
    let o;
    try { o = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { return { state: 'bad' }; }
    return migrate(o);
  }
  // Le contenu a-t-il la forme des données MonMémo (sauvegarde ou stockage du téléphone) ?
  function isValidData(o) {
    return !!o && Array.isArray(o.tasks)
      && o.tasks.every(t => t && typeof t.id === 'string' && typeof t.title === 'string' && Array.isArray(t.rem));
  }

  // Lit le texte enregistré dans le téléphone au démarrage.
  // 'empty' : rien d'enregistré (première utilisation) ; 'ok' : données lisibles ;
  // 'bad' : il y a quelque chose mais c'est illisible ; 'newer' : écrit par une version
  // plus récente de l'appli. Dans ces deux cas l'appli ne doit surtout pas repartir
  // de zéro et réécrire par-dessus. Si 'ok', data est au format actuel (migré si besoin).
  function readStored(raw) {
    if (raw == null || raw === '') return { state: 'empty' };
    let o;
    try { o = JSON.parse(raw); } catch (e) { return { state: 'bad' }; }
    return migrate(o);
  }

  // ---------- Sauvegardes ----------
  // Contenu d'un fichier de sauvegarde (export manuel et copie automatique) : lisible par parseBackup.
  // journal : lignes du journal des actions, copiées avec les tâches.
  function backupObject(d, t, journal = []) {
    return { app: 'MonMémo', version: FORMAT_VERSION, exportedAt: new Date(t).toISOString(), lists: d.lists, tasks: d.tasks, journal };
  }
  // Copie automatique : un fichier par jour dans Documents/MonMemo du téléphone, réécrit à
  // chaque changement de la journée. On garde les AUTO_KEEP plus récents (jours avec changement).
  const AUTO_DIR = 'MonMemo';
  const AUTO_KEEP = 7;
  // Après une réinstallation de l'appli, Android lui interdit de réécrire le fichier du jour
  // créé par l'installation précédente : elle écrit alors à côté, sous le numéro 2 (puis 3…).
  const AUTO_NAME = /^MonMemo-auto-(\d{4}-\d{2}-\d{2})(?:-(\d+))?\.json$/;
  const autoBackupName = (t, n = 1) => `MonMemo-auto-${iso(t)}${n > 1 ? '-' + n : ''}.json`;
  // Parmi les noms de fichiers du dossier, les copies automatiques, de la plus récente à la plus ancienne
  // (même jour : le numéro le plus grand d'abord). Tout autre fichier (export, fichier personnel…) est ignoré.
  function autoBackupList(names) {
    const key = x => { const m = x.match(AUTO_NAME); return m[1] + '-' + String(m[2] || 1).padStart(4, '0'); };
    return names.filter(x => AUTO_NAME.test(x)).sort((a, b) => key(b) < key(a) ? -1 : key(b) > key(a) ? 1 : 0);
  }
  // Les copies automatiques à supprimer : celles au-delà des `keep` plus récentes.
  function autoBackupsToDelete(names, keep = AUTO_KEEP) {
    return autoBackupList(names).slice(keep);
  }
  // Jour d'une copie automatique d'après son nom (minuit, heure du téléphone).
  function autoBackupDay(name) {
    const [y, m, d] = name.match(/(\d{4})-(\d{2})-(\d{2})/).slice(1).map(Number);
    return new Date(y, m - 1, d).getTime();
  }

  // ---------- Journal des actions ----------
  // Une ligne par action (Fait, +1h, création…), gardée dans le téléphone pour analyser l'usage
  // de l'appli. Rangé à part des tâches (clé à part dans le téléphone) ; copié dans les
  // sauvegardes sous le champ facultatif `journal`, ignoré par les versions qui ne le connaissent pas.
  // Le journal a son propre numéro de format (JOURNAL_VERSION) ; un journal plus récent
  // que l'appli n'est jamais réécrit.
  const JOURNAL_VERSION = 1;
  const JOURNAL_DAYS = 183;  // environ 6 mois : les lignes plus anciennes sont effacées
  const JOURNAL_MAX = 3000;  // et au plus 3 000 lignes : les plus anciennes sont effacées
  // Garde les lignes récentes (JOURNAL_DAYS), dans l'ordre, au plus JOURNAL_MAX.
  const journalTrim = (entries, now) => entries.filter(x => x.at > now - JOURNAL_DAYS * D).slice(-JOURNAL_MAX);
  // ---------- Liste des tâches ----------
  // Première ligne non vide de la note, affichée en petit sous le titre ('' si pas de note).
  // « … » à la fin s'il y a d'autres lignes (quand la ligne est trop longue, l'écran la coupe aussi par « … »).
  function noteLine(note) {
    const lines = String(note || '').split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    return lines.length > 1 ? lines[0] + ' …' : lines[0];
  }
  // Titre raccourci pour le message en bas de l'écran (« Supprimée : … ») : max caractères au plus.
  function shortTitle(title, max = 40) {
    const t = String(title || '').trim();
    return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
  }
  // Balayage d'une ligne : le geste n'est reconnu qu'au-delà de SWIPE_START pixels, et
  // seulement s'il est franchement horizontal (sinon c'est un défilement de la liste).
  const SWIPE_START = 10, SWIPE_DONE = 0.4; // pixels ; part de la largeur de la ligne
  function swipeKind(dx, dy) {
    if (Math.abs(dx) < SWIPE_START && Math.abs(dy) < SWIPE_START) return null; // pas encore décidé
    return dx > 0 && Math.abs(dx) > 1.5 * Math.abs(dy) ? 'swipe' : 'other';
  }
  // Le doigt relâché après dx pixels sur une ligne de largeur width : la tâche est-elle faite ?
  const swipeDone = (dx, width) => width > 0 && dx >= SWIPE_DONE * width;

  // Type de rappel d'une tâche : 'repete', 'unique' (une ou plusieurs dates) ou 'aucun'.
  const taskKind = t => t.rec ? 'repete' : t.rem && t.rem.length ? 'unique' : 'aucun';
  const minutes = ms => Math.round(ms / 60000);
  // Une ligne du journal, à calculer AVANT de modifier la tâche.
  // a : action ('fait', 'plus1h', 'demain', 'reporter', 'supprimer', 'sauter' = supprimer
  // seulement l'occurrence en cours d'une tâche répétée, 'creer', 'modifier', 'rouvrir',
  // 'ouvrir', 'annuler' ; 'modifier' porte chg = ce qui a changé, voir editChanges). src : d'où vient l'action ('notification', 'liste' = case ronde ou
  // boutons de report d'une tâche en attente, 'balayage' = tâche balayée vers la droite,
  // 'ecran-tache', 'appui-long', 'faites', 'message' = bouton « Annuler » du message en bas
  // de l'écran). which : heure du rappel visé (action depuis une notification).
  // Lignes écrites ailleurs que par cette fonction (pas de tâche) : 'ouvrir-recap' (appui sur le
  // récap du matin, n = nombre de tâches listées), 'importer' (n = nombre de tâches) et
  // 'annuler' d'un import (undid: 'importer').
  // late : minutes écoulées depuis le rappel en retard visé (absent si la tâche n'est pas en retard).
  function journalEntry(a, t, src, now, which) {
    const e = { at: now, a, src, id: t.id, title: t.title, kind: taskKind(t) };
    const due = which || (status(t, now) === 'over' ? overAt(t, now) : null);
    if (due && due <= now) e.late = minutes(now - due);
    // Création : nombre de rappels, et dans combien de minutes arrive le premier.
    if (a === 'creer' && e.kind !== 'aucun') {
      if (!t.rec) e.nRem = t.rem.length;
      const first = t.rec ? t.next : Math.min(...t.rem.map(r => r.at));
      if (first != null) e.dans = minutes(first - now);
    }
    return e;
  }
  // Ce qu'une modification peut changer à une tâche (titre, note, rappels) : la ligne
  // « modifier » n'est écrite que si cette empreinte a changé.
  const editParts = t => ({ title: t.title, note: t.note || '', rem: (t.rem || []).map(r => ({ id: r.id, at: r.at })), rec: t.rec ? { ...t.rec } : null });
  const editPrint = t => { const p = editParts(t); return JSON.stringify([p.title, p.note, p.rem.map(r => r.at), p.rec]); };
  // Ce qui a changé entre deux empreintes de editParts, pour la ligne « modifier » (champ chg) :
  // 'titre', 'note', 'date', 'heure' (d'un rappel, ou de la tâche répétée), 'frequence' (tâche répétée),
  // 'nb-rappels' (rappel ajouté ou retiré), 'type-rappel' (aucun / à une date / répétée).
  // Seulement la nature du changement, jamais les valeurs (choix de Sabine).
  function editChanges(a, b) {
    const out = [], add = k => { if (!out.includes(k)) out.push(k); };
    if (a.title !== b.title) add('titre');
    if (a.note !== b.note) add('note');
    const kind = p => p.rec ? 'repete' : p.rem.length ? 'unique' : 'aucun';
    if (kind(a) !== kind(b)) add('type-rappel');
    else if (a.rec) {
      if (a.rec.time !== b.rec.time) add('heure');
      const rule = r => JSON.stringify({ ...r, time: null });
      if (rule(a.rec) !== rule(b.rec)) add('frequence');
    } else {
      for (const r of a.rem) {
        const x = b.rem.find(y => y.id === r.id);
        if (!x) continue;
        if (iso(r.at) !== iso(x.at)) add('date');
        if (hm(r.at) !== hm(x.at)) add('heure');
      }
      if (a.rem.some(r => !b.rem.some(y => y.id === r.id)) || b.rem.some(r => !a.rem.some(y => y.id === r.id))) add('nb-rappels');
    }
    return out;
  }
  // Ajoute une ligne et efface celles de plus de JOURNAL_DAYS jours.
  function journalAdd(entries, e, now) {
    return journalTrim([...entries, e], now);
  }
  // Lit le journal enregistré dans le téléphone.
  // 'empty' (rien encore), 'ok', 'bad' (illisible), 'newer' (écrit par une version plus récente).
  function journalRead(raw) {
    if (raw == null || raw === '') return { state: 'empty', entries: [] };
    let o;
    try { o = JSON.parse(raw); } catch (e) { return { state: 'bad', entries: [] }; }
    if (!o || !Array.isArray(o.entries) || typeof o.version !== 'number') return { state: 'bad', entries: [] };
    if (o.version > JOURNAL_VERSION) return { state: 'newer', entries: [] };
    return { state: 'ok', entries: o.entries };
  }
  // Les lignes du journal contenues dans une sauvegarde lue (aucune avant le format 2).
  // Une ligne mal formée est ignorée, sans refuser la sauvegarde.
  function backupJournal(o) {
    return Array.isArray(o && o.journal) ? o.journal.filter(e => e && Number.isFinite(e.at) && typeof e.a === 'string') : [];
  }
  // Réunit le journal du téléphone et celui d'une sauvegarde restaurée : rien n'est perdu
  // de part et d'autre, une ligne présente des deux côtés n'est gardée qu'une fois.
  function journalMerge(mine, other, now) {
    const key = e => e.at + '|' + e.a + '|' + e.id;
    const seen = new Set(mine.map(key));
    const all = [...mine, ...other.filter(e => !seen.has(key(e)) && seen.add(key(e)))];
    return journalTrim(all.sort((x, y) => x.at - y.at), now);
  }
  const journalStored = entries => JSON.stringify({ version: JOURNAL_VERSION, entries });
  // Contenu du fichier « Exporter le journal ». Chaque ligne reçoit aussi sa date lisible.
  function journalExport(entries, t) {
    const local = x => iso(x) + ' ' + hm(x);
    return { app: 'MonMémo', kind: 'journal', version: JOURNAL_VERSION, exportedAt: new Date(t).toISOString(),
      entries: entries.map(e => ({ quand: local(e.at), ...e, ...(e.occ ? { occurrence: local(e.occ) } : {}), ...(e.to ? { vers: local(e.to) } : {}) })) };
  }

  // ---------- Choix rapide du jour et de l'heure d'un rappel ----------
  const QUICK_DAYS = 6;                                                  // aujourd'hui + 5 jours
  const QUICK_TIMES = ['09:00', '11:00', '13:00', '15:00', '17:00', '19:00'];
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const fmt = (t, o) => new Intl.DateTimeFormat('fr-FR', o).format(t);
  // « 09:00 » → « 9h00 » ; short : « 9h » quand les minutes sont nulles.
  function timeLabel(time, short) {
    const [h, m] = (time || DEFAULT_TIME).split(':');
    return +h + 'h' + (short && m === '00' ? '' : m);
  }
  // Titre d'un jour dans la liste « À venir » (choix de Sabine, 30/12) : [« Demain », « mercredi 31 décembre »],
  // ou [« Vendredi », « 2 janvier »] au-delà de demain, pour ne pas écrire deux fois le jour de la semaine.
  function dayHeading(t, now) {
    const k = Math.round((mid(t) - mid(now)) / D);
    const full = fmt(t, { weekday: 'long', day: 'numeric', month: 'long' }), date = fmt(t, { day: 'numeric', month: 'long' });
    if (k === 0) return ["Aujourd'hui", full];
    if (k === 1) return ['Demain', full];
    return [cap(fmt(t, { weekday: 'long' })), date];
  }
  // Les jours proposés en boutons : { date: 'AAAA-MM-JJ', label: « Demain », sub: « jeu. 17 » }.
  function dayChoices(now) {
    return Array.from({ length: QUICK_DAYS }, (_, i) => {
      const t = at(now, i, 12);
      const label = i === 0 ? "Aujourd'hui" : i === 1 ? 'Demain' : cap(fmt(t, { weekday: 'long' }));
      return { date: iso(t), label, sub: fmt(t, { weekday: 'short', day: 'numeric' }) };
    });
  }
  // Un mois du calendrier « Autre jour… » (mo : 0 = janvier) : son nom, le nombre de cases vides avant
  // le 1er (semaines du lundi au dimanche) et ses jours. off : jour qu'on ne peut pas choisir, déjà passé
  // ou après le jour until (facultatif).
  function calendarMonth(y, mo, now, until) {
    const first = new Date(y, mo, 1, 12), today = iso(now);
    const days = Array.from({ length: new Date(y, mo + 1, 0).getDate() }, (_, i) => {
      const d = new Date(y, mo, i + 1, 12), date = iso(d.getTime());
      return { n: i + 1, date, label: fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }), off: date < today || !!until && date > until, weekend: d.getDay() % 6 === 0 };
    });
    return { title: cap(fmt(first, { month: 'long', year: 'numeric' })), lead: (first.getDay() + 6) % 7, days };
  }
  // Le rappel proposé d'office : demain à 9h.
  const defaultRem = now => ({ date: iso(at(now, 1, 12)), time: DEFAULT_TIME });
  // Résumé d'un rappel en toutes lettres : « jeudi 17 décembre à 17h00 ».
  function remSummary(date, time) {
    const [y, mo, d] = date.split('-').map(Number);
    return fmt(new Date(y, mo - 1, d, 12), { weekday: 'long', day: 'numeric', month: 'long' }) + ' à ' + timeLabel(time);
  }

  // ---------- Agenda (événements lus par un lien, en lecture seule) ----------
  // Le lien donne un fichier iCalendar (.ics). Seuls les événements ponctuels sont gardés : tout ce qui
  // appartient à une série (RRULE, RDATE), même une séance déplacée (RECURRENCE-ID), est écarté.
  const AGENDA_VERSION = 1;
  const AGENDA_DAYS = 30; // jours affichés à l'avance dans la liste (choix de Sabine, 30/12)
  const AGENDA_FRESH = H; // en dessous, l'agenda n'est pas relu quand l'appli revient à l'écran
  const AGENDA_OLD = D;   // au-delà, la liste prévient que l'agenda n'est plus à jour

  // Une adresse de fichier d'agenda : « webcal:// » vaut « https:// ». null si ce n'est pas un lien sécurisé.
  function agendaUrl(text) {
    const u = String(text || '').trim().replace(/^webcals?:\/\//i, 'https://');
    return /^https:\/\/[^\s/]+\/\S+$/i.test(u) ? u : null;
  }
  const zoneFormats = new Map(); // un seul par fuseau : les créer est lent, et un agenda a des milliers de dates
  function zoneFormat(zone) {
    if (!zoneFormats.has(zone)) {
      let f = null;
      try { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); }
      catch (e) { /* fuseau inconnu */ }
      zoneFormats.set(zone, f);
    }
    return zoneFormats.get(zone);
  }
  // Heure locale d'un fuseau (« Europe/Paris ») → instant. Fuseau inconnu : celui du téléphone.
  function zonedTime([y, mo, d, h, mi, s], zone) {
    const f = zoneFormat(zone);
    if (!f) return new Date(y, mo - 1, d, h, mi, s).getTime();
    const want = Date.UTC(y, mo - 1, d, h, mi, s);
    let t = want;
    for (let i = 0; i < 2; i++) { // la 2e fois corrige le décalage autour d'un changement d'heure
      const p = {};
      for (const x of f.formatToParts(t)) p[x.type] = +x.value;
      t += want - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    }
    return t;
  }
  // Valeur d'une date iCalendar : 20270105 (journée), 20270105T093000Z (UTC) ou 20270105T103000 (fuseau TZID).
  function icsDate({ value, params }) {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/.exec(value.trim());
    if (!m) return null;
    const p = m.slice(1, 7).map(x => +(x || 0));
    if (m[4] === undefined) return { t: new Date(p[0], p[1] - 1, p[2]).getTime(), allDay: true };
    const zone = m[7] ? 'UTC' : (/(?:^|;)TZID="?([^;"]+)/i.exec(params) || [])[1];
    return { t: zone ? zonedTime(p, zone) : new Date(p[0], p[1] - 1, p[2], p[3], p[4], p[5]).getTime(), allDay: false };
  }
  // Fin donnée par une durée (« P1D », « PT1H30M »).
  function icsAfter(start, value) {
    const m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
    if (!m) return start;
    const [w, d, h, mi, s] = m.slice(1).map(x => +(x || 0)), e = new Date(start);
    e.setDate(e.getDate() + 7 * w + d);
    return e.getTime() + h * H + mi * MIN + s * 1000;
  }
  const icsText = s => s.replace(/\\([\\;,nN])/g, (_, c) => /n/i.test(c) ? ' ' : c).replace(/\s+/g, ' ').trim();
  // Événements ponctuels d'un fichier iCalendar, par date : { id, title, place, start, end, allDay }.
  // end est exclu (une journée entière finit à minuit le lendemain). null si ce n'est pas un agenda complet.
  function parseIcs(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/).filter(l => l.trim());
    if (!lines.length || !/^BEGIN:VCALENDAR\s*$/i.test(lines[0]) || !/^END:VCALENDAR\s*$/i.test(lines[lines.length - 1])) return null;
    const out = [];
    let ev = null, inner = 0; // inner : dans un bloc interne à l'événement (une alarme), à ignorer
    for (const line of lines) {
      const m = /^([\w-]+)((?:;[^:;=]+=(?:"[^"]*"|[^":;]*))*):(.*)$/s.exec(line);
      if (!m) continue;
      const name = m[1].toUpperCase(), kind = m[3].trim().toUpperCase();
      if (name === 'BEGIN' && kind === 'VEVENT') { ev = {}; inner = 0; }
      else if (!ev) continue;
      else if (name === 'BEGIN') inner++;
      else if (name === 'END' && kind !== 'VEVENT') inner--;
      else if (name === 'END') { out.push(ev); ev = null; }
      else if (!inner && !ev[name]) ev[name] = { value: m[3], params: m[2] };
    }
    const single = e => !e.RRULE && !e.RDATE && !e['RECURRENCE-ID'] && !(e.STATUS && /^cancelled$/i.test(e.STATUS.value.trim()));
    return out.filter(e => e.DTSTART && single(e)).map(e => {
      const s = icsDate(e.DTSTART), end = e.DTEND && icsDate(e.DTEND);
      if (!s) return null;
      const to = end ? end.t : e.DURATION ? icsAfter(s.t, e.DURATION.value) : s.t;
      return {
        id: e.UID ? e.UID.value.trim() : 'sans-id-' + s.t,
        title: icsText((e.SUMMARY || { value: '' }).value) || '(sans titre)',
        place: icsText((e.LOCATION || { value: '' }).value),
        start: s.t, end: s.allDay ? Math.max(to, at(s.t, 1, 0)) : Math.max(to, s.t), allDay: s.allDay,
      };
    }).filter(Boolean).sort((a, b) => a.start - b.start);
  }
  // L'agenda gardé dans le téléphone : { version, url, readAt, events }. null s'il n'y en a pas ou s'il est illisible.
  // Un événement abîmé est ignoré : il ne doit pas empêcher l'affichage des tâches ni leurs rappels.
  function agendaRead(raw) {
    let o;
    try { o = JSON.parse(raw); } catch (e) { return null; }
    return o && o.version === AGENDA_VERSION && typeof o.url === 'string' && Number.isFinite(o.readAt) && Array.isArray(o.events)
      ? { ...o, events: o.events.filter(e => e && Number.isFinite(e.start) && Number.isFinite(e.end) && typeof e.title === 'string') } : null;
  }
  // Ce qui est gardé après une lecture : les événements terminés sont oubliés.
  const agendaKeep = (url, events, now) => ({ version: AGENDA_VERSION, url, readAt: now, events: events.filter(e => Math.max(e.end, e.start + 1) > now) });
  // Événements à montrer dans la liste, avec leur place (at) : un événement déjà commencé un autre jour est
  // rangé au début d'aujourd'hui. Un événement terminé n'apparaît plus.
  function agendaItems(events, now) {
    const lim = at(now, AGENDA_DAYS + 1, 0);
    return events.filter(e => Math.max(e.end, e.start + 1) > now && e.start < lim).map(e => ({ ...e, at: Math.max(e.start, mid(now)) }));
  }
  // « 10:30 – 11:15 », « Toute la journée », « Jusqu'au sam. 9 janv. » : lu sous le titre du jour.
  function eventWhen(e, now) {
    const last = Math.max(e.start, e.end - 1), day = // une fin à minuit appartient à la veille
      fmt(last, { weekday: 'short', day: 'numeric', month: 'short' });
    const today = mid(last) === mid(Math.max(e.start, mid(now))); // finit le jour où il est affiché
    if (e.allDay) return today ? 'Toute la journée' : "Jusqu'au " + day;
    const begun = e.start < mid(now); // commencé un autre jour
    if (today) return begun ? "Jusqu'à " + hm(e.end) : e.end > e.start ? hm(e.start) + ' – ' + hm(e.end) : hm(e.start);
    return (begun ? "Jusqu'au " : hm(e.start) + " jusqu'au ") + day + ' ' + hm(e.end);
  }

  // ---------- Notifications de l'agenda (choix de Sabine, 30/12) ----------
  // À 18h, les événements du lendemain ; le dimanche à 18h, un seul résumé, celui de la semaine qui commence.
  // Pas de notification pour un lendemain vide, sauf si l'agenda n'a pas pu être relu : il ne faut pas croire
  // à tort que la journée est libre. La semaine vide, elle, est annoncée.
  const AGENDA_HOUR = 18;
  const AGENDA_PLAN_DAYS = 14; // notifications préparées d'avance, si l'agenda ne peut plus être relu
  const AGENDA_LINES = 6;      // lignes d'événements par notification (Android n'en montre guère plus)
  const shortDay = t => fmt(t, { weekday: 'short', day: 'numeric' });

  // Moment d'un événement dans le résumé d'un jour (d : son début).
  function dayMoment(e, d) {
    const next = at(d, 1, 0);
    if (!e.allDay && e.start >= d) return hm(e.start);
    return !e.allDay && e.end < next ? "Jusqu'à " + hm(e.end) : 'Journée';
  }
  // Moment d'un événement dans le résumé de la semaine qui commence le jour d.
  function weekMoment(e, d) {
    const last = Math.max(e.start, e.end - 1), first = shortDay(e.start);
    if (e.start < d) return "Jusqu'au " + shortDay(last);
    if (mid(last) !== mid(e.start)) return first + ' au ' + shortDay(last);
    return e.allDay ? first : first + ', ' + hm(e.start);
  }
  // Notifications des prochains soirs, d'après la dernière lecture (readAt). Chacune : heure (at), limite d'affichage
  // si le téléphone était éteint (until), titre, lignes [en gras, texte], remarque (foot) et jour à ouvrir (day).
  function agendaPlan(events, readAt, now) {
    const out = [];
    for (let k = 0; k < AGENDA_PLAN_DAYS; k++) {
      const T = at(now, k, AGENDA_HOUR);
      if (T <= now) continue;
      const from = at(T, 1, 0), week = new Date(T).getDay() === 0, to = at(from, week ? 7 : 1, 0);
      const list = events.filter(e => e.start < to && Math.max(e.end, e.start + 1) > from);
      const old = T - readAt > AGENDA_OLD, n = list.length;
      if (!n && !week && !old) continue;
      const read = fmt(readAt, { weekday: 'long', day: 'numeric' }) + ' à ' + hm(readAt);
      const count = n ? `${n} événement${n > 1 ? 's' : ''}` : old ? 'aucun événement connu' : 'aucun événement ponctuel';
      const shown = n > AGENDA_LINES ? AGENDA_LINES - 1 : n;
      out.push({
        at: T, until: from,
        // La date est dite : la notification peut être lue le lendemain matin, où « Demain » seul serait trompeur.
        title: (week ? 'Ta semaine' : 'Demain, ' + shortDay(from)) + ' : ' + count,
        lines: list.slice(0, shown).map(e => [week ? weekMoment(e, from) : dayMoment(e, from), e.title + (week && e.allDay && e.end <= at(e.start, 1, 0) ? ' (journée)' : '')])
          .concat(n > shown ? [['', `+ ${n - shown} autres`]] : []),
        foot: old ? `Agenda lu ${read} : des ajouts récents peuvent manquer.` : '',
        day: iso(n ? Math.max(list[0].start, from) : from),
      });
    }
    return out;
  }
  // Lecture en arrière-plan : appelée par le module Android (plugins/agenda), sans l'interface. raw : l'agenda gardé
  // dans le téléphone ; text : le fichier reçu. Renvoie en texte ce qu'il doit garder et les notifications à prévoir,
  // ou null si le fichier n'est pas un agenda (rien ne change alors).
  function agendaBackground(raw, text, now) {
    const old = agendaRead(raw), events = old && parseIcs(text);
    if (!events) return null;
    const fresh = agendaKeep(old.url, events, now);
    return JSON.stringify({ store: JSON.stringify(fresh), plan: agendaPlan(fresh.events, now, now) });
  }

  root.MM = { agendaPlan, agendaBackground, AGENDA_FRESH, AGENDA_OLD, agendaUrl, parseIcs, agendaRead, agendaKeep, agendaItems, eventWhen, FORMAT_VERSION, MIGRATIONS, migrate, H, D, WD, DEFAULT_TIME, pad, mid, iso, hm, at, matches, occAfter, anchorFor, recLabel, norm, status, overAt, nextAt, overdueAt, markDone, skipOccurrence, sameRule, timeOn, lastDayFor, onceProblem, ruleOn, shiftSeries, changeRule, postpone, nid, desiredNotifications, syncPlan, deliveredToRemove, restorePlan, toNative, parseBackup, isValidData, readStored, backupObject, AUTO_DIR, AUTO_KEEP, autoBackupName, autoBackupList, autoBackupsToDelete, autoBackupDay, QUICK_TIMES, timeLabel, dayHeading, dayChoices, calendarMonth, defaultRem, remSummary, JOURNAL_VERSION, JOURNAL_DAYS, JOURNAL_MAX, taskKind, editParts, editPrint, editChanges, noteLine, shortTitle, SWIPE_START, SWIPE_DONE, swipeKind, swipeDone, journalEntry, journalAdd, journalRead, journalStored, journalExport, backupJournal, journalMerge };
})(typeof window !== 'undefined' ? window : globalThis);
