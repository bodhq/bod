import { avatarUpload } from "@bod/api-client/media-formats.gen";

import { formatLocale, i18n } from "../i18n/runtime";

export const avatarAccept = avatarUpload.types.join(",");
const supported = new Set<string>(avatarUpload.types);

export function avatarDetails() {
  const locale = formatLocale(i18n.language);
  const names = new Set(
    avatarUpload.types.map((type) =>
      type
        .slice("image/".length)
        .toUpperCase()
        .replace(/^JPG$/, "JPEG")
        .replace(/^WEBP$/, "WebP"),
    ),
  );
  return {
    formats: new Intl.ListFormat(locale, { type: "disjunction" }).format(names),
    limit: new Intl.NumberFormat(locale).format(avatarUpload.limit / (1024 * 1024)),
  };
}

export function avatarError(file: Pick<File, "size" | "type">) {
  if (file.size > avatarUpload.limit) return i18n.t("core:profile.photoSizeError", avatarDetails());
  if (!supported.has(file.type)) return i18n.t("core:profile.photoTypeError", avatarDetails());
  return undefined;
}
