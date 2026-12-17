import type { FormVersionRead, ResponseRead } from "@bod/api-client";

import { request } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

export type FieldResults = {
  total: number;
  counts: Map<string, number>;
  comments: { id: string; text: string }[];
};

export function useFormResults(form: FormVersionRead) {
  return useQuery({
    queryKey: ["forms", "results", form.id, form.revision],
    enabled: !!form.can_manage,
    queryFn: async ({ signal }) => {
      const fields = new Map<string, FieldResults>(
        form.fields.map((field) => [
          field.id,
          { total: 0, counts: new Map<string, number>(), comments: [] },
        ]),
      );
      const seen = new Set<string>();
      const limit = 100;
      for (let offset = 0; ; offset += limit) {
        const page = await request<ResponseRead[]>(
          "GET",
          `/api/v1/forms/versions/${form.id}/responses`,
          { signal, query: { status: "submitted", limit, offset } },
        );
        for (const row of page) {
          if (row.status === "withdrawn" || seen.has(row.id)) continue;
          seen.add(row.id);
          for (const field of form.fields) {
            const value = row.answers[field.id];
            const summary = fields.get(field.id);
            if (
              !summary ||
              value == null ||
              value === "" ||
              (Array.isArray(value) && value.length === 0)
            )
              continue;
            summary.total += 1;
            if (field.type === "text") summary.comments.push({ id: row.id, text: String(value) });
            else
              for (const item of new Set(Array.isArray(value) ? value : [value])) {
                const key = String(item);
                summary.counts.set(key, (summary.counts.get(key) ?? 0) + 1);
              }
          }
        }
        if (page.length < limit) break;
      }
      return { fields, total: seen.size };
    },
  });
}
