const graphemes = typeof Intl.Segmenter === "function" ? new Intl.Segmenter() : undefined;
const emoji =
  /^(?:\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})|\p{Emoji_Presentation}|[#*0-9]\uFE0F?\u20E3)/u;

// vlajky, odstiny pleti i rodiny spojene pres ZWJ pocitame jako jeden znak
export function standaloneEmojiCount(body: string): number {
  if (!graphemes || !emoji.test(body.trimStart())) return 0;
  let count = 0;
  for (const { segment } of graphemes.segment(body)) {
    if (!segment.trim()) continue;
    if (!emoji.test(segment) || segment.includes("\uFE0E") || count === 5) return 0;
    count++;
  }
  return count;
}
