# Carnet de vol électronique

Application web installable (PWA) pour iPhone et iPad : carnet de vol au format EASA AMC1 FCL.050,
fonctionnant hors ligne, avec synchronisation entre appareils par Firebase.

- Saisie des vols (avion, planeur, TMG, ULM classe 3), régimes civil EASA / national.
- Calcul automatique du temps de nuit (crépuscule civil) depuis les terrains et les heures cale UTC.
- Liste unique triable, statistiques par type, immatriculation, période, IFR/VFR, jour/nuit…
- Alertes : échéances de qualifications et médical, FCL.060, prorogation SEP par expérience,
  variantes FCL.710, remorquage, SFCL.160.
- Règles complémentaires facultatives (actions périodiques, limites d'heures…) chargées depuis un
  « pack de règles » JSON importé sur chaque appareil.
- Carte des destinations, séances simulateur, reports des carnets papier, journal des modifications.
- Exports : PDF au modèle AMC (12 colonnes, totaux de page), relevé d'expérience PDF, CSV, CSV FAA 61.51,
  calendrier .ics des échéances, sauvegarde JSON.

Aucune donnée de vol n'est stockée dans ce dépôt : elles restent sur les appareils et dans le projet Firebase
du pilote (règles d'accès dans `firestore.rules`).

Base d'aérodromes : OurAirports (domaine public). Fond de carte : Natural Earth via world-atlas.

## Développement

```
npm install
npx vite          # serveur local
npx vite build    # version de production dans dist/
```

La publication sur GitHub Pages se fait automatiquement à chaque envoi sur `main`.
