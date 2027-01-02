import type { RevealedValue } from "@bod/api-client";

import { Button, Dialog, Input, Stack, useAuthStore, useTranslation } from "@bod/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { schoolLimits as limits } from "../../limits";
import { type Field, records } from "../api";

// pro opravnene odkryti chranene hodnoty, ve vychozim stavu ji skryj.
type Props = {
  student: string;
  field: Field;
  proposal?: string;
};

export function RevealValue(props: Props) {
  const session = useAuthStore((state) => state.sessionVersion);
  const key = JSON.stringify([session, props.student, props.field, props.proposal]);
  return <ScopedReveal key={key} {...props} />;
}

function ScopedReveal({ student, field, proposal }: Props) {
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
  const label = t(proposal ? "correction.showProposal" : "correction.show");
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
            <Stack>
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
                      maxLength={limits.otp}
                      label={t("correction.otp")}
                    />
                    {error && <p role="alert">{t("correction.denied")}</p>}
                    <Button type="submit" disabled={pending}>
                      {t("identity.reveal")}
                    </Button>
                  </form>
                </>
              )}
            </Stack>
          </Dialog>,
          document.body,
        )}
    </>
  );
}
