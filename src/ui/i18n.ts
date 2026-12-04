import { settings, type Lang } from './settings';
import { translateFr } from './i18n-dyn';

/**
 * Traductions (10.4). t('clé') renvoie le texte dans la langue choisie dans ⚙️ Paramètres ;
 * {nom} est remplacé par vars.nom. Une clé absente en anglais retombe sur le français.
 */
const fr = {
  // Barre du haut
  'hud.open': 'Ouvert',
  'hud.closed': 'Fermé',
  'hud.blocked': 'Fermé ⚠',
  'hud.skip': "Passer à l'ouverture ⏭",
  'hud.save': 'Sauvegarder',
  'hud.newGame': 'Nouvelle partie',
  'hud.saved': 'Partie sauvegardée',
  'hud.week': 'Semaine',
  'hud.speedCustom': 'Multiple de temps au choix, de ×1 à ×{max} : tape un nombre puis Entrée',
  // Dock
  'dock.messages': 'Messages',
  'dock.progress': 'Progression : carrière, pros, packs',
  'dock.settings': 'Paramètres : ma salle, son, affichage, langue',
  'dock.agenda': 'Agenda : compétitions, cours, groupes, imprévus',
  'dock.staff': 'Personnel : équipe, recrutement, chantiers, lavage',
  'dock.finance': 'Compta : bilan, tarifs, abonnés, banque',
  'dock.stats': 'Fréquentation et avis',
  'dock.shop': 'Acheter des prises et des packs',
  'dock.build': 'Construire et aménager',
  // Paramètres
  'set.title': 'Paramètres',
  'set.gym': 'Ma salle',
  'set.name': 'Nom de la salle',
  'set.rename': 'Renommer',
  'set.sound': 'Son',
  'set.master': 'Volume général',
  'set.sfx': 'Effets (caisse, chutes, enchaînements…)',
  'set.ambience': 'Ambiance (prises qui claquent)',
  'set.musicSource': 'Source de la musique',
  'set.music.generee': 'Musique du jeu',
  'set.music.fichiers': 'Mes fichiers',
  'set.music.radio': 'Radio',
  'set.music.aucune': 'Aucune',
  'set.music.pick': 'Choisir des fichiers audio…',
  'set.music.files': '{n} morceau(x) en lecture (à rechoisir après un rechargement de la page)',
  'set.music.radioUrl': 'Ou une autre radio (adresse https du flux)',
  'set.music.error': 'Impossible de lire cette musique (adresse invalide ou pas de connexion).',
  'set.music': 'Musique',
  'set.display': 'Affichage',
  'set.quality': 'Qualité graphique',
  'set.quality.haute': 'Haute (ombres)',
  'set.quality.basse': 'Basse (petits PC)',
  'set.uiScale': "Taille de l'interface",
  'set.colorblind': 'Aide daltonisme : lettre de la couleur sur les blocs',
  'set.lang': 'Langue',
  'set.tutorial': 'Tutoriel',
  'set.tutorial.show': 'Afficher le tutoriel',
  'set.controls': 'Commandes',
  'set.controls.1': '<b>Clic</b> : sélectionner · <b>clic gauche glissé</b> : déplacer la vue',
  'set.controls.2': '<b>Molette</b> : zoom · <b>molette enfoncée glissée</b> (ou clic droit) : tourner',
  'set.controls.3': '<b>ZQSD / flèches</b> : déplacer · <b>A / E</b> : pivoter',
  'set.controls.4': '<b>🏗️</b> (en bas à droite) : construire · <b>M</b> pan · <b>B</b> brosses · <b>X</b> démolir · <b>Échap</b> : annuler',
  'set.controls.5': '<b>Espace</b> : pause · <b>1 / 2 / 3</b> : ×1 / ×3 / ×10 · champ « × … » : vitesse au choix',
  // Tutoriel
  'tuto.title': 'Tutoriel',
  'tuto.hide': 'Masquer le tutoriel (on peut le relancer dans ⚙️ Paramètres)',
  'tuto.finish': 'Terminer le tutoriel',
  'tuto.accueil.title': "Construire l'accueil",
  'tuto.accueil.how': "Clique sur 🏗️ en bas à droite, choisis « Accueil » puis trace la zone en glissant, près de l'entrée (le tapis au nom de ta salle). Les clients y paient en arrivant.",
  'tuto.pan.title': 'Construire un pan avec ses tapis',
  'tuto.pan.how': "🏗️ → « Pan de bloc » (touche M) : choisis un profil, puis clique contre un mur du bâtiment. Laisse « Tapis » coché : sans tapis, le pan reste fermé au public.",
  'tuto.bloc.title': 'Ouvrir ton premier bloc',
  'tuto.bloc.how': 'Clique sur ton pan → « 🧗 Ouvrir des blocs ». Fais « + Nouveau bloc », choisis une couleur, pose les prises sur le pan (départ en bas, top en haut), puis « ✅ Terminer et ouvrir le bloc ».',
  'tuto.clients.title': 'Accueillir tes premiers clients',
  'tuto.clients.how': "La salle ouvre de 10 h à 23 h. La nuit, utilise « Passer à l'ouverture ⏭ » en haut, ou accélère le temps (×10, ou un multiple dans le champ « × … »).",
  'tuto.dix.title': 'Ouvrir 10 blocs de couleurs différentes',
  'tuto.dix.how': 'Plus il y a de blocs, de toutes les couleurs (du jaune facile au noir dur), plus il vient de monde. Il te manque des prises ? 🛒 Boutique.',
  'tuto.equipe.title': 'Embaucher ton premier employé',
  'tuto.equipe.how': "👷 Personnel → Recrutement : un employé d'accueil coûte moins cher que l'intérim, un ouvreur ouvre les blocs pour toi (du lundi au vendredi, le matin).",
  'tuto.bravo.title': 'Ta salle est lancée !',
  'tuto.bravo.how': '⭐ Progression montre tes objectifs de carrière, 📅 Agenda les compétitions et les cours, 💶 Compta tes tarifs et ton bilan. Bon jeu !',
};
type Key = keyof typeof fr;

