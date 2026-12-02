# Périmètre du MVP

> Version 0.1 du 2026-12-02 · ✅ Validé le 2026-12-02 (tâche 0.3 du [PLAN](../PLAN.md))
> Objectif : une partie jouable sur **4 semaines de jeu** qui démontre la boucle centrale : construire → ouvrir → clients → argent.

## ✅ Dans le MVP
**Technique**
- Horloge (pause, ×1, ×3, ×10), RNG à graine, sauvegarde et chargement d'**un** emplacement.
- Scène 3D iso : caméra orbitale, zoom, déplacement.

**Construction**
- Un seul bâtiment de départ (le hangar de 250 m²).
- Pans de bloc avec profils : dalle, vertical, dévers (15°, 30°, 45°), toit. Jusqu'à 3 segments par pan.
- Tapis (obligatoires), comptoir d'accueil, zone de repos (bancs).
- Coût au m² de mur et de tapis, démolition remboursée à 30 %.

**Prises et ouverture**
- Catalogue de **30 prises sur 8 types** : bac, réglette, pince, plat, bi-doigt, inversée, macro, prise de pied. Les **volumes** sont repoussés à la v1.
- Achat à l'unité et par pack, gestion du stock.
- Éditeur de pan en vue de face : placer, tourner et retirer des prises sur les inserts.
- Création de bloc : couleur, départ, top, prises de main et de pied.
- Estimation automatique de la cotation et alerte si elle ne colle pas avec la couleur choisie.
- Échelle de couleurs par défaut (7 couleurs). *La personnalisation de l'échelle arrive après le MVP.*

**Clients**
- 4 profils : découverte, débutant, habitué, fort grimpeur.
- Arrivées selon l'heure et le jour, déplacements avec pathfinding, choix de bloc, essais, réussites et chutes, fatigue.
- Humeur avec bulle visible, avis sur la cotation et la nouveauté.
- Animation simplifiée : marcher, grimper le long du tracé, chuter, s'asseoir.

**Économie**
- Tarifs : entrée, carnet de 10, abonnement mensuel, location de chaussons.
- Abonnés : inscriptions et résiliations.
- Charges : loyer, énergie, assurance.
- Bilan journalier et hebdomadaire, écran compta simple.
- Réputation en étoiles, avec effet sur la fréquentation.
- Difficulté **normale** uniquement (découvert pénalisant, pas de faillite).

**Cycle hebdomadaire (version minimale)**
- Ancienneté des blocs et rappel de rotation en début de semaine.
- Démonter un bloc remet ses prises dans le stock (sans lavage pour le MVP).

## ❌ Hors MVP (dans l'ordre prévu)
| Fonction | Phase |
|---|---|
| Usure et lavage des prises, prise qui tourne | 6 |
| Personnel : ouvreurs, accueil, entretien, recrutement | 6 |
| Volumes et éléments de structure modulaires | 6 et 7 |
| Café, crossfit, boutique, kids, board LED, sauna | 7 |
| Extensions du bâtiment | 7 |
| Murs de voie | 7.6 (bien plus tard) |
| Compétitions, cours, anniversaires, événements aléatoires | 8 |
| Mode carrière (paliers), mode libre configurable, difficultés détente et difficile, faillite | 9 |
| Échelle de couleurs personnalisable | 3.8, après le MVP |
| Tutoriel, sons, i18n, application de bureau | 10 |
| Plusieurs emplacements de sauvegarde | 10 |

## Critère de fin du MVP
Quelqu'un qui n'a jamais vu le jeu doit pouvoir faire tout ce qui suit **sans aide et sans bug bloquant** :
1. lancer une partie ;
2. construire 2 pans avec leurs tapis ;
3. ouvrir 10 blocs ;
4. jouer 4 semaines ;
5. lire son bilan ;
6. sauvegarder puis recharger.
