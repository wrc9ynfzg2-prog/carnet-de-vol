import { SPE, libSpe } from './pack';
// Exports PDF : carnet au modèle AMC1 FCL.050 (12 colonnes) et relevé d'expérience (candidature, prorogation).
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { Vol, Seance, Categorie, CATEGORIES, REGIMES, hm, dateFr, picEasa, today, Qualif, addDays, addMonths, routeTexte, itineraire, immatTexte } from './model';
import { volsTries, seancesTriees, reglages, list } from './store';
import { civilAussi, estCivil, typeDe, totaux, grouper, reportsActifs, totauxVides, ajouterReport, Totaux, ajouter } from './stats';
import { alertesQualifs } from './alertes';

export interface OptionsCarnet {
  categories: Categorie[];
  spe: boolean;
  du: string;
  au: string;
  lignesParPage: number;
  journal: boolean;
  fstd: boolean;
}

const h0 = (m: number) => hm(m, '');
const n0 = (n: number) => (n ? String(n) : '');

function entete(doc: jsPDF, titre: string, sous: string) {
  const r = reglages();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(titre, 10, 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`${[r.prenom, r.nom].filter(Boolean).join(' ')}${r.licence ? ' · Licence ' + r.licence : ''}${r.autorite ? ' · ' + r.autorite : ''}`, 10, 14.5);
  doc.text(sous, doc.internal.pageSize.getWidth() - 10, 10, { align: 'right' });
}
function piedSignature(doc: jsPDF, page: number) {
  const w = doc.internal.pageSize.getWidth(), h = doc.internal.pageSize.getHeight();
  doc.setFontSize(7.5);
  doc.text('Je certifie que les inscriptions de ce carnet sont exactes.', 10, h - 8);
  doc.text('Signature du pilote : ..............................................', 105, h - 8);
  doc.text(`Page ${page}`, w - 10, h - 8, { align: 'right' });
}

function remarques(v: Vol): string {
  const r: string[] = [];
  if (SPE && v.regime === SPE) r.push(civilAussi(v) ? libSpe().court + ' + civil' : libSpe().court);
  if (v.categorie === 'ulm') r.push('ULM');
  if (v.fn.spic) r.push('SPIC ' + hm(v.fn.spic));
  if (v.fn.picus) r.push('PICUS ' + hm(v.fn.picus));
  if (v.demiJournee && !v.depTime) r.push(v.demiJournee);
  const app = v.approches.map((a) => `${a.nb} ${a.type}`).join(', ');
  if (app) r.push('App. ' + app);
  if (v.tag || v.tagNuit) r.push(v.tagNuit ? `TAG ${v.tag || 0} J / ${v.tagNuit} N` : `TAG ${v.tag}`);
  if (v.rdg) r.push(`RDG ${v.rdg}`);
  if (v.remorques) r.push(v.remorques + ' remorqué(s)');
  if (v.nbLancements) r.push(v.nbLancements + ' lanc. ' + (v.lancement || ''));
  if (v.escales?.length) r.unshift('Escales ' + v.escales.join(' '));
  if (v.remarques) r.push(v.remarques);
  return r.join(' · ');
}

function ligneTotaux(lib: string, t: Totaux): any[] {
  return [
    { content: lib, colSpan: 7, styles: { fontStyle: 'bold', halign: 'right' } },
    h0(t.se), h0(t.me), h0(t.mp), h0(t.total), '', n0(t.attJour), n0(t.attNuit), h0(t.nuit), h0(t.ifr),
    h0(t.pic + t.spic + t.picus), h0(t.copi), h0(t.dual), h0(t.instr), '',
  ];
}
function plus(a: Totaux, b: Totaux): Totaux {
  const o: any = {};
  for (const k of Object.keys(a)) o[k] = (a as any)[k] + (b as any)[k];
  return o;
}

