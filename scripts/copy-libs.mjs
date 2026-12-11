// Copie les bibliothèques Capacitor (versions « navigateur ») dans www/lib,
// pour que l'app puisse les charger sans outil de build.
import { mkdirSync, copyFileSync } from 'node:fs';

const files = [
  ['@capacitor/core/dist/capacitor.js', 'capacitor.js'],
  ['@capacitor/synapse/dist/synapse.js', 'synapse.js'],
  ['@capacitor/app/dist/plugin.js', 'app.js'],
  ['@capacitor/preferences/dist/plugin.js', 'preferences.js'],
  ['@capacitor/filesystem/dist/plugin.js', 'filesystem.js'],
  ['@capacitor/share/dist/plugin.js', 'share.js'],
  ['@capacitor/local-notifications/dist/plugin.js', 'local-notifications.js'],
];

mkdirSync('www/lib', { recursive: true });
for (const [from, to] of files) {
  copyFileSync(`node_modules/${from}`, `www/lib/${to}`);
  console.log(`copié : www/lib/${to}`);
}
