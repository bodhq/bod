from datetime import timedelta
from typing import Any

from bod_core.access.service import AccessContext
from bod_core.domain.service import DomainService, conflict, instant, overlaps, require
from bod_core.modules import run_hooks
from bod_core.operations.service import reject
from bod_core.users.models import utcnow
from pydantic import BaseModel
from sqlmodel import SQLModel

from .schemas import RoomsCreate, RoomsPatch
from .search import room_impact


class RoomsDomainService(DomainService):
    def building_layout(self, actor: AccessContext, building_id: Any) -> dict[str, Any]:
        self.access.require(actor, self.resource.permission)
        building = self.repo.one("buildings", id=building_id)
        floors = sorted(
            self.repo.rows("building_floors", building_id=building_id),
            key=lambda floor: floor["number"],
        )
        for floor in floors:
            floor["rooms"] = sorted(
                self.repo.rows("rooms", floor_id=floor["id"]),
                key=lambda room: room["code"],
            )
        return building | {"floors": floors}

    def frozen(self, data: dict[str, Any]) -> None:
        table = self.resource.name
        if table == "room_distance_models":
            conflict(
                data.get("frozen_at") is not None, "Model vzdáleností je zmrazený."
            )
        if table == "room_connections":
            parent = self.repo.one("room_distance_models", id=data["distance_model_id"])
            conflict(parent["frozen_at"] is not None, "Model vzdáleností je zmrazený.")

    def validate(
        self,
        data: dict[str, Any],
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        super().validate(data, old, actor)
        self.frozen(data)
        if old:
            self.frozen(old)
        if self.resource.name == "rooms":
            self.validate_layout(data)
        if self.resource.name == "building_floors" and old:
            for room in self.repo.rows("rooms", floor_id=old["id"]):
                self.validate_layout(room, data)
        if self.resource.name == "room_connections":
            conflict(
                data["from_room_id"] == data["to_room_id"],
                "Spojnice musí vést mezi různými místnostmi.",
            )

    def apply_patch(
        self, fresh: AccessContext, key: dict[str, Any], payload: BaseModel
    ) -> SQLModel:
        if self.resource.name == "rooms" and isinstance(payload, RoomsPatch):
            self.check_room_impact(key, payload)
        return super().apply_patch(fresh, key, payload)

    def check_room_impact(self, key: dict[str, Any], payload: RoomsPatch) -> None:
        old = self.repo.one("rooms", **key)
        changes = payload.model_dump(
            exclude_unset=True, exclude={"impact_confirmation"}
        )
        proposed = old | changes
        RoomsCreate.model_validate({k: proposed[k] for k in RoomsCreate.model_fields})
        confirmation = payload.impact_confirmation
        restricted = (
            proposed["capacity"] < old["capacity"]
            or proposed["room_type_code"] != old["room_type_code"]
            or old["is_active"]
            and not proposed["is_active"]
        )
        if not restricted and confirmation is None:
            return

        now = utcnow()
        horizon = now + timedelta(days=366)
        if confirmation is not None:
            start, end = confirmation.starts_at, confirmation.ends_at
            if not (start < end <= start + timedelta(days=366) and now < end):
                reject("room_impact_stale", "Obnov náhled dopadu změny místnosti.")
            # presny zacatek z odpovedi zachovame i pri potvrzeni o chvili pozdeji
            preview = room_impact(self.repo, old, proposed, start, end)
            if confirmation.preview_revision != preview.preview_revision:
                reject(
                    "room_impact_stale", "Dopady se změnily. Obnov náhled místnosti."
                )
            if not restricted:
                return

        # kratsi interval nesmi umoznit vynechani dalsich dotcenych zaznamu
        future = room_impact(self.repo, old, proposed, now, horizon)
        # hodina se znamym poctem zaku, kteri se vejdou, je jen informativni
        required = [
            item
            for item in future.impacts
            if item.student_count is None
            or item.student_count > proposed["capacity"]
            or set(item.reasons) != {"capacity_review"}
        ]
        if not required:
            return
        if confirmation is None:
            reject("room_impact_required", "Zkontroluj dopady změny místnosti.")
            return
        if any(
            not overlaps(
                confirmation.starts_at,
                confirmation.ends_at,
                instant(item.starts_at),
                instant(item.ends_at),
            )
            for item in required
        ):
            reject(
                "room_impact_incomplete",
                "Náhled nepokrývá všechny dopady změny místnosti.",
                starts_at=now.isoformat(),
                ends_at=horizon.isoformat(),
            )

    def validate_layout(
        self, room: dict[str, Any], floor: dict[str, Any] | None = None
    ) -> None:
        coordinates = [room.get(key) for key in ("x", "y", "width", "height")]
        if room.get("floor_id") is not None and floor is None:
            floor = self.repo.one("building_floors", id=room["floor_id"])
        if all(value is None for value in coordinates):
            return
        require(
            floor is not None and all(value is not None for value in coordinates),
            "Umístění místnosti vyžaduje patro, x, y, šířku a výšku.",
        )
        if floor is not None:
            require(
                room["x"] + room["width"] <= floor["width"]
                and room["y"] + room["height"] <= floor["height"],
                "Místnost přesahuje rozměry patra.",
            )

    def validate_delete(self, old: dict[str, Any], actor: AccessContext) -> None:
        self.frozen(old)

    def after_write(
        self,
        data: dict[str, Any] | None,
        old: dict[str, Any] | None,
        actor: AccessContext,
    ) -> None:
        if self.resource.name == "rooms":
            run_hooks("rooms.changed", self.repo)
