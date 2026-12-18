from datetime import date
from typing import Literal
from uuid import UUID

from bod_core.access.service import AccessContext
from bod_core.domain.schemas import DomainRead
from bod_core.domain.service import DomainService, authorize, require
from bod_core.domain.workflows import record_revision
from bod_core.people.accounts import delegable_roles
from sqlalchemy import exists, func, or_, select

from .parent_access import ParentAccessSnapshot
from .people import role_filter

Purpose = Literal["school", "accounts", "registry", "people"]


def permission_for(purpose: Purpose, actor: AccessContext) -> str:
    if purpose == "accounts":
        return next(
            (
                code
                for code in (
                    "accounts.issue",
                    "users.manage",
                    "accounts.roles.assign",
                    "roles.manage",
                )
                if code in actor.permissions
            ),
            "accounts.issue",
        )
    return purpose + ".manage"


class PersonChoice(DomainRead):
    person_id: UUID
    record_code: str
    first_name: str | None
    last_name: str | None
    is_active: bool
    revision: str
    school_roles: list[str]
    registry_student_id: UUID | None = None
    account_id: UUID | None = None
    account_status: Literal["missing", "active", "pending", "inactive"] | None = None
    dm_user_id: UUID | None = None


class FamilyRelation(DomainRead):
    parent_id: UUID
    student_id: UUID
    name: str
    can_read: bool
    can_request_excuse: bool
    review_required: bool


class ClassRelation(DomainRead):
    class_id: UUID
    school_year_id: UUID
    name: str
    role: Literal["teacher", "student"]
    valid_from: date | None = None
    valid_to: date | None = None


class PersonContext(PersonChoice):
    classes: list[ClassRelation]
    family: list[FamilyRelation]
    delegable_role_codes: list[str]


def choices(
    current: DomainService,
    fresh: AccessContext,
    *,
    person_id: UUID | None = None,
    q: str = "",
    school_role: str | None = None,
    class_id: UUID | None = None,
    school_year_id: UUID | None = None,
    on_date: date | None = None,
    offset: int = 0,
    limit: int = 1,
) -> tuple[list[PersonChoice], int]:
    repo = current.repo
    p, u, r, roles = (
        repo.table(t)
        for t in ("persons", "users", "registry_students", "school_person_roles")
    )
    query = (
        select(
            p,
            u.c.id.label("uid"),
            u.c.is_active.label("enabled"),
            u.c.activation_pending,
            r.c.id.label("sid"),
            r.c.linked_user_id,
        )
        .select_from(
            p.outerjoin(u, u.c.person_id == p.c.id).outerjoin(
                r, r.c.person_id == p.c.id
            )
        )
        .where(p.c.redirected_to_id.is_(None))
    )
    if person_id:
        query = query.where(p.c.id == person_id)
    if q.strip():
        query = query.where(
            or_(
                *(
                    field.icontains(" ".join(q.split()), autoescape=True)
                    for field in (
                        p.c.first_name + " " + p.c.last_name,
                        p.c.last_name + " " + p.c.first_name,
                        p.c.record_code,
                        p.c.first_name,
                        p.c.last_name,
                    )
                )
            )
        )
    if school_role:
        query = query.where(role_filter(repo, p, school_role))
    if class_id or school_year_id or on_date:
        authorize(
            bool(fresh.permissions & {"school.manage", "registry.manage"}),
            "Výběr podle třídy není dostupný.",
        )
        e, c, y = (
            repo.table(t) for t in ("class_enrollments", "classes", "school_years")
        )
        filters = []
        if class_id:
            filters.append(c.c.id == class_id)
        if school_year_id:
            filters.append(c.c.school_year_id == school_year_id)
        if on_date:
            filters.extend([y.c.starts_on <= on_date, y.c.ends_on > on_date])
        scope = c.join(y, y.c.id == c.c.school_year_id)
        enrolled = (
            select(1)
            .select_from(scope.join(e, e.c.class_id == c.c.id))
            .where(*filters, e.c.student_id == p.c.id)
        )
        if on_date:
            enrolled = enrolled.where(
                e.c.valid_from <= on_date,
                or_(e.c.valid_to.is_(None), e.c.valid_to > on_date),
            )
        taught = (
            select(1).select_from(scope).where(*filters, c.c.class_teacher_id == p.c.id)
        )
        query = query.where(
            exists(enrolled)
            if school_role == "student"
            else exists(taught)
            if school_role == "teacher"
            else or_(exists(enrolled), exists(taught))
        )
    total = repo.db.execute(
        select(func.count()).select_from(query.subquery())
    ).scalar_one()
    rows = (
        repo.db.execute(
            query.order_by(p.c.last_name, p.c.first_name, p.c.id)
            .offset(offset)
            .limit(limit)
        )
        .mappings()
        .all()
    )
    grouped: dict[UUID, list[str]] = {row["id"]: [] for row in rows}
    for pid, role in repo.db.execute(
        select(roles.c.person_id, roles.c.role)
        .where(roles.c.person_id.in_(list(grouped)))
        .order_by(roles.c.role)
    ):
        grouped[pid].append(role)
    linked = {
        key: value
        for key, value in repo.db.execute(
            select(r.c.linked_user_id, r.c.person_id).where(
                r.c.linked_user_id.in_([row["uid"] for row in rows if row["uid"]])
            )
        ).all()
    }
    accounts = bool(
        fresh.permissions
        & {"accounts.issue", "users.manage", "accounts.roles.assign", "roles.manage"}
    )
    result = []
    for row in rows:
        pid, uid = row["id"], row["uid"]
        status = (
            "missing"
            if not uid
            else "active"
            if row["enabled"]
            else "pending"
            if row["activation_pending"]
            else "inactive"
        )
        dm = (
            "communication.use" in fresh.permissions
            and row["is_active"]
            and status == "active"
            and not row["activation_pending"]
            and uid != fresh.user.id
            and row["linked_user_id"] in (None, uid)
            and linked.get(uid, pid) == pid
        )
        result.append(
            PersonChoice.model_validate(
                dict(
                    person_id=pid,
                    record_code=row["record_code"],
                    first_name=row["first_name"],
                    last_name=row["last_name"],
                    is_active=row["is_active"],
                    revision=record_revision({col.name: row[col.name] for col in p.c}),
                    school_roles=grouped[pid],
                    registry_student_id=row["sid"]
                    if "registry.manage" in fresh.permissions
                    else None,
                    account_id=uid if accounts else None,
                    account_status=status if accounts else None,
                    dm_user_id=uid if dm else None,
                )
            )
        )
    return result, total


