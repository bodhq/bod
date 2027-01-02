import {
  BackButton,
  Button,
  Panel,
  PanelHeader,
  PanelToolbar,
  StepProgress,
  SupportingText,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

export function StepExamples() {
  const { t } = useTranslation("specimen");
  const [current, setCurrent] = useState(0);
  const steps = [t("group"), t("period"), t("preview")];
  const last = current === steps.length - 1;
  return (
    <Panel stack>
      <PanelHeader title={t("steps")} />
      <StepProgress steps={steps} current={current} label={t("steps")} compactOnNarrow />
      <SupportingText>
        {[t("chooseGroup"), t("choosePeriod"), t("reviewGroup")][current]}
      </SupportingText>
      <PanelToolbar>
        <BackButton label={t("back")} disabled={!current} onClick={() => setCurrent(current - 1)} />
        <Button onClick={() => setCurrent(last ? 0 : current + 1)}>
          {last ? t("restart") : t("next")}
        </Button>
      </PanelToolbar>
    </Panel>
  );
}
