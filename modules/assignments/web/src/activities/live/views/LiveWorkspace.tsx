import type { JoinReceipt } from "@bod/api-client";

import {
  CommandForm,
  EmptyState,
  Input,
  Panel,
  usePermissions,
  useQueryValue,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { useActivityActions } from "../../api";
import { LiveStudent } from "../components/LiveStudent";
import { JoinVisual } from "../components/Orbit";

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
  if (id)
    return (
      <LiveStudent
        key={id}
        id={id}
        joined={joined === id}
        onJoined={() => setJoined(id)}
        onClose={() => select("")}
      />
    );
  return (
    <div className="live-join">
      <JoinVisual />
      <CommandForm
        recoverable
        title={t("game.join")}
        submitLabel={t("activity.join")}
        values={code}
        onClose={() => {
          setCode("");
        }}
        disabled={!/^[A-Za-z0-9_-]{8,16}$/.test(code.trim())}
        onSubmit={() => actions.joinByCode({ code: code.trim() })}
        onSaved={(result) => {
          const session = result as JoinReceipt;
          setJoined(session.session_id);
          select(session.session_id);
        }}
      >
        <p>{t("activity.joinHint")}</p>
        <Input
          required
          label={t("activity.joinCode")}
          maxLength={16}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
      </CommandForm>
    </div>
  );
}
