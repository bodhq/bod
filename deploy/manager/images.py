"""obrazy pro podporovane architektury kontrolujeme pri vydani spravce."""

PYTHON_IMAGE = (
    "python:3.12-slim-bookworm@sha256:"
    "44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64"
)

ALPINE_PYTHON_IMAGE = (
    "python:3.12-alpine3.22@sha256:"
    "a190708a2dec1bd18b1decb539f8e8f5407abaa9bf39cacda583f7f8c11db322"
)

INSTALLER_IMAGES = {
    "gnu": (
        "rockylinux:8-minimal@sha256:"
        "860ad920951eb014f5d6edb12187df5d201ad0f37e76cc5dcc3a57b4f1567db0"
    ),
    "musl": ALPINE_PYTHON_IMAGE,
}

SERVICE_IMAGES = {
    "CLAMAV_IMAGE": (
        "clamav/clamav-debian:1.5@sha256:"
        "cae7b04f62d66416f2355847b4b300df1d6c18244a15cc6ec1733665eafac9a4"
    ),
    "POSTGRES_IMAGE": (
        "postgres:16-alpine@sha256:"
        "f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d"
    ),
    "REDIS_IMAGE": (
        "redis:7-alpine@sha256:"
        "7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe"
    ),
    "CADDY_IMAGE": (
        "caddy:2-alpine@sha256:"
        "003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0"
    ),
}


# starsi vydani a zalohy maji vlastni compose bez samostatneho antiviru
LEGACY_SERVICE_KEYS = SERVICE_IMAGES.keys() - {"CLAMAV_IMAGE"}
