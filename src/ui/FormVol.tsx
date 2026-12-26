import { useEffect, useState } from 'preact/hooks';
import { Field, HmInput, TimeInput, NumInput, Select, Card, Toggle, go, useMedia } from './kit';
import { get, list, put, remove, saveWithJournal, reglages } from '../store';
import { Vol, newVol, TypeAvion, Aeronef, CATEGORIES, REGIMES, FONCTIONS, Fonction, Categorie, Regime, diffTimes, hm, fnTotal, emptyFn, newId, dateFr, itineraire, Escale, escaleVide, sansEscales, avecEscales, Approche, Chrono } from '../model';
import { calcNuit, calcNuitItin, nuitAero, searchAd, findAd, Ad } from '../aero';
import { actionsSuivies, ActionPeriodique, classeApproche, packActif } from '../alertes';
import { pack, familles, SPE, libSpe } from '../pack';
import { concerneRepos } from '../repos';

// Les actions calculées automatiquement à partir des infos du vol (auto) n'ont pas de case à cocher

function actionActive(a: ActionPeriodique) {
  const d = a.activeDepuis(reglages().profilPack);
  return d !== null;
}

// Brouillon de nouveau vol mémorisé pour « Vol suivant »
let modele: Partial<Vol> | null = null;
// Vol à compléter depuis un enregistrement Démarrer / Arrêter : champs à appliquer comme une saisie (total, nuit, fonctions recalculés)
let depuisChrono: { champs: Partial<Vol>; id: string } | null = null;
export function volDepuisChrono(champs: Partial<Vol>, id: string) {
  depuisChrono = { champs, id };
}