export function pdfCarnet(o: OptionsCarnet): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  let page = 0;
  const tous = volsTries();
  const garder = (v: Vol) => o.categories.includes(v.categorie) && (o.spe || v.regime !== SPE || civilAussi(v));
  for (const cat of o.categories) {
    const vols = tous.filter((v) => v.categorie === cat && garder(v) && (!o.du || (v.date && v.date >= o.du)) && (!o.au || (v.date && v.date <= o.au)));
    if (!vols.length) continue;
    // Report initial : reports papier (si pas de date de début) ou totaux des vols antérieurs
    let cumul = totauxVides();
    if (!o.du) reportsActifs().filter((r) => r.categorie === cat && (o.spe || r.regime !== SPE)).forEach((r) => ajouterReport(cumul, r));
    else cumul = totaux(tous.filter((v) => v.categorie === cat && garder(v) && v.date && v.date < o.du));
    for (let i = 0; i < vols.length; i += o.lignesParPage) {
      const chunk = vols.slice(i, i + o.lignesParPage);
      if (page > 0) doc.addPage();
      page++;
      entete(doc, `Carnet de vol, ${CATEGORIES[cat]}${o.spe || !SPE ? '' : ` (hors vols ${libSpe().pluriel})`}`, `Modèle AMC1 FCL.050 · édité le ${dateFr(today())}`);
      const tp = totaux(chunk);
      const body = chunk.map((v) => {
        const ty = typeDe(v);
        const mp = ty?.equipage === 'MP', me = ty?.moteurs === 'ME';
        return [
          v.date ? dateFr(v.date) : '?', v.dep, v.depTime, v.arr, v.arrTime, v.typeCode, immatTexte(v),
          !mp && !me ? h0(v.total) : '', !mp && me ? h0(v.total) : '', mp ? h0(v.total) : '', h0(v.total), v.cdb,
          n0(v.attJour), n0(v.attNuit), h0(v.nuit), h0(v.ifr), h0(v.fn.pic + v.fn.spic + v.fn.picus), h0(v.fn.copi), h0(v.fn.dual), h0(v.fn.instr), remarques(v),
        ];
      });
      const avant = cumul;
      cumul = plus(cumul, tp);
      autoTable(doc, {
        startY: 18,
        theme: 'grid',
        styles: { fontSize: 6.3, cellPadding: 0.7, lineWidth: 0.1, lineColor: 120, textColor: 20, overflow: 'ellipsize' },
        headStyles: { fillColor: [230, 234, 240], textColor: 20, fontStyle: 'bold', halign: 'center', valign: 'middle' },
        bodyStyles: { halign: 'center' },
        columnStyles: { 20: { halign: 'left', cellWidth: 42 }, 0: { cellWidth: 14 }, 5: { cellWidth: 13 }, 11: { cellWidth: 11 } },
        head: [
          [
            { content: '1 Date', rowSpan: 2 }, { content: '2 Départ', colSpan: 2 }, { content: '3 Arrivée', colSpan: 2 }, { content: '4 Aéronef', colSpan: 2 },
            { content: '5 Monopilote', colSpan: 2 }, { content: '5 Multi-\npilote', rowSpan: 2 }, { content: '6 Temps\ntotal', rowSpan: 2 }, { content: '7 Nom du\nCDB', rowSpan: 2 },
            { content: '8 Atterrissages', colSpan: 2 }, { content: '9 Conditions', colSpan: 2 }, { content: '10 Fonction du pilote', colSpan: 4 }, { content: '12 Remarques et visas', rowSpan: 2 },
          ],
          ['Lieu', 'Heure', 'Lieu', 'Heure', 'Type', 'Immat.', 'SE', 'ME', 'Jour', 'Nuit', 'Nuit', 'IFR', 'PIC', 'Copilote', 'Double', 'Instr.'],
        ],
        body: [...body, ligneTotaux('Total de la page', tp), ligneTotaux('Report des pages précédentes', avant), ligneTotaux('Total cumulé', cumul)],
        margin: { left: 8, right: 8, bottom: 14 },
      });
      piedSignature(doc, page);
    }
  }
  if (o.fstd) {
    const s = seancesTriees().filter((x) => (o.spe || x.regime !== SPE) && (!o.du || x.date >= o.du) && (!o.au || x.date <= o.au));
    if (s.length) {
      let cum = 0;
      for (let i = 0; i < s.length; i += o.lignesParPage) {
        if (page > 0) doc.addPage();
        page++;
        entete(doc, 'Séances sur entraîneur synthétique de vol (FSTD), colonne 11', `Modèle AMC1 FCL.050 · édité le ${dateFr(today())}`);
        const ch = s.slice(i, i + o.lignesParPage);
        const avant = cum;
        const tp = ch.reduce((a, b) => a + b.minutes, 0);
        cum += tp;
        autoTable(doc, {
          startY: 18, theme: 'grid',
          styles: { fontSize: 7, cellPadding: 0.8, lineWidth: 0.1, lineColor: 120, textColor: 20 },
          headStyles: { fillColor: [230, 234, 240], textColor: 20 },
          head: [['Date', 'Type de FSTD', 'N° de qualification', 'Fonction', 'Durée', 'Instructeur / examinateur', 'Exercice / contrôle', 'Remarques']],
          body: [
            ...ch.map((x) => [dateFr(x.date), x.fstd, x.qualifFstd, x.fonction, hm(x.minutes), x.instructeur, x.exercice, [SPE && x.regime === SPE ? libSpe().court : '', x.remarques].filter(Boolean).join(' · ')]),
            [{ content: 'Total de la page', colSpan: 4, styles: { halign: 'right', fontStyle: 'bold' } }, hm(tp), '', '', ''],
            [{ content: 'Report des pages précédentes', colSpan: 4, styles: { halign: 'right', fontStyle: 'bold' } }, hm(avant, '0:00'), '', '', ''],
            [{ content: 'Total cumulé', colSpan: 4, styles: { halign: 'right', fontStyle: 'bold' } }, hm(cum), '', '', ''],
          ],
          margin: { left: 8, right: 8, bottom: 14 },
        });
        piedSignature(doc, page);
      }
    }
  }
  if (o.journal) {
    const lignes: any[] = [];
    for (const v of tous.filter(garder))
      for (const j of v.journal || []) if (j.action !== 'import') lignes.push([j.at.slice(0, 16).replace('T', ' '), `${dateFr(v.date)} ${routeTexte(v, '-')} ${v.immat}`, j.action, j.champ || '', j.avant || '', j.apres || '']);
    for (const s of seancesTriees()) for (const j of s.journal || []) if (j.action !== 'import') lignes.push([j.at.slice(0, 16).replace('T', ' '), `FSTD ${dateFr(s.date)} ${s.fstd}`, j.action, j.champ || '', j.avant || '', j.apres || '']);
    if (page > 0) doc.addPage();
    page++;
    entete(doc, 'Journal des modifications', 'Toute création ou modification après la reprise est tracée (heure UTC)');
    autoTable(doc, {
      startY: 18, theme: 'grid', styles: { fontSize: 7, cellPadding: 0.8 }, headStyles: { fillColor: [230, 234, 240], textColor: 20 },
      head: [['Quand (UTC)', 'Vol', 'Action', 'Champ', 'Avant', 'Après']],
      body: lignes.length ? lignes : [[{ content: 'Aucune modification depuis la reprise des anciens carnets.', colSpan: 6 }]],
      margin: { left: 8, right: 8, bottom: 14 },
    });
    piedSignature(doc, page);
  }
  if (page === 0) {
    entete(doc, 'Carnet de vol', '');
    doc.text('Aucun vol pour ces critères.', 10, 30);
  }
  return doc.output('blob');
}

