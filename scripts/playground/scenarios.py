"""Navazující situace ve fiktivních třídách."""

from datetime import datetime, time, timedelta
from uuid import NAMESPACE_URL, uuid5
from zoneinfo import ZoneInfo


def populate(school):
    day = school.args.date
    year = school.objects["year"]
    admin = school.clients["skola.admin"]

    def at(offset, hour):
        target = day + timedelta(days=offset)
        while target.weekday() > 4:
            target += timedelta(days=1)
        return datetime.combine(
            target, time(hour), ZoneInfo("Europe/Prague")
        ).isoformat()

    def post(key, client, path, **body):
        command = str(uuid5(NAMESPACE_URL, f"bod-demo/{year['id']}/{key}"))
        return school.ensure(
            "extra:" + key, path, dict(command_id=command, **body), client=client
        )

    def publish(key, client, path, item):
        return post(
            key + ":published",
            client,
            f"{path}/{item['id']}/publish",
            expected_revision=item["revision"],
        )

    for index, name in enumerate(("1.A", "1.B", "2.A")):
        group = school.objects[f"group:{name}"]["id"]
        student_names = [
            f"skola.zak{i + 1:03}" for i in range(index * 12, index * 12 + 12)
        ]
        students = [school.accounts[user]["id"] for user in student_names]
        teacher = school.clients["skola.ucitel01"]
        subject = school.objects["subject:MAT"]["id"]
        for n, (title, instructions) in enumerate(
            (
                (
                    "Rozpočet třídního výletu",
                    "Autobus stojí 6 000 Kč, vstupné 80 Kč na "
                    "osobu. Kolik zaplatí každý z 12 žáků? Uveďte postup.",
                ),
                ("Rovnice v praxi", "Vyřešte rovnici 3x + 7 = 28 a proveďte zkoušku."),
                (
                    "Geometrie ve třídě",
                    "Změřte lavici a vypočítejte její obvod a obsah.",
                ),
            )
        ):
            key = f"{name}:task:{n}"
            task = post(
                key,
                teacher,
                "assignments",
                title=title,
                instructions=instructions,
                group_id=group,
                subject_id=subject,
                due_at=at(2 + n * 3, 17),
                allow_resubmission=True,
            )
            if n == 2:
                continue
            publish(key, teacher, "assignments", task)
            for i in range(1 - n, 4 + n):
                post(
                    f"{key}:answer:{i}",
                    school.clients[student_names[i]],
                    f"assignments/{task['id']}/submissions",
                    text="6 000 / 12 + 80 = 580 Kč."
                    if n == 0
                    else "x = 7, protože 3 × 7 + 7 = 28.",
                )
        key = f"{name}:survey"
        survey = post(
            key,
            teacher,
            "forms",
            title=f"Kam na výlet s {name}?",
            recipient_ids=students,
            due_at=at(6, 16),
            allow_response_edit=True,
            fields=[
                dict(
                    id="place",
                    label="Které místo vás zajímá?",
                    type="choice",
                    options=["Planetárium", "Technické muzeum", "Botanická zahrada"],
                ),
                dict(id="note", label="Další návrh", type="short_text", required=False),
            ],
        )
        publish(key, teacher, "forms/versions", survey)
        for i, place in enumerate(
            ["Planetárium", "Technické muzeum", "Planetárium"], 1
        ):
            post(
                f"{key}:answer:{i}",
                school.clients[student_names[i]],
                f"forms/versions/{survey['id']}/responses",
                answers={"place": place},
            )
        key = f"{name}:chat"
        chat = post(
            key,
            teacher,
            "communication/conversations",
            member_ids=students,
            title=f"{name} – třídní výlet",
            kind="group",
        )
        for i, text in enumerate(
            [
                "Ve formulářích najdete hlasování o cíli výletu. "
                "Kdo spočítá cenu autobusu na osobu?",
                "Při dvanácti účastnících je to 500 Kč.",
                "Přesně tak. Nezapomeňte v úkolu ještě na vstupné.",
            ]
        ):
            post(
                f"{key}:{i}",
                teacher if i != 1 else school.clients[student_names[1]],
                f"communication/conversations/{chat['id']}/messages",
                body=text,
            )
        event = post(
            f"{name}:event",
            admin,
            "school-calendar/events",
            title=f"Projektové odpoledne {name}",
            target_group_ids=[group],
            starts_at=at(3 + index, 14),
            ends_at=at(3 + index, 16),
            location="Školní knihovna",
            description="Prezentace návrhů třídního výletu.",
            publish=False,
        )
        event_path = f"school-calendar/events/{event['id']}"
        if index != 2 and f"extra:{name}:publish-event" not in school.objects:
            preview = admin.call(
                "POST", f"{event_path}/audience-preview", {"target_group_ids": [group]}
            )
            post(
                f"{name}:publish-event",
                admin,
                f"{event_path}/publish",
                expected_revision=preview["event_revision"],
                audience_revision=preview["audience_revision"],
            )
        weighted_assessments(school, name, students, teacher)
        for i, student in enumerate(students):
            for j, code in enumerate(("MAT", "CJL", "AJ")):
                author = school.clients[f"skola.ucitel{j + 1:02}"]
                key = f"{name}:grade:{i}:{code}"
                grade = post(
                    key,
                    author,
                    "grading/grades",
                    group_id=group,
                    student_id=student,
                    subject_id=school.objects[f"subject:{code}"]["id"],
                    period_from=year["starts_on"],
                    period_to=year["ends_on"],
                    graded_on=str(day - timedelta(days=7 + j)),
                    scale=list("12345"),
                    scale_values={str(n): n for n in range(1, 6)},
                    weight="1",
                    value=str(1 + (i + j) % 4),
                    comment=["Slovní úlohy", "Rozbor textu", "Minulý čas"][j],
                )
                if j != 2 or i % 3:
                    publish(key, author, "grading/grades", grade)
        print(f"{name}  Úkoly, formuláře, komunikace, kalendář a známky", flush=True)

    for i in (0, 3):
        room = school.objects[f"room:{i}"]
        post(
            f"resource:room:{i}",
            admin,
            "reservations/resources",
            kind="room",
            room_id=room["id"],
            name=f"{room['code']} – {room['name']}",
            capacity=1,
        )

    for i, title in enumerate(
        ("Školní tablety", "Dataprojektor", "Robotické stavebnice")
    ):
        resource = post(
            f"resource:{i}",
            admin,
            "reservations/resources",
            kind="equipment",
            name=title,
            capacity=[16, 1, 6][i],
        )
        post(
            f"reservation:{i}",
            school.clients[f"skola.ucitel{i + 1:02}"],
            "reservations",
            resource_id=resource["id"],
            starts_at=at(2 + i, 9),
            ends_at=at(2 + i, 11),
            purpose="Projektová výuka",
            quantity=[8, 1, 3][i],
        )

    school.ensure(
        "extra:editable",
        f"timetable/timetable-versions/{school.objects['version']['id']}/clone",
        {"name": "Varianta pro úpravy", "plan_name": "Dílna rozvrhu"},
        client=admin,
    )
    post(
        "staff-event",
        admin,
        "school-calendar/events",
        title="Představení třídních projektů",
        target_group_ids=[school.objects["group:1.A"]["id"]],
        starts_at=at(8, 14),
        ends_at=at(8, 15),
        location="Aula",
        publish=False,
    )

    for name in ("1.A", "1.B", "2.A"):
        for i, action, feedback in [
            (
                0,
                "return",
                "Doplň ještě první krok po odečtení sedmi od obou stran rovnice.",
            ),
            (1, "feedback", "Správně, včetně zkoušky. Zkus sestavit podobnou rovnici."),
        ]:
            submission = school.objects[f"extra:{name}:task:1:answer:{i}"]
            post(
                f"{name}:{action}",
                school.clients["skola.ucitel01"],
                f"assignments/submissions/{submission['id']}/{action}",
                expected_revision=submission["revision"],
                feedback=feedback,
            )

    for key, users, title, text in [
        (
            "parents",
            ["skola.rodic01", "skola.rodic02"],
            "Konzultace pro rodiče",
            "Konzultace budou ve středu od 16 hodin v učebně D201. "
            "Který čas vám vyhovuje?",
        ),
        (
            "staff",
            ["skola.admin", "skola.ucitel02", "skola.ucitel03"],
            "Organizace projektového dne",
            "Tablety jsou rezervované. Prosím potvrďte, kdo "
            "převezme dohled v knihovně.",
        ),
    ]:
        chat = post(
            key,
            school.clients["skola.ucitel01"],
            "communication/conversations",
            member_ids=[school.accounts[user]["id"] for user in users],
            title=title,
            kind="group",
        )
        post(
            key + ":message",
            school.clients["skola.ucitel01"],
            f"communication/conversations/{chat['id']}/messages",
            body=text,
        )


