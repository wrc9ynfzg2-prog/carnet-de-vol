// Jauge façon compteur de vitesse : pourcentage d'actions périodiques à jour.
import { useEffect, useState } from 'preact/hooks';
import { Alerte } from '../alertes';

const R = 80, CX = 100, CY = 100;
// Angle : 0 % à gauche (180°), 100 % à droite (0°), en passant par le haut.
function pt(pc: number, r: number) {
  const a = Math.PI * (1 - pc / 100);
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
}
function arc(p0: number, p1: number, r: number) {
  const [x0, y0] = pt(p0, r), [x1, y1] = pt(p1, r);
  return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
}

export function Jauge({ titre, alertes }: { titre: string; alertes: Alerte[] }) {
  const n = alertes.length;
  const ok = alertes.filter((a) => a.niveau === 'vert' || a.niveau === 'orange').length;
  const bientot = alertes.filter((a) => a.niveau === 'orange').length;
  const pc = n ? Math.round((ok / n) * 100) : 0;
  const [affiche, setAffiche] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setAffiche(pc), 50);
    return () => clearTimeout(t);
  }, [pc]);
  const couleur = pc >= 90 ? 'var(--vert)' : pc >= 60 ? 'var(--orange)' : 'var(--rouge)';
  const ticks = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  return (
    <div class="jauge">
      <svg viewBox="0 0 200 128">
        <path d={arc(0, 60, R)} class="zone rouge" />
        <path d={arc(60, 90, R)} class="zone orange" />
        <path d={arc(90, 100, R)} class="zone vert" />
        {ticks.map((t) => {
          const [x0, y0] = pt(t, R - 13), [x1, y1] = pt(t, R - (t % 50 === 0 ? 22 : 18));
          const [lx, ly] = pt(t, R - 32);
          return (
            <g>
              <line x1={x0} y1={y0} x2={x1} y2={y1} class="tick" />
              {t % 20 === 0 && <text x={lx} y={ly + 3} class="tl">{t}</text>}
            </g>
          );
        })}
        <g class="aiguille" style={{ transform: `rotate(${(affiche / 100) * 180 - 90}deg)` }}>
          <polygon points={`${CX - 3.5},${CY} ${CX},${CY - R + 16} ${CX + 3.5},${CY}`} />
        </g>
        <circle cx={CX} cy={CY} r={7} class="moyeu" />
        <text x={CX} y={CY + 24} class="val" style={{ fill: couleur }}>{pc} %</text>
      </svg>
      <div class="jt">{titre}</div>
      <div class="jd">{ok} / {n} à jour{bientot ? ` · ${bientot} à refaire ce mois-ci` : ''}</div>
    </div>
  );
}
