import { EN } from './i18n-en';

/**
 * Traduction des textes produits par la simulation (10.4) : messages, imprévus, avis, bulles,
 * étiquettes 3D. Ils sont enregistrés en français dans la sauvegarde ; on les traduit à l'affichage,
 * par phrase exacte (EXTRA) ou par modèle (PATTERNS) dont les morceaux sont traduits à leur tour.
 */
const EXTRA: Record<string, string> = {
  // Bulles et étiquettes de la scène
  Entrée: 'Entrance',
  'Enchaîné !': 'Sent it!',
  'Bloc de board enchaîné !': 'Board problem sent!',
  'Une prise a cassé !': 'A hold broke!',
  'Pas de bloc à mon niveau': 'No problem at my level',
  'Toujours les mêmes blocs…': 'Always the same problems…',
  // Avis
  'Pas assez de blocs à mon niveau': 'Not enough problems at my level',
  'Super ouverture, on revient !': 'Great setting, we’ll be back!',
  'Blocs variés, très bonne ambiance': 'Varied problems, great vibe',
  'Top, des blocs pour tout le monde': 'Great, problems for everyone',
  'Sympa, quelques bons blocs': 'Nice, a few good problems',
  'Bonne session': 'Good session',
  'Correct, mais rien enchaîné': 'Okay, but sent nothing',
  'Trop de monde, trop d’attente': 'Too crowded, too much waiting',
  'Déçu par les blocs': 'Disappointed by the problems',
  'Bof, je ne reviendrai pas tout de suite': 'Meh, won’t be back soon',
  'Compétition annulée au dernier moment…': 'Competition cancelled at the last minute…',
  'Une prise a cassé pendant mon essai': 'A hold broke during my attempt',
  // Imprévus
  'Le chauffage est en panne': 'The heating is broken',
  'Il fait froid dans la salle, les grimpeurs gardent leur doudoune entre deux essais.': 'It’s cold in the gym, climbers keep their puffer jackets on between attempts.',
  'Réparation express': 'Express repair',
  'Attendre le technicien (5 jours)': 'Wait for the technician (5 days)',
  'Contrôle de sécurité annoncé': 'Safety inspection announced',
  "Un contrôleur passe vérifier les structures, les tapis et les prises (norme EN 12572). Chaque prise tournée ou cassée non réparée augmente le risque d'amende.":
    'An inspector is coming to check the walls, mats and holds (EN 12572 standard). Every unrepaired spun or broken hold raises the risk of a fine.',
  "Tout vérifier avant (heures sup de l'équipe)": 'Check everything first (staff overtime)',
  'Salle nickel, on se sent en sécurité': 'Spotless gym, you feel safe',
  'Laisser faire': 'Let it happen',
  'Amende du contrôle de sécurité': 'Safety inspection fine',
  'La salle a pris une amende pour la sécurité…': 'The gym got a safety fine…',
  'Une influenceuse escalade veut tourner une vidéo': 'A climbing influencer wants to shoot a video',
  'Elle a 80 000 abonnés et propose une collaboration rémunérée chez toi.': 'She has 80,000 followers and offers a paid collaboration at your gym.',
  'Payer la collaboration': 'Pay for the collaboration',
  'Venu après la vidéo, pas déçu !': 'Came after the video, not disappointed!',
  "Lui offrir l'entrée seulement": 'Only give her free entry',
  'Elle a quand même posté une story sympa': 'She still posted a nice story',
  Refuser: 'Decline',
  Accepter: 'Accept',
  'Canicule annoncée cette semaine': 'Heatwave forecast this week',
  'Plus de 35 °C dehors : sans rien faire, la salle va devenir une étuve et la magnésie ne suffira pas.':
    'Over 35 °C outside: if you do nothing the gym will turn into an oven and chalk won’t be enough.',
  'Louer des climatiseurs': 'Rent air conditioners',
  "Ouvrir les portes et offrir de l'eau": 'Open the doors and hand out water',
  'Ne rien faire': 'Do nothing',
  "Fuite d'eau au plafond": 'Water leak in the ceiling',
  "Ça goutte au-dessus des tapis après l'orage.": 'It’s dripping above the mats after the storm.',
  'Plombier en urgence': 'Emergency plumber',
  'Bâche et seau en attendant (une semaine)': 'Tarp and bucket for now (one week)',
  'Ça goutte du plafond sur les tapis…': 'Water dripping from the ceiling onto the mats…',
  'Le journal local veut faire un article': 'The local paper wants to write a story',
  'Un journaliste aimerait visiter la salle et interviewer le gérant.': 'A journalist would like to visit the gym and interview the manager.',
  'Lui faire visiter la salle': 'Show them around',
  'Vu dans le journal : super salle !': 'Saw it in the paper: great gym!',
  'Pas le temps': 'No time',
  'Promo chez le fournisseur de prises': 'Sale at the hold supplier',
  "−30 % sur toutes les prises et les packs pendant 5 jours, à réserver aujourd'hui.": '−30 % on all holds and packs for 5 days, book today.',
  "J'en profite (−30 % pendant 5 jours)": 'Take it (−30 % for 5 days)',
  'Non merci': 'No thanks',
  'Grève des transports en commun': 'Public transport strike',
  'Trois jours sans métro ni bus : beaucoup de grimpeurs vont rester chez eux.': 'Three days without metro or buses: many climbers will stay home.',
  'Offrir le café aux grimpeurs venus à vélo': 'Free coffee for climbers who came by bike',
  'Rien à faire': 'Nothing to do',
  "Un client s'est tordu la cheville": 'A customer twisted an ankle',
  "Il est tombé à côté des tapis en désescaladant. Il attend qu'on s'occupe de lui.": 'He fell beside the mats while downclimbing. He’s waiting for someone to help.',
  "Déclarer à l'assurance et prendre des nouvelles": 'Report it to the insurer and check on him',
  'Équipe attentionnée après ma chute': 'Caring staff after my fall',
  Ignorer: 'Ignore',
  "Personne ne s'est occupé de moi après ma chute": 'Nobody looked after me after my fall',
  'Le client blessé demande des dommages': 'The injured customer claims damages',
  'Un club cherche un créneau': 'A club is looking for a slot',
  "Le club d'escalade du quartier voudrait venir s'entraîner le mardi soir pendant 8 semaines. Les habitués risquent de trouver la salle bondée.":
    'The local climbing club would like to train on Tuesday evenings for 8 weeks. Regulars may find the gym crowded.',
  'Accepter (le club paie le trimestre)': 'Accept (the club pays for the term)',
  "Panne d'éclairage": 'Lighting failure',
  'Une rampe de néons a lâché : un coin de la salle est dans la pénombre.': 'A row of neon lights died: a corner of the gym is in the dark.',
  "Appeler l'électricien": 'Call the electrician',
  'Attendre (4 jours)': 'Wait (4 days)',
  "Invitation au salon de l'escalade": 'Invitation to the climbing fair',
  'Les organisateurs te proposent un stand pour présenter ta salle.': 'The organisers offer you a stand to show off your gym.',
  'Prendre un stand': 'Take a stand',
  "Découvert au salon, j'adore": 'Found it at the fair, love it',
  'Le voisin se plaint de la musique': 'The neighbour complains about the music',
  "Il menace d'appeler la mairie si ça continue.": 'He threatens to call the town hall if it goes on.',
  'Baisser la musique': 'Turn the music down',
  'Insonoriser le mur mitoyen': 'Soundproof the shared wall',
  'Amende de la mairie pour nuisances sonores': 'Town hall fine for noise',
  'Le terminal de carte bancaire est en panne': 'The card terminal is down',
  "Impossible de payer par carte aujourd'hui.": 'No card payments today.',
  'Louer un terminal de secours': 'Rent a backup terminal',
  "Espèces seulement aujourd'hui": 'Cash only today',
  // Messages fixes
  'Ouverture annulée : le pan reste fermé, rouvre-le quand tu veux.': 'Setting job cancelled: the wall stays closed, reopen it when you like.',
  'Réservation refusée': 'Booking declined',
  'Faillite : la banque a fermé la salle': 'Bankrupt: the bank closed the gym',
  'Découvert dépassé : agios et achats bloqués': 'Overdraft limit exceeded: interest charged, purchases blocked',
  'la salle ne peut pas ouvrir': 'the gym cannot open',
  'annulée par la salle': 'cancelled by the gym',
  // Erreurs et avertissements
  '✅ Prête à ouvrir': '✅ Ready to open',
  '⚠ Ouverture impossible :': '⚠ Cannot open:',
  'La salle ouvre de 10:00 à 23:00': 'The gym is open 10:00–23:00',
  'Les clients peuvent venir': 'Customers can come',
  'Choix inconnu': 'Unknown choice',
  'Réservation introuvable': 'Booking not found',
  'Type de cours inconnu': 'Unknown class type',
  'Il faut un entraîneur (onglet Personnel)': 'You need a coach (Staff tab)',
  'Pan introuvable': 'Wall not found',
  'pan introuvable': 'wall not found',
  'Jour invalide': 'Invalid day',
  'Prix par séance : 5 à 100 €': 'Price per session: €5 to €100',
  'Ce pan est déjà réservé à ce moment': 'This wall is already booked at that time',
  "Pas plus de 60 jours à l'avance": 'No more than 60 days ahead',
  'Une compétition est déjà programmée': 'A competition is already scheduled',
  'Super compét, blocs au top !': 'Great comp, top problems!',
  'Ambiance de folie à la compét': 'Crazy atmosphere at the comp',
  'Belle orga, je reviens l’an prochain': 'Well organised, coming back next year',
  'Compét sympa mais un peu de monde': 'Nice comp but a bit crowded',
  'Blocs corrects pour la compét': 'Decent problems for the comp',
  'Compét décevante : blocs mal dosés': 'Disappointing comp: badly pitched problems',
  'Trop de monde à la compét': 'Too many people at the comp',
  'Ce message ne demande plus de réponse': 'This message no longer needs an answer',
  'Cours introuvable': 'Class not found',
  'Aucune compétition à annuler': 'No competition to cancel',
  'plus de place libre sur le pan': 'no free space left on the wall',
  'pas assez de prises pour un bloc complet': 'not enough holds for a full problem',
  'pas assez de place pour poser les prises': 'not enough room to place the holds',
  'Position hors de la grille': 'Position off the grid',
  'Un pan ne peut pas commencer par un toit': 'A wall cannot start with a roof',
  'Le pan dépasse du bâtiment': 'The wall sticks out of the building',
  'Décor inconnu': 'Unknown decor',
  'Hors du bâtiment': 'Outside the building',
  'Il y a déjà quelque chose ici': 'Something is already here',
  'Type de zone inconnu': 'Unknown area type',
  'Zone hors de la grille': 'Area off the grid',
  'Trop petit : glisse sur au moins 1 × 1 m': 'Too small: drag over at least 1 × 1 m',
  'La zone dépasse du bâtiment': 'The area sticks out of the building',
  'Fermé (ouverture)': 'Closed (setting job)',
  'Pas de tapis': 'No mats',
  'Trop haut pour du bloc': 'Too high for bouldering',
  'Il manque un accueil': 'No front desk',
  "L'accueil n'est pas accessible depuis l'entrée": 'The front desk cannot be reached from the entrance',
  'Aucun pan conforme (tapis, accès)': 'No compliant wall (mats, access)',
  Faillite: 'Bankrupt',
  'Le nom ne peut pas être vide': 'The name cannot be empty',
  'Le nom fait plus de 40 caractères': 'The name is over 40 characters',
  'La salle est déjà ouverte': 'The gym is already open',
  'Les tapis sont déjà posés': 'The mats are already in place',
  'Zone introuvable': 'Area not found',
  'Décor introuvable': 'Decor not found',
  'Tarif inconnu': 'Unknown price',
  'La salle est en faillite': 'The gym is bankrupt',
  'Durée non proposée': 'Duration not offered',
  'Emprunt introuvable': 'Loan not found',
  'Des travaux sont déjà en cours': 'Works are already in progress',
  'Agrandissement indisponible': 'Extension unavailable',
  'Pack inconnu': 'Unknown pack',
  'Aucun pack de ce type à ouvrir': 'No pack of this type to open',
  'Tu n’as pas encore ce pro': 'You don’t have this pro yet',
  "Pas d'insert à cet endroit": 'No insert here',
  'Dépasse du bord du pan': 'Over the edge of the wall',
  'Insert déjà occupé': 'Insert already taken',
  'Un bloc a au moins 3 prises': 'A problem needs at least 3 holds',
  'Marque au moins une prise de départ (D)': 'Mark at least one start hold (S)',
  'Marque la prise de top (T)': 'Mark the top hold (T)',
  'Une seule prise de top': 'Only one top hold',
  'Le top doit être la prise de main la plus haute': 'The top must be the highest hand hold',
  'Aucune prise de pied : bloc très physique': 'No foot holds: very physical problem',
  'Bloc introuvable': 'Problem not found',
  'Rouvre le bloc pour le modifier': 'Reopen the problem to edit it',
  'Prise introuvable': 'Hold not found',
  'Couleur inconnue': 'Unknown colour',
  'Quantité entre 1 et 200': 'Quantity between 1 and 200',
  'Prise inconnue': 'Unknown hold',
  'Rôle inconnu': 'Unknown role',
  'Candidat introuvable': 'Candidate not found',
  'Embauche impossible à découvert': 'Cannot hire while overdrawn',
  'Employé introuvable': 'Employee not found',
  'Une ouverture est déjà en cours sur ce pan': 'A setting job is already running on this wall',
  'Seuls des ouvreurs peuvent être affectés': 'Only setters can be assigned',
  'Un ouvreur est déjà sur une autre ouverture': 'A setter is already on another job',
  'Il faut au moins un ouvreur pour ouvrir des blocs': 'You need at least one setter to set problems',
  'Rien à faire : démontage ou blocs à ouvrir': 'Nothing to do: strip or problems to set',
  'Ouverture introuvable': 'Setting job not found',
  'Une ouverture est en cours sur ce pan': 'A setting job is running on this wall',
  'Rien à réparer sur ce bloc': 'Nothing to repair on this problem',
  'Aucune prise à laver': 'No holds to wash',
  // Comptes, tarifs, objectifs de carrière, profils
  'Carnets de 10': '10-visit passes',
  Abonnements: 'Memberships',
  'Location de chaussons': 'Shoe rental',
  'Annexes (café, boutique, sauna…)': 'Annexes (café, shop, sauna…)',
  'Groupes et anniversaires': 'Groups and birthdays',
  'Compétitions (inscriptions)': 'Competitions (entry fees)',
  'Primes de palier (carrière)': 'Tier bonuses (career)',
  Loyer: 'Rent',
  'Salaires (accueil)': 'Wages (desk)',
  Énergie: 'Energy',
  Assurance: 'Insurance',
  'Entretien et consommables': 'Upkeep and supplies',
  'Frais généraux (compta, caisse, internet)': 'Overheads (accounting, till, internet)',
  'Annexes : achats et entretien': 'Annexes: purchases and upkeep',
  'Événements (prix, organisation, imprévus)': 'Events (prizes, organisation, surprises)',
  'Construction et aménagement': 'Building and fitting out',
  'Achat de prises': 'Hold purchases',
  'Emprunts reçus': 'Loans received',
  'Remboursement des emprunts': 'Loan repayments',
  "Intérêts d'emprunt": 'Loan interest',
  'Agios (découvert)': 'Overdraft interest',
  'Carnet de 10 entrées': '10-visit pass',
  'Abonnement mensuel': 'Monthly membership',
  'Abonnement annuel': 'Annual membership',
  'Abonnement combo (escalade + muscu)': 'Combo membership (climbing + gym)',
  '10 blocs ouverts': '10 problems open',
  '30 visiteurs accueillis': '30 visitors welcomed',
  '30 abonnés': '30 members',
  '2 pans': '2 walls',
  'réputation 3 ★': 'reputation 3 ★',
  '80 abonnés': '80 members',
  '25 blocs ouverts': '25 problems open',
  '1 employé': '1 employee',
  '1 annexe': '1 annex',
  '150 abonnés': '150 members',
  '1 compétition organisée': '1 competition held',
  '1 agrandissement terminé': '1 extension finished',
  '12 000 € de recettes en une semaine': '€12,000 revenue in one week',
  '300 abonnés': '300 members',
  'réputation 4 ★': 'reputation 4 ★',
  '5 annexes': '5 annexes',
  '2 agrandissements': '2 extensions',
  'Sportif crossfit': 'CrossFit athlete',
  Découverte: 'First-timer',
  Débutant: 'Beginner',
  Habitué: 'Regular',
  'Fort grimpeur': 'Strong climber',
  // Annexes, ouverture, vitesses
  "Un pan d'entraînement de 3,6 × 3,6 m à inclinaison réglable (20 à 50°) avec des prises lumineuses : au boîtier, on choisit l'angle et un bloc au hasard. Les forts s'y entraînent et restent abonnés plus longtemps.":
    'A 3.6 × 3.6 m training wall with adjustable angle (20 to 50°) and lit holds: pick the angle and a random problem on the controller. Strong climbers train on it and stay members longer.',
  'Chaussons, magnésie, brosses : une petite vente à la sortie. Marge de 45 %.': 'Shoes, chalk, brushes: a small shop by the exit. 45 % margin.',
  'Un bar pour souffler et papoter : les clients restent plus longtemps et repartent de meilleure humeur.': 'A bar to rest and chat: customers stay longer and leave in a better mood.',
  "Attire des sportifs qui ne grimpent pas (encore). Débloque l'abonnement combo escalade + muscu.": 'Attracts athletes who don’t climb (yet). Unlocks the climbing + gym combo membership.',
  'Un petit mur et des jeux pour les enfants : les familles et les débutants viennent plus.': 'A small wall and games for kids: more families and beginners come.',
  'Un sauna pour récupérer après la séance : payant, très apprécié des habitués.': 'A sauna to recover after the session: paid, much loved by regulars.',
  "Des cours d'étirement et de yoga, payés à la séance, en fin de grimpe.": 'Stretching and yoga classes, paid per session, after climbing.',
  Départ: 'Start',
  Main: 'Hand',
  Pied: 'Foot',
  Top: 'Top',
  Varié: 'Varied',
  Technique: 'Technical',
  Physique: 'Powerful',
  'Dalle et équilibre': 'Slab and balance',
  'Remplacer la prise cassée (même prise prise dans le stock)': 'Replace the broken hold (same hold taken from stock)',
  'Resserrer la prise tournée': 'Tighten the spun hold',
  'temps réel': 'real time',
  '3 fois plus vite': '3 times faster',
  '10 fois plus vite': '10 times faster',
  'Choisis une prise dans la palette': 'Pick a hold in the palette',
  'Plus en stock': 'Out of stock',
  'Clic : poser la prise': 'Click: place the hold',
  'Obligatoire pour ouvrir : caisse, badges, location de chaussons.': 'Required to open: till, badges, shoe rental.',
  'Casiers et bancs. Les clients les apprécient (effet sur la satisfaction en phase 4).': 'Lockers and benches. Customers like them (better satisfaction).',
  'Bancs pour souffler entre deux essais.': 'Benches to catch your breath between attempts.',
  Ouvertures: 'Setting',
  'Déjà en formation': 'Already training',
  'Déjà au maximum': 'Already at the maximum',
  'Nouveau bloc': 'New problem',
  '🚧 Ouverture :': '🚧 Setting:',
  // Prestige (12.18)
  '🏆 Prestige': '🏆 Prestige',
  Clients: 'Customers',
  Ambiance: 'Atmosphere',
  Gestion: 'Management',
  Ouverture: 'Setting',
  Fréquentation: 'Attendance',
  'Abonnés fidèles': 'Loyal members',
  Humeur: 'Mood',
  'Réputation de départ': 'Starting reputation',
  'Recettes des annexes': 'Annex revenue',
  'Argent de départ': 'Starting money',
  Salaires: 'Wages',
  'Prix des prises': 'Hold prices',
  'Ouverture rapide': 'Faster setting',
  'Ouvreurs plus rapides': 'Faster setters',
  'Packs de pros au départ': 'Pro packs at start',
  'Compétence inconnue': 'Unknown skill',
  'Débloque d’abord la compétence précédente': 'Unlock the previous skill first',
  'Pas assez de points de prestige': 'Not enough prestige points',
  '🏆 Prestige au maximum : toutes les compétences sont au plus haut niveau !': '🏆 Prestige maxed out: every skill is at the highest level!',
  // Données
  'Ouvrir ses portes': 'Opening the doors',
  'Salle de quartier': 'Neighbourhood gym',
  'Salle qui compte': 'A gym that matters',
  'Salle de référence': 'Reference gym',
  'Temple du bloc': 'Temple of bouldering',
  'Cours et stages': 'Classes and courses',
  'Réservations de groupes': 'Group bookings',
  Compétitions: 'Competitions',
  '1er agrandissement': '1st extension',
  '2e agrandissement': '2nd extension',
  'Cellule voisine à l’est (+10 m)': 'Next unit to the east (+10 m)',
  'Deuxième cellule à l’est (+10 m)': 'Second unit to the east (+10 m)',
  'Troisième cellule à l’est (+10 m)': 'Third unit to the east (+10 m)',
  'Quatrième cellule à l’est (+10 m)': 'Fourth unit to the east (+10 m)',
  'Anniversaire enfant': 'Kids’ birthday party',
  'Groupe scolaire': 'School group',
  "Sortie d'entreprise": 'Company outing',
  'Initiation adultes': 'Adult intro',
  'Cours enfants': 'Kids’ class',
  Perfectionnement: 'Improvers',
  'Pack premium': 'Premium pack',
  carrière: 'career',
  libre: 'sandbox',
};

