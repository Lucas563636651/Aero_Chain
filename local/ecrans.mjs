// Écrans photographiés par défaut. Un écran : { nom, chemin, gestes }. Gestes : voir docs/environnement-local.md.
const PIECES = 'cliquer:css=.toggle-header[data-section="parts"]';
const APPAREILS = 'cliquer:css=.toggle-header[data-section="aircrafts"]';
const RECHERCHE = 'cliquer:css=.toggle-header[data-section="search"]';
const sous = (nom) => `cliquer:css=.sub-toggle-header[data-sub="${nom}"]`;
const recherche = (champ, valeur) => [RECHERCHE, `remplir:css=.search-box input[name="${champ}"]=${valeur}`, 'cliquer:css=.search-box button'];

export const ECRANS = [
  { nom: 'accueil', chemin: '/' },
  { nom: 'piece-formulaire', chemin: '/', gestes: [PIECES, sous('add-part')] },
  { nom: 'pieces-historique', chemin: '/', gestes: [PIECES, sous('history-part')] },
  { nom: 'appareil-formulaire', chemin: '/', gestes: [APPAREILS, sous('add-aircraft'), 'cliquer:css=[data-sub="add-aircraft"] button[type=button]'] },
  { nom: 'appareils-historique', chemin: '/', gestes: [APPAREILS, sous('history-aircraft')] },
  { nom: 'recherche-trouvee', chemin: '/', gestes: recherche('aircraft_registration', 'F-TEST1') },
  { nom: 'recherche-vide', chemin: '/', gestes: recherche('technician', 'Personne') },
  { nom: 'piece-ajoutee', chemin: '/', gestes: [PIECES, sous('add-part'), 'remplir:css=[name=part_id] >> nth=0=P-CAPTURE', 'choisir:css=[name=event]=Essai fonctionnel',
    'remplir:css=[data-sub="add-part"] [name=maintenance_date]=2026-07-01', 'remplir:css=[data-sub="add-part"] [name=technician]=Inès Exemple', 'remplir:css=[data-sub="add-part"] [name=aircraft_registration]=F-TEST1',
    'cliquer:css=[data-sub="add-part"] button[type=submit]', 'attendre:Pièce ajoutée avec succès', sous('history-part')] },
];
