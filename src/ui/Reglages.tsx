import { theme, setTheme, THEMES, type Theme } from '../theme';
import { useEffect, useState } from 'preact/hooks';
import { Card, Field, Toggle, HmInput, Select, go } from './kit';
import { reglages, put, putMany, list, get, remove, clearAll, recalcQualifs } from '../store';
import { pack, installerPack, retirerPack, type Pack } from '../pack';
import { Reglages as R, Qualif, Vol, TypeAvion, Aeronef, Terrain, Report, CATEGORIES, REGIMES, Categorie, Regime, newId, hm, dateFr } from '../model';
import { TypeFields, proches } from './FormVol';
import { Version } from './App';
import { importerJson } from '../sauvegarde';
import { etat, onSync, connexion, motDePasseOublie, deconnexion, synchroniser, enregistrerConfig, configFirebase, infosRaccourci, lireEtatRaccourci, remettreRaccourciAZero } from '../sync';
import { textesRaccourci } from '../raccourci';

const SECTIONS: [string, string][] = [
  ['identite', 'Identité et licence'],
  ['saisie', 'Préférences de saisie'],
  ['affichage', 'Affichage (mode sombre / nuit)'],
  ['pack', 'Pack de règles'],
  ['types', "Types d'aéronefs"],
  ['aeronefs', 'Aéronefs'],
  ['terrains', 'Terrains personnels'],
  ['reports', 'Reports des carnets papier'],
  ['sync', 'Synchronisation iPhone / iPad'],
  ['raccourci', 'Raccourci iPhone (début / fin de vol)'],
  ['sauvegarde', 'Import et sauvegarde'],
];

export function Reglages({ section }: { section?: string }) {
  if (!section)
    return (
      <div class="page">
        <h1>Réglages</h1>
        <div class="menu">{SECTIONS.map(([k, l]) => <a href={'#/reglages/' + k}>{l}<span class="chev">›</span></a>)}</div>
        <Version />
      </div>
    );
  const titre = SECTIONS.find((s) => s[0] === section)?.[1] || '';
  return (
    <div class="page">
      <div class="titlebar"><h1><a href="#/reglages" class="back">‹</a> {titre}</h1></div>
      {section === 'identite' && <Identite />}
      {section === 'saisie' && <Saisie />}
      {section === 'affichage' && <Affichage />}
      {section === 'pack' && <PackRegles />}
      {section === 'types' && <Types />}
      {section === 'aeronefs' && <Aeronefs />}
      {section === 'terrains' && <Terrains />}
      {section === 'reports' && <Reports />}
      {section === 'sync' && <Sync />}
      {section === 'raccourci' && <Raccourci />}
      {section === 'sauvegarde' && <Sauvegarde />}
    </div>
  );
}

function useReglages(): [R, (p: Partial<R>) => void] {
  const r = reglages();
  return [r, (p) => put('reglages', { ...r, ...p })];
}

function Identite() {
  const [r, set] = useReglages();
  const t = (k: keyof R, l: string, type = 'text') => <Field label={l}><input type={type} value={r[k] as string} onChange={(e) => set({ [k]: (e.target as HTMLInputElement).value } as any)} /></Field>;
  return (
    <Card>
      <div class="grid">
        {t('prenom', 'Prénom')}{t('nom', 'Nom')}{t('naissance', 'Date de naissance', 'date')}{t('licence', 'Licence (type et numéro)')}{t('autorite', 'Autorité de délivrance')}
      </div>
      <Field label="Adresse (exigée par l'AMC)" wide><textarea rows={2} value={r.adresse} onChange={(e) => set({ adresse: (e.target as HTMLTextAreaElement).value })} /></Field>
    </Card>
  );
}

function Saisie() {
  const [r, set] = useReglages();
  return (
    <Card>
      <Toggle value={r.saisieDecimale !== false} onChange={(b) => set({ saisieDecimale: b })} label="Temps saisis en heures décimales" />
      <p class="hint">Activé : tape « 1,5 » pour 1 h 30, ou « 2 » pour 2 h. Le format « 1:30 » reste accepté. Désactivé : saisie en heures et minutes (« 1:30 »). Les temps restent enregistrés à la minute près.</p>
    </Card>
  );
}