// ---------- Relevé d'expérience ----------
export interface OptionsReleve {
  spe: boolean;
  objet: string;
  qualifs: boolean;
}
export function pdfReleve(o: OptionsReleve): Blob {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const r = reglages();
  const j = today();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text("Relevé d'expérience aéronautique", 14, 18);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const id = [`${[r.prenom, r.nom].filter(Boolean).join(' ')}`, r.licence ? `Licence ${r.licence} (${r.autorite})` : r.autorite, `Arrêté au ${dateFr(j)}`, o.objet ? `Objet : ${o.objet}` : ''].filter(Boolean);
  id.forEach((l, i) => doc.text(l, 14, 25 + i * 5));
  let y = 25 + id.length * 5 + 3;
  const vols = volsTries().filter((v) => o.spe || v.regime !== SPE || civilAussi(v));
  const reps = reportsActifs().filter((x) => o.spe || x.regime !== SPE);
  const tab = (titre: string, head: string[], body: any[][], note?: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    if (y > 260) {
      doc.addPage();
      y = 16;
    }
    doc.text(titre, 14, y);
    autoTable(doc, { startY: y + 2, theme: 'grid', styles: { fontSize: 8, cellPadding: 1 }, headStyles: { fillColor: [31, 63, 110] }, head: [head], body, margin: { left: 14, right: 14 } });
    y = (doc as any).lastAutoTable.finalY + 4;
    if (note) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      const lines = doc.splitTextToSize(note, 182);
      doc.text(lines, 14, y);
      y += lines.length * 3.5 + 3;
    }
    y += 3;
  };
  const head = ['', 'Total', 'PIC (EASA)', 'Copilote', 'Double', 'Instructeur', 'Nuit', 'IFR', 'Att.'];
  const ligne = (lib: string, t: Totaux) => [lib, hm(t.total, '0:00'), hm(t.picEasa, '0:00'), hm(t.copi, '0:00'), hm(t.dual, '0:00'), hm(t.instr, '0:00'), hm(t.nuit, '0:00'), hm(t.ifr, '0:00'), String(t.attJour + t.attNuit)];

  // Par catégorie avec reports
  const rows: any[][] = [];
  for (const cat of ['avion', 'tmg', 'planeur', 'ulm'] as Categorie[]) {
    const vc = vols.filter((v) => v.categorie === cat);
    const rc = reps.filter((x) => x.categorie === cat);
    if (!vc.length && !rc.length) continue;
    const t = totaux(vc);
    rc.forEach((x) => ajouterReport(t, x));
    rows.push(ligne(CATEGORIES[cat], t));
  }
  tab('Totaux par catégorie (vols et reports des carnets papier)', head, rows, 'PIC (EASA) inclut SPIC, PICUS et temps instructeur (FCL.010). Les heures ULM (régime national) et planeur ne sont jamais additionnées aux heures avion.' + (reps.length ? ' Reports papier inclus : ' + reps.map((x) => `${x.libelle} au ${dateFr(x.dateArret)} (${hm(x.total)})`).join(' ; ') + '.' : ''));

  // Avion détaillé
  const av = vols.filter((v) => v.categorie === 'avion');
  if (av.length) {
    const t = totaux(av);
    const turb = av.filter((v) => typeDe(v)?.turbine).reduce((a, v) => a + v.total, 0);
    tab('Avion : détail (vols enregistrés vol par vol)', ['Monopilote SE', 'Monopilote ME', 'Multipilote', 'Turbine', 'IFR', 'Nuit', 'SPIC', 'PICUS'], [[hm(t.se, '0:00'), hm(t.me, '0:00'), hm(t.mp, '0:00'), hm(turb, '0:00'), hm(t.ifr, '0:00'), hm(t.nuit, '0:00'), hm(t.spic, '0:00'), hm(t.picus, '0:00')]]);
    const avCiv = av.filter(estCivil), avSpe = av.filter((v) => v.regime === SPE);
    const typesDouble = [...new Set(av.filter(civilAussi).map((v) => v.typeCode))];
    tab('Avion : par régime', head, [ligne('Civil EASA', totaux(avCiv)), ...(o.spe && SPE ? [ligne(libSpe().libelle, totaux(avSpe))] : [])], typesDouble.length && SPE ? `Les vols ${libSpe().pluriel} sur ${typesDouble.join(', ')} (QT civile détenue) comptent dans les deux lignes : elles ne s'additionnent pas.` : undefined);
    tab("Avion : par type d'aéronef", head, grouper(av, 'typeCode').sort((a, b) => b[1].total - a[1].total).map(([k, t]) => ligne(k, t)));
    const p = (lib: string, du: string) => ligne(lib, totaux(av.filter((v) => v.date && v.date > du)));
    tab('Avion : activité récente', head, [p('90 derniers jours', addDays(j, -90)), p('12 derniers mois', addMonths(j, -12)), p('24 derniers mois', addMonths(j, -24))]);
  }
  const ul = vols.filter((v) => v.categorie === 'ulm');
  if (ul.length) tab('ULM : par type', head, grouper(ul, 'typeCode').map(([k, t]) => ligne(k, t)));
  const s = list<Seance>('seances').filter((x) => o.spe || x.regime !== SPE);
  if (s.length) {
    const m = new Map<string, number>();
    s.forEach((x) => m.set(x.fstd, (m.get(x.fstd) || 0) + x.minutes));
    tab('Entraîneurs synthétiques (FSTD), hors temps de vol', ['Type de FSTD', 'Séances', 'Durée'], [...[...m.entries()].map(([k, v]) => [k, String(s.filter((x) => x.fstd === k).length), hm(v)]), ['Total', String(s.length), hm(s.reduce((a, b) => a + b.minutes, 0))]]);
  }
  if (o.qualifs) {
    const regimeDe = (id: string) => list<Qualif>('qualifs').find((x) => x.id === id)?.regime || 'civil';
    const q = alertesQualifs(j).filter((a) => REGIMES[regimeDe(a.id)] && (o.spe || regimeDe(a.id) !== SPE));
    tab('Licences, qualifications et certificat médical', ['Élément', 'Situation'], q.map((a) => [a.titre, a.detail]));
  }
  if (y > 255) {
    doc.addPage();
    y = 20;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Je certifie que ce relevé est conforme à mon carnet de vol.', 14, y + 4);
  doc.text(`Fait le ${dateFr(j)}            Signature : ......................................`, 14, y + 12);
  return doc.output('blob');
}

