# Rythme de progression (joueur automatique, difficulté normale, 120 jours)

1 jour de jeu = 1 jour réel à ×1. Le joueur garde une réserve de trésorerie (≈ 3 semaines de charges) avant chaque dépense, remplit ses pans, répare les prises, lave, embauche un ouvreur et renouvelle un secteur par semaine.

Régénérer : `npx vitest run tests/progression.test.ts` (PROGRESSION_DAYS=200 pour aller plus loin).

| Jour | Étape | Trésorerie |
|---|---|---|
| 0 | Salle ouverte (accueil, 1 pan) | 101 955 € |
| 1 | 2e pan (dévers 30°, 8 m) | 86 201 € |
| 1 | Coin repos | 85 841 € |
| 1 | Vestiaires | 83 636 € |
| 1 | Café | 73 713 € |
| 1 | Boutique | 71 313 € |
| 1 | Crossfit / muscu | 64 473 € |
| 1 | Espace kids | 60 798 € |
| 7 | 1er ouvreur embauché | 71 889 € |
| 10 | Agrandissement (+10 m) | 17 001 € |
| 22 | 3e pan (grotte, après agrandissement) | 18 238 € |
| 22 | Agrandissement terminé | 18 238 € |
| 27 | Board LED | 15 018 € |
| 34 | Sauna | 23 989 € |
| 59 | 2e agrandissement (+10 m) | 15 182 € |
| 60 | 100 abonnés | 17 744 € |
| 73 | 4e pan (dalle 10°, 2e agrandissement) | 36 834 € |
| 73 | Salle de yoga | 33 334 € |
| 73 | 2e agrandissement terminé | 33 334 € |
| 73 | Toutes les annexes | 33 334 € |
| 74 | 30 blocs ouverts | 34 671 € |

| Semaine | Trésorerie | Entrées / sem. | Abonnés | Blocs ouverts | Âge moyen des blocs |
|---|---|---|---|---|---|
| 1 | 69 879 € | 701 | 10 | 18 | 0.7 sem. |
| 2 | 22 927 € | 721 | 25 | 18 | 1.7 sem. |
| 3 | 34 617 € | 795 | 31 | 18 | 2.7 sem. |
| 4 | 15 018 € | 871 | 44 | 25 | 2.7 sem. |
| 5 | 23 989 € | 946 | 60 | 26 | 2.3 sem. |
| 6 | 40 703 € | 959 | 74 | 26 | 1.6 sem. |
| 7 | 61 436 € | 1104 | 85 | 26 | 2.6 sem. |
| 8 | 77 485 € | 1073 | 93 | 28 | 2.3 sem. |
| 9 | 22 453 € | 1044 | 105 | 26 | 2.2 sem. |
| 10 | 38 834 € | 1105 | 124 | 26 | 1.8 sem. |
| 11 | 39 734 € | 1236 | 146 | 36 | 2.1 sem. |
| 12 | 59 717 € | 1352 | 165 | 35 | 2.0 sem. |
| 13 | 81 932 € | 1388 | 178 | 37 | 2.1 sem. |
| 14 | 104 434 € | 1349 | 192 | 35 | 2.2 sem. |
| 15 | 125 551 € | 1409 | 208 | 34 | 2.3 sem. |
| 16 | 148 119 € | 1461 | 219 | 34 | 2.2 sem. |
| 17 | 169 493 € | 1444 | 229 | 34 | 2.2 sem. |
