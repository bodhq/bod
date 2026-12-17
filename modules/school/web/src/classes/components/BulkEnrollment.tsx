import { Button, Dialog, usePermissions, useTranslation } from "@bod/core";
import { useState } from "react";

import { ClassAllocation } from "../allocation/views/ClassAllocation";
import { EnrollmentDialog } from "./EnrollmentDialog";

export function BulkEnrollment() {
  const { t } = useTranslation("school");
  const can = usePermissions();
  const [method, setMethod] = useState<"choose" | "existing" | "new" | null>(null);
  if (!can("school.manage")) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setMethod("choose")}>
        {t("enrollment.open")}
      </Button>
      {method === "choose" && (
        <Dialog open title={t("allocation.choose")} onClose={() => setMethod(null)} showCancel>
          <div className="ui-stack">
            <Button
              variant="secondary"
              description={t("allocation.existingHint")}
              onClick={() => setMethod("existing")}
            >
              {t("allocation.existing")}
            </Button>
            <Button
              variant="secondary"
              description={t("allocation.newHint")}
              onClick={() => setMethod("new")}
            >
              {t("allocation.new")}
            </Button>
          </div>
        </Dialog>
      )}
      {method === "existing" && <EnrollmentDialog onClose={() => setMethod(null)} />}
      {method === "new" && <ClassAllocation onClose={() => setMethod(null)} />}
    </>
  );
}
