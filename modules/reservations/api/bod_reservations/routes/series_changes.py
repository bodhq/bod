from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import execute, reject

from ..models import ReservationSeries, ResourceReservation
from ..series import ReservationSeriesRead, series_view
from ..series_changes import (
    ConfirmSeriesChange,
    SeriesChangeInput,
    SeriesChangePreview,
    calculate_change,
    persist_changes,
)
from ..service import access_permission

router = domain_router("/reservations/series", "reservation series")


@router.post("/{series_id}/change-preview", response_model=SeriesChangePreview)
def preview_change(
    series_id: UUID,
    payload: SeriesChangeInput,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "reservation_series", ReservationSeries, "reservations.use"
    )
    return current.transaction(
        actor,
        access_permission(actor),
        lambda fresh: calculate_change(current.repo, fresh, series_id, payload),
    )


@router.post("/{series_id}/change", response_model=ReservationSeriesRead)
def confirm_change(
    series_id: UUID,
    payload: ConfirmSeriesChange,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(
        session, "reservation_series", ReservationSeries, "reservations.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        series_view(current.repo, fresh, series_id)

        def apply() -> dict[str, Any]:
            plan = SeriesChangeInput.model_validate(
                payload.model_dump(exclude={"command_id", "expected_preview_revision"})
            )
            preview = calculate_change(current.repo, fresh, series_id, plan)
            if preview.preview_revision != payload.expected_preview_revision:
                reject(
                    "reservation_series_stale",
                    "Podklady série se změnily.",
                    current_revision=preview.preview_revision,
                )
            require(
                preview.confirmation_available,
                "Plán změny série nelze potvrdit.",
                reason="reservation_series_change_unavailable",
                context={
                    "issues": [item.model_dump(mode="json") for item in preview.issues]
                },
            )
            before = {
                item.reservation_id: current.repo.one(
                    "resource_reservations", id=item.reservation_id
                )
                for item in preview.entries
            }
            series = current.repo.one("reservation_series", id=series_id)
            resource = current.repo.one(
                "reservable_resources", id=series["resource_id"]
            )
            persist_changes(current.repo, preview.entries, resource)
            for item in preview.entries:
                entity = current.repo.entity(
                    ResourceReservation, {"id": item.reservation_id}
                )
                audit(
                    current,
                    fresh,
                    "reservations.cancelled"
                    if payload.decision == "cancel"
                    else "reservations.updated",
                    entity,
                    before[item.reservation_id],
                )
            current.access.repo.audit(
                fresh,
                "reservations.series_changed",
                "reservation_series",
                str(series_id),
                before={"revision": preview.series_revision},
                after={
                    "scope": payload.scope,
                    "decision": payload.decision,
                    "anchor_reservation_id": str(payload.anchor_reservation_id),
                    "reservation_ids": [
                        str(item.reservation_id) for item in preview.entries
                    ],
                    "revision": series_view(current.repo, fresh, series_id)["revision"],
                },
            )
            return ReservationSeriesRead.model_validate(
                series_view(current.repo, fresh, series_id)
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "reservations.series_change", series_id, apply
        )

    return current.transaction(actor, access_permission(actor), action)
