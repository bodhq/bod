import math
from datetime import date
from decimal import Decimal
from typing import Annotated, Any, Literal

from bod_core.access.repository import AccessError
from bod_core.domain.schemas import DomainInput, DomainRead
from bod_core.domain.service import require
from pydantic import (
    Field,
    GetJsonSchemaHandler,
    SerializerFunctionWrapHandler,
    model_serializer,
)
from pydantic.json_schema import JsonSchemaValue
from pydantic_core import CoreSchema


class FormFieldRules(DomainRead):
    default_text_max_length: dict[str, int]
    default_max_files: int
    max_option_length: int
    max_rating_label_length: int
    min_rating_labels: int


FIELD_RULES = FormFieldRules(
    default_text_max_length={"text": 10000, "short_text": 500, "long_text": 10000},
    default_max_files=1,
    max_option_length=1000,
    max_rating_label_length=500,
    min_rating_labels=2,
)


class FieldCondition(DomainInput):
    field_id: str = Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")
    operator: Literal["equals", "not_equals", "contains", "answered"] = "equals"
    value: str | bool | int | float | None = None


class FormField(DomainInput):
    id: str = Field(pattern=r"^[a-z][a-z0-9_]{0,63}$")
    label: str = Field(min_length=1, max_length=500)
    type: Literal[
        "text",
        "short_text",
        "long_text",
        "choice",
        "multiple_choice",
        "boolean",
        "number",
        "date",
        "rating",
        "file",
    ]
    required: bool = True
    # meze kontroluje validate_fields s cestou k otazce, i starsi verze musi jit nacist
    options: list[
        Annotated[
            str,
            Field(
                json_schema_extra={
                    "minLength": 1,
                    "maxLength": FIELD_RULES.max_option_length,
                }
            ),
        ]
    ] = Field(default_factory=list, max_length=100)
    min_length: int | None = Field(default=None, ge=0, le=10000)
    max_length: int | None = Field(default=None, ge=1, le=10000)
    minimum: float | None = Field(default=None, allow_inf_nan=False, ge=-1e15, le=1e15)
    maximum: float | None = Field(default=None, allow_inf_nan=False, ge=-1e15, le=1e15)
    decimal_places: int | None = Field(default=None, ge=0, le=10)
    min_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    max_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    min_choices: int | None = Field(default=None, ge=0, le=100)
    max_choices: int | None = Field(default=None, ge=1, le=100)
    rating_labels: list[
        Annotated[
            str,
            Field(
                json_schema_extra={
                    "minLength": 1,
                    "maxLength": FIELD_RULES.max_rating_label_length,
                }
            ),
        ]
    ] = Field(default_factory=list, max_length=10)
    max_files: int | None = Field(default=None, ge=1, le=10)
    visible_when: list[FieldCondition] = Field(default_factory=list, max_length=20)

    @classmethod
    def __get_pydantic_json_schema__(
        cls, schema: CoreSchema, handler: GetJsonSchemaHandler
    ) -> JsonSchemaValue:
        # vynechani prazdnych rozsireni nemeni typovany kontrakt poli
        def definition(value: Any) -> Any:
            if isinstance(value, dict):
                return {
                    key: definition(item)
                    for key, item in value.items()
                    if key != "serialization"
                }
            if isinstance(value, list):
                return [definition(item) for item in value]
            return value

        return handler(definition(schema))

    @model_serializer(mode="wrap")
    def serialize(self, handler: SerializerFunctionWrapHandler) -> dict[str, Any]:
        # puvodni pole zustavaji ve stejnem otisku i pri opakovani starsiho prikazu
        data: dict[str, Any] = handler(self)
        original = {"id", "label", "type", "required", "options"}
        return {
            key: value
            for key, value in data.items()
            if key in original or value is not None and value != []
        }


def blank(value: Any) -> bool:
    return value is None or value == "" or value == []


def field_require(ok: bool, field_id: str, reason: str, **context: Any) -> None:
    require(
        ok,
        "Pole formuláře neodpovídá definici verze.",
        reason=reason,
        context={"field_id": field_id, "path": ["answers", field_id], **context},
    )


