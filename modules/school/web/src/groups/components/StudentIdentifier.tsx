import { SupportingText, shortId, Tooltip } from "@bod/core";

// pro rozliseni zaku se stejnym jmenem, pouzij jen dostupne udaje.
export function StudentIdentifier({ value }: { value?: string }) {
  if (!value) return null;
  return (
    <Tooltip label={value}>
      <SupportingText as="span" className="wrap-anywhere">
        {/^P-[0-9a-f]{32}$/i.test(value) ? shortId(value) : value}
      </SupportingText>
    </Tooltip>
  );
}
