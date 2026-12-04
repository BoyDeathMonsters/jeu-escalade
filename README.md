# Boulders Tycoon — jeu de gestion de salle d'escalade

<img src="public/icon.svg" width="96" alt="Logo Boulders Tycoon">

Tycoon réaliste de salle de bloc en 3D low-poly. Plan : [PLAN.md](PLAN.md) · Game design : [docs/GDD.md](docs/GDD.md) · MVP : [docs/MVP.md](docs/MVP.md)

## Commandes
| Commande | Effet |
|---|---|
| `npm run dev` | Lance le jeu sur http://localhost:5173 |
| `npm test` | Tests de la simulation (Vitest) |
| `npm run lint` | ESLint |
| `npm run typecheck` | Vérification TypeScript |
| `npm run build` | Build de production dans `dist/` |

## Organisation
```
src/sim     simulation pure (aucune dépendance au rendu) : état, horloge, RNG, commandes, événements
src/save    sauvegarde JSON versionnée + migrations
src/render  scène Three.js, caméra iso
src/ui      interface Preact (HUD)
src/data    réglages et contenu en JSON (balance.json…)
tests       tests Vitest
docs        game design, MVP, planches de direction artistique
```

Règle d'or : l'UI n'écrit jamais dans l'état. Elle envoie une **commande** (`game.dispatch(...)`) et écoute les **événements** (`game.bus.on(...)`).

## Temps
- ×1 = temps réel. Le jeu continue à ×1 même fermé : au retour, le temps écoulé est rattrapé.
- Les accélérations (×3, ×10 ou un multiple au choix de ×1 à ×1000 dans le champ « × … ») ne s'appliquent que pendant que tu joues. Sauvegarde automatique toutes les 30 s et en quittant.
- Au retour, la fenêtre « Pendant ton absence » résume clients, recettes, blocs enchaînés et avis.
- Un seul onglet joue à la fois : un 2ᵉ onglet propose « Jouer ici ».

## Contrôles
- Espace : pause · 1 / 2 / 3 : vitesse ×1 / ×3 / ×10 · champ « × … » : tape un multiple (ex. 56) puis Entrée
- Clic gauche glissé : déplacer la vue (en mode Sélection ; un clic simple sélectionne) · Molette enfoncée glissée (ou clic droit) : tourner · Molette : zoom
- ZQSD / WASD / flèches : déplacer · A / E : pivoter de 45°
- Personnel : bouton 👷 (équipe, recrutement, chantiers d'ouverture, lavage) · Messages : 🔔
- Agenda 📅 (compétitions, cours, groupes, imprévus) · Progression ⭐ (carrière, pros, packs) · Paramètres ⚙️ (salle, son, qualité, taille de l'interface, aide daltonisme, langue FR/EN, tutoriel)
- Nouvelle partie : mode carrière (5 paliers, déblocages) ou libre (tout débloqué, budget au choix) · `npm run balance` : équilibrage sur 52 semaines (docs/equilibrage.md)
- Compta : bouton 💶 en bas à droite (bilan par poste, graphiques, tarifs, abonnés, banque)
- Construction : bouton 🏗️ en bas à droite (menu déroulant : pan, accueil, vestiaires, coin repos, brosses, démolir, annexes) · « Agrandir… » dans ⚙️ Paramètres (la salle, les commandes)
- Ajouter une annexe : un fichier JSON dans src/data/annexes/ (voir cafe.json), mobilier pris dans la bibliothèque PREFABS de src/sim/furniture.ts · M pan · B brosses · R tourner le pan · X démolir · Suppr démolir la sélection · Échap annuler l'outil (retour à la sélection)
- Clic gauche : utiliser l'outil (poser un pan, tracer une zone en glissant, sélectionner)
