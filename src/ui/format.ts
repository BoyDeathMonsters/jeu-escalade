const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/** Centimes → « 120 000 € ». */
export function formatMoney(cents: number): string {
  return euros.format(Math.round(cents / 100));
}
