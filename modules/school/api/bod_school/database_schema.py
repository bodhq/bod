from bod_core.database_schema import exclusion
from sqlalchemy import Connection


def initialize(connection: Connection) -> None:
    exclusion(
        connection,
        "class_enrollments",
        "ex_student_enrollment",
        "student_id WITH =, daterange(valid_from, valid_to, '[)') WITH &&",
        "",
    )
    exclusion(
        connection,
        "teaching_group_memberships",
        "ex_group_membership",
        "group_id WITH =, student_id WITH =, "
        "daterange(valid_from, valid_to, '[)') WITH &&",
        "",
    )
    exclusion(
        connection,
        "school_years",
        "ex_school_year",
        "daterange(starts_on, ends_on, '[)') WITH &&",
        "",
    )
