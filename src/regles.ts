// Calculs fournis par le pack de règles (champ « code »), avec les outils du carnet mis à sa disposition.
import SunCalc from 'suncalc';
import { addMonths, addDays, endOfMonth, today, dateFr, itineraire, type Vol, type NuitRepos } from './model';
import { list } from './store';
import { pack } from './pack';
import { H, decalage, heureLocale, dansPlage, nomZone, type Lieu, type Amplitude } from './repos';
import { approchesDatees, realisationsDe, type EtatObjectif } from './alertes';

export interface ResultatRepos { charge: number; nVols: number; limite: number; fin: number; finContrainte: number; motif: string; detail: string; alertes: string[]; proposition?: Proposition }
// Message du pack avec un bouton qui applique une autre option de réglage
export interface Proposition { texte: string; bouton: string; valeur: NuitRepos }
export interface Moteur {
  calculerRepos: (a: Amplitude, choix?: string) => ResultatRepos;
  premierDepart: (fin: number, l: Lieu) => number;
  datesAuto: (a: { auto?: string }) => string[];
  echeance: (a: object, mois: (date: string) => number) => { derniere?: string; echeance?: string; detail?: string };
  precision: (a: object, derniere: string | undefined, j: string) => string;
  etatObjectif: (j: string, val: (d: string) => number, obj: number, controles: string[]) => EtatObjectif;
}
let m: Moteur | null = null;
export function moteur(): Moteur {
  return (m ??= new Function('o', pack()!.code)({
    H, addMonths, addDays, endOfMonth, today, dateFr, itineraire, SunCalc, decalage, heureLocale, dansPlage, nomZone,
    p: pack(), vols: () => list<Vol>('vols'), approches: approchesDatees, realisations: realisationsDe,
  }) as Moteur);
}
