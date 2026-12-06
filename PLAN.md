# Jeu de gestion de salle d'escalade — Plan d'actions

> Document vivant : on le modifie ensemble au fil du projet.
> Nom du jeu : **« Boulders Tycoon »**.
> Dernière mise à jour : 2026-12-04

---

## 1. Analyse de l'existant

### Jeux proches (décembre 2026)
| Jeu | Genre | Ce qui est intéressant | Ce qui manque / notre angle |
|---|---|---|---|
| **Climbing Gym Simulator** (KindByte, Steam, pas encore sorti, playtest privé) | Gestion en vue à la 1re personne | Placer les prises librement sur n'importe quel mur, regrouper les prises en blocs avec un nom, une couleur et une cotation | Vue FPS centrée sur le geste ; peu de « tycoon » macro (compta, personnel, compétitions) |
| **Climbing Gym Manager** (dev solo, Steam, sortie prévue décembre 2026) | Gestion « cozy » | Mode histoire qui part d'une petite salle d'entraînement + mode libre | Ton cozy, réalisme limité |
| Jeux de grimpe physique (New Heights, Climbing Simplified…) | Simulation de grimpe ou puzzle | Le mouvement de grimpe, la lecture des prises | Pas de gestion |
| Tycoons classiques (Two Point, Planet Coaster, The Sims) | Gestion / simulation de vie | Agents avec des besoins, une boucle économique lisible, des bonshommes expressifs | Pas d'escalade |

**Conclusion :** le créneau « tycoon réaliste d'escalade » est encore presque vide. Les deux concurrents ne sont pas sortis. Notre différence :
1. **Réalisme métier** : rotation hebdomadaire des secteurs, usure et lavage des prises, cotation contestée par les clients, normes de hauteur et de tapis, pics de fréquentation de 18 h à 21 h.
2. **Éditeur de mur riche** : profils (dalle, vertical, dévers, toit, arête, dièdre), prises détaillées par type, volumes.
3. **Macro-gestion** : personnel, compétitions, annexes (café, crossfit…), extensions.
4. **Style simple et lisible** : petits bonshommes low-poly façon Sims, avec des bulles d'humeur.

