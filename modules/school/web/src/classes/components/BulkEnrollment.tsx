import { ActionList, Button, Dialog, usePermissions, useTranslation } from "@bod/core";
import { School, Split } from "lucide-react";
import { useState } from "react";

import { ClassAllocation } from "../allocation/views/ClassAllocation";
import { EnrollmentPage } from "./EnrollmentPage";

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
          <ActionList
            label={t("allocation.choose")}
            onSelect={(value) => setMethod(value)}
            options={[
              {
                value: "existing",
                icon: <School size={20} aria-hidden="true" />,
                label: t("allocation.existing"),
                description: t("allocation.existingHint"),
              },
              {
                value: "new",
                icon: <Split size={20} aria-hidden="true" />,
                label: t("allocation.new"),
                description: t("allocation.newHint"),
              },
            ]}
          />
        </Dialog>
      )}
      {method === "existing" && <EnrollmentPage onClose={() => setMethod(null)} />}
      {method === "new" && <ClassAllocation onClose={() => setMethod(null)} />}
    </>
  );
}
