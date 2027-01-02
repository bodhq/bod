"""Small OCI archives for checking the production image gate without Docker."""

import hashlib
import io
import json
import tarfile
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.release.verify_image import SPDX, verify_image

SOURCE = "https://example.invalid/project"
REVISION = "a" * 40
SLSA = "https://slsa.dev/provenance/v1"


class ImageEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.path = Path(self.enterContext(TemporaryDirectory())) / "api.tar"

    def image(self, *, omit=None, mismatch=None, corrupt=False):
        with tarfile.open(self.path, "w") as archive:

            def blob(data):
                payload = json.dumps(data).encode()
                digest = hashlib.sha256(payload).hexdigest()
                item = tarfile.TarInfo("blobs/sha256/" + digest)
                item.size = len(payload)
                if corrupt and data == "application":
                    payload = b"x" * item.size
                archive.addfile(item, io.BytesIO(payload))
                return {"digest": "sha256:" + digest, "size": item.size}

            platform = {"architecture": "amd64", "os": "linux"}
            image = blob({"config": blob(platform), "layers": [blob("application")]})
            image["platform"] = platform
            layers = []
            for kind, predicate in [
                (
                    SLSA,
                    {
                        "buildDefinition": {"buildType": "buildkit"},
                        "runDetails": {
                            "metadata": {
                                "buildkit_metadata": {
                                    "vcs": {
                                        "revision": REVISION,
                                        "source": SOURCE + ".git",
                                    }
                                }
                            }
                        },
                    },
                ),
                (SPDX, {"spdxVersion": "SPDX-2.3", "packages": [{"name": "bod"}]}),
            ]:
                if kind == omit:
                    continue
                target = "0" * 64 if kind == mismatch else image["digest"][7:]
                layer = blob(
                    {
                        "subject": [{"digest": {"sha256": target}}],
                        "predicateType": kind,
                        "predicate": predicate,
                    }
                )
                layer["annotations"] = {"in-toto.io/predicate-type": kind}
                layers.append(layer)
            proof = blob({"config": blob({}), "layers": layers})
            proof["platform"] = {"os": "unknown", "architecture": "unknown"}
            proof["annotations"] = {
                "vnd.docker.reference.type": "attestation-manifest",
                "vnd.docker.reference.digest": image["digest"],
            }
            return blob({"manifests": [image, proof]})["digest"]

    def test_platform_and_evidence(self):
        digest = self.image()
        verify_image(self.path, digest, "amd64", SOURCE, REVISION)
        with self.assertRaisesRegex(ValueError, "linux/arm64"):
            verify_image(self.path, digest, "arm64", SOURCE, REVISION)

    def test_source_and_revision_are_bound_to_the_checkout(self):
        digest = self.image()
        for source, revision in [(SOURCE + "-fork", REVISION), (SOURCE, "b" * 40)]:
            with (
                self.subTest(source=source, revision=revision),
                self.assertRaisesRegex(ValueError, "Unexpected BuildKit source"),
            ):
                verify_image(self.path, digest, "amd64", source, revision)

    def test_requires_both_predicates_for_the_same_image(self):
        for kind in (SLSA, SPDX):
            with self.subTest(kind=kind):
                with self.assertRaisesRegex(ValueError, "Missing"):
                    verify_image(
                        self.path, self.image(omit=kind), "amd64", SOURCE, REVISION
                    )
                with self.assertRaisesRegex(ValueError, "does not cover"):
                    verify_image(
                        self.path, self.image(mismatch=kind), "amd64", SOURCE, REVISION
                    )

    def test_corrupted_runtime_layer(self):
        with self.assertRaisesRegex(ValueError, "Incorrect hash"):
            verify_image(self.path, self.image(corrupt=True), "amd64", SOURCE, REVISION)
