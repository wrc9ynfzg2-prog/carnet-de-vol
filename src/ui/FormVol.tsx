import { useEffect, useState } from 'preact/hooks';
import { Field, HmInput, TimeInput, NumInput, Select, Card, Toggle, go, useMedia } from './kit';
import { get, list, put, remove, saveWithJournal, reglages } from '../store';
import { Vol, newVol, TypeAvion, Aeronef, CATEGORIES, REGIMES, FONCTIONS, Fonction, Categorie, Regime, diffTimes, hm, fnTotal, emptyFn, newId, dateFr, itineraire, Escale, escaleVide, sansEscales, avecEscales, Approche } from '../model';
import { calcNuit, calcNuitItin, nuitAero, searchAd, findAd, Ad } from '../aero';
import { actionsSuivies, ActionPeriodique, classeApproche } from '../alertes';

// EQA/EPA calculés automatiquement à partir des infos du vol : pas de case à cocher
const AUTO_VOL = ['eqa-att', 'epa-ifretr'];

function actionActive(a: ActionPeriodique) {
  const d = a.activeDepuis(reglages().profilMarine);
  return d !== null;
}

// Brouillon de nouveau vol mémorisé pour « Vol suivant »
let modele: Partial<Vol> | null = null;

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
  const fnActives = (Object.keys(v.fn) as Fonction[]).filter((k) => v.fn[k] > 0);
  const [fnMode, setFnMode] = useState<Fonction | 'split'>(() => (fnActives.length === 0 ? 'pic' : fnActives.length === 1 && v.fn[fnActives[0]] === v.total ? fnActives[0] : 'split'));
  // Nuit/jour recalculés à chaque changement d'heures, de date ou de terrains, sauf si le pilote les a modifiés à la main.
  const [autoNuit, setAutoNuit] = useState(true);
  const [plus, setPlus] = useState(false);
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
  const aeronefs = list<Aeronef>('aeronefs');
  // Affectations déjà utilisées, selon le régime : un vol civil ou ULM ne propose pas les affectations militaires (28F, 24F, CEFAé, phases…).
  // Une nouvelle affectation tapée est retenue dès que le vol est enregistré.
  const affectations = affectationsPour(v.regime === 'militaire');
  const militaire = v.regime === 'militaire' && reglages().profilMarine.actif;

  function maj(p: Partial<Vol>) {
    setV((old) => {
      let n = { ...old, ...p };
      // Passage en civil / ULM : on retire une affectation militaire (et inversement)
      if ('regime' in p && !('affectation' in p) && n.affectation && !affectationsPour(n.regime === 'militaire').includes(n.affectation)) n.affectation = '';
      // Une affectation militaire (24F, 28F, CEFAé, phases) passe le vol en militaire
      if ('affectation' in p && estAffMilitaire(n.affectation || '') && n.regime !== 'militaire') n.regime = 'militaire';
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
    maj(t ? { typeCode: code, categorie: t.categorie, regime: t.regimeDefaut } : { typeCode: code });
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

  async function enregistrer(suite = false) {
    // Escale sans aucun compteur saisi : 1 atterrissage et 1 décollage de jour par défaut (un 0 choisi à la main est respecté)
    const etapes = (v.etapes || []).map((e) => ({ ...e, code: e.code.toUpperCase().trim() })).filter((e) => e.code)
      .map((e) => (e.attJour || e.attNuit || e.decJour || e.decNuit || e.tag || e.tagNuit ? e : { ...e, attJour: 1, decJour: 1 }));
    const out: Vol = avecEscales({ ...v, etapes, dep: v.dep.toUpperCase().trim(), arr: v.arr.toUpperCase().trim(), immat: v.immat.toUpperCase().trim(), affectation: (v.affectation || '').trim() });
    if (out.immat && out.typeCode && !get('aeronefs', out.immat)) await put('aeronefs', { id: out.immat, updatedAt: 0, typeCode: out.typeCode, exploitant: '' } as Aeronef);
    await saveWithJournal('vols', out);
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
          <Field label="Immatriculation">
            <input list="immats" value={v.immat} autoCapitalize="characters" onChange={(e) => choisirImmat((e.target as HTMLInputElement).value)} />
            <datalist id="immats">{aeronefs.map((a) => <option value={a.id}>{a.typeCode}</option>)}</datalist>
          </Field>
          <Field label="Type">
            <select value={v.typeCode} onChange={(e) => { const x = (e.target as HTMLSelectElement).value; if (x === '__new') { setNouveauType(true); (e.target as HTMLSelectElement).value = v.typeCode; } else choisirType(x); }}>
              <option value="">—</option>
              {types.map((t) => <option value={t.id}>{t.id}{t.modele && t.modele !== t.id ? ` (${t.constructeur} ${t.modele})` : ''}</option>)}
              <option value="__new">+ Nouveau type…</option>
            </select>
          </Field>
          <Field label="Catégorie"><Select value={v.categorie} options={CATEGORIES} onChange={(c: Categorie) => maj(c === 'ulm' ? { categorie: c, regime: 'national' } : { categorie: c, regime: v.regime === 'national' ? 'civil' : v.regime })} /></Field>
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
            <Field label="Nature du vol"><Select value={v.nature} vide="—" options={['Instruction', 'Privé', 'Contrôle', 'Mission', 'Entraînement', 'Remorquage', 'Convoyage']} onChange={(s) => maj({ nature: s })} /></Field>
          </div>
        )}
      </Card>

      {militaire && (
        <Card title="EQA / EPA réalisés pendant ce vol">
          <div class="checks">
            {actionsSuivies().filter((a) => a.nature === 'VOL' && actionActive(a) && !a.compteur && !AUTO_VOL.includes(a.id)).map((a) => (
              <Toggle value={v.actions.includes(a.id)} label={`${a.unite} ${a.famille} · ${a.libelle}`} onChange={(b) => maj({ actions: b ? [...v.actions, a.id] : v.actions.filter((x) => x !== a.id) })} />
            ))}
          </div>
                  <p class="hint">Calculés automatiquement à partir de ce vol : 3 atterrissages dans le mois, approches 2D/3D, IFR à l'étranger (terrain hors LF).</p>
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

function TerrainField(p: { label: string; value: string; onChange: (s: string) => void }) {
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

const TYPES_APP = ['ILS', 'LOC', 'VOR', 'VOR/DME', 'NDB', 'TACAN', 'RNP LNAV', 'RNP LNAV/VNAV', 'RNP LPV', 'PAR', 'SRA', 'Circling', 'N-1 (moteur en panne)'];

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
          {v.regime === 'militaire' && <p class="hint">Ces approches comptent pour l'EQA « 3 approches dont 1 en 2D ». 2D et 3D sont déduits du type, tu peux les forcer avec les boutons.</p>}
        </>
      )}
    </div>
  );
}

export function NouveauType({ onDone }: { onDone: (code?: string) => void }) {
  const [t, setT] = useState<TypeAvion>({ id: '', updatedAt: 0, constructeur: '', modele: '', variante: '', categorie: 'avion', moteurs: 'SE', equipage: 'SP', turbine: false, regimeDefaut: 'civil', classe: 'SEP(T)', tw: false, rg: false, vp: false, slpc: false });
  const s = (p: Partial<TypeAvion>) => setT({ ...t, ...p });
  return (
    <div class="subform">
      <h3>Nouveau type d'aéronef</h3>
      <TypeFields t={t} s={s} nouveau />
      <div class="row">
        <button class="btn" onClick={() => onDone()}>Annuler</button>
        <button class="btn primary" onClick={async () => { if (!t.id.trim()) return; const id = t.id.trim().toUpperCase(); await put('types', { ...t, id }); onDone(id); }}>Créer</button>
      </div>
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
        <Toggle value={!!t.civilAussi} onChange={(b) => s({ civilAussi: b })} label="Vols militaires comptés aussi en civil (QT civile détenue)" />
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
        <input value={valeur} placeholder="Nouvelle affectation (ex. club, escadrille)" autoFocus onInput={(e) => onChange((e.target as HTMLInputElement).value)} />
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

const AFFECTATIONS_CIVILES = ['ULM Guiscriff', 'Speed Air'];
/** 24F, 28F, CEFAé et les phases de formation sont forcément militaires (pilote, 2026-12-12) */
export function estAffMilitaire(a: string): boolean {
  return /^(24F|28F|CEF ?A[ée]?|Phase\b)/i.test(a.trim());
}
function affectationsPour(militaire: boolean): string[] {
  const s = new Set(militaire ? [] : AFFECTATIONS_CIVILES);
  for (const x of list<Vol>('vols')) {
    const a = (x.affectation || '').trim();
    if (a && !['Vol à voile', 'Aviation générale'].includes(a) && !(militaire ? false : estAffMilitaire(a)) && ((x.regime === 'militaire') === militaire || (militaire && estAffMilitaire(a)))) s.add(a);
  }
  return [...s].sort((a, b) => a.localeCompare(b, 'fr'));
}
