import {
  AsyncList,
  AttachmentButton,
  Button,
  DateText,
  DetailList,
  EmptyState,
  ErrorState,
  ModuleLayout,
  Pagination,
  Panel,
  PanelHeader,
  queryContent,
  RecordRow,
  useAuthUser,
  useConfirm,
  usePermissions,
  useTranslation,
  ValueText,
} from "@bod/core";
import { useState } from "react";

import { useReservationActions, useReservations, useResources } from "../api";
import { ReservationForm, ResourceForm } from "./ReservationForms";
export function AgendaView() {
  const { t } = useTranslation("reservations");
  const can = usePermissions();
  const user = useAuthUser();
  const list = useReservations();
  const resources = useResources();
  const actions = useReservationActions();
  const confirm = useConfirm();
  const [booking, setBooking] = useState("");
  const [create, setCreate] = useState(false);
  return (
    <ModuleLayout title={t("pageTitle")}>
      {create ? (
        <ResourceForm onClose={() => setCreate(false)} />
      ) : booking ? (
        <ReservationForm key={booking} initialResource={booking} onClose={() => setBooking("")} />
      ) : (
        <>
          <Panel>
            <PanelHeader
              title={t("chooseResource")}
              description={t("resourceHint")}
              actions={
                can("reservations.manage") && (
                  <Button variant="secondary" onClick={() => setCreate(true)}>
                    {t("newResource")}
                  </Button>
                )
              }
            />
            <AsyncList
              state={queryContent(resources)}
              onRetry={() => resources.refetch()}
              label={t("resources")}
              empty={<EmptyState title={t("empty")} />}
              getKey={(item) => item.id}
              className="ui-plain-list"
            >
              {(item) =>
                item.status === "loading" ? (
                  <RecordRow pending />
                ) : (
                  <RecordRow
                    title={item.data.name}
                    actions={
                      can("reservations.use") &&
                      item.data.is_active && (
                        <Button variant="secondary" onClick={() => setBooking(item.data.id)}>
                          {t("newReservation")}
                        </Button>
                      )
                    }
                  >
                    <p>{t(item.data.kind)}</p>
                    <p>
                      {t("capacity")}: {item.data.capacity}
                    </p>
                  </RecordRow>
                )
              }
            </AsyncList>
            <Pagination
              offset={resources.offset}
              count={resources.data?.length ?? 0}
              pending={resources.isFetching}
              onChange={resources.setOffset}
            />
          </Panel>
          <Panel>
            <PanelHeader title={t("myReservations")} />
            {actions.isError && <ErrorState error={actions.error} />}
            <AsyncList
              state={queryContent(list)}
              onRetry={() => list.refetch()}
              label={t("myReservations")}
              empty={<EmptyState title={t("empty")} />}
              getKey={(item) => item.id}
              className="ui-plain-list"
            >
              {(item) =>
                item.status === "loading" ? (
                  <RecordRow pending />
                ) : (
                  <RecordRow
                    title={item.data.purpose}
                    actions={
                      <div className="page-actions">
                        <AttachmentButton
                          sourceType="resource_reservations"
                          sourceId={item.data.id}
                          editable={
                            item.data.reserved_by === user?.id || can("reservations.manage")
                          }
                        />
                        {item.data.status === "active" &&
                          (item.data.reserved_by === user?.id || can("reservations.manage")) && (
                            <Button
                              variant="secondary"
                              tone="danger"
                              disabled={actions.isPending}
                              onClick={() =>
                                confirm({
                                  title: t("cancelRecord"),
                                  description: t("cancelHint"),
                                  confirmLabel: t("cancelRecord"),
                                  destructive: true,
                                  onConfirm: () =>
                                    actions.cancel(item.data.id, {
                                      expected_revision: item.data.revision,
                                    }),
                                })
                              }
                            >
                              {t("cancelRecord")}
                            </Button>
                          )}
                      </div>
                    }
                  >
                    <DetailList
                      items={[
                        {
                          key: "resource",
                          label: t("resource"),
                          value:
                            resources.data?.find(
                              (resource) => resource.id === item.data.resource_id,
                            )?.name ?? t("resource"),
                        },
                        {
                          key: "starts",
                          label: t("starts"),
                          value: <DateText value={item.data.starts_at} includeTime />,
                        },
                        {
                          key: "ends",
                          label: t("ends"),
                          value: <DateText value={item.data.ends_at} includeTime />,
                        },
                        { key: "quantity", label: t("quantity"), value: item.data.quantity },
                        { key: "status", label: t("status"), value: t(item.data.status) },
                      ]}
                    />
                    {!item.data.availability_verified && (
                      <ValueText tone="warning">{t("unverified")}</ValueText>
                    )}
                  </RecordRow>
                )
              }
            </AsyncList>
            <Pagination
              offset={list.offset}
              count={list.data?.length ?? 0}
              pending={list.isFetching}
              onChange={list.setOffset}
            />
          </Panel>
        </>
      )}
    </ModuleLayout>
  );
}