const en: Partial<Record<Key, string>> = {
  'hud.open': 'Open',
  'hud.closed': 'Closed',
  'hud.blocked': 'Closed ⚠',
  'hud.skip': 'Skip to opening ⏭',
  'hud.save': 'Save',
  'hud.newGame': 'New game',
  'hud.saved': 'Game saved',
  'hud.week': 'Week',
  'hud.speedCustom': 'Any time multiplier from ×1 to ×{max}: type a number then Enter',
  'dock.messages': 'Messages',
  'dock.progress': 'Progress: career, pros, packs',
  'dock.settings': 'Settings: my gym, sound, display, language',
  'dock.agenda': 'Planner: competitions, classes, groups, events',
  'dock.staff': 'Staff: team, hiring, setting jobs, washing',
  'dock.finance': 'Finance: report, prices, members, bank',
  'dock.stats': 'Attendance and reviews',
  'dock.shop': 'Buy holds and packs',
  'dock.build': 'Build and furnish',
  'set.title': 'Settings',
  'set.gym': 'My gym',
  'set.name': 'Gym name',
  'set.rename': 'Rename',
  'set.sound': 'Sound',
  'set.master': 'Master volume',
  'set.sfx': 'Effects (till, falls, sends…)',
  'set.ambience': 'Ambience (clacking holds)',
  'set.musicSource': 'Music source',
  'set.music.generee': 'Game music',
  'set.music.fichiers': 'My files',
  'set.music.radio': 'Radio',
  'set.music.aucune': 'None',
  'set.music.pick': 'Choose audio files…',
  'set.music.files': '{n} track(s) playing (pick again after reloading the page)',
  'set.music.radioUrl': 'Or another radio (https stream address)',
  'set.music.error': 'Cannot play this music (invalid address or no connection).',
  'set.music': 'Music',
  'set.display': 'Display',
  'set.quality': 'Graphics quality',
  'set.quality.haute': 'High (shadows)',
  'set.quality.basse': 'Low (small PCs)',
  'set.uiScale': 'Interface size',
  'set.colorblind': 'Colour-blind aid: colour letter on problems',
  'set.lang': 'Language',
  'set.tutorial': 'Tutorial',
  'set.tutorial.show': 'Show the tutorial',
  'set.controls': 'Controls',
  'set.controls.1': '<b>Click</b>: select · <b>left drag</b>: pan the view',
  'set.controls.2': '<b>Wheel</b>: zoom · <b>middle drag</b> (or right drag): rotate',
  'set.controls.3': '<b>WASD / arrows</b>: move · <b>Q / E</b>: rotate',
  'set.controls.4': '<b>🏗️</b> (bottom right): build · <b>M</b> wall · <b>B</b> brushes · <b>X</b> demolish · <b>Esc</b>: cancel',
  'set.controls.5': '<b>Space</b>: pause · <b>1 / 2 / 3</b>: ×1 / ×3 / ×10 · “× …” field: any speed',
  'tuto.title': 'Tutorial',
  'tuto.hide': 'Hide the tutorial (restart it in ⚙️ Settings)',
  'tuto.finish': 'Finish the tutorial',
  'tuto.accueil.title': 'Build the front desk',
  'tuto.accueil.how': 'Click 🏗️ (bottom right), pick “Front desk” and drag the area near the entrance (the mat with your gym name). Customers pay there.',
  'tuto.pan.title': 'Build a wall with its mats',
  'tuto.pan.how': '🏗️ → “Boulder wall” (key M): pick a profile, then click against a building wall. Keep “Mats” ticked: without mats the wall stays closed.',
  'tuto.bloc.title': 'Set your first problem',
  'tuto.bloc.how': 'Click your wall → “🧗 Set problems”. Use “+ New problem”, pick a colour, place holds (start low, top high), then “✅ Finish and open”.',
  'tuto.clients.title': 'Welcome your first customers',
  'tuto.clients.how': 'The gym opens 10:00–23:00. At night use “Skip to opening ⏭” at the top, or speed up time (×10, or any multiplier in “× …”).',
  'tuto.dix.title': 'Open 10 problems of different colours',
  'tuto.dix.how': 'More problems in every colour (easy yellow to hard black) bring more people. Out of holds? 🛒 Shop.',
  'tuto.equipe.title': 'Hire your first employee',
  'tuto.equipe.how': '👷 Staff → Hiring: a desk employee is cheaper than temps, a setter sets problems for you (weekday mornings).',
  'tuto.bravo.title': 'Your gym is up and running!',
  'tuto.bravo.how': '⭐ Progress shows your career goals, 📅 Planner the competitions and classes, 💶 Finance your prices and report. Have fun!',
};

const DICTS: Record<Lang, Partial<Record<Key, string>>> = { fr, en };

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  const text = DICTS[settings.get().lang][key] ?? fr[key];
  return text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}

export const LANGS: { id: Lang; label: string }[] = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'English' },
];

/** Texte de l'interface : en anglais, la traduction indexée par le texte français ; les espaces autour sont gardés. */
export function tr(text: string): string {
  if (settings.get().lang === 'fr') return text;
  const core = text.trim();
  const en = translateFr(core);
  return en ? text.replace(core, en) : text;
}

/** Texte avec des valeurs : la phrase française et son équivalent anglais. */
export function L(fr: string, en: string): string {
  return settings.get().lang === 'fr' ? fr : en;
}
