import { adviceFor, type Advice } from '../sim/advice';
import { ANNEXES } from '../sim/annexes';
import { COLOR_INFO } from '../sim/grades';
import type { Game } from '../sim/game';
import { L, tr } from './i18n';
import { useModal } from './StatsUi';
import type { ToolController } from './tools';

/** Conseils (12.15) : une ligne par conseil, son importance, et un bouton pour y aller. */
const ICON: Record<Advice['id'], string> = {
  overdraft: '💸',
  'no-desk': '🛎️',
  'no-wall': '🧗',
  colors: '🎨',
  'few-blocs': '🧗',
  incidents: '🔧',
  stale: '🕸️',
  grading: '🏷️',
  comfort: '🛋️',
  clean: '🧹',
  'desk-staff': '🛎️',
  setter: '🧗',
  crowded: '👥',
  wash: '🫧',
  questions: '🔔',
  'price-high': '💶',
  'price-low': '💶',
  annex: '✨',
  extension: '🏗️',
};

function text(a: Advice): string {
  switch (a.id) {
    case 'overdraft':
      return L('Tu es à découvert : vends moins cher que tu n’achètes, ou emprunte à la banque', 'You are overdrawn: spend less, or take a bank loan');
    case 'no-desk':
      return L('Construis un accueil : sans lui, la salle ne peut pas ouvrir', 'Build a front desk: without it the gym cannot open');
    case 'no-wall':
      return L('Il faut un pan avec ses tapis, accessible depuis l’entrée', 'You need a wall with mats, reachable from the entrance');
    case 'colors':
      return L(`Il manque des blocs ${a.colors.map((c) => tr(COLOR_INFO[c].label).toLowerCase()).join(', ')} : ces clients repartent déçus`, `Missing ${a.colors.map((c) => tr(COLOR_INFO[c].label).toLowerCase()).join(', ')} problems: those customers leave disappointed`);
    case 'few-blocs':
      return L(`Seulement ${a.n} blocs ouverts : vise au moins 15 à 20`, `Only ${a.n} problems open: aim for 15–20`);
    case 'incidents':
      return L(`${a.n} bloc(s) fermé(s) par une prise cassée ou tournée : répare-les`, `${a.n} problem(s) closed by a broken or spun hold: fix them`);
    case 'stale':
      return L(`Tes blocs ont ${a.weeks} semaines en moyenne : les habitués s’ennuient, change un secteur`, `Your problems are ${a.weeks} weeks old on average: regulars are bored, reset a sector`);
    case 'grading':
      return L('Beaucoup de blocs mal cotés : recote-les (🏷️) ou prends un ouvreur plus précis', 'Many problems are badly graded: relabel them (🏷️) or hire a more accurate setter');
    case 'comfort':
      return L('Ajoute des vestiaires et un coin repos : meilleure humeur, meilleurs avis', 'Add changing rooms and a rest area: better mood, better reviews');
    case 'clean':
      return L('Pose des brosses et embauche quelqu’un à l’entretien : salle plus propre, avis meilleurs', 'Add brushes and hire a cleaner: cleaner gym, better reviews');
    case 'desk-staff':
      return L('Un employé à l’accueil coûte moins cher que l’intérim et accueille mieux', 'A desk employee costs less than temps and welcomes better');
    case 'setter':
      return L('Un ouvreur salarié ouvre les blocs pour toi pendant que tu gères', 'A salaried setter sets problems for you while you manage');
    case 'crowded':
      return L(`Aux heures de pointe, ${a.perBloc} grimpeurs par bloc : ouvre plus de blocs ou construis un pan`, `At peak time, ${a.perBloc} climbers per problem: open more or build a wall`);
    case 'wash':
      return L('Beaucoup de prises sales : lance un lavage pour les récupérer', 'Lots of dirty holds: start a wash to get them back');
    case 'questions':
      return L(`${a.n} message(s) attendent ta réponse`, `${a.n} message(s) waiting for your answer`);
    case 'price-high':
      return L(`Ton entrée est ${a.pct} % plus chère que la normale : moins de visiteurs`, `Your entry is ${a.pct} % above normal: fewer visitors`);
    case 'price-low':
      return L(`Ton entrée est ${a.pct} % moins chère que la normale : tu perds de l’argent`, `Your entry is ${a.pct} % below normal: you are losing money`);
    case 'annex':
      return L(`Tu as de quoi construire : ${tr(ANNEXES[a.annex]!.label)}`, `You can afford: ${tr(ANNEXES[a.annex]!.label)}`);
    case 'extension':
      return L(`Tu as de quoi t’agrandir : ${tr(a.label)}`, `You can afford to extend: ${tr(a.label)}`);
  }
}

function go(a: Advice, game: Game, tools: ToolController): (() => void) | null {
  const firstWall = game.state.gym.walls.find((w) => w.mats) ?? game.state.gym.walls[0];
  const close = () => tools.ui.set({ adviceOpen: false });
  const then = (f: () => void) => () => {
    close();
    f();
  };
  switch (a.id) {
    case 'no-desk':
      return then(() => tools.setTool('zone', 'accueil'));
    case 'no-wall':
    case 'crowded':
      return then(() => tools.setTool('wall'));
    case 'colors':
    case 'few-blocs':
    case 'grading':
      return firstWall ? then(() => tools.openEditor(firstWall.id)) : null;
    case 'stale':
      return then(() => tools.ui.set({ staffOpen: 'chantiers' }));
    case 'incidents': {
      const b = game.state.gym.blocs.find((x) => x.incident);
      return b ? then(() => tools.select({ kind: 'wall', id: b.wallId })) : null;
    }
    case 'comfort':
      return then(() => tools.setTool('zone', game.state.gym.zones.some((z) => z.type === 'vestiaire') ? 'repos' : 'vestiaire'));
    case 'clean':
      return then(() => tools.setTool('decor'));
    case 'desk-staff':
    case 'setter':
      return then(() => tools.ui.set({ staffOpen: 'recrutement' }));
    case 'wash':
      return then(() => tools.ui.set({ staffOpen: 'lavage' }));
    case 'questions':
      return then(() => tools.ui.set({ inboxOpen: true }));
    case 'overdraft':
    case 'price-high':
    case 'price-low':
      return then(() => tools.ui.set({ financeOpen: true }));
    case 'annex':
      return then(() => tools.setTool('zone', a.annex));
    case 'extension':
      return then(() => tools.ui.set({ extensionOpen: true }));
  }
}

export function AdviceModal({ game, tools }: { game: Game; tools: ToolController }) {
  useModal();
  const list = adviceFor(game.state);
  const close = () => tools.ui.set({ adviceOpen: false });
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal report advice">
        <header>
          <h3>💡 {L('Conseils', 'Tips')}</h3>
          <button class="icon" title={tr('Fermer (Échap)')} onClick={close}>✕</button>
        </header>
        {list.length === 0 && <p class="muted">{L('Rien à signaler : ta salle tourne bien 👌', 'All good: your gym is running well 👌')}</p>}
        <ul class="advice-list">
          {list.map((a, i) => {
            const action = go(a, game, tools);
            return (
              <li key={i} class={a.impact}>
                <span class="ico">{ICON[a.id]}</span>
                <span class="txt">{text(a)}</span>
                {action && <button onClick={action}>{L('Y aller', 'Go')}</button>}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/** Nombre de conseils importants (pastille sur le bouton 💡). */
export function urgentAdvice(game: Game): number {
  return adviceFor(game.state).filter((a) => a.impact === 'fort').length;
}
