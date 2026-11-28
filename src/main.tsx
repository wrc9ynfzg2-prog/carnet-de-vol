import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { openStore, get, put } from './store';
import type { TypeAvion } from './model';
import { loadAerodromes } from './aero';
import { initSync } from './sync';
import { App } from './ui/App';
import './styles.css';

registerSW({ immediate: true });

(async () => {
  try {
    await openStore();
  } catch (e) {
    document.body.textContent = "Impossible d'ouvrir le stockage local : " + e;
    return;
  }
  await migrations();
  render(<App />, document.getElementById('app')!);
  loadAerodromes().then(() => window.dispatchEvent(new Event('aerodromes')));
  initSync().catch((e) => console.error(e));
})();

// Mises à jour ponctuelles des données déjà présentes sur l'appareil
async function migrations() {
  // QT civiles obtenues sur Falcon 50 et Jetstream 41 : heures comptées aussi en civil
  for (const code of ['F50M', 'JS41']) {
    const t = get<TypeAvion>('types', code);
    if (t && t.civilAussi === undefined) await put('types', { ...t, civilAussi: true } as TypeAvion);
  }
}
