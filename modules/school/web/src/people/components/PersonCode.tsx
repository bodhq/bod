import { SupportingText, useTranslation } from "@bod/core";

// pro kod osoby, nezamenuj s nazvem uctu.
export function PersonCode({ code }: { code: string }) {
  const { t } = useTranslation("school");
  return (
    <SupportingText as="span" title={code}>
      {/^P-[a-f0-9]{32}$/i.test(code)
        ? t("people.endsWith", { code: code.slice(-8) })
        : t("people.shortCode", { code })}
    </SupportingText>
  );
}
