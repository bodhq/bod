import type { ResourceDefinition, WorkflowDefinition } from "@bod/core";

import * as schemas from "@bod/api-client/zod.gen";
import { defineResource, field, i18n as moduleI18n } from "@bod/core";
import { ArrowRightLeft, CalendarOff, DoorOpen, Layers, MapPin, Route, Tags } from "lucide-react";

import { roomLimits } from "./limits";

export const resources: ResourceDefinition[] = [
  defineResource({
    id: "buildings",
    module: "rooms",
    get title() {
      return moduleI18n.t("rooms:copy.buildings");
    },
    get createLabel() {
      return moduleI18n.t("rooms:copy.newBuilding");
    },
    get description() {
      return moduleI18n.t("rooms:copy.sharedSchoolBuildingsAndFloors");
    },
    icon: MapPin,
    path: "/api/v1/rooms/buildings",
    itemPath: "/api/v1/rooms/buildings/{id}",
    permission: "rooms.manage",
    keys: ["id"],
    fields: [
      field("address", { namespace: "rooms", key: "copy.address" }, "string", {
        nullable: true,
        maxLength: roomLimits.buildingAddress,
      }),
      field("code", { namespace: "rooms", key: "copy.code" }, "string", {
        required: true,
        maxLength: roomLimits.buildingCode,
      }),
      field("name", { namespace: "rooms", key: "copy.name" }, "string", {
        required: true,
        maxLength: roomLimits.buildingName,
      }),
    ],
    readFields: ["address", "code", "id", "name"],
    createSchema: schemas.zBuildingsCreate,
    patchSchema: schemas.zBuildingsPatch,
  }),
  defineResource({
    id: "building_floors",
    module: "rooms",
    get title() {
      return moduleI18n.t("rooms:copy.floors");
    },
    get description() {
      return moduleI18n.t("rooms:copy.floorsHint");
    },
    get createLabel() {
      return moduleI18n.t("rooms:copy.newFloor");
    },
    icon: Layers,
    path: "/api/v1/rooms/building-floors",
    itemPath: "/api/v1/rooms/building-floors/{id}",
    permission: "rooms.manage",
    keys: ["id"],
    fields: [
      field("building_id", { namespace: "rooms", key: "copy.building" }, "uuid", {
        required: true,
        reference: "buildings",
      }),
      field("height", { namespace: "rooms", key: "copy.planHeight" }, "integer", {
        max: 2147483647.0,
        defaultValue: 1000,
        min: 1.0,
      }),
      field("name", { namespace: "rooms", key: "copy.name" }, "string", {
        nullable: true,
        maxLength: roomLimits.floorName,
      }),
      field("number", { namespace: "rooms", key: "copy.floorNumber" }, "integer", {
        required: true,
        min: -2147483648.0,
        max: 2147483647.0,
      }),
      field("width", { namespace: "rooms", key: "copy.planWidth" }, "integer", {
        max: 2147483647.0,
        defaultValue: 1000,
        min: 1.0,
      }),
    ],
    readFields: ["building_id", "height", "id", "name", "number", "width"],
    createSchema: schemas.zBuildingFloorsCreate,
    patchSchema: schemas.zBuildingFloorsPatch,
  }),

  defineResource({
    id: "rooms",
    module: "rooms",
    get title() {
      return moduleI18n.t("rooms:copy.rooms4");
    },
    get createLabel() {
      return moduleI18n.t("rooms:copy.newRoom");
    },
    get description() {
      return moduleI18n.t("rooms:copy.selectARoomToEditItsAvailability");
    },
    icon: DoorOpen,
    path: "/api/v1/rooms",
    itemPath: "/api/v1/rooms/{id}",
    permission: "rooms.manage",
    keys: ["id"],
    fields: [
      field("floor_id", { namespace: "rooms", key: "copy.floor" }, "uuid", {
        nullable: true,
        reference: "building_floors",
      }),
      field("x", { namespace: "rooms", key: "copy.horizontalPosition" }, "integer", {
        nullable: true,
        min: 0.0,
        max: 2147483647.0,
      }),
      field("y", { namespace: "rooms", key: "copy.verticalPosition" }, "integer", {
        nullable: true,
        min: 0.0,
        max: 2147483647.0,
      }),
      field("width", { namespace: "rooms", key: "copy.planWidth" }, "integer", {
        nullable: true,
        max: 2147483647.0,
        min: 1.0,
      }),
      field("height", { namespace: "rooms", key: "copy.planHeight" }, "integer", {
        nullable: true,
        max: 2147483647.0,
        min: 1.0,
      }),
      field("capacity", { namespace: "rooms", key: "copy.capacity" }, "integer", {
        required: true,
      }),
      field("code", { namespace: "rooms", key: "copy.code" }, "string", {
        required: true,
        maxLength: roomLimits.roomCode,
      }),
      field("is_active", { namespace: "rooms", key: "copy.active" }, "boolean", {
        defaultValue: true,
      }),
      field("name", { namespace: "rooms", key: "copy.name" }, "string", {
        nullable: true,
        maxLength: roomLimits.roomName,
      }),
      field("room_type_code", { namespace: "rooms", key: "copy.roomType" }, "string", {
        required: true,
        reference: "room_types",
        maxLength: roomLimits.roomType,
      }),
    ],
    readFields: [
      "floor_id",
      "x",
      "y",
      "width",
      "height",
      "capacity",
      "code",
      "id",
      "is_active",
      "name",
      "room_type_code",
    ],
    createSchema: schemas.zRoomsCreate,
    patchSchema: schemas.zRoomsPatch,
  }),
  defineResource({
    id: "room_types",
    module: "rooms",
    get title() {
      return moduleI18n.t("rooms:copy.roomTypes");
    },
    get createLabel() {
      return moduleI18n.t("rooms:copy.newRoomType");
    },
    get description() {
      return moduleI18n.t("rooms:copy.distinguishClassroomsLaboratoriesGymsAndOtherRoom");
    },
    icon: Tags,
    path: "/api/v1/rooms/room-types",
    itemPath: "/api/v1/rooms/room-types/{code}",
    permission: "rooms.manage",
    keys: ["code"],
    fields: [
      field("code", { namespace: "rooms", key: "copy.code" }, "string", {
        required: true,
        maxLength: roomLimits.typeCode,
      }),
      field("name", { namespace: "rooms", key: "copy.name" }, "string", {
        required: true,
        maxLength: roomLimits.typeName,
      }),
    ],
    readFields: ["code", "name"],
    createSchema: schemas.zRoomTypesCreate,
    patchSchema: schemas.zRoomTypesPatch,
  }),
  defineResource({
    id: "group_home_rooms",
    module: "rooms",
    get title() {
      return moduleI18n.t("rooms:copy.homeRooms");
    },
    get description() {
      return moduleI18n.t("rooms:copy.homeRoomsHint");
    },
    get createLabel() {
      return moduleI18n.t("rooms:copy.assignGroup");
    },
    icon: MapPin,
    path: "/api/v1/rooms/group-home-rooms",
    itemPath: "/api/v1/rooms/group-home-rooms/{group_id}",
    permission: "rooms.manage",
    keys: ["group_id"],
    fields: [
      field("group_id", { namespace: "rooms", key: "copy.group" }, "uuid", {
        required: true,
        reference: "teaching_groups",
      }),
      field("room_id", { namespace: "rooms", key: "copy.room" }, "uuid", {
        required: true,
        reference: "rooms",
      }),
    ],
    readFields: ["group_id", "room_id"],
    createSchema: schemas.zGroupHomeRoomsCreate,
    patchSchema: schemas.zGroupHomeRoomsPatch,
  }),
  defineResource({
    id: "room_distance_models",
    module: "rooms",
    get title() {
      return moduleI18n.t("rooms:copy.transferModels");
    },
    get description() {
      return moduleI18n.t("rooms:copy.transferModelsHint");
    },
    get createLabel() {
      return moduleI18n.t("rooms:copy.newTransferModel");
    },
    icon: Route,
    path: "/api/v1/rooms/room-distance-models",
    itemPath: "/api/v1/rooms/room-distance-models/{id}",
    permission: "rooms.manage",
    keys: ["id"],
    fields: [
      field("description", { namespace: "rooms", key: "copy.description" }, "string", {
        nullable: true,
      }),
      field("name", { namespace: "rooms", key: "copy.name" }, "string", {
        required: true,
        maxLength: roomLimits.modelName,
      }),
    ],
    readFields: [
      "created_at",
      "description",
      field("frozen_at", { namespace: "rooms", key: "copy.locked2" }, "date-time", {
        required: true,
        nullable: true,
      }),
      "id",
      "name",
    ],
    createSchema: schemas.zRoomDistanceModelsCreate,
    patchSchema: schemas.zRoomDistanceModelsPatch,
  }),
  defineResource({
    id: "room_connections",
    module: "rooms",
    get title() {
      return moduleI18n.t("rooms:copy.roomTransfers");
    },
    get description() {
      return moduleI18n.t("rooms:copy.roomTransfersHint");
    },
    get createLabel() {
      return moduleI18n.t("rooms:copy.connectRooms");
    },
    icon: ArrowRightLeft,
    path: "/api/v1/rooms/room-connections",
    itemPath: "/api/v1/rooms/room-connections/{distance_model_id}/{from_room_id}/{to_room_id}",
    permission: "rooms.manage",
    keys: ["distance_model_id", "from_room_id", "to_room_id"],
    fields: [
      field("distance_model_id", { namespace: "rooms", key: "copy.roomTransferModel" }, "uuid", {
        required: true,
        reference: "room_distance_models",
      }),
      field("from_room_id", { namespace: "rooms", key: "copy.fromRoom" }, "uuid", {
        required: true,
        reference: "rooms",
      }),
      field("relative_cost", { namespace: "rooms", key: "copy.transferCost" }, "number", {
        required: true,
      }),
      field("to_room_id", { namespace: "rooms", key: "copy.toRoom" }, "uuid", {
        required: true,
        reference: "rooms",
      }),
    ],
    readFields: [
      "distance_model_id",
      "from_room_id",
      field("relative_cost", { namespace: "rooms", key: "copy.transferCost" }, "string", {
        required: true,
      }),
      "to_room_id",
    ],
    createSchema: schemas.zRoomConnectionsCreate,
    patchSchema: schemas.zRoomConnectionsPatch,
  }),
  defineResource({
    id: "room_unavailability",
    module: "rooms",
    get title() {
      return moduleI18n.t("rooms:copy.roomUnavailability");
    },
    get description() {
      return moduleI18n.t("rooms:copy.roomUnavailabilityHint");
    },
    get createLabel() {
      return moduleI18n.t("rooms:copy.addUnavailability");
    },
    get emptyTitle() {
      return moduleI18n.t("rooms:copy.thisRoomHasNoAvailabilityRestrictions");
    },
    icon: CalendarOff,
    path: "/api/v1/rooms/room-unavailability",
    itemPath: "/api/v1/rooms/room-unavailability/{id}",
    permission: "rooms.manage",
    keys: ["id"],
    fields: [
      field("ends_at", { namespace: "rooms", key: "copy.ends" }, "date-time", { required: true }),
      field("reason", { namespace: "rooms", key: "copy.reason" }, "string", { nullable: true }),
      field("room_id", { namespace: "rooms", key: "copy.room" }, "uuid", {
        required: true,
        reference: "rooms",
      }),
      field("starts_at", { namespace: "rooms", key: "copy.starts" }, "date-time", {
        required: true,
      }),
    ],
    readFields: ["ends_at", "id", "reason", "room_id", "starts_at"],
    createSchema: schemas.zRoomUnavailabilityCreate,
    patchSchema: schemas.zRoomUnavailabilityPatch,
  }),
];
export const workflows: WorkflowDefinition[] = [];
