"""Check a single-platform BuildKit OCI archive before transfer or publication."""

import argparse
import hashlib
import json
import re
import tarfile
from pathlib import Path
from typing import Any

SPDX = "https://spdx.dev/Document"
PROVENANCE = {"https://slsa.dev/provenance/v0.2", "https://slsa.dev/provenance/v1"}


def verify_image(
    path: Path, digest: str, arch: str, source: str, revision: str
) -> None:
    if not source or not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("Expected repository URL and full Git revision")
    with tarfile.open(path) as archive:
        files = {item.name: item for item in archive if item.isfile()}
        if len(files) != sum(item.isfile() for item in archive):
            raise ValueError("Duplicate OCI archive entry")

        def blob(desc: dict[str, Any], *, layer: bool = False) -> dict[str, Any]:
            key = desc["digest"]
            if not re.fullmatch(r"sha256:[0-9a-f]{64}", key):
                raise ValueError("Invalid OCI digest")
            item = files["blobs/" + key.replace(":", "/")]
            if item.size != desc.get("size", item.size):
                raise ValueError(f"Incorrect size for {key}")
            stream = archive.extractfile(item)
            if stream is None:
                raise ValueError(f"Missing OCI blob {key}")
            with stream:
                checksum = hashlib.sha256()
                while chunk := stream.read(1024 * 1024):
                    checksum.update(chunk)
                if checksum.hexdigest() != key[7:]:
                    raise ValueError(f"Incorrect hash for {key}")
                if layer:
                    return {}
                stream.seek(0)
                data = json.load(stream)
                if not isinstance(data, dict):
                    raise ValueError(f"Invalid JSON object for {key}")
                return data

        members = blob({"digest": digest})["manifests"]
        images = [m for m in members if m["platform"]["os"] == "linux"]
        if len(images) != 1 or images[0]["platform"]["architecture"] != arch:
            raise ValueError(f"Expected one linux/{arch} image")
        image = images[0]
        manifest = blob(image)
        config = blob(manifest["config"])
        if config["architecture"] != arch or config["os"] != "linux":
            raise ValueError("Image configuration disagrees with platform")
        for entry in manifest["layers"]:
            blob(entry, layer=True)

        seen = set()
        for member in members:
            if member is image:
                continue
            annotations = member["annotations"]
            if (
                annotations["vnd.docker.reference.type"] != "attestation-manifest"
                or annotations["vnd.docker.reference.digest"] != image["digest"]
            ):
                raise ValueError("Unexpected attestation target")
            proof = blob(member)
            blob(proof["config"])
            for entry in proof["layers"]:
                statement = blob(entry)
                kind = statement["predicateType"]
                if entry["annotations"]["in-toto.io/predicate-type"] != kind:
                    raise ValueError("Incorrect predicate annotation")
                if not any(
                    subject["digest"].get("sha256") == image["digest"][7:]
                    for subject in statement["subject"]
                ):
                    raise ValueError("Attestation does not cover this image")
                predicate = statement["predicate"]
                if not isinstance(predicate, dict) or not predicate:
                    raise ValueError("Empty attestation")
                if kind in PROVENANCE:
                    definition = predicate.get("buildDefinition", predicate)
                    if not definition.get("buildType"):
                        raise ValueError("Missing SLSA build type")
                    details = predicate.get("runDetails", predicate)
                    metadata = details.get("metadata", {}).get("buildkit_metadata", {})
                    vcs = metadata.get("vcs", {})
                    if vcs.get("revision") != revision or vcs.get(
                        "source", ""
                    ).removesuffix(".git") != source.removesuffix(".git"):
                        raise ValueError("Unexpected BuildKit source or Git revision")
                if kind == SPDX and not (
                    predicate.get("spdxVersion")
                    and isinstance(predicate.get("packages"), list)
                    and predicate["packages"]
                ):
                    raise ValueError("Empty SPDX inventory")
                seen.add(kind)
        if SPDX not in seen or not seen.intersection(PROVENANCE):
            raise ValueError("Missing SPDX inventory or SLSA provenance")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("digest")
    parser.add_argument("architecture", choices=["amd64", "arm64"])
    parser.add_argument("--source", required=True)
    parser.add_argument("--revision", required=True)
    args = parser.parse_args()
    verify_image(
        args.archive, args.digest, args.architecture, args.source, args.revision
    )
