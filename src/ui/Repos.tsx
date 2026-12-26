// Temps d'activité et repos (règles du pack importé, pour les types qu'il liste), calcul local, hors ligne.
// - Accueil : d'après les vols du carnet, en considérant que le dernier vol saisi est le dernier de l'amplitude.
// - Page « Repos vol » : calculateur indépendant du carnet (saisie libre, gardée sur l'appareil).
import { useEffect, useState } from 'preact/hooks';
import { Card, Toggle, Field, TimeInput, Select } from './kit';
import { list, put, reglages } from '../store';
import { Vol, Reglages, NuitRepos } from '../model';
import { TerrainField } from './FormVol';
import { loadAerodromes, findAd } from '../aero';
import { pack } from '../pack';
import { moteur, type Proposition } from '../regles';
import { reposActif, etatRepos, calculer, grouper, Amplitude, lieu, decalage, CalculAmplitude, Lieu } from '../repos';

const H = 3600000;
function heure(t: number, tz: string) {
  return new Date(t).toLocaleString('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
}
function jour(t: number, tz: string) {
  return new Date(t).toLocaleString('fr-FR', { timeZone: tz, weekday: 'short', day: '2-digit', month: '2-digit' });
}
function duree(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000));
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
const h1 = (x: number) => x.toFixed(1).replace('.', ',');
const rg = () => pack()!.repos!;
const couleurVols = (n: number) => { const m = rg().volsMax; return n > m ? 'rouge' : n >= m - 1 ? 'orange' : 'vert'; };
const couleurCharge = (x: number) => { const m = rg().chargeMax; return x > m ? 'rouge' : x >= m - 3 ? 'orange' : 'vert'; };
// Heures d'amplitude : UTC en premier, avec sa date UTC ; l'heure locale est rappelée dessous
const utc = (t: number) => `${jour(t, 'UTC')} à ${heure(t, 'UTC')} UTC`;
function Heure({ t, tz, sous }: { t: number; tz: string; sous?: string }) {
  const j = jour(t, 'UTC'), jl = jour(t, tz);
  return (
    <>
      <div class="rp-v">{heure(t, 'UTC')}<small> UTC</small></div>
      <div class="rp-s">{j} · {jl !== j ? `${jl} ` : ''}{heure(t, tz)} loc{sous ? ` · ${sous}` : ''}</div>
    </>
  );
}

// Tableau commun à l'accueil et au calculateur
// (heures locales : terrain de départ pour le début, dernier terrain d'arrivée ensuite)
function Tableau({ c, debut, premier, tz, tzDebut, enCours, now }: { c: CalculAmplitude | null; debut?: number; premier: number | null; tz: string; tzDebut?: string; enCours: boolean; now?: number }) {
  return (
    <div class="rp">
      <div class="rp-t">
        <div class="rp-l">Début d'amplitude</div>
        {enCours && debut !== undefined ? <Heure t={debut} tz={tzDebut || tz} /> : <div class="rp-v muted">—</div>}
      </div>
      <div class="rp-t">
        <div class="rp-l">Fin d'amplitude</div>
        {enCours && c ? <Heure t={c.limite} tz={tz} sous={`${c.maxH} h · fin d'activité ${heure(c.finAct, 'UTC')} UTC`} /> : <div class="rp-v muted">—</div>}
      </div>
      <div class={'rp-t ' + (enCours && c ? couleurVols(c.nVols) : '')}>
        <div class="rp-l">Vols</div>
        <div class="rp-v">{enCours && c ? c.nVols : 0}<small> / {rg().volsMax}</small></div>
        <div class="rp-s">dans l'amplitude</div>
      </div>
      <div class={'rp-t ' + (enCours && c ? couleurCharge(c.charge) : '')}>
        <div class="rp-l">Activité</div>
        <div class="rp-v">{enCours && c ? h1(c.charge) : '0'}<small> / {rg().chargeMax} {rg().libelles.unite}</small></div>
        <div class="rp-s">{rg().libelles.formuleCharge}</div>
      </div>
      <div class="rp-t rp-large">
        <div class="rp-l">1er décollage possible (nouvelle amplitude)</div>
        {premier === null ? <div class="rp-v muted">—</div> : now !== undefined && premier <= now ? (
          <><div class="rp-v vert">Maintenant</div><div class="rp-s">repos terminé depuis {utc(premier)}</div></>
        ) : (
          <Heure t={premier} tz={tz} sous={now !== undefined ? `dans ${duree(premier - now)}` : undefined} />
        )}
        {c && (premier === null || now === undefined || premier > now) && (
          <div class="rp-s">Repos : {c.motif}</div>
        )}
      </div>
    </div>
  );
}

