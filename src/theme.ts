// Thème d'affichage, propre à chaque appareil (on peut avoir l'iPad en « nuit » et l'iPhone en clair)
export type Theme = 'auto' | 'clair' | 'sombre' | 'nuit';
export const THEMES: Record<Theme, string> = {
  auto: 'Automatique (comme l\'appareil)',
  clair: 'Clair',
  sombre: 'Sombre',
  nuit: 'Nuit rouge (vision nocturne)',
};
const COULEUR_BARRE: Record<Exclude<Theme, 'auto'>, string> = { clair: '#0f1f33', sombre: '#08111c', nuit: '#000000' };

export function theme(): Theme {
  const t = localStorage.getItem('theme') as Theme | null;
  return t && t in THEMES ? t : 'auto';
}
export function appliquerTheme() {
  const t = theme();
  document.documentElement.dataset.theme = t;
  const sombreSysteme = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const effectif = t === 'auto' ? (sombreSysteme ? 'sombre' : 'clair') : t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COULEUR_BARRE[effectif]);
}
export function setTheme(t: Theme) {
  localStorage.setItem('theme', t);
  appliquerTheme();
  window.dispatchEvent(new Event('theme'));
}
/** Bouton rapide : clair → sombre → nuit rouge → clair */
export function themeSuivant(): Theme {
  const t = theme();
  const sombreSysteme = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  const effectif = t === 'auto' ? (sombreSysteme ? 'sombre' : 'clair') : t;
  return effectif === 'clair' ? 'sombre' : effectif === 'sombre' ? 'nuit' : 'clair';
}
