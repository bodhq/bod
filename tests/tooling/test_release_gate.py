"""Podmínky vydání a opakování přenosu bez vzdáleného registru."""

import json
import os
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from scripts import ci
from scripts.release import artifacts as packages


class GateTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, BOD_COVERAGE_TARGET="develop"))
        self.flags = {
            key: json.dumps(value)
            for key, value in ci.ChangeSet(None, ("school",)).jobs(True).items()
            if isinstance(value, bool)
        }
        self.jobs = dict.fromkeys(
            (
                "changes",
                "api",
                "api-part",
                "api-tests",
                "integration",
                "web",
                "browser",
                "docs",
                "build-packages",
                "build-api-image",
            ),
            "success",
        )

    def check(self):
        needs = {job: {"result": result} for job, result in self.jobs.items()}
        if "changes" in needs:
            needs["changes"]["outputs"] = self.flags
        with patch.dict(os.environ, BOD_NEEDS=json.dumps(needs)):
            ci.gate()

    def test_main_requires_web_api_and_browser_separately(self):
        self.flags = dict.fromkeys(self.flags, "false")
        with patch.dict(os.environ, BOD_COVERAGE_TARGET="main"):
            with self.assertRaises(SystemExit):
                self.check()
            self.flags.update(api="true", api_tests="true", web="true")
            self.check()
            for job in ("web", "api-tests", "browser"):
                with (
                    self.subTest(job=job),
                    patch.dict(self.jobs, {job: "skipped"}),
                    self.assertRaises(SystemExit),
                ):
                    self.check()

    def test_release_requires_all_results(self):
        self.check()
        for job in tuple(self.jobs):
            for status in ("failure", "cancelled", "skipped", None):
                with self.subTest(job=job, status=status), patch.dict(self.jobs):
                    if status is None:
                        del self.jobs[job]
                    else:
                        self.jobs[job] = status
                    with self.assertRaises(SystemExit):
                        self.check()

    def test_incomplete_release_selection(self):
        for value in ("false", "", None):
            with (
                self.subTest(value=value),
                patch.dict(self.flags, web=value),
                self.assertRaises(SystemExit),
            ):
                self.check()

    def test_pull_request_requires_only_selected_checks(self):
        self.flags = dict.fromkeys(self.flags, "false")
        self.jobs = dict.fromkeys(self.jobs, "skipped")
        self.jobs["changes"] = "success"
        self.check()
        for flag, jobs in (
            ("web", ("web", "browser")),
            ("api_tests", ("api-part", "api-tests", "integration")),
            ("build_packages", ("validate-packages",)),
            ("api_image", ("validate-image",)),
        ):
            with self.subTest(flag=flag):
                self.flags[flag] = "true"
                if flag == "api_tests":
                    self.flags["api"] = "true"
                    self.jobs["api"] = "success"
                self.jobs.update(dict.fromkeys(jobs, "success"))
                self.check()
                for job in jobs:
                    with (
                        patch.dict(self.jobs, {job: "skipped"}),
                        self.assertRaisesRegex(SystemExit, job),
                    ):
                        self.check()


