// Séries courantes, pour les reconnaître tout de suite et sans dépendre des catalogues en ligne.
// Nom | autres noms | auteurs | tomes dans l'ordre français, séparés par « ; » (« / » : deux titres du même tome).
// Un nombre à la place des titres : série terminée dont les tomes n'ont pas de titre. « + » : série en cours.
// « ! » devant le nom : le nom seul désigne l'intégrale, pas le tome 1.
const TEXT = `
Hunger Games|The Hunger Games|Suzanne Collins|Hunger Games;L’Embrasement;La Révolte;La Ballade du serpent et de l’oiseau chanteur;Lever de soleil sur la moisson
Harry Potter||J. K. Rowling|Harry Potter à l’école des sorciers;Harry Potter et la Chambre des secrets;Harry Potter et le Prisonnier d’Azkaban;Harry Potter et la Coupe de feu;Harry Potter et l’Ordre du Phénix;Harry Potter et le Prince de sang-mêlé;Harry Potter et les Reliques de la Mort
Thrawn||Timothy Zahn|Thrawn;Alliances;Trahison
La Croisade noire du Jedi fou||Timothy Zahn|L’Héritier de l’Empire;La Bataille des Jedi;L’Ultime Commandement
Republic Commando||Karen Traviss|Contact zéro;Triple zéro;True Colors;Ordre 66
La Haute République||Charles Soule,Claudia Gray,Cavan Scott,Justina Ireland,Daniel José Older|La Lumière des Jedi;En pleines ténèbres;L’orage gronde;Hors de l’ombre;La Chute de l’étoile;Horizon funèbre
Divergente|Divergent|Veronica Roth|Divergente;L’Insurrection;Au-delà du mur
L’Épreuve||James Dashner|Le Labyrinthe;La Terre brûlée;Le Remède mortel
Twilight||Stephenie Meyer|Fascination/Twilight;Tentation;Hésitation;Révélation
Percy Jackson|Percy Jackson et les Olympiens|Rick Riordan|Le Voleur de foudre;La Mer des monstres;Le Sort du titan;La Bataille du labyrinthe;Le Dernier Olympien
L’Héritage||Christopher Paolini|Eragon;L’Aîné;Brisingr;L’Héritage
Le Sorceleur|The Witcher|Andrzej Sapkowski|Le Dernier Vœu;L’Épée de la providence;Le Sang des elfes;Le Temps du mépris;Le Baptême du feu;La Tour de l’hirondelle;La Dame du lac
L’Assassin royal||Robin Hobb|L’Apprenti assassin;L’Assassin du roi;La Nef du crépuscule;Le Poison de la vengeance;La Voie magique;La Reine solitaire;Le Prophète blanc;La Secte maudite;Les Secrets de Castelcerf;Serments et deuils;Le Dragon des glaces;L’Homme noir;Adieux et retrouvailles
Fils-des-Brumes|Mistborn|Brandon Sanderson|L’Empire ultime;Le Puits de l’ascension;Le Héros des siècles
Les Archives de Roshar||Brandon Sanderson|La Voie des rois;Le Livre des radieux;Justicière;Rythme de guerre;Vent et vérité
Silo||Hugh Howey|Silo;Silo origines/Origines;Silo générations/Générations
Les Fourmis|La Trilogie des fourmis|Bernard Werber|Les Fourmis;Le Jour des fourmis;La Révolution des fourmis
À la croisée des mondes||Philip Pullman|Les Royaumes du Nord;La Tour des anges;Le Miroir d’ambre
!La Tour sombre||Stephen King|Le Pistolero;Les Trois Cartes;Terres perdues;Magie et cristal;Les Loups de la Calla;Le Chant de Susannah;La Tour sombre
Le Problème à trois corps||Liu Cixin,刘慈欣|Le Problème à trois corps;La Forêt sombre;La Mort immortelle
!Le Trône de fer||George R. R. Martin|+
!Le Seigneur des anneaux||J. R. R. Tolkien|La Communauté de l’anneau/La Fraternité de l’anneau;Les Deux Tours;Le Retour du roi
Autre-Monde||Maxime Chattam|L’Alliance des trois;Malronce;Le Cœur de la Terre;Entropia;Oz;Neverland;Genèse
Tara Duncan||Sophie Audouin-Mamikonian|Les Sortceliers;Le Livre interdit;Le Sceptre maudit;Le Dragon renégat;Le Continent interdit;Dans le piège de Magister;L’Invasion fantôme;L’Impératrice maléfique;Contre la Reine noire;Dragons contre démons;La Guerre des planètes;L’Ultime Combat
La Servante écarlate||Margaret Atwood|La Servante écarlate;Les Testaments
La Passe-miroir||Christelle Dabos|Les Fiancés de l’hiver;Les Disparus du Clairdelune;La Mémoire de Babel;La Tempête des échos
Millénium|Millennium|Stieg Larsson,David Lagercrantz|Les hommes qui n’aimaient pas les femmes;La Fille qui rêvait d’un bidon d’essence et d’une allumette;La Reine dans le palais des courants d’air;Ce qui ne me tue pas;La Fille qui rendait coup pour coup;La Fille qui devait mourir
Les Cantos d’Hypérion||Dan Simmons|Hypérion;La Chute d’Hypérion;Endymion;L’Éveil d’Endymion
Dune|Le Cycle de Dune|Frank Herbert|Dune;Le Messie de Dune;Les Enfants de Dune;L’Empereur-dieu de Dune;Les Hérétiques de Dune;La Maison des mères
Fondation||Isaac Asimov|Fondation;Fondation et Empire;Seconde Fondation;Fondation foudroyée;Terre et Fondation
!Le Monde de Narnia|Narnia,Les Chroniques de Narnia|C. S. Lewis|Le Neveu du magicien;Le Lion, la Sorcière blanche et l’Armoire magique;Le Cheval et son écuyer;Le Prince Caspian;L’Odyssée du Passeur d’aurore;Le Fauteuil d’argent;La Dernière Bataille
L’Amie prodigieuse||Elena Ferrante|L’Amie prodigieuse;Le Nouveau Nom;Celle qui fuit et celle qui reste;L’Enfant perdue
Blackwater||Michael McDowell|La Crue;La Digue;La Maison;La Guerre;La Fortune;Pluie
Astérix|Une aventure d’Astérix|René Goscinny,Albert Uderzo,Jean-Yves Ferri,Didier Conrad,Fabcaro|Astérix le Gaulois;La Serpe d’or;Astérix et les Goths;Astérix gladiateur;Le Tour de Gaule d’Astérix/Le Tour de Gaule;Astérix et Cléopâtre;Le Combat des chefs;Astérix chez les Bretons;Astérix et les Normands;Astérix légionnaire;Le Bouclier arverne;Astérix aux Jeux olympiques;Astérix et le Chaudron;Astérix en Hispanie;La Zizanie;Astérix chez les Helvètes;Le Domaine des dieux;Les Lauriers de César;Le Devin;Astérix en Corse;Le Cadeau de César;La Grande Traversée;Obélix et Compagnie;Astérix chez les Belges;Le Grand Fossé;L’Odyssée d’Astérix;Le Fils d’Astérix;Astérix chez Rahàzade;La Rose et le Glaive;La Galère d’Obélix;Astérix et Latraviata;Astérix et la Rentrée gauloise;Le ciel lui tombe sur la tête;L’Anniversaire d’Astérix et Obélix;Astérix chez les Pictes;Le Papyrus de César;Astérix et la Transitalique;La Fille de Vercingétorix;Astérix et le Griffon;L’Iris blanc;Astérix en Lusitanie
Tintin|Les Aventures de Tintin|Hergé|Tintin au pays des Soviets;Tintin au Congo;Tintin en Amérique;Les Cigares du pharaon;Le Lotus bleu;L’Oreille cassée;L’Île Noire;Le Sceptre d’Ottokar;Le Crabe aux pinces d’or;L’Étoile mystérieuse;Le Secret de la Licorne;Le Trésor de Rackham le Rouge;Les 7 Boules de cristal;Le Temple du Soleil;Tintin au pays de l’or noir;Objectif Lune;On a marché sur la Lune;L’Affaire Tournesol;Coke en stock;Tintin au Tibet;Les Bijoux de la Castafiore;Vol 714 pour Sydney;Tintin et les Picaros;Tintin et l’Alph-Art
Blacksad||Juan Díaz Canales,Juanjo Guarnido|Quelque part entre les ombres;Arctic-Nation;Âme rouge;L’Enfer, le silence;Amarillo;Alors, tout tombe, première partie;Alors, tout tombe, seconde partie
Largo Winch||Jean Van Hamme,Philippe Francq,Éric Giacometti|L’Héritier;Le Groupe W;O.P.A.;Business Blues;H;Dutch Connection;La Forteresse de Makiling;L’Heure du tigre;Voir Venise;… et mourir;Golden Gate;Shadow;Le Prix de l’argent;La Loi du dollar;Les Trois Yeux des gardiens du Tao;La Voie et la Vertu;Mer Noire;Colère rouge;Chassé-croisé;20 secondes;L’Étoile du matin;Les Voiles écarlates;La Frontière de la nuit;Le Centile d’or
Les Vieux Fourneaux||Wilfrid Lupano,Paul Cauuet|Ceux qui restent;Bonny and Pierrot;Celui qui part;La Magicienne;Bons pour l’asile;L’Oreille bouchée;Chauds comme le climat
L’Arabe du futur||Riad Sattouf|6
Naruto||Masashi Kishimoto|72
Death Note||Tsugumi Ohba,Takeshi Obata|12
Fullmetal Alchemist||Hiromu Arakawa|27
Demon Slayer|Kimetsu no Yaiba|Koyoharu Gotouge,Koyoharu Gotōge|23
Jujutsu Kaisen||Gege Akutami|30
L’Attaque des Titans|Shingeki no Kyojin|Hajime Isayama|34
Monster||Naoki Urasawa|18
Pluto||Naoki Urasawa,Osamu Tezuka|8
Dragon Ball||Akira Toriyama|42
Bleach||Tite Kubo|74
Fairy Tail||Hiro Mashima|63
Tokyo Ghoul||Sui Ishida|14
Assassination Classroom||Yusei Matsui,Yūsei Matsui|21
My Hero Academia||Kohei Horikoshi,Kōhei Horikoshi|42
One Piece||Eiichiro Oda,Eiichirō Oda|+
Berserk||Kentaro Miura,Kentarō Miura|+
Vinland Saga||Makoto Yukimura|+
Hunter × Hunter|Hunter Hunter|Yoshihiro Togashi|+
One-Punch Man||ONE,Yusuke Murata|+
Spy × Family|Spy Family|Tatsuya Endo,Tatsuya Endō|+
Chainsaw Man||Tatsuki Fujimoto|+
Frieren||Kanehito Yamada,Tsukasa Abe|+
Blue Lock||Muneyuki Kaneshiro,Yusuke Nomura|+
Les Carnets de l’apothicaire||Natsu Hyuga,Natsu Hyūga,Nekokurage|+
Walking Dead|The Walking Dead|Robert Kirkman,Charlie Adlard|33
Saga||Brian K. Vaughan,Fiona Staples|+
Sandman||Neil Gaiman|+
Locke & Key||Joe Hill,Gabriel Rodriguez,Gabriel Rodríguez|6
Invincible||Robert Kirkman|+
Thorgal||Jean Van Hamme,Grzegorz Rosiński|+
XIII||Jean Van Hamme,William Vance|+
Lanfeust de Troy||Christophe Arleston,Didier Tarquin|8
`;

export const SERIES = TEXT.trim().split('\n').map((row) => {
  const [name, other, authors, tomes] = row.split('|');
  return {
    series: name.replace(/^!/, ''), whole: name.startsWith('!'), names: [name.replace(/^!/, ''), ...other.split(',').filter(Boolean)],
    authors: authors.split(','), open: tomes === '+',
    titles: tomes === '+' ? [] : /^\d+$/.test(tomes) ? Array.from({ length: Number(tomes) }, () => []) : tomes.split(';').map((t) => t.split('/')),
  };
});
