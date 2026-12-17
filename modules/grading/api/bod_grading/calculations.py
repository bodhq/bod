from decimal import ROUND_HALF_UP, Context, Decimal
from typing import Any
from uuid import UUID


def weighted_summary(rows: list[dict[str, Any]], replaced: set[UUID]) -> dict[str, Any]:
    calculation = Context(prec=700, rounding=ROUND_HALF_UP)
    total, weights = Decimal(0), Decimal(0)
    included = []
    contributions = []
    for row in rows:
        if (
            row["status"] != "published"
            or row["published_at"] is None
            or row["id"] in replaced
        ):
            continue
        numeric = row["scale_values"].get(row["value"])
        if numeric is None:
            continue
        weight = Decimal(str(row["weight"]))
        total = calculation.add(
            total, calculation.multiply(Decimal(str(numeric)), weight)
        )
        weights = calculation.add(weights, weight)
        included.append(str(row["id"]))
        contributions.append(
            {
                "grade_id": str(row["id"]),
                "value": row["value"],
                "numeric_value": numeric,
                "weight": str(weight.quantize(Decimal("0.0001"))),
            }
        )
    return {
        "average": str(
            calculation.quantize(calculation.divide(total, weights), Decimal("0.01"))
        )
        if weights
        else None,
        "included_grade_ids": included,
        "contributions": contributions,
    }
