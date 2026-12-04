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
| 7 | 1er ouvreur embauché | 73 495 € |
| 8 | Agrandissement (+10 m) | 15 622 € |
| 20 | 3e pan (grotte, après agrandissement) | 17 748 € |
| 20 | Agrandissement terminé | 17 748 € |
| 27 | Board LED | 16 983 € |
| 34 | Sauna | 24 844 € |
| 49 | 100 abonnés | 58 351 € |
| 60 | 2e agrandissement (+10 m) | 16 429 € |
| 74 | 4e pan (dalle 10°, 2e agrandissement) | 42 842 € |
| 74 | Salle de yoga | 39 342 € |
| 74 | 2e agrandissement terminé | 39 342 € |
| 74 | Toutes les annexes | 39 342 € |
| 75 | 30 blocs ouverts | 40 717 € |

| Semaine | Trésorerie | Entrées / sem. | Abonnés | Blocs ouverts | Âge moyen des blocs |
|---|---|---|---|---|---|
| 1 | 71 162 € | 713 | 14 | 18 | 0.7 sem. |
| 2 | 25 316 € | 762 | 26 | 18 | 1.7 sem. |
| 3 | 17 748 € | 746 | 35 | 16 | 2.7 sem. |
| 4 | 16 983 € | 846 | 49 | 24 | 2.8 sem. |
| 5 | 24 844 € | 934 | 61 | 28 | 2.3 sem. |
| 6 | 39 210 € | 977 | 81 | 28 | 1.8 sem. |
| 7 | 56 115 € | 1081 | 99 | 28 | 2.8 sem. |
| 8 | 73 575 € | 1114 | 111 | 28 | 2.5 sem. |
| 9 | 22 422 € | 1173 | 122 | 27 | 2.1 sem. |
| 10 | 43 885 € | 1140 | 137 | 25 | 1.8 sem. |
| 11 | 43 810 € | 1165 | 148 | 33 | 2.2 sem. |
| 12 | 65 036 € | 1325 | 177 | 32 | 2.2 sem. |
| 13 | 86 638 € | 1275 | 190 | 31 | 2.1 sem. |
| 14 | 106 703 € | 1286 | 205 | 32 | 2.1 sem. |
| 15 | 126 532 € | 1292 | 219 | 32 | 2.2 sem. |
| 16 | 147 262 € | 1378 | 227 | 35 | 2.2 sem. |
| 17 | 169 364 € | 1406 | 245 | 36 | 2.3 sem. |
