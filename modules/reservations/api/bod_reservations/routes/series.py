from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.router import domain_router
from bod_core.domain.service import require
from bod_core.domain.workflows import audit, service
from bod_core.operations.service import execute, reject
from fastapi import Query

from ..models import ReservableResource, ReservationSeries
from ..schemas import Reserve
from ..series import (
    ConfirmSeries,
    ReservationSeriesRead,
    SeriesPreview,
    SeriesPreviewInput,
    calculate_series,
    series_view,
)
from ..service import access_permission, persist_reservation

router = domain_router("/reservations", "reservation series")


@router.post("/series-preview", response_model=SeriesPreview)
def preview_series(
    payload: SeriesPreviewInput, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "reservable_resources", ReservableResource, "reservations.use"
    )

    return current.transaction(
        actor,
        access_permission(actor),
        lambda fresh: calculate_series(current.repo, fresh, payload),
    )


@router.post("/series", response_model=ReservationSeriesRead, status_code=201)
def confirm_series(
    payload: ConfirmSeries, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "reservation_series", ReservationSeries, "reservations.use"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            plan = SeriesPreviewInput.model_validate(
                payload.model_dump(exclude={"command_id", "expected_preview_revision"})
            )
            preview = calculate_series(current.repo, fresh, plan)
            if preview.preview_revision != payload.expected_preview_revision:
                reject(
                    "reservation_series_stale",
                    "Podklady série se změnily.",
                    current_revision=preview.preview_revision,
                )
            require(
                preview.confirmation_available,
                "Sérii nelze potvrdit.",
                reason="reservation_series_unavailable",
                context={"blockers": preview.blockers},
            )
            entity = ReservationSeries(
                resource_id=payload.resource_id,
                reserved_by=fresh.user.id,
                definition=plan.model_dump(mode="json"),
            )
            current.repo.add(entity)
            current.repo.flush()
            for item in preview.entries:
                if item.status == "excluded":
                    continue
                assert (
                    item.starts_at is not None
                    and item.ends_at is not None
                    and payload.purpose is not None
                )
                reservation = persist_reservation(
                    current.repo,
                    fresh,
                    Reserve(
                        command_id=payload.command_id,
                        resource_id=payload.resource_id,
                        starts_at=item.starts_at,
                        ends_at=item.ends_at,
                        quantity=payload.quantity,
                        purpose=payload.purpose,
                    ),
                    series_id=entity.id,
                    series_position=item.position,
                )
                audit(current, fresh, "reservations.created", reservation)
            audit(current, fresh, "reservations.series_created", entity)
            return ReservationSeriesRead.model_validate(
                series_view(current.repo, fresh, entity.id)
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "reservations.series_create", None, apply
        )

    return current.transaction(actor, access_permission(actor), action)


@router.get("/series", response_model=list[ReservationSeriesRead])
def list_series(
    actor: CurrentContextDep,
    session: SessionDep,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> object:
    from sqlalchemy import select

    current = service(
        session, "reservation_series", ReservationSeries, "reservations.use"
    )

    def read(fresh: AccessContext) -> object:
        table = current.repo.table("reservation_series")
        query = select(table.c.id)
        if "reservations.manage" not in fresh.permissions:
            query = query.where(table.c.reserved_by == fresh.user.id)
        identities = current.repo.db.execute(
            query.order_by(table.c.created_at.desc(), table.c.id)
            .offset(offset)
            .limit(limit)
        ).scalars()
        return [series_view(current.repo, fresh, identity) for identity in identities]

    return current.transaction(actor, access_permission(actor), read)


@router.get("/series/{series_id}", response_model=ReservationSeriesRead)
def read_series(
    series_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(
        session, "reservation_series", ReservationSeries, "reservations.use"
    )
    return current.transaction(
        actor,
        access_permission(actor),
        lambda fresh: series_view(current.repo, fresh, series_id),
    )
