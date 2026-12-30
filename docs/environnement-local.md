# Environnement de test local

L'application Flask sur l'ordinateur, avec des données inventées et des captures avant/après. Elle n'a ni base de données ni connexion : tout est en mémoire. **Rien ne peut joindre la production** : l'application n'écoute que sur l'ordinateur et ses connexions sortantes sont refusées.

## Ce qui est coupé, et ce qui ne l'est pas

- Le serveur Flask : toute connexion vers une autre machine est refusée (`local/lancer.py`).
- La page dans le navigateur : elle ne peut appeler que l'ordinateur (en-tête `Content-Security-Policy`).

Reste possible : cliquer sur un lien vers un vrai site, ou lancer l'application **sans passer par ces commandes** (`python main_script.py`…), car aucune de ces protections ne joue alors.

## À installer (une fois)

- **Python 3.10** ou plus récent, **Node.js 22** ou plus récent (pour les captures), et **Git**.
- Puis, à la racine du dépôt :

```bash
npm --prefix local ci
npm --prefix local run installer
```

Les commandes sont les mêmes sous Windows, Mac et Linux. Flask est installé dans `local/.venv`, dans les versions fixées par `local/contraintes.txt`.

## Commandes

| Commande | Effet |
|---|---|
| `npm --prefix local run demarrer` | Lance l'application sur <http://127.0.0.1:26530>. Elle se relance à chaque changement de code. Ctrl+C pour arrêter. |
| `npm --prefix local run repartir` | Arrête ce qui tourne et relance avec les données d'essai de départ. |
| `npm --prefix local run arreter` | Arrête ce qui tourne encore. |
| `npm --prefix local run captures` | Photos avant/après des écrans, dans `local/captures/`. |

## Données d'essai

Aucun compte : l'application n'a pas de connexion. Aux exemples qu'elle contient déjà, `local/donnees.json` ajoute des pièces et des appareils inventés, envoyés par ses propres formulaires : un cas complet, un cas avec les seuls champs obligatoires, des textes très longs, et des caractères spéciaux (`<b>`, guillemets). Il n'y a pas de cas « tout vide », car l'application se remplit elle-même au démarrage.

## Pour chaque changement

1. Travailler sur une branche, puis `npm --prefix local run demarrer` et essayer le changement.
2. Changement visible : `npm --prefix local run captures -- --tous`, regarder les images, et les montrer à l'utilisateur.
3. Nouvel écran : l'ajouter à `local/ecrans.mjs`. Nouveau champ : l'ajouter à `local/donnees.json`.

## Captures avant/après

« Avant » est une copie d'`origin/main` (dossier `local/.avant`, un `git worktree`), « après » est le dossier de travail. Les deux partent des mêmes données et de la même heure. Chaque écran donne une image côte à côte et la part de l'image qui a changé ; `local/captures/rapport.json` reprend tout.

La commande **échoue** si un écran affiche une panne (même des deux côtés), lève une erreur JavaScript, reçoit une réponse en erreur, reste blanc, bouge sans fin ou appelle une adresse extérieure.

```bash
npm --prefix local run captures -- --ordinateur        # au lieu du téléphone ; --tous pour les deux
npm --prefix local run captures -- --ecran accueil,recherche-trouvee
npm --prefix local run captures -- --avant une-branche # comparer à autre chose que main
npm --prefix local run captures -- --ouvrir / --geste "cliquer:Recherche"
```

- `--fenetre` garde la taille de l'appareil, pour une fenêtre posée par-dessus la page ; sinon toute la page est photographiée.
- `--fichier mes-ecrans.mjs` lit une liste d'écrans au même format que `local/ecrans.mjs`.
- Gestes : `cliquer:<texte>`, `remplir:<champ>=<valeur>`, `choisir:<liste>=<choix>`, `attendre:<texte>`, `defiler:<texte>`, `touche:<Enter…>`. Un repère est le texte visible, `/motif/`, `#id` ou `css=…`.
- L'heure est figée pendant les captures, car elle entre dans chaque bloc et donc dans chaque hash.

## Ce que l'environnement ne reproduit pas

- **L'hébergeur** : l'endormissement et les redémarrages, qui effacent la chaîne.
- **La version de Flask en ligne** : `requirements.txt` ne la fixe pas, elle peut différer de celle de `contraintes.txt`.
- **Safari** : les captures utilisent Chromium.

## Pannes courantes

| Message | Que faire |
|---|---|
| « Python local absent » | `npm --prefix local run installer`. |
| « Le port … est déjà pris » | `npm --prefix local run arreter`, puis recommencer. |
| « Donnée d'essai refusée » | Un champ obligatoire a changé : mettre `local/donnees.json` à jour. |
| « Chromium ne se lance pas » | `npm --prefix local run installer`. |
| Autre panne au démarrage | Lire les journaux dans `local/.etat/*.log`. |
