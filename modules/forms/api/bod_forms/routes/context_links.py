from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.auth.dependencies import CurrentContextDep, SessionDep
from bod_core.domain.links import project_links
from bod_core.domain.router import domain_router
from bod_core.domain.service import authorize, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.modules import hook_results
from bod_core.operations.service import execute

from ..context_links import ContextCreate, ContextRead
from ..models import FormContextLink, FormVersion
from ..service import editable

router = domain_router("/forms/versions", "form context")


@router.post("/{version_id}/context", response_model=ContextRead, status_code=201)
def create_context(
    version_id: UUID,
    payload: ContextCreate,
    actor: CurrentContextDep,
    session: SessionDep,
) -> object:
    current = service(session, "form_versions", FormVersion, "forms.write")
    access_permission = (
        "forms.write" if "forms.write" in actor.permissions else "forms.manage"
    )

    def action(fresh: AccessContext) -> dict[str, Any]:
        version = current.repo.one("form_versions", id=version_id)
        authorize(
            editable(fresh, current.repo.one("school_forms", id=version["form_id"])),
            "Formulář patří jinému autorovi.",
        )

        def apply() -> dict[str, Any]:
            version = current.repo.one("form_versions", id=version_id)
            authorize(
                editable(
                    fresh, current.repo.one("school_forms", id=version["form_id"])
                ),
                "Formulář patří jinému autorovi.",
            )
            check_revision(payload, version)
            require(
                version["status"] == "draft", "Kontext lze upravit pouze u konceptu."
            )
            require(
                not current.repo.rows("form_context_links", version_id=version_id),
                "Formulář již má kontext.",
            )
            has_lesson = any(
                item is not None
                for item in (
                    payload.lesson_occurrence_id,
                    payload.timetable_entry_id,
                    payload.scheduled_date,
                )
            )
            require(
                has_lesson or payload.channel_id is not None,
                "Zvolte hodinu nebo kanál.",
            )
            occurrence_id = None
            if has_lesson:
                resolved = hook_results(
                    "school.resolve_lesson_reference",
                    current.repo,
                    fresh,
                    version,
                    payload.lesson_occurrence_id,
                    payload.timetable_entry_id,
                    payload.scheduled_date,
                )
                require(
                    len(resolved) == 1 and isinstance(resolved[0], UUID),
                    "Hodina není dostupná.",
                    reason="form_lesson_link_invalid",
                )
                occurrence_id = resolved[0]
            if payload.channel_id is not None:
                checks = hook_results(
                    "forms.validate_channel_link",
                    current.repo,
                    fresh,
                    version,
                    payload.channel_id,
                )
                require(
                    len(checks) == 1 and checks[0] is True,
                    "Kanál nebo jeho příjemci nejsou dostupní.",
                    reason="form_channel_link_invalid",
                )
            entity = FormContextLink(
                version_id=version_id,
                lesson_occurrence_id=occurrence_id,
                channel_id=payload.channel_id,
                created_by=fresh.user.id,
            )
            current.repo.add(entity)
            current.repo.flush()
            audit(current, fresh, "forms.context_linked", entity)
            return entity.model_dump(mode="json")

        result = execute(
            current.repo, fresh, payload, "forms.context_create", version_id, apply
        )
        return ContextRead.model_validate(
            project_links(current.repo, fresh, result, mask_ids=True)
        ).model_dump(mode="json")

    return current.transaction(actor, access_permission, action)


@router.get("/{version_id}/context", response_model=ContextRead | None)
def read_context(
    version_id: UUID, actor: CurrentContextDep, session: SessionDep
) -> object:
    current = service(session, "form_versions", FormVersion, "forms.read")
    access_permission = next(
        (
            p
            for p in ("forms.manage", "forms.write", "forms.read", "forms.respond")
            if p in actor.permissions
        ),
        "forms.read",
    )

    def read(fresh: AccessContext) -> ContextRead | None:
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        authorize(
            editable(fresh, form)
            or (
                "forms.read" in fresh.permissions
                and version["status"] in {"published", "closed", "archived"}
                and str(fresh.person_id) in version["recipient_ids"]
            ),
            "Formulář není dostupný.",
        )
        rows = current.repo.rows("form_context_links", version_id=version_id)
        if not rows:
            return None
        return ContextRead.model_validate(
            project_links(current.repo, fresh, dict(rows[0]), mask_ids=True)
        )

    return current.transaction(actor, access_permission, read)