def context(
    current: DomainService, fresh: AccessContext, identity: UUID
) -> PersonContext:
    repo = current.repo
    seen = set()
    while True:
        require(
            identity not in seen,
            "Neplatné přesměrování osoby.",
            reason="person_redirect_cycle",
        )
        seen.add(identity)
        target = repo.one("persons", id=identity)["redirected_to_id"]
        if not target:
            break
        identity = target
    people, _ = choices(current, fresh, person_id=identity)
    person = people[0]
    family = []
    classes = []
    if "school.manage" in fresh.permissions:
        links = repo.rows("parent_students", student_id=identity) + repo.rows(
            "parent_students", parent_id=identity
        )
        snapshots = {
            pid: ParentAccessSnapshot(repo, pid)
            for pid in {link["parent_id"] for link in links}
        }
        for link in links:
            parent, student = link["parent_id"], link["student_id"]
            relative = repo.one(
                "persons", id=parent if student == identity else student
            )
            snapshot = snapshots[parent]
            family.append(
                FamilyRelation(
                    parent_id=parent,
                    student_id=student,
                    name=" ".join(
                        relative[k] or "" for k in ("first_name", "last_name")
                    ).strip()
                    or relative["record_code"],
                    can_read=student in snapshot.students(),
                    can_request_excuse=student
                    in snapshot.students(purpose="request_excuse"),
                    review_required=any(
                        g["student_id"] == student
                        and g["legacy"]
                        and not g["revoked_at"]
                        for g in snapshot.grants
                    ),
                )
            )
        for row in repo.rows("classes", class_teacher_id=identity):
            classes.append(
                ClassRelation(
                    class_id=row["id"],
                    school_year_id=row["school_year_id"],
                    name=row["name"],
                    role="teacher",
                )
            )
        for enrollment in repo.rows("class_enrollments", student_id=identity):
            row = repo.one("classes", id=enrollment["class_id"])
            classes.append(
                ClassRelation(
                    class_id=row["id"],
                    school_year_id=row["school_year_id"],
                    name=row["name"],
                    role="student",
                    valid_from=enrollment["valid_from"],
                    valid_to=enrollment["valid_to"],
                )
            )
    codes = (
        sorted(delegable_roles(current, fresh, identity)) if person.is_active else []
    )
    return PersonContext(
        **person.model_dump(),
        family=family,
        classes=classes,
        delegable_role_codes=codes,
    )
