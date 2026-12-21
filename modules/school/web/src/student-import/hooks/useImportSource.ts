import { useTranslation } from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { csvHeaders, type Delimiter, type ImportKind, mappedFields } from "../model";

export function useImportSource(
  initialKind: ImportKind,
  assertSession: () => void,
  registry: boolean,
  profileColumns?: Record<string, string>,
) {
  const { t } = useTranslation("school");
  const [kind, setKind] = useState(initialKind);
  const fields = mappedFields(kind, registry);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [delimiter, setDelimiter] = useState<Delimiter>("semicolon");
  const [columns, setColumns] = useState<Record<string, string>>({});
  const headers = useMemo(() => csvHeaders(text, delimiter), [text, delimiter]);
  const mapping = useMemo<Record<string, string>>(
    () =>
      profileColumns ??
      Object.fromEntries(
        fields.flatMap((field) => {
          const column = columns[field] ?? field;
          return column && headers.includes(column) ? [[field, column]] : [];
        }),
      ),
    [columns, headers, fields, profileColumns],
  );

  const removed = Object.values(columns).filter((column) => column && !headers.includes(column));

  function assignColumn(header: string, field: string) {
    const next = { ...columns };
    for (const target of fields) {
      if (mapping[target] === header) next[target] = "";
    }
    if (field) next[field] = header;
    setColumns(next);
  }

  const file = useMutation({
    retry: false,
    gcTime: 0,
    networkMode: "always",
    mutationFn: async (selected: File) => {
      assertSession();
      if (selected.size > 4 * 1024 * 1024) throw new Error(t("import.fileError"));
      let content: string;
      try {
        content = new TextDecoder("utf-8", { fatal: true }).decode(await selected.arrayBuffer());
      } catch {
        throw new Error(t("import.fileError"));
      }
      assertSession();
      setText(content);
      setFileName(selected.name);
      setColumns({});
      if (selected.name.toLowerCase().endsWith(".tsv")) setDelimiter("tab");
      else if (delimiter === "tab") setDelimiter("semicolon");
    },
  });

  function editText(value: string) {
    // zachovame i odmitnute volby a vazby z docasne neplatne hlavicky
    if (!profileColumns && Object.keys(mapping).some((field) => columns[field] === undefined)) {
      setColumns({ ...columns, ...mapping });
    }
    setFileName("");
    setText(value);
    file.reset();
  }

  return {
    kind,
    registry,
    fields,
    setKind: (next: ImportKind) => {
      setKind(next);
      setColumns({});
    },
    text,
    setText: editText,
    file,
    fileName,
    delimiter,
    setDelimiter: (next: Delimiter) => {
      setDelimiter(next);
      setColumns({});
    },
    assignColumn,
    headers,
    mapping,
    removed,
  };
}
