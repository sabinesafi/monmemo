# CLAUDE.md — MonMémo

Appli Android personnelle de Sabine : liste de tâches avec rappels. Pas de serveur,
pas de compte : les données restent sur le téléphone (export/import par fichier JSON).
Le LISEZMOI.md décrit l'installation ; ce fichier ne donne que les conventions.

## Pile technique (ne pas changer sans accord de Sabine)

- HTML/CSS/JS sans framework ni outil de build, emballé par Capacitor 8.
  Rester en Capacitor 8 : ne pas passer à Capacitor 9.
- Installer avec `npm ci`, jamais `npm install`. Pas de npm 12.
- Java 21. Refuser la mise à jour d'AGP que propose Android Studio.
- Ne pas lancer `npm audit fix --force` : la faille connue sur `tar`
  vient de `@capacitor/cli` (outil de développement, pas dans l'appli).
- Le dossier `android/` n'est pas versionné : il est régénéré par
  `npm run android:setup` puis mis à jour par `npm run android:sync`.

## Structure

- `www/index.html` : page et styles (variables de couleur dans `:root`).
- `www/app.js` : interface, stockage (Capacitor Preferences, clé `monmemo`),
  synchronisation des rappels.
- `www/logic.js` : logique pure, sans interface ni plugin, exposée dans `MM`.
  Toute logique testable va ici.
- `scripts/test-logic.mjs` : tests de la logique (Node `assert`).
- `scripts/test-app.mjs` : tests de `app.js` sur un faux téléphone (faux plugins,
  fausse page). Les deux sont lancés par `npm test`.
- `plugins/agenda` : petit module Android maison (Java, plugin Capacitor local `monmemo-agenda`) pour l'agenda en
  arrière-plan. Il n'est pas couvert par `npm test` : y mettre le moins de règles possible, elles vont dans `logic.js`.

## Rappels

Réconciliation : `MM.desiredNotifications(tasks, now)` calcule les notifications
voulues, `MM.syncPlan()` les compare à celles déjà programmées, et `doSync()`
dans app.js ne fait qu'appliquer ce plan (annuler les notifications en trop,
programmer les manquantes, retirer du volet celles que `MM.deliveredToRemove()`
désigne). Android vide le volet à chaque mise à jour et à chaque redémarrage : `restoreShade()` y remet ce que
`MM.restorePlan()` désigne (après une mise à jour, toutes les tâches en attente, même balayées ; sinon, seulement
les notifications effacées par Android). La mise à jour se reconnaît au repère `www/lib/install.js`, écrit par
`scripts/copy-libs.mjs`. Une tâche répétée n'a qu'une occurrence en cours (`base`, `next`) ; les
suivantes sont recalculées à partir de `rec`. « Supprimer seulement cette occurrence »
(`MM.skipOccurrence`) passe à la suivante sans cocher la tâche. Changer le jour ou l'heure du
prochain rappel demande la portée : « Seulement cette fois » change `next` seul, « Toute la série » change `rec`
(`MM.shiftSeries`) ; changer la fréquence vaut toujours pour toute la série, sans question. La liste des tâches fait foi : on ne modifie jamais les
notifications directement, on modifie les tâches puis on resynchronise.

## Agenda

