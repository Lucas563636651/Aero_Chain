// Moteur des captures avant/après : photographie, compare, assemble. Ce qui est propre au projet est dans projet.mjs et ecrans.mjs.
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import pixelmatch from 'pixelmatch';
import { chromium, devices } from 'playwright';
import { PNG } from 'pngjs';
import { Echec, ICI, dire } from './outils.mjs';

const APPAREILS = {
  telephone: { ...devices['Pixel 7'], deviceScaleFactor: 2 },
  ordinateur: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const HAUTEUR_MAX = 6000;

/** Options de la ligne de commande. */
export function lireOptions(args) {
  const o = { appareils: ['telephone'], ecrans: [], gestes: [] };
  for (let i = 0; i < args.length; i++) {
    const suite = () => { if (args[i + 1] === undefined) throw new Echec(`${args[i]} attend une valeur.`); return args[++i]; };
    if (args[i] === '--ordinateur') o.appareils = ['ordinateur'];
    else if (args[i] === '--tous') o.appareils = ['telephone', 'ordinateur'];
    else if (args[i] === '--ecran') o.ecrans.push(...suite().split(','));
    else if (args[i] === '--ouvrir') o.ouvrir = suite();
    else if (args[i] === '--compte') o.compte = suite();
    else if (args[i] === '--geste') o.gestes.push(suite());
    else if (args[i] === '--fenetre') o.fenetre = true;
    else if (args[i] === '--fichier') o.fichier = suite();
    else if (args[i] === '--avant') o.avant = suite();
    else throw new Echec(`Option inconnue : ${args[i]}. Voir docs/environnement-local.md.`);
  }
  return o;
}

export async function choisirEcrans(o, defaut, compteParDefaut) {
  let liste = defaut;
  if (o.fichier) liste = (await import(pathToFileURL(resolve(process.env.INIT_CWD || process.cwd(), o.fichier)).href)).default;
  if (o.ouvrir) return [{ nom: 'ecran-demande', compte: o.compte === 'aucun' ? null : o.compte || compteParDefaut, chemin: o.ouvrir, gestes: o.gestes, fenetre: o.fenetre }];
  if (o.ecrans.length) {
    const inconnus = o.ecrans.filter((n) => !liste.some((e) => e.nom === n));
    if (inconnus.length) throw new Echec(`Écran inconnu : ${inconnus.join(', ')}. Écrans : ${liste.map((e) => e.nom).join(', ')}`);
    liste = liste.filter((e) => o.ecrans.includes(e.nom));
  }
  return liste;
}

const motif = (t) => { const m = /^\/(.*)\/$/.exec(t); return m ? new RegExp(m[1], 'i') : t; };
/** Retrouve un élément : css=…, #id, @compte=Nom (bouton d'une ligne), sinon bouton, lien, champ ou texte visible. */
async function trouver(page, cible, champ) {
  if (cible.startsWith('css=')) return page.locator(cible.slice(4)).filter({ visible: true }).first();
  if (cible.startsWith('#')) return page.locator(cible).first();
  if (cible.startsWith('@compte=')) {
    const nom = cible.slice(8);
    return page.locator('button').filter({ hasText: nom }).or(page.locator('tr').filter({ hasText: nom }).locator('button').last()).filter({ visible: true }).first();
  }
  const m = motif(cible);
  const essais = champ ? [page.getByLabel(m), page.getByPlaceholder(m)] : [page.getByRole('button', { name: m }), page.getByRole('link', { name: m }), page.getByLabel(m), page.getByText(m)];
  const fin = Date.now() + 10_000;
  while (Date.now() < fin) {
    for (const l of essais) { const v = l.filter({ visible: true }).first(); if (await v.count()) return v; }
    await page.waitForTimeout(100);
  }
  throw new Echec(`introuvable à l'écran : « ${cible} »`);
}

async function faireGeste(page, geste) {
  if (typeof geste === 'function') return geste(page);
  const [, verbe, reste] = /^([a-z]+):([\s\S]*)$/.exec(geste) || [];
  // La valeur suit le dernier « = » qui n'appartient pas au repère lui-même (css=…, [attribut="…"]).
  const couper = () => { const i = reste.replace(/^css=/, 'css:').replace(/\[[^\]]*\]/g, (x) => '_'.repeat(x.length)).lastIndexOf('='); if (i < 0) throw new Echec(`geste sans valeur : ${geste}`); return [reste.slice(0, i), reste.slice(i + 1)]; };
  if (verbe === 'cliquer') return (await trouver(page, reste)).click({ timeout: 10_000 });
  if (verbe === 'remplir') { const [c, v] = couper(); return (await trouver(page, c, true)).fill(v, { timeout: 10_000 }); }
  if (verbe === 'choisir') { const [c, v] = couper(); return (await trouver(page, c, true)).selectOption({ label: v }, { timeout: 10_000 }); }
  if (verbe === 'attendre') return page.getByText(motif(reste)).filter({ visible: true }).first().waitFor({ timeout: 20_000 });
  if (verbe === 'fichier') { const [c, v] = couper(); return page.locator(c.replace(/^css=/, '')).first().setInputFiles(resolve(ICI, v)); }
  if (verbe === 'defiler') return (await trouver(page, reste)).scrollIntoViewIfNeeded();
  if (verbe === 'touche') return page.keyboard.press(reste);
  throw new Echec(`geste inconnu : ${geste}`);
}