// ---------- CSV ----------
function csv(rows: any[][]) {
  return '﻿' + rows.map((r) => r.map((c) => {
    const s = String(c ?? '');
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(';')).join('\n');
}
export function csvVols(vols: Vol[]): string {
  return csv([
    ['date', 'depart', 'heure_dep_utc', 'arrivee', 'heure_arr_utc', 'demi_journee', 'type', 'immatriculation', 'categorie', 'regime', 'affectation', 'cdb', 'total', 'se', 'me', 'multipilote', 'pic', 'spic', 'picus', 'copilote', 'double', 'instructeur', 'nuit', 'ifr', 'imc_reel', 'imc_simule', 'dec_jour', 'dec_nuit', 'att_jour', 'att_nuit', 'tag_jour', 'tag_nuit', 'remises_gaz', 'approches', 'remorques', 'lancements', 'remarques'],
    ...vols.map((v) => {
      const ty = typeDe(v);
      const mp = ty?.equipage === 'MP', me = ty?.moteurs === 'ME';
      return [v.date, v.dep, v.depTime, v.arr, v.arrTime, v.demiJournee, v.typeCode, immatTexte(v), CATEGORIES[v.categorie], REGIMES[v.regime], v.affectation, v.cdb, hm(v.total), !mp && !me ? hm(v.total) : '', !mp && me ? hm(v.total) : '', mp ? hm(v.total) : '', hm(v.fn.pic), hm(v.fn.spic), hm(v.fn.picus), hm(v.fn.copi), hm(v.fn.dual), hm(v.fn.instr), hm(v.nuit), hm(v.ifr), hm(v.imcReel), hm(v.imcSimule), v.decJour, v.decNuit, v.attJour, v.attNuit, v.tag || '', v.tagNuit || '', v.rdg || '', v.approches.map((a) => a.nb + ' ' + a.type).join(', '), v.remorques || '', v.nbLancements || '', [v.escales?.length ? 'Escales ' + v.escales.join(' ') : '', v.remarques].filter(Boolean).join(' · ')];
    }),
  ]);
}
// Export FAA (14 CFR 61.51) : heures décimales, cross-country calculé, champs non renseignés laissés vides.
export function csvFaa(vols: Vol[]): string {
  const d = (m: number) => (m ? (m / 60).toFixed(1) : '');
  return csv([
    ['Date', 'Aircraft Type', 'Aircraft Ident', 'From', 'To', 'Total Time', 'PIC', 'SIC', 'Dual Received', 'CFI', 'Cross Country', 'Night', 'Actual Instrument', 'Simulated Instrument', 'Safety Pilot', 'Approaches', 'Day Landings', 'Night Landings', 'Remarks'],
    ...vols.filter((v) => v.categorie !== 'ulm').map((v) => [v.date, v.typeCode, immatTexte(v), v.dep, v.arr, d(v.total), d(picEasa(v)), d(v.fn.copi), d(v.fn.dual), d(v.fn.instr), new Set(itineraire(v)).size > 1 ? d(v.total) : '', d(v.nuit), d(v.imcReel), d(v.imcSimule), v.pilSecurite, v.approches.reduce((a, b) => a + b.nb, 0) || '', v.attJour, v.attNuit, [SPE && v.regime === SPE ? libSpe().libelle : '', v.imcReel || v.imcSimule ? '' : v.ifr ? `IFR ${d(v.ifr)} h (actual/simulated not recorded)` : ''].filter(Boolean).join(' ')]),
  ]);
}

// ---------- Calendrier (.ics) : rappels fiables sur iPhone via l'app Calendrier ----------
export function icsEcheances(items: { titre: string; date: string; preavis: number[] }[]): string {
  const st = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const ev = items.filter((i) => i.date).map((i, k) => {
    const d = i.date.replace(/-/g, '');
    const alarms = (i.preavis.length ? i.preavis : [30]).map((p) => `BEGIN:VALARM\r\nACTION:DISPLAY\r\nDESCRIPTION:${i.titre}\r\nTRIGGER:-P${p}D\r\nEND:VALARM`).join('\r\n');
    return `BEGIN:VEVENT\r\nUID:carnet-${k}-${d}@carnet\r\nDTSTAMP:${st}\r\nDTSTART;VALUE=DATE:${d}\r\nSUMMARY:Échéance : ${i.titre}\r\n${alarms}\r\nEND:VEVENT`;
  });
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Carnet de vol//FR\r\nCALSCALE:GREGORIAN\r\n${ev.join('\r\n')}\r\nEND:VCALENDAR\r\n`;
}
export { ajouter };
