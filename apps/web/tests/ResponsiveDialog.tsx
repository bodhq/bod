import {
  Button,
  ChoiceGroup,
  CreateButton,
  Dialog,
  DialogActions,
  MasterDetail,
  PanelHeader,
  ViewSwitcher,
} from "@bod/core";
import { useState } from "react";

export default function ResponsiveDialog() {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [nested, setNested] = useState(false);
  const [grade, setGrade] = useState("1");
  if (location.search === "?navigation")
    return (
      <Dialog open title="Událost" onClose={() => {}} size="wide">
        <ViewSwitcher
          label="Obsah"
          value="2"
          onChange={() => {}}
          items={["Termíny", "Přihlášky", "Dopad na výuku"].map((title, i) => ({
            title,
            id: String(i),
          }))}
        />
        <Button>Další akce</Button>
      </Dialog>
    );
  if (location.search === "?create")
    return <PanelHeader title="Třídy" actions={<CreateButton>Nová třída</CreateButton>} />;
  return (
    <MasterDetail active={false} navigation={<Button>Seznam</Button>}>
      <Button onClick={() => setOpen(true)}>Otevřít kartu</Button>
      <Dialog open={open} title="Hodnocení" onClose={() => setOpen(false)} showCancel>
        <ChoiceGroup
          label="Známka"
          layout="icons"
          value={grade}
          onChange={setGrade}
          options={["1", "2", "3", "4", "5"].map((value) => ({
            value,
            label: value,
            content: value,
          }))}
        />
        {loaded &&
          Array.from({ length: 24 }, (_, i) =>
            i === 12 ? (
              <Button key="detail" onClick={() => setNested(true)}>
                Detail výsledku
              </Button>
            ) : (
              <p key={String(i)}>Výsledek {i + 1}</p>
            ),
          )}
        {nested && (
          <Dialog open title="Detail výsledku" showCancel onClose={() => setNested(false)}>
            Výsledek 13
          </Dialog>
        )}
        <DialogActions>
          <Button onClick={() => setLoaded(!loaded)}>Změnit obsah</Button>
        </DialogActions>
      </Dialog>
    </MasterDetail>
  );
}
