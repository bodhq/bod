"""Verify the immutable OCI subjects before passing their digests to the catalog."""

import os
import subprocess

from scripts.release.artifacts import checked_digest, has_frontend


def verify(package: str, digest: str) -> None:
    repo = os.environ["GITHUB_REPOSITORY"]
    kind = "api" if package == "core-api" else "web"
    subject = f"oci://ghcr.io/bodhq/bod/{kind}@{checked_digest(digest)}"
    predicates = ["https://slsa.dev/provenance/v1"]
    if kind == "web":
        if has_frontend(package):
            predicates.append("https://cyclonedx.org/bom")
        if package != "core-web":
            predicates.append("https://spdx.dev/Document/v2.3")
    for predicate in predicates:
        subprocess.run(
            [
                "gh",
                "attestation",
                "verify",
                subject,
                "--repo",
                repo,
                "--signer-workflow",
                f"{repo}/.github/workflows/ci.yml",
                "--source-ref",
                os.environ["GITHUB_REF"],
                "--source-digest",
                os.environ["GITHUB_SHA"],
                "--bundle-from-oci",
                "--deny-self-hosted-runners",
                "--predicate-type",
                predicate,
            ],
            check=True,
            timeout=90,
        )


if __name__ == "__main__":
    verify(os.environ["PACKAGE"], os.environ["DIGEST"])
