import type { CommunityFormRequest } from "@bod/api-client/types.gen";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";

import { requestSchoolForm } from "../api";

export function useSchoolForm(target: CommunityFormRequest) {
  const [values, setValues] = useState<Record<string, string>>({});
  const schema = useMutation({
    mutationFn: () => requestSchoolForm(target),
    gcTime: 0,
    retry: false,
    networkMode: "always",
  });
  const run = useMutation({
    mutationFn: () => requestSchoolForm({ ...target, values }),
    gcTime: 0,
    retry: false,
    networkMode: "always",
  });
  const fields = Object.entries(schema.data?.inputs ?? {}).sort(
    ([, a], [, b]) => Number(!!b.choices) - Number(!!a.choices),
  );
  function open() {
    schema.mutate(undefined, {
      onSuccess: (data) => {
        setValues(
          Object.fromEntries(
            Object.entries(data.inputs ?? {}).map(([key, field]) => [
              key,
              field.choices?.[0] ?? "",
            ]),
          ),
        );
      },
    });
  }
  function close() {
    schema.reset();
    run.reset();
    setValues({});
  }
  function change(key: string, value: string) {
    run.reset();
    setValues((previous) => ({ ...previous, [key]: value }));
  }
  return { fields, open, close, change, values, schema, run };
}
