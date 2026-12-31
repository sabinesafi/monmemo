# Recette de MonMémo

Catalogue des vérifications à faire sur le téléphone, numérotées.
Ce n'est pas un rituel : l'usage quotidien de l'appli repère la plupart des bugs.

- **Toujours**, avant d'installer une nouvelle version : la sauvegarde (point 1).
- **Quand une mise à jour comporte un risque**, Claude le signale dans la pull request
  et indique les numéros des points à vérifier (par exemple « 3.4 et 4.3 »).
- **Le parcours complet** (points 2 à 5, environ 15 minutes) reste possible
  pour une grosse mise à jour.

Si un point ne se passe pas comme écrit, noter son numéro et ce qui s'est passé
à la place, puis le signaler à Claude.

Les tâches de test commencent toutes par « Test » pour les reconnaître.

---

## 1. Sauvegarde, avant chaque installation

- [ ] 1.1 Menu ⋮ › « Exporter mes données » : la fenêtre de partage s'ouvre.
      S'envoyer le fichier `MonMemo-sauvegarde-AAAA-MM-JJ.json` par mail.
- [ ] 1.2 Le mail est bien arrivé, avec le fichier joint.

## Parcours complet (facultatif)

### 2. Lancement

- [ ] 2.1 L'icône de MonMémo sur l'écran d'accueil du téléphone est la bonne (logo sur fond bleu-violet).
- [ ] 2.2 À l'ouverture, l'écran de lancement est bleu-violet avec le logo
      (pas l'image par défaut de Capacitor).
- [ ] 2.3 La liste s'affiche avec la date du jour en haut, et mes tâches habituelles sont là.
- [ ] 2.4 Menu ⋮ › « Tâches faites » : en bas de l'écran, le numéro de version est celui attendu.
      Revenir avec ←.

### 3. Tâches dans l'appli

- [ ] 3.1 Bouton + › appuyer sur « Enregistrer » (en haut à droite) sans titre :
      le message « Le titre est obligatoire » apparaît.
- [ ] 3.2 Titre « Test retard », choisir « Aujourd'hui » › « Autre heure… »,
      mettre une heure **déjà passée** › Enregistrer.
      Le message « Tâche créée » apparaît et la tâche est dans « En attente », en violet.
- [ ] 3.3 Ouvrir « Test retard », changer le titre en « Test retard 2 », ajouter une note › Enregistrer.
      La liste montre le nouveau titre et, en petit dessous, la première ligne de la note.
- [ ] 3.4 Cocher le rond à gauche de « Test retard 2 » : la ligne glisse vers la droite et « ✓ Fait »
      s'affiche environ une demi-seconde, comme pour un balayage (20.6). Puis elle disparaît de la liste,
      un message « Fait : … » s'affiche avec « Annuler ».
      Appuyer sur « Annuler » (dans les 5 secondes) : la tâche revient.
- [ ] 3.5 La cocher à nouveau. Menu ⋮ › « Tâches faites » : elle y est.
      Appuyer sur « Rouvrir » : elle revient dans la liste principale.
- [ ] 3.6 Dans la liste, sous « Test retard 2 » : « Autre… » › « Dans 1 heure » :
      elle passe dans « À venir », à l'heure prévue.
- [ ] 3.7 Ouvrir « Test retard 2 » › ⋮ › « Supprimer la tâche » :
      retour à la liste, sans fenêtre de confirmation. Elle a disparu, avec « Annuler » proposé. Ne pas annuler.
- [ ] 3.8 Bouton + : seulement deux choix, « À une date » et « Répéter » (plus de « Aucun »).
      Revenir à la liste : plus de section « Sans rappel ».
- [ ] 3.9 Bouton + › « Test répété », choisir « Répéter » › « Tous les jours »,
      heure : **dans 5 minutes** (retenir cette heure, elle resservira au point 4).
      Avant d'enregistrer, la bulle violette dit « Tous les jours à …h… », « Prochain rappel »
      et « Aujourd'hui … » en grand.
      Enregistrer : la tâche est dans « À venir » avec ↻.

### 4. Notifications

Préparer trois tâches « Test A », « Test B », « Test C », avec un rappel aujourd'hui
à la même heure que « Test répété » (« Aujourd'hui » › « Autre heure… »).
Puis quitter l'appli avec le bouton d'accueil du téléphone, et attendre l'heure.

- [ ] 4.1 Les quatre rappels arrivent (« Test répété », A, B et C) :
      en bandeau en haut de l'écran, **sans son ni vibration**, avec la petite icône MonMémo.
- [ ] 4.2 Chaque notification a les trois boutons « Fait », « +1h », « Demain ».
- [ ] 4.3 « Test A » › « Fait » : la notification disparaît.
      (L'appli s'ouvre un court instant puis se remet en arrière-plan : c'est connu.)
- [ ] 4.4 « Test B » › « +1h ». « Test C » › « Demain ».
- [ ] 4.5 « Test répété » › « Fait ».
- [ ] 4.6 Ouvrir l'appli et vérifier :
      « Test A » est dans « Tâches faites » ;
      « Test B » est dans « À venir » dans environ une heure ;
      « Test C » est dans « À venir » sous « Demain », à la même heure ;
      « Test répété » est toujours dans « À venir », prochain rappel demain.

### 5. Retour à la normale par l'import

Ceci vérifie l'import **et** efface toutes les tâches de test d'un coup.
⚠ À faire seulement si aucune vraie tâche n'a été modifiée depuis le point 1.1
(sinon, supprimer les tâches « Test » à la main et passer ce point).

- [ ] 5.1 Enregistrer dans le téléphone le fichier reçu par mail au point 1.2.
- [ ] 5.2 Menu ⋮ › « Importer une sauvegarde » › choisir ce fichier.
      Le fichier n'est pas grisé. La fenêtre « Importer cette sauvegarde ? » annonce
      le nombre de tâches (faites comprises) et la date d'aujourd'hui.
- [ ] 5.3 « Remplacer mes données » : les tâches de test ont disparu, mes vraies tâches sont là.
- [ ] 5.4 Fermer complètement l'appli (la balayer depuis les applis récentes), la rouvrir :
      tout est encore là.

---

## Autres vérifications

À faire quand une mise à jour touche le sujet.

### 6. Récap du matin

- [ ] 6.1 Un matin où au moins une tâche est en attente avant 9h, à 9h arrive une notification
      « Récap du matin : N tâche(s) en attente » avec leurs titres.
      L'appui dessus ouvre la liste.

### 7. Notifications, autres cas

- [ ] 7.1 Appuyer sur le texte d'une notification (pas sur un bouton) ouvre la tâche concernée.
- [ ] 7.2 Laisser une notification dans le volet, puis cocher la tâche depuis l'appli :
      la notification disparaît du volet.
- [ ] 7.3 Reporter depuis l'appli à une date choisie (dans la liste, « Autre… » › « Ou choisir ») :
      la tâche passe dans « À venir » à la date choisie.
- [ ] 7.4 Les autres répétitions s'affichent correctement dans le résumé avant d'enregistrer :
      « Chaque semaine », « Toutes les X semaines », « Chaque mois, même date »,
      « Chaque mois, le N-ième jour ».
- [ ] 7.5 Après un redémarrage du téléphone, un rappel programmé arrive quand même.
- [ ] 7.6 Avant d'installer une mise à jour, laisser deux tâches « Test » en attente, balayer la notification de l'une
      et garder l'autre. Après l'installation et l'ouverture de l'appli, attendre 10 secondes : les **deux** notifications
      sont dans le volet, une par tâche, sans son ni bandeau, avec « Fait », « +1h » et « Demain ».
- [ ] 7.7 Ensuite, balayer une de ces notifications, fermer l'appli et la rouvrir : elle ne revient pas
      (elle reviendra à la prochaine mise à jour si la tâche est toujours en attente).
- [ ] 7.8 « Fait » sur une notification remise : la tâche est cochée et la notification disparaît.
- [ ] 7.9 Après un redémarrage du téléphone, ouvrir l'appli : les notifications qui étaient dans le volet reviennent,
      pas celles qui avaient été balayées.

### 8. Bandeaux d'autorisation

- [ ] 8.1 Désactiver les notifications de MonMémo dans Paramètres › Applications › MonMémo ›
      Notifications, revenir dans l'appli : le bandeau « Notifications désactivées » apparaît.
      Les réactiver dans les Paramètres, revenir : le bandeau disparaît.
- [ ] 8.2 Si le bandeau « Alarmes exactes désactivées » apparaît, « Ouvrir le réglage » mène
      au bon réglage ; après l'avoir activé et être revenue, le bandeau disparaît.

- [ ] 8.3 (Cas rare, ne pas provoquer.) Si le bandeau « Les rappels n'ont pas pu être mis à jour »
      apparaît : appuyer sur « Réessayer ». S'il disparaît, tout va bien. S'il reste,
      prévenir Claude ; en attendant, certains rappels risquent de ne pas arriver.

### 9. Affichage

- [ ] 9.1 En mode sombre du téléphone, tout reste lisible.
- [ ] 9.2 Aucune couleur rouge ou orange nulle part.
- [ ] 9.3 Le bouton retour du téléphone : depuis une tâche ouverte, il ramène à la liste ;
      depuis la liste, il met l'appli en arrière-plan.

### 10. Import d'un mauvais fichier

- [ ] 10.1 Choisir un fichier qui n'est pas une sauvegarde (une photo, par exemple) :
      le message « Ce fichier n'est pas une sauvegarde MonMémo valide » apparaît
      **tout de suite** (pas une minute plus tard), et rien n'est remplacé.

### 12. Erreur inattendue (cas rare, ne pas provoquer)

- [ ] 12.1 Si un message « Erreur inattendue : … » apparaît en bas de l'écran,
      noter (ou prendre en photo) le texte et ce qui venait d'être fait, et le transmettre à Claude.

### 11. Tâches illisibles au démarrage (cas rare, ne pas provoquer)

Si un jour le bandeau « Tes tâches n'ont pas pu être lues » apparaît en haut de la liste :

- [ ] 11.1 Ne rien créer ni modifier : tant que le bandeau est là, rien n'est enregistré
      (un message « Non enregistré » le rappelle). Les rappels déjà programmés continuent d'arriver.
- [ ] 11.2 Fermer complètement l'appli (la balayer depuis les applis récentes), la rouvrir.
      Si le bandeau a disparu, tout est rentré dans l'ordre.
- [ ] 11.3 S'il revient : importer la dernière sauvegarde (point 5.2). Le bandeau disparaît
      et les tâches de la sauvegarde sont là. Prévenir Claude dans tous les cas :
      une copie des données illisibles est gardée dans le téléphone.

### 13. Données d'une version plus récente (cas rare, ne pas provoquer)

Cela ne peut arriver que si une version plus ancienne de MonMémo est réinstallée
par-dessus une plus récente, ou si une sauvegarde faite par une version plus récente est importée.

- [ ] 13.1 Si le bandeau « Tes tâches ont été enregistrées par une version plus récente
      de MonMémo » apparaît : ne rien créer ni modifier, réinstaller la dernière version
      et prévenir Claude. Rien n'est effacé, les rappels déjà programmés continuent d'arriver.
- [ ] 13.2 Si l'import affiche « Cette sauvegarde vient d'une version plus récente de MonMémo » :
      rien n'a été remplacé. Installer d'abord la dernière version de l'appli, puis réimporter.

### 14. Copie automatique dans le téléphone

MonMémo écrit lui-même une copie de tes données, une par jour où quelque chose change,
dans le dossier Documents/MonMemo du téléphone. Il garde les 7 plus récentes.

- [ ] 14.1 Modifier une tâche « Test », puis ouvrir l'appli « Mes fichiers » ›
      Stockage interne › Documents › MonMemo : un fichier `MonMemo-auto-AAAA-MM-JJ.json`
      à la date du jour est présent.
- [ ] 14.2 Menu ⋮ › « Restaurer une copie automatique » : la liste montre « Aujourd'hui »
      en premier, avec le bon nombre de tâches (puis les jours précédents, s'il y en a).
- [ ] 14.3 Toucher « Aujourd'hui » : la fenêtre « Importer cette sauvegarde ? » annonce le
      même nombre de tâches. Appuyer sur « Annuler » : rien ne change.
- [ ] 14.4 Menu ⋮ › « Importer une sauvegarde », aller dans Documents › MonMemo et choisir
      le fichier du jour : même fenêtre, même nombre de tâches. Appuyer sur « Annuler ».
- [ ] 14.5 Aucun message « La copie automatique n'a pas pu être faite » ne s'affiche à l'ouverture de l'appli.
- [ ] 14.6 Après une réinstallation (désinstaller puis ▶) : toujours aucun message, et
      « Restaurer une copie automatique » montre une copie « Aujourd'hui ». Les copies
      d'avant la réinstallation restent dans Documents › MonMemo ; l'appli ne les voit plus
      et ne les efface pas (on peut les supprimer à la main avec « Mes fichiers »).

### 15. Sauvegarde Google d'Android

Android copie aussi les données de MonMémo vers ton compte Google, environ une fois par jour
(téléphone inactif, en Wi-Fi). Seule la dernière copie est gardée. Elle est remise en place
automatiquement quand l'appli est réinstallée, ou sur un nouveau téléphone.

- [ ] 15.1 Dans les Paramètres du téléphone, la sauvegarde Google est activée
      (Claude donne le chemin exact, qui peut varier selon la version d'Android).
- [ ] 15.2 Remise en place de la sauvegarde Google : test à faire une fois, pas à pas avec Claude
      (il demande l'ordinateur et le câble USB).

### 16. Création d'un rappel

- [ ] 16.1 Bouton + : « À une date » est choisi, avec « Demain » et « 9h » en bleu-violet.
      En dessous, une bulle violette, avec une cloche et une pointe vers les boutons, dit
      « Tu recevras le rappel » et « jeudi 17 décembre à 9h00 » en grand (avec la date de demain).
- [ ] 16.2 Les jours proposés vont d'aujourd'hui à dans 5 jours, chacun avec son jour de la
      semaine (« Vendredi · ven. 18 »…). En faisant défiler la ligne vers la gauche,
      « Autre jour… » apparaît au bout.
- [ ] 16.3 Appuyer sur « 17h » puis sur un autre jour : la bulle change et s'éclaire brièvement à chaque appui.
      Choisir aujourd'hui et une heure déjà passée : elle dit « Rappel déjà passé ».
- [ ] 16.4 « Autre heure… » ouvre l'horloge du téléphone ; choisir 10:30 :
      le bouton affiche « 10h30 » et le résumé « à 10h30 ».
- [ ] 16.5 « Autre jour… » ouvre un calendrier **au milieu de l'écran**. Passer au mois suivant avec la flèche,
      toucher un jour : en haut de la fenêtre, le jour de la semaine et la date s'affichent en toutes lettres.
      Les jours déjà passés sont grisés. La fenêtre ne propose **pas d'heure**. « Choisir ce jour » :
      le bouton du jour affiche la date, l'heure choisie avant reste la même, et le résumé dit les deux.
      Rouvrir le calendrier, toucher un autre jour puis « Annuler » : rien n'a changé.
- [ ] 16.6 « + Ajouter un autre rappel » : le premier rappel se replie en une ligne
      sur fond violet clair (« Rappel 1 : … · Modifier »), et un rappel 2 s'ouvre sur Demain 9h.
      Toucher la ligne du rappel 1 la rouvre, et le rappel 2 se replie.
- [ ] 16.7 Avec deux rappels, le × en retire un ; le dernier rappel n'a pas de ×. Enregistrer : la tâche a bien ses rappels aux bons moments.
- [ ] 16.8 La croix ✕ (en haut à gauche) revient à la liste sans rien enregistrer. « Enregistrer » est en haut
      à droite et reste visible quand on fait défiler l'écran ou que le clavier est ouvert.
- [ ] 16.9 « Ajouter une note » (sous le titre) : un appui ouvre le champ et le clavier. Écrire deux lignes,
      appuyer sur « Note » : le champ se referme et la note s'affiche **en entier** (toutes les lignes). Enregistrer,
      rouvrir la tâche : la note est affichée en entier, et « Modifier » ouvre le champ.
- [ ] 16.10 Ouvrir une tâche à une date : « Jour » et « Heure » sont visibles tout de suite. Le menu ⋮ (en haut à droite)
      propose « Marquer comme faite » et « Supprimer la tâche » ; un appui à côté le referme sans rien faire d'autre,
      et sans perdre ce qui a été saisi. Une nouvelle tâche n'a pas de menu ⋮. Changer le jour › « Enregistrer » : la tâche est reportée.
- [ ] 16.11 Sur une tâche existante, toucher le titre puis la note : avec le clavier ouvert, le champ
      où l'on écrit reste visible, et rien ne s'affiche juste au-dessus du clavier.
- [ ] 16.12 Depuis la liste, ouvrir une nouvelle tâche avec +, attendre le clavier, puis ✕. Recommencer une dizaine
      de fois : le champ du titre est toujours entier sous l'en-tête (au pire, il se replace aussitôt).

### 17. Appui long sur une tâche

- [ ] 17.1 Rester appuyée environ une demi-seconde sur une tâche « Test » de la liste :
      la ligne se colore en violet clair et un bouton « Supprimer » apparaît dedans.
      La tâche ne s'ouvre pas, et aucun texte n'est sélectionné.
- [ ] 17.2 Toucher ailleurs (une autre tâche, le +…) : le bouton disparaît, et rien d'autre ne se passe.
      Le bouton retour du téléphone le fait aussi disparaître.
- [ ] 17.3 Faire défiler la liste en posant le doigt sur une tâche : aucun bouton n'apparaît.
- [ ] 17.4 Appui long puis « Supprimer » : la tâche disparaît tout de suite, sans fenêtre de confirmation,
      avec « Supprimée : (titre de la tâche) Annuler ». « Annuler » la remet.
      (Pour une tâche répétée, une fenêtre demande d'abord : voir 19.)

### 18. Journal des actions

Le journal n'affiche rien dans l'appli : on le vérifie en l'exportant.

- [ ] 18.1 Menu ⋮ : « Exporter le journal » apparaît sous « Exporter mes données ».
- [ ] 18.2 Créer une tâche « Test journal » avec un rappel dans 2 minutes, attendre la notification,
      appuyer sur « +1h ». Puis dans l'appli, cocher « Test journal » et appuyer sur « Annuler ».
- [ ] 18.3 Ouvrir « Test journal » et appuyer sur « Enregistrer » sans rien changer.
      Puis l'ouvrir à nouveau, changer le titre en « Test journal 2 » › Enregistrer.
- [ ] 18.4 Menu ⋮ › « Exporter le journal » : la fenêtre de partage s'ouvre avec le fichier
      `MonMemo-journal-AAAA-MM-JJ.json`. S'envoyer le fichier.
- [ ] 18.5 Le fichier contient, dans l'ordre : « creer », « plus1h » (avec « notification »),
      « fait » (avec « liste »), « annuler », puis **un seul** « modifier » (titre « Test journal 2 »),
      chacun avec l'heure.
- [ ] 18.6 « Exporter mes données » fonctionne toujours comme avant (point 1).
- [ ] 18.7 Menu ⋮ › « Restaurer une copie automatique » › la copie d'aujourd'hui › « Remplacer mes données »,
      puis « Annuler » dans le message en bas. Exporter le journal à nouveau : les lignes de 18.5
      sont toujours là, chacune une seule fois, suivies de « importer » et « annuler ».
- [ ] 18.8 Le lendemain matin, s'il y a un récap de 9h : appuyer dessus. Dans le journal exporté
      ensuite, une ligne « ouvrir-recap » donne le nombre de tâches du récap.
      (Un récap programmé avant l'installation peut ne pas avoir ce nombre : vérifier un jour plus tard.)

### 19. Tâche répétée : cette fois seulement, ou toute la série

Créer une tâche « Test série » répétée tous les jours, à une heure qui n'est pas encore passée aujourd'hui.

- [ ] 19.1 Appui long sur « Test série » › « Supprimer » : une petite fenêtre s'ouvre **au milieu de l'écran**,
      avec le titre de la tâche, sa fréquence et son prochain rappel, puis trois boutons l'un sous l'autre :
      « Seulement cette fois », « Toute la série » et « Annuler ». « Annuler » ne change rien.
- [ ] 19.2 Appui long › « Supprimer » › « Seulement cette fois » : la tâche reste dans la liste,
      son prochain rappel est demain à la même heure, et le message en bas dit
      « Occurrence supprimée. Prochain rappel : demain … ». Elle n'apparaît pas dans « Tâches faites ».
      « Annuler » remet le rappel d'aujourd'hui.
- [ ] 19.3 Ouvrir « Test série » (tous les jours) : sous la fréquence, les boutons d'heure (pas de jour), et la bulle
      « Prochain rappel ». Il n'y a plus de bouton « Reporter ». Choisir une autre heure › « Enregistrer » : une petite
      fenêtre « Ce changement vaut pour… » s'ouvre au milieu de l'écran, et chaque choix dit son résultat.
      « Annuler » revient à l'écran sans rien enregistrer ni perdre le choix.
- [ ] 19.4 Ouvrir « Test série » › ⋮ › « Supprimer la tâche » : la même fenêtre qu'en 19.1. « Toute la série » supprime la tâche,
      avec « Supprimée : (titre de la tâche) Annuler ».
- [ ] 19.5 Pour une tâche non répétée, « Supprimer » agit tout de suite, sans fenêtre, avec « Annuler » dans la liste
      (17.4 pour l'appui long, 3.7 depuis l'écran de la tâche).
- [ ] 19.6 Menu ⋮ › « Exporter le journal » : une ligne « sauter » donne l'occurrence supprimée
      (« occurrence ») et le rappel suivant (« vers »).
- [ ] 19.7 Dans une liste assez longue pour défiler, descendre tout en bas et ouvrir la dernière tâche :
      l'écran de la tâche s'ouvre **en haut** (on voit « ← Tâche » et le titre). Même chose avec le bouton +.
- [ ] 19.8 Toujours avec la liste défilée vers le bas : ouvrir une tâche, puis revenir à la liste
      (← ou bouton retour du téléphone) : la liste est **au même endroit** qu'avant, pas tout en haut.

- [ ] 19.9 « Test série » : changer l'heure (encore à venir aujourd'hui) › « Enregistrer » › « Seulement cette fois » :
      dans la liste, le rappel d'aujourd'hui a la nouvelle heure. « Annuler » le remet. Recommencer sans annuler,
      puis rouvrir : une phrase « Reporté cette fois. D'habitude : … » rappelle l'heure de la série.
      La cocher : le rappel suivant est à l'heure habituelle.
- [ ] 19.10 Créer « Test hebdo », répétée chaque semaine, le jour de demain. L'ouvrir : sous la fréquence, seulement
      les heures, puis la bulle avec « Changer le jour » sous la date. L'appuyer : le calendrier s'ouvre sur le jour
      prévu, sans choix d'heure, et les jours à partir du rappel suivant sont grisés. « Annuler » ne change rien. Recommencer, choisir
      après-demain › « Choisir ce jour » (la bulle change) › « Enregistrer » › « Toute la série » : la liste dit le
      nouveau jour après ↻.
- [ ] 19.11 « Test hebdo » : changer seulement le titre, puis seulement la fréquence : « Enregistrer » ne pose pas de
      question. Pour la fréquence, une phrase dit que le changement vaut pour toute la série.
- [ ] 19.12 Un rappel déplacé avec « Seulement cette fois » arrive bien à la nouvelle heure (le mettre dans 2 minutes),
      et pas à l'ancienne.
- [ ] 19.13 Créer « Test retard série », tous les jours, dans 2 minutes, et attendre qu'elle passe « En attente ».
      L'ouvrir, choisir une autre heure **déjà passée** aujourd'hui › « Enregistrer » › « Toute la série » (la fenêtre
      dit que le rappel en attente reste à cocher) : la tâche reste « En attente ». La cocher : le rappel suivant est
      demain à la nouvelle heure.
- [ ] 19.14 « Test hebdo » : noter le prochain rappel, puis passer à « Toutes les X semaines » (2) sans changer le jour :
      la bulle garde la même date. Enregistrer : la liste aussi.

### 20. Liste des tâches : « En attente », note, report, balayage

Créer « Test attente » avec un rappel **déjà passé** aujourd'hui, et une note de deux lignes
(une première ligne longue, qui dépasse la largeur de l'écran, puis une deuxième ligne).

- [ ] 20.1 La section du haut s'appelle « En attente » (plus « Non honorées »), toujours en violet.
      Quand elle est vide, elle dit « Rien en attente. ».
- [ ] 20.2 Sous « Test attente », la première ligne de la note s'affiche en petit, coupée par « … »
      au bord de l'écran. La deuxième ligne n'apparaît pas. Le mot « Note » n'apparaît plus.
      Avec une note de deux lignes **courtes**, la première ligne se termine aussi par « … ».
- [ ] 20.3 Sous « Test attente », trois boutons : « +1h », « Demain », « Autre… ».
      Les tâches des autres sections n'en ont pas.
- [ ] 20.4 « +1h » : la tâche passe dans « À venir », une heure plus tard, avec
      « Reporté à … Annuler ». « Annuler » la remet dans « En attente ».
- [ ] 20.5 « Demain » : la tâche passe à demain, **à l'heure du rappel manqué**.
      « Autre… » ouvre la fenêtre « Reporter » ; choisir une date la reporte.
- [ ] 20.6 Balayer une tâche « Test » vers la droite en commençant sur son texte (pas au bord de l'écran) :
      la ligne suit le doigt et découvre « ✓ Fait » sur fond bleu-violet. Lâcher après la moitié de l'écran :
      la ligne finit de glisser et « ✓ Fait » reste affiché environ une demi-seconde, puis la tâche disparaît,
      avec « Fait : … Annuler ». « Annuler » la remet. La tâche ne s'ouvre pas.
- [ ] 20.7 Balayer seulement un petit peu puis lâcher : la ligne revient à sa place, rien n'est fait.
- [ ] 20.8 Faire défiler la liste de haut en bas avec le doigt posé sur des tâches : rien n'est coché,
      la liste défile normalement. Balayer vers la gauche ne fait rien.
- [ ] 20.9 Balayer une tâche répétée : « Fait pour cette fois », le rappel suivant est programmé.
- [ ] 20.10 L'appui long (17.1) fonctionne toujours. Balayer en partant du tout bord gauche de l'écran :
      si le téléphone utilise les gestes de navigation, c'est le geste « Retour » du téléphone
      (l'appli passe en arrière-plan) et la tâche n'est pas cochée. Noter si ça arrive souvent par erreur.
- [ ] 20.11 Menu ⋮ › « Exporter le journal » : les reports de 20.4 et 20.5 sont notés avec « liste »,
      et le balayage de 20.6 avec « balayage ».
- [ ] 20.12 En haut de la liste, « MonMémo » et le ⋮ sont **sous** la barre de l'heure et de la batterie,
      pas dessous. En faisant défiler, rien ne passe sous l'heure. En bas de la liste, la dernière tâche
      n'est pas cachée par la barre de navigation du téléphone. Même chose sur l'écran d'une tâche.
      Les boutons de navigation sont sur un fond uni : le texte des tâches ne se mélange pas avec eux.
      Faire défiler l'écran d'une tâche, puis « Tâches faites » : l'en-tête reste entier sous l'heure.
- [ ] 20.13 Supprimer une tâche (appui long ou écran de la tâche) : le message en bas dit
      « Supprimée : » suivi du titre (coupé par « … » s'il est long).
- [ ] 20.14 Ouvrir une tâche « Test », changer seulement l'heure de son rappel › Enregistrer.
      Menu ⋮ › « Exporter le journal » : la ligne « modifier » porte « chg » avec « heure » (sans les heures elles-mêmes).
- [ ] 20.15 Dans « À venir », chaque jour a un bandeau violet clair : « Aujourd'hui » et « Demain » suivis
      de la date complète (« Demain jeudi 31 décembre »), les autres jours sans redire le jour
      (« Samedi 2 janvier »). En faisant défiler, le bandeau du jour en cours reste en haut, juste sous
      la barre de l'heure, puis laisse la place à celui du jour suivant.

### 21. Événements de l'agenda dans la liste

- [ ] 21.1 Menu ⋮ › « Agenda Proton » : une fenêtre demande le lien. Coller le lien › « Enregistrer » :
      « Agenda lu. », et la fenêtre indique l'heure de lecture.
- [ ] 21.2 Dans « À venir », les événements ponctuels des 30 prochains jours sont rangés par jour et par heure
      parmi les tâches, avec une icône de calendrier à la place du rond. Aucun événement récurrent, même
      une séance déplacée. L'heure est la même que dans l'agenda.
- [ ] 21.3 Toucher ou balayer un événement ne fait rien. Les tâches, elles, se cochent, s'ouvrent et se balaient comme avant.
- [ ] 21.4 En mode avion, menu ⋮ › « Agenda Proton » › « Relire maintenant » : un message dit que l'agenda n'a pas
      pu être joint, et les événements restent dans la liste.
- [ ] 21.5 « Retirer l'agenda » demande une confirmation, puis les événements quittent la liste. Les tâches restent.
- [ ] 21.6 Un événement au titre long (plus de 80 lettres) et plein d'accents s'affiche en entier, sans « � ».
- [ ] 21.7 Menu ⋮ › « Agenda Proton » › « Changer le lien » : coller un lien puis « Annuler » pendant « Lecture… » :
      rien ne change, l'agenda précédent reste.
- [ ] 21.8 Ajouter un événement dans l'agenda, puis « Relire maintenant » : s'il manque, il apparaît dans la liste
      dans la minute, sans rien toucher (l'appli relit une 2e fois). Proton peut parfois mettre plus longtemps.

### 22. Notifications de l'agenda

- [ ] 22.1 À 18h, sans avoir ouvert l'appli, une notification donne les événements du lendemain, avec l'heure
      (« Journée » pour une journée entière). Rien si le lendemain est vide.
- [ ] 22.2 Le dimanche à 18h, une seule notification : « Ta semaine », du lundi au dimanche, même vide.
- [ ] 22.3 Toucher la notification ouvre la liste au jour annoncé, l'appli étant fermée ou déjà ouverte.
- [ ] 22.4 Un événement ajouté le matin dans l'agenda est dans la notification du soir, sans ouvrir MonMémo de la journée.
- [ ] 22.5 Redémarrer le téléphone dans la journée, sans ouvrir l'appli : la notification de 18h arrive quand même.
- [ ] 22.6 Menu ⋮ › « Agenda Proton » › « Retirer l'agenda » : plus de notification de l'agenda à 18h.
- [ ] 22.7 Les rappels des tâches arrivent comme avant, avec leurs boutons (Fait, +1h, Demain).
- [ ] 22.8 Dans les Paramètres d'Android, les notifications de MonMémo ont une catégorie « Agenda », à part des rappels.
- [ ] 22.9 Vers 17h20, ajouter un événement pour le lendemain dans l'agenda, puis laisser le téléphone verrouillé
      et immobile : l'événement est dans la notification de 18h. (Proton peut parfois mettre plus longtemps.)
