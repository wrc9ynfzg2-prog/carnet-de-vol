import { render } from 'preact';
import { registerSW } from 'virtual:pwa-register';
import { openStore } from './store';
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
  render(<App />, document.getElementById('app')!);
  loadAerodromes().then(() => window.dispatchEvent(new Event('aerodromes')));
  initSync().catch((e) => console.error(e));
})();