### Ce qui est faisable (solo ou petite équipe avec mon aide)
- ✅ Simulation d'agents (clients) avec des besoins et des choix : classique, bien maîtrisé.
- ✅ Éditeur de mur en vue de face 2D (comme un ouvreur devant son pan) : simple à coder et très lisible.
- ✅ Vue de la salle en 3D low-poly avec une caméra isométrique (Three.js), avec des bonshommes simples et des animations basiques (marcher, grimper, chuter, s'asseoir).
- ⚠️ Grimpe animée de façon réaliste (cinématique inverse prise par prise) : possible, mais coûteux. On commence avec une animation « symbolique » (le bonhomme monte le long du tracé), puis on améliore.
- ⚠️ Cotation automatique d'un bloc à partir des prises : on fait d'abord une **heuristique** (distances, type de prise, angle du mur), qu'on raffinera plus tard.
- ❌ À éviter : les noms de marques réelles (prises, boards LED) et toute ressemblance avec un jeu existant.

---

## 2. Architecture proposée

### Choix technique (recommandé)
**TypeScript + Vite + Three.js (rendu) + interface HTML/CSS (Preact) + Vitest (tests)**, empaqueté plus tard en application de bureau avec **Tauri**.

Pourquoi :
- Node est déjà installé. Je peux lancer, tester et **voir** le jeu directement dans le navigateur intégré. Chaque critère d'acceptation est donc vérifiable.
- La simulation est du TypeScript pur, testable sans affichage.
- L'interface de gestion (menus, compta, catalogues) est bien plus rapide à faire en HTML/CSS que dans un moteur.

✅ **Choix validé le 2026-12-02.**

### Découpage en couches
```
┌───────────────────────────────────────────────┐
│ UI (Preact) : HUD, menus, compta, catalogues   │
├───────────────────────────────────────────────┤
│ Rendu (Three.js)    │ Éditeur de mur (2D face) │
│ salle iso 3D, persos│ Canvas/SVG, placement    │
├───────────────────────────────────────────────┤
│ Couche jeu : commandes joueur → simulation     │
│ (BuildWall, PlaceHold, SetPrice, Hire…)        │
├───────────────────────────────────────────────┤
│ SIMULATION (TS pur, déterministe, testable)    │
│ Horloge · Économie · Clients · Ouverture ·     │
│ Usure · Personnel · Événements · Réputation    │
├───────────────────────────────────────────────┤
│ Données (JSON) : prises, murs, annexes,        │
│ profils clients, équilibrage                   │
├───────────────────────────────────────────────┤
│ Sauvegarde (JSON versionné) · RNG à graine     │
└───────────────────────────────────────────────┘
```

**Principes :**
- **La simulation ne connaît pas le rendu.** Le rendu lit l'état, l'UI envoie des commandes. → On peut tester la simulation seule.
- **Temps discret** : 1 tick = 1 minute de jeu. La salle est ouverte, par exemple, de 10 h à 23 h. On peut accélérer (×1, ×3, ×10, ou un multiple libre jusqu'à ×1000) ou passer la journée.
- **Hasard reproductible** (générateur à graine) : un test donne toujours le même résultat.
- **Contenu dans des fichiers de données** : ajouter une prise ou une annexe ne demande pas de code.
- **Bus d'événements** (`client:arrive`, `bloc:enchaîné`, `prise:tournée`…) pour l'UI, les sons et les statistiques.
- **Le temps d'absence compte pour tout.** Fréquentation, recettes, abonnés, usure, loyer, salaires : tout évolue aussi quand le joueur n'est pas là. Le calcul est fait **au retour**, avec une version agrégée et rapide de chaque système (`simulateAbsence`, tâche 4.9), puis affiché dans le rapport « Pendant ton absence » (tâche 4.10).

### Arborescence cible
```
/src
  /sim        horloge, rng, état, systèmes (economy, clients, setting, wear, staff, events)
  /data       holds.json, walls.json, upgrades.json, archetypes.json, balance.json
  /render     scène 3D, caméra, personnages, murs
  /editor     éditeur de pan (vue de face)
  /ui         composants Preact
  /save       sérialisation et migrations
/tests        tests Vitest (simulation + données)
```

### Modèle de données (première version)
- **Salle** : surface au sol (grille de 1 m²), hauteur sous plafond, loyer, zones (bloc, voie, accueil, café…).
- **Mur / pan** : largeur, hauteur, profil (angle par segment : dalle −10°, vertical 0°, dévers 15° à 45°, toit 90°), surface grimpable en m², grille d'inserts, tapis.
- **Prise** : type, taille, positivité (prise franche ou fuyante), préhension (1 à 4 doigts, main entière, pince), couleur, matière, prix, usure, état (propre, gommée), modèle 2D ou 3D.
- **Bloc / voie** : liste de prises (main, pied, départ, top), couleur, cotation affichée, cotation « ressentie » (le consensus des clients), date d'ouverture, ouvreur, popularité.
- **Client** : niveau (Fontainebleau pour le bloc, cotation française pour la voie), profil, budget, type d'abonnement, motivation, fatigue, humeur, préférences de style, historique.
- **Employé** : rôle (accueil, ouvreur, entraîneur, entretien, barista), compétence, vitesse, salaire, moral.

---

## 3. Références métier pour le réalisme

> Ordres de grandeur pour la France, **à vérifier et calibrer** pendant l'équilibrage.

| Élément | Ordre de grandeur |
|---|---|
| Entrée bloc adulte | 13 à 16 € |
| Abonnement mensuel | 50 à 65 € · annuel ≈ 500 à 600 € · carnet de 10 entrées ≈ 120 € |
| Location de chaussons | 3 à 4 € |
| Construction du mur (structure, panneaux, inserts) | ≈ 400 à 700 € par m² grimpable |
| Tapis de réception | ≈ 150 à 250 € par m² |
| Prise de pied | 3 à 8 € |
| Prise de main moyenne | 15 à 40 € |
| Grosse prise | 60 à 150 € |
| Macro | 150 à 400 € |
| Volume | 200 à 1 500 € |
| Ouvreur salarié | ≈ 2 000 à 2 500 € brut par mois |
| Ouvreur indépendant | 250 à 400 € par jour (≈ 8 à 15 blocs par jour) |
| Loyer d'entrepôt | 8 à 15 € par m² et par mois (selon la ville) |
| Rotation | chaque bloc reste 4 à 8 semaines ; on change 1 secteur par semaine |
| Hauteur de bloc | ≤ 4,5 m (norme EN 12572-2), tapis obligatoire sous toute la zone |
| Fréquentation | pics en semaine de 18 h à 21 h et le week-end ; creux en journée et l'été |
| Répartition des niveaux | la majorité des clients grimpe entre 4 et 6A ; peu dépassent 7A |

**Types de prises à modéliser :** bac (jug), réglette (crimp), pince (pinch), plat (sloper), bi-doigt / mono (pocket), inversée (undercling), latérale (side-pull), arquée, macro, volume, prise de pied (chip), prise « dual-tex ».

---

## 4. Plan par phases

Format de chaque sous-tâche : **Tâche → Critère d'acceptation (test ou vérification).**
Une phase est terminée quand **tous** ses critères sont validés.

### Phase 0 — Cadrage ✅ terminée le 2026-12-02
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 0.1 | Valider ce plan et le choix technique | ✅ Fait : les décisions sont notées dans la section 5 |
| 0.2 | Écrire un mini GDD (boucle de jeu, progression sans fin, paliers de la carrière, règles du mode libre, faillite en mode difficile) | Le document fait au plus 2 pages et tu l'as validé · ✅ Validé : [docs/GDD.md](docs/GDD.md) |
| 0.3 | Définir le périmètre du MVP | La liste « dans le MVP / hors MVP » est validée · ✅ Validé : [docs/MVP.md](docs/MVP.md) |
| 0.4 | Esquisser la direction artistique (bonhomme, prises, palette) | 3 croquis ou moodboards validés · ✅ Validé : 4 planches 3D dans [docs/direction-artistique.html](docs/direction-artistique.html) |

### Phase 1 — Fondations techniques ✅ validée le 2026-12-02
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 1.1 | Initialiser le projet (Vite, TS, Three.js, Preact, Vitest, ESLint) | `npm run dev` affiche une page ; `npm test` passe · ✅ dev, test, lint, typecheck et build OK |
| 1.2 | Horloge de jeu : **×1 = temps réel**, journée de 24 h (ouverture de 10 h à 23 h), semaines, ×3 et ×10, pause | Test : à ×1, 1 h réelle = 60 min de jeu ; à ×10, 1 h réelle = 10 h de jeu ; la pause bloque le temps · ✅ `tests/clock.test.ts` (10 tests) |
| 1.7 | **Jeu persistant** : la salle continue à ×1 quand le jeu est fermé, l'onglet caché ou le PC en veille. Les vitesses ×3 et ×10 ne servent qu'en présence du joueur | Test : jeu fermé 3 h = exactement 3 h de jeu au retour, même si on l'avait laissé en ×10 ou en pause · ✅ `tests/save.test.ts` + vérifié dans le navigateur (message « Pendant ton absence… ») |
| 1.8 | Bouton « Passer à l'ouverture » quand la salle est fermée | Test : de 23:30 on arrive au lendemain 10:00, avec tous les événements de la nuit ; refusé pendant l'ouverture · ✅ `tests/clock.test.ts` |
| 1.3 | RNG à graine | Test : la même graine donne la même suite de 1 000 tirages · ✅ `tests/rng.test.ts` (6 tests) |
| 1.4 | État de jeu, commandes et bus d'événements | Test : une commande modifie l'état et émet l'événement attendu · ✅ `tests/commands.test.ts` (6 tests) |
| 1.5 | Sauvegarde et chargement (JSON versionné et horodaté, sauvegarde auto toutes les 30 s et en quittant) | Test : sauvegarder puis recharger donne un état identique (deep-equal) · ✅ `tests/save.test.ts` (8 tests : reprise identique, migration v1 → v2, absence) |
| 1.6 | Scène 3D vide avec caméra iso (zoom, pan, rotation) | Vérif visuelle : sol quadrillé, caméra fluide, 60 fps · ✅ vérifié dans le navigateur, 95 à 120 fps |

### Phase 2 — Construire la salle ✅ validée le 2026-12-02
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 2.1 | Bâtiment de départ (surface, hauteur, loyer) | Le jeu démarre avec un local et un budget de départ affichés · ✅ hangar de 250 m², 4,5 m, loyer 1 800 €/mois affiché ; test |
| 2.2 | Placer des pans de mur sur la grille | On pose, tourne et supprime un pan ; collisions refusées · ✅ outil Pan (fantôme vert/rouge, R pour tourner), Démolir (30 % remboursés) ; tests de collisions (pans, tapis, zones, bâtiment, entrée) |
| 2.3 | Profils de mur (dalle, vertical, dévers, toit) et segments multiples | Un pan « vertical puis dévers à 30° » s'affiche correctement en 3D · ✅ vérifié dans le navigateur ; 6 profils prédéfinis + éditeur de 1 à 3 segments |
| 2.4 | Coût de construction selon la surface grimpable | Test : un pan de 4 × 4 m vertical coûte 16 m² × prix/m² · ✅ 16 m² × 500 € = 8 000 € (+ tapis 200 €/m²) |
| 2.5 | Tapis obligatoires et contrôle de sécurité | Un mur sans tapis est marqué « non conforme » et reste fermé au public · ✅ étiquette ⚠, zone de réception en rouge, `isWallOpenToPublic` ; hauteur max 4,5 m |
| 2.6 | Zones (accueil, vestiaires, coin repos) et circulation (chaque pan et l'accueil doivent être accessibles depuis l'entrée) | Ouverture impossible sans accueil ; zones visibles en surcouche · ✅ zones meublées et colorées ; statut « Prête à ouvrir » ou raisons ; test du mur qui coupe la salle |
| 2.7 | Murs du bâtiment masqués côté caméra (« cutaway ») | Quelle que soit la rotation, aucun mur du bâtiment ne cache l'intérieur de la salle · ✅ les murs côté caméra passent en version basse |

### Phase 3 — Prises et ouverture *(cœur du jeu)* ✅ validée le 2026-12-02
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 3.1 | Catalogue de prises en JSON (≥ 30 prises, 10 types, prix réalistes) | Test : schéma JSON valide pour chaque entrée · ✅ 32 modèles, 10 types, 6 packs, pack de départ de 80 prises ; tests de schéma et de prix |
| 3.2 | Rendu détaillé des prises (formes distinctes par type) | Vérif visuelle : on reconnaît un bac, une réglette, une pince et un plat sans légende · ✅ vérifié en jeu (zoom jusqu'à ×10, prises grossies de 30 % en 3D pour la lisibilité) |
| 3.3 | Achat de lots (packs) et stock | Acheter débite l'argent et ajoute au stock ; impossible sans fonds · ✅ boutique (packs et unité, par couleur) ; tests |
| 3.4 | Éditeur de pan en vue de face : placer, tourner, retirer une prise sur la grille d'inserts | On place 15 prises en moins de 2 min ; chaque prise s'accroche à un insert · ✅ 9 prises posées en 19 s dans le navigateur ; 1 clic = 1 prise, accrochée à l'insert le plus proche |
| 3.5 | Créer un bloc : choisir la couleur (le niveau visé), marquer départ et top, indiquer les prises de main et de pied | Un bloc enregistré apparaît dans la liste et sur le mur en 3D, avec des prises de sa couleur · ✅ rôles départ / main / pied / top, scotch blanc au départ et au top ; tests |
| 3.6 | Cotation : estimation automatique en Fontainebleau (heuristique), convertie en couleur ; comparaison avec la couleur choisie par l'ouvreur | Test : un bloc de bacs sur mur vertical est estimé jaune ou vert ; un bloc de réglettes en dévers à 30° est estimé noir ou violet ; l'éditeur avertit si la couleur choisie ne correspond pas à l'estimation · ✅ tests + estimation en direct dans l'éditeur |
| 3.8 | Échelle de couleurs configurable (tableau de la section 5 par défaut) | Test : modifier une tranche reclasse les blocs existants ; la sauvegarde conserve l'échelle · ✅ tests + réglage dans l'éditeur |
| 3.7 | Validations (prises trop proches, top inatteignable, chute dangereuse) | L'éditeur signale chaque cas avec un message clair · ✅ prise trop proche, insert occupé, hors du pan, top inatteignable, départ trop haut, jeté dangereux, pas de pied ; tests |
| 3.9 | Éditeur de pan en 3D (vrais angles : dévers, toit), vue à plat en option | ✅ pose, rôles, rotation et retrait directement sur le pan en 3D ; caméra orientable |

### Phase 4 — Clients ✅ validée le 2026-12-02
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 4.1 | Profils (débutant, habitué, fort grimpeur, famille, groupe, compétiteur) | Test : 1 000 clients générés suivent la répartition de niveaux attendue (±5 %) · ✅ 4 profils du MVP (découverte, débutant, habitué, fort) ; famille, groupe et compétiteur arrivent avec les événements (phase 8) |
| 4.2 | Arrivées selon l'heure et le jour | Graphique de fréquentation sur 1 semaine avec pics de 18 h à 21 h et le week-end · ✅ test sur 7 jours + carte de chaleur heure × jour dans 📊 Stats |
| 4.3 | Déplacements dans la salle (pathfinding) | Les bonshommes contournent les murs et ne se superposent pas (vérif visuelle) · ✅ A* sur la grille de 0,5 m, places réparties le long du pan, écartement à l'affichage |
| 4.4 | Choix d'un bloc (niveau, nouveauté, attente, style préféré) | Test : un débutant ne choisit jamais un 7A ; un bloc récent est plus choisi qu'un vieux · ✅ tests (+ blocs déjà enchaînés et files d'attente) |
| 4.5 | Tentative : chance de réussite selon l'écart de niveau, la fatigue et la cotation « réelle » | Test statistique : client 6A sur bloc 6A ≈ 50 % (±10 %) · ✅ chaque bloc a une difficulté réelle cachée (estimation ± erreur de l'ouvreur) |
| 4.6 | Humeur et satisfaction (variété, affluence, propreté, réussite) | Une salle sans bloc de son niveau fait baisser l'humeur ; une bulle d'humeur s'affiche · ✅ test + bulles et phrases au-dessus des têtes (propreté : phase 6) |
| 4.7 | Animation simple du bonhomme : marcher, grimper le long du tracé, chuter, se reposer | Vérif visuelle sur un bloc complet · ✅ vérifié dans le navigateur |
| 4.8 | Retour sur la cotation (« trop dur pour un vert ! ») | Si la cotation ressentie sort de la tranche de la couleur affichée, avis négatifs et baisse de réputation · ✅ tests (salle mal cotée : 3× plus de plaintes, réputation plus basse) |
| 4.9 | Simulation rapide de l'absence : on ne simule pas chaque client minute par minute, mais des résultats agrégés | Rattraper 7 jours d'absence en moins de 2 s ; les recettes et la fréquentation restent proches (±10 %) de la simulation détaillée · ✅ test (calcul agrégé au-delà de 30 min d'absence) |
| 4.10 | Rapport « Pendant ton absence » (clients, recettes, incidents, avis) | S'affiche au retour avec des chiffres cohérents avec la compta · ✅ test + fenêtre « Pendant ton absence » |
| 4.11 | Un seul onglet joue à la fois (la sauvegarde n'est jamais écrasée par un 2ᵉ onglet) | ✅ test ; écran « Le jeu est ouvert dans un autre onglet » avec « Jouer ici » |
| 4.12 | Changer la cotation affichée d'un bloc (étiquette) sans le rouvrir ; fréquentation attendue affichée | ✅ test (plus de plaintes après recotation) ; bouton « 🏷️ coter » dans la fiche du pan et dans l'éditeur |
| 4.13 | Retours de test : grimpe qui suit la pente (dévers, toit) sans traverser le pan ; pauses par terre / coin repos / petit tour (jamais assis sur les tapis) ; attente au bord des tapis ; passages aux vestiaires ; essais rapides (≈ 20 s) avec sous-pas de 5 s ; pot de trépieds à l'accueil ; brosses à long manche posées par le joueur ; joues des pans à l'intérieur de leur largeur | ✅ tests (sous-pas déterministes, essais < 1 min, pas de pause sur les tapis, brosses) + banc d'essai dev/pose.html (distance mains/pieds/tête à la face) |
| 4.14 | Mobilier calculé selon l'emplacement (partagé rendu/simulation) : coin repos collé aux tapis = banc à casiers à chaussons, contre un mur = banc + plante, au milieu = îlot ; on s'assoit sur les vraies places ; les meubles se contournent (casiers, comptoir…) ; collisions à l'affichage avec les gens assis et les meubles ; accueil détaillé (clavier, souris, chaise, terminal, kakémono des couleurs), pot de trépieds ouvert ; menu Construire déroulant en bas à droite | ✅ tests (agencement, personne dans un meuble, places assises uniques) + vérif visuelle |

### Phase 5 — Économie ✅ validée le 2026-12-04
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 5.1 | Tarifs modifiables (entrée, carnet, abonnements, location de chaussons) | Changer un tarif modifie les revenus et l'affluence (élasticité testée) · ✅ test (entrée à 20 € : 50–80 % des visiteurs à l'unité, plus de recette par visite) ; onglet Tarifs de 💶 Compta |
| 5.2 | Abonnés : inscription, renouvellement, résiliation selon la satisfaction | Test : une satisfaction basse pendant 4 semaines fait monter les résiliations · ✅ tests (×3 de résiliations à 30 % de satisfaction) ; carnets de 10 ; onglet Abonnés |
| 5.3 | Charges fixes et variables (loyer, énergie, assurance, salaires, entretien) | Le bilan hebdomadaire équilibre : recettes − dépenses = variation de trésorerie · ✅ test (grand livre par poste, au centime) ; + frais généraux |
| 5.4 | Écran compta (graphiques semaine et mois, détail par poste) | Tous les postes sont visibles et cohérents avec les tests · ✅ bilan par semaine, graphiques 28 jours / 12 semaines |
| 5.5 | Emprunt bancaire, découvert et faillite (selon la difficulté) | Test en mode difficile : 3 semaines sous le seuil de découvert = faillite. Test en mode normal : pas de faillite, mais un découvert pénalisant (intérêts, achats bloqués). Le jeu tournant en ton absence, une alerte prévient bien avant la faillite · ✅ tests ; alerte dans le HUD, la compta et le bilan d'absence (compte à rebours, prévision au rythme actuel) ; difficulté choisie à la nouvelle partie |
| 5.6 | Réputation et avis (étoiles), avec effet sur la fréquentation | Test : +1 étoile augmente les arrivées d'environ X % (valeur fixée à l'équilibrage) · ✅ X = 20 % (test sur 7 jours) |

> 🎯 **Jalon MVP** (fin de la phase 5, bloc uniquement) : je démarre avec un budget, je construis 2 pans, j'achète des prises, j'ouvre 10 blocs de couleurs différentes, les clients viennent, grimpent, paient, et je vois mon bilan. **On peut jouer 4 semaines de jeu sans bug bloquant.**

### Phase 6 — Cycle hebdomadaire et personnel ✅ validée le 2026-12-04
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 6.1 | Ancienneté des blocs et rotation obligatoire d'un secteur par semaine | Notification en début de semaine ; un secteur trop vieux fait baisser la satisfaction · ✅ test (blocs de 8 semaines : < 80 % des visiteurs, habitués déçus) ; message chaque lundi dans 🔔 Messages ; âge des blocs sur la fiche du pan |
| 6.2 | Démontage, lavage et remontage (le secteur est fermé pendant l'ouverture) | Le secteur est indisponible pendant la durée calculée ; les prises reviennent au stock « à laver » · ✅ test (durée = 1,5 min par prise et par personne ; le gérant démonte seul sans ouvreur) ; lavage prêt le lendemain à 8 h ; rubalise devant un pan fermé |
| 6.3 | Usure : prises gommées, tournées, cassées | Test : une prise très utilisée perd en adhérence ; une prise cassée génère un incident · ✅ tests (gommage → bloc plus dur ; prise cassée → incident, message, réparation) ; les brosses et l’entretien ralentissent l’usure |
| 6.4 | Recrutement (CV : compétence, style, vitesse, salaire) | Embaucher ajoute l'employé et son salaire aux charges · ✅ test ; CV chaque lundi ; l’accueil non couvert passe en intérim (plus cher) |
| 6.5 | Ouverture déléguée : l'ouvreur crée des blocs automatiquement selon un brief (niveaux, couleurs, style) | Un ouvreur compétent produit des blocs bien cotés ; un débutant fait plus d'erreurs de cotation · ✅ tests (erreurs de cotation : compétent < 20 %, débutant nettement plus ; chantier démontage → brief → réouverture) |
| 6.6 | Moral, fatigue et départ des employés | Test : des heures sup prolongées augmentent le risque de démission · ✅ test (4 semaines de rush : bien plus de démissions) |

### Phase 7 — Améliorations et extensions ✅ validée le 2026-12-04 (7.6 plus tard ; 7.7 repris en phase 11)
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 7.1 | Système générique d'annexe (coût, emprise, entretien, revenu, effet sur l'humeur) | Une nouvelle annexe s'ajoute avec un seul fichier JSON · ✅ test : chaque fichier de src/data/annexes/ donne une annexe constructible et meublée (bibliothèque d'objets) ; 7 annexes livrées |
| 7.2 | Café / bar | Revenus des consommations ; les clients y restent plus longtemps ; humeur en hausse · ✅ test (séjour plus long, recettes, humeur des clients passés au café) |
| 7.3 | Espace crossfit / musculation | Attire un nouveau profil de client ; abonnement « combo » possible · ✅ test (profil « sportif crossfit », abonnements combo ; tarif combo dans la compta) |
| 7.4 | Boutique (chaussons, magnésie), espace kids, board d'entraînement LED, yoga, sauna | Chacun a un effet mesurable dans les statistiques · ✅ test (visites et recettes par annexe ; kids → plus de découvertes, board → abonnés forts plus fidèles) ; section Annexes dans 📊 ; board LED en taille réelle (3,6 × 3,6 m, 20 à 50° réglés au boîtier, bloc lumineux tiré au hasard) |
| 7.5 | Extension du bâtiment (achat de cellule voisine, grands travaux) | Coût élevé, chantier de plusieurs semaines, surface ajoutée jouable · ✅ test (60 000 €, 12 jours de travaux, +10 m à l’est et loyer +900 €/mois ; un 2ᵉ agrandissement ensuite : 70 000 €, 14 jours) ; chantier visible derrière le mur |
| 7.6 | *(bien plus tard)* Murs de voie (cordes, hauteur 10 à 18 m, assurage, moniteurs, cotation française en interne) | Débloqués par une grosse extension ; exigences de sécurité spécifiques |
| 7.7 | ➡️ *repris en 11.2 à 11.5.* Étages : quand un niveau a reçu un certain nombre d'agrandissements (seuil réglable dans le JSON, 2 par défaut), on peut construire un étage au-dessus (gros chantier, coût et loyer en plus). L'étage a sa propre surface aménageable (annexes, pans de bloc si la hauteur le permet) et peut à son tour être agrandi ; on y monte par un escalier (puis un ascenseur) | Test : l'étage n'est proposé qu'après le seuil d'agrandissements ; une fois fini, on y construit et les clients y montent par l'escalier ; la vue permet de passer d'un niveau à l'autre |

### Phase 8 — Événements et animation ✅ validée le 2026-12-04
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 8.1 | Compétition locale : on la programme au moins 7 jours à l'avance (frais d'inscription, prix), les inscriptions montent chaque jour (réputation, blocs neufs « dédiés » ouverts la semaine d'avant, montant des prix) ; le jour J la salle est réservée aux compétiteurs de 10 h à 17 h, ils grimpent en 3D, puis classement, remise des prix et bilan | Une compétition du début à la fin, avec un bilan financier (inscriptions, prix, organisation) et de réputation (avis des compétiteurs, effet « bouche à oreille » les jours suivants) |
| 8.2 | Cours et stages : nouveau métier d'entraîneur ; un créneau = un jour et une heure par semaine, un pan réservé, un niveau, un prix ; les élèves s'inscrivent selon la demande et viennent grimper sur ce pan | Le créneau réserve un secteur (fermé au public pendant le cours) et rapporte des revenus (poste « Cours » en compta) |
| 8.3 | Anniversaires, groupes scolaires, entreprises : des demandes arrivent dans les messages, on accepte ou on refuse ; le groupe vient à l'heure prévue (heures creuses), paie un forfait et grimpe | Réservations aux heures creuses avec effet sur le remplissage (fréquentation par heure) |
| 8.4 | Événements aléatoires (une annonce dans les messages, deux ou trois choix) : panne de chauffage, contrôle sécurité, influenceur, canicule, fuite d'eau, journaliste, promo d'un fournisseur de prises, grève des transports, client blessé, club qui cherche un créneau… Ajout d'un événement = une entrée dans un fichier JSON | Au moins 10 événements, chacun avec un choix et une conséquence (argent, réputation, fréquentation ou humeur pendant quelques jours) ; sans réponse, le choix par défaut s'applique |

### Phase 9 — Progression et équilibrage ✅ validée le 2026-12-04
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 9.1 | Mode carrière (objectifs par paliers, puis jeu sans fin) + mode libre (budget et réglages au choix) | 5 paliers jouables avec objectifs clairs ; après le dernier palier, on continue à agrandir sans limite · ✅ test (src/data/career.json) ; mode libre avec budget au choix ; fenêtre ⭐ Progression |
| 9.2 | Déblocages (catalogues de prises, annexes, murs de voie) | L'arbre de déblocage est visible ; chaque palier débloque quelque chose · ✅ test ; 🔒 dans le menu de construction, l'agenda et l'agrandissement |
| 9.3 | Simulation automatique de 52 semaines (bot joueur) pour l'équilibrage | Script `npm run balance` : un joueur « moyen » est rentable vers la semaine 20 à 30 · ✅ script (docs/equilibrage.md) : rentable vers la **semaine 15** dans les 3 difficultés, plus tôt que la cible car on a accéléré le rythme exprès ; ≈ 1 M€ en fin d'année, à revoir (rien à acheter en fin de partie) |
| 9.4 | Niveaux de difficulté (budget, loyer, exigence des clients ; faillite possible uniquement en difficile) | 3 niveaux (détente, normal, difficile) avec des différences mesurées par le script 9.3 · ✅ budget, loyer (−15 % / +15 %), exigence des clients ; mesuré par le script |
| 9.5 | Grimpeurs pros résidents : des pros avec leurs vrais noms (liste dans un fichier JSON, facile à modifier) s'entraînent dans ta salle et apparaissent en 3D. Chacun a une rareté liée à son niveau réel (commun ≈ 7A, rare ≈ 7C, épique ≈ 8A+, légendaire ≈ 8C et plus) et un bonus différent : plus de clients, réputation, fidélité des abonnés, qualité d'ouverture, recettes des cours, attrait des compétitions… | Chaque pro a un effet mesurable dans les statistiques, plus fort selon sa rareté ; on choisit les pros actifs (nombre de places limité) ; fiche du pro avec son niveau et son bonus · ✅ test (30 pros, vrais noms pour rare et au-delà, espoirs locaux inventés pour les communs) ; ils viennent grimper vers 17 h, nom au-dessus de la tête |
| 9.6 | Ouverture de packs : un pack contient 1 à 3 pros tirés au sort selon des chances affichées par rareté, avec une animation d'ouverture (cartes qui se retournent, effet selon la rareté). Un doublon fait monter le pro de niveau (bonus plus fort) | Test : sur 10 000 ouvertures, les fréquences suivent les chances affichées (±2 %) ; l'animation se joue et se passe d'un clic · ✅ test 10 000 tirages ; animation de cartes qui se retournent |
| 9.7 | Obtenir des packs : niveau du gérant qui monte avec l'argent gagné (chiffre d'affaires cumulé) et donne des packs gratuits à chaque niveau, et/ou achat de packs avec l'argent du jeu (jamais d'argent réel) | Test : passer un niveau donne le pack prévu ; acheter un pack débite la trésorerie ; le choix entre les deux modes (ou les deux) se fera en jouant · ✅ les deux : niveau du gérant (pack à chaque niveau, premium tous les 5) et achat (1 500 € / 5 000 €) |

