from email.message import EmailMessage
from email.utils import make_msgid
from html import escape
from pathlib import Path
from string import Template

TEMPLATES = Path(__file__).with_name("templates")


def compose_reset_email(message: EmailMessage, code: str, minutes: int) -> None:
    title = "Obnova hesla"
    instructions = (
        "Vraťte se do aplikace bod a na stránce Zapomenuté heslo "
        "vložte celý kód z této zprávy. Pak si zvolte nové heslo."
    )
    validity = f"Kód platí {minutes} minut od žádosti a lze ho použít jen jednou."
    safety = "Kód nikomu neposílejte."
    notice = (
        "Pokud jste o obnovu hesla nežádali, zprávu ignorujte. "
        "Vaše heslo zůstane beze změny."
    )
    message["Subject"] = f"bod: {title}"
    message["Content-Language"] = "cs"
    message.set_content(
        f"{title}\n\n{instructions}\n\n{validity}\n\n{code}\n\n{safety}\n{notice}"
    )
    banner_id = make_msgid(domain="bod.invalid")
    template = Template((TEMPLATES / "reset.html").read_text(encoding="utf-8"))
    message.add_alternative(
        template.substitute(
            title=title,
            instructions=instructions,
            validity=validity,
            code=escape(code),
            safety=safety,
            notice=notice,
            banner=banner_id[1:-1],
        ),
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
