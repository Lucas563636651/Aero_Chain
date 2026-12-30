// Outils communs : dossiers, environnement propre, processus. Marche sous Windows, Mac et Linux :
// aucun appel à un shell, chaque outil est lancé par « node <son fichier> ».
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ICI = dirname(fileURLToPath(import.meta.url));
export const DEPOT = resolve(ICI, '..');
export const ETAT = join(ICI, '.etat'); // journaux, processus en cours : jamais versionné
mkdirSync(ETAT, { recursive: true });

export const dire = (texte) => console.log(texte);
export class Echec extends Error {}

/** Lance une commande et rend sa sortie. Échoue avec la fin de la sortie si elle rate. */
export function lancer(programme, args, { cwd = DEPOT, env = process.env, entree, tolerant = false, timeout } = {}) {
  const r = spawnSync(programme, args, { cwd, env, input: entree, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true, timeout });
  if (r.error && !tolerant) throw new Echec(`${programme} ne se lance pas : ${r.error.message}`);
  if (r.status !== 0 && !tolerant) {
    const fin = `${r.stdout || ''}\n${r.stderr || ''}`.trim().split('\n').slice(-25).join('\n');
    throw new Echec(`Échec de « ${programme} ${args.slice(0, 4).join(' ')} »\n${fin}`);
  }
  return { ok: r.status === 0, sortie: r.stdout || '', erreur: r.stderr || '' };
}

// Seules ces variables de l'ordinateur passent à l'application : tout le reste (clés, jetons, adresses) est laissé dehors.
const PERMISES = ['PATH', 'Path', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SystemRoot', 'SYSTEMROOT', 'windir', 'ComSpec', 'PATHEXT',
  'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL', 'TERM', 'SHELL', 'USER', 'USERNAME'];

/**
 * Environnement de l'application : liste blanche ci-dessus, puis chaque nom trouvé dans un fichier .env VIDÉ
 * (une variable déjà posée, même vide, l'emporte sur le fichier), puis les valeurs locales.
 */
export function envPropre(dossiers, valeurs) {
  const env = {};
  for (const nom of PERMISES) if (process.env[nom] !== undefined) env[nom] = process.env[nom];
  for (const dossier of dossiers) {
    if (!existsSync(dossier)) continue;
    for (const f of readdirSync(dossier).filter((n) => n === '.env' || n.startsWith('.env.'))) {
      for (const ligne of readFileSync(join(dossier, f), 'utf8').split(/\r?\n/)) {
        const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*[=:]/.exec(ligne);
        if (m && !PERMISES.includes(m[1])) env[m[1]] = '';
      }
    }
  }
  return { ...env, TZ: 'Europe/Paris', ...valeurs };
}

/** Arrête un processus et tous ses enfants. */
export function tuer(pid) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
  else {
    try { process.kill(-pid, 'SIGTERM'); } catch { try { process.kill(pid, 'SIGTERM'); } catch { /* déjà arrêté */ } }
  }
}

const REGISTRE = join(ETAT, 'processus.json');
const lireRegistre = () => { try { return JSON.parse(readFileSync(REGISTRE, 'utf8')); } catch { return []; } };
const ecrireRegistre = (l) => writeFileSync(REGISTRE, JSON.stringify(l));