### Phase 10 — Finition 🔨 en cours
| # | Tâche | Critère d'acceptation |
|---|---|---|
| 10.1 | Tutoriel guidé : une carte d'étapes (accueil, pan avec tapis, prises, premier bloc, ouverture…) qui avance toute seule quand l'étape est faite, désactivable | Un nouveau joueur ouvre son premier bloc sans aide extérieure (test avec 2 personnes) · 🟡 fait : 6 étapes qui se valident seules, carte en haut à gauche, relançable dans ⚙️ ; reste le test avec 2 personnes (tes potes !) |
| 10.2 | Sons et musique, générés dans le navigateur (aucun fichier) : volumes réglables | Sons pour l'achat, la chute, l'enchaînement et l'ambiance de salle · ✅ caisse, achat, construction, chute, enchaînement, message, cartes de pros ; prises qui claquent (brouhaha retiré) ; musique au choix : musique du jeu, tes fichiers audio, radio (FIP, France Inter…) ou adresse de flux ; volumes dans ⚙️ |
| 10.3 | Optimisation (200 clients simultanés) | ≥ 50 fps avec 200 agents (mesure en jeu) · ✅ bonshommes fusionnés (~6 objets au lieu de ~14) : 200 clients = 13,7 ms par image, 65 fps mesurés en jeu (contre ~21 ms avant) |
| 10.4 | Paramètres (son, qualité graphique, taille de l'interface), langues (FR/EN), accessibilité | Toutes les chaînes passent par l'i18n ; daltonisme pris en compte pour les couleurs de blocs · 🟡 réglages enregistrés à part de la sauvegarde ; aide daltonisme (lettre de la couleur sous la prise de départ) ✅ ; anglais ✅ : tous les panneaux, messages, imprévus, avis, bulles et étiquettes 3D (la sauvegarde reste en français, traduite à l'affichage) |
| 10.5 | Diffusion : lien web (https) installable comme une appli (PWA), et/ou application de bureau (Tauri) — au choix du joueur | Un ami ouvre le lien ou installe l'appli et joue, hors ligne aussi ; sa partie reste chez lui · 🟡 appli installable et hors ligne (manifeste, icônes, service worker) ✅, publication automatique sur GitHub Pages à chaque push ✅ ; dépôt public, jeu en ligne sur https://boydeathmonsters.github.io/jeu-escalade/ ✅ ; reste : un ami teste le lien ; application de bureau (Tauri) seulement si quelqu'un la demande |
| 10.6 | Noms des pros maintenant que le jeu est public : vérifier qu'on peut utiliser les vrais noms, sinon les remplacer par des noms inventés (fichier JSON) ou les réserver à une version privée | Décision prise et appliquée au jeu en ligne |
| 10.7 | Plusieurs emplacements de sauvegarde, export et import d'une partie (fichier) | On garde 3 parties ; une partie exportée se recharge sur un autre PC ou navigateur |

### Phase 11 — Grandir sans fin et oublis du plan 🔨 en cours
> Relecture du plan, du GDD et du MVP le 2026-12-04 : ce qui était prévu mais pas encore fait. Le script d'équilibrage (9.3) montrait déjà ≈ 1 M€ en fin d'année « sans rien à acheter » : cette phase donne de quoi grandir.

| # | Tâche | Critère d'acceptation |
|---|---|---|
| 11.1 | Agrandissements en série : chaque niveau peut s'agrandir plusieurs fois (cellules voisines, coût et durée croissants, tout dans le JSON) | Test : après les 2 premiers agrandissements, d'autres sont proposés au rez-de-chaussée (jusqu'à la limite de la parcelle) ; coût et loyer augmentent à chaque fois |
| 11.2 | Étages (ex-7.7) : après 2 agrandissements d'un niveau (seuil dans le JSON), on construit un étage au-dessus (gros chantier, coût, loyer et charges en plus). L'étage couvre la partie d'origine et s'agrandit ensuite au-dessus des agrandissements du dessous ; il peut à son tour porter un étage | Test : l'étage n'est proposé qu'après le seuil ; chantier puis surface jouable ; un étage ne dépasse jamais le niveau du dessous |
| 11.3 | Escalier entre les niveaux : posé par le joueur (trémie dans le plancher), les clients et le personnel montent et descendent à pied | Test : un client va grimper sur un pan de l'étage en passant par l'escalier ; sans escalier, l'étage est inaccessible et l'ouverture le signale |
| 11.4 | Vue par niveau : un sélecteur d'étage (et des raccourcis) affiche le niveau choisi et ceux du dessous ; on voit les grimpeurs monter l'escalier | Vérif visuelle : on passe d'un niveau à l'autre, rien ne cache le niveau regardé |
| 11.5 | Construire sur un étage : zones, annexes, décor et pans de bloc (si la hauteur sous plafond le permet), mêmes outils qu'au rez-de-chaussée | On construit une annexe et un pan à l'étage et les clients s'en servent |
| 11.6 | Ascenseur (après l'escalier) : familles et enfants le prennent ; utile pour les gros étages | Test : avec un ascenseur, les familles montent à l'étage plus souvent |
| 11.7 | Volumes, macros et éléments de structure (arête, dièdre) — prévus au MVP pour les phases 6–7 mais jamais faits | Un volume se pose sur le pan, reçoit des prises et compte dans la cotation ; un pan peut avoir une arête ou un dièdre |
| 11.8 | Statistiques par bloc : popularité, taux de réussite, cotation ressentie, avis (prévu dans le GDD) | La fiche d'un bloc montre ces chiffres ; ils aident à choisir quoi démonter |
| 11.9 | Résumé de fin de journée (boucle « journée » du GDD) : entrées, recettes, avis, incidents | Un message chaque soir à la fermeture, cohérent avec la compta |
| 11.10 | Tarif heures creuses (GDD : lisser la fréquentation) | Test : une entrée moins chère avant 17 h déplace une partie des visites vers l'après-midi |
| 11.11 | Barista (rôle prévu dans le modèle de données) : le café tourne mieux avec un employé | Test : avec un barista, le café sert plus et rapporte plus |
| 11.12 | Mode libre : taille du bâtiment de départ au choix (prévu dans le GDD) | La nouvelle partie en mode libre propose 2 ou 3 tailles de hangar |

### Phase 12 — Retours des testeurs (2026-12-06) 🔨 en cours
> Tests par le joueur et ses amis : l'interface n'est pas assez intuitive, trop de texte, pas assez de « ce que ça change ». Priorité à ce qui rend le jeu agréable dès la première minute.

| # | Tâche | Critère d'acceptation |
|---|---|---|
| 12.1 | Construction : l'outil se referme tout seul après chaque pose (plus besoin de la croix), Maj maintenu pour poser plusieurs fois | Poser une zone, un pan ou un décor ramène en mode sélection · ✅ test (Maj maintenu : on continue) |
| 12.2 | Les « chantiers » s'appellent « ouvertures » ; le brief démarre à 0 bloc dans chaque couleur, le joueur tape le nombre voulu | Un clic par erreur n'ajoute rien ; plus besoin d'en retirer · ✅ |
| 12.3 | Notifications : bandeau rapide au centre en haut, sous la barre principale (sans ouvrir 🔔) ; la prévision de faillite devient une notification, plus une alerte permanente | Chaque nouveau message s'affiche quelques secondes en haut ; plus de bandeau rouge fixe « au rythme actuel… » · ✅ bandeau en haut (3 max), alerte de trésorerie en message tous les 3 jours |
| 12.4 | Imprévus seulement dans les messages (plus de case Imprévus dans l'agenda) ; notification quand on débloque une annexe, un agrandissement ou une fonction | Plus de doublon ; chaque déblocage annoncé · ✅ effets en cours affichés en haut des messages ; « 🔓 Débloqué » et « 🏗️ Nouvel agrandissement possible » |
| 12.5 | Équilibrage des avis : plus positifs, et le joueur a un vrai levier (blocs bien cotés, variété, propreté, annexes, pros, personnel) ; la cotation compte mais n'écrase pas tout | Avec un ouvreur à 85 % et une salle correcte, 3 ★ en moins de 3 semaines et 4 ★ atteignables ; test : chaque levier fait monter la note · ✅ test : plus d’avis 2 ★ automatiques sur la cotation ; leviers mesurés (src/sim/quality.ts) ; joueur auto : ≈ 3,7 ★ les premières semaines, > 4 ★ ensuite |
| 12.6 | Équilibrage du départ : moins d'argent au départ, l'ouvreur salarié débloqué plus tard (palier 2) | Le script de progression montre un démarrage plus serré mais jouable · ✅ 120 000 / 90 000 / 70 000 € ; ouvreurs salariés au palier 2 |
| 12.7 | Ouverture simplifiée, deux modes au choix : **guidé** (les prises d'un bloc de la couleur choisie apparaissent en transparence au bon endroit, on clique pour les poser, la bonne prise en main) ou **rapide** (on maintient un bouton, un rond blanc se remplit en 10 s et le bloc s'ouvre tout seul) ; l'éditeur libre reste disponible | Un bloc ouvert en moins de 15 s dans chacun des deux modes ; test : le bloc obtenu a la couleur demandée · ✅ tests (mode rapide et guidé) ; le gérant refuse un bloc qui ne tombe pas dans la couleur faute de bonnes prises |
| 12.8 | Page d'accueil : nom de la salle, pseudo (pour un futur classement entre amis), mode carrière ou libre, difficulté | Une nouvelle partie passe par cette page ; le pseudo est sauvegardé · ✅ |
| 12.9 | Tutoriel avec des flèches : chaque étape montre une bulle à côté du bouton ou de l'endroit où cliquer, découpée en petites actions | Un nouveau joueur suit les flèches sans lire de long texte · ✅ bulle + anneau qui pulse sur le bouton, le menu ou l’endroit de la salle |
| 12.10 | Nouveau logo simple : une prise stylée sur fond noir, « Boulders Tycoon » en dessous | Icônes de l'appli et du README remplacées · ✅ |
| 12.11 | Aperçu transparent avant de poser une zone ou une annexe (comme les brosses), avec son effet en une ligne (« +8 % de visiteurs », « humeur + ») | On voit le meuble et le bonus avant de cliquer · ✅ |
| 12.12 | Pans : deux pans identiques posés côte à côte fusionnent en un seul ; délimitation visible entre deux pans | Test de fusion ; vérif visuelle des limites · ✅ test (fusion à droite et à gauche, les prises ne bougent pas) |
| 12.13 | Déplacer, tourner et agrandir une zone, une annexe, un décor ou un pan sans le détruire (le pan garde ses prises s'il ne change pas de forme) | Test : déplacer une annexe garde son coût et son contenu ; vérif visuelle · ✅ test ; 10 % du prix pour un déplacement |
| 12.14 | Formation des employés : payer pour monter la compétence ou la vitesse d'un employé | Test : une formation coûte de l'argent et du temps, et améliore l'employé · ✅ test |
| 12.15 | Onglet Conseils : ce qu'il faudrait améliorer dans ta salle, classé par impact (« il manque des blocs verts », « ta salle est vieille », « ajoute un coin repos »…) | Chaque conseil vient de l'état réel de la salle et disparaît quand c'est réglé · ✅ test (src/sim/advice.ts) ; bouton 💡 avec pastille |
| 12.16 | Moins de texte partout : chaque panneau montre d'abord l'essentiel (le chiffre et sa conséquence), le détail en info-bulle | Revue panneau par panneau ; les phrases longues passent en info-bulle · 🟡 1er passage : Construire et Personnel |
| 12.17 | Optimisation : plus de chutes à 20–30 fps | ≥ 50 fps mesurés dans la grande salle de test, à ×1 et ×10 · 🟡 décor fusionné par matériau (1 065 → 449 appels de dessin), résolution ×1,5 max ; à mesurer chez toi |
| 12.18 | Prestige (après le dernier palier de carrière) : on gagne des points de prestige, on les dépense dans un arbre de compétences (fréquentation, humeur, réputation, ouverture plus rapide, prix des prises, salaires, argent de départ…), puis on recommence une salle de zéro avec ces bonus, et ainsi de suite jusqu'au maximum | Test : un prestige remet la salle à zéro, garde les points et l'arbre ; chaque compétence a un effet mesuré ; l'arbre a un maximum · ✅ tests (src/data/prestige.json) |

---

## 5. Décisions
- [x] **Technique** : TypeScript + Three.js
- [x] **Vue** : 3D low-poly, caméra iso
- [x] **MVP** : bloc uniquement. La voie viendra en extension, bien plus tard (phase 7.6)
- [x] **Mode** : les deux, carrière (objectifs par paliers) et mode libre
- [x] **Cotation affichée** : par couleur, comme en salle (voir le tableau ci-dessous)
- [x] **Durée** : pas de fin de partie, on agrandit et on améliore à l'infini ou presque. **Faillite possible seulement dans les modes difficiles**
- [x] **Nom du jeu** : « Boulders Tycoon »

### Échelle de couleurs par défaut (modifiable par le joueur)
En interne, chaque bloc a une cotation Fontainebleau précise. Le client et le joueur voient la **couleur** de la tranche. Les prises d'un bloc ont toutes la couleur de son niveau.

| Couleur | Tranche Fontainebleau | Public visé |
|---|---|---|
| 🟡 Jaune | 3 à 4 | Découverte, enfants |
| 🟢 Vert | 4+ à 5 | Débutants |
| 🔵 Bleu | 5+ à 6A | Débutants confirmés |
| 🔴 Rouge | 6A+ à 6B+ | Habitués |
| ⚫ Noir | 6C à 7A | Bons grimpeurs |
| 🟣 Violet | 7A+ à 7B+ | Forts grimpeurs |
| ⚪ Blanc | 7C et plus | Élite |

> Réalisme : dans les vraies salles, la tranche d'une couleur se chevauche avec ses voisines et deux blocs « bleus » n'ont pas la même difficulté. Les clients le remarquent et le commentent (voir 4.8).

## 6. Journal des décisions
| Date | Décision | Raison |
|---|---|---|
| 2026-12-02 | Création du plan | — |
| 2026-12-02 | TypeScript + Three.js, 3D low-poly iso | Tout le jeu est testable et visible dans le navigateur |
| 2026-12-02 | MVP bloc uniquement, voie en extension tardive | Garder un périmètre réduit |
| 2026-12-02 | Mode carrière + mode libre | Choix du joueur |
| 2026-12-02 | Cotation par couleurs, Fontainebleau en interne | Comme dans les salles réelles |
| 2026-12-02 | Jeu sans fin ; faillite uniquement en mode difficile | Le jeu reste détente, avec du défi pour qui le veut |
| 2026-12-02 | ×1 = temps réel (journée de 24 h) ; le jeu continue à ×1 quand on le ferme ; ×3 et ×10 seulement en présence du joueur | Jeu persistant, la salle vit au rythme réel |
| 2026-12-02 | Une nouvelle partie démarre au jour et à l'heure réels | À ×1, l'heure du jeu suit l'heure réelle |
| 2026-12-02 | Commit et push sur un dépôt GitHub privé à chaque étape | Demande du joueur (dépôt rendu public le 2026-12-04) |
| 2026-12-02 | GDD, périmètre MVP et direction artistique v0.1 validés : phase 0 terminée | Validation du joueur |
| 2026-12-02 | Les clients agissent toutes les 5 s de jeu (sous-pas déterministes), pas seulement à la minute | À ×1, attendre la minute suivante rendait la grimpe très lente à regarder |
| 2026-12-02 | Phase 4 validée ; phase 5 : la difficulté (facile / normal / difficile) se choisit à la nouvelle partie, faillite seulement en difficile | Choix du joueur (décisions) |
| 2026-12-02 | Charges de base : accueil 1,5 personne pendant l'ouverture (phase 6 : vrais employés), frais généraux 600 €/mois ; équilibrage fin en phase 9 | Économie plausible sans attendre le personnel |
| 2026-12-04 | Phase 5 validée ; phase 6 : un secteur = un pan, les chantiers (démontage + brief) ferment le pan, l’accueil non couvert par des salariés passe en intérim | Rester simple et lisible |
| 2026-12-04 | Phase 6 validée ; phase 7 : une annexe = un fichier JSON posé comme une zone, mobilier choisi dans une bibliothèque d'objets ; agrandissement vers l'est ; murs de voie (7.6) toujours pour plus tard | Ajouter du contenu sans toucher au code |
| 2026-12-04 | Rythme : test du joueur automatique (`tests/progression.test.ts`, rapport `docs/progression.md`). Aux prix réels, tout le bâtiment de départ se payait le 1er jour puis il fallait ≈ 3 mois sans rien acheter avant l'agrandissement (fini au jour 122). Baisse d'environ 30 % : murs 350 €/m², tapis 140 €/m², zones et annexes, loyer 1 800 €/mois, salaires −15 %, intérim 22 €/h ; agrandissements 60 000 € (12 j) puis 70 000 € (14 j). Résultat : 1er agrandissement lancé au jour 10, salle complète (4 pans, toutes les annexes) au jour 73 | 1 jour de jeu = 1 jour réel : attendre des mois était trop long (demande du joueur) |
| 2026-12-04 | Multiple de temps libre : en plus de ×1 / ×3 / ×10, un champ accepte n'importe quel entier de ×1 à ×1000 (seulement en présence du joueur ; absent, toujours ×1) | Demande du joueur ; le calcul reste léger (≈ 0,2 ms par image à ×1000 avec 50 clients) |
| 2026-12-04 | Ajout de 7.7 (étages) : après un certain nombre d'agrandissements sur le même niveau, on construit un étage, lui-même agrandissable | Demande du joueur : continuer à grandir quand la parcelle est pleine |
| 2026-12-04 | Ajout de 9.5 à 9.7 : grimpeurs pros à rareté (niveau réel) qui donnent des bonus, débloqués par ouverture de packs (niveau du gérant lié à l'argent gagné et/ou achat avec l'argent du jeu) | Idée du joueur : un aspect « collection » en plus de la gestion |
| 2026-12-04 | Billets qui volent : quand un client paie au comptoir de l'accueil (entrée, chaussons), au café ou s'abonne (montant en vert), et quand le joueur construit (montant en rouge, sur place) ; les achats de prises font tomber les billets du compteur d'argent. Effet seulement visuel, rien pendant l'absence | Demande du joueur : rendre l'argent visible |
| 2026-12-04 | Phase 7 validée ; phase 8 : les événements passent par les messages (avec boutons de choix) et un agenda (compétitions, cours, réservations). Les grimpeurs pros de 9.5 porteront de vrais noms | Choix du joueur ; avant toute diffusion publique du jeu, vérifier le droit d'utiliser ces noms |
| 2026-12-04 | Phase 8 validée ; phase 9 : carrière (5 paliers) ou libre ; pros à rareté avec vrais noms (communs = espoirs locaux inventés) ; packs gagnés au niveau du gérant et achetables avec l'argent du jeu ; la carte de la salle et l'aide des commandes passent dans ⚙️ Paramètres | Choix du joueur |
| 2026-12-04 | Personnel visible en tenue noire au nom de la salle (accueil, ouvreurs au pan de leur chantier, entretien, entraîneur pendant ses cours) ; nom de la salle sur le tapis d'entrée ; pros présents toute la journée avec une lueur de leur rareté, bonus permanent ; enfants (petits, d'abord à l'espace kids) ; 5 personnes max sur la board ; postures dans la salle de sport (vélo, squats, abdos) ; plus personne assis par terre | Retours du joueur en testant |
| 2026-12-04 | Phase 9 validée ; phase 10. Les parties en cours sont toujours conservées (migrations de sauvegarde) | Demande du joueur |
| 2026-12-04 | Nom du jeu : « Boulders Tycoon », nouveau logo ; brouhaha retiré, musique au choix (musique du jeu, fichiers, radio) ; anglais complet (la sauvegarde reste en français, traduite à l'affichage) | Choix du joueur |
| 2026-12-04 | Dépôt public et jeu en ligne sur GitHub Pages (publié à chaque push) ; l'adresse mail des commits remplacée par l'adresse anonyme de GitHub avant | Partager le jeu avec des amis sans hébergeur |
| 2026-12-04 | Relecture complète du plan : phase 11 ajoutée (agrandissements en série, étages, escalier, ascenseur, volumes, stats par bloc, résumé du jour, heures creuses, barista, taille du hangar en libre) et 10.6–10.7 (noms des pros en public, emplacements de sauvegarde) | Demande du joueur : « revois tout le plan si on a oublié des choses » |
| 2026-12-06 | Phase 12 : retours des testeurs (interface plus simple, ouverture en 2 modes rapides, notifications en haut, avis rééquilibrés, page d'accueil avec pseudo, prestige avec arbre de compétences). La phase 12 passe avant la fin de la phase 11 (étages) | Retours du joueur et de ses amis |