def weighted_assessments(school, name, students, teacher):
    year = school.objects["year"]

    def save(key, path, **body):
        command = str(uuid5(NAMESPACE_URL, f"bod-demo/{year['id']}/{name}/{key}"))
        return school.ensure(
            f"extra:{name}:weighted:{key}",
            f"grading/{path}",
            dict(command_id=command, **body),
            client=teacher,
        )

    for index, (title, kind, weight, days) in enumerate(
        (
            ("Lineární rovnice", "written", 3, 18),
            ("Práce v hodině", "practical", 1, 12),
            ("Ústní zkoušení", "oral", 2, 4),
        )
    ):
        date = school.args.date - timedelta(days=days)
        date -= timedelta(days=max(0, date.weekday() - 4))
        fields = dict(
            group_id=school.objects[f"group:{name}"]["id"],
            subject_id=school.objects["subject:MAT"]["id"],
            period_from=year["starts_on"],
            period_to=year["ends_on"],
            graded_on=max(year["starts_on"], date.isoformat()),
            scale=list("12345"),
            scale_values={str(n): n for n in range(1, 6)},
            weight=str(weight),
        )
        task = save(kind, "assessments", title=title, kind=kind, **fields)
        save(
            f"{kind}:published",
            f"assessments/{task['id']}/publish",
            expected_revision=task["revision"],
        )
        for i, student in enumerate(students):
            key = f"{kind}:{student}"
            mark = save(
                key,
                "grades",
                assessment_id=task["id"],
                student_id=student,
                value=str(1 + (i + index) % 4),
                **fields,
            )
            save(
                f"{key}:published",
                f"grades/{mark['id']}/publish",
                expected_revision=mark["revision"],
            )
