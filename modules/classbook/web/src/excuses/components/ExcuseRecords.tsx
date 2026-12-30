import type { ResourceDefinition } from "@bod/core";
import type { ReactNode } from "react";

import { Dialog, ResourceManager, useQueryValue, useTranslation } from "@bod/core";

import { ExcuseDetails } from "./ExcuseDetails";

export function ExcuseRecords({
  resource,
  filters,
}: {
  resource: ResourceDefinition;
  filters?: ReactNode;
}) {
  const { t } = useTranslation("classbook");
  const [detail, setDetail] = useQueryValue("request");
  return (
    <>
      <ResourceManager
        filters={filters}
        resource={resource}
        onOpen={(row) => setDetail(String(row.id))}
      />
      <Dialog
        open={!!detail}
        onClose={() => setDetail("")}
        title={t("excuses.detailsTitle")}
        initialFocus="title"
        showCancel
      >
        {detail && <ExcuseDetails id={detail} />}
      </Dialog>
    </>
  );
}
