import type { ReportIssue } from "@bod/api-client";

import { useCommandSession, useTranslation } from "@bod/core";
import { useMutation } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";

import { reporting } from "../api";
import { parseSupplements } from "../supplement-input";
import { useReportAccess } from "./useReportAccess";

export type Repair = {
  source: "study" | "record";
  student: string;
  name: string;
  issue: ReportIssue;
};

export function useCollectionReview(id: string) {
  const access = useReportAccess();
  const { t } = useTranslation("school");
  const checkSession = useCommandSession();
  const [file, setFile] = useState<File>();
  const preview = useMutation({
    mutationFn: async () => {
      if (!file) return { ...(await reporting.preview(id)), supplements: undefined };
      let supplements: ReturnType<typeof parseSupplements>;
      try {
        if (!file.size || file.size > 20_000_000) throw new TypeError();
        supplements = parseSupplements(await file.text());
      } catch {
        throw new Error(t("report.invalidSupplement"));
      }
      checkSession();
      return { ...(await reporting.preview(id, supplements)), supplements };
    },
    gcTime: 0,
  });
  const [repair, open] = useState<Repair>();
  const [selected, select] = useState("");
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState<"all" | "error" | "warning">("all");
  const [offset, setOffset] = useState(0);

  const resetPreview = preview.reset;
  useLayoutEffect(() => {
    if (!access?.approve || !access.write) {
      if (file) resetPreview();
      setFile(undefined);
    }
    if (!access?.approve) {
      resetPreview();
      open(undefined);
      setSearch("");
      setSeverity("all");
      setOffset(0);
    }
  }, [access?.approve, access?.write, file, resetPreview]);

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
    file,
    changeFile(next?: File) {
      resetPreview();
      setFile(next);
    },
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
