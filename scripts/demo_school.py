"""vytvori mistni demonstracni skolu pres verejne HTTP API."""

import argparse
import http.cookiejar
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from uuid import uuid4
from zoneinfo import ZoneInfo


class DemoError(Exception):
    """zprava bez hodnot z odpovedi serveru nebo souboru s ucty"""


def progress(label, detail):
    print(f"{label}  Hotovo  {detail}", flush=True)


class Api:
    def __init__(self, base):
        self.base = base.rstrip("/")
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )

    def call(self, method, path, body=None):
        request = urllib.request.Request(
            self.base + "/api/v1/" + path,
            method=method,
            data=json.dumps(body).encode() if body is not None else None,
            headers={"Content-Type": "application/json", "Origin": self.base},
        )
        try:
            with self.opener.open(request, timeout=90) as response:
                content = response.read()
                return json.loads(content) if content else None
        except urllib.error.HTTPError as error:
            # odpoved muze obsahovat osobni udaje i puvodni vstup
            error.close()
            raise DemoError(f"Požadavek {method} selhal (HTTP {error.code}).") from None

    def login(self, username, password):
        self.call("POST", "auth/login", {"username": username, "password": password})

    def all(self, path):
        rows = []
        while True:
            page = self.call("GET", f"{path}?offset={len(rows)}&limit=100")
            rows.extend(page)
            if len(page) < 100:
                return rows


