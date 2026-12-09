from typing import TYPE_CHECKING, Any
from uuid import UUID, uuid5

from bod_core.access.services import AccessContext
from bod_core.domain.schemas import DomainRead
from fastapi.encoders import jsonable_encoder

from .preferences import PARAMETERS
from .schemas import PreferenceCode

if TYPE_CHECKING:
    from .services import TimetableService

PROFILE_ID = "school-defaults-1"
WEIGHTS: dict[PreferenceCode, int] = {
    "lunch_break": 1,
    "minimize_gaps": 5,
    "avoid_late_ends": 1,
    "spread_subjects": 50,
    "teacher_time": 5,
    "prefer_near_office": 1,
    "minimize_transfers": 1,
    "prefer_home_room": 1,
    "teaching_time": 5,
    "prefer_room": 2,
}
TARGETED = {"teacher_time", "prefer_near_office", "teaching_time", "prefer_room"}


class PreferenceDefault(DomainRead):
    code: PreferenceCode
    weight: int
    parameters: dict[str, Any]
    requires_target: bool


class PreferenceProfile(DomainRead):
    id: str = PROFILE_ID
    rules: list[PreferenceDefault]


class PreferenceDefaultsApplied(DomainRead):
    profile_id: str = PROFILE_ID
    timetable_version_id: UUID
    created_rule_ids: list[UUID]


def preference_profile() -> PreferenceProfile:
    assert set(WEIGHTS) == set(PARAMETERS)
    rules = []
    for code, weight in WEIGHTS.items():
        parameters = {
            name: field.get_default(call_default_factory=True)
            for name, field in PARAMETERS[code].model_fields.items()
            if not field.is_required()
        }
        rules.append(
            PreferenceDefault(
                code=code,
                weight=weight,
                parameters=jsonable_encoder(parameters),
                requires_target=code in TARGETED,
            )
        )
    return PreferenceProfile(rules=rules)


def install_defaults(
    current: "TimetableService", actor: AccessContext, version_id: UUID
) -> PreferenceDefaultsApplied:
    from .models import TimetablePreferences
    from .planning import fail
    from .resources import RESOURCES
    from .services import TimetableService

    version = current.repo.one("timetable_versions", id=version_id)
    if version["status"] != "draft":
        fail("version_not_draft", "version_not_draft")
    configured = {
        row["code"]
        for row in current.repo.rows(
            "timetable_preferences", timetable_version_id=version_id
        )
    }
    resource = next(r for r in RESOURCES if r.name == "timetable_preferences")
    preferences = TimetableService(current.repo.db, resource)
    preferences.repo = current.repo
    created = []
    for rule in preference_profile().rules:
        # vlastni nastaveni vcetne vahy nula ma prednost pred vychozim profilem
        if rule.requires_target or rule.code in configured:
            continue
        data = {
            "id": uuid5(version_id, "preference-default:" + rule.code),
            "timetable_version_id": version_id,
            "code": rule.code,
            "weight": rule.weight,
            "parameters": rule.parameters,
        }
        preferences.validate(data, None, actor)
        entity = TimetablePreferences.model_validate(data)
        current.repo.add(entity)
        current.repo.flush()
        preferences.audit(actor, entity, "created", None)
        created.append(entity.id)
    return PreferenceDefaultsApplied(
        timetable_version_id=version_id, created_rule_ids=created
    )
