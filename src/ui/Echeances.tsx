import { useState, useEffect, useRef } from 'preact/hooks';
import { Jauge, JaugeHeures, JaugeNormeA } from './Jauge';
import { Card, Pastille, Etat, Progres, Field, Select, Toggle, Chips } from './kit';
import { alertesQualifs, alertesExperience, alertesMarine, heuresPeriodes, normeA, toutesActions, UNITES, realisationsDe, approchesDatees, echeanceAction, Alerte } from '../alertes';
import { list, put, remove, get, reglages, recalcQualifs, echeanceCalculee } from '../store';
import { Qualif, Realisation, REGIMES, Regime, newId, today, dateFr, ActionPerso, hm } from '../model';

import { telecharger } from '../sauvegarde';

// Classement des échéances : par thème, puis par date (la plus proche d'abord), sans échéance et expirées à la fin
const GROUPES_Q = ['Médical', 'Militaire', 'Licence et qualifications civiles', 'ULM', 'Sans échéance', 'Expirées'];
function groupeQualif(q?: Qualif): string {
  if (!q) return 'Licence et qualifications civiles';
  if (q.mode === 'expiree') return 'Expirées';
  if (/MED|ECG|AUDIO|CEMPN|VSU/.test(q.code) || /médic|visite|électrocardio|audiogramme/i.test(q.nom)) return 'Médical';
  if (q.mode === 'aucune' && !q.echeance) return 'Sans échéance';
  if (q.regime === 'militaire' || q.cadre === 'militaire') return 'Militaire';
  if (q.regime === 'national') return 'ULM';
  return 'Licence et qualifications civiles';
}
const parDate = (a: Alerte[]) => [...a].sort((x, y) => (x.echeance || '9999').localeCompare(y.echeance || '9999') || x.titre.localeCompare(y.titre));