def parse_date(value: Any) -> date | None:
    if not isinstance(value, str) or len(value) != 10:
        return None
    try:
        parsed = date.fromisoformat(value)
        return parsed if parsed.isoformat() == value else None
    except ValueError:
        return None


def validate_fields(fields: list[FormField]) -> None:
    require(
        len({field.id for field in fields}) == len(fields),
        "Pole formuláře musí mít unikátní identifikátory.",
        reason="form_field_duplicate",
        context={"path": ["fields"]},
    )
    by_id = {field.id: field for field in fields}
    for field in fields:

        def valid(ok: bool, property: str, field: FormField = field) -> None:
            require(
                ok,
                "Definice pole formuláře je neplatná.",
                reason="form_field_invalid",
                context={"field_id": field.id, "path": ["fields", field.id, property]},
            )

        choices = field.type in {"choice", "multiple_choice"}
        valid(bool(field.options) if choices else not field.options, "options")
        valid(
            len(set(field.options)) == len(field.options)
            and all(
                0 < len(option.strip()) <= FIELD_RULES.max_option_length
                for option in field.options
            ),
            "options",
        )
        for names, supported in [
            (
                ("min_length", "max_length"),
                field.type in {"text", "short_text", "long_text"},
            ),
            (("minimum", "maximum", "decimal_places"), field.type == "number"),
            (("min_date", "max_date"), field.type == "date"),
            (("min_choices", "max_choices"), field.type == "multiple_choice"),
            (("max_files",), field.type == "file"),
        ]:
            valid(
                supported or all(getattr(field, name) is None for name in names),
                names[0],
            )
        for low, high in [
            (
                field.min_length,
                field.max_length or FIELD_RULES.default_text_max_length.get(field.type),
            ),
            (field.minimum, field.maximum),
            (field.min_choices, field.max_choices or len(field.options)),
        ]:
            valid(low is None or high is None or low <= high, "range")
        valid(
            field.max_choices is None or field.max_choices <= len(field.options),
            "max_choices",
        )
        for value in (field.min_date, field.max_date):
            valid(value is None or parse_date(value) is not None, "date_range")
        valid(
            field.min_date is None
            or field.max_date is None
            or field.min_date <= field.max_date,
            "date_range",
        )
        valid(
            (
                FIELD_RULES.min_rating_labels <= len(field.rating_labels)
                and all(
                    0 < len(label.strip()) <= FIELD_RULES.max_rating_label_length
                    for label in field.rating_labels
                )
            )
            if field.type == "rating"
            else not field.rating_labels,
            "rating_labels",
        )
        for condition in field.visible_when:
            valid(
                condition.field_id in by_id and condition.field_id != field.id,
                "visible_when",
            )
            source = by_id[condition.field_id]
            valid(
                condition.operator != "contains" or source.type == "multiple_choice",
                "visible_when",
            )
            valid(
                condition.value is None
                if condition.operator == "answered"
                else not blank(condition.value),
                "visible_when",
            )
            if condition.operator == "contains":
                valid(
                    isinstance(condition.value, str)
                    and condition.value in source.options,
                    "visible_when",
                )
            elif condition.operator != "answered":
                try:
                    validate_submitted_answers(
                        [source.model_dump() | {"required": False, "visible_when": []}],
                        {source.id: condition.value},
                        partial=True,
                    )
                except AccessError as error:
                    error.context = {
                        "field_id": field.id,
                        "path": ["fields", field.id, "visible_when"],
                    }
                    raise
    visited: set[str] = set()
    visiting: set[str] = set()

    def visit(identity: str) -> None:
        require(
            identity not in visiting,
            "Podmínky formuláře obsahují cyklus.",
            reason="form_condition_cycle",
            context={
                "field_id": identity,
                "path": ["fields", identity, "visible_when"],
            },
        )
        if identity in visited:
            return
        visiting.add(identity)
        for condition in by_id[identity].visible_when:
            visit(condition.field_id)
        visiting.remove(identity)
        visited.add(identity)

    for identity in by_id:
        visit(identity)


