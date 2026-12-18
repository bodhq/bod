import pytest

from tests.api.factories.timetable import setup_plan


@pytest.fixture
def grading_setup(api, clients):
    teacher = clients(
        "teacher",
        {"grading.write", "grading.classification.decide", "activities.write"},
    )
    student = clients("student", {"grading.read"})
    data = setup_plan(api, teacher, student)
    return teacher, student, data
