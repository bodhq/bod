export type MessageShape<T> = { [K in keyof T]: string };

type Dictionary = Record<string, string>;
type Pair = { cs: Dictionary; en: Dictionary };
type Combined<T extends readonly Pair[]> = T extends readonly [
  infer First extends Pair,
  ...infer Rest extends Pair[],
]
  ? First["cs"] & Combined<Rest>
  : unknown;

// doslovne typy ceskych textu umoznuji kontrolovat parametry prekladu
export function mergeMessages<const T extends readonly Pair[]>(...parts: T) {
  const cs: Dictionary = {};
  const en: Dictionary = {};
  for (const part of parts) {
    if (import.meta.env?.DEV) {
      for (const key of Object.keys(part.cs)) {
        if (Object.hasOwn(cs, key)) throw new Error(`Duplicate translation key: ${key}`);
      }
    }
    Object.assign(cs, part.cs);
    Object.assign(en, part.en);
  }
  return { cs: cs as Combined<T>, en: en as MessageShape<Combined<T>> };
}
