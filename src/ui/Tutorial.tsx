import { useEffect, useRef, useState } from 'preact/hooks';
import type { Game } from '../sim/game';
import type { GameState } from '../sim/state';
import { settings } from './settings';
import { useStore } from './store';
import { t } from './i18n';

/**
 * Tutoriel guidé (10.1) : une carte d'étapes en bas à gauche. Chaque étape se valide toute seule
 * dès qu'elle est faite dans la partie ; on peut le masquer (et le relancer dans ⚙️ Paramètres).
 */
interface Step {
  title: string;
  how: string;
  done: (s: GameState) => boolean;
}

const steps = (): Step[] => [
  { title: t('tuto.accueil.title'), how: t('tuto.accueil.how'), done: (s) => s.gym.zones.some((z) => z.type === 'accueil') },
  { title: t('tuto.pan.title'), how: t('tuto.pan.how'), done: (s) => s.gym.walls.some((w) => w.mats) },
  { title: t('tuto.bloc.title'), how: t('tuto.bloc.how'), done: (s) => s.gym.blocs.some((b) => b.status === 'open') },
  { title: t('tuto.clients.title'), how: t('tuto.clients.how'), done: (s) => (s.career?.totals.visitors ?? 0) > 0 || s.stats.days.some((d) => d.entries > 0) },
  { title: t('tuto.dix.title'), how: t('tuto.dix.how'), done: (s) => s.gym.blocs.filter((b) => b.status === 'open').length >= 10 },
  { title: t('tuto.equipe.title'), how: t('tuto.equipe.how'), done: (s) => s.staff.employees.length > 0 },
];

export function Tutorial({ game }: { game: Game }) {
  const st = useStore(settings);
  const list = steps();
  const s = game.state;
  const doneCount = list.filter((x) => x.done(s)).length;
  const current = list.findIndex((x) => !x.done(s));
  const allDone = current < 0;
  // Une partie déjà avancée n'affiche pas le tutoriel ; il félicite seulement si on le termine en jouant
  const wasDone = useRef(allDone);
  const [bravo, setBravo] = useState(false);
  useEffect(() => {
    if (allDone && !wasDone.current) setBravo(true);
    wasDone.current = allDone;
  }, [allDone]);
  if (!st.tutorial || (allDone && !bravo)) return null;
  const close = () => {
    setBravo(false);
    settings.set({ tutorial: false });
  };
  if (bravo)
    return (
      <section class="tutorial done">
        <b>🎉 {t('tuto.bravo.title')}</b>
        <p>{t('tuto.bravo.how')}</p>
        <button class="primary" onClick={close}>{t('tuto.finish')}</button>
      </section>
    );
  const step = list[current]!;
  return (
    <section class="tutorial">
      <header>
        <b>🎓 {t('tuto.title')}</b>
        <span class="muted small">{doneCount + 1} / {list.length}</span>
        <button class="icon" title={t('tuto.hide')} onClick={close}>✕</button>
      </header>
      <ol class="steps">
        {list.map((x, i) => (
          <li key={i} class={i < current ? 'ok' : i === current ? 'now' : ''}>{i < current ? '✅' : i === current ? '👉' : '⬜'} {x.title}</li>
        ))}
      </ol>
      <p class="how">{step.how}</p>
    </section>
  );
}
