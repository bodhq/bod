from math import log2


def improvement_effort(
    periods: int, attempt: int, *, first_round: bool = False
) -> float:
    # deterministicke jednotky solveru nejsou sekundy ani uzivatelsky casovy limit
    # dalsi vyzadane hledani dostane vetsi prostor nez predchozi pokus
    size = min(120.0, max(10.0, periods / 10))
    continuation = min(8.0, 1 + 3 * log2(max(1, attempt)))
    if first_round:
        # prvni kolo neukoncujeme drive, nez vyuzije nauceny stav hledani
        continuation = max(3.0, continuation)
    return size * continuation
