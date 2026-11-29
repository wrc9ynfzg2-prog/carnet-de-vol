// Jauge en anneau, façon chargement : pourcentage d'actions périodiques à jour.
import { useEffect, useState } from 'preact/hooks';
import { Alerte } from '../alertes';

const R = 52;
const C = 2 * Math.PI * R;

export function Jauge({ titre, alertes }: { titre: string; alertes: Alerte[] }) {
  const n = alertes.length;
  const ok = alertes.filter((a) => a.niveau === 'vert' || a.niveau === 'orange').length;
  const bientot = alertes.filter((a) => a.niveau === 'orange').length;
  const pc = n ? Math.round((ok / n) * 100) : 0;
  const [affiche, setAffiche] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setAffiche(pc), 60);
    return () => clearTimeout(t);
  }, [pc]);
  const couleur = pc >= 90 ? 'var(--vert)' : pc >= 60 ? 'var(--orange)' : 'var(--rouge)';
  return (
    <div class="jauge">
      <svg viewBox="0 0 130 130">
        <circle cx="65" cy="65" r={R} class="fond" />
        <circle
          cx="65" cy="65" r={R} class="valeur"
          style={{ stroke: couleur, strokeDasharray: `${C}`, strokeDashoffset: `${C * (1 - affiche / 100)}` }}
          transform="rotate(-90 65 65)"
        />
        <text x="65" y="66" class="val" style={{ fill: couleur }}>{n ? `${pc} %` : '—'}</text>
        <text x="65" y="90" class="sub">{ok} / {n}</text>
      </svg>
      <div class="jt">{titre}</div>
      <div class="jd">{n ? `${ok} à jour sur ${n}` : 'aucune échéance suivie'}{bientot ? ` · ${bientot} à refaire ce mois-ci` : ''}</div>
    </div>
  );
}

// Jauge des heures restantes avant une limite (100 h/mois, 250 h/trimestre, 700 h/an).
// L'anneau montre la part encore disponible : plein = rien volé, vide = limite atteinte.
export function JaugeHeures({ titre, periode, vol, limite }: { titre: string; periode: string; vol: number; limite: number }) {
  const reste = limite * 60 - vol;
  const pc = Math.max(0, Math.min(100, (reste / (limite * 60)) * 100));
  const [affiche, setAffiche] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setAffiche(pc), 60);
    return () => clearTimeout(t);
  }, [pc]);
  const couleur = pc >= 30 ? 'var(--vert)' : pc >= 10 ? 'var(--orange)' : 'var(--rouge)';
  const h = (m: number) => `${Math.floor(Math.abs(m) / 60)}:${String(Math.abs(m) % 60).padStart(2, '0')}`;
  return (
    <div class="jauge">
      <svg viewBox="0 0 130 130">
        <circle cx="65" cy="65" r={R} class="fond" />
        <circle
          cx="65" cy="65" r={R} class="valeur"
          style={{ stroke: couleur, strokeDasharray: `${C}`, strokeDashoffset: `${C * (1 - affiche / 100)}` }}
          transform="rotate(-90 65 65)"
        />
        <text x="65" y="62" class="val" style={{ fill: couleur, fontSize: '20px' }}>{reste >= 0 ? h(reste) : '-' + h(reste)}</text>
        <text x="65" y="84" class="sub">{reste >= 0 ? 'restantes' : 'de dépassement'}</text>
      </svg>
      <div class="jt">{titre}</div>
      <div class="jd">{periode} : {h(vol)} militaires sur {limite} h</div>
    </div>
  );
}

// Jauge d'objectif (norme A) : l'anneau se remplit avec les heures faites, le centre montre ce qui reste à faire.
export function JaugeObjectif({ titre, fait, objectif, detail }: { titre: string; fait: number; objectif: number; detail: string }) {
  const reste = Math.max(0, objectif * 60 - fait);
  const pc = Math.max(0, Math.min(100, (fait / (objectif * 60)) * 100));
  const [affiche, setAffiche] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setAffiche(pc), 60);
    return () => clearTimeout(t);
  }, [pc]);
  const couleur = pc >= 100 ? 'var(--vert)' : pc >= 60 ? 'var(--orange)' : 'var(--rouge)';
  const h = (m: number) => `${Math.floor(m / 60)}:${String(Math.round(m) % 60).padStart(2, '0')}`;
  return (
    <div class="jauge">
      <svg viewBox="0 0 130 130">
        <circle cx="65" cy="65" r={R} class="fond" />
        <circle
          cx="65" cy="65" r={R} class="valeur"
          style={{ stroke: couleur, strokeDasharray: `${C}`, strokeDashoffset: `${C * (1 - affiche / 100)}` }}
          transform="rotate(-90 65 65)"
        />
        <text x="65" y="62" class="val" style={{ fill: couleur, fontSize: '20px' }}>{reste ? h(reste) : 'OK'}</text>
        <text x="65" y="84" class="sub">{reste ? 'à faire' : 'norme atteinte'}</text>
      </svg>
      <div class="jt">{titre}</div>
      <div class="jd">{detail}</div>
    </div>
  );
}