function Affichage() {
  const [t, setT] = useState<Theme>(theme());
  return (
    <Card>
      <div class="seg vertical">
        {(Object.keys(THEMES) as Theme[]).map((k) => (
          <button class={t === k ? 'on' : ''} onClick={() => { setTheme(k); setT(k); }}>{THEMES[k]}</button>
        ))}
      </div>
      <p class="hint">Sombre : fond noir bleuté, pour le soir. Nuit rouge : tout en rouge sur noir, très peu lumineux, pour garder la vision de nuit en vol. Le réglage est propre à cet appareil. Raccourci : le bouton lune du menu (iPad) ou de la page « Plus » (iPhone).</p>
    </Card>
  );
}

function PackRegles() {
  const [r, set] = useReglages();
  const [msg, setMsg] = useState('');
  const pk = pack();
  const p = r.profilPack;
  const sp = (x: Record<string, string | boolean | string[]>) => set({ profilPack: { ...p, ...x } });
  async function lire(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const n = JSON.parse(await f.text()) as Pack;
      installerPack(n);
      for (const q of n.qualifs || []) if (q.id && !get('qualifs', q.id)) await put('qualifs', { updatedAt: 0, ...q } as Qualif);
      await recalcQualifs();
      location.reload();
    } catch (x: any) { setMsg('Import impossible : ' + (x?.message || x)); }
    (e.target as HTMLInputElement).value = '';
  }
  const act = (k: string) => pk!.libelles.competencesOui?.includes(k) ? (
    <Toggle value={!!p[k]} onChange={(b) => sp({ [k]: b })} label={pk!.libelles.competences[k]} />
  ) : (
    <div class="actline">
      <Toggle value={!!p[k]} onChange={(b) => sp({ [k]: b ? new Date().toISOString().slice(0, 10) : '' })} label={pk!.libelles.competences[k]} />
      {p[k] && <input type="date" value={p[k] as string} onChange={(e) => sp({ [k]: (e.target as HTMLInputElement).value })} />}
      {pk!.libelles.aideCompetences?.[k] && <div class="hint">{pk!.libelles.aideCompetences[k]}</div>}
    </div>
  );
  return (
    <>
      <Card title="Pack de règles">
        <p>{pk ? <>Pack installé : <b>{pk.nom}</b> (version {pk.version}).</> : 'Aucun pack installé.'}</p>
        <p class="hint">Le pack est un fichier à importer sur chaque appareil. Il reste dans cet appareil et n'est ni publié ni synchronisé.</p>
        <input type="file" accept=".json,application/json" onChange={lire} />
        {pk && <button class="btn small" onClick={() => { if (confirm('Retirer le pack de cet appareil ? Tes vols et réalisations ne sont pas effacés.')) { retirerPack(); location.reload(); } }}>Retirer le pack</button>}
        {msg && <p class="hint">{msg}</p>}
      </Card>
      {pk && (
        <Card title={pk.libelles.profil}>
          <Toggle value={p.actif} onChange={(b) => sp({ actif: b })} label={pk.libelles.suivre} />
          {p.actif && (
            <>
              <p class="hint">{pk.libelles.fonction ? `Fonction ${pk.libelles.fonction}. ` : ''}Activez une compétence à la date où vous l'obtenez : les actions concernées démarrent à cette date.</p>
              {Object.keys(pk.libelles.competences).map(act)}
            </>
          )}
        </Card>
      )}
    </>
  );
}