type Rule = [RegExp, (...g: string[]) => string | null];

const ucfirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lcfirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function exact(s: string): string | undefined {
  return EN[s] ?? EXTRA[s];
}

/** Traduit un morceau ; s'il est inconnu, le garde tel quel (nom de bloc, de grimpeur…). */
function x(s: string): string {
  return translateFr(s) ?? s;
}

/** Un mot ou un libellé écrit en minuscule dans la phrase (« jaune », « cours enfants »). */
function w(s: string): string {
  const e = exact(s) ?? exact(ucfirst(s));
  return e ? lcfirst(e) : s;
}

/** Jour de la semaine (gardé avec sa majuscule en anglais). */
const day = (s: string) => exact(ucfirst(s)) ?? s;

const plural = (n: string, one: string, many = `${one}s`) => (n === '1' ? one : many);

/** Les morceaux d'effet d'un imprévu ou d'une réponse, séparés par des virgules. */
function effects(list: string): string {
  return list
    .split(', ')
    .map((e) => {
      let m = /^fréquentation ([+−])(\d+) % pendant (\d+) j$/.exec(e);
      if (m) return `attendance ${m[1]}${m[2]} % for ${m[3]} days`;
      m = /^humeur (en hausse|en baisse) pendant (\d+) j$/.exec(e);
      if (m) return `mood ${m[1] === 'en hausse' ? 'up' : 'down'} for ${m[2]} days`;
      m = /^prises −(\d+) % pendant (\d+) j$/.exec(e);
      if (m) return `holds −${m[1]} % for ${m[2]} days`;
      m = /^(\d+) avis à (\d) ★$/.exec(e);
      if (m) return `${m[1]} ${plural(m[1]!, 'review')} at ${m[2]} ★`;
      return w(e);
    })
    .join(', ');
}

