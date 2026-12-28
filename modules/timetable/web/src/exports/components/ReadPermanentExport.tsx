import {
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  LoadingState,
  NavigationButton,
  observeScrollEdges,
  rowLabel,
  Select,
  useAuthUser,
  useTranslation,
} from "@bod/core";
import { Printer, SlidersHorizontal } from "lucide-react";
import { useState } from "react";

import {
  type PublishedSelection,
  usePublishedSchedule,
  usePublishedTemplate,
} from "../hooks/usePublishedSchedule";
import { useTimetablePrint } from "../hooks/useTimetablePrint";
import { PermanentTimetableSheet } from "./PermanentTimetableSheet";
import { PublishedControls } from "./PublishedControls";

type Props = PublishedSelection & { name: string; className?: string };

export function ReadPermanentExport({ disabled, ...props }: Props & { disabled?: boolean }) {
  const { t } = useTranslation("timetable");
  const [open, setOpen] = useState(false);
  return (
    <>
      <NavigationButton
        aria-label={t("permanent.open")}
        size="default"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        <Printer size={18} />
        {t("permanent.open")}
      </NavigationButton>
      {open && <ReadDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReadDialog({ name, className, onClose, ...selection }: Props & { onClose: () => void }) {
  const { t } = useTranslation("timetable");
  const user = useAuthUser();
  const [orientation, setOrientation] = useState("landscape");
  const [settings, setSettings] = useState(false);
  const state = usePublishedTemplate(selection);
  const model = usePublishedSchedule(state, selection);
  const { scope, template, ready, query, sheet } = model;
  const label = name || (user ? rowLabel(user) : t("permanent.title"));
  const { content, pending, error, clearError, print } = useTimetablePrint(
    `${t("permanent.title")} ${label}`,
    ready,
  );
  return (
    <Dialog
      open
      size="viewer"
      showCancel
      title={t("permanent.viewer")}
      onClose={onClose}
      busy={pending}
      headerActions={
        <div className="ui-viewer-actions">
          <NavigationButton
            title={t("permanent.options")}
            aria-label={t("permanent.options")}
            aria-expanded={settings || error != null}
            onClick={() => {
              setSettings(!(settings || error != null));
              clearError();
            }}
          >
            <SlidersHorizontal size={18} />
          </NavigationButton>
          <Button
            aria-label={t("export.print")}
            isLoading={pending}
            disabled={!ready}
            onClick={() => void print()}
          >
            <Printer size={18} aria-hidden="true" />
            <span data-viewer-label>{t("export.print")}</span>
          </Button>
        </div>
      }
    >
      <div className="permanent-workspace" data-viewer-space>
        <div className="permanent-stage" data-viewer-space>
          {query.isPending ? (
            <LoadingState layout="canvas" />
          ) : query.isError ? (
            <div ref={observeScrollEdges} className="permanent-options">
              <ErrorState error={query.error} onRetry={query.refetch} />
            </div>
          ) : !template || !sheet || !ready ? (
            <div ref={observeScrollEdges} className="permanent-options">
              <EmptyState title={t("permanent.empty")} />
            </div>
          ) : (
            <PermanentTimetableSheet
              orientation={orientation}
              content={content}
              sheet={sheet}
              scope={scope}
              name={label}
              className={className}
              validFrom={template.version.valid_from}
              validTo={template.version.valid_to}
            />
          )}
        </div>
        {(settings || error != null) && (
          <aside
            ref={observeScrollEdges}
            className="permanent-options"
            aria-label={t("permanent.open")}
          >
            {error != null && <ErrorState error={error} onRetry={() => void print()} />}
            <strong>{label}</strong>
            <Select
              label={t("permanent.orientation")}
              value={orientation}
              disabled={pending}
              onValueChange={setOrientation}
            >
              <option value="landscape">{t("permanent.landscape")}</option>
              <option value="portrait">{t("permanent.portrait")}</option>
              <option value="rotated">{t("permanent.rotated")}</option>
            </Select>
            <PublishedControls model={model} settings disabled={pending} />
            <p>{t("permanent.hint")}</p>
            <p>{t("permanent.format")}</p>
          </aside>
        )}
      </div>
    </Dialog>
  );
}