export function Echeances({ cible }: { cible?: string } = {}) {
  // #/echeances/eqa ou #/echeances/epa : ouvre l'onglet EQA / EPA sur la bonne famille (cercles de l'accueil)
  const fam = cible === 'eqa' ? 'EQA' : cible === 'epa' ? 'EPA' : '';
  const [onglet, setOnglet] = useState<'qualifs' | 'xp' | 'marine'>(fam ? 'marine' : cible === 'norme' ? 'xp' : 'qualifs');
  useEffect(() => {
    if (!fam) return;
    const t = setTimeout(() => document.getElementById('fam-' + fam)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80);
    return () => clearTimeout(t);
  }, [fam]);
  const [edit, setEdit] = useState<Qualif | null>(null);
  const [maj, setMaj] = useState<string | null>(null);
  const reg = reglages();
  const qa = alertesQualifs();

  async function ics() {
    const { icsEcheances } = await import('../pdf');
    const items = list<Qualif>('qualifs').filter((q) => q.mode === 'echeance' && q.echeance).map((q) => ({ titre: q.nom, date: q.echeance, preavis: q.preavis }));
    if (reg.profilMarine.actif)
      for (const a of alertesMarine()) if (a.echeance) items.push({ titre: `${a.groupe} ${a.titre}`, date: a.echeance, preavis: [10] });
    telecharger('echeances-carnet.ics', icsEcheances(items), 'text/calendar');
  }

  return (
    <div class="page">
      <div class="titlebar">
        <h1>Échéances</h1>
        <button class="btn small" onClick={ics} title="Ajoute les échéances et leurs rappels dans l'app Calendrier">Ajouter au Calendrier</button>
      </div>
      <div class="seg">
        <button class={onglet === 'qualifs' ? 'on' : ''} onClick={() => setOnglet('qualifs')}>Qualifications</button>
        <button class={onglet === 'xp' ? 'on' : ''} onClick={() => setOnglet('xp')}>Expérience</button>
        {reg.profilMarine.actif && <button class={onglet === 'marine' ? 'on' : ''} onClick={() => setOnglet('marine')}>EQA / EPA</button>}
      </div>

      {onglet === 'qualifs' && (
        <>
          {edit && <EditQualif q={edit} onClose={() => setEdit(null)} />}
          {GROUPES_Q.map((g, gi) => { const items = parDate(qa.filter((a) => groupeQualif(get<Qualif>('qualifs', a.id)) === g)); return items.length > 0 && (
          <Card title={g} actions={gi === 0 ? <button class="btn small" onClick={() => setEdit({ id: newId('q'), updatedAt: 0, nom: '', regime: 'civil', cadre: 'civil', mode: 'echeance', delivrance: '', echeance: '', preavis: [90, 30], code: '', notes: '' })}>+ Ajouter</button> : undefined}>
            <ul class="alertes">
              {items.map((a) => (
                <li class={'ligne-ech etat-' + a.niveau}>
                  <div class="haut">
                    <div class="grow click" onClick={() => setEdit(structuredClone(get<Qualif>('qualifs', a.id)!))}>
                      <div class="t">{a.titre} <span class={'reg ' + get<Qualif>('qualifs', a.id)?.regime}>{get<Qualif>('qualifs', a.id)?.regime === 'national' ? 'ULM' : REGIMES[get<Qualif>('qualifs', a.id)?.regime || 'civil'].split(' ')[0]}</span></div>
                      <div class="d">{a.detail}</div>
                    </div>
                    <div class="droite">
                      <Etat niveau={a.niveau} label={a.niveau === 'gris' ? 'Sans échéance' : undefined} />
                      {a.niveau !== 'gris' && <button class="btn small primary" onClick={() => setMaj(maj === a.id ? null : a.id)}>Mettre à jour</button>}
                    </div>
                  </div>
                  {maj === a.id && <MajQualif q={get<Qualif>('qualifs', a.id)!} onClose={() => setMaj(null)} />}
                </li>
              ))}
            </ul>
          </Card>
          ); })}
        </>
      )}

      {onglet === 'xp' && (
        <>
        {reg.profilMarine.actif && (() => { const n = normeA(); return (
          <div class="jauges un">
            <JaugeNormeA total={n.total} nuit={n.nuit} objTotal={n.objTotal} objNuit={n.objNuit} etatTotal={n.etatTotal} etatNuit={n.etatNuit} />
          </div>
        ); })()}
        {reg.profilMarine.actif && <div class="jauges trois">
          {heuresPeriodes().map((p) => <JaugeHeures titre={`${p.limite} h / ${p.id === 'annee' ? 'an' : p.id}`} periode={p.periode} vol={p.vol} limite={p.limite} />)}
        </div>}
        <Card title="Calculé depuis le carnet">
          <ul class="alertes">
            {alertesExperience().map((a) => (
              <li class={'ligne-ech etat-' + a.niveau}>
                <div class="haut"><div class="grow">
                  <div class="t">{a.titre}</div>
                  <div class="d">{a.detail}</div>
                  {a.progres && <div class="prog">{a.progres.map((p) => <Progres {...p} />)}</div>}
                </div><div class="droite"><Etat niveau={a.niveau} /></div></div>
              </li>
            ))}
          </ul>
          <p class="hint">Règles citées de mémoire (FCL.060, FCL.740.A, FCL.710, FCL.805, SFCL.160), à vérifier sur les textes en vigueur. La prorogation SEP compte les avions monomoteurs à pistons monopilotes, le TMG et les ULM multiaxes (sauf pour l'heure avec instructeur, qui ne peut pas se faire sur ULM). Norme A et limites d'heures : vols militaires uniquement ; limites sur mois, trimestre et année civils.</p>
        </Card>
        </>
      )}

      {onglet === 'marine' && <Marine />}
    </div>
  );
}

function Marine() {
  const reg = reglages();
  const p = reg.profilMarine;
  const unites = p.unites?.length ? p.unites : ['28F'];
  const al = alertesMarine();
  const actions = toutesActions();
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [majA, setMajA] = useState<string | null>(null);
  const [ajout, setAjout] = useState<string | null>(null);
  const majUnites = (u: string[]) => put('reglages', { ...reg, profilMarine: { ...p, unites: UNITES.filter((x) => u.includes(x)) } } as any);
  async function supprimerPerso(id: string) {
    if (!confirm('Supprimer cette échéance ? Les réalisations déjà saisies restent dans le carnet.')) return;
    await put('reglages', { ...reg, actionsPerso: (reg.actionsPerso || []).filter((a) => a.id !== id) } as any);
  }
  return (
    <>
      <div class="jauges">
        <Jauge titre="EQA" alertes={al.filter((a) => a.groupe === 'EQA')} />
        <Jauge titre="EPA" alertes={al.filter((a) => a.groupe === 'EPA')} />
      </div>
      <Card title="Unités suivies" actions={<a href="#/reglages/marine">Profil ›</a>}>
        <Chips options={Object.fromEntries(UNITES.map((u) => [u, u]))} value={unites} onChange={(v) => majUnites(v.length ? v : ['28F'])} />
        <p class="hint">
          Seules les échéances des unités cochées sont suivies et affichées. Les échéances civiles (licences, médical, expérience récente) sont toujours suivies.
          {' '}Profil : PIL CONF{p.nuitStd ? ' (standardisation de nuit)' : ''} · FAMI : {p.fami ? 'depuis le ' + dateFr(p.fami) : 'non'} · Vol de groupe : {p.volGroupe ? 'depuis le ' + dateFr(p.volGroupe) : 'non'} · Piste courte : {p.pisteCourte ? 'depuis le ' + dateFr(p.pisteCourte) : 'non'}.
          {' '}Validité jusqu'à la fin du mois de l'échéance ; EPA à 4 mois renouvelables dans les 45 jours avant la fin.
        </p>
      </Card>
      {unites.map((u) => {
        const deU = al.filter((a) => a.unite === u);
        return (['EQA', 'EPA'] as const).map((fam) => {
          const lignes = deU.filter((a) => a.groupe === fam).sort((x, y) => (x.echeance || '0000').localeCompare(y.echeance || '0000') || x.titre.localeCompare(y.titre));
          const cle = u + fam;
          return (
            <div id={u === unites[0] ? 'fam-' + fam : undefined} class="ancre-fam">
            <Card title={`${u} · ${fam}`} actions={<button class="btn small" onClick={() => setAjout(ajout === cle ? null : cle)}>+ Ajouter</button>}>
              {ajout === cle && <AjoutAction unite={u} famille={fam} onDone={() => setAjout(null)} />}
              {!lignes.length && <p class="muted">Aucune échéance {fam} enregistrée pour {u}. Ajoute-les avec « + Ajouter » quand tu les connais.</p>}
              {(['SOL', 'VOL'] as const).map((nat) => {
                const sous = lignes.filter((a) => (actions.find((x) => x.id === a.id)?.nature || 'VOL') === nat);
                if (!sous.length) return null;
                return (<>
              <h3 class="sous-groupe">{fam} {nat}</h3>
              <ul class="alertes">
                {sous.map((a) => {
                  const act = actions.find((x) => x.id === a.id)!;
                  const hist = act?.compteur ? approchesDatees(a.id) : realisationsDe(a.id);
                  return (
                    <li class={'ligne-ech etat-' + a.niveau}>
                      <div class="haut">
                        <div class="grow">
                          <div class="t">{a.titre}</div>
                          <div class="d">{a.detail}</div>
                          {act?.note && <div class="d">{act.note}</div>}
                        </div>
                        <div class="droite">
                          <Etat niveau={a.niveau} label={a.niveau === 'rouge' ? 'À faire' : undefined} />
                          <button class="btn small primary" onClick={() => setMajA(majA === a.id ? null : a.id)}>Mettre à jour</button>
                          <button class="link" onClick={() => setOuvert(ouvert === a.id ? null : a.id)}>Historique ({hist.length}) {ouvert === a.id ? '⌃' : '⌄'}</button>
                        </div>
                      </div>
                      {majA === a.id && <Saisie action={a.id} compteur={!!act?.compteur} onClose={() => setMajA(null)} />}
                      {ouvert === a.id && (act?.compteur ? <HistoriqueApproches action={a.id} /> : <Historique action={a.id} />)}
                      {ouvert === a.id && act?.perso && <button class="link danger" onClick={() => supprimerPerso(a.id)}>Supprimer cette échéance</button>}
                    </li>
                  );
                })}
              </ul>
                </>);
              })}
            </Card>
            </div>
          );
        });
      })}
    </>
  );
}

function AjoutAction({ unite, famille, onDone }: { unite: string; famille: 'EQA' | 'EPA'; onDone: () => void }) {
  const [a, setA] = useState<ActionPerso>({ id: newId('act'), unite, famille, nature: 'VOL', libelle: '', mois: 6 });
  async function ok() {
    if (!a.libelle.trim() || !(a.mois > 0)) return;
    const reg = reglages();
    await put('reglages', { ...reg, actionsPerso: [...(reg.actionsPerso || []), { ...a, libelle: a.libelle.trim() }] } as any);
    onDone();
  }
  return (
    <div class="subform">
      <div class="grid">
        <Field label="Intitulé"><input value={a.libelle} placeholder="ex. 1 appontage de jour" onInput={(e) => setA({ ...a, libelle: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Type"><Select value={a.nature} options={{ VOL: 'En vol', SOL: 'Au sol' }} onChange={(n: any) => setA({ ...a, nature: n })} /></Field>
        <Field label="Validité (mois)"><input type="number" min={1} max={60} value={a.mois} onInput={(e) => setA({ ...a, mois: parseInt((e.target as HTMLInputElement).value, 10) || 0 })} /></Field>
      </div>
      <div class="row"><button class="btn" onClick={onDone}>Annuler</button><button class="btn primary" onClick={ok}>Ajouter à {unite} {famille}</button></div>
    </div>
  );
}

// Date de réalisation propre à chaque EQA / EPA
function Saisie({ action, compteur, onClose }: { action: string; compteur?: boolean; onClose: () => void }) {
  const [date, setDate] = useState(today());
  const [type, setType] = useState<'2D' | '3D'>('2D');
  async function enregistrer() {
    if (!date) return;
    await put('realisations', { id: newId('r'), updatedAt: 0, action, date, note: compteur ? type : '' } as Realisation);
    onClose();
  }
  return (
    <div class="panneau-maj">
      <Field label={compteur ? "Date de l'approche" : 'Fait le'}><input type="date" value={date} max={today()} onInput={(e) => setDate((e.target as HTMLInputElement).value)} /></Field>
      {compteur && (
        <Field label="Type"><div class="seg mini2">
          {(['2D', '3D'] as const).map((t) => <button type="button" class={type === t ? 'on' : ''} onClick={() => setType(t)}>{t}</button>)}
        </div></Field>
      )}
      <div class="row">
        <button class="btn" onClick={onClose}>Annuler</button>
        <button class="btn primary" onClick={enregistrer}>Enregistrer</button>
      </div>
    </div>
  );
}

// Mise à jour rapide d'une qualification : date du contrôle (échéance recalculée si la validité est connue), sinon nouvelle échéance
function MajQualif({ q, onClose }: { q: Qualif; onClose: () => void }) {
  const [date, setDate] = useState(today());
  const [ech, setEch] = useState(q.echeance || '');
  const auto = !!q.validiteMois;
  const apercu = auto ? echeanceCalculee({ ...q, delivrance: date }, list<Qualif>('qualifs').map((x) => (x.id === q.id ? { ...q, delivrance: date } : x))) : ech;
  async function ok() {
    await put('qualifs', { ...q, delivrance: date || q.delivrance, echeance: auto ? apercu || q.echeance : ech, mode: 'echeance' } as Qualif);
    await recalcQualifs();
    onClose();
  }
  return (
    <div class="panneau-maj">
      <Field label="Date du contrôle / de la visite"><input type="date" value={date} max={today()} onInput={(e) => setDate((e.target as HTMLInputElement).value)} /></Field>
      {auto ? <Field label="Nouvelle échéance (calculée)"><input type="date" value={apercu || ''} disabled /></Field>
        : <Field label="Nouvelle échéance"><input type="date" value={ech} onInput={(e) => setEch((e.target as HTMLInputElement).value)} /></Field>}
      <div class="row">
        <button class="btn" onClick={onClose}>Annuler</button>
        <button class="btn primary" onClick={ok}>Enregistrer</button>
      </div>
    </div>
  );
}

function Historique({ action }: { action: string }) {
  const rs = list<Realisation>('realisations').filter((r) => r.action === action).sort((a, b) => b.date.localeCompare(a.date));
  const vols = realisationsDe(action).filter((d) => !rs.some((r) => r.date === d));
  return (
    <ul class="hist">
      {rs.map((r) => (
        <li>
          <input type="date" class="mini" value={r.date} onChange={(e) => { const d = (e.target as HTMLInputElement).value; if (d) put('realisations', { ...r, date: d } as Realisation); }} />{' '}
          <button class="link" onClick={() => confirm(`Retirer la réalisation du ${dateFr(r.date)} ?`) && remove('realisations', r.id)}>retirer</button>
        </li>
      ))}
      {vols.map((d) => <li>{dateFr(d)} <span class="muted">(coché dans un vol)</span></li>)}
      {!rs.length && !vols.length && <li class="muted">Aucune réalisation enregistrée.</li>}
    </ul>
  );
}

function HistoriqueApproches({ action }: { action: string }) {
  const apps = approchesDatees(action).reverse();
  return (
    <ul class="hist">
      {apps.slice(0, 30).map((x) => {
        const r = x.source === 'saisie' ? get<Realisation>('realisations', x.id) : undefined;
        return (
          <li>
            {r ? (
              <>
                <input type="date" class="mini" value={r.date} onChange={(e) => { const d = (e.target as HTMLInputElement).value; if (d) put('realisations', { ...r, date: d } as Realisation); }} />{' '}
                <select class="mini" value={r.note} onChange={(e) => put('realisations', { ...r, note: (e.target as HTMLSelectElement).value } as Realisation)}>
                  <option>2D</option><option>3D</option>
                </select>{' '}
                <button class="link" onClick={() => confirm(`Retirer l'approche du ${dateFr(r.date)} ?`) && remove('realisations', r.id)}>retirer</button>
              </>
            ) : (
              <>{dateFr(x.date)} · <b>{x.type}</b> <a class="muted" href={'#/vol/' + x.volId}>(saisie dans un vol)</a></>
            )}
          </li>
        );
      })}
      {!apps.length && <li class="muted">Aucune approche enregistrée.</li>}
    </ul>
  );
}

function EditQualif({ q: q0, onClose }: { q: Qualif; onClose: () => void }) {
  const [q, setQ] = useState(q0);
  const s = (p: Partial<Qualif>) => setQ((o) => ({ ...o, ...p }));
  const ref = useRef<HTMLDivElement>(null);
  // La fiche s'ouvre en haut de la liste : on la fait défiler à l'écran.
  useEffect(() => { ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, []);
  // Saisir une échéance active le suivi par date (sinon la qualification restait « sans échéance »).
  const setEch = (d: string) => s(d ? { echeance: d, mode: q.mode === 'expiree' && d < today() ? 'expiree' : 'echeance', preavis: q.preavis.length ? q.preavis : [90, 30] } : { echeance: d });
  return (
    <div ref={ref} style={{ scrollMarginTop: '12px' }}>
    <Card title={q.nom || 'Nouvelle qualification'} class="edit">
      <div class="grid">
        <Field label="Intitulé"><input value={q.nom} onInput={(e) => s({ nom: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Suivi"><Select value={q.mode} options={{ echeance: "Date d'échéance", aucune: 'Sans échéance', expiree: 'Expirée (suivi « depuis »)' }} onChange={(m: any) => s({ mode: m })} /></Field>
        <Field label="Date d'examen / délivrance / dernier contrôle"><input type="date" value={q.delivrance} onInput={(e) => s({ delivrance: (e.target as HTMLInputElement).value })} onChange={(e) => s({ delivrance: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Échéance" hint={q.validiteMois ? `calculée : ${dateFr(echeanceCalculee(q, list<Qualif>('qualifs').map((x) => (x.id === q.id ? q : x))) || '')}` : undefined}><input type="date" value={q.echeance} onInput={(e) => setEch((e.target as HTMLInputElement).value)} onChange={(e) => setEch((e.target as HTMLInputElement).value)} /></Field>
        <Field label="Rappels (jours avant, séparés par des virgules)"><input value={q.preavis.join(', ')} onChange={(e) => s({ preavis: (e.target as HTMLInputElement).value.split(/[,; ]+/).map(Number).filter((n) => n > 0) })} /></Field>
        <Field label="Régime"><Select value={q.regime} options={REGIMES} onChange={(r: Regime) => s({ regime: r })} /></Field>
        <Field label="Obtenue en cadre"><Select value={q.cadre} options={{ civil: 'Civil', militaire: 'Militaire' }} onChange={(r: any) => s({ cadre: r })} /></Field>
        <Field label="Validité (mois)" hint="si renseignée, l'échéance se calcule depuis la dernière date"><input inputMode="numeric" value={q.validiteMois || ''} onInput={(e) => s({ validiteMois: parseInt((e.target as HTMLInputElement).value, 10) || undefined })} /></Field>
        <div class="field"><span class="lbl">Principe de fin d'année</span><Toggle value={!!q.finDeAnnee} label="Échéance au 31 décembre" onChange={(b) => s({ finDeAnnee: b })} /></div>
        <div class="field"><span class="lbl">Méthode fin de mois</span><Toggle value={!!q.finDeMois} label="Échéance au dernier jour du mois" onChange={(b) => s({ finDeMois: b })} /></div>
        <Field label="Renouvelée aussi par (code)" hint="ex. CEMPN pour la VSU"><input value={q.renouveleePar || ''} onInput={(e) => s({ renouveleePar: (e.target as HTMLInputElement).value.toUpperCase() || undefined })} /></Field>
        <Field label="Code de calcul" hint="SEP active le suivi de prorogation ; REMA/REMU le remorquage"><input value={q.code} onInput={(e) => s({ code: (e.target as HTMLInputElement).value.toUpperCase() })} /></Field>
      </div>
      <Field label="Notes" wide><input value={q.notes} onInput={(e) => s({ notes: (e.target as HTMLInputElement).value })} /></Field>
      <div class="row">
        <button class="btn" onClick={onClose}>Annuler</button>
        {get('qualifs', q.id) && <button class="btn danger" onClick={async () => { if (confirm('Supprimer ?')) { await remove('qualifs', q.id); onClose(); } }}>Supprimer</button>}
        <button class="btn primary" onClick={async () => { await put('qualifs', q.echeance && q.mode === 'aucune' ? ({ ...q, mode: 'echeance' } as Qualif) : q); await recalcQualifs(); onClose(); }}>Enregistrer</button>
      </div>
    </Card>
    </div>
  );
}
export { Toggle, echeanceAction };
