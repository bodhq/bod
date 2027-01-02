// MediaPreview counts Unicode code points. The schema does not yet expose the limit.
const previewCharacters = 8_000;
const maxBytesPerCodePoint = 4;
const utf8BomBytes = 3;

export async function readTextPreview(file: Blob) {
  // Read one extra byte even when every character uses four bytes and a BOM is present.
  const bytes = utf8BomBytes + previewCharacters * maxBytesPerCodePoint + 1;
  const text = await file.slice(0, bytes).text();
  const characters = Array.from(text);
  return {
    text: characters.slice(0, previewCharacters).join(""),
    truncated: characters.length > previewCharacters,
  };
}
