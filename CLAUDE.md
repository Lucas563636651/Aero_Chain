# Consignes pour Claude Code

## Tester chaque changement

- **Tout changement est éprouvé dans l'environnement local** (`local/`, voir `docs/environnement-local.md`) avant la pull request. Jamais d'essai sur la production.
- **Tout changement visible est montré à l'utilisateur avec ses captures avant/après** : `npm --prefix local run captures`. Une commande en échec ne vaut pas preuve.
- Un nouvel écran s'ajoute à `local/ecrans.mjs`, une nouvelle sorte de donnée à `local/donnees.json`, toujours inventée.

## Pull requests : format commun à tous mes projets

Sauf consigne contraire explicite, toute pull request suit ce format, dans cet ordre (modèle : `.github/pull_request_template.md`).

- **Titre** : `type: description courte`, en français, sans majuscule après les deux-points, 70 caractères maximum. Types : `feat`, `fix`, `perf`, `refactor`, `style`, `docs`, `test`, `chore`.
- **Corps**, avec exactement ces trois titres :
  - `## Résumé` : 1 à 2 phrases sur ce que la PR change pour l'utilisateur.
  - `## Actions avant / après merge`, avec deux sous-titres : `### Avant merge` puis `### Après merge`. Sous chacun, une liste à puces, une puce par action, en nommant chaque fichier concerné entre backticks (migration SQL à lancer, fonction Supabase à déployer, variable d'environnement à ajouter…). Écrire `- Aucune` sous un sous-titre s'il n'y a rien à faire.
  - `## Détail` : les changements, fichier par fichier si utile, et les tests lancés. Si la PR règle une issue, terminer par `Closes #<numéro>`.

## Issues suivies dans l'app QG

Les issues qui portent l'étiquette `qg` sont gérées par l'app QG. Chacune a une étiquette `statut:` (`a-faire`, `en-cours`, `ia`, `ia-en-cours`, `a-valider`, `suggestion`) et une étiquette `prio:` (`haute`, `normale`, `basse`) ; une issue faite est fermée. Garder ce schéma tel quel.