function Detail({ c }: { c: CalculAmplitude }) {
  return <p class="hint">{c.detail}</p>;
}

function Choix({ p, onChoix }: { p?: Proposition; onChoix: (x: NuitRepos) => void }) {
  if (!p) return null;
  return (
    <div class="erreur-choix" role="alert">
      <p>{p.texte}</p>
      <button class="btn primary" onClick={() => onChoix(p.valeur)}>{p.bouton}</button>
    </div>
  );
}

// Terrain hors des zones du pack : nuit locale à saisir
function NuitAutre({ l, onChange }: { l: Lieu; onChange: (n: [number, number]) => void }) {
  if (l.zone !== 'autre') return null;
  const h = (i: 0 | 1) => (
    <input class="heure-courte" type="number" min={0} max={23} value={l.nuit[i]} onChange={(x) => { const n = +(x.target as HTMLInputElement).value; onChange(i ? [l.nuit[0], n] : [n, l.nuit[1]]); }} />
  );
  return <p class="hint">Nuit locale à {l.code} ({rg().libelles.autreZone}) : de {h(0)} h à {h(1)} h</p>;
}

// Case du bandeau de l'accueil : repos restant, orange pendant le repos et verte une fois terminé
export function CaseRepos() {
  const [, tic] = useState(0);
  useEffect(() => {
    loadAerodromes().then(() => tic((x) => x + 1));
    const t = setInterval(() => tic((x) => x + 1), 60000);
    return () => clearInterval(t);
  }, []);
  const e = etatRepos(list<Vol>('vols'), reglages());
  const now = Date.now();
  if (!e || e.premierDecollage <= now)
    return (
      <a class="bd-repos fini" href="#/repos">
        <span>Repos restant</span>
        <b>Terminé</b>
        <div class="bd-barre"><i style={{ width: '100%' }} /></div>
        <small>décollage possible</small>
      </a>
    );
  const fin = e.premierDecollage, debut = e.c.finAct;
  const fait = Math.max(0, Math.min(100, (100 * (now - debut)) / (fin - debut)));
  return (
    <a class="bd-repos" href="#/repos">
      <span>Repos restant</span>
      <b>{duree(fin - now)}</b>
      <div class="bd-barre"><i style={{ width: fait + '%' }} /></div>
      <small>{utc(fin)}</small>
    </a>
  );
}

export function ReposAero() {
  return reposActif() ? <CarteRepos /> : null;
}
function CarteRepos() {
  const [, tic] = useState(0);
  useEffect(() => {
    loadAerodromes().then(() => tic((x) => x + 1));
    const t = setInterval(() => tic((x) => x + 1), 60000);
    return () => clearInterval(t);
  }, []);
  const reg = reglages();
  const e = etatRepos(list<Vol>('vols'), reg);
  const now = Date.now();
  const majRepos = (p: Partial<NonNullable<Reglages['repos']>>) => put('reglages', { ...reg, repos: { ...(reg.repos || {}), ...p } } as any);
  const tz = e?.c.lieuRepos.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const enCours = !!e && e.reposEnCours;
  return (
    <Card title={rg().libelles.titre} actions={<a href="#/repos">Calculateur ›</a>}>
      <Tableau c={e?.c || null} debut={e?.amp.debut} premier={e ? e.premierDecollage : null} tz={tz} tzDebut={e ? lieu(e.amp.tr[0].dep).tz : undefined} enCours={enCours} now={now} />
      {e && enCours && <Choix p={e.c.proposition} onChoix={(x) => majRepos({ nuitRepos: x })} />}
      {e && enCours && <Detail c={e.c} />}
      {e?.alertes.map((a) => <div class="warn">{a}</div>)}
      {!e && <p class="hint">Aucun vol concerné ({rg().types.join(', ')}) ces 20 derniers jours.</p>}
      <div class="rp-opt"><Field label={rg().libelles.fenetre}><Select value={reg.repos?.nuitRepos || 'aero'} options={rg().libelles.fenetres} onChange={(x: NuitRepos) => majRepos({ nuitRepos: x })} /></Field></div>
      <div class="rp-opt"><Toggle value={!!reg.repos?.decalage} label={rg().libelles.decalage} onChange={(b) => majRepos({ decalage: b })} /></div>
      {e && <NuitAutre l={e.c.lieuRepos} onChange={(autre) => majRepos({ autre })} />}
    </Card>
  );
}

