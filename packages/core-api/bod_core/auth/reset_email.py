from email.message import EmailMessage
from email.utils import make_msgid
from html import escape
from pathlib import Path
from string import Template

TEMPLATES = Path(__file__).with_name("templates")


def compose_reset_email(message: EmailMessage, code: str, minutes: int) -> None:
    plain = Template((TEMPLATES / "reset.txt").read_text(encoding="utf-8"))
    text = plain.substitute(code=code, minutes=minutes)
    message["Subject"] = f"bod: {text.splitlines()[0]}"
    message["Content-Language"] = "cs"
    message.set_content(text)
    banner_id = make_msgid(domain="bod.invalid")
    template = Template((TEMPLATES / "reset.html").read_text(encoding="utf-8"))
    message.add_alternative(
        template.substitute(code=escape(code), minutes=minutes, banner=banner_id[1:-1]),
        subtype="html",
    )
    html = message.get_body(preferencelist=("html",))
    if html is not None:
        html.add_related(
            (TEMPLATES / "glass.jpg").read_bytes(),
            maintype="image",
            subtype="jpeg",
            cid=banner_id,
            disposition="inline",
        )
