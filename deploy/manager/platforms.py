"""cilova platforma skoly a nazvy jednotlivych variant spravce."""

import platform
import sys

from .images import INSTALLER_IMAGES

ARCHITECTURES = ("amd64", "arm64")


def host_architecture() -> str:
    machine = platform.machine().lower()
    architecture = {"x86_64": "amd64", "aarch64": "arm64"}.get(machine, machine)
    if architecture not in ARCHITECTURES:
        raise ValueError("Podporované architektury jsou amd64 a arm64.")
    return architecture


def installer_name(architecture: str, libc: str) -> str:
    if architecture not in ARCHITECTURES or libc not in INSTALLER_IMAGES:
        raise ValueError("Nepodporovaná varianta správce.")
    # puvodni vydani pro glibc nemaji v nazvu priponu
    suffix = "" if libc == "gnu" else f"-{libc}"
    return f"bod-linux-{architecture}{suffix}"


if __name__ == "__main__":
    # sestaveni v Dockeru potrebuje jen jmeno vysledneho souboru
    try:
        print(installer_name(sys.argv[1], sys.argv[2]))
    except (IndexError, ValueError):
        sys.exit("Nepodporovaná varianta správce.")
