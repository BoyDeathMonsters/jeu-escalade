// Le minimum de Node utilisé par les tests (sans dépendre de @types/node).
declare module 'node:fs' {
  export function writeFileSync(path: string, data: string): void;
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function readdirSync(path: string): string[];
}
declare const process: { env: Record<string, string | undefined> };
