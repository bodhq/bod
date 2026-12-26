import type { PreflightRead } from "@bod/api-client";

import { zPreflightInput } from "@bod/api-client/zod.gen";
import {
  ChoiceGroup,
  CommandForm,
  DetailList,
  Input,
  Textarea,
  useCommandSession,
  useTranslation,
} from "@bod/core";
import { useState } from "react";

import { preflightCollection } from "../../api";
import { SavedFindings } from "./SavedFindings";

function originalBytes(file: File, message: string) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => reject(new Error(message));
    reader.onload = () => {
      const encoded = typeof reader.result === "string" ? reader.result.split(",")[1] : undefined;
      if (encoded) resolve(encoded);
      else reject(new Error(message));
    };
    reader.readAsDataURL(file);
  });
}

function resultKey(result: PreflightRead) {
  if (result.issue) return `admin.xml.${result.issue}` as const;
  if (!result.well_formed) return "admin.xml.xml_malformed";
  if (!result.profile_fields_checked) return "admin.xml.valid";
  if (result.local_valid === false || result.issues?.some((item) => item.severity !== "warning"))
    return "admin.xmlProfileFailed";
  return result.local_valid ? "admin.xmlProfilePassed" : "admin.xml.valid";
}

const fileTypes = zPreflightInput.shape.file_type.unwrap().unwrap().options;
export function PreflightForm({
  collection,
  onClose,
}: {
  collection: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("school");
  const checkSession = useCommandSession();
  const [fileType, setFileType] = useState<(typeof fileTypes)[number]>(
    zPreflightInput.shape.file_type.parse(undefined),
  );
  const [mode, setMode] = useState<"file" | "text">("file");
  const [file, setFile] = useState<File>();
  const [xml, setXml] = useState("");
  const [result, setResult] = useState<PreflightRead>();
  const [revision, change] = useState(0);
  function reset() {
    setResult(undefined);
    change((value) => value + 1);
  }
  const invalidFile = !!file && (file.size === 0 || file.size > 20_000_000);
  const issues = result?.issues ?? [];
  return (
    <CommandForm
      title={t("admin.checkXml")}
      values={{ hasInput: !!file || !!xml }}
      errorKey={String(revision)}
      onClose={onClose}
      disabled={mode === "file" ? !file || invalidFile : !xml.trim()}
      submitLabel={t("admin.checkXml")}
      onSubmit={async () => {
        setResult(undefined);
        checkSession();
        const body =
          mode === "file" && file
            ? { content_base64: await originalBytes(file, t("admin.readXmlError")) }
            : { xml };
        checkSession();
        const response = await preflightCollection(collection, { ...body, file_type: fileType });
        checkSession();
        if (response.collection_id !== collection) throw new Error(t("review.changed"));
        return response;
      }}
      onSaved={(response) => setResult(response as PreflightRead)}
    >
      <p>{t("admin.xmlHint")}</p>
      <ChoiceGroup
        label={t("report.xmlType")}
        showLabel
        value={fileType}
        options={fileTypes.map((value) => ({ value, label: value }))}
        onChange={(value) => {
          setFileType(value);
          reset();
        }}
      />
      <ChoiceGroup<"file" | "text">
        label={t("admin.xmlSource")}
        value={mode}
        options={[
          { value: "file", label: t("admin.xmlFile") },
          { value: "text", label: t("admin.xmlPaste") },
        ]}
        onChange={(value) => {
          setMode(value);
          setFile(undefined);
          reset();
        }}
      />
      {mode === "file" ? (
        <Input
          type="file"
          accept=".xml,application/xml,text/xml"
          required
          label={t("admin.xmlFileLabel")}
          description={t("admin.xmlFileHint")}
          error={invalidFile && t("admin.xmlSize")}
          onChange={(event) => {
            setFile(event.target.files?.[0]);
            reset();
          }}
        />
      ) : (
        <Textarea
          required
          maxLength={1000000}
          label={t("admin.xmlLabel")}
          description={t("admin.xmlPasteHint")}
          value={xml}
          onChange={(event) => {
            setXml(event.target.value);
            reset();
          }}
        />
      )}
      {result && (
        <div role="status" className="ui-stack">
          <p>{t(resultKey(result))}</p>
          <SavedFindings issues={issues.filter((item) => item.code !== result.issue)} />
          <DetailList
            items={[
              {
                key: "hash",
                label: t(mode === "file" ? "admin.fileHash" : "admin.xmlTextHash"),
                value: <code className="break-all">{result.sha256}</code>,
              },
            ]}
          />
        </div>
      )}
    </CommandForm>
  );
}
