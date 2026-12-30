from email import policy
from email.message import EmailMessage
from email.parser import BytesParser

from bod_core.auth.reset_email import compose_reset_email


def test_reset_email_preserves_code_and_embeds_banner() -> None:
    code = "00000000-0000-0000-0000-000000000000." + "a_B-7" * 8 + "xyz"
    message = EmailMessage()
    compose_reset_email(message, code, 17)
    delivered = BytesParser(policy=policy.default).parsebytes(
        message.as_bytes(policy=policy.SMTP)
    )
    assert delivered["Subject"] == "bod: Obnova hesla"
    assert code not in delivered["Subject"]
    plain, html, banner = [part for part in delivered.walk() if not part.is_multipart()]
    assert plain.get_content_type() == "text/plain"
    assert html.get_content_type() == "text/html"
    for part in (plain, html):
        body = part.get_content()
        assert body.count(code) == 1
        assert "17 minut" in body
    assert banner.get_content_type() == "image/jpeg"
    assert banner.get_content_disposition() == "inline"
    assert f"cid:{banner['Content-ID'][1:-1]}" in html.get_content()
    assert banner.get_content().startswith(b"\xff\xd8")
