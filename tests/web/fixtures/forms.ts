import type { FormProgress, FormVersionRead, ResponseRead } from "@bod/api-client";

const date = "2026-09-04T10:00:00Z";
const form: FormVersionRead = {
  id: "survey",
  form_id: "trip",
  number: 1,
  revision: "v1",
  title: "Výlet do Brna",
  created_at: date,
  published_at: date,
  due_at: "2099-12-10T10:00:00Z",
  author_name: "Jan Malý",
  can_manage: true,
  status: "published",
  fields: [
    { type: "choice", id: "ride", label: "Doprava", options: ["Vlak", "Autobus"], required: true },
    { type: "multiple_choice", id: "places", label: "Kam půjdeme?", options: ["Hrad", "Muzeum"] },
    { type: "boolean", id: "lunch", label: "Oběd" },
    { type: "number", id: "people", label: "Počet osob", minimum: 1, maximum: 5 },
    { type: "rating", id: "score", label: "Jak se těšíte?", rating_labels: ["Špatné", "Dobré"] },
    { type: "date", id: "day", label: "Den odjezdu" },
    { type: "long_text", id: "note", label: "Poznámka pro doprovod" },
  ],
};
const answers: ResponseRead[] = [
  {
    id: "result",
    respondent_name: "Eva Hájková",
    responded_by: "viewer",
    submitted_at: date,
    version_id: form.id,
    status: "submitted",
    answers: {
      ride: "Vlak",
      places: ["Hrad", "Muzeum"],
      lunch: false,
      people: 2,
      score: 2,
      day: "2027-01-03",
      note: "Vystoupíme v Kolíně",
    },
  },
];
const progress: FormProgress = {
  expected_count: 2,
  submitted_count: 1,
  missing_count: 1,
  matched_count: 1,
  offset: 0,
  limit: 50,
  missing: [{ id: "missing", name: "Jan Svoboda" }],
};
const inbox = {
  ...form,
  id: "inbox",
  form_id: "other",
  title: "Exkurze",
  can_manage: false,
  can_respond: true,
};
const draft: FormVersionRead = {
  ...form,
  id: "draft",
  title: "Nový výlet",
  form_id: "new-trip",
  status: "draft",
  published_at: null,
};

export function formResult({ pathname }: URL) {
  switch (pathname) {
    case "/api/v1/forms":
      return [form, inbox, draft];
    case "/api/v1/forms/versions/inbox":
      return inbox;
    case "/api/v1/forms/versions/draft":
      return draft;
    case "/api/v1/forms/versions/inbox/response-draft":
      return null;
    case "/api/v1/forms/versions/draft/context":
      return null;
    case "/api/v1/forms/versions/draft/progress":
      return { ...progress, submitted_count: 0, expected_count: 1, matched_count: 1 };
    case "/api/v1/forms/versions/survey/context":
      return { lesson_occurrence_id: "lesson", created_at: date, channel_id: null };
    case "/api/v1/forms/versions/survey":
      return form;
    case "/api/v1/forms/versions/survey/responses":
      return answers;
    case "/api/v1/forms/versions/survey/progress":
      return progress;
  }
}
