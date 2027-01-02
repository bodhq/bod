import type { FormVersionRead } from "@bod/api-client";

import { PAGE_SIZE } from "@bod/core";
import { useQuery } from "@tanstack/react-query";

import { formApi } from "../../library/api";
import { blank, readAnswers, visibleFields } from "../../responses/answers";

export type FieldResults = {
  total: number;
  counts: Map<string, number>;
  comments: { id: string; value: unknown }[];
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
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const page = await formApi.submitted(form.id, offset, signal);
        for (const row of page) {
          if (row.status === "withdrawn" || seen.has(row.id)) continue;
          seen.add(row.id);
          const answers = readAnswers(row.answers);
          for (const field of visibleFields(form.fields, answers)) {
            if (!Object.hasOwn(answers, field.id)) continue;
            const value = answers[field.id];
            const summary = fields.get(field.id);
            if (!summary || blank(value)) continue;
            summary.total += 1;
            if (!["boolean", "choice", "multiple_choice", "rating"].includes(field.type))
              summary.comments.push({ id: row.id, value });
            else
              for (const item of new Set(Array.isArray(value) ? value : [value])) {
                const key = String(item);
                summary.counts.set(key, (summary.counts.get(key) ?? 0) + 1);
              }
          }
        }
        if (page.length < PAGE_SIZE) break;
      }
      return { fields, total: seen.size };
    },
  });
}
