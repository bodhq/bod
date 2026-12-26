from datetime import date
from typing import Any, Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.repository import DomainRepository
from bod_core.domain.service import instant, require
from bod_core.domain.workflows import record_revision
from bod_core.modules import hook_results
from bod_core.users.models import utcnow
from bod_school.audiences import teaches_group
from bod_school.repository import group_students

from .schemas import (
    ActivityCapabilities,
    ActivityCatalogItem,
    CreateActivity,
    CreateActivityRevision,
)


def validate_content(
    payload: CreateActivity | CreateActivityRevision, kind: str
) -> None:
    require(
        payload.due_at.tzinfo is not None and instant(payload.due_at) > utcnow(),
        "Termín musí být v budoucnosti a obsahovat časové pásmo.",
        reason="activity_due_at_invalid",
        context={"field": "due_at"},
    )
    require(
        len({question.id for question in payload.questions}) == len(payload.questions),
        "Identifikátory otázek musí být jedinečné.",
        reason="activity_question_duplicate",
        context={"field": "questions"},
    )
    for index, question in enumerate(payload.questions):
        require(
            len(set(question.options)) == len(question.options)
            and all(0 < len(option.strip()) <= 1000 for option in question.options)
            and (
                question.correct_option in question.options
                if kind == "quiz"
                else question.correct_option is None
            ),
            "Otázka musí obsahovat jedinečné možnosti a správnou odpověď.",
            reason="activity_question_invalid",
            context={"field": f"questions.{index}"},
        )


def view(row: dict[str, Any]) -> dict[str, Any]:
    return row | {"revision": record_revision(row)}


def manager(actor: AccessContext, row: dict[str, Any]) -> bool:
    return "activities.manage" in actor.permissions or (
        "activities.write" in actor.permissions and row["created_by"] == actor.user.id
    )


def permission(actor: AccessContext) -> str:
    return (
        "activities.write"
        if "activities.write" in actor.permissions
        else "activities.manage"
    )


def evaluate_answer(kind: str, question: dict[str, Any], answer: str) -> bool | None:
    """V1 selects the exact option from the published version. Polls have no key."""
    require(
        answer in question["options"],
        "Odpověď nepatří mezi možnosti.",
        reason="activity_answer_invalid",
    )
    return answer == question["correct_option"] if kind == "quiz" else None


def evaluate_answers(
    version: dict[str, Any], answers: dict[str, str]
) -> dict[str, bool | None]:
    lookup = {question["id"]: question for question in version["questions"]}
    require(
        set(answers) <= set(lookup),
        "Odpověď obsahuje neznámou otázku.",
        reason="activity_unknown_question",
    )
    return {
        key: evaluate_answer(version["kind"], lookup[key], answer)
        for key, answer in answers.items()
    }


def student_access(
    actor: AccessContext,
    version: dict[str, Any],
    *,
    mode: Literal["self", "live"] = "self",
) -> bool:
    return (
        actor.context_type == "student"
        and version["delivery_mode"] == mode
        and version["status"] == "published"
        and str(actor.person_id) in version["recipient_ids"]
    )


def media_authorize(
    repo: DomainRepository,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    write: bool,
) -> bool | None:
    if source_type != "activity_versions":
        return None
    rows = repo.rows("activity_versions", id=source_id)
    if not rows:
        return False
    version = rows[0]
    return not write and (
        manager(actor, version)
        or (
            bool({"activities.read", "activities.respond"} & actor.permissions)
            and student_access(actor, version, mode=version["delivery_mode"])
        )
    )


def catalog_item(
    repo: DomainRepository, actor: AccessContext, row: dict[str, Any], day: date
) -> ActivityCatalogItem:
    group = repo.one("teaching_groups", id=row["group_id"])
    subject = repo.one("subjects", id=row["subject_id"])
    versions = repo.rows("activity_versions", activity_id=row["activity_id"])
    teaching = "activities.manage" in actor.permissions or teaches_group(
        repo, actor, row["group_id"], day, row["subject_id"]
    )
    active = row["archived_at"] is None
    draft = row["status"] == "draft" and active
    latest = row["number"] == max(
        (v["number"] for v in versions if v["status"] == "published"),
        default=0,
    )
    links = repo.rows("activity_context_links", version_id=row["id"])
    link = links[0] if links else {}
    channel_id = link.get("channel_id")
    if channel_id is not None and hook_results(
        "activities.can_view_channel", repo, actor, channel_id
    ) != [True]:
        channel_id = None
    return ActivityCatalogItem.model_validate(
        view(row)
        | {
            "group_name": group["name"],
            "subject_name": subject["name"],
            "school_year_id": group["school_year_id"],
            "lesson_occurrence_id": link.get("lesson_occurrence_id"),
            "channel_id": channel_id,
            "capabilities": ActivityCapabilities(
                can_edit=draft and teaching,
                can_publish=draft
                and teaching
                and instant(row["due_at"]) > utcnow()
                and bool(group_students(repo, row["group_id"], day)),
                can_archive=active,
                can_create_revision=active
                and teaching
                and latest
                and row["status"] == "published"
                and not any(
                    v["status"] == "draft" and v["archived_at"] is None
                    for v in versions
                ),
                can_create_live_session=active
                and row["status"] == "published"
                and row["delivery_mode"] == "live",
            ),
        }
    )
