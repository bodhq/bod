import {
  AccentChoice,
  Button,
  ChoiceGroup,
  ContentColumns,
  DatePicker,
  Dialog,
  FormGrid,
  Input,
  NavigationButton,
  Panel,
  PanelHeader,
  PanelToolbar,
  Select,
  SelectionPicker,
  Stack,
  SubNavigation,
  SupportingText,
  SwitchField,
  TimePicker,
  toast,
  useTranslation,
} from "@bod/core";
import {
  Layers,
  Menu,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  TableProperties,
} from "lucide-react";
import { useState } from "react";
import { useMatch } from "react-router";

import "../../i18n/gallery";
import { FieldExamples } from "../components/FieldExamples";
import { GalleryClock } from "../components/GalleryClock";
import { GalleryMasthead } from "../components/GalleryMasthead";
import { RecordExamples } from "../components/RecordExamples";
import { StepExamples } from "../components/StepExamples";
import "../gallery.css";
import { usePreviewAppearance } from "../hooks/usePreviewAppearance";

const noticeExamples = [
  ["success", "savedExample"],
  ["info", "groupHint"],
  ["warning", "skippedExample"],
  ["error", "failedExample"],
] as const;
const base = "/app/dev/ui";

export default function GalleryView() {
  const { t } = useTranslation("gallery");
  const section = useMatch(`${base}/:section`)?.params.section;
  const [preview, setPreview, reset] = usePreviewAppearance();
  const [settingsOpen, setSettingsOpen] = useState(
    () => window.matchMedia("(min-width: 58rem)").matches,
  );
  const [open, setOpen] = useState(false);
  const [filterTime, setFilterTime] = useState("");
  const [filterDay, setFilterDay] = useState("");
  const [view, setView] = useState("week");
  const [group, setGroup] = useState("A");
  const [groups, setGroups] = useState<string[]>([]);
  const [states, setStates] = useState(false);
  const [query, setQuery] = useState("");
  const [groupName, setGroupName] = useState("");
  const [name, setName] = useState("");
  const choices = [
    { value: "week", label: t("week") },
    { value: "day", label: t("day") },
  ];
  const settings = {
    density: ["compact", "standard", "relaxed"],
    corners: ["subtle", "soft", "round"],
  } as const;
  const selection = (
    <Select searchable label={t("group")} value={group} onValueChange={setGroup}>
      {["A", "B", "C"].map((item) => (
        <option key={item} value={item}>
          {item}
        </option>
      ))}
    </Select>
  );
  const show = <Button onClick={() => setOpen(true)}>{t("preview")}</Button>;
  return (
    <main className="gallery">
      <GalleryMasthead
        dark={preview.theme === "dark"}
        onToggle={() =>
          setPreview({ ...preview, theme: preview.theme === "dark" ? "light" : "dark" })
        }
      />
      <div className="gallery-bar">
        <div className="gallery-sections">
          <SubNavigation
            label={t("section")}
            showTitle={false}
            items={[
              {
                title: t("controls"),
                href: base,
                icon: SlidersHorizontal,
                isActive: (path) => path === base || path === `${base}/`,
              },
              { title: t("surfaces"), href: `${base}/surfaces`, icon: Layers },
              { title: t("records"), href: `${base}/records`, icon: TableProperties },
              { title: t("navigation"), href: `${base}/navigation`, icon: Menu },
            ]}
          />
        </div>
        <NavigationButton
          size="default"
          disclosure
          aria-expanded={settingsOpen}
          aria-controls="gallery-settings"
          onClick={() => setSettingsOpen(!settingsOpen)}
        >
          <Settings2 aria-hidden="true" />
          {t("customize")}
        </NavigationButton>
      </div>
      <div className="gallery-workspace" data-settings={settingsOpen}>
        <aside id="gallery-settings" hidden={!settingsOpen}>
          <Panel surface="card" stack>
            <PanelHeader
              title={t("appearance")}
              actionLayout="fixed"
              actions={
                <NavigationButton aria-label={t("reset")} title={t("reset")} onClick={reset}>
                  <RotateCcw aria-hidden="true" />
                </NavigationButton>
              }
            />
            <Stack spacing="compact">
              <AccentChoice
                showLabel
                value={preview.accent}
                onChange={(accent) => setPreview({ ...preview, accent })}
              />
              {(["density", "corners"] as const).map((key) => (
                <Select
                  key={key}
                  label={t(key)}
                  value={preview[key]}
                  onValueChange={(value) => setPreview({ ...preview, [key]: value })}
                >
                  {settings[key].map((option) => (
                    <option key={option} value={option}>
                      {t(option)}
                    </option>
                  ))}
                </Select>
              ))}
              <SwitchField
                label={t("motion")}
                checked={preview.motion}
                onChange={(motion) => setPreview({ ...preview, motion })}
              />
            </Stack>
            <SupportingText>{t("note")}</SupportingText>
          </Panel>
        </aside>
        <Stack className="gallery-specimens">
          {section === "records" ? (
            <RecordExamples
              navigationHref={`${base}/navigation`}
              openGroup={(id) => {
                setGroup(id);
                setOpen(true);
              }}
            />
          ) : section === "surfaces" ? (
            <ContentColumns layout="paired">
              <Panel surface="card" stack>
                <PanelHeader title={t("long")} description={t("groupHint")} />
                <GalleryClock />
                <PanelToolbar actions={show}>{selection}</PanelToolbar>
              </Panel>
              <Panel stack>
                <PanelHeader title={t("long")} description={t("groupHint")} />
                <PanelToolbar>
                  <Button variant="secondary" onClick={() => setOpen(true)}>
                    {t("preview")}
                  </Button>
                </PanelToolbar>
              </Panel>
            </ContentColumns>
          ) : section === "navigation" ? (
            <>
              <StepExamples />
              <Panel stack>
                <PanelHeader title={t("filters")} />
                <FormGrid layout="filters">
                  {selection}
                  <DatePicker value={filterDay} onChange={setFilterDay} label={t("date")} />
                  <TimePicker value={filterTime} onChange={setFilterTime} label={t("time")} />
                </FormGrid>
                <PanelToolbar>
                  <Input
                    type="search"
                    fieldWidth="standard"
                    label={t("search")}
                    placeholder={t("sampleSearch")}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  <ChoiceGroup
                    label={t("layout")}
                    options={choices}
                    variant="filter"
                    value={view}
                    onChange={setView}
                  />
                </PanelToolbar>
                <Select
                  variant="navigation"
                  aria-label={t("layout")}
                  value={view}
                  onValueChange={setView}
                >
                  {choices.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </Select>
              </Panel>
              <Panel stack>
                <PanelHeader title={t("layout")} />
                <ChoiceGroup
                  variant="filter"
                  layout="grid"
                  stretch
                  label={t("layout")}
                  options={choices}
                  value={view}
                  onChange={setView}
                />
              </Panel>
            </>
          ) : (
            <>
              <Panel stack>
                <PanelHeader
                  title={t("fields")}
                  actions={
                    <SwitchField label={t("states")} checked={states} onChange={setStates} />
                  }
                  actionLayout="inline"
                />
                <FormGrid>
                  <Input
                    label={t("name")}
                    placeholder={t("sampleName")}
                    autoComplete="off"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                  <Input
                    type="search"
                    label={t("search")}
                    placeholder={t("sampleSearch")}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  {selection}
                  <Select label={t("layout")} value={view} onValueChange={setView}>
                    {choices.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                  {states && <Input label={t("disabled")} disabled placeholder={t("disabled")} />}
                  {states && (
                    <Input
                      label={t("groupName")}
                      description={t("groupNameHint")}
                      reserveErrors={[t("invalid")]}
                      value={groupName}
                      error={groupName.trim() ? undefined : t("invalid")}
                      onChange={(event) => setGroupName(event.target.value)}
                    />
                  )}
                </FormGrid>
              </Panel>
              <Panel stack>
                <PanelHeader title={t("actions")} />
                <PanelToolbar>
                  {show}
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setName("");
                      setGroupName("");
                      setQuery("");
                      setGroup("A");
                      setGroups([]);
                      setView("week");
                    }}
                  >
                    {t("clear")}
                  </Button>
                  {states && <Button disabled>{t("disabled")}</Button>}
                  {states && <Button isLoading>{t("pending")}</Button>}
                </PanelToolbar>
              </Panel>
              <Panel>
                <PanelHeader title={t("notices")} />
                <PanelToolbar>
                  {noticeExamples.map(([kind, message]) => (
                    <NavigationButton
                      key={kind}
                      size="default"
                      onClick={() => toast[kind](t(message))}
                    >
                      {t(kind)}
                    </NavigationButton>
                  ))}
                </PanelToolbar>
              </Panel>
              <FieldExamples states={states} />
              <Panel>
                <SelectionPicker
                  label={t("groups")}
                  options={["A", "B", "C", "D"].map((value) => ({
                    value,
                    label: t("groupOption", { value }),
                  }))}
                  value={groups}
                  onChange={setGroups}
                  limit={4}
                  bulk
                />
              </Panel>
            </>
          )}
        </Stack>
      </div>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t("long")}
        showCancel
        description={t("groupHint")}
      >
        <Stack>
          {selection}
          <NavigationButton size="default" onClick={() => setOpen(false)}>
            {t("back")}
          </NavigationButton>
        </Stack>
      </Dialog>
    </main>
  );
}
