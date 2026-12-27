import { zSupplementInput, zSupplementRow } from "@bod/api-client/zod.gen";
import { z } from "zod";

const schema = zSupplementInput.strict().and(
  z.object({
    po_026: z.array(zSupplementRow.strict()).optional(),
    ssa_026: z.array(zSupplementRow.strict()).optional(),
  }),
);

export function parseSupplements(text: string) {
  const input: unknown = JSON.parse(text);
  const data = schema.parse(input);
  const rows = [...(data.po_026 ?? []), ...(data.ssa_026 ?? [])];
  if (!rows.length) throw new TypeError();
  return data;
}
