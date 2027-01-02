import { avatarUpload } from "@bod/api-client/media-formats.gen";
import { avatarAccept, avatarDetails, avatarError } from "@core/account/avatar-policy";
import { i18n } from "@core/i18n/runtime";
import { expect, it } from "vitest";

it("keeps the picker and size check aligned with generated avatar formats", async () => {
  expect(avatarAccept.split(",")).toEqual(avatarUpload.types);
  for (const type of avatarUpload.types)
    expect(avatarError({ type, size: avatarUpload.limit })).toBeUndefined();
  const previous = i18n.language;
  try {
    for (const language of ["cs", "en"]) {
      await i18n.changeLanguage(language);
      const details = avatarDetails();
      expect(avatarError({ type: "text/plain", size: 1 })).toContain(details.formats);
      expect(avatarError({ type: avatarUpload.types[0], size: avatarUpload.limit + 1 })).toContain(
        details.limit,
      );
      expect(i18n.t("core:access.photoDescription", details)).not.toContain("{{");
    }
  } finally {
    await i18n.changeLanguage(previous);
  }
});
