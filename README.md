# Lecture

Appli perso de suivi de lecture (romans, BD, mangas, comics), en français, pour téléphone. Elle s'installe depuis le navigateur et marche hors ligne, sauf la recherche de livres.

Les livres, notes et avis restent dans le navigateur du téléphone. Ce dépôt ne contient que le code. La sauvegarde se fait à la main dans Réglages.

## Développement

Aucune étape de construction.

- `npm start` : ouvre l'appli sur http://localhost:8080
- `npm test` : vérifie les règles (recommandations, séries, statistiques, sauvegarde)

| Fichier | Rôle |
| --- | --- |
| `js/logic.js` | Règles et recommandations, sans affichage ni réseau |
| `js/catalog.js` | Sélection intégrée pour les découvertes |
| `js/api.js` | Recherche Open Library et Google Books |
| `js/scan.js` | Lecture du code-barres |
| `js/app.js` | Écrans et actions |
| `sw.js` | Fonctionnement hors ligne ; ajouter ici tout nouveau fichier |

`vendor/zxing.min.js` : [ZXing](https://github.com/zxing-js/library) 0.21.3, licence jointe.
