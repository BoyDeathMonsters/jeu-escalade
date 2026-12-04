import { tr } from './i18n';
import { useEffect, useState } from 'preact/hooks';
import type { Game } from '../sim/game';
import { COLOR_INFO, describeRange, GRADE_COLORS, type GradeColor } from '../sim/grades';
import { HOLD_MODELS, HOLD_TYPE_INFO, HOLD_TYPES, holdModel, PACKS, packValueCents, stockOf, stockTotal, type HoldType } from '../sim/holds';
import { formatMoney } from './format';
import { HoldIcon } from './HoldIcon';
import { useStore } from './store';
import type { ToolController } from './tools';
import { holdsPrice, modifierValue } from '../sim/agenda';

/** Boutique de prises : packs et vente à l'unité, dans la couleur choisie. */
export function Shop({ game, tools }: { game: Game; tools: ToolController }) {
  const ui = useStore(tools.ui);
  const activeBloc = ui.editor?.blocId ? game.state.gym.blocs.find((b) => b.id === ui.editor?.blocId) : undefined;
  const [color, setColor] = useState<GradeColor>(activeBloc?.color ?? 'bleu');
  const [tab, setTab] = useState<'packs' | 'unit'>('packs');
  const [type, setType] = useState<HoldType | 'all'>('all');
  const [qty, setQty] = useState(5);
  const [done, setDone] = useState<string | null>(null);
  const stock = game.state.gym.holdStock;
  const price = (cents: number) => holdsPrice(game.state, cents);
  const promo = modifierValue(game.state, 'holdsPrice');

  useEffect(() => {
    document.body.classList.add('modal-open');
    return () => {
      if (!tools.ui.get().editor) document.body.classList.remove('modal-open');
    };
  }, []);

  const buy = (cmd: Parameters<Game['dispatch']>[0], label: string) => {
    if (tools.run(cmd)) setDone(`✅ ${label}`);
    else setDone(null);
  };
  const models = HOLD_MODELS.filter((m) => type === 'all' || m.type === type);
  const colorStock = HOLD_MODELS.reduce((s, m) => s + stockOf(stock, m.id, color), 0);

  return (
    <div class="modal-backdrop" onClick={(e) => e.target === e.currentTarget && tools.setShop(false)}>
      <div class="modal shop">
        <header>
          <h3>{tr("🛒 Boutique de prises")}</h3>
          <span class="muted">{tr("Trésorerie : ")}<b>{formatMoney(game.state.gym.money)}</b> {tr(" · stock total : ")}{stockTotal(stock)} {tr(" prises")}{promo < 1 && <b class="promo"> {tr(" · 🏷️ promo fournisseur −")}{Math.round((1 - promo) * 100)} %</b>}</span>
          <button class="icon" title={tr("Fermer (Échap)")} onClick={() => tools.setShop(false)}>✕</button>
        </header>

        <div class="shop-bar">
          <div class="colors">
            {GRADE_COLORS.map((c) => (
              <button key={c} class={`swatch ${color === c ? 'active' : ''}`} title={tr(COLOR_INFO[c].label)} style={{ background: COLOR_INFO[c].hex }} onClick={() => setColor(c)} />
            ))}
          </div>
          <span>
            <b>{tr(COLOR_INFO[color].label)}</b> <span class="muted">({describeRange(game.state.gym.gradeScale, color)}) · {colorStock} {tr(" en stock")}</span>
          </span>
          <span class="tabs">
            <button class={tab === 'packs' ? 'active' : ''} onClick={() => setTab('packs')}>{tr("Packs")}</button>
            <button class={tab === 'unit' ? 'active' : ''} onClick={() => setTab('unit')}>{tr("À l'unité")}</button>
          </span>
        </div>

        {tab === 'packs' ? (
          <div class="shop-grid">
            {PACKS.map((p) => {
              const value = packValueCents(p);
              const count = p.items.reduce((s, it) => s + it.qty, 0);
              return (
                <article key={p.id} class="shop-item">
                  <div class="icons">
                    {p.items.slice(0, 4).map((it) => <HoldIcon key={it.model} type={holdModel(it.model).type} color={color} size={28} />)}
                  </div>
                  <b>{p.name} ×{count}</b>
                  <span class="muted small">{p.items.map((it) => `${it.qty} ${holdModel(it.model).name.toLowerCase()}`).join(', ')}</span>
                  <div class="price">
                    {formatMoney(price(p.priceCents))} <s class="muted">{formatMoney(value)}</s>
                  </div>
                  <button class="primary" disabled={price(p.priceCents) > game.state.gym.money} onClick={() => buy({ type: 'buyPack', pack: p.id, color }, `${p.name} ${tr(COLOR_INFO[color].label).toLowerCase()} acheté`)}>
                    {tr("Acheter")}</button>
                </article>
              );
            })}
          </div>
        ) : (
          <>
            <div class="shop-filters">
              <button class={type === 'all' ? 'active' : ''} onClick={() => setType('all')}>{tr("Toutes")}</button>
              {HOLD_TYPES.map((t) => (
                <button key={t} class={type === t ? 'active' : ''} onClick={() => setType(t)}>{HOLD_TYPE_INFO[t].label}</button>
              ))}
              <span class="qty">
                {tr("Quantité :")}{[1, 5, 10].map((q) => (
                  <button key={q} class={qty === q ? 'active' : ''} onClick={() => setQty(q)}>{q}</button>
                ))}
              </span>
            </div>
            <div class="shop-list">
              {models.map((m) => (
                <div key={m.id} class="shop-row">
                  <HoldIcon type={m.type} color={color} size={30} />
                  <span class="name">
                    <b>{m.name}</b>
                    <span class="muted small">{HOLD_TYPE_INFO[m.type].label} · {m.size} · {m.widthCm} {tr(" cm")}</span>
                  </span>
                  <span class="muted small">{tr("stock ")}{stockOf(stock, m.id, color)}</span>
                  <span class="price">{formatMoney(price(m.priceCents))}</span>
                  <button class="primary" disabled={price(m.priceCents * qty) > game.state.gym.money} onClick={() => buy({ type: 'buyHolds', model: m.id, color, qty }, `${qty} × ${m.name} acheté${qty > 1 ? 's' : ''}`)}>
                    +{qty} ({formatMoney(price(m.priceCents * qty))})
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
        <footer>{ui.message ? <span class="error">⚠ {ui.message}</span> : done && <span class="ok">{done}</span>}</footer>
      </div>
    </div>
  );
}