// ——— Calculateur « Repos vol » (indépendant du carnet) ———
// debut, fin : activité avant le 1er décollage et après le dernier atterrissage d'une amplitude (facultatif)
// option : réduit l'amplitude maximale (clé du pack, comme dans la saisie d'un vol)
interface VolCalc { date: string; dep: string; arr: string; dec: string; att: string; debut?: string; fin?: string; option?: string }
interface Calc { saisieUtc: boolean; decalage: boolean; nuitRepos: NuitRepos; autre?: [number, number]; vols: VolCalc[] }
const CLE = 'calculRepos';
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const volVide = (date = aujourdhui(), dep = ''): VolCalc => ({ date, dep, arr: '', dec: '', att: '' });
function charger(): Calc {
  const d: Calc = { saisieUtc: false, decalage: false, nuitRepos: 'aero', vols: [volVide()] };
  try {
    const x = JSON.parse(localStorage.getItem(CLE) || '{}');
    const c: Calc = { saisieUtc: x.saisieUtc ?? d.saisieUtc, decalage: x.decalage ?? d.decalage, nuitRepos: x.nuitRepos || d.nuitRepos, autre: x.autre, vols: x.vols?.length ? x.vols : d.vols };
    // Anciennes saisies : terrain, amplitude maximale, début et fin d'activité donnés une fois pour tous les vols
    const option = Object.keys(rg().libelles.options).find((k) => rg().amplitude[k] === x.maxH);
    c.vols = c.vols.map((v) => ({ ...v, dep: v.dep ?? x.terrain ?? '', arr: v.arr ?? x.terrain ?? '', option: v.option ?? option }));
    if (x.debut) c.vols[0].debut = x.debut;
    if (x.fin) c.vols[c.vols.length - 1].fin = x.fin;
    return c;
  } catch { return d; }
}
const ajouterMin = (hhmm: string, m: number) => {
  const [h, mi] = hhmm.split(':').map(Number);
  const t = (((h * 60 + mi + m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

export function CalculRepos() {
  if (!reposActif())
    return (
      <div class="page">
        <h1>Repos vol</h1>
        <p class="hint">Ce calculateur utilise les règles d'un pack de règles. Importez-le dans Réglages › Pack de règles.</p>
      </div>
    );
  return <Calculateur />;
}
function Calculateur() {
  const [s, setS] = useState<Calc>(charger);
  const [, tic] = useState(0);
  useEffect(() => { loadAerodromes().then(() => tic((x) => x + 1)); }, []);
  const maj = (p: Partial<Calc>) => setS((x) => { const n = { ...x, ...p }; localStorage.setItem(CLE, JSON.stringify(n)); return n; });
  const majVols = (f: (l: VolCalc[]) => VolCalc[]) => setS((x) => { const n = { ...x, vols: f(x.vols) }; localStorage.setItem(CLE, JSON.stringify(n)); return n; });
  const majVol = (i: number, p: Partial<VolCalc>) => majVols((l) => l.map((v, j) => (j === i ? { ...v, ...p } : v)));

  // Heure saisie en UTC ou à l'heure locale du terrain ; « apres » : première occurrence à partir de cet instant
  const instant = (date: string, hhmm: string, tz: string, apres?: number): number | null => {
    const m = /^(\d\d?):(\d\d)$/.exec(hhmm || '');
    if (!date || !m) return null;
    const base = Date.parse(`${date}T${m[1].padStart(2, '0')}:${m[2]}:00Z`);
    if (isNaN(base)) return null;
    let x = s.saisieUtc ? base : base - decalage(tz, base) * 60000;
    if (apres !== undefined) while (x < apres) x += 24 * H;
    return x;
  };
  // Même heure, ramenée dans les 24 h qui suivent « apres » (l'arrivée peut être datée de la veille en heure locale)
  const suivant = (x: number | null, apres: number) => { if (x !== null) while (x - 24 * H >= apres) x -= 24 * H; return x; };
  const regRepos = { nuitRepos: s.nuitRepos, autre: s.autre };
  const items: Amplitude[] = [], indices: number[] = [];
  let prec: number | undefined;
  let erreur = '';
  for (const [i, v] of s.vols.entries()) {
    if (!v.dec && !v.att) continue;
    // Terrain absent : même terrain que l'autre extrémité du vol, sinon heure de l'appareil
    const dep = v.dep || v.arr, arr = v.arr || v.dep, tzD = lieu(dep).tz, tzA = lieu(arr).tz;
    const t0 = instant(v.date, v.dec, tzD, prec), t1 = t0 === null ? null : suivant(instant(v.date, v.att, tzA, t0), t0);
    if (t0 === null || t1 === null) { erreur = `Vol ${i + 1} : date, décollage et atterrissage nécessaires.`; break; }
    let d = v.debut ? instant(v.date, v.debut, tzD) : null;
    while (d !== null && d > t0) d -= 24 * H;
    while (d !== null && d <= t0 - 24 * H) d += 24 * H;
    items.push({
      vols: [], tr: [{ dep, arr, t0, t1 }], debut: d ?? t0,
      // Fin d'activité : demandée sur le dernier vol seulement, sinon l'atterrissage
      finAct: (v.fin && i === s.vols.length - 1 ? suivant(instant(v.date, v.fin, tzA, t1), t1) : null) ?? t1,
      maxH: (v.option && rg().amplitude[v.option]) || rg().amplitude.normale,
    });
    indices.push(i);
    prec = t1;
  }
  // Un vol fait après la fin du repos ouvre une nouvelle amplitude ; le résultat porte sur la dernière
  const amps = erreur ? [] : grouper(items, regRepos).map((a) => ({ a, c: calculer(a, regRepos) }));
  const der = amps[amps.length - 1], c = der?.c || null, debut = der?.a.debut;
  const premier = c && (s.decalage ? moteur().premierDepart(c.fin, c.lieuRepos) : c.fin);
  const sansTerrain = !!c && !findAd(c.lieuRepos.code);
  const plusieurs = amps.length > 1;
  const alertes = amps.flatMap((x, n) => x.c.alertes.map((t) => (plusieurs ? `Amplitude ${n + 1} : ${t}` : t)));
  // Rang de l'amplitude que chaque vol ouvre
  const premiers = new Map<number, number>();
  let k = 0;
  amps.forEach((x, n) => { premiers.set(indices[k], n); k += x.a.tr.length; });
  const hs = s.saisieUtc ? 'UTC' : 'locale';

  return (
    <div class="page">
      <h1>Repos vol</h1>
      <p class="hint">Calculateur indépendant du carnet, pour anticiper : rien n'est enregistré comme vol. Fonctionne hors connexion ; la saisie reste sur cet appareil.</p>
      <Card title={plusieurs ? `Résultat : amplitude ${amps.length}` : 'Résultat'}>
        <Tableau c={c} debut={debut} premier={premier} tz={c?.lieuRepos.tz || 'UTC'} tzDebut={der && lieu(der.a.tr[0].dep).tz} enCours={!!c} />
        <Choix p={amps.find((x) => x.c.proposition)?.c.proposition} onChoix={(x) => maj({ nuitRepos: x })} />
        {c && <Detail c={c} />}
        {alertes.map((a) => <div class="warn">{a}</div>)}
        {erreur && <div class="warn">{erreur}</div>}
        {s.decalage && c && <p class="hint">{rg().libelles.aideDecalage} Jusqu'au {utc(c.finContrainte)}.</p>}
        <div class="rp-opt"><Field label={rg().libelles.fenetre} hint={s.nuitRepos === 'aero' && sansTerrain ? rg().libelles.fenetreSansTerrain : undefined}><Select value={s.nuitRepos} options={rg().libelles.fenetres} onChange={(x: NuitRepos) => maj({ nuitRepos: x })} /></Field></div>
        <div class="rp-opt"><Toggle value={s.decalage} label={rg().libelles.decalage} onChange={(b) => maj({ decalage: b })} /></div>
        {c && <NuitAutre l={c.lieuRepos} onChange={(autre) => maj({ autre })} />}
      </Card>
      <Card title="Activité et vols">
        <Toggle value={s.saisieUtc} label="Heures saisies en UTC (sinon en heure locale du terrain)" onChange={(b) => maj({ saisieUtc: b })} />
        {s.vols.map((v, i) => (
          <div class="rp-vol">
            {plusieurs && premiers.has(i) && (
              <div class="rp-amp">
                <b>Amplitude {premiers.get(i)! + 1}</b>
                {premiers.get(i)! > 0 && (() => { const x = amps[premiers.get(i)! - 1].c; return <span> · repos précédent terminé {utc(x.fin)} ({x.motif})</span>; })()}
              </div>
            )}
            <b>Vol {i + 1}</b>
            <div class="grid">
              <Field label="Date"><input type="date" value={v.date} onInput={(e) => majVol(i, { date: (e.target as HTMLInputElement).value })} /></Field>
              <TerrainField label="Départ" value={v.dep} onChange={(x) => majVol(i, { dep: x.toUpperCase() })} />
              <TerrainField label="Arrivée" value={v.arr} onChange={(x) => majVol(i, { arr: x.toUpperCase() })} />
              <Field label={`Décollage (${hs})`}><TimeInput value={v.dec} onChange={(x) => majVol(i, { dec: x })} /></Field>
              <Field label={`Atterrissage (${hs})`}><TimeInput value={v.att} onChange={(x) => majVol(i, { att: x })} /></Field>
              {(v.debut || premiers.has(i) || (!amps.length && i === 0)) && <Field label={`Début d'activité (${hs}, facultatif)`} hint="sinon le 1er décollage"><TimeInput value={v.debut || ''} onChange={(x) => majVol(i, { debut: x })} /></Field>}
              {i === s.vols.length - 1 && <Field label={`Fin d'activité (${hs}, facultatif)`} hint="sinon le dernier atterrissage"><TimeInput value={v.fin || ''} onChange={(x) => majVol(i, { fin: x })} /></Field>}
              {(v.option || premiers.has(i) || (!amps.length && i === 0)) && <Field label="Amplitude maximale"><Select value={v.option || ''} options={{ '': rg().amplitude.normale + ' h', ...Object.fromEntries(Object.entries(rg().libelles.options).map(([o, l]) => [o, `${rg().amplitude[o]} h (${l})`])) }} onChange={(x: string) => majVol(i, { option: x || undefined })} /></Field>}
            </div>
            {s.vols.length > 1 && <button class="btn small" onClick={() => majVols((l) => l.filter((_, j) => j !== i))}>Retirer ce vol</button>}
          </div>
        ))}
        <div class="row wrap">
          <button class="btn primary" onClick={() => majVols((l) => { const d = l[l.length - 1]; return [...l, { ...volVide(d?.date, d?.arr || d?.dep), dec: d?.att ? ajouterMin(d.att, 60) : '' }]; })}>Ajouter un vol</button>
          <button class="btn" onClick={() => confirm('Tout effacer ?') && maj({ vols: [volVide()] })}>Tout effacer</button>
        </div>
      </Card>
    </div>
  );
}
