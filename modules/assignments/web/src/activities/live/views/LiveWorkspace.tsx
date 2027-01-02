import type { JoinReceipt } from "@bod/api-client";

import { zJoinByCode } from "@bod/api-client/zod.gen";
import {
  CommandForm,
  EmptyState,
  Input,
  Logo,
  Panel,
  PanelHeader,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { AssignmentDialog } from "../../../workspace/views/AssignmentDialog";
import { useActivityActions } from "../../api";
import { GlassStack } from "../components/GlassStack";
import { LiveStudent } from "../components/LiveStudent";

export function LiveWorkspace() {
  const { t } = useTranslation("assignments");
  const respond = usePermissions()("activities.respond");
  const [id, select] = useQueryValue("liveSession");
  const [joined, setJoined] = useState("");
  const [code, setCode] = useState("");
  const actions = useActivityActions();
  if (!respond)
    return (
      <Panel>
        <EmptyState title={t("activity.respondRequired")} />
      </Panel>
    );
  const leave = () => {
    setJoined("");
    select("");
  };
  return (
    <div className="live-join">
      {id && joined === id && (
        <AssignmentDialog wide title={t("activity.live")} onClose={leave}>
          <LiveStudent key={id} id={id} onClose={leave} />
        </AssignmentDialog>
      )}
      <div className="ui-stack live-entry">
        <PanelHeader variant="intro" title={t("game.join")} />
        <CommandForm
          feedback={false}
          key={id}
          recoverable
          presentation="inline"
          title={t("game.join")}
          submitLabel={t("activity.join")}
          values={id || code}
          onClose={() => (id ? select("") : setCode(""))}
          disabled={!id && !zJoinByCode.shape.code.safeParse(code.trim()).success}
          onSubmit={() => (id ? actions.join(id) : actions.joinByCode({ code: code.trim() }))}
          onSaved={(result) => {
            if (id) return setJoined(id);
            const session = result as JoinReceipt;
            setJoined(session.session_id);
            setCode("");
            select(session.session_id);
          }}
        >
          {id ? (
            <p>{t("activity.joinLinkHint")}</p>
          ) : (
            <Input
              description={t("activity.joinHint")}
              required
              label={t("activity.joinCode")}
              maxLength={zJoinByCode.shape.code.maxLength ?? undefined}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          )}
        </CommandForm>
      </div>
      <div className="live-join-art" aria-hidden="true">
        <GlassStack />
        <Logo className="live-join-logo" />
      </div>
    </div>
  );
}
