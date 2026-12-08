"""pribali manifest do samostatneho zdrojoveho archivu i wheel balicku."""

from pathlib import Path
from typing import Any

from hatchling.builders.hooks.plugin.interface import BuildHookInterface


class CustomBuildHook(BuildHookInterface):
    def initialize(self, version: str, build_data: dict[str, Any]) -> None:
        project = Path(self.root)
        manifest = next(
            (
                candidate
                for candidate in (
                    project / "module.json",
                    project.parent / "module.json",
                )
                if candidate.is_file()
            ),
            None,
        )
        if manifest is None:
            raise FileNotFoundError("Chybí module.json pro sestavovaný modul.")
        included = build_data.setdefault("force_include", {})
        if self.target_name == "sdist":
            included[str(manifest)] = "module.json"
            included[str(Path(__file__).resolve())] = ".hatch/bod.py"
        elif self.target_name == "wheel":
            namespace = self.metadata.name.replace("-", "_")
            included[str(manifest)] = f"{namespace}/module.json"