/** Attend que plus rien ne charge et que trois photos de suite soient identiques au pixel près. */
async function photoStable(page, enCours) {
  const fin = Date.now() + 25_000;
  let avant = null; let pareilles = 0;
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  while (Date.now() < fin) {
    if (enCours.size) { pareilles = 0; avant = null; await page.waitForTimeout(100); continue; }
    const image = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    pareilles = avant && image.equals(avant) ? pareilles + 1 : 0;
    if (pareilles === 2) return image;
    avant = image;
    await page.waitForTimeout(250);
  }
  throw new Echec(enCours.size ? `chargement sans fin : ${[...enCours].map((r) => r.url()).slice(0, 3).join(', ')}` : 'l\'écran bouge encore après 25 s');
}

/** Une photo d'un écran, d'un côté. Rend { image, soucis }. */
async function photographier(navigateur, projet, cote, ecran, appareil, instant) {
  const contexte = await navigateur.newContext({ ...APPAREILS[appareil], locale: 'fr-FR', timezoneId: 'Europe/Paris', colorScheme: 'light', reducedMotion: 'reduce', serviceWorkers: 'block' });
  const soucis = [];
  const enCours = new Set();
  let image = null;
  try {
    // La même heure des deux côtés : une date affichée ne crée pas de différence.
    await contexte.clock.setFixedTime(instant);
    await contexte.addInitScript(() => {
      // Pastilles et bandeaux des outils de développement.
      const cacher = () => { const s = document.createElement('style'); s.textContent = 'nextjs-portal,#__next-build-watcher,vite-plugin-checker-error-overlay{display:none!important}'; document.documentElement.append(s); };
      if (document.documentElement) cacher(); else addEventListener('DOMContentLoaded', cacher);
    });
    const page = await contexte.newPage();
    page.on('request', (r) => { if (!/^(data|blob):/.test(r.url())) enCours.add(r); });
    page.on('requestfinished', (r) => enCours.delete(r));
    page.on('requestfailed', (r) => enCours.delete(r));
    page.on('pageerror', (e) => soucis.push(`erreur JavaScript : ${e.message.split('\n')[0]}`));
    page.on('dialog', (d) => { soucis.push(`fenêtre du navigateur : ${d.message()}`); d.dismiss().catch(() => undefined); });
    page.on('response', (r) => {
      const attendu = (ecran.refus || []).includes(r.status()) || projet.reponseNormale?.(r);
      if (r.status() >= 400 && !attendu) soucis.push(`réponse ${r.status()} de ${new URL(r.url()).pathname}`);
    });
    // Rien ne sort de l'ordinateur : une adresse extérieure est coupée ET fait échouer la commande.
    await contexte.route((u) => /^(https?|wss?):$/.test(u.protocol) && !['127.0.0.1', 'localhost'].includes(u.hostname), (r) => { soucis.push(`appel extérieur bloqué : ${r.request().url().slice(0, 120)}`); return r.abort(); });
    await projet.preparer({ contexte, page, cote, ecran });
    await page.goto(cote.adresse + ecran.chemin, { waitUntil: 'load' });
    await projet.apresOuverture?.({ page, ecran });
    if ((ecran.gestes || []).length) await photoStable(page, enCours);
    for (const g of ecran.gestes || []) await faireGeste(page, typeof g === 'string' && projet.valeurs ? projet.valeurs(g) : g);
    await photoStable(page, enCours);
    if (!ecran.fenetre) {
      // Toute la page : on agrandit la fenêtre à la hauteur du contenu, même si c'est une zone interne qui défile.
      const vue = page.viewportSize();
      const manque = await page.evaluate(() => Math.max(0, ...[document.scrollingElement, ...document.querySelectorAll('main,.scroll')].map((e) => e.scrollHeight - e.clientHeight)));
      if (manque > 0) await page.setViewportSize({ width: vue.width, height: Math.min(HAUTEUR_MAX, vue.height + manque) });
    }
    image = await photoStable(page, enCours);
    const texte = await page.evaluate(() => document.body.innerText);
    if (!texte.trim()) soucis.push('page blanche');
    const panne = projet.pageErreur(texte);
    if (panne) soucis.push(`page d'erreur affichée : « ${panne} »`);
  } catch (e) {
    soucis.push(e instanceof Echec ? e.message : e.message.split('\n')[0]);
  }
  await contexte.close();
  return { image, soucis: [...new Set(soucis)] };
}

