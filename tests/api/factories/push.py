from uuid import uuid4

from bod_core.notifications import push
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def subscription():
    private = ec.generate_private_key(ec.SECP256R1())
    public = private.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    return {
        "command_id": str(uuid4()),
        "endpoint": "https://fcm.googleapis.com/fcm/send/" + uuid4().hex,
        "p256dh": push.encode(public),
        "auth": push.encode(uuid4().bytes),
        "label": "Browser",
    }, private
