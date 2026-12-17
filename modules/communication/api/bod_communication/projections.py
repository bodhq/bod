from datetime import date, datetime
from typing import Any
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.links import RecordTarget
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import DomainService
from bod_core.media.service import permitted
from bod_core.modules import hook_results, table_available
from bod_core.people.cards import account_card, identity_card
from pydantic import Field


class SourceContext(DomainRead):
    group_id: UUID | None = None
    group_name: str | None = None
    subject_id: UUID | None = None
    subject_name: str | None = None
    student_id: UUID | None = None
    student_name: str | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    due_at: datetime | None = None
    graded_on: date | None = None
    weight: float | None = None
    assessment_title: str | None = None
    included_in_average: bool | None = None
    value: str | None = None
    version_number: int | None = None


class SourceDescription(DomainRead):
    display_title: str
    context: SourceContext = Field(default_factory=SourceContext)
    open_target: RecordTarget


def person_name(row: dict[str, Any]) -> str:
    return (
        row.get("display_name")
        or " ".join(filter(None, [row.get("first_name"), row.get("last_name")]))
        or str(identity_card(row["id"], None, None, False, account=False)["handle"])
    )


def describe_source(
    current: DomainService,
    actor: AccessContext,
    source_type: str,
    source_id: UUID,
    prefetched: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    if not table_available(source_type) or not permitted(
        current, actor, source_type, source_id, False
    ):
        return None
    repo = current.repo
    rows = (
        [prefetched] if prefetched is not None else repo.rows(source_type, id=source_id)
    )
    if not rows:
        return None
    row = rows[0]
    context: dict[str, Any] = {}
    for key in ("starts_at", "ends_at", "due_at", "graded_on"):
        if row.get(key) is not None:
            context[key] = row[key]
    for key, table in (("group", "teaching_groups"), ("subject", "subjects")):
        identity = row.get(key + "_id")
        if identity:
            context[key + "_id"] = identity
            context[key + "_name"] = repo.one(table, id=identity)["name"]
    if row.get("student_id") and source_type != "student_grades":
        context["student_id"] = row["student_id"]
        context["student_name"] = person_name(repo.one("people", id=row["student_id"]))
    title = row.get("title")
    status = row.get("status") or row.get("change_type")
    if source_type == "form_versions":
        title = repo.one("school_forms", id=row["form_id"])["title"]
        context["version_number"] = row["number"]
    if source_type == "student_grades":
        if row.get("assessment_id"):
            assessment = repo.one("grading_assessments", id=row["assessment_id"])
            context["assessment_title"] = assessment["title"]
        title = context.get("assessment_title") or context.get("subject_name")
        if prefetched is None:
            title = person_name(repo.one("people", id=row["student_id"]))
        context["weight"] = float(row["weight"])
        context["included_in_average"] = (
            row["status"] == "published"
            and row["published_at"] is not None
            and row["value"] in row["scale_values"]
            and not repo.rows(
                "grade_retake_plans",
                original_grade_id=source_id,
                mode="replace",
                status="applied",
            )
        )
        context["value"] = row["value"]
    if source_type == "absence_excuse_requests":
        # podrobnosti omluvy ani cele oznamene obdobi nejsou soucasti obecneho odkazu
        title = context["student_name"]
    if source_type in {"lesson_occurrences", "lesson_changes"}:
        occurrence_id = (
            source_id
            if source_type == "lesson_occurrences"
            else row["lesson_occurrence_id"]
        )
        lessons = hook_results("school.lesson_projection", repo, actor, occurrence_id)
        if len(lessons) != 1 or not lessons[0]:
            return None
        lesson = lessons[0]
        context.update(
            {
                key: lesson[key]
                for key in (
                    "group_id",
                    "group_name",
                    "subject_id",
                    "subject_name",
                    "starts_at",
                    "ends_at",
                )
            }
        )
        title, status = lesson["subject_name"], lesson["status"]
    title = (
        title
        or context.get("subject_name")
        or context.get("group_name")
        or context.get("student_name")
    )
    if not title:
        return None
    module = {
        "student_grades": "grading",
        "school_assignments": "assignments",
        "school_forms": "forms",
        "form_versions": "forms",
        "activity_versions": "assignments",
        "classbook_entries": "classbook",
        "absence_excuse_requests": "classbook",
        "lesson_occurrences": "timetable",
        "lesson_changes": "timetable",
    }[source_type]
    return {
        "source_type": source_type,
        "source_id": source_id,
        "status": status,
        "display_title": title,
        "context": context,
        "open_target": {
            "module": module,
            "resource": source_type,
            "record_id": source_id,
            "api_path": "/api/v1/communication/references/sources/"
            + source_type
            + "/"
            + str(source_id),
        },
    }


def destination_description(
    repo: Any, actor: AccessContext, conversation: dict[str, Any]
) -> dict[str, Any]:
    members = repo.rows("conversation_members", conversation_id=conversation["id"])
    members = {row["user_id"] for row in members if row["removed_at"] is None}
    users = repo.table("users")
    from sqlalchemy import select

    rows = repo.db.execute(
        select(users).where(users.c.id.in_(members)).order_by(users.c.id)
    ).mappings()
    participants = [
        {
            "id": row["id"],
            **account_card(row, actor.user.id),
        }
        for row in rows
    ]
    others = [
        person["name"] for person in participants if person["id"] != actor.user.id
    ]
    display_title = conversation["title"] or ", ".join(
        others or [p["name"] for p in participants]
    )
    channels = repo.rows("communication_channels", conversation_id=conversation["id"])
    if channels:
        display_title = channels[0]["name"]
    return {
        "display_title": display_title,
        "participants": participants,
        "open_target": {
            "module": "communication",
            "resource": "conversations",
            "record_id": conversation["id"],
            "api_path": "/api/v1/communication/conversations/"
            + str(conversation["id"])
            + "/messages",
        },
    }