/** Part de l'image qui a changé, en %. Des tailles différentes comptent comme un changement. */
export function difference(a, b) {
  const [A, B] = [PNG.sync.read(a), PNG.sync.read(b)];
  const width = Math.max(A.width, B.width); const height = Math.max(A.height, B.height);
  const toile = (i) => { if (i.width === width && i.height === height) return i.data; const t = new PNG({ width, height, fill: true }); t.data.fill(0); PNG.bitblt(i, t, 0, 0, i.width, i.height, 0, 0); return t.data; };
  const n = pixelmatch(toile(A), toile(B), null, width, height, { threshold: 0.05, includeAA: true });
  return (n / (width * height)) * 100;
}

async function assembler(page, avant, apres, titre, fichier, largeur) {
  const src = (i) => `data:image/png;base64,${i.toString('base64')}`;
  await page.setViewportSize({ width: largeur * 2 + 60, height: 600 });
  await page.setContent(`<style>body{margin:0;padding:20px;background:#e9ecf1;font:600 18px system-ui,sans-serif;color:#1d2433}h1{font-size:20px;margin:0 0 14px}div{display:flex;gap:20px;align-items:flex-start}figure{margin:0;width:${largeur}px}img{width:100%;display:block;border:1px solid #b9c1cf}figcaption{padding:0 0 8px}</style><h1></h1><div><figure><figcaption>Avant</figcaption><img src="${src(avant)}"></figure><figure><figcaption>Après</figcaption><img src="${src(apres)}"></figure></div>`);
  await page.evaluate((t) => { document.querySelector('h1').textContent = t; return Promise.all([...document.images].map((i) => i.decode())); }, titre);
  await page.screenshot({ path: fichier, fullPage: true });
}

/**
 * Photographie tous les écrans des deux côtés et écrit une image côte à côte par écran.
 * Rend la liste des résultats ; lève une erreur si un écran est en panne, d'un côté ou des deux.
 */
export async function capturer({ projet, avant, apres, ecrans, appareils, instant = new Date() }) {
  const sortie = join(ICI, 'captures');
  mkdirSync(sortie, { recursive: true });
  for (const f of readdirSync(sortie)) if (/\.(png|json)$/.test(f)) rmSync(join(sortie, f));
  const executablePath = !existsSync(chromium.executablePath()) && existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
  const navigateur = await chromium.launch({ executablePath, args: projet.optionsNavigateur || [] }).catch((e) => { throw new Echec(`Chromium ne se lance pas : ${e.message.split('\n')[0]}\nLancer « npm --prefix local run installer ».`); });
  const montage = await (await navigateur.newContext({ deviceScaleFactor: 1 })).newPage();
  const travaux = appareils.flatMap((appareil) => ecrans.map((ecran) => ({ appareil, ecran })));
  const resultats = [];
  const total = travaux.length; const debut = Date.now();
  const suivant = async () => {
    for (let t = travaux.shift(); t; t = travaux.shift()) {
      const { appareil, ecran } = t;
      // L'un après l'autre : un écran qui écrirait dans la base ne doit pas gêner l'autre côté.
      const a = await photographier(navigateur, projet, avant, ecran, appareil, instant);
      const b = await photographier(navigateur, projet, apres, ecran, appareil, instant);
      resultats.push({ nom: ecran.nom, appareil, a, b });
      dire(`   ${resultats.length}/${total} ${ecran.nom} (${((Date.now() - debut) / 1000).toFixed(0)} s)`);
    }
  };
  await Promise.all(Array.from({ length: projet.enParallele || 3 }, suivant));
  const ordre = (r) => appareils.indexOf(r.appareil) * 1000 + ecrans.findIndex((e) => e.nom === r.nom);
  resultats.sort((x, y) => ordre(x) - ordre(y));

  let pannes = 0;
  const rapport = [];
  for (const { nom, appareil, a, b } of resultats) {
    const soucis = [...a.soucis.map((s) => `avant : ${s}`), ...b.soucis.map((s) => `après : ${s}`)];
    const pct = a.image && b.image ? difference(a.image, b.image) : null;
    const etat = pct === null ? 'pas de photo' : pct === 0 ? 'identique' : `${pct < 0.01 ? '< 0,01' : pct.toFixed(2).replace('.', ',')} % changé`;
    const fichier = `${nom}-${appareil}.png`;
    if (a.image && b.image) await assembler(montage, a.image, b.image, `${nom} · ${appareil} · ${etat}`, join(sortie, fichier), appareil === 'telephone' ? 412 : 960);
    dire(`${soucis.length ? '❌' : pct === 0 ? '＝' : '≠ '} ${nom} (${appareil}) : ${etat}`);
    for (const s of soucis) dire(`     ${s}`);
    if (soucis.length) pannes++;
    rapport.push({ ecran: nom, appareil, pourcentage: pct, soucis, fichier });
  }
  await navigateur.close();
  writeFileSync(join(sortie, 'rapport.json'), JSON.stringify(rapport, null, 2));
  const changes = rapport.filter((r) => r.pourcentage > 0).length;
  dire(`\n${rapport.length} écran(s), ${changes} changé(s), ${pannes} en panne. Images : ${sortie}`);
  if (pannes) throw new Echec(`${pannes} écran(s) en panne : les captures ne valent pas preuve.`);
  return rapport;
}
