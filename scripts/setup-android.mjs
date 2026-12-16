// À lancer après « npx cap add android » (fait automatiquement par npm run android:setup).
// Copie les ressources de MonMémo (icônes, son silencieux, couleurs) dans le projet Android.
import { cpSync, existsSync, readFileSync } from 'node:fs';

if (!existsSync('android')) {
  console.error('Le dossier android/ est introuvable : lance d\'abord « npm run android:setup ».');
  process.exit(1);
}
cpSync('resources', 'android/app/src/main/res', { recursive: true });
console.log('ressources MonMémo copiées dans android/app/src/main/res');

// Sauvegarde Google d'Android : elle copie les données de l'appli vers le compte Google du
// téléphone. Elle n'est active que si le fichier AndroidManifest.xml l'autorise (allowBackup).
const manifest = 'android/app/src/main/AndroidManifest.xml';
if (existsSync(manifest) && !/android:allowBackup="true"/.test(readFileSync(manifest, 'utf8'))) {
  console.warn('ATTENTION : la sauvegarde Google est désactivée pour MonMémo (android:allowBackup dans ' + manifest + '). Demande à Claude de regarder.');
}