class DemoSchool:
    def __init__(self, args):
        self.args = args
        self.state = json.loads(args.state.read_text()) if args.state.exists() else {}
        if self.state and (
            self.state["base"] != args.url
            or self.state["date"] != args.date.isoformat()
        ):
            raise DemoError("Soubor stavu patří jinému serveru nebo datu ukázky.")
        self.state.setdefault("base", args.url)
        self.state.setdefault("date", args.date.isoformat())
        self.objects = self.state.setdefault("objects", {})
        self.accounts = self.state.setdefault("accounts", {})
        self.clients = {}
        self.password = os.environ.get("BOD_DEMO_PASSWORD", "")
        if not 12 <= len(self.password) <= 128:
            raise DemoError(
                "Nastav BOD_DEMO_PASSWORD na heslo o délce 12 až 128 znaků."
            )
        self.admin = Api(args.url)
        credentials = json.loads(args.credentials.read_text())
        self.admin.login(credentials["username"], credentials["password"])
        required = {
            "users.manage",
            "school.manage",
            "rooms.manage",
            "timetable.edit",
            "timetable.publish",
            "timetable.substitute",
        }
        missing = required.difference(self.admin.call("GET", "auth/me")["permissions"])
        if missing:
            raise DemoError(
                "Pro přípravu ukázkové školy chybí oprávnění správce: "
                + ", ".join(sorted(missing))
            )
        self.existing_users = {row["username"] for row in self.admin.all("admin/users")}

    def save(self):
        self.args.state.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.args.state.with_suffix(".tmp")
        with open(
            temporary, "w", opener=lambda path, flags: os.open(path, flags, 0o600)
        ) as file:
            json.dump(self.state, file, ensure_ascii=False, indent=2)
        temporary.replace(self.args.state)

    def ensure(self, key, path, body=None, method="POST", client=None):
        if key not in self.objects:
            self.objects[key] = (client or self.admin).call(method, path, body)
            self.save()
        return self.objects[key]

    def account(self, username, first, last, role):
        issued = None
        if username not in self.accounts:
            if username in self.existing_users:
                raise DemoError(
                    "Účet už existuje mimo tuto ukázku. Zkontroluj soubor stavu."
                )
            issued = self.admin.call(
                "POST",
                "admin/users",
                {
                    "username": username,
                    "first_name": first,
                    "last_name": last,
                    "display_name": f"{first} {last}",
                    "role_codes": [role],
                },
            )
            self.accounts[username] = {
                "id": issued["user"]["id"],
                "username": username,
                "pending": True,
            }
            self.save()
        account = self.accounts[username]
        client = Api(self.args.url)
        if account.get("pending"):
            path = f"admin/users/{account['id']}"
            if issued is None and self.admin.call("GET", path)["activation_pending"]:
                issued = self.admin.call("POST", path + "/invitation")
            if issued:
                client.call(
                    "POST",
                    "auth/activation/complete",
                    {"token": issued["activation_code"], "new_password": self.password},
                )
            del account["pending"]
            self.save()
        client.login(username, account.get("initial_password", self.password))
        if "initial_password" in account:
            client.call(
                "POST",
                "auth/change-password",
                {
                    "current_password": account["initial_password"],
                    "new_password": self.password,
                },
            )
            del account["initial_password"]
            self.save()
            client.login(username, self.password)
        self.clients[username] = client
        return account

    def prepare_parent_access(self, parent_id, student_id, year, anchor):
        path = "school/parent-access-grants"
        context = self.admin.call("GET", f"{path}/context/{parent_id}/{student_id}")
        grants = self.admin.call(
            "GET", f"{path}?parent_id={parent_id}&student_id={student_id}"
        )
        # i po preruseni rozhoduje server. odvolane povereni nesmime obnovit
        if grants:
            today = str(datetime.now(ZoneInfo("Europe/Prague")).date())
            first = str(anchor - timedelta(days=14))
            last = str(anchor - timedelta(days=5))
            if not any(
                grant["revoked_at"] is None
                and grant["school_year_id"] in (None, year["id"])
                and grant["access_from"] <= today
                and (not grant["access_until"] or today < grant["access_until"])
                and (not grant["record_from"] or grant["record_from"] <= first)
                and (not grant["record_to"] or last < grant["record_to"])
                and grant["can_read"]
                and grant["can_request_excuse"]
                for grant in grants
            ):
                raise DemoError(
                    "Zkontrolujte dřívější oprávnění ukázkového rodiče. "
                    "Skript je neobnovuje ani nerozšiřuje."
                )
            return
        self.admin.call(
            "POST",
            path,
            {
                "parent_id": parent_id,
                "student_id": student_id,
                "school_year_id": year["id"],
                "command_id": str(uuid4()),
                "expected_revision": context["revision"],
                "relationship": "parent",
                "access_from": year["starts_on"],
                "access_until": year["ends_on"],
                "record_from": year["starts_on"],
                "record_to": year["ends_on"],
                "can_read": True,
                "can_request_excuse": True,
                "source": "Fiktivní rodina v místní ukázkové škole",
                "replace_existing": False,
            },
        )

    def run(self):
        anchor = self.args.date - timedelta(days=self.args.date.weekday())
        start_year = anchor.year if anchor.month >= 9 else anchor.year - 1
        start, end = date(start_year, 9, 1), date(start_year + 1, 9, 1)
        # na prelomu roku musi do fiktivniho obdobi patrit i historie a zmeny vyuky
        if getattr(self.args, "cover_demo_weeks", False):
            start = min(start, anchor - timedelta(weeks=2))
            end = max(end, anchor + timedelta(weeks=3))
        years = self.admin.all("school/school-years")
        existing = next((y for y in years if y["starts_on"] == str(start)), None)
        if existing and "year" not in self.objects:
            self.objects["year"] = existing
            self.save()
        year = self.ensure(
            "year",
            "school/school-years",
            {
                "name": f"{start_year}/{start_year + 1}",
                "starts_on": str(start),
                "ends_on": str(end),
            },
        )
        end = date.fromisoformat(year["ends_on"])
        self.account("skola.admin", "Petra", "Svobodová", "admin")
        teachers = [
            self.account(f"skola.ucitel{i + 1:02}", first, last, "teacher")
            for i, (first, last) in enumerate(
                [
                    ("Jana", "Novotná"),
                    ("Petr", "Dvořák"),
                    ("Lucie", "Černá"),
                    ("Tomáš", "Procházka"),
                    ("Kateřina", "Veselá"),
                    ("Martin", "Kučera"),
                ]
            )
        ]
        first_names = [
            "Adam",
            "Tereza",
            "Jakub",
            "Eliška",
            "Matěj",
            "Anna",
            "David",
            "Sofie",
            "Filip",
            "Karolína",
            "Ondřej",
            "Klára",
        ]
        last_names = [
            "Novák",
            "Nováková",
            "Svoboda",
            "Dvořáková",
            "Černý",
            "Procházková",
            "Veselý",
            "Kučerová",
            "Horák",
            "Němcová",
            "Pokorný",
            "Králová",
        ]
        students = [
            self.account(
                f"skola.zak{i + 1:03}",
                first_names[i % 12],
                last_names[(i + 2 * (i // 12)) % 12],
                "student",
            )
            for i in range(36)
        ]
        parents = [
            self.account(f"skola.rodic{i + 1:02}", first, last, "parent")
            for i, (first, last) in enumerate(
                [
                    ("Eva", "Nováková"),
                    ("Pavel", "Svoboda"),
                    ("Lenka", "Černá"),
                    ("Michal", "Veselý"),
                    ("Alena", "Horáková"),
                    ("Jiří", "Pokorný"),
                ]
            )
        ]
        progress(
            "Účty",
            f"Žáci {len(students)}, učitelé {len(teachers)}, rodiče {len(parents)}",
        )
        classes, groups = [], []
        for index, name in enumerate(["1.A", "1.B", "2.A"]):
            cls = self.ensure(
                f"class:{name}",
                "school/classes",
                {
                    "school_year_id": year["id"],
                    "name": name,
                    "grade_level": 1 if index < 2 else 2,
                    "class_teacher_id": teachers[index]["id"],
                },
            )
            classes.append(cls)
            groups.append(
                self.ensure(
                    f"group:{name}",
                    "school/teaching-groups",
                    {
                        "school_year_id": year["id"],
                        "name": name,
                        "membership_mode": "class_enrollment",
                        "source_class_id": cls["id"],
                    },
                )
            )
            for student in students[index * 12 : (index + 1) * 12]:
                self.ensure(
                    f"enrollment:{student['id']}",
                    "school/class-enrollments",
                    {
                        "student_id": student["id"],
                        "class_id": cls["id"],
                        "valid_from": str(start),
                    },
                )
        for index, parent in enumerate(parents):
            for child_index in [index, index + 12]:
                self.ensure(
                    f"parent:{parent['id']}:{child_index}",
                    "school/parent-students",
                    {
                        "parent_id": parent["id"],
                        "student_id": students[child_index]["id"],
                    },
                )
                self.prepare_parent_access(
                    parent["id"], students[child_index]["id"], year, anchor
                )
        subjects = [
            self.ensure(
                f"subject:{code}", "school/subjects", {"code": code, "name": name}
            )
            for code, name in [
                ("MAT", "Matematika"),
                ("CJL", "Český jazyk"),
                ("AJ", "Anglický jazyk"),
                ("INF", "Informatika"),
                ("DEJ", "Dějepis"),
                ("TV", "Tělesná výchova"),
            ]
        ]
        self.ensure(
            "room-type",
            "rooms/room-types",
            {"code": "demo_classroom", "name": "Učebna"},
        )
        building = self.ensure(
            "building",
            "rooms/buildings",
            {
                "code": "DEMO-A",
                "name": "Hlavní budova",
                "address": "Školní 12, Praha",
            },
        )
        floor = self.ensure(
            "floor",
            "rooms/building-floors",
            {
                "building_id": building["id"],
                "number": 1,
                "name": "První patro",
                "width": 1000,
                "height": 600,
            },
        )
        rooms = [
            self.ensure(
                f"room:{i}",
                "rooms",
                {
                    "code": f"D{201 + i}",
                    "name": name,
                    "room_type_code": "demo_classroom",
                    "capacity": 24,
                    "floor_id": floor["id"],
                    "x": 40 + (i % 3) * 300,
                    "y": 40 + (i // 3) * 280,
                    "width": 250,
                    "height": 220,
                },
            )
            for i, name in enumerate(
                [
                    "Matematika",
                    "Český jazyk",
                    "Jazyky",
                    "Počítačová učebna",
                    "Dějepis",
                    "Tělocvična",
                ]
            )
        ]
        plan = self.ensure(
            "plan",
            "timetable/teaching-plans",
            {
                "school_year_id": year["id"],
                "name": "Demonstrační škola",
                "cycle_anchor_monday": str(anchor),
            },
        )
        cycle = self.ensure(
            "cycle",
            "timetable/teaching-cycle-weeks",
            {
                "teaching_plan_id": plan["id"],
                "position": 1,
                "code": "A",
                "name": "Běžný týden",
            },
        )
        self.ensure(
            "step",
            "timetable/teaching-cycle-steps",
            {
                "teaching_plan_id": plan["id"],
                "cycle_week_id": cycle["id"],
                "position": 1,
                "duration_weeks": 1,
            },
        )
        grid = self.ensure(
            "grid", "timetable/time-grids", {"name": "Demonstrační zvonění"}
        )
        times = [
            ("08:00", "08:45"),
            ("08:55", "09:40"),
            ("10:00", "10:45"),
            ("10:55", "11:40"),
            ("11:50", "12:35"),
            ("12:45", "13:30"),
            ("13:30", "14:00"),
            ("14:10", "14:55"),
            ("15:05", "15:50"),
        ]
        # Dříve zveřejněné šestihodinové zvonění je neměnné.
        if "version" in self.objects and "slot:6" not in self.objects:
            times = times[:6]
        slots = [
            self.ensure(
                f"slot:{i}",
                "timetable/time-slots",
                {
                    "time_grid_id": grid["id"],
                    "position": i + 1,
                    "start_time": a,
                    "end_time": b,
                },
            )
            for i, (a, b) in enumerate(times)
        ]
        version = self.ensure(
            "version",
            "timetable/timetable-versions",
            {
                "teaching_plan_id": plan["id"],
                "time_grid_id": grid["id"],
                "name": "Řádný rozvrh",
                "valid_from": str(start),
                "valid_to": str(end),
            },
        )
        entries = []
        for class_index, group in enumerate(groups):
            # Sedmou hodinu necháme volnou pro oběd. V pondělí a ve čtvrtek
            # pokračují všechny třídy dvěma hodinami odpoledního vyučování.
            lessons = [
                (day, slot, (day + slot + class_index) % len(subjects))
                for day in range(5)
                for slot in range(len(slots) if day in (0, 3) else 6)
                if slot != 6
            ]
            loads = Counter(subject for _, _, subject in lessons)
            assignments = []
            for subject_index, subject in enumerate(subjects):
                assignment = self.ensure(
                    f"assignment:{class_index}:{subject_index}",
                    "timetable/teaching-assignments",
                    {
                        "teaching_plan_id": plan["id"],
                        "group_id": group["id"],
                        "subject_id": subject["id"],
                        "teacher_id": teachers[subject_index]["id"],
                    },
                )
                assignments.append(assignment)
                self.ensure(
                    f"load:{assignment['id']}",
                    "timetable/teaching-assignment-weeks",
                    {
                        "teaching_assignment_id": assignment["id"],
                        "cycle_week_id": cycle["id"],
                        "periods": loads[subject_index],
                    },
                )
            for day, slot, subject_index in lessons:
                entry = self.ensure(
                    f"entry:{class_index}:{day}:{slot}",
                    "timetable/timetable-entries",
                    {
                        "timetable_version_id": version["id"],
                        "teaching_assignment_id": assignments[subject_index]["id"],
                        "cycle_week_id": cycle["id"],
                        "day_of_week": day + 1,
                        "time_slot_id": slots[slot]["id"],
                        "room_id": rooms[subject_index]["id"],
                    },
                )
                entries.append((class_index, day, slot, subject_index, entry))
        self.ensure(
            "published", f"timetable/timetable-versions/{version['id']}/publish"
        )
        progress(
            "Rozvrh",
            f"Třídy {len(classes)}, hodin týdně {len(entries)}, učebny {len(rooms)}",
        )
        absences = defaultdict(list)
        for week_index in [-2, -1]:
            for class_index, day, slot, subject_index, entry in entries:
                lesson_date = anchor + timedelta(days=7 * week_index + day)
                key = f"lesson:{class_index}:{lesson_date}:{slot}"
                occurrence = self.ensure(
                    key + ":occurrence",
                    "timetable/materialize",
                    {
                        "timetable_entry_id": entry["id"],
                        "scheduled_date": str(lesson_date),
                    },
                )
                zone = ZoneInfo("Europe/Prague")
                begins = datetime.fromisoformat(
                    f"{lesson_date}T{times[slot][0]}"
                ).replace(tzinfo=zone)
                ends = datetime.fromisoformat(
                    f"{lesson_date}T{times[slot][1]}"
                ).replace(tzinfo=zone)
                topic = [
                    "Lineární rovnice a slovní úlohy",
                    "Práce s textem a větné členy",
                    "Past simple: a day at school",
                    "Tabulky, vzorce a bezpečnost na internetu",
                    "Průmyslová revoluce",
                    "Míčové hry a týmová spolupráce",
                ][subject_index]
                teacher = self.clients[teachers[subject_index]["username"]]
                lesson = self.ensure(
                    key,
                    "classbook/lessons",
                    {
                        "group_id": groups[class_index]["id"],
                        "subject_id": subjects[subject_index]["id"],
                        "actual_teacher_id": teachers[subject_index]["id"],
                        "actual_room_id": rooms[subject_index]["id"],
                        "lesson_occurrence_id": occurrence["id"],
                        "starts_at": begins.isoformat(),
                        "ends_at": ends.isoformat(),
                        "topic": topic,
                        "note": (
                            "Procvičení ve dvojicích, dokončení úloh v pracovním listu."
                        )
                        if slot == 0
                        else None,
                    },
                    client=teacher,
                )
                attendance = []
                for student_index, student in enumerate(
                    students[class_index * 12 : (class_index + 1) * 12]
                ):
                    status = "present"
                    if student_index == 0 and (
                        (week_index == -2 and day in [0, 1])
                        or (week_index == -1 and day in [0, 2, 4])
                    ):
                        status = "absent"
                    elif (student_index + day + slot + week_index) % 19 == 0:
                        status = "late"
                    elif (student_index * 3 + day + slot + week_index) % 31 == 0:
                        status = "released_early"
                    elif (student_index * 5 + day + slot + week_index) % 37 == 0:
                        status = "absent"
                    attendance.append(
                        {
                            "student_id": student["id"],
                            "status": status,
                            "late_minutes": 10 if status == "late" else None,
                            "missed_minutes": 45
                            if status == "absent"
                            else 15
                            if status == "released_early"
                            else None,
                            "note": "Příchod po začátku vyučování."
                            if status == "late"
                            else None,
                        }
                    )
                records = self.ensure(
                    key + ":attendance",
                    f"classbook/lessons/{lesson['id']}/attendance",
                    {
                        "records": attendance,
                    },
                    method="PUT",
                    client=teacher,
                )
                self.ensure(
                    key + ":signed",
                    f"classbook/classbook-entries/{lesson['id']}/sign",
                    client=teacher,
                )
                for record in records:
                    if record["status"] != "present":
                        absences[record["student_id"]].append(
                            {"record": record, "date": str(lesson_date)}
                        )
            week = anchor + timedelta(weeks=week_index)
            progress("Třídnice", f"Podepsaný týden od {week}")
        self.prepare_requests(students, parents, teachers, absences, anchor)
        self.prepare_current_week(
            anchor, entries, groups, teachers, subjects, rooms, times
        )
        for index, group in enumerate(groups):
            self.ensure(
                f"home-room:{index}",
                "rooms/group-home-rooms",
                {
                    "group_id": group["id"],
                    "room_id": rooms[index]["id"],
                },
            )
        self.ensure(
            "study-field",
            "school/study-fields",
            {
                "code": "DEMO-79-41-K/41",
                "name": "Gymnázium",
            },
        )
        self.state["counts"] = {
            "students": len(students),
            "teachers": len(teachers),
            "parents": len(parents),
            "classes": len(classes),
            "weekly_lessons": len(entries),
            "signed_lessons": 2 * len(entries),
            "attendance_records": 2 * len(entries) * 12,
        }
        self.save()
        progress("Ukázková škola", "Stav byl uložen.")

    def prepare_current_week(
        self, anchor, entries, groups, teachers, subjects, rooms, times
    ):
        zone = ZoneInfo("Europe/Prague")
        for class_index, group in enumerate(groups):
            entry = next(item[4] for item in entries if item[:3] == (class_index, 0, 0))
            occurrence = self.ensure(
                f"today:{class_index}:occurrence",
                "timetable/materialize",
                {
                    "timetable_entry_id": entry["id"],
                    "scheduled_date": str(anchor),
                },
            )
            teacher = self.clients[teachers[class_index]["username"]]
            self.ensure(
                f"today:{class_index}:draft",
                "classbook/lessons",
                {
                    "group_id": group["id"],
                    "subject_id": subjects[class_index]["id"],
                    "actual_teacher_id": teachers[class_index]["id"],
                    "actual_room_id": rooms[class_index]["id"],
                    "lesson_occurrence_id": occurrence["id"],
                    "starts_at": datetime.fromisoformat(f"{anchor}T{times[0][0]}")
                    .replace(tzinfo=zone)
                    .isoformat(),
                    "ends_at": datetime.fromisoformat(f"{anchor}T{times[0][1]}")
                    .replace(tzinfo=zone)
                    .isoformat(),
                    "topic": "Opakování a samostatná práce",
                },
                client=teacher,
            )
        for day, slot, change in [
            (
                1,
                0,
                {
                    "replacement_teacher_id": teachers[0]["id"],
                    "note": "Suplování za vyučujícího.",
                },
            ),
            (
                1,
                1,
                {
                    "room_changed": True,
                    "replacement_room_id": rooms[0]["id"],
                    "note": "Změna učebny kvůli údržbě.",
                },
            ),
            (
                2,
                3,
                {"change_type": "cancelled", "note": "Výuka odpadá kvůli školní akci."},
            ),
        ]:
            entry = next(item[4] for item in entries if item[:3] == (0, day, slot))
            occurrence = self.ensure(
                f"change:{day}:{slot}:occurrence",
                "timetable/materialize",
                {
                    "timetable_entry_id": entry["id"],
                    "scheduled_date": str(anchor + timedelta(days=day)),
                },
            )
            self.ensure(
                f"change:{day}:{slot}",
                "timetable/lesson-changes",
                {
                    "lesson_occurrence_id": occurrence["id"],
                    "change_type": "modified",
                    **change,
                },
            )
        extra_day = anchor + timedelta(days=1)
        self.ensure(
            "extraordinary",
            "classbook/lessons",
            {
                "group_id": groups[0]["id"],
                "subject_id": subjects[3]["id"],
                "actual_teacher_id": teachers[3]["id"],
                "actual_room_id": rooms[3]["id"],
                "starts_at": datetime.fromisoformat(f"{extra_day}T14:30")
                .replace(tzinfo=zone)
                .isoformat(),
                "ends_at": datetime.fromisoformat(f"{extra_day}T15:15")
                .replace(tzinfo=zone)
                .isoformat(),
                "topic": "Projektový seminář: bezpečný internet",
                "note": "Mimořádná výuka pro třídu 1.A.",
            },
            client=self.clients[teachers[3]["username"]],
        )
        self.ensure(
            "planning-version",
            "timetable/timetable-versions",
            {
                "teaching_plan_id": self.objects["plan"]["id"],
                "time_grid_id": self.objects["grid"]["id"],
                "based_on_version_id": self.objects["version"]["id"],
                "name": "Pracovní varianta rozvrhu",
                "status": "draft",
            },
        )

    def prepare_requests(self, students, parents, teachers, absences, anchor):
        scenarios = [
            (0, -14, "approved", "Nemoc, domácí léčení dle doporučení lékaře."),
            (0, -13, "rejected", "Rodinné důvody."),
            (0, -7, "partial", "Kontrola u lékaře a následný odpočinek."),
            (0, -5, "open", "Nachlazení a zvýšená teplota."),
            (12, -14, "withdrawn", "Chybně zadané období, žádost beru zpět."),
            (12, -13, "open", "Návštěva odborného lékaře."),
            (24, -14, "approved", "Účast na sportovní soutěži."),
        ]
        for index, offset, decision, reason in scenarios:
            student = students[index]
            day = str(anchor + timedelta(days=offset))
            records = [
                r["record"]["id"] for r in absences[student["id"]] if r["date"] == day
            ]
            if not records:
                raise DemoError(f"Chybí docházka ukázkové školy pro {day}.")
            author = parents[0] if index in [0, 12] else student
            client = self.clients[author["username"]]
            key = f"request:{index}:{offset}"
            request = self.ensure(
                key,
                "classbook/excuse-requests",
                {
                    "student_id": student["id"],
                    "reason": reason,
                    "attendance_record_ids": records,
                },
                client=client,
            )
            if decision == "withdrawn":
                self.ensure(
                    key + ":withdrawn",
                    f"classbook/excuse-requests/{request['id']}/withdraw",
                    client=client,
                )
            elif decision != "open":
                reviewer = self.clients[teachers[index // 12]["username"]]
                selected = records[:2] if decision == "partial" else records
                self.ensure(
                    key + ":decision",
                    f"classbook/excuse-requests/{request['id']}/decide",
                    {
                        "record_ids": selected,
                        "decision": "rejected"
                        if decision == "rejected"
                        else "approved",
                        "note": (
                            "Prosím upřesněte důvod absence a doložte "
                            "vyjádření zákonného zástupce."
                        )
                        if decision == "rejected"
                        else "Omluveno, děkuji za zprávu.",
                    },
                    client=reviewer,
                )


def main():
    parser = argparse.ArgumentParser(
        description="Vytvoří místní ukázkovou školu přes veřejné HTTP API."
    )
    parser.add_argument("--url", default="http://localhost:3000")
    parser.add_argument("--credentials", type=Path, required=True)
    parser.add_argument(
        "--date",
        type=date.fromisoformat,
        default=datetime.now(ZoneInfo("Europe/Prague")).date(),
    )
    state = Path("var/demo-school.json")
    for previous in (
        Path(".local-notes/operations/demo-school.json"),
        Path(".local-notes/demo-school.json"),
    ):
        if not state.exists() and previous.is_file():
            state = previous
            break
    parser.add_argument("--state", type=Path, default=state)
    args = parser.parse_args()
    if urllib.parse.urlparse(args.url).hostname not in {
        "localhost",
        "127.0.0.1",
        "::1",
    }:
        parser.error("Ukázková data lze nahrát pouze na místní server.")
    try:
        DemoSchool(args).run()
    except DemoError as error:
        print(f"Ukázková škola  Selhalo  {error}", file=sys.stderr)
        raise SystemExit(1) from None
    except (KeyError, TypeError, RuntimeError, ValueError, OSError):
        print(
            "Ukázková škola  Selhalo  Zkontroluj připojení, údaje účtu a soubor stavu.",
            file=sys.stderr,
        )
        raise SystemExit(1) from None


if __name__ == "__main__":
    main()
