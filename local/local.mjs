// Commandes de l'environnement local. Voir docs/environnement-local.md.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { capturer, choisirEcrans, lireOptions } from './captures.mjs';
import { ECRANS } from './ecrans.mjs';
import { DEPOT, Echec, ICI, arreterRestes, attendre, copieAvant, demarrerService, dire, envPropre, lancer, portLibre, principal, refAvant, veiller } from './outils.mjs';

const PORTS = { app: 26530, avant: 26531, apres: 26532 };
const APP = 'Blockchain web online';
const adresse = (port) => `http://127.0.0.1:${port}`;
const VENV = join(ICI, '.venv');
const python = () => join(VENV, ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));

/** L'heure est figée pour les captures : elle entre dans chaque bloc et donc dans chaque hash. */
async function lancerApp(nom, depot, port, options) {
  if (!existsSync(python())) throw new Echec('Python local absent : lancer « npm --prefix local run installer ».');
  await portLibre(port, `application (${nom})`);
  const s = demarrerService(nom, [join(ICI, 'lancer.py'), join(depot, APP), String(port), ...options], { cwd: ICI, programme: python(), env: envPropre([depot, join(depot, APP)], { PYTHONUTF8: '1' }) });
  await attendre(adresse(port), s, 30, (r) => r.ok);
}

const projet = {
  // Un écran à la fois : ajouter une pièce change la chaîne, qui doit rester la même des deux côtés.
  enParallele: 1,
  pageErreur: (texte) => ['Internal Server Error', 'Not Found', 'Method Not Allowed', 'Erreur :', 'Traceback'].find((p) => texte.includes(p)),
  preparer: async () => undefined,
};

const commandes = {
  async installer() {
    const essais = process.platform === 'win32' ? [['py', '-3'], ['python']] : [['python3'], ['python']];
    const trouve = essais.find(([p, ...a]) => lancer(p, [...a, '-c', 'import sys; sys.exit(sys.version_info < (3, 10))'], { tolerant: true }).ok);
    if (!trouve) throw new Echec('Python 3.10 ou plus récent est introuvable : https://www.python.org/downloads/');
    dire('Python et Flask…');
    if (!existsSync(python())) lancer(trouve[0], [...trouve.slice(1), '-m', 'venv', VENV]);
    lancer(python(), ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '-r', join(DEPOT, APP, 'requirements.txt'), '-c', join(ICI, 'contraintes.txt')]);
    dire('Navigateur des captures…');
    const r = lancer(process.execPath, [join(ICI, 'node_modules', 'playwright', 'cli.js'), 'install', 'chromium'], { cwd: ICI, tolerant: true });
    if (!r.ok) dire('⚠️  Chromium n\'a pas pu être téléchargé. S\'il est déjà installé (session cloud), les captures marcheront quand même.');
  },
  async demarrer() {
    await lancerApp('app', DEPOT, PORTS.app, ['--recharger']);
    dire(`\n✅ Prêt sur ${adresse(PORTS.app)}. Ctrl+C pour arrêter. Tout est en mémoire : chaque lancement repart des données d'essai.`);
    await veiller();
  },
  async repartir() { arreterRestes(); await commandes.demarrer(); },
  async arreter() { arreterRestes(); dire('✅ Tout est arrêté.'); },
  async captures(args) {
    const o = lireOptions(args);
    const ecrans = await choisirEcrans(o, ECRANS, null);
    const ref = refAvant(o.avant);
    dire(`« Avant » : ${ref}. « Après » : le dossier de travail.`);
    const avant = copieAvant(ref);
    const instant = Math.floor(Date.now() / 1000);
    await lancerApp('app-avant', avant, PORTS.avant, ['--fige', String(instant)]);
    await lancerApp('app-apres', DEPOT, PORTS.apres, ['--fige', String(instant)]);
    await capturer({ projet, ecrans, appareils: o.appareils, instant: new Date(instant * 1000), avant: { adresse: adresse(PORTS.avant) }, apres: { adresse: adresse(PORTS.apres) } });
  },
};

const [nom, ...args] = process.argv.slice(2);
principal(async () => {
  if (!commandes[nom]) throw new Echec(`Commandes : ${Object.keys(commandes).join(', ')}`);
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Echec('Node.js 22 ou plus récent est nécessaire.');
  await commandes[nom](args);
});
