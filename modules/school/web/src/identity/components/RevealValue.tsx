import type { RevealedValue } from "@bod/api-client";

import { Button, Dialog, Input, useTranslation } from "@bod/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { type Field, records } from "../api";

// pro opravnene odkryti chranene hodnoty, ve vychozim stavu ji skryj.
export function RevealValue({
  student,
  field,
  proposal,
  report,
}: {
  student: string;
  field: Field;
  proposal?: string;
  report?: string;
}) {
  const { t } = useTranslation("school");
  const [open, show] = useState(false);
  const [data, set] = useState<RevealedValue>();
  const [pending, wait] = useState(false);
  const [error, fail] = useState(false);
  const active = useRef<AbortController | null>(null);
  const close = useCallback(() => {
    active.current?.abort();
    active.current = null;
    set(undefined);
    show(false);
    wait(false);
    fail(false);
  }, []);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) close();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      active.current?.abort();
      document.removeEventListener("visibilitychange", hide);
    };
  }, [close]);
  useEffect(() => {
    if (!data) return;
    const timer = setTimeout(close, 30000);
    return () => clearTimeout(timer);
  }, [close, data]);
  const label = t(
    proposal ? "correction.showProposal" : report ? "correction.showReport" : "correction.show",
  );
  // heslo, kod a plna hodnota nesmi zustat v mezipameti dotazu
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => show(true)}>
        {label}
      </Button>
      {open &&
        createPortal(
          <Dialog
            open
            title={label}
            onClose={close}
            showCancel
            cancelLabel={t(data ? "identity.hide" : "correction.cancel")}
          >
            <div className="ui-stack">
              {data ? (
                <strong role="status">{data.value ?? t("correction.unassigned")}</strong>
              ) : (
                <>
                  <p>{t("correction.audit")}</p>
                  <form
                    className="ui-stack"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (pending) return;
                      const form = new FormData(e.currentTarget);
                      e.currentTarget.reset();
                      const controller = new AbortController();
                      active.current = controller;
                      wait(true);
                      fail(false);
                      try {
                        const result = await records.reveal(
                          student,
                          field,
                          {
                            password: String(form.get("password")),
                            otp: String(form.get("otp") ?? "").trim() || undefined,
                            proposal_id: proposal,
                            report_id: report,
                          },
                          controller.signal,
                        );
                        if (!controller.signal.aborted) set(result);
                      } catch {
                        if (!controller.signal.aborted) fail(true);
                      } finally {
                        if (!controller.signal.aborted) wait(false);
                      }
                    }}
                  >
                    <Input
                      type="password"
                      autoComplete="current-password"
                      name="password"
                      required
                      label={t("correction.password")}
                    />
                    <Input
                      name="otp"
                      autoComplete="one-time-code"
                      maxLength={12}
                      label={t("correction.otp")}
                    />
                    {error && <p role="alert">{t("correction.denied")}</p>}
                    <Button type="submit" disabled={pending}>
                      {t("identity.reveal")}
                    </Button>
                  </form>
                </>
              )}
            </div>
          </Dialog>,
          document.body,
        )}
    </>
  );
}
