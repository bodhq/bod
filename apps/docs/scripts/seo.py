"""Kontrola metadat statického výstupu Astro a Next.js bez síťových požadavků."""

import json
import re
import struct
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree as ET


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.fields = {}
        self.headings = 0
        self.in_head = False
        self.capture = ""
        self.feed(path.read_text())
        self.close()

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "h1":
            self.headings += 1
        if tag == "head":
            self.in_head = True
        if tag == "script" and values.get("type") == "application/ld+json":
            self.capture = "schema"
        if not self.in_head:
            return
        if tag == "title":
            self.capture = "title"
        if tag == "meta":
            key = values.get("name") or values.get("property")
            if key:
                self.fields.setdefault(key, []).append(values.get("content"))
        if tag == "link" and values.get("rel") == "canonical":
            self.fields.setdefault("canonical", []).append(values.get("href"))

    def handle_data(self, data):
        if self.capture:
            self.fields.setdefault(self.capture, []).append(data.strip())

    def handle_endtag(self, tag):
        if tag in {"title", "script"}:
            self.capture = ""
        if tag == "head":
            self.in_head = False

    def value(self, key):
        values = self.fields.get(key, [])
        if len(values) != 1 or not values[0]:
            raise ValueError(f"Chybí nebo se opakuje {key}")
        return values[0]


def check(root, assets):
    # Next ukládá statické odpovědi tras vedle sestavených stránek.
    suffix = ".body" if assets != root else ""
    robots = (root / f"robots.txt{suffix}").read_text()
    sitemap = next(
        line.split(":", 1)[1].strip()
        for line in robots.splitlines()
        if line.lower().startswith("sitemap:")
    )
    origin = urlsplit(sitemap)
    if origin.scheme != "https" or not origin.netloc:
        raise ValueError("Chybí veřejná adresa mapy")

    def relative(url):
        parsed = urlsplit(url)
        if (parsed.scheme, parsed.netloc) != (
            origin.scheme,
            origin.netloc,
        ) or ".." in parsed.path.split("/"):
            raise ValueError("Cizí adresa v metadatech")
        return parsed.path.lstrip("/")

    def locations(url):
        tree = ET.parse(root / (relative(url) + suffix))
        return [node.text for node in tree.findall("*/{*}loc")]

    urls = locations(sitemap)
    if sitemap.endswith("sitemap-index.xml"):
        urls = [url for part in urls for url in locations(part)]
    if not urls or len(set(urls)) != len(urls):
        raise ValueError("Neplatná mapa webu")
    titles = set()
    for url in urls:
        route = relative(url)
        path = root / (route + ".html" if suffix and route else route + "index.html")
        page = Page(path)
        try:
            title = page.value("title")
            if (
                title in titles
                or page.headings != 1
                or "noindex" in page.value("robots")
            ):
                raise ValueError("Titulek, H1 nebo indexace")
            titles.add(title)
            for key in (
                "description",
                "og:title",
                "og:description",
                "og:image:alt",
                "twitter:image:alt",
            ):
                page.value(key)
            for key in ("og:url", "canonical"):
                if page.value(key).rstrip("/") != url.rstrip("/"):
                    raise ValueError(key)
            schema = json.loads(page.value("schema"))
            if schema["url"].rstrip("/") != url.rstrip("/") or (
                route and not schema.get("breadcrumb")
            ):
                raise ValueError("Strukturovaná data")
            image = page.value("og:image")
            if (
                image != page.value("twitter:image")
                or page.value("twitter:card") != "summary_large_image"
            ):
                raise ValueError("Náhled sdílení")
            data = (assets / relative(image)).read_bytes()
            if not data.startswith(b"\xff\xd8") or not data.endswith(b"\xff\xd9"):
                raise ValueError("Poškozený JPEG")
            frame = re.search(rb"\xff[\xc0-\xc2]..\x08(.{4})", data, re.DOTALL)
            if not frame or struct.unpack(">HH", frame[1]) != (630, 1200):
                raise ValueError("Očekáván JPEG 1200 × 630")
            if (page.value("og:image:width"), page.value("og:image:height")) != (
                "1200",
                "630",
            ):
                raise ValueError("Rozměry karty")
        except ValueError as error:
            raise ValueError(f"{urljoin(sitemap, url)} – {error}") from error
    print(f"Ověřené stránky: {len(urls)}")


if __name__ == "__main__":
    directory = Path(sys.argv[1])
    check(directory, Path(sys.argv[2]) if len(sys.argv) > 2 else directory)
