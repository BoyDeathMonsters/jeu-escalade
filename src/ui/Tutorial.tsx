import { useEffect, useRef, useState } from 'preact/hooks';
import type { Game } from '../sim/game';
import type { GameState } from '../sim/state';
import { isOpen } from '../sim/time';
import { settings } from './settings';
import { useStore } from './store';
import { L, t } from './i18n';
import type { ToolController, UiState } from './tools';

/**
 * Tutoriel guidé (10.1, refait en 12.9) : chaque étape est découpée en petites actions, et une bulle
 * avec une flèche se place à côté de ce qu'il faut cliquer (bouton, menu ou endroit de la salle).
 * Chaque étape se valide toute seule dès qu'elle est faite ; on peut le masquer et le relancer dans ⚙️.
 */
interface Step {
  title: string;
  done: (s: GameState) => boolean;
  /** L'action à faire maintenant, selon ce qui est ouvert à l'écran. */
  action: (s: GameState, ui: UiState) => Action;
}

type Target = { sel: string } | { world: [number, number, number] } | null;
interface Action {
  text: string;
  target: Target;
}

/** Preact 11 n'ajoute plus « px » aux nombres dans les styles. */
const px = (n: number) => `${Math.round(n)}px`;
const BW = 250;
const menuOpen = () => !!document.querySelector('.dock-menu');
const firstWall = (s: GameState) => s.gym.walls.find((w) => w.mats) ?? s.gym.walls[0];
const wallPoint = (s: GameState): [number, number, number] => {
  const w = firstWall(s);
  return w ? [w.x, 1.6, w.z] : [s.building.widthM / 2, 1.6, 1];
};

const steps = (): Step[] => [
  {
    title: t('tuto.accueil.title'),
    done: (s) => s.gym.zones.some((z) => z.type === 'accueil'),
    action: (s, ui) =>
      ui.tool === 'zone' && ui.zoneType === 'accueil'
        ? { text: L('Clique-glisse ici pour tracer l’accueil, près de l’entrée', 'Click and drag here to draw the front desk, near the entrance'), target: { world: [s.building.entrance.x, 0, s.building.entrance.z - 2.5] } }
        : menuOpen()
          ? { text: L('Choisis « Accueil »', 'Pick “Front desk”'), target: { sel: '[data-tuto="menu-accueil"]' } }
          : { text: L('Ouvre le menu Construire', 'Open the Build menu'), target: { sel: '[data-tuto="build"]' } },
  },
  {
    title: t('tuto.pan.title'),
    done: (s) => s.gym.walls.some((w) => w.mats),
    action: (s, ui) =>
      ui.tool === 'wall'
        ? { text: L('Clique contre le mur du fond pour poser le pan', 'Click against the back wall to place the wall'), target: { world: [Math.min(6, s.building.widthM * 0.3), 0, 1] } }
        : menuOpen()
          ? { text: L('Choisis « Pan de bloc »', 'Pick “Boulder wall”'), target: { sel: '[data-tuto="menu-wall"]' } }
          : { text: L('Ouvre le menu Construire', 'Open the Build menu'), target: { sel: '[data-tuto="build"]' } },
  },
  {
    title: t('tuto.bloc.title'),
    done: (s) => s.gym.blocs.some((b) => b.status === 'open'),
    action: (s, ui) =>
      ui.editor
        ? { text: L('Maintiens ce bouton 10 s : le bloc s’ouvre tout seul', 'Hold this button 10 s: the problem sets itself'), target: { sel: '[data-tuto="quick-set"]' } }
        : ui.selection?.kind === 'wall'
          ? { text: L('Ouvre des blocs sur ce pan', 'Set problems on this wall'), target: { sel: '[data-tuto="open-editor"]' } }
          : { text: L('Clique sur ton pan', 'Click your wall'), target: { world: wallPoint(s) } },
  },
  {
    title: t('tuto.clients.title'),
    done: (s) => (s.career?.totals.visitors ?? 0) > 0 || s.stats.days.some((d) => d.entries > 0),
    action: (s) =>
      isOpen(s.time.minute)
        ? { text: L('Accélère le temps pour voir arriver les clients', 'Speed up time to see customers arrive'), target: { sel: '[data-tuto="speed-10"]' } }
        : { text: L('La salle est fermée la nuit : passe à 10 h', 'The gym is closed at night: skip to 10:00'), target: { sel: '[data-tuto="skip"]' } },
  },
  {
    title: t('tuto.dix.title'),
    done: (s) => s.gym.blocs.filter((b) => b.status === 'open').length >= 10,
    action: (s, ui) =>
      ui.editor
        ? { text: L('Choisis une autre couleur, puis maintiens le bouton', 'Pick another colour, then hold the button'), target: { sel: '[data-tuto="quick-set"]' } }
        : ui.selection?.kind === 'wall'
          ? { text: L('Ouvre d’autres blocs, de toutes les couleurs', 'Set more problems, in every colour'), target: { sel: '[data-tuto="open-editor"]' } }
          : { text: L('Clique sur ton pan', 'Click your wall'), target: { world: wallPoint(s) } },
  },
  {
    title: t('tuto.equipe.title'),
    done: (s) => s.staff.employees.length > 0,
    action: (_s, ui) =>
      ui.staffOpen === 'recrutement'
        ? { text: L('Embauche quelqu’un (l’accueil coûte moins cher que l’intérim)', 'Hire someone (a desk employee is cheaper than temps)'), target: { sel: '[data-tuto="hire"]' } }
        : ui.staffOpen
          ? { text: L('Va dans Recrutement', 'Go to Hiring'), target: { sel: '[data-tuto="tab-recrutement"]' } }
          : { text: L('Ouvre le Personnel', 'Open Staff'), target: { sel: '[data-tuto="staff"]' } },
  },
];

