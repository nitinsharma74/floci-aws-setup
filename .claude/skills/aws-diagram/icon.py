#!/usr/bin/env python3
"""Make a minimal currentColor icon from AWS's official icon package.

Usage: icon.py <search words> [--name slug] [--package path.zip]
"""
import argparse
import difflib
import re
import sys
import tempfile
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ICONS = Path(__file__).parent / "icons"
SITE = Path(__file__).parents[3] / "docs/_includes/icons"  # GitHub Pages can only read inside docs/
PAGE = "https://aws.amazon.com/architecture/icons/"
PACKAGE = re.compile(r"https://(?:[\w-]+\.)+awsstatic\.com/[\w./-]*/(Icon-package_[\w.-]+\.zip)")
MEMBER = re.compile(r"Architecture-Service-Icons[^/]*/[^/]+/64/Arch_([^/]+)_64\.svg")
SIZE, GLYPH = 64, 52
WHITE = {"#fff", "#ffffff", "white"}
SAFE_TAGS = {"svg", "g", "path", "rect", "title", "defs", "clipPath"}
# AWS names these in full, and some short forms would match only a different service.
SHORT = {
    "s3": "simple storage service", "sqs": "simple queue service",
    "sns": "simple notification service", "ses": "simple email service",
    "ecs": "elastic container service", "eks": "elastic kubernetes service",
    "ecr": "elastic container registry", "ebs": "elastic block store",
    "vpc": "virtual private cloud", "elb": "elastic load balancing",
    "iam": "identity and access management", "kms": "key management service",
    "msk": "managed streaming for apache kafka",
}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None  # urllib then raises, so a redirect cannot leave the allowed hosts


def download():
    """Return the current package, cached in the system temp dir."""
    fetch = urllib.request.build_opener(NoRedirect).open
    with fetch(PAGE, timeout=30) as page:
        link = PACKAGE.search(page.read().decode())
    if not link:
        sys.exit(f"No icon package link found on {PAGE}; download it and use --package.")
    path = Path(tempfile.gettempdir()) / link[1]
    if not path.exists():
        with fetch(link[0], timeout=120) as response:
            data = response.read()
        part = path.with_suffix(".part")
        part.write_bytes(data)
        part.replace(path)  # a broken download never becomes the cache
    return path


def plain(name):
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"^(amazon|aws)[- ]", "", name.lower())).strip("-")


def find(members, words):
    """Pick the one (name, member) that matches, or exit with the choices."""
    services = {m[1]: m[0] for m in map(MEMBER.fullmatch, members) if m}
    query = plain(" ".join(words))
    query = plain(SHORT.get(query, query))
    # An exact name wins, or "glue" could never be told from "glue databrew".
    hits = [n for n in services if plain(n) == query] or [
        n for n in services if all(w in n.lower() for w in query.split("-"))]
    if len(hits) == 1:
        return hits[0], services[hits[0]]
    if hits:
        sys.exit("Several services match, use a fuller name:\n  " + "\n  ".join(sorted(hits)))
    near = difflib.get_close_matches(query, map(plain, services), n=5, cutoff=0.4)
    sys.exit(f"No service matches '{query}'. Near names: {', '.join(near) or 'none'}")


def parse_path(d, dx, dy):
    """Return [(command, numbers)] moved by dx, dy. AWS uses only absolute M L H V C Z."""
    out = []
    for command, args in re.findall(r"([a-df-zA-DF-Z])([^a-df-zA-DF-Z]*)", d):
        if command not in "MLHVCZ":
            raise ValueError(f"unsupported path command {command}")
        numbers = [float(n) for n in re.findall(r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?", args)]
        out.append((command, [n + (dy if is_y(command, i) else dx) for i, n in enumerate(numbers)]))
    return out


def is_y(command, i):
    return command == "V" or (command != "H" and i % 2 == 1)


def bounds(paths):
    """Return left, top, right, bottom.

    shortcut: curves count their control points, which can lie outside the curve;
    solve for the real extremes if an icon ever looks off centre.
    """
    xs, ys = [], []
    for path in paths:
        for command, numbers in path:
            for i, n in enumerate(numbers):
                (ys if is_y(command, i) else xs).append(n)
    return min(xs), min(ys), max(xs), max(ys)


def glyph(svg):
    """Return the white paths as [(parsed path, fill rule)], without the tile."""
    if b"<!DOCTYPE" in svg or b"<!ENTITY" in svg:
        raise ValueError("unsafe SVG: DOCTYPE")
    root, found = ET.fromstring(svg), []
    for el in root.iter():
        if el.tag.split("}")[-1] not in SAFE_TAGS:
            raise ValueError(f"unsafe SVG: <{el.tag.split('}')[-1]}>")
        for key, value in el.attrib.items():
            key = key.split("}")[-1].lower()
            if key.startswith("on") or key in ("href", "style") or re.search(r"url\((?!#)", value):
                raise ValueError(f"unsafe SVG: {key}")

    def walk(el, dx, dy, fill, rule):
        tag = el.tag.split("}")[-1]
        if tag in ("defs", "clipPath"):
            return
        fill, rule = el.get("fill", fill).lower(), el.get("fill-rule", rule)
        if move := el.get("transform"):
            match = re.fullmatch(r"translate\(\s*([-\d.]+)[\s,]+([-\d.]+)\s*\)", move)
            if not match:
                raise ValueError(f"unsupported transform {move}")
            dx, dy = dx + float(match[1]), dy + float(match[2])
        if el.get("stroke", "none") != "none":
            raise ValueError("unsupported stroke")
        # Rects are only ever the tile; a coloured path is part of a logo we cannot make plain.
        if tag == "path" and fill != "none":
            if fill not in WHITE:
                raise ValueError(f"glyph is not plain white: {fill}")
            found.append((parse_path(el.get("d"), dx, dy), rule))
        for child in el:
            walk(child, dx, dy, fill, rule)

    walk(root, 0, 0, "black", "nonzero")
    if not found:
        raise ValueError("no white glyph found")
    return found


def convert(svg):
    paths = glyph(svg)
    left, top, right, bottom = bounds(path for path, _ in paths)
    scale = GLYPH / max(right - left, bottom - top)
    dx, dy = SIZE / 2 - scale * (left + right) / 2, SIZE / 2 - scale * (top + bottom) / 2
    body = ""
    for path, rule in paths:
        d = "".join(c + " ".join(f"{round(n * scale + (dy if is_y(c, i) else dx), 2):g}"
                                 for i, n in enumerate(numbers)) for c, numbers in path)
        body += f'<path fill-rule="{rule}" d="{d}"/>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}" '
            f'fill="currentColor">{body}</svg>\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("words", nargs="+", help="service name, such as: step functions")
    parser.add_argument("--name", help="output file name without .svg")
    parser.add_argument("--package", help="icon package zip already on disk")
    args = parser.parse_args()
    if args.name and not re.fullmatch(r"[a-z0-9-]+", args.name):
        parser.error("--name may hold only a-z, 0-9 and -")
    with zipfile.ZipFile(args.package or download()) as package:
        name, member = find(package.namelist(), args.words)
        try:
            icon = convert(package.read(member))
        except ValueError as error:
            sys.exit(f"{name}: {error}")
    for folder in (ICONS, SITE):
        out = folder / f"{args.name or plain(name)}.svg"
        out.write_text(icon)
        print(f"{name} -> {out}")


if __name__ == "__main__":
    main()
