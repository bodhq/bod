// Vite zná závislosti jednotlivých vstupů a posílá jejich změny přes HMR.
// Které moduly se skutečně načtou a v jakém pořadí dál určuje katalog API.
const entries = import.meta.glob("../../../modules/*/web/src/{public.ts,module.ts,entry.tsx}");
const files = { public: "public.ts", definition: "module.ts", plugin: "entry.tsx" };

export function prepareRemotes() {
  return async function loadEntry<T>(id: string, entry: keyof typeof files) {
    const load = entries[`../../../modules/${id}/web/src/${files[entry]}`];
    if (!load) throw new Error(`Missing local module entry: ${id}/${entry}`);
    return (await load()) as T;
  };
}
