import { Button, DetailList, Input, useTranslation } from "@bod/core";
import { useState } from "react";

export function validPersonalId(value: string) {
  return /^\d{6}(?:\d{3,4}|[XY]\d{3})$/.test(value);
}

// pro osobni identifikator v opravnenem formulari, nezobrazuj v beznem seznamu.
export function PersonalIdField({
  value,
  onChange,
  required = true,
}: {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
}) {
  const { t } = useTranslation("school");
  const [visible, show] = useState(false);
  const [touched, touch] = useState(false);
  const [initial] = useState(value);
  const masked = !!value && !visible;
  return (
    <div className="ui-stack">
      {masked ? (
        <DetailList
          items={[{ key: "id", label: t("identity.number"), value: t("identity.hidden") }]}
        />
      ) : (
        <Input
          label={t("identity.number")}
          required={required}
          description={t("identity.format")}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={value}
          onChange={(event) => {
            show(true);
            onChange(event.target.value.replace(/[\s/]/g, "").toUpperCase());
          }}
          onBlur={() => touch(true)}
          error={
            touched && value && !validPersonalId(value)
              ? t("reportIssues.national_id_invalid")
              : undefined
          }
        />
      )}
      <div className="page-actions">
        {value && (
          <Button variant="secondary" size="sm" onClick={() => show(!visible)}>
            {t(visible ? "identity.hide" : "identity.reveal")}
          </Button>
        )}
        {masked && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              show(true);
              touch(false);
              onChange("");
            }}
          >
            {t("identity.replace")}
          </Button>
        )}
        {initial && value !== initial && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              show(false);
              onChange(initial);
            }}
          >
            {t("identity.revert")}
          </Button>
        )}
      </div>
    </div>
  );
}
