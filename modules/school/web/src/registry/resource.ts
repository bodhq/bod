import { zRegistryStudentCreate } from "@bod/api-client/zod.gen";
import { defineResource, field, i18n, requireValue } from "@bod/core";
import { BookUser } from "lucide-react";
export const registryResource = defineResource({
  id: "registry_students",
  module: "school",
  icon: BookUser,
  get title() {
    return i18n.t("school:registry.title");
  },
  get description() {
    return i18n.t("school:registry.hint");
  },
  path: "/api/v1/registry/students",
  itemPath: "/api/v1/registry/students/{id}",
  detailFromList: true,
  permission: "registry.manage",
  keys: ["id"],
  canCreate: false,
  canDelete: () => false,
  fields: [
    field("first_name", { namespace: "school", key: "registry.firstName" }, "string", {
      required: true,
      maxLength: requireValue(zRegistryStudentCreate.shape.first_name.maxLength),
    }),
    field("last_name", { namespace: "school", key: "registry.lastName" }, "string", {
      required: true,
      maxLength: requireValue(zRegistryStudentCreate.shape.last_name.maxLength),
    }),
  ],
  readFields: ["first_name", "last_name"],
  createSchema: zRegistryStudentCreate,
});
