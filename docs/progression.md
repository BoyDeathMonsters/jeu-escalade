# Rythme de progression (joueur automatique, difficulté normale, 120 jours)

1 jour de jeu = 1 jour réel à ×1. Le joueur garde une réserve de trésorerie (≈ 3 semaines de charges) avant chaque dépense, remplit ses pans, répare les prises, lave, embauche un ouvreur et renouvelle un secteur par semaine.

Régénérer : `npx vitest run tests/progression.test.ts` (PROGRESSION_DAYS=200 pour aller plus loin).

| Jour | Étape | Trésorerie |
|---|---|---|
| 0 | Salle ouverte (accueil, 1 pan) | 71 955 € |
| 1 | 2e pan (dévers 30°, 8 m) | 56 146 € |
| 1 | Coin repos | 55 786 € |
| 1 | Vestiaires | 53 581 € |
| 1 | Café | 43 659 € |
| 1 | Boutique | 41 259 € |
| 1 | Crossfit / muscu | 34 419 € |
| 1 | Espace kids | 30 744 € |
| 14 | 1er ouvreur embauché | 62 961 € |
| 20 | Agrandissement (+10 m) | 16 218 € |
| 32 | 3e pan (grotte, après agrandissement) | 21 448 € |
| 32 | Agrandissement terminé | 21 448 € |
| 35 | Board LED | 16 904 € |
| 39 | Sauna | 25 977 € |
| 41 | 100 abonnés | 33 364 € |
| 57 | 2e agrandissement (+10 m) | 16 089 € |
| 71 | 4e pan (dalle 10°, 2e agrandissement) | 59 329 € |
| 71 | Salle de yoga | 55 829 € |
| 71 | 2e agrandissement terminé | 55 829 € |
| 71 | Toutes les annexes | 55 829 € |
| 72 | 30 blocs ouverts | 58 059 € |
| 87 | 250 abonnés | 130 639 € |

| Semaine | Trésorerie | Entrées / sem. | Abonnés | Blocs ouverts | Âge moyen des blocs |
|---|---|---|---|---|---|
| 1 | 42 110 € | 844 | 16 | 17 | 0.7 sem. |
| 2 | 59 656 € | 958 | 29 | 15 | 1.7 sem. |
| 3 | 16 218 € | 929 | 50 | 15 | 2.7 sem. |
| 4 | 34 348 € | 1018 | 63 | 15 | 3.7 sem. |
| 5 | 27 310 € | 965 | 73 | 25 | 1.8 sem. |
| 6 | 33 364 € | 1328 | 101 | 26 | 1.2 sem. |
| 7 | 55 329 € | 1373 | 115 | 26 | 2.2 sem. |
| 8 | 77 821 € | 1387 | 126 | 26 | 3.2 sem. |
| 9 | 36 261 € | 1539 | 157 | 25 | 2.8 sem. |
| 10 | 63 241 € | 1576 | 173 | 26 | 2.5 sem. |
| 11 | 80 424 € | 1766 | 206 | 35 | 1.5 sem. |
| 12 | 113 225 € | 1874 | 238 | 34 | 2.5 sem. |
| 13 | 143 382 € | 1821 | 266 | 35 | 2.4 sem. |
| 14 | 176 545 € | 1957 | 290 | 36 | 2.5 sem. |
| 15 | 209 399 € | 1945 | 314 | 34 | 2.4 sem. |
| 16 | 241 071 € | 1967 | 337 | 36 | 2.2 sem. |
| 17 | 278 031 € | 2152 | 375 | 35 | 2.3 sem. |
