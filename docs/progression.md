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
| 7 | 1er ouvreur embauché | 70 436 € |
| 12 | Agrandissement (+10 m) | 16 313 € |
| 24 | Agrandissement terminé | 31 880 € |
| 27 | 3e pan (grotte, après agrandissement) | 15 397 € |
| 34 | Board LED | 15 684 € |
| 41 | Sauna | 23 212 € |
| 56 | 100 abonnés | 54 498 € |
| 74 | 2e agrandissement (+10 m) | 15 773 € |
| 88 | 4e pan (dalle 10°, 2e agrandissement) | 31 759 € |
| 88 | Salle de yoga | 28 259 € |
| 88 | 2e agrandissement terminé | 28 259 € |
| 88 | Toutes les annexes | 28 259 € |
| 89 | 30 blocs ouverts | 29 130 € |

| Semaine | Trésorerie | Entrées / sem. | Abonnés | Blocs ouverts | Âge moyen des blocs |
|---|---|---|---|---|---|
| 1 | 68 930 € | 691 | 21 | 19 | 0.7 sem. |
| 2 | 18 094 € | 711 | 29 | 19 | 1.7 sem. |
| 3 | 26 390 € | 809 | 37 | 18 | 2.7 sem. |
| 4 | 15 397 € | 766 | 46 | 17 | 3.7 sem. |
| 5 | 15 684 € | 964 | 66 | 27 | 2.1 sem. |
| 6 | 23 212 € | 1012 | 78 | 28 | 1.4 sem. |
| 7 | 37 708 € | 1002 | 88 | 28 | 2.4 sem. |
| 8 | 52 000 € | 1069 | 99 | 28 | 3.4 sem. |
| 9 | 64 288 € | 1025 | 107 | 29 | 3.0 sem. |
| 10 | 78 244 € | 1096 | 114 | 29 | 2.5 sem. |
| 11 | 17 371 € | 1024 | 123 | 29 | 1.8 sem. |
| 12 | 33 902 € | 1217 | 142 | 29 | 2.8 sem. |
| 13 | 31 908 € | 1244 | 161 | 35 | 2.0 sem. |
| 14 | 51 192 € | 1350 | 184 | 34 | 2.0 sem. |
| 15 | 67 023 € | 1277 | 194 | 34 | 1.9 sem. |
| 16 | 86 220 € | 1447 | 210 | 34 | 2.9 sem. |
| 17 | 106 228 € | 1347 | 232 | 33 | 2.7 sem. |