Événements ponctuels de l'agenda, en lecture seule, mêlés aux tâches dans « À venir » (30 jours). Ils viennent d'un
lien de partage vers un fichier iCalendar, collé dans menu ⋮ › « Agenda Proton » et lu avec `CapacitorHttp`
(au lancement, et au retour dans l'appli après une heure). `MM.parseIcs()` écarte toute série, même une séance
déplacée. Clé `monmemo-agenda`, à part des tâches. Le lien donne accès à tout l'agenda : ne jamais le mettre, ni les
événements, dans les sauvegardes de l'appli, le journal, un message d'erreur ou le dépôt. (La sauvegarde Google d'Android les
contient, comme les tâches : accepté par Sabine le 30/12.) `loggingBehavior: "none"` dans `capacitor.config.json` :
sinon Capacitor écrit le lien et l'agenda dans le journal d'Android (logcat). Pour déboguer, l'enlever le temps d'un
essai sans le commiter, ou inspecter la page depuis Chrome (`chrome://inspect`).

Notifications de l'agenda (tâches et agenda ont des mécanismes séparés) : `MM.agendaPlan()` prépare celles des 14
prochains soirs (18h, le lendemain ; le dimanche, un seul résumé, la semaine). Le module les affiche à l'heure, relit
l'agenda toutes les 3 heures environ et à 17h30 et 17h45 sans ouvrir l'appli, et refait le programme en exécutant
`MM.agendaBackground()` de `logic.js` dans une page invisible. Le lien de Proton peut donner une copie ancienne, refaite
seulement après une lecture : l'appli (`readAgendaAgain`) et le module (alarme de 17h45) relisent donc une 2e fois peu après.
Le module n'écrit rien dans le journal d'Android, et crée lui-même la catégorie de notifications « Agenda ».

## Règles

- Dépôt public : aucune information personnelle dans le code, les commits ou les PR
  (modèle de téléphone, contenu ou nombre de ses tâches, chemins de son ordinateur…).
  Écrire « le téléphone », et des exemples inventés dans les tests.
- `npm test` doit passer avant toute pull request.
- Pas de commit « tmp » ou « wip » dans une pull request : les regrouper avant de la proposer.
- Toute fonctionnalité visible ajoutée ou modifiée met à jour `RECETTE.md`
  (catalogue numéroté des vérifications sur le téléphone).
- Chaque PR qui touche l'appli dit à Sabine, en termes simples, quels éléments
  de l'interface risquent d'avoir un bug et quoi vérifier sur le téléphone, avec
  les numéros de `RECETTE.md`. S'il n'y a pas de risque, le dire explicitement.
- Tout bug corrigé ajoute un test qui l'aurait détecté.
- Toute nouvelle règle métier arrive avec son test.
- Factoriser à partir de la 3e répétition ; la lisibilité passe avant la concision.
- Couleurs : bleu-violet pour les actions (`--pri`), violet pour les tâches non
  honorées (`--late`). Jamais de rouge ni d'orange.
- Format des données : `MM.FORMAT_VERSION` dans logic.js (stockage et sauvegardes).
  Tout changement de format : passer à N+1, ajouter `MM.MIGRATIONS[N]` (format N → N+1)
  avec ses tests, et ajouter `scripts/fixtures/sauvegarde-vN+1.json` et
  `telephone-vN+1.json`. Ne jamais modifier ni supprimer les exemples existants :
  `npm test` vérifie que toutes les anciennes sauvegardes restent lisibles.
  Ajouter un champ facultatif, ignoré sans risque par les anciennes versions, ne change
  pas le format. Changer de format seulement si une ancienne version lirait mal les données.
- Des données d'un format plus récent que l'appli ne sont jamais lues ni écrasées
  (bandeau au démarrage, refus à l'import).
- Journal des actions (clé `monmemo-journal`, `MM.journalEntry`) : une ligne par action
  sur une tâche, gardée 6 mois et 3 000 lignes au plus, exportée par le menu ⋮ pour
  analyser l'usage. Il a son propre format (`MM.JOURNAL_VERSION`) dans le téléphone.
  Il est aussi copié dans les sauvegardes (champ facultatif `journal`, format 1 inchangé) ;
  restaurer une sauvegarde réunit son journal à celui du téléphone (`MM.journalMerge`),
  sans rien effacer. Les écritures du journal passent l'une après l'autre (`journalChain`). Toute nouvelle action
  de l'interface sur une tâche ajoute sa ligne au journal.

## Mode de travail

Sabine n'est pas développeuse. Claude fait les modifications par pull request,
Sabine relit et fusionne, puis sur son ordinateur :

1. `git pull`
2. `npm test`
3. Avant d'installer : export de sauvegarde (point 1 de `RECETTE.md`).
4. `npm run android:sync`
5. Android Studio en ouvrant le dossier `android/` (pas la racine du dépôt),
   puis ▶ sur le téléphone.
6. Vérifier les points de `RECETTE.md` que la PR signale comme à risque.

Quand Sabine doit faire une manipulation technique : en français, une étape à
la fois, et attendre son retour avant la suivante.

Quand un choix se présente, expliquer les enjeux à Sabine en termes simples
(ce que chaque option implique, les risques), puis recommander une option.
