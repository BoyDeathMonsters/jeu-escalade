import { tr } from './i18n';
import { availableExtensions } from '../sim/extension';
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
        <p class="muted small">{tr("Astuce : un emprunt (💶 Compta → Banque) aide à financer les grands travaux.")}</p>
      </div>
    </div>
  );
}
