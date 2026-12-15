# Recette de MonMémo

À dérouler sur le Samsung S21 après chaque installation d'une nouvelle version
(après ▶ dans Android Studio). Durée : environ 15 minutes pour le noyau.

Cocher au fur et à mesure. Si un point ne se passe pas comme écrit, noter
le numéro du point et ce qui s'est passé à la place, puis le signaler à Claude.

Les tâches de test commencent toutes par « Test » pour les reconnaître.

---

## Noyau (à chaque version)

### 1. Sauvegarde avant tout

- [ ] 1.1 Menu ⋮ › « Exporter mes données » : la fenêtre de partage s'ouvre.
      S'envoyer le fichier `MonMemo-sauvegarde-AAAA-MM-JJ.json` par mail.
- [ ] 1.2 Le mail est bien arrivé, avec le fichier joint.

### 2. Lancement

- [ ] 2.1 L'icône de MonMémo sur l'écran d'accueil du téléphone est la bonne (logo sur fond bleu-violet).
- [ ] 2.2 À l'ouverture, l'écran de lancement est bleu-violet avec le logo
      (pas l'image par défaut de Capacitor).
- [ ] 2.3 La liste s'affiche avec la date du jour en haut, et mes tâches habituelles sont là.
- [ ] 2.4 Menu ⋮ › « Tâches faites » : en bas de l'écran, le numéro de version est celui attendu.
      Revenir avec ←.

### 3. Tâches dans l'appli

- [ ] 3.1 Bouton + › appuyer sur « Enregistrer » sans titre :
      le message « Le titre est obligatoire » apparaît.
- [ ] 3.2 Titre « Test retard », choisir « À une date » › « + Autre date »,
      mettre aujourd'hui et une heure **déjà passée** › Enregistrer.
      Le message « Tâche créée » apparaît et la tâche est dans « Non honorées », en violet.
- [ ] 3.3 Ouvrir « Test retard », changer le titre en « Test retard 2 », ajouter une note › Enregistrer.
      La liste montre le nouveau titre et la mention « Note ».
- [ ] 3.4 Cocher le rond à gauche de « Test retard 2 » : elle disparaît de la liste,
      un message « Fait : … » s'affiche avec « Annuler ».
      Appuyer sur « Annuler » (dans les 5 secondes) : la tâche revient.
- [ ] 3.5 La cocher à nouveau. Menu ⋮ › « Tâches faites » : elle y est.
      Appuyer sur « Rouvrir » : elle revient dans la liste principale.
- [ ] 3.6 Ouvrir « Test retard 2 » › « Reporter » › « Dans 1 heure » :
      elle passe dans « À venir », à l'heure prévue.
- [ ] 3.7 Ouvrir « Test retard 2 » › « Supprimer » › confirmer :
      elle disparaît, avec « Annuler » proposé. Ne pas annuler.
- [ ] 3.8 Bouton + › « Test sans rappel », choisir « Aucun » › Enregistrer :
      elle apparaît dans « Sans rappel ».
- [ ] 3.9 Bouton + › « Test répété », choisir « Répéter » › « Tous les jours »,
      heure : **dans 5 minutes** (retenir cette heure, elle resservira au point 4).
      Avant d'enregistrer, le résumé « Tous les jours à …h… » et
      « Prochain rappel : Aujourd'hui … » s'affichent.
      Enregistrer : la tâche est dans « À venir » avec ↻.

### 4. Notifications

Préparer trois tâches « Test A », « Test B », « Test C », avec un rappel aujourd'hui
à la même heure que « Test répété » (« À une date » › « + Autre date »).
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

## Contrôles occasionnels

Pas à chaque fois : quand la nouvelle version touche ce sujet, ou de temps en temps.

### Récap du matin

- [ ] Un matin où au moins une tâche est non honorée avant 9h, à 9h arrive une notification
      « Récap du matin : N tâche(s) non honorée(s) » avec leurs titres.
      L'appui dessus ouvre la liste.

### Notifications, autres cas

- [ ] Appuyer sur le texte d'une notification (pas sur un bouton) ouvre la tâche concernée.
- [ ] Laisser une notification dans le volet, puis cocher la tâche depuis l'appli :
      la notification disparaît du volet.
- [ ] Reporter depuis l'appli à une date choisie (« Reporter » › « Ou choisir ») :
      la tâche passe dans « À venir » à la date choisie.
- [ ] Les autres répétitions s'affichent correctement dans le résumé avant d'enregistrer :
      « Chaque semaine », « Toutes les X semaines », « Chaque mois, même date »,
      « Chaque mois, le N-ième jour ».
- [ ] Après un redémarrage du téléphone, un rappel programmé arrive quand même.

### Bandeaux d'autorisation

- [ ] Désactiver les notifications de MonMémo dans Paramètres › Applications › MonMémo ›
      Notifications, revenir dans l'appli : le bandeau « Notifications désactivées » apparaît.
      Les réactiver dans les Paramètres, revenir : le bandeau disparaît.
- [ ] Si le bandeau « Alarmes exactes désactivées » apparaît, « Ouvrir le réglage » mène
      au bon réglage ; après l'avoir activé et être revenue, le bandeau disparaît.

### Affichage

- [ ] En mode sombre du téléphone, tout reste lisible.
- [ ] Aucune couleur rouge ou orange nulle part.
- [ ] Le bouton retour du téléphone : depuis une tâche ouverte, il ramène à la liste ;
      depuis la liste, il met l'appli en arrière-plan.

### Import d'un mauvais fichier

- [ ] Choisir un fichier qui n'est pas une sauvegarde (une photo, par exemple) :
      le message « Ce fichier n'est pas une sauvegarde MonMémo valide » apparaît
      et rien n'est remplacé.