def visible_fields(fields: list[dict[str, Any]], answers: dict[str, Any]) -> set[str]:
    by_id = {field["id"]: field for field in fields}
    results: dict[str, bool] = {}

    def visible(identity: str) -> bool:
        if identity in results:
            return results[identity]
        results[identity] = False
        checks = []
        for condition in by_id[identity].get("visible_when", []):
            source = condition["field_id"]
            value = answers.get(source)
            expected = condition.get("value")
            op = condition["operator"]
            same = (
                type(value) is type(expected)
                or type(value) in {int, float}
                and type(expected) in {int, float}
            ) and value == expected
            if op == "answered":
                matches = not blank(value)
            elif op == "contains":
                matches = isinstance(value, list) and expected in value
            else:
                matches = not blank(value) and (same if op == "equals" else not same)
            checks.append(visible(source) and matches)
        results[identity] = all(checks)
        return results[identity]

    return {identity for identity in by_id if visible(identity)}


def validate_submitted_answers(
    fields: list[dict[str, Any]], answers: dict[str, Any], *, partial: bool = False
) -> None:
    unknown = set(answers) - {field["id"] for field in fields}
    require(
        not unknown,
        "Odpověď obsahuje neznámé pole.",
        reason="form_answer_unknown_field",
        context={"field_ids": sorted(unknown), "path": ["answers"]},
    )
    visible = visible_fields(fields, answers)
    for field in fields:
        identity = field["id"]
        value: Any = answers.get(identity)

        def valid(
            ok: bool, reason: str, identity: str = identity, **context: Any
        ) -> None:
            field_require(ok, identity, reason, **context)

        if identity not in visible:
            valid(blank(value), "form_answer_hidden")
            continue
        if blank(value):
            valid(partial or not field["required"], "form_answer_required")
            continue
        kind = field["type"]
        if kind == "boolean":
            valid(type(value) is bool, "form_answer_boolean_required")
        elif kind == "choice":
            valid(
                isinstance(value, str) and value in field["options"],
                "form_answer_choice_invalid",
            )
        elif kind == "multiple_choice":
            valid(
                isinstance(value, list)
                and all(isinstance(item, str) for item in value)
                and len(value) == len(set(value))
                and all(item in field["options"] for item in value),
                "form_answer_multiple_choice_invalid",
            )
            valid(
                field.get("min_choices", 0)
                <= len(value)
                <= field.get("max_choices", len(field["options"])),
                "form_answer_choice_count",
            )
        elif kind == "number":
            valid(
                type(value) in {int, float}
                and abs(value) <= 1e15
                and math.isfinite(value),
                "form_answer_number_invalid",
            )
            number = Decimal(str(value))
            valid(
                (
                    field.get("minimum") is None
                    or number >= Decimal(str(field["minimum"]))
                )
                and (
                    field.get("maximum") is None
                    or number <= Decimal(str(field["maximum"]))
                ),
                "form_answer_number_range",
            )
            places = field.get("decimal_places")
            valid(
                places is None or number == number.quantize(Decimal(1).scaleb(-places)),
                "form_answer_number_precision",
            )
        elif kind == "date":
            valid(parse_date(value) is not None, "form_answer_date_invalid")
            valid(
                (field.get("min_date") is None or value >= field["min_date"])
                and (field.get("max_date") is None or value <= field["max_date"]),
                "form_answer_date_range",
            )
        elif kind == "rating":
            valid(
                type(value) is int and 1 <= value <= len(field["rating_labels"]),
                "form_answer_rating_invalid",
            )
        elif kind == "file":
            from uuid import UUID

            valid(
                isinstance(value, list)
                and all(isinstance(item, str) for item in value),
                "form_answer_file_invalid",
            )
            try:
                identities = [UUID(item) for item in value]
            except ValueError:
                valid(False, "form_answer_file_invalid")
                continue
            valid(
                len(identities) == len(set(identities))
                and len(value) <= field.get("max_files", FIELD_RULES.default_max_files),
                "form_answer_file_count",
            )
        else:
            valid(
                isinstance(value, str)
                and field.get("min_length", 0)
                <= len(value)
                <= field.get("max_length", FIELD_RULES.default_text_max_length[kind]),
                "form_answer_text_invalid",
            )
