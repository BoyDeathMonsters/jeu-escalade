const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/** Centimes → « 120 000 € ». */
export function formatMoney(cents: number): string {
  return euros.format(Math.round(cents / 100));
}

const exact = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Prix au centime près quand il y en a : « 3,50 € », « 14 € ». */
export function formatPrice(cents: number): string {
  return cents % 100 === 0 ? formatMoney(cents) : exact.format(cents / 100);
}
