import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { openStore, recalcQualifs } from './store';
import { loadAerodromes } from './aero';
import { initSync } from './sync';
import { App } from './ui/App';
import './styles.css';
import { appliquerTheme } from './theme';

appliquerTheme();
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', appliquerTheme);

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

async function migrations() {
  await recalcQualifs();
}