export function FormVol({ id }: { id: string }) {
  const existant = id && id !== 'nouveau' ? get<Vol>('vols', id) : undefined;
  const [v, setV] = useState<Vol>(() => {
    if (existant) {
      // Le formulaire montre les compteurs du départ et de l'arrivée finale ; ceux des escales sont à part
      const c = structuredClone(existant);
      if (!c.etapes && c.escales?.length) c.etapes = c.escales.map((x) => escaleVide(c.date, x));
      return sansEscales(c);
    }
    const n = newVol();
    if (modele) Object.assign(n, modele);
    modele = null;
    // Par défaut : dernier aéronef utilisé
    const der = list<Vol>('vols').filter((x) => x.date).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)[0];
    if (der && !n.immat) Object.assign(n, { immat: der.immat, typeCode: der.typeCode, categorie: der.categorie, regime: der.regime, affectation: der.affectation, dep: der.arr });
    return n;
  });
  const nouveau = !existant;
  const [chrono] = useState(() => { const c = nouveau ? depuisChrono : null; depuisChrono = null; return c; });
  const fnActives = (Object.keys(v.fn) as Fonction[]).filter((k) => v.fn[k] > 0);
  const [fnMode, setFnMode] = useState<Fonction | 'split'>(() => (fnActives.length === 0 ? 'pic' : fnActives.length === 1 && v.fn[fnActives[0]] === v.total ? fnActives[0] : 'split'));
  // Nuit/jour recalculés à chaque changement d'heures, de date ou de terrains, sauf si le pilote les a modifiés à la main.
  const [autoNuit, setAutoNuit] = useState(true);
  const [plus, setPlus] = useState(!!pack()?.objectif && !!(v as any)[pack()!.objectif!.champ]);
  const [nouveauType, setNouveauType] = useState(false);
  const [msg, setMsg] = useState('');
  const large = useMedia('(min-width: 700px)');
  // iPhone : l'escale se remplit sur une page à part (brouillon validé par « Enregistrer l'escale »)
  const [page, setPage] = useState<{ i: number; e: Escale; neuve: boolean } | null>(null);
  const [, setAd] = useState(0);
  useEffect(() => {
    const f = () => setAd((x) => x + 1);
    window.addEventListener('aerodromes', f);
    return () => window.removeEventListener('aerodromes', f);
  }, []);

  const types = list<TypeAvion>('types').sort((a, b) => a.id.localeCompare(b.id));
  const typeChoisi = v.typeCode ? types.find((t) => t.id === v.typeCode && CATEGORIES[t.categorie]) : undefined;
  const aeronefs = list<Aeronef>('aeronefs');
  // Affectations déjà utilisées, selon le régime : un vol civil ou ULM ne propose pas les affectations du régime du pack.
  // Une nouvelle affectation tapée est retenue dès que le vol est enregistré.
  const affectations = affectationsPour(v.regime === SPE);
  const spe = v.regime === SPE && packActif();

  function maj(p: Partial<Vol>) {
    setV((old) => {
      let n = { ...old, ...p };
      // Changement de régime : on retire une affectation de l'autre régime
      if ('regime' in p && !('affectation' in p) && n.affectation && !affectationsPour(n.regime === SPE).includes(n.affectation)) n.affectation = '';
      // Une affectation du régime du pack passe le vol dans ce régime
      if ('affectation' in p && estAffSpe(n.affectation || '') && n.regime !== SPE) n.regime = SPE;
      // Temps total depuis les heures cale
      if ('depTime' in p || 'arrTime' in p) {
        const d = diffTimes(n.depTime, n.arrTime);
        if (d) n.total = d;
        else if ('depTime' in p && !n.arrTime && n.depTime && n.total > 0) n.arrTime = ajouterMinutes(n.depTime, n.total);
      }
      // Heure d'arrivée depuis l'heure de départ + temps de vol (reste modifiable à la main ensuite)
      let arrCalculee = false;
      if ('total' in p && !('arrTime' in p) && n.depTime && n.total > 0) {
        n.arrTime = ajouterMinutes(n.depTime, n.total);
        arrCalculee = true;
      }
      if (('total' in p || 'depTime' in p || 'arrTime' in p) && fnMode !== 'split') n.fn = { ...emptyFn(), [fnMode]: n.total };
      // Nuit proposée automatiquement (crépuscule civil)
      // Recalcul seulement si un terrain, une date ou une heure change (pas quand on modifie un compteur d'escale,
      // sinon un compteur remis à 0 serait aussitôt re-rempli)
      const sig = (e: Escale) => [e.code, e.date, e.arrTime, e.depTime].join('|');
      const changees = (n.etapes || []).map((e, i) => !old.etapes?.[i] || sig(old.etapes[i]) !== sig(e));
      const itinChange = 'etapes' in p && (changees.some(Boolean) || (old.etapes || []).length !== (n.etapes || []).length);
      if (autoNuit && (['date', 'dep', 'arr', 'depTime', 'arrTime'].some((k) => k in p) || arrCalculee || itinChange)) {
        const c = calcNuitItin(n.date, n.dep, n.depTime, n.arr, n.arrTime, n.etapes);
        if (c) n = appliquerNuit(n, c, changees);
      }
      return n;
    });
  }
  function choisirImmat(im: string) {
    im = im.toUpperCase().trim();
    const a = get<Aeronef>('aeronefs', im);
    const t = a ? get<TypeAvion>('types', a.typeCode) : undefined;
    const precedent = list<Vol>('vols').filter((x) => x.immat === im && x.date).sort((a, b) => b.date.localeCompare(a.date))[0];
    maj(t ? { immat: im, typeCode: t.id, categorie: t.categorie, regime: precedent?.regime || t.regimeDefaut, affectation: precedent ? precedent.affectation : '' } : { immat: im });
  }
  function choisirType(code: string) {
    const t = get<TypeAvion>('types', code);
    // une immatriculation = un seul appareil : si l'appareil choisi est d'un autre type, on le retire
    const a = v.immat ? get<Aeronef>('aeronefs', v.immat) : undefined;
    const vider = a && a.typeCode !== code ? { immat: '' } : {};
    maj(t ? { typeCode: code, categorie: t.categorie, regime: t.regimeDefaut, ...vider } : { typeCode: code, ...vider });
  }
  function setFn(m: Fonction | 'split') {
    setFnMode(m);
    if (m !== 'split') {
      setV((o) => ({ ...o, fn: { ...emptyFn(), [m]: o.total }, cdb: m === 'pic' || m === 'instr' ? 'SELF' : o.cdb === 'SELF' ? '' : o.cdb }));
    }
  }
  function majEscale(i: number, e: Escale) {
    maj({ etapes: (v.etapes || []).map((x, j) => (j === i ? e : x)) });
  }
  function ajouterEscale() {
    const e = escaleVide(v.date);
    if (large) maj({ etapes: [...(v.etapes || []), e] });
    else setPage({ i: (v.etapes || []).length, e, neuve: true });
  }
  function supprimerEscale(i: number) {
    maj({ etapes: (v.etapes || []).filter((_, j) => j !== i) });
  }
  function proposerNuit() {
    const c = calcNuitItin(v.date, v.dep, v.depTime, v.arr, v.arrTime, v.etapes);
    if (!c) return setMsg('Calcul impossible : il faut la date, les deux terrains connus et les heures cale.');
    setAutoNuit(true);
    setV(appliquerNuit(v, c));
    setMsg(`Nuit calculée : ${hm(c.nuit, '0:00')} (crépuscule civil, trajet direct).`);
  }

  const somme = fnTotal(v);
  const erreurs: string[] = [];
  if (!v.date) erreurs.push('Date manquante.');
  if (somme !== v.total) erreurs.push(`Les fonctions (${hm(somme, '0:00')}) ne font pas le temps total (${hm(v.total, '0:00')}).`);
  if (v.nuit > v.total) erreurs.push('Le temps de nuit dépasse le temps total.');
  if (v.ifr > v.total) erreurs.push('Le temps IFR dépasse le temps total.');
  (v.etapes || []).forEach((e, i) => { if (!e.code) erreurs.push(`Escale ${i + 1} : terrain manquant (elle ne sera pas enregistrée).`); });

  // Champs repris d'un vol enregistré (Démarrer / Arrêter), appliqués comme une saisie pour recalculer total, nuit et fonctions
  useEffect(() => { if (chrono) maj(chrono.champs); }, []);

  async function enregistrer(suite = false) {
    // Escale sans aucun compteur saisi : 1 atterrissage et 1 décollage de jour par défaut (un 0 choisi à la main est respecté)
    const etapes = (v.etapes || []).map((e) => ({ ...e, code: e.code.toUpperCase().trim() })).filter((e) => e.code)
      .map((e) => (e.attJour || e.attNuit || e.decJour || e.decNuit || e.tag || e.tagNuit ? e : { ...e, attJour: 1, decJour: 1 }));
    const out: Vol = avecEscales({ ...v, etapes, dep: v.dep.toUpperCase().trim(), arr: v.arr.toUpperCase().trim(), immat: v.immat.toUpperCase().trim(), affectation: (v.affectation || '').trim() });
    const connu = out.immat ? get<Aeronef>('aeronefs', out.immat) : undefined;
    if (connu && connu.typeCode && out.typeCode !== connu.typeCode) out.typeCode = connu.typeCode;
    if (out.immat && out.typeCode && !connu) await put('aeronefs', { id: out.immat, updatedAt: 0, typeCode: out.typeCode, exploitant: '' } as Aeronef);
    await saveWithJournal('vols', out);
    if (chrono) { const c = get<Chrono>('chronos', chrono.id); if (c) await put('chronos', { ...c, volId: out.id } as Chrono); }
    if (suite) {
      modele = { date: out.date, dep: out.arr, immat: out.immat, typeCode: out.typeCode, categorie: out.categorie, regime: out.regime, affectation: out.affectation, cdb: out.cdb, depTime: '', arrTime: '' };
      go('/vol/nouveau?' + Date.now());
    } else history.length > 1 ? history.back() : go('/vols');
  }
  async function supprimer() {
    if (!confirm('Supprimer ce vol ? (la suppression reste tracée dans le journal)')) return;
    await remove('vols', v.id);
    go('/vols');
  }
  function dupliquer() {
    modele = { ...structuredClone(v), id: undefined as any, journal: [], source: undefined };
    delete (modele as any).id;
    go('/vol/nouveau?' + Date.now());
  }

  if (page && !large) {
    const e = page.e;
    const fermer = () => setPage(null);
    return (
      <div class="page form">
        <div class="titlebar">
          <h1><a class="back" onClick={fermer}>‹</a> Escale {page.i + 1}</h1>
        </div>
        <Card title={`${v.dep || 'Départ'} → … → ${v.arr || 'Arrivée'}`}>
          <EscaleChamps e={e} regime={v.regime} set={(x) => setPage({ ...page, e: x })} />
        </Card>
        <div class="bottomactions">
          <button class="btn primary" onClick={() => {
            const l = [...(v.etapes || [])];
            if (page.neuve) l.push(e); else l[page.i] = e;
            maj({ etapes: l }); fermer();
          }}>Enregistrer l'escale</button>
          <button class="btn" onClick={() => {
            const vide = escaleVide(v.date);
            const l = [...(v.etapes || [])];
            if (page.neuve) l.push(vide); else l[page.i] = vide;
            maj({ etapes: l }); fermer();
          }}>Vider l'escale</button>
          <button class="btn danger" onClick={() => { if (!page.neuve) supprimerEscale(page.i); fermer(); }}>Supprimer l'escale</button>
        </div>
      </div>
    );
  }

  return (
    <div class="page form">
      <div class="titlebar">
        <h1>{nouveau ? 'Nouveau vol' : 'Vol'}</h1>
        <div class="actions">
          <button class="btn" onClick={() => history.back()}>Annuler</button>
          <button class="btn primary" onClick={() => enregistrer()}>Enregistrer</button>
        </div>
      </div>

      <Card title="Vol">
        <div class="grid">
          <Field label="Date (UTC)"><input type="date" value={v.date} onInput={(e) => maj({ date: (e.target as HTMLInputElement).value })} /></Field>
          <TerrainField label="Départ" value={v.dep} onChange={(s) => maj({ dep: s })} />
          <Field label="Heure départ (cale, UTC)"><TimeInput value={v.depTime} onChange={(s) => maj({ depTime: s })} /></Field>
          <TerrainField label="Arrivée" value={v.arr} onChange={(s) => maj({ arr: s })} />
          <Field label="Heure arrivée (cale, UTC)"><TimeInput value={v.arrTime} onChange={(s) => maj({ arrTime: s })} /></Field>
          <Field label="Temps total" hint={v.depTime ? (v.arrTime ? 'lié aux heures : le modifier recalcule l\'arrivée' : 'remplit l\'heure d\'arrivée') : undefined}><HmInput value={v.total} onChange={(m) => maj({ total: m })} /></Field>
          {v.demiJournee && <Field label="Demi-journée (reprise)"><input value={v.demiJournee} onInput={(e) => maj({ demiJournee: (e.target as HTMLInputElement).value })} /></Field>}
        </div>
        {!large && (v.etapes || []).length > 0 && (
          <ul class="escales-liste">
            {(v.etapes || []).map((e, i) => (
              <li onClick={() => setPage({ i, e: structuredClone(e), neuve: false })}>
                <b>Escale {i + 1} · {e.code || '?'}</b>
                <span class="muted">{e.arrTime || '--:--'} → {e.depTime || '--:--'} · {(e.attJour + e.attNuit) || 1} LDG{e.tag + e.tagNuit ? ` · ${e.tag + e.tagNuit} TAG` : ''}{e.approches.length ? ` · ${e.approches.reduce((s, a) => s + a.nb, 0)} app.` : ''}</span>
                <span class="chev">›</span>
              </li>
            ))}
          </ul>
        )}
        <button type="button" class="btn" onClick={ajouterEscale}>+ Escale (moteurs tournants)</button>
      </Card>

      {large && (v.etapes || []).map((e, i) => (
        <Card title={`Escale ${i + 1}${e.code ? ' · ' + e.code : ''}`}>
          <EscaleChamps e={e} regime={v.regime} set={(x) => majEscale(i, x)} />
          <div class="row escale-actions">
            <button type="button" class="btn small" onClick={() => majEscale(i, escaleVide(v.date))}>Vider l'escale</button>
            <button type="button" class="btn danger small" onClick={() => supprimerEscale(i)}>Supprimer l'escale</button>
            {i === (v.etapes || []).length - 1 && <button type="button" class="btn small" onClick={ajouterEscale}>+ Escale suivante</button>}
          </div>
        </Card>
      ))}

      <Card title="Aéronef">
        <div class="grid">
          <Field label="Type d'appareil" hint={v.immat && get<Aeronef>('aeronefs', v.immat) ? 'changer de type vide l\'immatriculation' : undefined}>
            <select value={v.typeCode} onChange={(e) => { const x = (e.target as HTMLSelectElement).value; if (x === '__new') { setNouveauType(true); (e.target as HTMLSelectElement).value = v.typeCode; } else choisirType(x); }}>
              <option value="">—</option>
              {(Object.keys(CATEGORIES) as Categorie[]).filter((c) => types.some((t) => t.categorie === c)).map((c) => (
                <optgroup label={CATEGORIES[c]}>
                  {types.filter((t) => t.categorie === c).map((t) => <option value={t.id}>{t.id}{t.modele && t.modele !== t.id ? ` (${t.constructeur} ${t.modele})` : ''}</option>)}
                </optgroup>
              ))}
              <option value="__new">+ Nouveau type…</option>
            </select>
          </Field>
          <Field label="Immatriculation / numéro">
            <ChoixImmat valeur={v.immat} typeCode={v.typeCode} aeronefs={aeronefs} onChoisir={choisirImmat} />
          </Field>
          {/* La catégorie suit le type : un type est toujours de la même catégorie (pilote, 2026-12-16) */}
          <Field label="Catégorie" hint={typeChoisi ? `fixée par le type ${typeChoisi.id}` : undefined}><Select value={v.categorie} options={typeChoisi ? { [typeChoisi.categorie]: CATEGORIES[typeChoisi.categorie], ...(v.categorie !== typeChoisi.categorie ? { [v.categorie]: CATEGORIES[v.categorie] } : {}) } : CATEGORIES} onChange={(c: Categorie) => maj(c === 'ulm' ? { categorie: c, regime: 'national' } : { categorie: c, regime: v.regime === 'national' ? 'civil' : v.regime })} /></Field>
          {/* ULM classe 3 = régime national : une seule notion, pas de choix à faire */}
          {v.categorie !== 'ulm' && <Field label="Régime"><Select value={v.regime} options={Object.fromEntries(Object.entries(REGIMES).filter(([k]) => k !== 'national'))} onChange={(r: Regime) => maj({ regime: r })} /></Field>}
          <Field label="Affectation / club">
            <ChoixAffectation valeur={v.affectation} liste={affectations} onChange={(a) => maj({ affectation: a })} />
          </Field>
        </div>
        {nouveauType && <NouveauType onDone={(code) => { setNouveauType(false); if (code) choisirType(code); }} />}
      </Card>

      <Card title="Fonction et équipage">
        <div class="seg">
          {(Object.keys(FONCTIONS) as Fonction[]).map((k) => (
            <button type="button" class={fnMode === k ? 'on' : ''} onClick={() => setFn(k)}>{FONCTIONS[k].split(' ')[0]}</button>
          ))}
          <button type="button" class={fnMode === 'split' ? 'on' : ''} onClick={() => setFn('split')}>Répartir</button>
        </div>
        {fnMode === 'split' && (
          <div class="grid">
            {(Object.keys(FONCTIONS) as Fonction[]).map((k) => (
              <Field label={FONCTIONS[k]}><HmInput value={v.fn[k]} onChange={(m) => setV({ ...v, fn: { ...v.fn, [k]: m } })} /></Field>
            ))}
          </div>
        )}
        <div class="grid">
          <Field label="Commandant de bord" hint="SELF si vous êtes CDB, sinon trigramme ou nom"><input value={v.cdb} autoCapitalize="characters" onInput={(e) => maj({ cdb: (e.target as HTMLInputElement).value })} /></Field>
        </div>
      </Card>

      <Card title="Conditions">
        <div class="grid">
          <Field label="Jour" hint={autoNuit ? 'calculé automatiquement' : 'modifié à la main'}><HmInput value={Math.max(0, v.total - v.nuit)} onChange={(m) => { setAutoNuit(false); maj({ nuit: Math.max(0, v.total - m) }); }} /></Field>
          <Field label="Nuit" hint={autoNuit ? 'calculé automatiquement' : 'modifié à la main'}><div class="row"><HmInput value={v.nuit} onChange={(m) => { setAutoNuit(false); maj({ nuit: m }); }} /><button type="button" class="btn small" onClick={proposerNuit}>Recalculer</button></div></Field>
          <Field label="IFR"><div class="row"><HmInput value={v.ifr} onChange={(m) => maj({ ifr: m })} /><button type="button" class="btn small" onClick={() => maj({ ifr: v.total })}>= total</button></div></Field>
        </div>
        {msg && <p class="hint">{msg}</p>}
        <NuitAeroInfo v={v} />
      </Card>

      <Card title="Décollages, atterrissages et approches">
        {(v.etapes || []).length > 0 && <p class="hint">Au départ de {v.dep || '?'} et à l'arrivée à {v.arr || '?'} seulement : les escales ont leurs propres compteurs, ajoutés automatiquement au vol.</p>}
        <div class="grid">
          <Field label="Décollages jour"><NumInput value={v.decJour} onChange={(n) => maj({ decJour: n })} /></Field>
          <Field label="Décollages nuit"><NumInput value={v.decNuit} onChange={(n) => maj({ decNuit: n })} /></Field>
          <Field label="LDG jour (atterrissages)"><NumInput value={v.attJour} onChange={(n) => maj({ attJour: n })} /></Field>
          <Field label="LDG nuit (atterrissages)"><NumInput value={v.attNuit} onChange={(n) => maj({ attNuit: n })} /></Field>
          <Field label="TAG jour (touchers)"><NumInput value={v.tag || 0} onChange={(n) => maj({ tag: n })} /></Field>
          <Field label="TAG nuit (touchers)"><NumInput value={v.tagNuit || 0} onChange={(n) => maj({ tagNuit: n })} /></Field>
          <Field label="Remises de gaz"><NumInput value={v.rdg || 0} onChange={(n) => maj({ rdg: n })} /></Field>
        </div>
        <Approches v={v} set={(a) => maj({ approches: a })} />
        <Toggle value={plus} onChange={setPlus} label="Champs complémentaires (FAA, planeur, remorquage)" />
        {plus && (
          <div class="grid">
            <Field label="IMC réel (FAA)"><HmInput value={v.imcReel} onChange={(m) => maj({ imcReel: m })} /></Field>
            <Field label="IMC simulé (FAA)"><HmInput value={v.imcSimule} onChange={(m) => maj({ imcSimule: m })} /></Field>
            <Field label="Pilote de sécurité (IMC simulé)"><input value={v.pilSecurite} onInput={(e) => maj({ pilSecurite: (e.target as HTMLInputElement).value })} /></Field>
            <Field label="Planeurs remorqués"><NumInput value={v.remorques} onChange={(n) => maj({ remorques: n })} /></Field>
            <Field label="Mode de lancement (planeur)"><Select value={v.lancement} vide="—" options={['Remorqué', 'Treuil', 'Autonome', 'Sandow']} onChange={(s) => maj({ lancement: s })} /></Field>
            <Field label="Lancements"><NumInput value={v.nbLancements} onChange={(n) => maj({ nbLancements: n })} /></Field>
            {pack()?.objectif && <div class="field"><span class="lbl">{pack()!.libelles.objectif!}</span><Toggle value={!!(v as any)[pack()!.objectif!.champ]} label={pack()!.objectif!.controle} onChange={(b) => maj({ [pack()!.objectif!.champ]: b })} /></div>}
            <Field label="Nature du vol"><Select value={v.nature} vide="—" options={['Instruction', 'Privé', 'Contrôle', 'Mission', 'Entraînement', 'Remorquage', 'Convoyage']} onChange={(s) => maj({ nature: s })} /></Field>
          </div>
        )}
      </Card>

      {concerneRepos(v) && (
        <Card title={pack()!.repos!.libelles.titre}>
          <div class="grid">
            <Field label="Début d'activité (UTC)" hint="facultatif : sinon l'heure de départ"><TimeInput value={v.debutActivite || ''} onChange={(s) => maj({ debutActivite: s || undefined })} /></Field>
            <Field label="Fin d'activité (UTC)" hint="facultatif : sinon l'heure d'arrivée"><TimeInput value={v.finActivite || ''} onChange={(s) => maj({ finActivite: s || undefined })} /></Field>
          </div>
          <div class="checks">
            {Object.entries(pack()!.repos!.libelles.options).map(([k, l]) => (
              <Toggle value={v.amplitudeOption === k} label={`${l} (amplitude ${pack()!.repos!.amplitude[k]} h)`} onChange={(b) => maj({ amplitudeOption: b ? k : undefined })} />
            ))}
          </div>
        </Card>
      )}

      {spe && (
        <Card title={`${familles().join(' / ')} réalisés pendant ce vol`}>
          <div class="checks">
            {actionsSuivies().filter((a) => a.nature === 'VOL' && actionActive(a) && !a.compteur && !a.auto).map((a) => (
              <Toggle value={v.actions.includes(a.id)} label={`${a.unite} ${a.famille} · ${a.libelle}`} onChange={(b) => maj({ actions: b ? [...v.actions, a.id] : v.actions.filter((x) => x !== a.id) })} />
            ))}
          </div>
                  <p class="hint">{pack()!.aideActions}</p>
        </Card>
      )}

      <Card title="Remarques et visas">
        <textarea rows={3} value={v.remarques} placeholder="SPIC, contrôle, visa instructeur…" onInput={(e) => maj({ remarques: (e.target as HTMLTextAreaElement).value })} />
      </Card>

      {erreurs.length > 0 && <div class="warn">{erreurs.map((e) => <div>⚠ {e}</div>)}</div>}

      <div class="bottomactions">
        <button class="btn primary" onClick={() => enregistrer()}>Enregistrer</button>
        <button class="btn" onClick={() => enregistrer(true)}>Enregistrer et vol suivant</button>
        {!nouveau && <button class="btn" onClick={dupliquer}>Dupliquer</button>}
        {!nouveau && <button class="btn danger" onClick={supprimer}>Supprimer</button>}
      </div>

      {!nouveau && (v.journal?.length || 0) > 0 && (
        <Card title="Journal des modifications">
          <ul class="journal">
            {v.journal.map((j) => (
              <li><span class="muted">{j.at.slice(0, 16).replace('T', ' ')} UTC</span> {j.action}{j.champ ? ` · ${j.champ} : ${j.avant || '∅'} → ${j.apres || '∅'}` : ''}{j.note ? ` · ${j.note}` : ''}</li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export function TerrainField(p: { label: string; value: string; onChange: (s: string) => void }) {
  const [q, setQ] = useState(p.value);
  const [open, setOpen] = useState(false);
  useEffect(() => setQ(p.value), [p.value]);
  const sugg: Ad[] = open ? searchAd(q) : [];
  const ad = findAd(p.value);
  return (
    <Field label={p.label} hint={ad ? `${ad.nom} (${ad.pays})` : p.value ? 'terrain inconnu : ajoutez-le dans Réglages › Terrains pour la carte et la nuit' : undefined}>
      <div class="ac">
        <input value={q} autoCapitalize="characters" placeholder="OACI" onFocus={() => setOpen(true)}
          onInput={(e) => { setQ((e.target as HTMLInputElement).value.toUpperCase()); setOpen(true); }}
          onBlur={() => setTimeout(() => { setOpen(false); p.onChange(q.trim()); }, 150)} />
        {sugg.length > 0 && (
          <ul class="sugg">
            {sugg.map((a) => <li onMouseDown={() => { setQ(a.code); p.onChange(a.code); setOpen(false); }}><b>{a.code}</b> {a.nom} <span class="muted">{a.pays}</span></li>)}
          </ul>
        )}
      </div>
    </Field>
  );
}

const TYPES_APP = ['ILS', 'LOC', 'VOR', 'VOR/DME', 'NDB', 'RNP LNAV', 'RNP LNAV/VNAV', 'RNP LPV', 'SRA', 'Circling', 'N-1 (moteur en panne)', ...Object.keys(pack()?.approches || {})];

// Applique le calcul de nuit sans toucher aux décollages/atterrissages déjà saisis (un vol peut commencer
// de jour et finir de nuit) : propose seulement le premier décollage et le dernier atterrissage s'il n'y a rien.
function appliquerNuit(v: Vol, c: { nuit: number; decNuit: boolean; attNuit: boolean; escales?: { attNuit: boolean; decNuit: boolean }[] }, escalesAFaire?: boolean[]): Vol {
  const n = { ...v, nuit: Math.min(c.nuit, v.total || c.nuit) };
  if (c.escales?.length && v.etapes) {
    n.etapes = v.etapes.map((e, i) => {
      const x = c.escales![i];
      if (!x || (escalesAFaire && !escalesAFaire[i])) return e;
      const r = { ...e };
      if (!e.attJour && !e.attNuit) Object.assign(r, x.attNuit ? { attNuit: 1 } : { attJour: 1 });
      if (!e.decJour && !e.decNuit) Object.assign(r, x.decNuit ? { decNuit: 1 } : { decJour: 1 });
      return r;
    });
  }
  if (!v.decJour && !v.decNuit) Object.assign(n, c.decNuit ? { decNuit: 1 } : { decJour: 1 });
  if (!v.attJour && !v.attNuit) Object.assign(n, c.attNuit ? { attNuit: 1 } : { attJour: 1 });
  return n;
}

function EscaleChamps({ e, set, regime }: { e: Escale; set: (e: Escale) => void; regime: Vol['regime'] }) {
  const m = (p: Partial<Escale>) => set({ ...e, ...p });
  return (
    <>
      <div class="grid">
        <TerrainField label="Terrain (OACI)" value={e.code} onChange={(s) => m({ code: s.toUpperCase() })} />
        <Field label="Date (UTC)"><input type="date" value={e.date} onInput={(x) => m({ date: (x.target as HTMLInputElement).value })} /></Field>
        <Field label="Heure d'arrivée (UTC)"><TimeInput value={e.arrTime} onChange={(s) => m({ arrTime: s })} /></Field>
        <Field label="Heure de départ (UTC)"><TimeInput value={e.depTime} onChange={(s) => m({ depTime: s })} /></Field>
      </div>
      <div class="grid">
        <Field label="LDG jour (atterrissages)"><NumInput value={e.attJour} onChange={(n) => m({ attJour: n })} /></Field>
        <Field label="LDG nuit (atterrissages)"><NumInput value={e.attNuit} onChange={(n) => m({ attNuit: n })} /></Field>
        <Field label="TAG jour (touchers)"><NumInput value={e.tag} onChange={(n) => m({ tag: n })} /></Field>
        <Field label="TAG nuit (touchers)"><NumInput value={e.tagNuit} onChange={(n) => m({ tagNuit: n })} /></Field>
        <Field label="Remises de gaz"><NumInput value={e.rdg} onChange={(n) => m({ rdg: n })} /></Field>
        <Field label="Décollages jour"><NumInput value={e.decJour} onChange={(n) => m({ decJour: n })} /></Field>
        <Field label="Décollages nuit"><NumInput value={e.decNuit} onChange={(n) => m({ decNuit: n })} /></Field>
      </div>
      <Approches v={{ approches: e.approches, regime }} set={(a) => m({ approches: a })} />
      <p class="hint">Atterrissage et redécollage proposés jour ou nuit selon les heures ; 1 de chaque est compté si tous les compteurs restent à 0.</p>
    </>
  );
}

// Heures de nuit aéronautique aux terrains et moment (jour/nuit) du décollage et de l'atterrissage
function NuitAeroInfo({ v }: { v: Vol }) {
  const terr = [...new Set(itineraire(v))];
  const lignes = terr.map((c) => [c, nuitAero(v.date, c)] as const).filter(([, n]) => n);
  if (!v.date || !lignes.length) return null;
  const c = calcNuit(v.date, v.dep, v.depTime, v.arr, v.arrTime);
  return (
    <p class="hint">
      Nuit aéronautique (UTC) le {dateFr(v.date)} : {lignes.map(([code, n]) => `${code} ${n!.debut} → ${n!.fin}`).join(' · ')}
      {c && <><br />Décollage de {c.decNuit ? 'nuit' : 'jour'}, atterrissage de {c.attNuit ? 'nuit' : 'jour'}.</>}
    </p>
  );
}

function Approches({ v, set }: { v: { approches: Approche[]; regime: Vol['regime'] }; set: (a: Approche[]) => void }) {
  const [oui, setOui] = useState(v.approches.length > 0);
  const maj = (i: number, p: Partial<Vol['approches'][number]>) => set(v.approches.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div class="approches">
      <Toggle value={oui} label="Approches aux instruments" onChange={(b) => { setOui(b); if (b && !v.approches.length) set([{ type: 'ILS', nb: 1 }]); if (!b) set([]); }} />
      {oui && (
        <>
          {v.approches.map((a, i) => {
            const force = (a.type.match(/\b([23]D)\s*$/i) || [])[1]?.toUpperCase() as '2D' | '3D' | undefined;
            const base = a.type.replace(/\s*\b[23]D\s*$/i, '').trim();
            const connu = TYPES_APP.includes(base);
            const cl = classeApproche(a.type);
            const avec = (b: string, f?: string) => (f ? `${b} ${f}` : b).trim();
            return (
              <div class="row ligne-app">
                <select value={connu ? base : '__autre'} onChange={(e) => { const t = (e.target as HTMLSelectElement).value; maj(i, { type: t === '__autre' ? avec('Autre', force) : avec(t, force) }); }}>
                  {TYPES_APP.map((t) => <option value={t}>{t}{classeApproche(t) ? ` (${classeApproche(t)})` : ''}</option>)}
                  <option value="__autre">Autre…</option>
                </select>
                {!connu && <input class="autre" value={base === 'Autre' ? '' : base} placeholder="Type d'approche" onInput={(e) => maj(i, { type: avec((e.target as HTMLInputElement).value || 'Autre', force) })} />}
                <div class="seg mini2">
                  {(['2D', '3D'] as const).map((c) => (
                    <button type="button" class={cl === c ? 'on' : ''} onClick={() => maj(i, { type: avec(base, force === c ? undefined : c) })}>{c}</button>
                  ))}
                </div>
                <span class="src2d">{force ? 'modifié' : cl ? 'auto' : 'à choisir'}</span>
                <NumInput value={a.nb} onChange={(n) => maj(i, { nb: n })} min={1} />
                <button type="button" class="btn small" onClick={() => set(v.approches.filter((_, j) => j !== i))}>✕</button>
              </div>
            );
          })}
          <button type="button" class="btn small" onClick={() => set([...v.approches, { type: 'ILS', nb: 1 }])}>+ Approche</button>
          {v.regime === SPE && packActif() && <p class="hint">Ces approches comptent pour les actions périodiques d'approches. 2D et 3D sont déduits du type, tu peux les forcer avec les boutons.</p>}
        </>
      )}
    </div>
  );
}

export function NouveauType({ onDone }: { onDone: (code?: string) => void }) {
  const [t, setT] = useState<TypeAvion>({ id: '', updatedAt: 0, constructeur: '', modele: '', variante: '', categorie: 'avion', moteurs: 'SE', equipage: 'SP', turbine: false, regimeDefaut: 'civil', classe: 'SEP(T)', tw: false, rg: false, vp: false, slpc: false });
  const s = (p: Partial<TypeAvion>) => { setT({ ...t, ...p }); setProche(''); setForcer(false); };
  const [proche, setProche] = useState('');
  const [forcer, setForcer] = useState(false);
  return (
    <div class="subform">
      <h3>Nouveau type d'aéronef</h3>
      <TypeFields t={t} s={s} nouveau />
      <div class="row">
        <button class="btn" onClick={() => onDone()}>Annuler</button>
        <button class="btn primary" onClick={async () => {
          if (!t.id.trim()) return;
          const id = t.id.trim().toUpperCase();
          const proche = !forcer && proches(id, list<TypeAvion>('types').map((x) => x.id))[0];
          if (proche) return setProche(proche);
          await put('types', { ...t, id }); onDone(id);
        }}>Créer</button>
      </div>
      {proche && (
        <div class="warn">
          « {t.id.trim().toUpperCase()} » ressemble au type existant <b>{proche}</b>.
          <div class="row wrap">
            <button class="btn small primary" onClick={() => onDone(proche)}>Utiliser {proche}</button>
            <button class="btn small" onClick={() => { setForcer(true); setProche(''); }}>Créer quand même « {t.id.trim().toUpperCase()} »</button>
          </div>
        </div>
      )}
    </div>
  );
}
export function TypeFields({ t, s, nouveau }: { t: TypeAvion; s: (p: Partial<TypeAvion>) => void; nouveau?: boolean }) {
  return (
    <>
      <div class="grid">
        {nouveau && <Field label="Code (ex. DR400)"><input value={t.id} autoCapitalize="characters" onInput={(e) => s({ id: (e.target as HTMLInputElement).value })} /></Field>}
        <Field label="Constructeur"><input value={t.constructeur} onInput={(e) => s({ constructeur: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Modèle"><input value={t.modele} onInput={(e) => s({ modele: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Variante"><input value={t.variante} onInput={(e) => s({ variante: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Catégorie"><Select value={t.categorie} options={CATEGORIES} onChange={(c: Categorie) => s({ categorie: c })} /></Field>
        <Field label="Moteurs"><Select value={t.moteurs} options={{ SE: 'Monomoteur (SE)', ME: 'Multimoteur (ME)' }} onChange={(c: any) => s({ moteurs: c })} /></Field>
        <Field label="Équipage"><Select value={t.equipage} options={{ SP: 'Monopilote', MP: 'Multipilote' }} onChange={(c: any) => s({ equipage: c })} /></Field>
        <Field label="Régime par défaut"><Select value={t.regimeDefaut} options={REGIMES} onChange={(c: Regime) => s({ regimeDefaut: c })} /></Field>
        <Field label="Classe / qualification"><input value={t.classe} onInput={(e) => s({ classe: (e.target as HTMLInputElement).value })} /></Field>
      </div>
      <div class="checks inline">
        <Toggle value={t.turbine} onChange={(b) => s({ turbine: b })} label="Turbine" />
        <Toggle value={t.tw} onChange={(b) => s({ tw: b })} label="Train classique (TW)" />
        <Toggle value={t.rg} onChange={(b) => s({ rg: b })} label="Train rentrant (RG)" />
        <Toggle value={t.vp} onChange={(b) => s({ vp: b })} label="Pas variable (VP)" />
        <Toggle value={t.slpc} onChange={(b) => s({ slpc: b })} label="SLPC" />
        <Toggle value={!!t.civilAussi} onChange={(b) => s({ civilAussi: b })} label={`Vols ${SPE ? libSpe().pluriel + ' ' : ''}comptés aussi en civil (QT civile détenue)`} />
      </div>
    </>
  );
}
export { newId };

/** Heure « HH:MM » + minutes, modulo 24 h (vol qui passe minuit). */
function ajouterMinutes(t: string, m: number): string {
  const [h, mn] = t.split(':').map(Number);
  if (!/^\d\d?:\d\d$/.test(t) || isNaN(h) || isNaN(mn)) return '';
  const x = (((h * 60 + mn + m) % 1440) + 1440) % 1440;
  return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
}

/** Affectation : liste déroulante (sans affectation, affectations déjà utilisées, nouvelle) ; « Nouvelle » ouvre un champ texte. */
function ChoixAffectation({ valeur, liste, onChange }: { valeur: string; liste: string[]; onChange: (a: string) => void }) {
  const connue = !valeur || liste.includes(valeur);
  const [saisie, setSaisie] = useState(!connue);
  if (saisie)
    return (
      <div class="row">
        <input value={valeur} placeholder="Nouvelle affectation (ex. club, compagnie)" autoFocus onInput={(e) => onChange((e.target as HTMLInputElement).value)} />
        <button type="button" class="btn small" onClick={() => { setSaisie(false); if (!liste.includes(valeur.trim())) onChange(''); else onChange(valeur.trim()); }}>Liste</button>
      </div>
    );
  return (
    <select value={valeur} onChange={(e) => {
      const x = (e.target as HTMLSelectElement).value;
      if (x === '__nouvelle') { setSaisie(true); onChange(''); } else onChange(x);
    }}>
      <option value="">Sans affectation (avion privé…)</option>
      {liste.map((a) => <option value={a}>{a}</option>)}
      <option value="__nouvelle">+ Nouvelle affectation…</option>
    </select>
  );
}

/** Affectations forcément du régime du pack : expression donnée par le pack */
export function estAffSpe(a: string): boolean {
  const m = pack()?.affectations?.regime;
  if (!m) return false;
  try { return new RegExp(m, 'i').test(a.trim()); } catch { return false; }
}
function affectationsPour(spe: boolean): string[] {
  const s = new Set(spe ? [] : pack()?.affectations?.civiles || []);
  for (const x of list<Vol>('vols')) {
    const a = (x.affectation || '').trim();
    if (a && !['Vol à voile', 'Aviation générale'].includes(a) && !(spe ? false : estAffSpe(a)) && ((x.regime === SPE) === spe || (spe && estAffSpe(a)))) s.add(a);
  }
  return [...s].sort((a, b) => a.localeCompare(b, 'fr'));
}

// Comparaison d'immatriculations / de types sans tirets, espaces ni casse (F-ABCD = FABCD = f abcd)
export const norm = (x: string) => (x || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** Éléments existants proches de x : identiques sans tirets/espaces, une lettre d'écart, ou l'un contenu dans l'autre. */
export function proches(x: string, liste: string[]): string[] {
  const n = norm(x);
  if (!n) return [];
  return liste
    .filter((y) => y !== x)
    .map((y) => ({ y, m: norm(y) }))
    // les numéros seuls (ex. 90, 103) ne sont comparés qu'à l'identique : 103 et 105 sont deux appareils différents
    .filter(({ m }) => m === n || (!/^\d+$/.test(n) && !/^\d+$/.test(m) && Math.min(m.length, n.length) >= 3 && (distance(m, n) <= 1 || m.includes(n) || n.includes(m))))
    .sort((a, b) => distance(a.m, n) - distance(b.m, n))
    .map(({ y }) => y);
}

/**
 * Immatriculation : liste déroulante des appareils connus (filtrée sur le type choisi tant qu'aucun appareil n'est choisi),
 * ou saisie d'une nouvelle immatriculation avec alerte si elle ressemble à une existante.
 */
function ChoixImmat({ valeur, typeCode, aeronefs, onChoisir }: { valeur: string; typeCode: string; aeronefs: Aeronef[]; onChoisir: (im: string) => void }) {
  const ids = aeronefs.map((a) => a.id);
  const connu = !valeur || ids.includes(valeur);
  const [saisie, setSaisie] = useState(!connu);
  const [txt, setTxt] = useState(connu ? '' : valeur);
  const [alerte, setAlerte] = useState<string[]>([]);
  const filtreType = typeCode || '';
  const visibles = aeronefs.filter((a) => !filtreType || a.typeCode === filtreType);
  const parType = new Map<string, Aeronef[]>();
  for (const a of visibles.sort((x, y) => x.typeCode.localeCompare(y.typeCode) || x.id.localeCompare(y.id, 'fr', { numeric: true }))) {
    if (!parType.has(a.typeCode)) parType.set(a.typeCode, []);
    parType.get(a.typeCode)!.push(a);
  }
  function valider(x: string, forcer = false) {
    const im = x.toUpperCase().trim();
    if (!im) return;
    if (ids.includes(im)) { setSaisie(false); setAlerte([]); return onChoisir(im); }
    const p = forcer ? [] : proches(im, ids);
    if (p.length) return setAlerte(p.slice(0, 3));
    setAlerte([]);
    onChoisir(im);
  }
  if (saisie)
    return (
      <div>
        <div class="row">
          <input value={txt} autoFocus autoCapitalize="characters" placeholder="ex. F-ABCD ou 12" onInput={(e) => { setTxt((e.target as HTMLInputElement).value); setAlerte([]); }}
            onKeyDown={(e) => e.key === 'Enter' && valider(txt)} onBlur={() => valider(txt)} />
          <button type="button" class="btn small" onMouseDown={(e) => e.preventDefault()} onClick={() => { setSaisie(false); setAlerte([]); setTxt(''); if (!ids.includes(valeur)) onChoisir(''); }}>Liste</button>
        </div>
        {alerte.length > 0 && (
          <div class="warn">
            « {txt.toUpperCase().trim()} » ressemble à {alerte.length > 1 ? 'des appareils existants' : 'un appareil existant'} :
            <div class="row wrap">
              {alerte.map((a) => (
                <button type="button" class="btn small primary" onMouseDown={(e) => e.preventDefault()} onClick={() => { setSaisie(false); setAlerte([]); setTxt(''); onChoisir(a); }}>
                  Choisir {a} ({aeronefs.find((x) => x.id === a)?.typeCode})
                </button>
              ))}
              <button type="button" class="btn small" onMouseDown={(e) => e.preventDefault()} onClick={() => valider(txt, true)}>Créer « {txt.toUpperCase().trim()} » et l'ajouter à la liste</button>
            </div>
          </div>
        )}
      </div>
    );
  return (
    <select value={valeur} onChange={(e) => {
      const x = (e.target as HTMLSelectElement).value;
      if (x === '__nouvelle') { setSaisie(true); setTxt(''); } else onChoisir(x);
    }}>
      <option value="">{filtreType ? `— ${filtreType} : choisir —` : '— choisir —'}</option>
      {[...parType.entries()].map(([t, l]) => (
        <optgroup label={t}>{l.map((a) => <option value={a.id}>{a.id}{a.exploitant ? ` · ${a.exploitant}` : ''}</option>)}</optgroup>
      ))}
      <option value="__nouvelle">+ Nouvelle immatriculation…</option>
    </select>
  );
}
