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