class PublicationTests(unittest.TestCase):
    registry = "example.invalid/bod"
    amd = "sha256:" + "a" * 64
    arm = "sha256:" + "b" * 64
    index = "sha256:" + "c" * 64

    def setUp(self):
        self.enterContext(patch.dict(os.environ, BOD_COVERAGE_TARGET="develop"))
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.object(packages, "ROOT", self.root))
        self.capture = self.enterContext(patch.object(packages.builder, "capture"))
        self.fetch = self.enterContext(patch.object(packages, "fetch_manifest"))
        self.resolve = self.enterContext(patch.object(packages, "resolve"))
        (self.root / "deploy").mkdir()
        (self.root / "deploy/VERSION").write_text("v1.0.0")
        self.dist = self.root / "dist"
        (self.dist / "metadata").mkdir(parents=True)
        (self.dist / "api.digest").write_text(self.amd)

    def test_transfer_pins_digest_and_retry_skips_copy(self):
        self.fetch.side_effect = [None, {}, {}]
        self.resolve.side_effect = [self.amd, self.amd, self.arm]
        for _ in range(2):
            packages.publish_image(self.registry, "amd64")
            self.assertEqual(
                (self.dist / "api-amd64.digest").read_text().strip(), self.amd
            )
        with self.assertRaises(packages.OperationError):
            packages.publish_image(self.registry, "amd64")
        self.capture.assert_called_once_with(
            "oras",
            "cp",
            "--from-oci-layout",
            f"{self.dist / 'api.tar'}@{self.amd}",
            f"{self.registry}/api:v1.0.0-amd64",
        )

    def test_lookup_failure_stops_transfer(self):
        self.fetch.side_effect = OSError
        with self.assertRaises(OSError):
            packages.publish_image(self.registry, "amd64")
        self.capture.assert_not_called()

    def test_index_pins_sources_and_checks_attestations_on_retry(self):
        repo = f"{self.registry}/api"
        tag = f"{repo}:v1.0.0"
        first, second, output = (
            f"{repo}@{d}" for d in (self.amd, self.arm, self.index)
        )
        layers = [{"digest": "sha256:" + c * 64} for c in "def"]
        manifests = {
            first: {"manifests": layers[:2]},
            second: {"manifests": layers[2:]},
            output: {"manifests": layers[::-1]},
        }
        self.fetch.side_effect = manifests.get
        self.resolve.return_value = self.index
        for arch, digest in (("amd64", self.amd), ("arm64", self.arm)):
            (self.dist / "metadata" / f"api-{arch}.digest").write_text(digest)
        self.assertEqual(packages.publish_api_index(self.registry), output)
        manifests[tag] = manifests[output]
        self.assertEqual(packages.publish_api_index(self.registry), output)
        manifests[output]["manifests"].pop()
        with self.assertRaises(packages.OperationError):
            packages.publish_api_index(self.registry)
        self.capture.assert_called_once_with(
            "docker", "buildx", "imagetools", "create", "--tag", tag, first, second
        )

    def test_package_retry_rejects_malformed_and_duplicate_layers(self):
        target = self.dist / "packages/core-web/any"
        target.mkdir(parents=True)
        (target / "web.tar.gz").write_bytes(b"")
        layer = {
            "annotations": {"org.opencontainers.image.title": "web.tar.gz"},
            "digest": "sha256:" + packages.checksum(target / "web.tar.gz"),
        }
        with patch.object(packages, "metadata", return_value="1.0.0"):
            for layers in (None, [None], [{"annotations": []}], [layer, layer]):
                self.fetch.return_value = {"layers": layers}
                with (
                    self.subTest(layers=layers),
                    self.assertRaises(packages.OperationError),
                ):
                    packages.publish("core-web", self.registry, "any")
            self.resolve.assert_not_called()
            self.assertFalse((self.dist / "metadata/core-web.json").exists())
            self.fetch.return_value = {"layers": [layer]}
            self.resolve.return_value = self.index
            packages.publish("core-web", self.registry, "any")
            self.assertTrue((self.dist / "metadata/core-web.json").exists())

    def test_retry_only_records_the_manifest_verified_by_digest(self):
        target = self.dist / "packages/core-web/any"
        target.mkdir(parents=True)
        payload = target / "web.tar.gz"
        payload.write_bytes(b"web")
        layer = {
            "annotations": {"org.opencontainers.image.title": payload.name},
            "digest": "sha256:" + packages.checksum(payload),
        }
        self.resolve.return_value = self.index
        with patch.object(packages, "metadata", return_value="1.0.0"):
            for actual in (None, {"layers": [{**layer, "digest": self.arm}]}):
                self.fetch.side_effect = [{"layers": [layer]}, actual]
                with (
                    self.subTest(actual=actual),
                    self.assertRaises(packages.OperationError),
                ):
                    packages.publish("core-web", self.registry, "any")
                self.fetch.assert_called_with(f"{self.registry}/web@{self.index}")
                self.assertFalse((self.dist / "metadata/core-web.json").exists())

    def test_new_and_existing_index_must_contain_both_pinned_packages(self):
        prefix = f"{self.registry}/web@"
        for arch, digest in (("amd64", self.amd), ("arm64", self.arm)):
            (self.dist / "metadata" / f"school-{arch}.json").write_text(
                json.dumps({"version": "1.0.0", "artifact": prefix + digest})
            )
        self.resolve.return_value = self.index
        members = [{"digest": self.arm}, {"digest": self.amd}]
        with patch.object(packages, "metadata", return_value="1.0.0"):
            for existing in (None, {"manifests": members}):
                self.fetch.side_effect = [existing, {"manifests": members[:1]}]
                with (
                    self.subTest(existing=existing),
                    self.assertRaises(packages.OperationError),
                ):
                    packages.combine("school", self.registry)
                self.fetch.assert_called_with(prefix + self.index)
            self.fetch.side_effect = [None, {"manifests": members}]
            result = packages.combine("school", self.registry)
            self.assertEqual(result["artifact"], prefix + self.index)

    def test_module_index_rejects_malformed_artifacts_and_duplicate_members(self):
        prefix = f"{self.registry}/web@"
        for arch, digest in (("amd64", self.amd), ("arm64", self.arm)):
            path = self.dist / "metadata" / f"school-{arch}.json"
            path.write_text(
                json.dumps({"version": "1.0.0", "artifact": prefix + digest})
            )
        with patch.object(packages, "metadata", return_value="1.0.0"):
            members = [{"digest": self.arm}, {"digest": self.amd}]
            for items in (None, [None], [*members, members[0]]):
                self.fetch.return_value = {"manifests": items}
                with (
                    self.subTest(items=items),
                    self.assertRaises(packages.OperationError),
                ):
                    packages.combine("school", self.registry)
            self.fetch.return_value = {"manifests": members}
            self.resolve.return_value = self.index
            self.assertEqual(
                packages.combine("school", self.registry)["artifact"],
                prefix + self.index,
            )
            self.fetch.reset_mock()
            for item in (
                [],
                {"version": "1.0.0", "artifact": None},
                {"version": "1.0.0", "artifact": "other/web@" + self.arm},
            ):
                path.write_text(json.dumps(item))
                with (
                    self.subTest(item=item),
                    self.assertRaises(packages.OperationError),
                ):
                    packages.combine("school", self.registry)
            self.fetch.assert_not_called()
            self.capture.assert_not_called()

    def test_duplicate_architecture_stops_index(self):
        for arch in ("amd64", "arm64"):
            (self.dist / "metadata" / f"api-{arch}.digest").write_text(self.amd)
        self.fetch.return_value = {"layers": []}
        with self.assertRaises(packages.OperationError):
            packages.publish_api_index(self.registry)
        self.capture.assert_not_called()


class StagedPackageTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, BOD_COVERAGE_TARGET="develop"))
        self.root = Path(self.enterContext(TemporaryDirectory()))
        self.enterContext(patch.object(packages, "ROOT", self.root))
        self.dist = self.root / "dist"
        self.target = self.dist / "packages/core-web/any"
        self.source = self.root / "apps/web/dist"
        (self.source / "sbom").mkdir(parents=True)
        (self.source / "sbom/web.cdx.json").write_text("{}")
        (self.source / "index.html").write_text("škola")
        (self.root / "LICENSE").write_text("example")

    def build_web(self):
        with (
            patch.object(packages, "metadata", return_value="1.0.0"),
            patch.object(packages.builder, "web"),
            patch("builtins.print"),
        ):
            packages.build("core-web", "any")

    def test_repeatable_archive_and_transfer(self):
        self.build_web()
        packages.package_checksums("core-web", "any", check=False)
        archive = self.target / "web.tar.gz"
        original = archive.read_bytes()
        os.utime(self.source / "index.html", (100, 100))
        self.build_web()
        self.assertEqual(original, archive.read_bytes())
        packages.package_checksums("core-web", "any", check=True)
        for file in (
            archive,
            self.dist / "sbom/core-web/any/web.cdx.json",
            self.target / "extra",
            self.target / ".hidden",
            self.dist / "staged.sha256",
        ):
            with self.subTest(file=file):
                data = file.read_bytes() if file.exists() else None
                file.write_bytes(b"changed")
                with self.assertRaises(packages.OperationError):
                    packages.package_checksums("core-web", "any", check=True)
                file.unlink()
                if data is not None:
                    with self.assertRaises(packages.OperationError):
                        packages.package_checksums("core-web", "any", check=True)
                    file.write_bytes(data)

    def test_module_requires_api_inventory_even_with_web_inventory(self):
        target = self.dist / "packages/school/amd64"
        inventory = self.dist / "sbom/school/amd64"
        target.mkdir(parents=True)
        inventory.mkdir(parents=True)
        for filename in ("LICENSE", "module.json", "school.whl", "web.tar.gz"):
            (target / filename).write_text("fixture")
        (inventory / "web.cdx.json").write_text("{}")
        with patch.object(packages, "has_frontend", return_value=True):
            with self.assertRaises(packages.OperationError):
                packages.package_checksums("school", "amd64", check=False)
            (inventory / "api.spdx.json").write_text("{}")
            packages.package_checksums("school", "amd64", check=False)
            packages.package_checksums("school", "amd64", check=True)
