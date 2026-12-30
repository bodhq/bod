import { PanelHeader, QrCode, useTranslation } from "@bod/core";
import { memo } from "react";

import { GlassStack } from "./GlassStack";

// pro pozvanku hostitele. vedle QR vzdy ponech i dostupny kod kola.
export const LiveInvite = memo(function LiveInvite({
  id,
  code,
  title,
}: {
  title: string;
  id: string;
  code?: string | null;
}) {
  const { t } = useTranslation("assignments");
  const link = new URL("/app/assignments", window.location.origin);
  link.searchParams.set("assignmentArea", "live");
  link.searchParams.set("liveSession", id);

  return (
    <div className="live-invite">
      <div className="live-invitation">
        <PanelHeader
          variant="intro"
          title={title}
          description={t(code ? "game.scan" : "game.scanOnly")}
        />
        {code && (
          <div className="live-code">
            <span>{t("activity.joinCode")}</span>
            <strong dir="ltr" data-long={code.length > 10}>
              {code}
            </strong>
          </div>
        )}
      </div>
      <div className="live-qr">
        <GlassStack />
        <QrCode
          size={480}
          value={link.href}
          label={t("game.qr")}
          unavailable={t("game.qrUnavailable")}
        />
      </div>
    </div>
  );
});
