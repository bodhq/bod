import type { SchoolPlan } from "./school-plan";

import {
  Dialog,
  FormActions,
  Input,
  i18n as moduleI18n,
  useConfirm,
  useTranslation as useModuleTranslation,
  useUnsavedChanges,
} from "@bod/core";
import { ArrowLeftRight, Building2, DoorOpen, Layers } from "lucide-react";
import { useId, useState } from "react";

import { TransferCostField } from "../transfers/components/TransferCostField";
import { relativeCost } from "../transfers/connections";
import { suggestBuildingCode } from "./school-plan";

export type SchoolAreaTarget =
  | { kind: "building"; id?: string }
  | { kind: "floor"; buildingId: string; id?: string }
  | { kind: "betweenBuildings" }
  | { kind: "link"; from: string; to: string };

export function SchoolAreaDialog({
  plan,
  target,
  onSave,
  onClose,
}: {
  plan: SchoolPlan;
  target: SchoolAreaTarget;
  onSave: (plan: SchoolPlan) => void;
  onClose: () => void;
}) {
  useModuleTranslation("rooms");
  const formId = useId();
  const building =
    "buildingId" in target
      ? plan.buildings.find((item) => item.id === target.buildingId)
      : target.kind === "building"
        ? plan.buildings.find((item) => item.id === target.id)
        : undefined;
  const floor =
    target.kind === "floor" ? building?.floors.find((item) => item.id === target.id) : undefined;
  const link =
    target.kind === "link"
      ? plan.links.find(
          (item) =>
            [item.from, item.to].sort().join("/") === [target.from, target.to].sort().join("/"),
        )
      : undefined;
  const initialName = target.kind === "floor" ? (floor?.name ?? "") : (building?.name ?? "");
  const initialCost =
    target.kind === "floor"
      ? (floor?.cost ?? "1")
      : target.kind === "building"
        ? (building?.betweenFloors ?? "3")
        : (link?.cost ?? plan.betweenBuildings);
  const initialCode =
    target.kind === "building"
      ? building?.code ||
        suggestBuildingCode(
          "BUDOVA",
          plan.buildings.map((item) => item.code),
        )
      : "";
  const initialNumber =
    target.kind === "floor"
      ? (floor?.number ?? Math.max(-1, ...(building?.floors.map((item) => item.number) ?? [])) + 1)
      : 0;
  const [name, setName] = useState(initialName);
  const [code, setCode] = useState(initialCode);
  const [number, setNumber] = useState(String(initialNumber));
  const [value, setValue] = useState(initialCost);
  const confirm = useConfirm();
  const dirty =
    name !== initialName ||
    code !== initialCode ||
    number !== String(initialNumber) ||
    value !== initialCost;
  useUnsavedChanges(dirty);
  const close = () =>
    dirty
      ? confirm({
          title: moduleI18n.t("rooms:copy.discardAreaChanges"),
          description: moduleI18n.t("rooms:copy.theChangeHasNotBeenAppliedTo"),
          confirmLabel: moduleI18n.t("rooms:copy.discardEdit"),
          destructive: true,
          onConfirm: onClose,
        })
      : onClose();
  const named = target.kind === "building" || target.kind === "floor";
  let valid = true;
  let floorNumber = initialNumber;
  try {
    relativeCost(value);
  } catch {
    valid = false;
  }
  if (target.kind === "floor") {
    floorNumber = Number(number);
    if (
      !Number.isInteger(floorNumber) ||
      building?.floors.some((item) => item.id !== target.id && item.number === floorNumber)
    )
      valid = false;
  }
  const buildingCode = code.trim();
  if (
    target.kind === "building" &&
    (!buildingCode ||
      buildingCode.length > 30 ||
      plan.buildings.some(
        (item) =>
          item.id !== target.id &&
          item.code.toLocaleUpperCase("cs") === buildingCode.toLocaleUpperCase("cs"),
      ))
  )
    valid = false;
  const title =
    target.kind === "building"
      ? target.id
        ? moduleI18n.t("rooms:copy.editBuildingAction")
        : moduleI18n.t("rooms:copy.addBuilding")
      : target.kind === "floor"
        ? target.id
          ? moduleI18n.t("rooms:copy.editFloor")
          : moduleI18n.t("rooms:copy.addFloor")
        : moduleI18n.t("rooms:copy.transferBetweenBuildings");
  return (
    <Dialog open title={title} onClose={close} className="school-area-dialog">
      <form
        id={formId}
        className="ui-stack"
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!valid || (named && !name.trim())) return;
          const cost = relativeCost(value);
          let next = plan;
          if (target.kind === "building") {
            const id = target.id ?? crypto.randomUUID();
            const created = {
              id,
              code: buildingCode,
              name: name.trim(),
              x: 24 + plan.buildings.length * 350,
              y: 140,
              betweenFloors: cost,
              floors: [
                {
                  id: crypto.randomUUID(),
                  name: moduleI18n.t("rooms:copy.groundFloor"),
                  number: 0,
                  cost: "1",
                  roomIds: [] as string[],
                },
              ],
            };
            next = {
              ...plan,
              buildings: target.id
                ? plan.buildings.map((item) =>
                    item.id === id
                      ? { ...item, code: buildingCode, name: name.trim(), betweenFloors: cost }
                      : item,
                  )
                : [...plan.buildings, created],
            };
          } else if (target.kind === "floor") {
            const id = target.id ?? crypto.randomUUID();
            next = {
              ...plan,
              buildings: plan.buildings.map((item) =>
                item.id === target.buildingId
                  ? {
                      ...item,
                      floors: target.id
                        ? item.floors.map((floor) =>
                            floor.id === id
                              ? { ...floor, name: name.trim(), number: floorNumber, cost }
                              : floor,
                          )
                        : [
                            ...item.floors,
                            { id, name: name.trim(), number: floorNumber, cost, roomIds: [] },
                          ],
                    }
                  : item,
              ),
            };
          } else if (target.kind === "betweenBuildings") next = { ...plan, betweenBuildings: cost };
          else
            next = {
              ...plan,
              links: [
                ...plan.links.filter(
                  (item) =>
                    [item.from, item.to].sort().join("/") !==
                    [target.from, target.to].sort().join("/"),
                ),
                { from: target.from, to: target.to, cost },
              ],
            };
          onSave(next);
          onClose();
        }}
      >
        {named && (
          <>
            <Input
              label={
                target.kind === "building"
                  ? moduleI18n.t("rooms:copy.buildingName")
                  : moduleI18n.t("rooms:copy.floorName")
              }
              placeholder={
                target.kind === "building"
                  ? moduleI18n.t("rooms:copy.forExampleMainBuilding")
                  : moduleI18n.t("rooms:copy.forExampleFirstFloor")
              }
              value={name}
              required
              maxLength={100}
              onChange={(event) => setName(event.target.value)}
              autoFocus
            />
            {target.kind === "building" ? (
              <Input
                label={moduleI18n.t("rooms:copy.buildingCode")}
                required
                maxLength={30}
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            ) : (
              <Input
                label={moduleI18n.t("rooms:copy.floorNumber")}
                type="number"
                step={1}
                required
                value={number}
                onChange={(event) => setNumber(event.target.value)}
              />
            )}
          </>
        )}
        {target.kind === "link" && (
          <p className="font-semibold">
            {plan.buildings.find((item) => item.id === target.from)?.name} {" ↔"}{" "}
            {plan.buildings.find((item) => item.id === target.to)?.name}
          </p>
        )}
        <p className="ui-eyebrow">
          {target.kind === "floor"
            ? moduleI18n.t("rooms:copy.school", {
                value0: building?.name ?? "",
                value1: name.trim() || moduleI18n.t("rooms:copy.newFloor"),
              })
            : target.kind === "building"
              ? moduleI18n.t("rooms:copy.school2", {
                  value0: name.trim() || moduleI18n.t("rooms:copy.newBuilding"),
                })
              : target.kind === "link"
                ? moduleI18n.t("rooms:copy.exceptionBetweenTwoBuildings")
                : moduleI18n.t("rooms:copy.wholeSchoolDefaultRule")}
        </p>
        <div className="school-rule-example" aria-hidden="true">
          <span>
            {target.kind === "floor" ? (
              <DoorOpen size={24} />
            ) : target.kind === "building" ? (
              <Layers size={24} />
            ) : (
              <Building2 size={24} />
            )}
            {target.kind === "floor"
              ? moduleI18n.t("rooms:copy.room")
              : target.kind === "building"
                ? moduleI18n.t("rooms:copy.floor")
                : moduleI18n.t("rooms:copy.building")}
          </span>
          <ArrowLeftRight size={20} />
          <span>
            {target.kind === "floor" ? (
              <DoorOpen size={24} />
            ) : target.kind === "building" ? (
              <Layers size={24} />
            ) : (
              <Building2 size={24} />
            )}
            {target.kind === "floor"
              ? moduleI18n.t("rooms:copy.room")
              : target.kind === "building"
                ? moduleI18n.t("rooms:copy.floor")
                : moduleI18n.t("rooms:copy.building")}
          </span>
        </div>
        <TransferCostField
          label={
            target.kind === "floor"
              ? moduleI18n.t("rooms:copy.betweenRoomsOnThisFloor")
              : target.kind === "building"
                ? moduleI18n.t("rooms:copy.betweenFloorsOfThisBuilding")
                : target.kind === "link"
                  ? moduleI18n.t("rooms:copy.betweenTheseTwoBuildings")
                  : moduleI18n.t("rooms:copy.betweenSchoolBuildings")
          }
          description={
            target.kind === "floor"
              ? moduleI18n.t("rooms:copy.appliesToTransfersBetweenAnyTwoRooms")
              : target.kind === "building"
                ? moduleI18n.t("rooms:copy.appliesToTransfersBetweenRoomsOnDifferent")
                : target.kind === "link"
                  ? moduleI18n.t("rooms:copy.appliesInBothDirectionsBetweenTheTwo")
                  : moduleI18n.t("rooms:copy.appliesInBothDirectionsBetweenAllBuildings")
          }
          value={value}
          onChange={setValue}
        />
        <FormActions
          form={formId}
          dirty={dirty}
          onCancel={close}
          disabled={!valid || (named && !name.trim())}
          submitLabel={
            named
              ? moduleI18n.t("rooms:copy.applyAreaToPlan")
              : moduleI18n.t("rooms:copy.applyRule")
          }
        />
      </form>
    </Dialog>
  );
}