const PATTERNS: Rule[] = [
  // Ressenti de cotation (bulles et avis)
  [/^Trop dur pour un (.+) !$/, (c) => `Too hard for a ${w(c)}!`],
  [/^Ce (.+) est sous-coté…$/, (c) => `This ${w(c)} is undergraded…`],
  [/^(.+) : vraiment pas un (.+)$/, (n, c) => `${n}: really not a ${w(c)}`],
  [/^Trop facile pour un (.+)$/, (c) => `Too easy for a ${w(c)}`],
  [/^(.+) : surcoté$/, (n) => `${n}: overgraded`],
  [/^Un (.+) \? C'est un échauffement…$/, (c) => `A ${w(c)}? That’s a warm-up…`],
  // Scène
  [/^🚧 Travaux : encore (\d+) j$/, (n) => `🚧 Works: ${n} ${plural(n, 'day')} left`],
  // Compétitions
  [/^🏆 (.+) annulée : (.+)\. Les (\d+) inscrits sont remboursés \((.+)\)\.$/, (c, why, n, a) => `🏆 ${c} cancelled: ${x(why)}. The ${n} entrants are refunded (${a}).`],
  [/^🏆 (.+) : personne ne s'est inscrit, la compétition est annulée\.$/, (c) => `🏆 ${c}: nobody signed up, the competition is cancelled.`],
  [/^🏆 (.+) commence : (\d+) grimpeurs\. La salle est réservée aux compétiteurs jusqu'à (.+)\.$/, (c, n, h) => `🏆 ${c} starts: ${n} climbers. The gym is reserved for competitors until ${h}.`],
  [
    /^🏆 (.+) terminée : (\d+) grimpeurs\. (.+)\. Bilan : inscriptions \+(.+?), prix −(.+?), organisation −(.+?) → (.+?)\. Réputation (.+) → (.+) ★\.$/,
    (c, n, pod, fees, prizes, org, net, r0, r1) => `🏆 ${c} is over: ${n} climbers. ${pod}. Result: entry fees +${fees}, prizes −${prizes}, organisation −${org} → ${net}. Reputation ${r0} → ${r1} ★.`,
  ],
  [
    /^🏆 (.+) programmée le (\S+) \(dans (\d+) j\) de (.+) à (.+)\. Ouvre des blocs neufs d'ici là : ils attirent les compétiteurs\.$/,
    (c, d, n, a, b) => `🏆 ${c} scheduled on ${day(d)} (in ${n} ${plural(n, 'day')}) from ${a} to ${b}. Set new problems before then: they attract competitors.`,
  ],
  // Groupes et cours
  [/^(\S+) Le groupe \((.+)\) n'a pas pu venir : la salle ne peut pas ouvrir\.$/, (i, g) => `${i} The group (${w(g)}) could not come: the gym cannot open.`],
  [/^🎓 (.+) annulé : l'entraîneur n'est plus là\.$/, (c) => `🎓 ${x(c)} cancelled: the coach has left.`],
  [
    /^(\S+) Demande de réservation : (.+), (\d+) personnes, (\S+) \(dans (\d+) j\) de (.+) à (.+)\. Forfait : (.+)\.$/,
    (i, g, n, d, k, a, b, p) => `${i} Booking request: ${w(g)}, ${n} people, ${day(d)} (in ${k} ${plural(k, 'day')}) from ${a} to ${b}. Package: ${p}.`,
  ],
  [/^Réservation confirmée \((.+) le (\S+) à (.+)\)$/, (p, d, h) => `Booking confirmed (${p} on ${day(d)} at ${h})`],
  // Carrière, pros
  [
    /^(\S+) Palier (\d+) atteint : « (.+) » ! Récompenses : (.+?)\.( Dernier palier : la salle continue à grandir sans fin\.)?$/,
    (i, n, name, rewards, last) =>
      `${i} Tier ${n} reached: “${x(name)}”! Rewards: ${rewards
        .split(' · ')
        .map((r) => {
          let m = /^débloqué (.+)$/.exec(r);
          if (m) return `unlocked ${m[1]!.split(', ').map(x).join(', ')}`;
          m = /^prime de (.+)$/.exec(r);
          if (m) return `bonus of ${m[1]}`;
          return r
            .split(', ')
            .map((p) => {
              const k = /^(\d+) packs? (\w+)$/.exec(p);
              return k ? `${k[1]} ${k[2]} ${plural(k[1]!, 'pack')}` : p;
            })
            .join(', ');
        })
        .join(' · ')}.${last ? ' Final tier: the gym keeps growing forever.' : ''}`,
  ],
  [/^⭐ Niveau de gérant (\d+) ! Tu gagnes un (.+) (\S+) \(onglet Pros\)\.$/, (n, p, i) => `⭐ Manager level ${n}! You win a ${w(p)} ${i} (Pros tab).`],
  // Agrandissements
  [/^🔓 Débloqué : (.+)$/, (l) => `🔓 Unlocked: ${l.split(', ').map(x).join(', ')}`],
  [/^🏗️ Nouvel agrandissement possible : (.+)$/, (l) => `🏗️ New extension available: ${x(l)}`],
  [/^Travaux terminés : la salle passe à (.+) × (.+) m\. Le loyer augmente de (.+) par mois\.$/, (a, b, r) => `Works finished: the gym is now ${a} × ${b} m. Rent goes up by ${r} per month.`],
  [/^Grands travaux lancés : (.+)\. Fin prévue dans (\d+) jours\.$/, (l, n) => `Major works started: ${x(l)}. Expected to finish in ${n} days.`],
  // Personnel
  [/^Pan plein : (.+) a ouvert (\d+) blocs, les (\d+) autres du brief sont abandonnés\.$/, (s, n, k) => `Wall full: ${s} set ${n} problems, the other ${k} in the brief are dropped.`],
  [/^(.+) n'a pas pu ouvrir un bloc (\S+) : (.+)$/, (s, c, r) => `${s} could not set a ${w(c)} problem: ${x(r)}`],
  [/^(.+) démonté : (\d+) blocs retirés, les prises sont à laver\.$/, (wall, n) => `${wall} stripped: ${n} problems removed, the holds need washing.`],
  [/^(.+) rouvert : (\d+) blocs neufs\.$/, (wall, n) => `${wall} reopened: ${n} new problems.`],
  [/^Ouverture terminée sur (.+) : le pan reste fermé, à toi de le rouvrir\.$/, (wall) => `Setting job finished on ${wall}: the wall stays closed, reopen it yourself.`],
  [/^(.+) \((.+)\) a démissionné(, épuisé par les heures sup)?\.$/, (n, r, tired) => `${n} (${w(r)}) resigned${tired ? ', worn out by overtime' : ''}.`],
  [/^(.+) a le moral en berne \((\d+) %\) : risque de démission\.$/, (n, p) => `${n}’s morale is low (${p} %): may resign.`],
  [/^(.+) rejoint l'équipe \((.+), (.+) brut\/mois\)\.$/, (n, r, s) => `${n} joins the team (${w(r)}, ${s} gross/month).`],
  [/^📈 (.+) a fini sa formation : compétence (\d+) %(?:, (\d+) blocs\/j)?\.$/, (n, k, sp) => `📈 ${n} finished training: skill ${k} %${sp ? `, ${sp} problems/day` : ''}.`],
  // Entretien
  [/^Incident : une prise a cassé sur (.+) \((.+)\)\. Le bloc est fermé jusqu'au remplacement\.$/, (b, wall) => `Incident: a hold broke on ${b} (${wall}). The problem is closed until it’s replaced.`],
  [/^Une prise a tourné sur (.+) \((.+)\) : bloc fermé, à resserrer\.$/, (b, wall) => `A hold spun on ${b} (${wall}): problem closed, needs tightening.`],
  [
    /^Semaine (\d+) : secteur à changer, (.+) \(blocs de (.+) sem\.\)\.(?: La salle vieillit : (\d+) % de visiteurs en moins\.)?$/,
    (n, wall, a, p) => `Week ${n}: sector to reset, ${wall} (problems ${a} weeks old).${p ? ` The gym is getting stale: ${p} % fewer visitors.` : ''}`,
  ],
  [/^Lavage terminé : (\d+) prises propres sont de retour en stock\.$/, (n) => `Washing done: ${n} clean holds are back in stock.`],
  [/^L'entretien a lavé (\d+) prises\.$/, (n) => `The upkeep staff washed ${n} holds.`],
  [/^Pas les bonnes prises en stock pour un bloc (\S+) : achète un pack \(bacs, prises de pied\)$/, (c) => `Not the right holds in stock for a ${w(c)} problem: buy a pack (jugs, foot holds)`],
  // Banque
  [/^💸 (.+)$/, (a) => `💸 ${a.split(' · ').map(x).join(' · ')}`],
  [/^Découvert dépassé depuis (\d+) j : faillite dans (\d+) j$/, (a, b) => `Overdraft limit exceeded for ${a} days: bankruptcy in ${b} days`],
  [/^À découvert \((.+)\) : agios (\d+) %\/an, achats bloqués$/, (m, p) => `Overdrawn (${m}): ${p} %/yr interest, purchases blocked`],
  [/^Au rythme actuel, (faillite possible|découvert dépassé) dans ~(\d+) j$/, (k, n) => `At this rate, ${k === 'faillite possible' ? 'possible bankruptcy' : 'overdraft limit exceeded'} in ~${n} days`],
  // Erreurs avec montants ou noms
  [/^⚠ (.+)$/, (e) => (translateFr(e) ? `⚠ ${translateFr(e)}` : null)],
  [/^(.+) : entre (.+) et (.+)$/, (p, a, b) => `${x(p)}: between ${a} and ${b}`],
  [/^Emprunt minimum : (.+)$/, (a) => `Minimum loan: ${a}`],
  [/^La banque ne prête pas plus : (.+) encore possibles$/, (a) => `The bank won’t lend more: ${a} still available`],
  [/^Plus de « (.+) » (\S+) en stock : achètes-en ou démonte le bloc$/, (h, c) => `No more “${h}” ${w(c)} in stock: buy some or strip the problem`],
  [/^Plus de « (.+) » (\S+) en stock$/, (h, c) => `No more “${h}” ${w(c)} in stock`],
  [/^plus de prises de main (\S+) en stock$/, (c) => `no ${w(c)} hand holds left in stock`],
  [/^Toutes les places sont prises \((\d+)\) : retire d'abord un pro$/, (n) => `All slots are taken (${n}): remove a pro first`],
  [/^Vitesse : un nombre entier de ×1 à ×(\d+)$/, (n) => `Speed: a whole number from ×1 to ×${n}`],
  [/^Achats bloqués : tu es à découvert \((.+)\)$/, (a) => `Purchases blocked: you are overdrawn (${a})`],
  [/^Pas assez d'argent : il manque (.+)$/, (a) => `Not enough money: ${a} short`],
  // Imprévus : question, choix avec leur coût, réponse
  [
    /^(\S+) (.+?)\. (.+)$/,
    (i, title, text) => {
      const t = exact(title);
      const b = exact(text);
      return t && b ? `${i} ${t}. ${b}` : null;
    },
  ],
  [/^Sans réponse : (.+)$/, (o) => `No answer: ${x(o)}`],
  [/^(.+?) → (.+)$/, (c, e) => `${x(c)} → ${effects(e)}`],
  [/^(.+) (\([+−].+\))$/, (c, cost) => (exact(c) ? `${exact(c)} ${cost}` : null)],
  // Risque d'un imprévu qui se réalise : « Amende… (−1 500 €, 1 avis à 2 ★). »
  [/^(.+?)(?: \((.+)\))?\.$/, (r, e) => (exact(r) ? `${exact(r)}${e ? ` (${effects(e)})` : ''}.` : null)],
];

/** Traduction d'un texte français connu, sinon undefined. */
export function translateFr(text: string): string | undefined {
  const e = exact(text);
  if (e) return e;
  for (const [re, fn] of PATTERNS) {
    const m = re.exec(text);
    if (!m) continue;
    const out = fn(...m.slice(1).map((g) => g ?? ''));
    if (out !== null) return out;
  }
  return undefined;
}
