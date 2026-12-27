// Poradi od vychozi barvy pres odlesky skla, pak doplnky a neutralni volba.
const glass = ["lime", "mint", "cyan", "purple"] as const;
const additional = ["pink", "orange", "yellow"] as const;

export const accentOptions = [...glass, ...additional, "neutral"] as const;
