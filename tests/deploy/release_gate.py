"""Vstup pro kontrolu vydání v odděleném registru runneru."""

import json
import sys

from scripts import ci


def results(status: str) -> dict[str, object]:
    selection = ci.ChangeSet(None, ("school", "rooms")).jobs(True)
    outputs = {
        key: json.dumps(value)
        for key, value in selection.items()
        if isinstance(value, bool)
    }
    jobs = {name for names in ci.CHECKS.values() for name in names} | ci.STAGED
    return {
        "changes": {"result": "success", "outputs": outputs},
        **{name: {"result": "success"} for name in jobs},
        **{name: {"result": "skipped"} for name in ci.VALIDATION.values()},
        "api-tests": {"result": status},
    }


if __name__ == "__main__":
    print(json.dumps(results(sys.argv[1])))
