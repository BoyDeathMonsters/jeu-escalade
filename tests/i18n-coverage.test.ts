import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { translateFr } from '../src/ui/i18n-dyn';

/** Chaque texte fixe de l'interface passé à tr() ou à L() a sa traduction anglaise. */
describe("couverture de l'anglais (10.4)", () => {
  it('tous les tr("…") des panneaux sont traduits', () => {
    const missing: string[] = [];
    for (const f of readdirSync('src/ui').filter((x) => (x.endsWith('.tsx') || x.endsWith('.ts')) && !x.startsWith('i18n'))) {
      const src = readFileSync(`src/ui/${f}`, 'utf8');
      for (const m of src.matchAll(/\btr\(\s*(["'])((?:(?!\1)[^\\n])+)\1\s*\)/g)) {
        const text = m[2]!.trim();
        if (/[a-zà-ÿ]/i.test(text) && !translateFr(text)) missing.push(`${f}: ${text}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