function Types() {
  const [sel, setSel] = useState<TypeAvion | null>(null);
  const types = list<TypeAvion>('types').sort((a, b) => a.id.localeCompare(b.id));
  return (
    <>
      {sel && (
        <Card title={sel.id}>
          <TypeFields t={sel} s={(p) => setSel({ ...sel, ...p })} />
          <div class="row"><button class="btn" onClick={() => setSel(null)}>Annuler</button><button class="btn primary" onClick={async () => { await put('types', sel); setSel(null); }}>Enregistrer</button></div>
        </Card>
      )}
      <Card>
        <p class="hint">Les variantes (TW, RG, VP, SLPC) servent à l'alerte FCL.710 ; elles ont été proposées pour les types repris, vérifiez-les.</p>
        <table class="simple">
          <thead><tr><th>Code</th><th>Modèle</th><th>Cat.</th><th>Moteurs</th><th>Équipage</th><th>Variantes</th><th>Régime</th></tr></thead>
          <tbody>
            {types.map((t) => (
              <tr class="click" onClick={() => setSel(structuredClone(t))}>
                <td class="b">{t.id}</td><td>{t.constructeur} {t.modele} {t.variante}</td><td>{CATEGORIES[t.categorie]}</td><td>{t.moteurs}{t.turbine ? ' turbine' : ''}</td><td>{t.equipage}</td>
                <td>{['tw', 'rg', 'vp', 'slpc'].filter((k) => (t as any)[k]).map((k) => k.toUpperCase()).join(' ')}</td><td>{REGIMES[t.regimeDefaut]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}

// Changer le type d'un appareil change aussi le type de tous ses vols (une immatriculation = un seul appareil)
async function changerType(x: Aeronef, typeCode: string) {
  if (!typeCode || typeCode === x.typeCode) return;
  const vols = list<Vol>('vols').filter((v) => v.immat === x.id && v.typeCode !== typeCode);
  if (!confirm(`Passer ${x.id} en ${typeCode} ?${vols.length ? `\n${vols.length} vol(s) sur ${x.id} passeront aussi en ${typeCode}.` : ''}`)) return;
  await put('aeronefs', { ...x, typeCode } as Aeronef);
  const t = get<TypeAvion>('types', typeCode);
  if (vols.length) await putMany('vols', vols.map((v) => ({ ...v, typeCode, categorie: t?.categorie || v.categorie })));
}

function Aeronefs() {
  const a = list<Aeronef>('aeronefs').sort((x, y) => x.typeCode.localeCompare(y.typeCode) || x.id.localeCompare(y.id, 'fr', { numeric: true }));
  const types = list<TypeAvion>('types').map((t) => t.id).sort();
  const [n, setN] = useState({ id: '', typeCode: '', exploitant: '' });
  return (
    <Card>
      <div class="row wrap">
        <input placeholder="Immatriculation" value={n.id} onInput={(e) => setN({ ...n, id: (e.target as HTMLInputElement).value.toUpperCase() })} />
        <Select value={n.typeCode} vide="Type" options={types} onChange={(x) => setN({ ...n, typeCode: x })} />
        <input placeholder="Exploitant" value={n.exploitant} onInput={(e) => setN({ ...n, exploitant: (e.target as HTMLInputElement).value })} />
        <button class="btn primary" onClick={async () => {
          const id = n.id.trim();
          if (!id || !n.typeCode) return;
          const deja = get<Aeronef>('aeronefs', id);
          if (deja) return alert(`${id} existe déjà (type ${deja.typeCode}) : une immatriculation ne peut désigner qu'un seul appareil.`);
          const p = proches(id, a.map((x) => x.id));
          if (p.length && !confirm(`« ${id} » ressemble à ${p.slice(0, 3).join(', ')} déjà dans la liste.\n\nOK : créer quand même « ${id} »\nAnnuler : ne rien créer (choisis l'appareil existant)`)) return;
          await put('aeronefs', { ...n, id, updatedAt: 0 } as Aeronef); setN({ id: '', typeCode: '', exploitant: '' });
        }}>Ajouter</button>
      </div>
      <table class="simple">
        <thead><tr><th>Immat.</th><th>Type</th><th>Exploitant</th><th /></tr></thead>
        <tbody>{a.map((x) => <tr><td class="b">{x.id}</td><td><Select value={x.typeCode} options={types} onChange={(t) => changerType(x, t)} /></td><td>{x.exploitant}</td><td><button class="link" onClick={() => confirm(`Retirer ${x.id} de la liste ? (les vols ne changent pas)`) && remove('aeronefs', x.id)}>retirer</button></td></tr>)}</tbody>
      </table>
    </Card>
  );
}

function Terrains() {
  const t = list<Terrain>('terrains').sort((a, b) => a.id.localeCompare(b.id));
  const [n, setN] = useState({ id: '', nom: '', lat: '', lon: '', pays: 'FR' });
  return (
    <Card>
      <p class="hint">Pour les terrains absents de la base mondiale (plateformes ULM, terrains privés). Coordonnées en degrés décimaux (ex. 47.2531 et -1.6105).</p>
      <div class="grid">
        <Field label="Code"><input value={n.id} onInput={(e) => setN({ ...n, id: (e.target as HTMLInputElement).value.toUpperCase() })} /></Field>
        <Field label="Nom"><input value={n.nom} onInput={(e) => setN({ ...n, nom: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Latitude"><input inputMode="decimal" value={n.lat} onInput={(e) => setN({ ...n, lat: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Longitude"><input inputMode="decimal" value={n.lon} onInput={(e) => setN({ ...n, lon: (e.target as HTMLInputElement).value })} /></Field>
        <Field label="Pays"><input value={n.pays} onInput={(e) => setN({ ...n, pays: (e.target as HTMLInputElement).value.toUpperCase() })} /></Field>
      </div>
      <button class="btn primary" onClick={async () => { const lat = parseFloat(n.lat.replace(',', '.')), lon = parseFloat(n.lon.replace(',', '.')); if (!n.id || isNaN(lat) || isNaN(lon)) return alert('Code et coordonnées requis'); await put('terrains', { id: n.id, nom: n.nom, lat, lon, pays: n.pays, updatedAt: 0 } as Terrain); setN({ id: '', nom: '', lat: '', lon: '', pays: 'FR' }); }}>Ajouter</button>
      <table class="simple">
        <tbody>{t.map((x) => <tr><td class="b">{x.id}</td><td>{x.nom}</td><td>{x.lat}, {x.lon}</td><td><button class="link" onClick={() => remove('terrains', x.id)}>retirer</button></td></tr>)}</tbody>
      </table>
    </Card>
  );
}

function Reports() {
  const reps = list<Report>('reports');
  const [e, setE] = useState<Report | null>(null);
  const s = (p: Partial<Report>) => setE({ ...e!, ...p });
  return (
    <>
      <Card actions={<button class="btn small" onClick={() => setE({ id: newId('R'), updatedAt: 0, categorie: 'avion', dateArret: '', libelle: 'Report carnet papier', total: 0, pic: 0, copi: 0, dual: 0, instr: 0, nuit: 0, ifr: 0, attJour: 0, attNuit: 0, regime: 'civil', note: '', remplace: false })}>+ Report</button>}>
        <p class="hint">Totaux des carnets papier, ajoutés aux totaux du carnet. Quand les vols d'un carnet papier auront été saisis un par un (photocopies), cochez « remplacé » : le report ne sera plus compté.</p>
        <ul class="alertes">
          {reps.map((r) => (
            <li class="click" onClick={() => setE(structuredClone(r))}>
              <div><div class="t">{r.libelle} · {CATEGORIES[r.categorie]} {r.remplace ? '(remplacé)' : ''}</div><div class="d">Arrêté au {dateFr(r.dateArret)} · total {hm(r.total)} · PIC {hm(r.pic)} · double {hm(r.dual)} · instructeur {hm(r.instr)} · nuit {hm(r.nuit)} · IFR {hm(r.ifr)}{r.note ? ' · ' + r.note : ''}</div></div>
            </li>
          ))}
        </ul>
      </Card>
      {e && (
        <Card title={e.libelle}>
          <div class="grid">
            <Field label="Libellé"><input value={e.libelle} onInput={(x) => s({ libelle: (x.target as HTMLInputElement).value })} /></Field>
            <Field label="Catégorie"><Select value={e.categorie} options={CATEGORIES} onChange={(c: Categorie) => s({ categorie: c })} /></Field>
            <Field label="Régime"><Select value={e.regime} options={REGIMES} onChange={(c: Regime) => s({ regime: c })} /></Field>
            <Field label="Arrêté au"><input type="date" value={e.dateArret} onInput={(x) => s({ dateArret: (x.target as HTMLInputElement).value })} /></Field>
            {(['total', 'pic', 'copi', 'dual', 'instr', 'nuit', 'ifr'] as const).map((k) => <Field label={{ total: 'Total', pic: 'PIC', copi: 'Copilote', dual: 'Double', instr: 'Instructeur', nuit: 'Nuit', ifr: 'IFR' }[k]}><HmInput value={e[k]} onChange={(m) => s({ [k]: m })} /></Field>)}
            <Field label="Atterrissages jour"><input inputMode="numeric" value={e.attJour} onInput={(x) => s({ attJour: +(x.target as HTMLInputElement).value || 0 })} /></Field>
            <Field label="Atterrissages nuit"><input inputMode="numeric" value={e.attNuit} onInput={(x) => s({ attNuit: +(x.target as HTMLInputElement).value || 0 })} /></Field>
          </div>
          <Field label="Note" wide><input value={e.note} onInput={(x) => s({ note: (x.target as HTMLInputElement).value })} /></Field>
          <Toggle value={e.remplace} onChange={(b) => s({ remplace: b })} label="Remplacé par la saisie vol par vol" />
          <div class="row"><button class="btn" onClick={() => setE(null)}>Annuler</button><button class="btn primary" onClick={async () => { await put('reports', e); setE(null); }}>Enregistrer</button></div>
        </Card>
      )}
    </>
  );
}

function Sync() {
  const [, setS] = useState(0);
  useEffect(() => onSync(() => setS((x) => x + 1)), []);
  const [email, setEmail] = useState('');
  const [mdp, setMdp] = useState('');
  const [cfg, setCfg] = useState('');
  const [err, setErr] = useState('');
  if (!configFirebase())
    return (
      <Card title="Configurer">
        <p>Collez le bloc <code>firebaseConfig</code> du projet Firebase (une seule fois par appareil, tant que l'app ne l'intègre pas).</p>
        <textarea rows={8} value={cfg} onInput={(e) => setCfg((e.target as HTMLTextAreaElement).value)} placeholder="const firebaseConfig = { apiKey: ... };" />
        {err && <div class="warn">{err}</div>}
        <button class="btn primary" onClick={() => { try { enregistrerConfig(cfg); location.reload(); } catch (e: any) { setErr(e.message); } }}>Enregistrer</button>
      </Card>
    );
  return (
    <Card>
      {etat.user ? (
        <>
          <p>Connecté : <b>{etat.user}</b></p>
          <p>{etat.enCours ? 'Synchronisation en cours…' : etat.derniere ? `Dernière synchronisation : ${new Date(etat.derniere).toLocaleString('fr-FR')}` : 'Jamais synchronisé'} · {etat.enAttente} modification(s) en attente d'envoi</p>
          {etat.erreur && <div class="warn">Erreur : {etat.erreur}</div>}
          <div class="row"><button class="btn primary" onClick={() => synchroniser()}>Synchroniser maintenant</button><button class="btn" onClick={() => deconnexion()}>Se déconnecter</button></div>
        </>
      ) : (
        <>
          <p>Connectez-vous avec le même compte sur l'iPhone et l'iPad.</p>
          <div class="grid">
            <Field label="E-mail"><input type="email" autoComplete="username" value={email} onInput={(e) => setEmail((e.target as HTMLInputElement).value)} /></Field>
            <Field label="Mot de passe"><input type="password" autoComplete="current-password" value={mdp} onInput={(e) => setMdp((e.target as HTMLInputElement).value)} /></Field>
          </div>
          {err && <div class="warn">{err}</div>}
          <div class="row wrap">
            <button class="btn primary" onClick={async () => { setErr(''); try { await connexion(email, mdp); } catch (e: any) { setErr('Connexion impossible : ' + (e.code || e.message)); } }}>Se connecter</button>
            <button class="btn" onClick={async () => {
              if (!email.trim()) return setErr("Tape d'abord ton adresse e-mail, puis touche « Mot de passe oublié ».");
              try { await motDePasseOublie(email); setErr(`E-mail envoyé à ${email.trim()} : ouvre le lien pour choisir un nouveau mot de passe (regarde aussi les indésirables).`); }
              catch (e: any) { setErr('Envoi impossible : ' + (e.code || e.message)); }
            }}>Mot de passe oublié</button>
          </div>
        </>
      )}
    </Card>
  );
}

function Sauvegarde() {
  const [msg, setMsg] = useState('');
  async function lire(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    setMsg('Import en cours…');
    try {
      const b = await importerJson(await f.text());
      setMsg(`Import terminé : ${b.ajoutes} éléments ajoutés ou mis à jour (${Object.entries(b.parCollection).filter(([, n]) => n).map(([c, n]) => `${n} ${c}`).join(', ')}), ${b.ignores} déjà présents.`);
    } catch (err: any) {
      setMsg('Erreur : ' + err.message);
    }
  }
  return (
    <>
      <Card title="Importer">
        <p>Choisissez un fichier <b>carnet-reprise.json</b> (reprise des anciens carnets) ou une sauvegarde. Les éléments déjà présents ne sont pas dupliqués.</p>
        <input type="file" accept=".json,application/json" onChange={lire} />
        {msg && <p class="info">{msg}</p>}
      </Card>
      <AnnulerImport />
      <Card title="Exporter">
        <a class="btn" href="#/exports">Aller aux exports (PDF, CSV, sauvegarde)</a>
      </Card>
      <Card title="Effacer cet appareil">
        <p class="hint">Efface le carnet de cet appareil uniquement (pas du serveur de synchronisation). À utiliser seulement après une sauvegarde.</p>
        <button class="btn danger" onClick={async () => { if (confirm('Effacer toutes les données de cet appareil ?') && confirm('Vraiment ? Cette action est définitive sur cet appareil.')) { await clearAll(); go('/'); } }}>Effacer</button>
      </Card>
    </>
  );
}
// Annuler un import : regroupe les vols par import (note du journal) et permet de les supprimer en bloc.
// La suppression se propage aux autres appareils par la synchronisation.
function AnnulerImport() {
  const [, maj] = useState(0);
  const [msg, setMsg] = useState('');
  const groupes = new Map<string, { n: number; min: number; du: string; au: string }>();
  for (const v of list<Vol>('vols')) {
    const j = v.journal?.[0];
    if (j?.action !== 'import') continue;
    const k = (j.note || 'Import').replace(/\s*\(.*\)\s*$/, '');
    const g = groupes.get(k) || { n: 0, min: 0, du: '9999', au: '' };
    g.n++; g.min += v.total;
    if (v.date && v.date < g.du) g.du = v.date;
    if (v.date && v.date > g.au) g.au = v.date;
    groupes.set(k, g);
  }
  if (!groupes.size) return null;
  async function supprimer(k: string) {
    const vs = list<Vol>('vols').filter((v) => v.journal?.[0]?.action === 'import' && (v.journal[0].note || 'Import').replace(/\s*\(.*\)\s*$/, '') === k);
    if (!confirm(`Supprimer les ${vs.length} vols de « ${k} » ? Les vols saisis à la main ne sont pas touchés.`)) return;
    for (const v of vs) await remove('vols', v.id);
    setMsg(`${vs.length} vols supprimés.`);
    maj((x) => x + 1);
  }
  return (
    <Card title="Annuler un import">
      <ul class="alertes">
        {[...groupes].map(([k, g]) => (
          <li>
            <div style={{ flex: 1 }}><div class="t">{k}</div><div class="d">{g.n} vols · {hm(g.min, '0:00')} · {g.du !== '9999' ? `du ${dateFr(g.du)} au ${dateFr(g.au)}` : ''}</div></div>
            <button class="btn small danger" onClick={() => supprimer(k)}>Supprimer</button>
          </li>
        ))}
      </ul>
      {msg && <p class="info">{msg}</p>}
    </Card>
  );
}
export { get };

// Raccourci iPhone (app Raccourcis d'Apple) : un seul bouton qui démarre puis arrête un vol, sans ouvrir le carnet.
function Copier({ label, valeur, secret }: { label: string; valeur: string; secret?: boolean }) {
  const [vu, setVu] = useState(!secret);
  const [ok, setOk] = useState(false);
  async function copier() {
    try { await navigator.clipboard.writeText(valeur); setOk(true); setTimeout(() => setOk(false), 1500); } catch { setVu(true); }
  }
  return (
    <div class="copier">
      <div class="lbl">{label}</div>
      <div class="copier-ligne">
        <code>{vu ? valeur : '••••••••••••'}</code>
        <button class="btn small" onClick={copier}>{ok ? 'Copié ✓' : 'Copier'}</button>
        {secret && !vu && <button class="btn small" onClick={() => setVu(true)}>Afficher</button>}
      </div>
    </div>
  );
}

function Raccourci() {
  const [, setS] = useState(0);
  useEffect(() => onSync(() => setS((x) => x + 1)), []);
  const i = infosRaccourci();
  if (!i)
    return (
      <Card title="Connexion nécessaire">
        <p>Le raccourci envoie les vols à la synchronisation. Connectez-vous d'abord dans <a href="#/reglages/sync">Réglages › Synchronisation</a>, puis revenez ici.</p>
      </Card>
    );
  return (
    <>
      <EtatRaccourci />
      <RaccourciContenu i={i} />
    </>
  );
}

// Ce que le raccourci lit sur le serveur : utile quand il répond toujours « Fin de vol »
function EtatRaccourci() {
  const [e, setE] = useState<Awaited<ReturnType<typeof lireEtatRaccourci>>>(null);
  const [msg, setMsg] = useState('');
  const lire = () => lireEtatRaccourci().then(setE).catch((x) => setMsg('Lecture impossible : ' + (x?.message || x)));
  useEffect(() => { lire(); }, []);
  const ec = e?.encours;
  const propre = typeof ec === 'string' && ec === ec.trim() && ec !== '';
  const h = (s?: string) => (s ? s.slice(0, 16).replace('T', ' ') + ' UTC' : '—');
  return (
    <Card title="État du raccourci sur le serveur">
      {!e ? <p class="muted">{msg || 'Lecture…'}</p> : (
        <>
          <p>
            {ec === 'non' ? <>Aucun vol en cours : le prochain appui <b>démarre</b> un vol.</> : <>Vol en cours : le prochain appui <b>arrête</b> le vol <code>«{String(ec ?? '')}»</code>.</>}
          </p>
          {!propre && <div class="warn">L'identifiant contient une espace ou un retour à la ligne : vérifiez le texte « Début de vol » du raccourci (rien autour de <i>Date formatée</i>).</div>}
          {e.docs.length > 0 && (
            <ul class="chrono-liste">
              {e.docs.map((d) => <li><div><code>«{d.id}»</code><div class="muted">début {h(d.debut)} · fin {h(d.fin)}</div></div></li>)}
            </ul>
          )}
          <div class="row wrap">
            <button class="btn" onClick={() => { setMsg(''); lire(); }}>Actualiser</button>
            {ec !== 'non' && <button class="btn" onClick={async () => { if (!confirm('Remettre le raccourci à zéro ? Le prochain appui démarrera un nouveau vol.')) return; await remettreRaccourciAZero(); lire(); }}>Remettre à zéro</button>}
          </div>
        </>
      )}
    </Card>
  );
}
export function RaccourciContenu({ i }: { i: { apiKey: string; projectId: string; uid: string; refreshToken: string } }) {
  const t = textesRaccourci(i);
  return (
    <>
      <Card title="Principe">
        <p>Un seul raccourci « Vol » : le 1er appui démarre un vol (heure UTC et position GPS), l'appui suivant l'arrête. Une notification confirme à chaque fois. Le vol arrive ensuite dans <b>Vols enregistrés à compléter</b> sur l'accueil, sur l'iPhone comme sur l'iPad.</p>
        <p class="hint">Le jeton ci-dessous donne accès à votre carnet : il reste dans le raccourci, sur votre iPhone. Changer votre mot de passe le désactive.</p>
      </Card>
      <Card title="Valeurs à copier">
        <Copier label="1 · Adresse du jeton" valeur={t.urlJeton} />
        <Copier label="2 · Jeton (refresh_token)" valeur={i.refreshToken} secret />
        <Copier label="3 · Adresse de l'état" valeur={t.urlEtat} />
        <Copier label="4 · Adresse d'envoi" valeur={t.urlCommit} />
        <Copier label="5 · Texte « Fin de vol »" valeur={t.jsonFin} />
        <Copier label="6 · Texte « Début de vol »" valeur={t.jsonDebut} />
      </Card>
      <Card title="Créer le raccourci (app Raccourcis, bouton +)">
        <ol class="etapes">
          <li><b>Obtenir le contenu de l'URL</b> : URL = valeur 1. Afficher plus : Méthode <b>POST</b>, Corps de la requête <b>Formulaire</b>, deux champs texte : <code>grant_type</code> = <code>refresh_token</code> et <code>refresh_token</code> = valeur 2.</li>
          <li><b>Obtenir la valeur du dictionnaire</b> : clé <code>id_token</code>. Puis <b>Définir la variable</b> <code>Jeton</code>.</li>
          <li><b>Obtenir le contenu de l'URL</b> : URL = valeur 3, Méthode <b>GET</b>, En-têtes : <code>Authorization</code> = <code>Bearer </code> suivi de la variable <i>Jeton</i>, et <code>Cache-Control</code> = <code>no-cache</code> (sinon l'iPhone peut relire une ancienne réponse).</li>
          <li><b>Obtenir la valeur du dictionnaire</b> : clé <code>fields.encours.stringValue</code>. Puis <b>Définir la variable</b> <code>EnCours</code>.</li>
          <li><b>Obtenir la position actuelle</b>.</li>
          <li><b>Formater la date</b> : <i>Date actuelle</i>, format <b>Personnalisé</b> <code>yyyyMMddHHmmss</code> (avant le Si : sert aux deux cas).</li>
          <li><b>Texte</b> : insérer seulement la variable <i>EnCours</i> (pour pouvoir la comparer).</li>
          <li><b>Si</b> <i>Texte</i> <b>n'est pas</b> <code>non</code> :
            <ul>
              <li><b>Texte</b> : coller la valeur 5, puis remplacer <code>⟦ID⟧</code> par <i>Date formatée</i>, <code>⟦Latitude⟧</code> et <code>⟦Longitude⟧</code> par <i>Position actuelle</i> (toucher la variable pour choisir Latitude ou Longitude).</li>
              <li><b>Obtenir le contenu de l'URL</b> : URL = valeur 4, Méthode <b>POST</b>, En-têtes <code>Authorization</code> = <code>Bearer </code> + <i>Jeton</i> et <code>Content-Type</code> = <code>application/json</code>, Corps de la requête <b>Fichier</b> = <i>Texte</i>.</li>
              <li><b>Obtenir la valeur du dictionnaire</b> : clé <code>commitTime</code> (si l'envoi a échoué, le raccourci s'arrête ici avec une erreur au lieu d'afficher une fausse confirmation).</li>
              <li><b>Afficher une notification</b> : « Fin de vol enregistrée ».</li>
            </ul>
          </li>
          <li><b>Sinon</b> :
            <ul>
              <li><b>Texte</b> : coller la valeur 6, remplacer les deux <code>⟦ID⟧</code> par <i>Date formatée</i>, <code>⟦Latitude⟧</code> et <code>⟦Longitude⟧</code> par <i>Position actuelle</i>.</li>
              <li><b>Obtenir le contenu de l'URL</b> : comme ci-dessus (valeur 4, POST, mêmes en-têtes, Corps Fichier = <i>Texte</i>).</li>
              <li><b>Obtenir la valeur du dictionnaire</b> : clé <code>commitTime</code>.</li>
              <li><b>Afficher une notification</b> : « Début de vol enregistré ».</li>
            </ul>
          </li>
          <li>Un vol de moins de 5 minutes est considéré comme un appui par erreur : le carnet le supprime tout seul.</li>
          <li>Nommer le raccourci <b>Vol</b> et choisir une icône (avion).</li>
        </ol>
      </Card>
      <Card title="Le placer">
        <ul>
          <li><b>Écran d'accueil</b> : dans Raccourcis, appui long sur « Vol » › Partager › Sur l'écran d'accueil.</li>
          <li><b>Écran verrouillé</b> (iOS 18) : appui long sur l'écran verrouillé › Personnaliser › Écran verrouillé › toucher la lampe ou l'appareil photo › Raccourci › Vol.</li>
          <li><b>Centre de contrôle</b> ou <b>bouton Action</b> : même principe, choisir Raccourci › Vol.</li>
        </ul>
        <p class="hint">Au 1er appui, l'iPhone demande l'accès à la position et aux adresses Google (securetoken et firestore) : répondre Toujours autoriser.</p>
      </Card>
    </>
  );
}