interface Placed {
  x: number;
  y: number;
  /** Rectangle visé (pour l'anneau qui pulse). */
  ring: { x: number; y: number; w: number; h: number } | null;
  /** Où se met la bulle par rapport à la cible. */
  side: 'above' | 'below' | 'left';
}

export function Tutorial({ game, tools }: { game: Game; tools: ToolController }) {
  const st = useStore(settings);
  const ui = useStore(tools.ui);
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

  // Pendant une autre construction (déplacer, démolir, une annexe…), la bulle se fait discrète
  const elsewhere = ui.tool !== 'select' && !(ui.tool === 'zone' && ui.zoneType === 'accueil' && current === 0) && !(ui.tool === 'wall' && current === 1);
  const action = !allDone && !elsewhere ? list[current]!.action(s, ui) : null;
  const [placed, setPlaced] = useState<Placed | null>(null);
  const actionRef = useRef(action);
  actionRef.current = action;
  const show = st.tutorial && !allDone && !bravo;

  // La bulle suit sa cible à chaque image (la caméra bouge, les menus s'ouvrent)
  useEffect(() => {
    if (!show) return;
    let raf = 0;
    let last = '';
    const loop = () => {
      const a = actionRef.current;
      let p: Placed | null = null;
      if (a?.target && 'sel' in a.target) {
        const el = document.querySelector(a.target.sel);
        const r = el?.getBoundingClientRect();
        if (r && r.width > 0) {
          const ring = { x: r.left, y: r.top, w: r.width, h: r.height };
          // À droite de l'écran (menus, dock) : la bulle se met à gauche pour ne rien cacher
          if (r.right > window.innerWidth * 0.6 && r.left > BW + 40) p = { x: r.left, y: r.top + r.height / 2, ring, side: 'left' };
          else if (r.top + r.height / 2 < window.innerHeight / 2) p = { x: r.left + r.width / 2, y: r.bottom, ring, side: 'below' };
          else p = { x: r.left + r.width / 2, y: r.top, ring, side: 'above' };
        }
      } else if (a?.target && 'world' in a.target) {
        const q = tools.worldToScreen(...a.target.world);
        if (q.visible) p = { x: q.x, y: q.y - 8, ring: { x: q.x - 22, y: q.y - 22, w: 44, h: 44 }, side: 'above' };
      }
      if (document.querySelector('.start-screen')) p = null; // la page d'accueil passe avant
      const key = JSON.stringify(p);
      if (key !== last) {
        last = key;
        setPlaced(p);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [show, tools]);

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
  const left = !placed ? 0 : placed.side === 'left' ? placed.x - BW - 18 : Math.max(8, Math.min(window.innerWidth - BW - 8, placed.x - BW / 2));
  const arrowX = placed && placed.side !== 'left' ? Math.max(14, Math.min(BW - 14, placed.x - left)) : 0;
  const pos =
    !placed
      ? {}
      : placed.side === 'left'
        ? { top: px(placed.y), transform: 'translateY(-50%)' }
        : placed.side === 'below'
          ? { top: px(placed.y + 14) }
          : { bottom: px(window.innerHeight - placed.y + 14) };
  return (
    <>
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
        {action && !placed && <p class="how">{action.text}</p>}
      </section>
      {action && placed && (
        <>
          {placed.ring && <div class="tuto-ring" style={{ left: px(placed.ring.x - 6), top: px(placed.ring.y - 6), width: px(placed.ring.w + 12), height: px(placed.ring.h + 12) }} />}
          <div
            class={`tuto-bubble ${placed.side}`}
            style={{ left: px(left), width: px(BW), ...pos }}
          >
            {action.text}
            <i class="tuto-arrow" style={placed.side === 'left' ? {} : { left: px(arrowX) }} />
          </div>
        </>
      )}
    </>
  );
}
