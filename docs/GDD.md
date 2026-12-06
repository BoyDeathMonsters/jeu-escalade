# Mini GDD — Jeu de gestion de salle d'escalade

> Version 0.1 du 2026-12-02 · ✅ Validé le 2026-12-02 (tâche 0.2 du [PLAN](../PLAN.md))

## 1. Pitch
Tu ouvres ta salle de bloc dans un vieux hangar. Tu dessines les murs, tu achètes les prises et tu ouvres les blocs. Petit à petit, tu fais grandir l'endroit jusqu'à en faire la référence de la région. Les grimpeurs sont exigeants : ils veulent des blocs frais, bien cotés, à leur niveau, et une salle pas trop bondée.

## 2. Piliers (ce qui ne doit jamais être sacrifié)
1. **L'ouverture est un plaisir.** Placer des prises et créer un bloc doit être rapide, tactile et satisfaisant.
2. **Réalisme métier.** Les règles reprennent celles d'une vraie salle : rotation, usure des prises, cotation, sécurité, pics d'affluence, vraie économie.
3. **Une salle vivante.** On regarde les grimpeurs essayer, chuter, réussir et râler, et on comprend pourquoi.
4. **Croissance sans fin.** Il y a toujours une amélioration, une extension ou un événement de plus à viser.

## 3. Boucles de jeu
| Échelle | Ce que fait le joueur | Retour |
|---|---|---|
| **Minute** (temps réel) | Observer, déplacer la caméra, cliquer un grimpeur ou un bloc | Bulles d'humeur, réussites et chutes visibles |
| **Journée** (24 h réelles à ×1) | Régler les tarifs, réagir aux incidents (prise tournée, affluence) | Résumé de fin de journée : entrées, recettes, avis |
| **Semaine** (une vraie semaine à ×1) | **Changer un secteur** : démonter, laver, ouvrir. Acheter des prises. Gérer l'équipe | Bilan hebdomadaire, évolution des abonnés et de la réputation |
| **Long terme** | Annexes (café, crossfit…), extensions, compétitions, déblocages | Nouveaux types de clients, nouveaux revenus, paliers de carrière |

**Boucle centrale :** ouvrir de bons blocs → clients satisfaits → abonnés et réputation → argent → nouvelles prises, nouveaux murs, annexes → encore plus de clients et de besoins → …

### Temps réel et jeu persistant
- **×1 = temps réel.** Une nouvelle partie démarre au jour et à l'heure réels : si tu joues à 19 h, c'est l'heure de pointe dans ta salle.
- **La salle vit sans toi.** Jeu fermé, onglet caché ou PC en veille, le temps continue à ×1. Au retour, un rapport « Pendant ton absence… » résume ce qui s'est passé.
- **×3 et ×10 seulement quand tu es là**, pour accélérer un moment calme ou une soirée. La pause gèle le temps pendant que tu construis, mais pas pendant ton absence.
- La salle est ouverte de 10 h à 23 h. La nuit, il ne se passe presque rien : c'est le moment de préparer les ouvertures.

## 4. Ressources
- **Argent** : trésorerie, emprunt possible.
- **Réputation** : note de 1 à 5 étoiles, alimentée par les avis des clients.
- **Prises** : stock propre, à laver, cassées. Les volumes et macros sont rares et chers.
- **Temps d'ouverture** : les heures du joueur et celles des ouvreurs sont la ressource limitante de la semaine.
- **Surface** : m² au sol, hauteur sous plafond et m² de mur grimpable.

## 5. Les trois vues du jeu
1. **Vue salle (3D iso)** : construire, poser des murs et des annexes, observer les clients.
2. **Éditeur de pan (vue de face)** : placer les prises sur la grille d'inserts et créer les blocs avec leur couleur et leurs prises de départ et de top.
3. **Écrans de gestion** : compta, tarifs, personnel, stock, statistiques des blocs (popularité, taux de réussite, avis).

## 6. Clients
- **Profils** : découverte, débutant, habitué, fort grimpeur, compétiteur, famille, groupe (scolaire, anniversaire, entreprise), et plus tard le client crossfit.
- **Besoins** : des blocs **à leur couleur**, de la nouveauté, peu d'attente, une salle propre, de l'ambiance. Avec les annexes s'ajoutent le café et le confort.
- **Comportement** : arriver, payer ou badger, s'échauffer sur des blocs faciles, enchaîner des essais et des pauses en se fatiguant, puis repartir et laisser éventuellement un avis.
- **Fidélisation** : un client satisfait passe de l'entrée unique au carnet puis à l'abonnement. Un abonné déçu plusieurs semaines de suite résilie.

## 7. Modes et difficulté
- **Carrière** : des paliers avec des objectifs. Après le dernier palier, on continue sans fin.
  1. *Le hangar* : 250 m², ouvrir 15 blocs, atteindre 50 abonnés.
  2. *Salle de quartier* : un café, 3,5 étoiles, 150 abonnés.
  3. *Référence locale* : organiser une compétition, ouvrir un espace crossfit.
  4. *Le grand projet* : extension du bâtiment, 400 abonnés.
  5. *La grande salle* : compétition régionale, 4,5 étoiles. Ce palier ouvrira plus tard sur les murs de voie.
- **Mode libre** : budget, loyer et taille du bâtiment au choix, tout est débloqué.
- **Difficulté** :
  - *Détente* : budget large, clients tolérants, pas de faillite.
  - *Normal* : pas de faillite, mais le découvert coûte cher et bloque les achats.
  - *Difficile* : loyer élevé, clients exigeants, **faillite possible** après 3 semaines sous le seuil de découvert.

**Il n'y a pas de condition de victoire** : on joue tant qu'on veut. Les paliers servent de fil conducteur.

## 8. Départ type (mode carrière, niveau normal, valeurs provisoires)
- Hangar de 250 m², 4,5 m sous plafond, loyer de 2 500 € par mois.
- Trésorerie de départ : 90 000 € (mise à jour du 2026-12-06), avec la possibilité d'emprunter 50 000 € de plus.
- Un pack de prises « starter » offert (≈ 80 prises de toutes couleurs, sans volumes).
- Pas d'employé : le joueur ouvre lui-même. Le premier ouvreur se recrute vers la semaine 3 ou 4.

## 9. Ce qui rend le jeu réaliste (et le différencie)
- **Cotation en couleurs avec chevauchement** : deux blocs bleus n'ont pas la même difficulté et les clients le disent.
- **Rotation obligatoire d'un secteur par semaine** : un secteur fermé pendant l'ouverture, c'est moins de place pour les clients.
- **Usure** : les prises se gomment et doivent être lavées, une prise qui tourne crée un incident.
- **Sécurité** : 4,5 m maximum en bloc, tapis obligatoires, inspections.
- **Affluence** : la salle est bondée de 18 h à 21 h et vide à 14 h. Les tarifs et les offres d'heures creuses servent à lisser la fréquentation.

## 10. Style
3D low-poly en vue iso. Des petits bonshommes simples façon « jeu de vie », avec une bulle d'humeur au-dessus de la tête. Des prises lisibles, avec une silhouette distincte par type. Les détails sont dans `docs/direction-artistique.html`.
