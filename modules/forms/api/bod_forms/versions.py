from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.service import authorize, instant, require
from bod_core.domain.workflows import audit, check_revision, service
from bod_core.modules import run_hooks
from bod_core.notifications.service import emit
from bod_core.operations.schemas import RevisionCommand
from bod_core.operations.service import execute
from bod_core.users.models import utcnow
from sqlmodel import Session

from .models import (
    FormVersion,
    SchoolForm,
)
from .schemas import (
    CreateForm,
    FormVersionRead,
    ManageVersion,
    UpdateDraft,
)
from .service import (
    authorize_version_manager,
    editable,
    validate,
    view,
)


def create(*, payload: CreateForm, actor: AccessContext, session: Session) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        def apply() -> dict[str, Any]:
            validate(current.repo, payload)
            form = SchoolForm(title=payload.title, created_by=fresh.user.id)
            current.repo.add(form)
            current.repo.flush()
            version = FormVersion(
                form_id=form.id,
                number=1,
                fields=[f.model_dump() for f in payload.fields],
                recipient_ids=sorted(map(str, payload.recipient_ids)),
                due_at=payload.due_at,
                allow_response_edit=payload.allow_response_edit,
                allow_response_withdrawal=payload.allow_response_withdrawal,
            )
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.created", form)
            audit(current, fresh, "forms.version_created", version)
            return FormVersionRead.model_validate(
                view(version.model_dump(), form.model_dump(), fresh, current.repo)
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.create", None, apply)

    return current.transaction(actor, "forms.write", action)


def new_version(
    *, form_id: UUID, payload: CreateForm, actor: AccessContext, session: Session
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize(
            editable(fresh, current.repo.one("school_forms", id=form_id)),
            "Formulář patří jinému autorovi.",
        )

        def apply() -> dict[str, Any]:
            form = current.repo.one("school_forms", id=form_id)
            authorize(editable(fresh, form), "Formulář patří jinému autorovi.")
            require(
                payload.title == form["title"],
                "Název formuláře je neměnný; změň obsah nové verze.",
            )
            validate(current.repo, payload)
            number = (
                max(
                    v["number"]
                    for v in current.repo.rows("form_versions", form_id=form_id)
                )
                + 1
            )
            version = FormVersion(
                form_id=form_id,
                number=number,
                fields=[f.model_dump() for f in payload.fields],
                recipient_ids=sorted(map(str, payload.recipient_ids)),
                due_at=payload.due_at,
                allow_response_edit=payload.allow_response_edit,
                allow_response_withdrawal=payload.allow_response_withdrawal,
            )
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.version_created", version)
            return FormVersionRead.model_validate(
                view(version.model_dump(), form, fresh, current.repo)
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.version", form_id, apply)

    return current.transaction(actor, "forms.write", action)


def publish(
    *,
    version_id: UUID,
    payload: RevisionCommand,
    actor: AccessContext,
    session: Session,
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_version_manager(current.repo, fresh, version_id)

        def apply() -> dict[str, Any]:
            version = current.repo.entity(FormVersion, {"id": version_id})
            old = version.model_dump()
            form = current.repo.one("school_forms", id=version.form_id)
            authorize(editable(fresh, form), "Formulář patří jinému autorovi.")
            check_revision(payload, old)
            require(version.status == "draft", "Verze je již zveřejněná.")
            require(instant(version.due_at) > utcnow(), "Termín již uplynul.")
            version.status = "published"
            version.published_at = utcnow()
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.published", version, old)
            emit(
                current.repo,
                recipient_kind="person",
                key="forms:published:" + str(version.id),
                event_type="forms.published",
                source_type="form_versions",
                source_id=str(version.id),
                parameters={"version_id": str(version.id)},
                recipients={UUID(identity) for identity in version.recipient_ids},
            )
            run_hooks(
                "communication.context_published",
                current.repo,
                fresh,
                "form_versions",
                version.id,
            )
            return FormVersionRead.model_validate(
                view(version.model_dump(), form, fresh, current.repo)
            ).model_dump(mode="json")

        return execute(current.repo, fresh, payload, "forms.publish", version_id, apply)

    return current.transaction(actor, "forms.write", action)


def manage_version(
    *, version_id: UUID, payload: ManageVersion, actor: AccessContext, session: Session
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_version_manager(current.repo, fresh, version_id)

        def apply() -> dict[str, Any]:
            version = current.repo.entity(FormVersion, {"id": version_id})
            old = version.model_dump()
            form = current.repo.one("school_forms", id=version.form_id)
            authorize(editable(fresh, form), "Formulář patří jinému autorovi.")
            check_revision(payload, old)
            if payload.decision == "close":
                require(
                    version.status == "published",
                    "Ukončit lze jen zveřejněnou verzi.",
                    reason="form_close_invalid",
                )
                require(
                    payload.due_at is None,
                    "Termín se při ukončení nemění.",
                    reason="form_deadline_unexpected",
                )
                version.status = "closed"
            elif payload.decision == "extend":
                require(
                    version.status in {"published", "closed"},
                    "Tuto verzi nelze prodloužit.",
                    reason="form_extend_invalid",
                )
                require(
                    payload.due_at is not None
                    and payload.due_at.tzinfo is not None
                    and instant(payload.due_at)
                    > max(utcnow(), instant(version.due_at)),
                    "Nový termín musí být pozdější a v budoucnosti.",
                    reason="form_deadline_invalid",
                )
                assert payload.due_at is not None
                version.due_at = payload.due_at
                version.status = "published"
            else:
                require(
                    version.status in {"published", "closed"},
                    "Archivovat lze jen zveřejněnou nebo uzavřenou verzi.",
                    reason="form_archive_invalid",
                )
                require(
                    payload.due_at is None,
                    "Termín se při archivaci nemění.",
                    reason="form_deadline_unexpected",
                )
                version.status = "archived"
            current.repo.add(version)
            current.repo.flush()
            current.access.repo.audit(
                fresh,
                "forms.version_lifecycle_changed",
                "form_versions",
                str(version.id),
                before={
                    "status": old["status"],
                    "due_at": instant(old["due_at"]).isoformat(),
                },
                after={
                    "status": version.status,
                    "due_at": instant(version.due_at).isoformat(),
                    "reason": payload.reason,
                },
                operation="updated",
            )
            event_type = {
                "close": "forms.closed",
                "extend": "forms.deadline_extended",
                "archive": "forms.archived",
            }[payload.decision]
            emit(
                current.repo,
                recipient_kind="person",
                key="forms:lifecycle:"
                + str(fresh.user.id)
                + ":"
                + str(payload.command_id),
                event_type=event_type,
                source_type="form_versions",
                source_id=str(version.id),
                parameters={"version_id": str(version.id)},
                recipients={UUID(identity) for identity in version.recipient_ids},
            )
            return FormVersionRead.model_validate(
                view(version.model_dump(), form, fresh, current.repo)
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "forms.lifecycle", version_id, apply
        )

    return current.transaction(actor, "forms.write", action)


def update_draft(
    *, version_id: UUID, payload: UpdateDraft, actor: AccessContext, session: Session
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.write")

    def action(fresh: AccessContext) -> dict[str, Any]:
        authorize_version_manager(current.repo, fresh, version_id)

        def apply() -> dict[str, Any]:
            version = current.repo.entity(FormVersion, {"id": version_id})
            old = version.model_dump()
            form = current.repo.one("school_forms", id=version.form_id)
            authorize(editable(fresh, form), "Formulář patří jinému autorovi.")
            check_revision(payload, old)
            require(
                version.status == "draft",
                "Zveřejněné otázky lze změnit pouze novou verzí.",
                reason="form_version_not_draft",
            )
            validate(
                current.repo,
                CreateForm(
                    command_id=payload.command_id,
                    title=form["title"],
                    fields=payload.fields,
                    recipient_ids=payload.recipient_ids,
                    due_at=payload.due_at,
                ),
            )
            version.fields = [field.model_dump() for field in payload.fields]
            version.recipient_ids = sorted(map(str, payload.recipient_ids))
            version.due_at = payload.due_at
            version.allow_response_edit = payload.allow_response_edit
            version.allow_response_withdrawal = payload.allow_response_withdrawal
            current.repo.add(version)
            current.repo.flush()
            audit(current, fresh, "forms.draft_updated", version, old)
            return FormVersionRead.model_validate(
                view(version.model_dump(), form, fresh, current.repo)
            ).model_dump(mode="json")

        return execute(
            current.repo, fresh, payload, "forms.draft_update", version_id, apply
        )

    return current.transaction(actor, "forms.write", action)


def version_detail(
    *, version_id: UUID, actor: AccessContext, session: Session
) -> object:
    current = service(session, "school_forms", SchoolForm, "forms.read")
    permission = next(
        (
            code
            for code in ("forms.read", "forms.respond", "forms.write", "forms.manage")
            if code in actor.permissions
        ),
        "forms.read",
    )

    def read(fresh: AccessContext) -> object:
        version = current.repo.one("form_versions", id=version_id)
        form = current.repo.one("school_forms", id=version["form_id"])
        authorize(
            editable(fresh, form)
            or (
                version["status"] in {"published", "closed", "archived"}
                and str(fresh.person_id) in version["recipient_ids"]
            ),
            "K formuláři nemáš přístup.",
        )
        return view(version, form, fresh, current.repo)

    return current.transaction(actor, permission, read)
