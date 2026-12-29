# Lecture

Appli perso de suivi de lecture (romans, BD, mangas, comics), en français, pour téléphone. Elle s'installe depuis le navigateur et marche hors ligne, sauf la recherche de livres.

Les livres, notes et avis restent sur le téléphone. Ce dépôt ne contient que le code. La sauvegarde se fait dans Réglages : à la main, ou automatiquement dans Google Drive avec l'appli Android.

## Développement

Aucune étape de construction.

- `npm start` : ouvre l'appli sur http://localhost:8080
- `npm test` : vérifie les règles (recommandations, séries, statistiques, sauvegarde)

| Fichier | Rôle |
| --- | --- |
| `js/logic.js` | Règles et recommandations, sans affichage ni réseau |
| `js/bilan.js` | Profil lecteur, goûts, rythme et pile de l'onglet Stats, bilan de l'année |
| `js/mur.js` | L'image du bilan : le mur de couvertures à partager |
| `js/catalog.js` | Sélection intégrée pour les découvertes |
| `js/api.js` | Recherche Open Library et Google Books |
| `js/synopsis.js` | Résumés : nettoyage et choix parmi les réponses de Google Books et de la BnF |
| `js/scan.js` | Lecture du code-barres |
| `js/teinte.js` | Couleur dominante des couvertures, appliquée aux écrans |
| `js/photo.js` | Couvertures photographiées ou choisies : cadrage, stockage à part, sauvegarde |
| `js/kobo.js` | Import d'une liseuse Kobo : lecture de sa base et rapprochement avec les livres |
| `js/app.js` | Écrans et actions |
| `js/version.js` | Version en ligne et bouton « Vérifier les mises à jour » ; à augmenter à chaque mise en ligne, avec `sw.js` |
| `sw.js` | Fonctionnement hors ligne ; ajouter ici tout nouveau fichier |

La clé Google Books de `js/api.js` est visible, et c'est voulu : Google la limite à l'API Books et à l'adresse https://idko34.github.io/suivi-lecture/ (projet « Lecture » de Google Cloud, sans facturation). Une copie servie ailleurs, même en local, n'a donc que les résultats d'Open Library.

`vendor/zxing.min.js` : [ZXing](https://github.com/zxing-js/library) 0.21.3, licence jointe.

`vendor/sql-wasm.*` : [sql.js](https://github.com/sql-js/sql.js) 1.17.0, licence jointe. Chargé seulement pour lire un fichier `KoboReader.sqlite` choisi à la main.

`fonts/` : [Figtree](https://github.com/erikdkennedy/figtree) et [Barlow Condensed](https://github.com/jpt/barlow), licences jointes.

## Appli Android

`android/` contient une petite appli qui affiche la version en ligne et ajoute un widget « Livre en cours ». Une mise à jour du site suffit pour l'appli ; seul un changement dans `android/` demande un nouvel APK (augmenter `versionCode` et `versionName`, puis `APK` dans `js/version.js` quand il est en ligne).

APK signé à installer : [lecture.apk](https://idko34.github.io/suivi-lecture/lecture.apk).

Depuis la version 1.4, l'appli lit aussi une Kobo branchée au téléphone (`Kobo.java`) : elle copie la base de la liseuse dans son cache, en tire la liste des livres, puis efface la copie. Elle n'a qu'un accès en lecture. Ne jamais déposer ici la base d'une vraie liseuse.

Depuis la version 1.5, elle partage l'image du bilan ou l'ajoute à la galerie, et télécharge pour elle les couvertures que Google ne laisse pas lire à une page web.

Depuis la version 1.6, elle envoie le rappel de lecture (`Reminder.java`) aux jours et à l'heure des Réglages, appli fermée ou téléphone redémarré. Dans un navigateur, le rappel passe toujours par l'agenda.

Depuis la version 1.7, elle sauvegarde toute seule (`Backup.java`) : un fichier choisi une fois par le sélecteur d'Android, dans Google Drive, est réécrit une minute après chaque changement, dès qu'il y a du réseau. L'appli n'accède à rien d'autre dans Drive. Un emplacement sur le téléphone est refusé.

Depuis la version 1.8, elle montre des notifications à une date précise (`Notices.java`), comme le rappel d'un livre prêté. La page donne la liste par groupe (`setNotices`) et reprend les boutons touchés (`takeNoticeActs`).

Depuis la version 1.9, elle envoie des epub à une Kobo par le wifi (`Sender.java`, `BookServer.java`). Elle copie les livres choisis dans son cache et les propose sur une petite page web, ouverte dans le navigateur de la liseuse. La page ferme avec le panneau, ou après 20 minutes sans visite, et les copies sont effacées. Rien ne passe par Internet.

La page web reste la référence. À chaque enregistrement elle publie les livres en cours au widget (`js/native.js`), et reprend à l'ouverture les avancées faites depuis l'écran d'accueil. GitHub Actions fabrique l'APK non signé et teste le widget sur un téléphone simulé. La clé de signature n'est pas dans ce dépôt.
