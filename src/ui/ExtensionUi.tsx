import { L, tr } from './i18n';
import { availableExtensions, floorOptions } from '../sim/extension';
import { FLOORS } from '../sim/levels';
import { isUnlocked, lockReason } from '../sim/career';
import type { Game } from '../sim/game';
import { formatMoney } from './format';
import { useModal } from './StatsUi';
import type { ToolController } from './tools';

/** Agrandissement du bâtiment (7.5) : louer la cellule voisine et abattre la cloison. */
export function ExtensionModal({ game, tools }: { game: Game; tools: ToolController }) {
  useModal();
  const b = game.state.building;
  const close = () => tools.ui.set({ extensionOpen: false });
  const options = availableExtensions(b.extensionsDone);
  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="modal report">
        <header>
          <h3>{tr("🏗️ Agrandir la salle")}</h3>
          <span class="muted">{tr("aujourd'hui ")}{b.widthM} × {b.depthM} {tr(" m · loyer ")}{formatMoney(b.rentPerMonthCents)} {tr(" / mois")}</span>
          <button class="icon" title={tr("Fermer (Échap)")} onClick={close}>✕</button>
        </header>
        {b.extension && <div class="alert warn">{tr("🚧 Travaux en cours : fin dans ")}{Math.max(0, b.extension.readyDay - game.state.time.day)} {tr(" jours.")}</div>}
        {options.length === 0 && <p class="muted">{tr("Plus d'agrandissement possible pour l'instant.")}</p>}
        {tools.ui.get().message && <p class="error-box">⚠ {tools.ui.get().message}</p>}
        {options.map((o) => (
          <div key={o.id} class="job">
            <div class="row">
              <b>{tr(o.label)}</b>
              <span>{formatMoney(o.costCents)}</span>
            </div>
            <div class="muted small">
              +{o.addWidthM * b.depthM} {tr(" m² jouables à l'est · loyer +")}{formatMoney(o.rentAddCents)} {tr(" / mois · ")}{o.days} {tr(" jours de travaux (la salle reste ouverte, le chantier est derrière la cloison). Les décors accrochés à la cloison sont décrochés à la fin.")}</div>
            {isUnlocked(game.state, `extension:${o.id}`) ? (
              <button class="primary" disabled={!!b.extension} onClick={() => tools.run({ type: 'extendBuilding', id: o.id }) && close()}>
                {tr("Lancer les travaux (")}{formatMoney(o.costCents)})
              </button>
            ) : (
              <p class="error">{lockReason(`extension:${o.id}`)}</p>
            )}
          </div>
        ))}
        <FloorOptions game={game} tools={tools} />
        <p class="muted small">{tr("Astuce : un emprunt (💶 Compta → Banque) aide à financer les grands travaux.")}</p>
      </div>
    </div>
  );
}

/** Étages (11.2) : construire un étage, puis l'agrandir au-dessus des agrandissements du dessous. */
function FloorOptions({ game, tools }: { game: Game; tools: ToolController }) {
  const b = game.state.building;
  const opts = floorOptions(game.state);
  const work = b.floorWork;
  const busy = !!work || !!b.extension;
  return (
    <section class="floors">
      <h4>🏢 {L('Étages', 'Floors')}</h4>
      {work && (
        <div class="alert warn">
          🚧 {L(`Étage ${work.level} : fin dans ${Math.max(0, work.readyDay - game.state.time.day)} jours`, `Floor ${work.level}: done in ${Math.max(0, work.readyDay - game.state.time.day)} days`)}
        </div>
      )}
      {!opts.length && !work && (
        <p class="muted small">
          {(b.floors?.length ?? 0) >= FLOORS.maxFloors
            ? L('Tous les étages sont construits.', 'All floors are built.')
            : L(`Un étage se construit après ${FLOORS.requiresExtensions} agrandissements du niveau du dessous.`, `A floor can be built after ${FLOORS.requiresExtensions} extensions of the level below.`)}
        </p>
      )}
      {opts.map((o) => (
        <div key={`${o.kind}-${o.level}`} class="job">
          <div class="row">
            <b>{o.kind === 'new' ? L(`Construire l'étage ${o.level}`, `Build floor ${o.level}`) : L(`Agrandir l'étage ${o.level} (${o.widthM} m)`, `Extend floor ${o.level} (${o.widthM} m)`)}</b>
            <span>{formatMoney(o.costCents)}</span>
          </div>
          <div class="muted small">
            {L(`${o.days} jours · loyer +${formatMoney(o.rentAddCents)}/mois · un escalier au niveau du dessous pour y monter`, `${o.days} days · rent +${formatMoney(o.rentAddCents)}/month · stairs on the level below to go up`)}
          </div>
          <button class="primary" disabled={busy} onClick={() => tools.run({ type: 'buildFloor', level: o.level })}>
            {L('Lancer les travaux', 'Start the works')} ({formatMoney(o.costCents)})
          </button>
        </div>
      ))}
    </section>
  );
}
