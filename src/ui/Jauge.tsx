// Jauge en anneau, façon chargement : pourcentage d'actions périodiques à jour.
import { useEffect, useState } from 'preact/hooks';
import { Alerte, EtatNorme } from '../alertes';
import { today, addMonths, endOfMonth, dateFr } from '../model';

const R = 52;
const C = 2 * Math.PI * R;

// Règle du pilote (2026-12-16) : situation au dernier jour du mois en cours.
// % = actions encore valables à la fin du mois ; 0 % : cercle vide, inscriptions rouges ; 1-99 % : orange ; 100 % : vert.
// Une action non mensuelle qui expire fin du mois en cours reste « valable » (pas orange).
// Vert rayé d'orange : 100 % et une action de périodicité > 1 mois expire d'ici la fin du mois suivant.
// Orange rayé de rouge : au moins une action déjà expirée (le vol peut être restreint, voire interdit).
export function Jauge({ titre, alertes }: { titre: string; alertes: Alerte[] }) {
  const j = today();
  const n = alertes.length;
  // Une action qui expire le dernier jour du mois en cours ne compte « à faire » que si elle est mensuelle (pilote, 2026-12-16)
  const mensuelle = (a: Alerte) => (a.periodeMois || 0) <= 1;
  const ok = alertes.filter((a) => a.niveau === 'vert' || (a.niveau === 'orange' && !mensuelle(a))).length;
  const expirees = alertes.filter((a) => a.niveau === 'rouge').length;
  const reste = n - ok;
  const finSuivant = endOfMonth(addMonths(j, 1));
  const bientot = alertes.filter((a) => a.niveau !== 'rouge' && !mensuelle(a) && a.echeance && a.echeance <= finSuivant).length;
  const pc = n ? Math.floor((ok / n) * 100) : 0;
  const [affiche, setAffiche] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setAffiche(pc), 60);
    return () => clearTimeout(t);
  }, [pc]);
  const couleur = n && pc === 100 ? 'var(--vert)' : pc === 0 ? 'var(--rouge)' : 'var(--orange)';
  const rayure = pc === 100 && bientot ? 'var(--orange)' : pc > 0 && expirees ? 'var(--rouge)' : '';
  const motif = 'raye-' + titre.replace(/\W/g, '');
  const nomMois = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' });
  const mois = nomMois(j), moisSuivant = nomMois(finSuivant);
  return (
    <div class="jauge">
      <svg viewBox="0 0 130 130">
        <circle cx="65" cy="65" r={R} class="fond" />
        <circle
          cx="65" cy="65" r={R} class="valeur"
          style={{ stroke: couleur, strokeDasharray: `${C}`, strokeDashoffset: `${C * (1 - affiche / 100)}`, opacity: pc === 0 ? 0 : 1 }}
          transform="rotate(-90 65 65)"
        />
        {rayure && (
          <>
            <defs>
              <mask id={motif} maskUnits="userSpaceOnUse" x="0" y="0" width="130" height="130">
                <circle cx="65" cy="65" r={R} fill="none" stroke="#fff" stroke-width="12" class="valeur"
                  style={{ strokeDasharray: `${C}`, strokeDashoffset: `${C * (1 - affiche / 100)}` }} />
              </mask>
            </defs>
            {/* rayures en rayons, vers le centre du cercle (le masque hérite déjà de la rotation du cercle rayé) */}
            <circle cx="65" cy="65" r={R} fill="none" mask={`url(#${motif})`}
              style={{ stroke: rayure, strokeWidth: 12, strokeDasharray: `${(C / 40) * 0.4} ${(C / 40) * 0.6}` }} transform="rotate(-90 65 65)" />
          </>
        )}
        <text x="65" y="62" class="val" style={{ fill: couleur }}>{n ? `${pc} %` : '—'}</text>
        <text x="65" y="86" class="sub" style={reste ? { fill: couleur, fontWeight: 700 } : undefined}>{n ? (reste ? `${reste} à faire` : 'tout est fait') : ''}</text>
      </svg>
      <div class="jt">{titre}</div>
      <div class="jd">
        {n ? `${ok} sur ${n} valables fin ${mois}` : 'aucune échéance suivie'}
        {expirees ? ` · ${expirees} expirée${expirees > 1 ? 's' : ''}` : ''}
        {pc === 100 && bientot ? ` · ${bientot} expire${bientot > 1 ? 'nt' : ''} d'ici fin ${moisSuivant}` : ''}
      </div>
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

// Anneau de progression, avec rayures en rayons éventuelles (vers le centre)
function Anneau({ r, w, pc, couleur, rayure, id }: { r: number; w: number; pc: number; couleur: string; rayure?: string; id: string }) {
  const c = 2 * Math.PI * r;
  const off = `${c * (1 - pc / 100)}`;
  return (
    <>
      <circle cx="65" cy="65" r={r} class="fond" style={{ strokeWidth: w }} />
      <circle cx="65" cy="65" r={r} class="valeur" style={{ strokeWidth: w, stroke: couleur, strokeDasharray: `${c}`, strokeDashoffset: off }} transform="rotate(-90 65 65)" />
      {rayure && (
        <>
          <defs>
            <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="130" height="130">
              <circle cx="65" cy="65" r={r} fill="none" stroke="#fff" class="valeur" style={{ strokeWidth: w, strokeDasharray: `${c}`, strokeDashoffset: off }} />
            </mask>
          </defs>
          <circle cx="65" cy="65" r={r} fill="none" mask={`url(#${id})`} style={{ stroke: rayure, strokeWidth: w, strokeDasharray: `${(c / 40) * 0.4} ${(c / 40) * 0.6}` }} transform="rotate(-90 65 65)" />
        </>
      )}
    </>
  );
}

// Norme A : anneau extérieur = heures jour + nuit (70 h), anneau intérieur = nuit (4 h).
// Norme perdue à une fin de mois : anneau rouge « vol interdit » ; après le vol de contrôle : vert rayé d'orange jusqu'à ce qu'elle soit retrouvée.
export function JaugeNormeA({ total, nuit, objTotal, objNuit, etatTotal, etatNuit, compact }: { total: number; nuit: number; objTotal: number; objNuit: number; etatTotal: EtatNorme; etatNuit: EtatNorme; compact?: boolean }) {
  const pT = Math.min(100, (total / (objTotal * 60)) * 100), pN = Math.min(100, (nuit / (objNuit * 60)) * 100);
  const [a, setA] = useState([0, 0]);
  useEffect(() => { const t = setTimeout(() => setA([pT, pN]), 60); return () => clearTimeout(t); }, [pT, pN]);
  const h = (m: number) => `${Math.floor(m / 60)}:${String(Math.round(m) % 60).padStart(2, '0')}`;
  const rT = Math.max(0, objTotal * 60 - total), rN = Math.max(0, objNuit * 60 - nuit);
  const col = (p: number, e: EtatNorme) => (e.etat === 'perdue' ? 'var(--rouge)' : e.etat === 'controle' ? 'var(--vert)' : p >= 100 ? 'var(--vert)' : p >= 60 ? 'var(--orange)' : 'var(--rouge)');
  const ray = (e: EtatNorme) => (e.etat === 'controle' ? 'var(--orange)' : undefined);
  const txt = (nom: string, reste: number, _e: EtatNorme) => (reste ? `${nom} ${h(reste)}` : nom + ' OK');
  const perdue = [etatTotal, etatNuit].filter((e) => e.etat === 'perdue');
  const ctrl = [etatTotal, etatNuit].find((e) => e.etat === 'controle');
  const quoi = (e: EtatNorme) => (e === etatTotal ? 'J+N' : 'nuit');
  return (
    <div class="jauge">
      <svg viewBox="0 0 130 130">
        <Anneau r={R} w={12} pc={etatTotal.etat === 'perdue' ? 100 : a[0]} couleur={col(pT, etatTotal)} rayure={ray(etatTotal)} id="normeT" />
        <Anneau r={36} w={9} pc={etatNuit.etat === 'perdue' ? 100 : a[1]} couleur={col(pN, etatNuit)} rayure={ray(etatNuit)} id="normeN" />
        {perdue.length ? (
          <>
            <text x="65" y="57" class="val" style={{ fill: 'var(--rouge)', fontSize: '14px' }}>VOL</text>
            <text x="65" y="74" class="val" style={{ fill: 'var(--rouge)', fontSize: '12px' }}>INTERDIT</text>
          </>
        ) : (
          <>
            <text x="65" y="58" class="val" style={{ fill: col(pT, etatTotal), fontSize: '14px' }}>{txt('J+N', rT, etatTotal)}</text>
            <text x="65" y="76" class="val" style={{ fill: col(pN, etatNuit), fontSize: '12px' }}>{txt('Nuit', rN, etatNuit)}</text>
          </>
        )}
      </svg>
      <div class="jt">Norme A</div>
      {perdue.length > 0 && <div class="jd" style={{ color: 'var(--rouge)', fontWeight: 700 }}>Vol interdit, contrôle nécessaire ({perdue.map(quoi).join(' et ')} perdue{perdue.length > 1 ? 's' : ''} au {dateFr(perdue[0].depuis!)})</div>}
      {ctrl && <div class="jd" style={{ color: 'var(--orange)', fontWeight: 600 }}>Contrôle fait le {dateFr(ctrl.controle!)} : norme {quoi(ctrl)} à retrouver avant le {dateFr(ctrl.fin!)}</div>}
      <div class="jd">J+N : {h(total)} / {objTotal} h{rT ? ` (reste ${h(rT)})` : ' ✓'} · Nuit : {h(nuit)} / {objNuit} h{rN ? ` (reste ${h(rN)})` : ' ✓'}</div>
      {!compact && <div class="jd">Anneau extérieur J+N, intérieur nuit · au centre : heures restant à faire · 4 mois glissants · vérifiée à chaque fin de mois</div>}
    </div>
  );
}
