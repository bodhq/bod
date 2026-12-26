import type { ReportIssue } from "@bod/api-client";

import { useMutation } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";

import { reporting } from "../api";
import { useReportAccess } from "./useReportAccess";

export type Repair = {
  source: "study" | "record";
  student: string;
  name: string;
  issue: ReportIssue;
};

export function useCollectionReview(id: string) {
  const access = useReportAccess();
  const preview = useMutation({ mutationFn: () => reporting.preview(id), gcTime: 0 });
  const [repair, open] = useState<Repair>();
  const [selected, select] = useState("");
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState<"all" | "error" | "warning">("all");
  const [offset, setOffset] = useState(0);

  const resetPreview = preview.reset;
  useLayoutEffect(() => {
    if (!access?.approve) {
      resetPreview();
      open(undefined);
      setSearch("");
      setSeverity("all");
      setOffset(0);
    }
  }, [access?.approve, resetPreview]);

  const heading = useRef<HTMLSpanElement>(null);
  const previous = useRef(repair);
  useLayoutEffect(() => {
    if (previous.current === repair) return;
    previous.current = repair;
    heading.current?.focus();
  }, [repair]);

  const close = () => open(undefined);
  const saved = () => {
    close();
    // po zapisu uz nesmime nabidnout vytvoreni snimku ze stareho nahledu
    preview.mutate();
  };

  return {
    heading,
    preview,
    selected,
    select,
    repair,
    open,
    close,
    saved,
    offset,
    setOffset,
    search,
    severity,
    searchFor(value: string) {
      setOffset(0);
      setSearch(value);
    },
    filter(value: typeof severity) {
      setOffset(0);
      setSeverity(value);
    },
  };
}

export type CollectionReview = ReturnType<typeof useCollectionReview>;
