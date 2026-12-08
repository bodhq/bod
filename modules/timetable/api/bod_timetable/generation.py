import logging
import threading
from datetime import timedelta
from time import monotonic
from typing import Any
from uuid import UUID, uuid4

from bod_core.access.repository import AccessError
from bod_core.access.services import AccessContext
from bod_core.domain.services import require
from bod_core.users.models import utcnow
from fastapi.encoders import jsonable_encoder
from sqlalchemy import Engine, select
from sqlmodel import Session, col

from .comparison import frozen_snapshot
from .generation_schemas import GenerationRequest, GenerationResult, GenerationRunRead
from .models import TimetableRuns
from .planning import command, fail, persist_placements
from .planning_router import service
from .planning_schemas import ApplyPlacements, PlacementResult, PlanningCommand
from .repository import PlanningSnapshot
from .services import TimetableService
from .solver import solve

logger = logging.getLogger(__name__)
_worker_stop = threading.Event()
_worker_thread: threading.Thread | None = None


def start_run(
    current: TimetableService,
    actor: AccessContext,
    version_id: UUID,
    payload: GenerationRequest,
) -> dict[str, Any]:
    def action(fresh: AccessContext, snapshot: PlanningSnapshot) -> GenerationRunRead:
        version = snapshot.one("timetable_versions", id=version_id)
        require(version["status"] == "draft", "Generátor pracuje pouze s návrhem.")
        run = TimetableRuns(
            timetable_version_id=version_id,
            created_by=fresh.user.id,
            revision=snapshot.revision(),
            request=payload.model_dump(mode="json"),
            inputs=jsonable_encoder(snapshot.data),
        )
        current.repo.add(run)
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.generation_requested",
            "timetable_runs",
            str(run.id),
            after={"revision": run.revision, "mode": payload.mode},
            operation="created",
        )
        return GenerationRunRead.model_validate(run)

    return command(current, actor, payload, "generation_start", version_id, action)


def accept_run(
    current: TimetableService,
    actor: AccessContext,
    run_id: UUID,
    payload: PlanningCommand,
) -> dict[str, Any]:
    def action(fresh: AccessContext, snapshot: PlanningSnapshot) -> PlacementResult:
        run = current.repo.entity(TimetableRuns, {"id": run_id})
        require(
            run.status == "succeeded" and run.result is not None,
            "Běh nemá platný dokončený výsledek.",
        )
        if run.revision != snapshot.revision():
            fail(
                "stale_revision",
                "Výsledek byl vypočten nad staršími podklady.",
                expected_revision=run.revision,
                current_revision=snapshot.revision(),
            )
        result = GenerationResult.model_validate(run.result)
        from .planning_schemas import AssignmentWeekPlacement, PlacementTerm

        # nove polozky nemaji ulozenou identitu; potvrzeni ji deterministicky odvozuje
        existing = {e["id"] for e in snapshot.rows("timetable_entries")}
        replacements = [
            AssignmentWeekPlacement(
                teaching_assignment_id=r.teaching_assignment_id,
                cycle_week_id=r.cycle_week_id,
                terms=[
                    PlacementTerm(
                        **(
                            t.model_dump()
                            | {
                                "entry_id": t.entry_id
                                if t.entry_id in existing
                                else None
                            }
                        )
                    )
                    for t in r.terms
                ],
            )
            for r in result.replacements
        ]
        response = persist_placements(
            current,
            fresh,
            snapshot,
            run.timetable_version_id,
            ApplyPlacements(**payload.model_dump(), replacements=replacements),
        )
        current.access.repo.audit(
            fresh,
            "timetable.generation_accepted",
            "timetable_runs",
            str(run_id),
            after={"command_id": str(payload.command_id)},
            operation="updated",
        )
        return response

    return command(current, actor, payload, "generation_accept", run_id, action)


def control_run(
    current: TimetableService,
    actor: AccessContext,
    run_id: UUID,
    payload: PlanningCommand,
    restart: bool,
) -> dict[str, Any]:
    def action(fresh: AccessContext, snapshot: PlanningSnapshot) -> GenerationRunRead:
        run = current.repo.entity(TimetableRuns, {"id": run_id})
        if restart:
            require(
                run.status in {"interrupted", "failed", "timed_out", "cancelled"},
                "Běh nelze znovu zařadit.",
            )
            if run.revision != snapshot.revision():
                fail(
                    "stale_revision",
                    "Pro změněné podklady založ nový běh.",
                    expected_revision=run.revision,
                    current_revision=snapshot.revision(),
                )
            run.status = "queued"
            run.cancel_requested = False
            run.worker_id = None
            run.error_reason = None
            run.result = None
            run.evaluated_nodes = 0
            run.started_at = None
            run.finished_at = None
            run.heartbeat_at = None
        elif run.status in {"queued", "running"}:
            run.cancel_requested = True
            if run.status == "queued":
                run.status = "cancelled"
                run.finished_at = utcnow()
        current.repo.add(run)
        current.repo.flush()
        current.access.repo.audit(
            fresh,
            "timetable.generation_restarted"
            if restart
            else "timetable.generation_cancelled",
            "timetable_runs",
            str(run_id),
            after={"command_id": str(payload.command_id)},
            operation="updated",
        )
        return GenerationRunRead.model_validate(run)

    return command(
        current,
        actor,
        payload,
        "generation_restart" if restart else "generation_cancel",
        run_id,
        action,
        verify_revision=restart,
    )


