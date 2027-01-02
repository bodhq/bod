import {
  zBuildingFloorsCreate,
  zBuildingsCreate,
  zEquipmentRemove,
  zEquipmentSet,
  zEquipmentTypeCreate,
  zEquipmentTypeUpdate,
  zRoomAvailabilityApiV1RoomsAvailabilityGetQuery,
  zRoomDistanceModelsCreate,
  zRoomsCreate,
  zRoomTypesCreate,
  zTransferTimeWrite,
} from "@bod/api-client/zod.gen";
import { requireValue } from "@bod/core";

const search = zRoomAvailabilityApiV1RoomsAvailabilityGetQuery.shape;

export const roomLimits = {
  searchLength: requireValue(search.q.unwrap().unwrap().maxLength),
  capacity: search.minimum_capacity.unwrap().unwrap(),
  searchQuantity: search.minimum_equipment_quantity.unwrap().unwrap(),
  searchTypes: requireValue(search.equipment_code.unwrap().unwrap().toJSONSchema().maxItems),
  equipmentCode: zEquipmentTypeCreate.shape.code,
  equipmentName: requireValue(zEquipmentTypeCreate.shape.name.maxLength),
  equipmentUpdateName: requireValue(zEquipmentTypeUpdate.shape.name.maxLength),
  equipmentReason: requireValue(zEquipmentTypeUpdate.shape.reason.maxLength),
  quantity: zEquipmentSet.shape.quantity,
  setReason: requireValue(zEquipmentSet.shape.reason.maxLength),
  removeReason: requireValue(zEquipmentRemove.shape.reason.maxLength),
  transferSeconds: requireValue(zTransferTimeWrite.shape.seconds.maxValue),
  transferSource: requireValue(zTransferTimeWrite.shape.source.maxLength),
  buildingAddress: requireValue(zBuildingsCreate.shape.address.unwrap().unwrap().maxLength),
  buildingCode: requireValue(zBuildingsCreate.shape.code.maxLength),
  buildingName: requireValue(zBuildingsCreate.shape.name.maxLength),
  floorName: requireValue(zBuildingFloorsCreate.shape.name.unwrap().unwrap().maxLength),
  roomCode: requireValue(zRoomsCreate.shape.code.maxLength),
  roomName: requireValue(zRoomsCreate.shape.name.unwrap().unwrap().maxLength),
  roomType: requireValue(zRoomsCreate.shape.room_type_code.maxLength),
  typeCode: requireValue(zRoomTypesCreate.shape.code.maxLength),
  typeName: requireValue(zRoomTypesCreate.shape.name.maxLength),
  modelName: requireValue(zRoomDistanceModelsCreate.shape.name.maxLength),
};
