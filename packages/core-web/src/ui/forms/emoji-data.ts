import type { EmojiData, EmojiDataResolver } from "frimousse";

import { i18n } from "../../i18n/runtime";

interface RawEmoji {
  emoji: string;
  label: string;
  group?: number;
  order?: number;
  version: number;
  tone?: number | number[];
  tags?: string[];
  skins?: RawEmoji[];
}

interface Annotation {
  tts?: string[];
  default?: string[];
}

const toneKeys = ["light", "medium-light", "medium", "medium-dark", "dark"] as const;
const groupKeys = [
  "faces",
  "people",
  "components",
  "nature",
  "food",
  "travel",
  "activities",
  "objects",
  "symbols",
  "flags",
] as const;
const normalize = (value: string) => value.replace(/[\uFE0E\uFE0F]/gu, "");
const searchText = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "");

// vlastni zdroj dat obchazi filtr Frimousse, staci zmerit jeden oblicej z kazde verze
function firstUnsupportedVersion(data: RawEmoji[]) {
  if (typeof document === "undefined") return Infinity;
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return Infinity;
  context.font = "24px sans-serif";
  const missing = context.measureText("\u{10ffff}");
  const supported = (emoji: string) => {
    const glyph = context.measureText(emoji);
    return (
      glyph.width !== missing.width ||
      glyph.actualBoundingBoxAscent !== missing.actualBoundingBoxAscent
    );
  };
  if (!supported("😀")) return Infinity;
  const versions = new Map<number, string>();
  for (const { group, version, emoji } of data) {
    if (group === 0 && !versions.has(version) && Array.from(emoji).length === 1)
      versions.set(version, emoji);
  }
  const unsupported = [...versions].filter(([, emoji]) => !supported(emoji));
  return Math.min(...unsupported.map(([version]) => version));
}

export const resolveEmojiData: EmojiDataResolver = async (requestedLocale) => {
  const locale = requestedLocale.startsWith("cs") ? "cs" : "en";
  const t = i18n.getFixedT(locale, "core");
  const [data, primary, derived] = await Promise.all([
    import("emojibase-data/en/data.json"),
    locale === "cs" ? import("cldr-annotations-full/annotations/cs/annotations.json") : undefined,
    locale === "cs"
      ? import("cldr-annotations-derived-full/annotationsDerived/cs/annotations.json")
      : undefined,
  ]);
  const raw = data.default as RawEmoji[];
  const firstUnsupported = firstUnsupportedVersion(raw);
  const annotations =
    locale === "cs"
      ? new Map(
          Object.entries({
            ...(primary?.default.annotations.annotations as Record<string, Annotation>),
            ...(derived?.default.annotationsDerived.annotations as Record<string, Annotation>),
          }).map(([emoji, value]) => [normalize(emoji), value]),
        )
      : new Map<string, Annotation>();
  const skinTones = Object.fromEntries(
    toneKeys.map((key) => [key, t(`emoji.tones.${key}`)]),
  ) as EmojiData["skinTones"];
  const emojis = new Map<string, EmojiData["emojis"][number]>();
  for (const base of raw) {
    if (base.group === undefined || base.group === 2 || base.version >= firstUnsupported) continue;
    const baseName =
      annotations.get(normalize(base.emoji))?.tts?.[0] ??
      (locale === "en" ? base.label : base.emoji);
    for (const entry of [base, ...(base.skins ?? [])]) {
      if (entry.version >= firstUnsupported || Array.from(entry.emoji).length > 32) continue;
      const annotation = annotations.get(normalize(entry.emoji));
      const tones = (Array.isArray(entry.tone) ? entry.tone : entry.tone ? [entry.tone] : [])
        .map((tone) => toneKeys[tone - 1])
        .filter((tone) => tone !== undefined)
        .map((tone) => skinTones[tone]);
      const label =
        annotation?.tts?.[0] ??
        (locale === "en"
          ? entry.label
          : tones.length
            ? t("emoji.variant", { name: baseName, tones: tones.join(", ") })
            : baseName);
      const tags = [
        label,
        entry.label,
        entry.emoji,
        ...(annotation?.default ?? []),
        ...(base.tags ?? []),
      ];
      emojis.set(entry.emoji, {
        emoji: entry.emoji,
        label,
        tags: [...new Set([...tags, ...tags.map(searchText)])],
        category: base.group,
        version: entry.version,
      });
    }
  }
  return {
    locale,
    emojis: [...emojis.values()],
    categories: groupKeys.map((key, index) => ({ index, label: t(`emoji.groups.${key}`) })),
    skinTones,
  };
};
