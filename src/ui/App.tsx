import { reposActif } from '../repos';
import { useEffect, useState } from 'preact/hooks';
import { useHash, useStore, useMedia, go } from './kit';
import { Accueil } from './Accueil';
import { ListeVols } from './ListeVols';
import { FormVol } from './FormVol';
import { Seances, FormSeance } from './Seances';
import { Stats } from './Stats';
import { Carte } from './Carte';
import { Echeances } from './Echeances';
import { Exports } from './Exports';
import { Reglages } from './Reglages';
import { CalculRepos } from './Repos';
import { compteAlertes } from '../alertes';
import { etat, onSync } from '../sync';
import { THEMES, setTheme, themeSuivant } from '../theme';

import type { ComponentChildren } from 'preact';

// Icône Carte (carte dépliée, choisie par le pilote le 2026-12-11)
const icCarte = (
  <svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" /><path d="M9 4v14M15 6v14" />
  </svg>
);

// Icône Simulateur (écran de simu, choisie par le pilote le 2026-12-11)
const icSimu = (
  <svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3" y="4" width="18" height="12" rx="2" /><path d="M3 11.5l18-2.5" /><path d="M8 20h8M12 16v4" />
  </svg>
);

// Icône Repos vol (lune et horloge)
const icRepos = (
  <svg class="ic-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /><path d="M14 4h4l-4 4h4" />
  </svg>
);

const NAV: [string, string, ComponentChildren][] = [
  ['/', 'Accueil', '⌂'],
  ['/vols', 'Vols', '☰'],
  ['/vol/nouveau', 'Nouveau vol', '＋'],
  ['/echeances', 'Échéances', '⏱'],
  ['/repos', 'Repos vol', icRepos],
  ['/seances', 'Simulateur', icSimu],
  ['/stats', 'Statistiques', '∑'],
  ['/carte', 'Carte', icCarte],
  ['/exports', 'Exports', '⇪'],
  ['/reglages', 'Réglages', '⚙'],
];
const BAS = ['/', '/vols', '/vol/nouveau', '/echeances', '/plus'];

export function App() {
  useStore();
  const h = useHash();
  const large = useMedia('(min-width: 820px)');
  const [, setS] = useState(0);
  useEffect(() => onSync(() => setS((x) => x + 1)), []);
  const al = compteAlertes();
  useEffect(() => {
    const n = al.rouge + al.orange;
    const nav = navigator as any;
    if (nav.setAppBadge) (n ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(() => {});
  }, [al.rouge, al.orange]);

  let page;
  const [, seg, arg] = h.split('/');
  switch (seg) {
    case '': page = <Accueil />; break;
    case 'vols': page = <ListeVols />; break;
    case 'vol': page = <FormVol id={(arg || '').split('?')[0]} key={arg} />; break;
    case 'seances': page = <Seances />; break;
    case 'seance': page = <FormSeance id={arg} key={arg} />; break;
    case 'stats': page = <Stats />; break;
    case 'carte': page = <Carte />; break;
    case 'echeances': page = <Echeances cible={arg} key={arg || ''} />; break;
    case 'exports': page = <Exports />; break;
    case 'reglages': page = <Reglages section={arg} />; break;
    case 'repos': page = <CalculRepos />; break;
    case 'plus': page = <Plus />; break;
    default: page = <Accueil />;
  }
  const actif = (p: string) => (p === '/' ? h === '/' : h.startsWith(p) && !(p === '/vols' && h.startsWith('/vol/')));
  const badge = al.rouge ? <b class="badge rouge">{al.rouge}</b> : al.orange ? <b class="badge orange">{al.orange}</b> : null;
  const syncTxt = etat.configure ? (etat.erreur ? 'Synchro en erreur' : !etat.user ? 'Non connecté' : etat.enCours ? 'Synchro…' : etat.enAttente ? `${etat.enAttente} à envoyer` : 'Synchronisé') : 'Sur cet appareil';

  return (
    <div class={'app ' + (large ? 'large' : 'petit')}>
      {large && (
        <nav class="side">
          <div class="brand">Carnet de vol</div>
          {NAV.filter(([p]) => p !== '/repos' || reposActif()).map(([p, l, i]) => (
            <a href={'#' + p} class={actif(p) ? 'on' : ''}>
              <span class="ic">{i}</span>
              {l}
              {p === '/echeances' && badge}
            </a>
          ))}
          <button class="theme-btn" onClick={() => { setTheme(themeSuivant()); setS((x) => x + 1); }} title="Changer de thème">☾ {THEMES[themeSuivant()].split(' (')[0]}</button>
          <a href="#/reglages/sync" class={'syncstate ' + (etat.erreur ? 'err' : '')}>{syncTxt}</a>
        </nav>
      )}
      <main>{page}</main>
      {!large && (
        <nav class="bottom">
          {BAS.map((p) => {
            const n = NAV.find((x) => x[0] === p);
            const [l, i] = n ? [n[1], n[2]] : ['Plus', '⋯'];
            return (
              <a href={'#' + p} class={(actif(p) ? 'on' : '') + (p === '/vol/nouveau' ? ' plus' : '')}>
                <span class="ic">{i}</span>
                <span class="l">{p === '/vol/nouveau' ? 'Vol' : l}</span>
                {p === '/echeances' && badge}
              </a>
            );
          })}
        </nav>
      )}
    </div>
  );
}

function Plus() {
  const [, setS] = useState(0);
  return (
    <div class="page">
      <h1>Plus</h1>
      <div class="menu">
        {NAV.filter(([p]) => !BAS.includes(p) && (p !== '/repos' || reposActif())).map(([p, l, i]) => (
          <a href={'#' + p}><span class="ic">{i}</span>{l}<span class="chev">›</span></a>
        ))}
        <a href="#/reglages/sync"><span class="ic">⇅</span>Synchronisation<span class="chev">›</span></a>
        <a href="#/plus" onClick={(e) => { e.preventDefault(); setTheme(themeSuivant()); setS((x) => x + 1); }}><span class="ic">☾</span>Passer en {THEMES[themeSuivant()].split(' (')[0].toLowerCase()}<span class="chev">›</span></a>
      </div>
      <Version />
    </div>
  );
}
export { go };

/** Version publiée (date de construction) + vérification des mises à jour (utile sur iPhone, où l'app garde l'ancienne version en cache) */
export function Version() {
  const [msg, setMsg] = useState('');
  return (
    <p class="hint version">
      Version du {__APP_VERSION__} UTC{' · '}
      <button class="link" onClick={async () => {
        setMsg('Recherche…');
        try { const r = await navigator.serviceWorker?.getRegistration(); await r?.update(); } catch { /* hors ligne */ }
        setMsg('Rechargement…'); setTimeout(() => location.reload(), 600);
      }}>Chercher une mise à jour</button>{msg && ' · ' + msg}
    </p>
  );
}