def _claim(engine: Engine, worker_id: UUID) -> UUID | None:
    with Session(engine) as session:
        expired = session.scalars(
            select(TimetableRuns)
            .where(
                col(TimetableRuns.status) == "running",
                col(TimetableRuns.heartbeat_at) < utcnow() - timedelta(seconds=30),
            )
            .with_for_update(skip_locked=True)
        ).all()
        for expired_run in expired:
            expired_run.status = "interrupted"
            expired_run.error_reason = "worker_lease_expired"
            expired_run.finished_at = utcnow()
            session.add(expired_run)
        run = session.scalars(
            select(TimetableRuns)
            .where(col(TimetableRuns.status) == "queued")
            .order_by(col(TimetableRuns.created_at), col(TimetableRuns.id))
            .with_for_update(skip_locked=True)
            .limit(1)
        ).first()
        if run is None:
            session.commit()
            return None
        run.status = "running"
        run.worker_id = worker_id
        run.started_at = utcnow()
        run.heartbeat_at = utcnow()
        run.finished_at = None
        run.attempt += 1
        session.add(run)
        session.commit()
        return run.id


def _execute(engine: Engine, worker_id: UUID, run_id: UUID) -> None:
    last_progress = 0.0

    def progress(nodes: int) -> bool:
        nonlocal last_progress
        if _worker_stop.is_set():
            return True
        if monotonic() - last_progress < 0.5:
            return False
        last_progress = monotonic()
        with Session(engine) as control:
            entity = control.get(TimetableRuns, run_id, with_for_update=True)
            if (
                entity is None
                or entity.worker_id != worker_id
                or entity.status != "running"
            ):
                return True
            entity.heartbeat_at = utcnow()
            entity.evaluated_nodes = nodes
            control.add(entity)
            control.commit()
            return entity.cancel_requested

    result = None
    nodes = 0
    reason = None
    try:
        with Session(engine) as session:
            current = service(session, readonly=True)
            source_run = current.repo.entity(TimetableRuns, {"id": run_id})
            snapshot = frozen_snapshot(current.repo, source_run.inputs)
            payload = GenerationRequest.model_validate(source_run.request)
            status, result, nodes = solve(
                current, snapshot, source_run.timetable_version_id, payload, progress
            )
            if _worker_stop.is_set():
                status = "interrupted"
                reason = "worker_stopped"
    except AccessError as error:
        status = "failed"
        reason = "invalid_inputs"
        logger.info("Generátor odmítl podklady běhu %s: %s", run_id, error.message)
    except Exception:
        status = "failed"
        reason = "solver_failure"
        logger.exception("Běh generátoru %s selhal.", run_id)
    with Session(engine) as session:
        run = session.get(TimetableRuns, run_id, with_for_update=True)
        if run is None or run.worker_id != worker_id or run.status != "running":
            return
        run.status = "cancelled" if run.cancel_requested else status
        run.result = result.model_dump(mode="json") if result else None
        run.evaluated_nodes = nodes
        run.error_reason = reason
        run.finished_at = utcnow()
        session.add(run)
        session.commit()


def _worker(engine: Engine) -> None:
    identity = uuid4()
    while not _worker_stop.is_set():
        try:
            run_id = _claim(engine, identity)
            if run_id:
                _execute(engine, identity, run_id)
                continue
        except Exception:
            logger.exception("Pracovník generátoru nemohl načíst další běh.")
        _worker_stop.wait(1)


def start_worker(engine: Engine) -> None:
    global _worker_thread
    _worker_stop.clear()
    _worker_thread = threading.Thread(
        target=_worker, args=(engine,), name="timetable-generator", daemon=True
    )
    _worker_thread.start()


def stop_worker(engine: Engine) -> None:
    _worker_stop.set()
    if _worker_thread:
        _worker_thread.join(timeout=10)
