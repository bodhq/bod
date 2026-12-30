from __future__ import annotations

import logging
import os
from importlib import import_module
from multiprocessing import get_context
from multiprocessing.connection import Connection
from threading import Event, Lock
from time import monotonic
from typing import TYPE_CHECKING, Any
from uuid import UUID

from bod_core.access.repository import AccessError
from bod_core.users.models import utcnow
from fastapi.encoders import jsonable_encoder
from sqlalchemy import Engine, create_engine, select, update
from sqlmodel import Session, col

if TYPE_CHECKING:
    from .schemas import GenerationPhase, GenerationResult

logger = logging.getLogger(__name__)


def _solve_job(
    database_url: str,
    run_id: UUID,
    channel: Connection,
    cancelled: Any,
) -> None:
    # jadro musi zaregistrovat vlastnictvi tabulek pred importem modelu agendy
    import_module("bod_core.database")
    from ..comparison import frozen_snapshot
    from ..models import TimetableRuns
    from ..planning import placement_state, service
    from .progress import record_quality_progress
    from .schemas import GenerationRequest, GenerationResult, GenerationSearchProgress
    from .service import result_replacements
    from .solver import solve

    observed: GenerationResult | None = None
    attempt = 1
    parent = os.getppid()
    last_progress = 0.0
    send_lock = Lock()

    def send(message: tuple[Any, ...]) -> None:
        # prubeh a kandidat prichazeji z ruznych vlaken; ramec musi zustat cely
        with send_lock:
            channel.send(message)

    def progress(nodes: int) -> bool:
        nonlocal last_progress
        if cancelled.is_set() or os.getppid() != parent:
            return True
        if monotonic() - last_progress >= 0.5:
            last_progress = monotonic()
            try:
                send(("progress", nodes))
            except (BrokenPipeError, EOFError, OSError):
                return True
        return False

    def publish(result: GenerationResult, nodes: int) -> None:
        nonlocal observed
        record_quality_progress(result, observed, utcnow(), attempt=attempt)
        observed = result
        send(("candidate", nodes, result.model_dump(mode="json")))

    def phase_changed(phase: GenerationPhase, cycle: int) -> None:
        send(
            (
                "phase",
                GenerationSearchProgress(
                    phase=phase, changed_at=utcnow(), cycle=cycle
                ).model_dump(mode="json"),
            )
        )

    engine = create_engine(database_url, pool_pre_ping=True)
    try:
        with Session(engine) as session:
            run = session.get(TimetableRuns, run_id)
            if run is None:
                send(("finished", "interrupted", None, 0, "worker_lease_expired", None))
                return
            attempt = max(1, run.attempt)
            current = service(session, readonly=True)
            version_id = run.timetable_version_id
            request = GenerationRequest.model_validate(run.request)
            snapshot = frozen_snapshot(current.repo, run.inputs)
            initial = None
            if run.result:
                saved = GenerationResult.model_validate(run.result)
                observed = saved
                if saved.complete:
                    initial, _ = placement_state(
                        current,
                        snapshot,
                        version_id,
                        result_replacements(snapshot, saved),
                    )
            session.rollback()
            status, result, nodes, reason = solve(
                current,
                snapshot,
                version_id,
                request,
                progress,
                publish,
                initial,
                search_seed=run.attempt,
                on_phase=phase_changed,
            )
            send(
                (
                    "finished",
                    status,
                    result.model_dump(mode="json") if result else None,
                    nodes,
                    reason,
                    None,
                )
            )
    except AccessError as error:
        send(
            (
                "finished",
                "failed",
                None,
                0,
                error.reason or "invalid_inputs",
                jsonable_encoder(error.context or {}),
            )
        )
    except (BrokenPipeError, EOFError, OSError):
        logger.info("generation_channel_closed")
    except Exception:
        logger.error("generation_process_failed")
        send(("finished", "failed", None, 0, "solver_failure", None))
    finally:
        channel.close()
        engine.dispose()


def execute_process(
    engine: Engine,
    worker_id: UUID,
    run_id: UUID,
    stop: Event,
) -> tuple[str, GenerationResult | None, int, str, dict[str, Any] | None]:
    from ..models import TimetableRuns
    from .schemas import GenerationResult

    context = get_context("spawn")
    receiver, sender = context.Pipe(duplex=False)
    cancelled = context.Event()
    process = context.Process(
        target=_solve_job,
        args=(
            engine.url.render_as_string(hide_password=False),
            run_id,
            sender,
            cancelled,
        ),
        name="timetable-solver",
    )
    try:
        process.start()
    except BaseException:
        sender.close()
        receiver.close()
        raise
    sender.close()
    nodes = 0
    best: dict[str, Any] | None = None
    candidate_changed = False
    search_progress: dict[str, Any] | None = None
    phase_changed = False
    outcome: tuple[Any, ...] | None = None
    last_save = 0.0
    cancelling_since: float | None = None
    try:
        while process.is_alive() or receiver.poll():
            if receiver.poll(0.1):
                try:
                    message = receiver.recv()
                except EOFError:
                    break
                if message[0] == "progress":
                    nodes = max(nodes, message[1])
                elif message[0] == "phase":
                    search_progress = message[1]
                    phase_changed = True
                elif message[0] == "candidate":
                    nodes = max(nodes, message[1])
                    best = message[2]
                    candidate_changed = True
                    last_save = 0.0
                elif message[0] == "finished":
                    outcome = message[1:]
                    break
            if monotonic() - last_save >= 0.5:
                with Session(engine) as control:
                    state = control.execute(
                        select(
                            col(TimetableRuns.worker_id),
                            col(TimetableRuns.status),
                            col(TimetableRuns.cancel_requested),
                        )
                        .where(col(TimetableRuns.id) == run_id)
                        .with_for_update()
                    ).first()
                    if (
                        state is None
                        or state.worker_id != worker_id
                        or state.status != "running"
                    ):
                        cancelled.set()
                    else:
                        if state.cancel_requested or stop.is_set():
                            cancelled.set()
                        values: dict[str, Any] = {
                            "heartbeat_at": utcnow(),
                            "evaluated_nodes": nodes,
                        }
                        if candidate_changed and best is not None:
                            values["result"] = best
                        if phase_changed:
                            values["search_progress"] = search_progress
                        control.execute(
                            update(TimetableRuns)
                            .where(col(TimetableRuns.id) == run_id)
                            .values(**values)
                        )
                        control.commit()
                        candidate_changed = False
                        phase_changed = False
                last_save = monotonic()
            if cancelled.is_set():
                if cancelling_since is None:
                    cancelling_since = monotonic()
                if monotonic() - cancelling_since >= 5:
                    process.terminate()
                    break
    finally:
        if process.is_alive():
            process.join(timeout=1)
        if process.is_alive():
            process.terminate()
        process.join(timeout=2)
        receiver.close()
    if outcome is not None:
        status, result, final_nodes, reason, error_context = outcome
        return (
            status,
            GenerationResult.model_validate(result)
            if result
            else GenerationResult.model_validate(best)
            if best
            else None,
            max(nodes, final_nodes),
            reason,
            error_context,
        )
    if not stop.is_set() and not cancelled.is_set():
        logger.error(
            "Generation worker exited without result: run_id=%s exitcode=%s nodes=%s",
            run_id,
            process.exitcode,
            nodes,
        )
    return (
        "interrupted" if stop.is_set() or not cancelled.is_set() else "cancelled",
        GenerationResult.model_validate(best) if best else None,
        nodes,
        "worker_stopped"
        if stop.is_set()
        else "cancelled"
        if cancelled.is_set()
        else "worker_process_exited",
        None,
    )
