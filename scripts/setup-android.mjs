// À lancer après « npx cap add android » (fait automatiquement par npm run android:setup).
// Copie les ressources de MonMémo (icônes, son silencieux, couleurs) dans le projet Android.
import { cpSync, existsSync } from 'node:fs';

if (!existsSync('android')) {
  console.error('Le dossier android/ est introuvable : lance d\'abord « npm run android:setup ».');
  process.exit(1);
}
cpSync('resources', 'android/app/src/main/res', { recursive: true });
console.log('ressources MonMémo copiées dans android/app/src/main/res');