const miens = new Set();
/** Lance un service en arrière-plan. Son journal va dans .etat/<nom>.log. */
export function demarrerService(nom, args, { cwd, env, programme = process.execPath }) {
  const p = spawn(programme, args, { cwd, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  const journal = join(ETAT, `${nom}.log`);
  let texte = '';
  const garder = (d) => { texte = (texte + d).slice(-200_000); writeFileSync(journal, texte); };
  p.stdout.on('data', garder);
  p.stderr.on('data', garder);
  p.on('error', (e) => garder(`\n${e.message}\n`));
  const service = { nom, pid: p.pid, journal: () => texte, vivant: true, arreter: () => { miens.delete(service); tuer(p.pid); ecrireRegistre(lireRegistre().filter((x) => x.pid !== p.pid)); } };
  p.on('exit', () => { service.vivant = false; });
  miens.add(service);
  ecrireRegistre([...lireRegistre(), { nom, pid: p.pid, parent: process.pid }]);
  return service;
}
export const arreterMiens = () => { for (const s of [...miens]) s.arreter(); };
/** Reste ouvert tant que tout tourne ; se termine si un service s'arrête (« arreter », ou panne). */
export async function veiller() {
  while ([...miens].every((s) => s.vivant)) await new Promise((r) => setTimeout(r, 1000));
  dire(`\nArrêt : ${[...miens].filter((s) => !s.vivant).map((s) => s.nom).join(', ')} ne tourne plus (journaux dans local/.etat).`);
}
/** Arrête ce qu'une commande interrompue aurait laissé derrière elle. */
export function arreterRestes() {
  for (const { nom, pid } of lireRegistre()) {
    // Un numéro peut avoir été repris par un autre programme : on vérifie que c'est bien un des nôtres.
    if (process.platform === 'win32') { tuer(pid); continue; }
    const r = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' });
    if (r.status === 0 && /node|python/i.test(r.stdout)) { tuer(pid); dire(`Arrêté : ${nom}`); }
  }
  ecrireRegistre([]);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { arreterMiens(); process.exit(130); });

/** Attend qu'une adresse réponde. Échoue avec le journal du service s'il s'est arrêté. */
export async function attendre(url, service, secondes = 90, accepte = (r) => r.status < 500) {
  const fin = Date.now() + secondes * 1000;
  while (Date.now() < fin) {
    if (service && !service.vivant) throw new Echec(`${service.nom} s'est arrêté au démarrage :\n${service.journal().slice(-3000)}`);
    try { if (accepte(await fetch(url, { signal: AbortSignal.timeout(4000) }))) return; } catch { /* pas encore prêt */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Echec(`Pas de réponse de ${url} après ${secondes} s.\n${service ? service.journal().slice(-3000) : ''}`);
}

/** Échoue clairement si un port est déjà pris, plutôt que de parler à un autre programme. */
export async function portLibre(port, quoi) {
  await new Promise((ok, ko) => {
    const s = createServer();
    s.once('error', () => ko(new Echec(`Le port ${port} (${quoi}) est déjà pris. Lancer « npm --prefix local run arreter », ou fermer le programme qui l'occupe.`)));
    s.listen(port, '127.0.0.1', () => s.close(ok));
  });
}

/** Copie d'une version du dépôt (« avant ») dans local/.avant, par git worktree. */
export function copieAvant(ref) {
  const dossier = join(ICI, '.avant');
  lancer('git', ['worktree', 'prune'], { tolerant: true });
  if (existsSync(dossier)) {
    // Retirer d'abord les liens vers nos node_modules : sous Windows, git pourrait effacer ce qu'il y a derrière.
    for (const d of ['.', ...readdirSync(dossier, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name)]) {
      const lien = join(dossier, d, 'node_modules');
      if (lstatSync(lien, { throwIfNoEntry: false })?.isSymbolicLink()) rmSync(lien, { recursive: true, force: true });
    }
    lancer('git', ['worktree', 'remove', '--force', dossier], { tolerant: true });
    rmSync(dossier, { recursive: true, force: true });
    lancer('git', ['worktree', 'prune'], { tolerant: true });
  }
  lancer('git', ['worktree', 'add', '--detach', '--force', dossier, ref]);
  return dossier;
}
/** origin/main à jour si possible, sinon main. */
export function refAvant(demande) {
  if (demande) return demande;
  if (!lancer('git', ['fetch', '--quiet', 'origin', 'main'], { tolerant: true, timeout: 60_000 }).ok) dire('⚠️  origin/main n\'a pas pu être mis à jour : la copie déjà présente est utilisée.');
  for (const ref of ['origin/main', 'main', 'FETCH_HEAD']) if (lancer('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { tolerant: true }).ok) return ref;
  throw new Echec('Ni origin/main ni main dans ce dépôt : préciser --avant <branche ou commit>.');
}

/** Exécute la commande et transforme une erreur prévue en message clair. */
export async function principal(fn) {
  try { await fn(); arreterMiens(); process.exit(process.exitCode ?? 0); } catch (e) {
    arreterMiens();
    console.error(`\n❌ ${e instanceof Echec ? e.message : e.stack}`);
    process.exit(1);
  }
}
