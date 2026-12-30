# MonMémo

Ma liste de tâches avec rappels, pour Android. Version 1.0.0.

## Installer (une seule fois)

Dans le Terminal, depuis ce dossier :

```
npm ci
npm run android:setup
npm run android:open
```

`npm ci` installe exactement les versions verrouillées dans `package-lock.json`
(toutes les dépendances, avec leur empreinte de vérification).

Android Studio s'ouvre : choisir le téléphone dans la barre du haut, puis ▶ (Run).

## Après une modification du code

```
npm run android:sync
```

puis ▶ (Run) dans Android Studio. Si `package.json` a changé, lancer d'abord `npm ci`. Les tâches enregistrées sur le téléphone sont conservées.

## Vérifier la logique

```
npm test
```

## Vérifier l'appli sur le téléphone

[RECETTE.md](RECETTE.md) liste les vérifications à faire sur le téléphone, numérotées.
Avant chaque installation : faire un export de sauvegarde. Ensuite, vérifier les points
que la mise à jour signale comme à risque.

## Contenu

- `www/index.html` : page et styles
- `www/app.js` : interface, stockage, synchronisation des rappels
- `plugins/agenda` : module Android qui lit l'agenda et affiche ses notifications sans ouvrir l'appli
- `www/logic.js` : récurrences, rappels, récap du matin (sans interface)
- `resources/` : icônes, son silencieux, écran de lancement (copiés dans le projet Android)
- `scripts/` : copie des bibliothèques, installation Android, tests

## Versions

Capacitor 8.6.3 · local-notifications 8.3.1 · app 8.1.2 · preferences 8.0.1 · filesystem 8.1.6 · share 8.0.3

## Licence

MonMémo est un logiciel libre, distribué sous licence GNU GPL version 3 ou ultérieure (GPL-3.0-or-later). Le texte complet est dans le fichier LICENSE.
