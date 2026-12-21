import type { ChangeRequestRead } from "@bod/api-client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { requestComparison } from "../queries";

export function useRequestSummary(request: ChangeRequestRead) {
  const anchor = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  // podrobnosti cele historie by pri otevreni vyvolaly dotaz na kazdy radek
  useEffect(() => {
    const element = anchor.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        setVisible(true);
      },
      { rootMargin: "50% 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const context = useQuery({ ...requestComparison(request), enabled: visible });
  return { context, anchor };
}
