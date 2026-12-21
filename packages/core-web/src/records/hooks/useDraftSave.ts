import { useRef, useState } from "react";

import { type ApiError, isUncertainCommandError } from "../../api/api-errors";
import { useTranslation } from "../../i18n/runtime";
import { useConfirm } from "../../ui/overlays/ConfirmProvider";

export function useDraftSave<Payload extends object, Draft>({
  prepare,
  write,
  saved,
  reload,
  restore,
  failed,
}: {
  prepare: () => Promise<Payload>;
  write: (payload: Payload) => Promise<Draft>;
  saved: (draft: Draft, payload: Payload) => void;
  reload: () => Promise<Draft | null>;
  restore: (draft: Draft | null) => void;
  failed?: (error: unknown) => void;
}) {
  const { t } = useTranslation();
  const confirm = useConfirm();
  const original = useRef<Payload | null>(null);
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function save() {
    if (saving || conflict) return;
    setSaving(true);
    setError(null);
    try {
      // po ztrate odpovedi nemenime revizi ani znovu nenahravame soubory
      const body = original.current ?? (await prepare());
      original.current = body;
      const result = await write(body);
      original.current = null;
      setUncertain(false);
      saved(result, body);
    } catch (reason) {
      const sent = !!original.current;
      const unknown = sent && isUncertainCommandError(reason);
      const failure = reason as ApiError | null;
      setUncertain(unknown);
      setConflict(sent && (failure?.status === 409 || failure?.reason === "stale_revision"));
      if (!unknown) original.current = null;
      setError(reason);
      failed?.(reason);
    } finally {
      setSaving(false);
    }
  }

  const replace = () =>
    confirm({
      title: t("command.reloadTitle"),
      description: t("command.reloadHint"),
      confirmLabel: t("command.reload"),
      destructive: true,
      onConfirm: async () => {
        setSaving(true);
        try {
          restore(await reload());
          setConflict(false);
          setError(null);
        } catch (reason) {
          setError(reason);
        } finally {
          setSaving(false);
        }
      },
    });
  return { saving, uncertain, conflict, error, save, replace, clearError: () => setError(null) };
}
