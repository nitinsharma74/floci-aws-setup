"""Checks every design file in docs/_data/designs against what the drawing code can show."""
import json
import re
import unittest
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parents[2]
DOCS = ROOT / "docs"
DESIGNS = sorted((DOCS / "_data/designs").glob("*"))
KINDS = {"data", "batch", "query", "reply", "trigger", "lookup"}
DESIGN = {"title": str, "summary": str, "nodes": list, "links": list}
NODE = {"id": str, "service": str, "name": str, "at": list, "role": str, "text": str}
LINK = {"from": str, "to": str, "kind": str}
HEADINGS = ["Overview", "Request and response", "How the data flows", "When something fails", "Stored data", "Permissions", "Try it", "Load test", "Limits and next steps"]
RUN = {"say": str, "code": str}
QUESTION = {"ask": str, "answer": str, "node": str, "section": str}


def problems(design, icons):
    out = []

    def fields(what, item, needed, optional):
        out.extend(f"{what}: '{k}' is missing or has the wrong type" for k, t in needed.items() if not isinstance(item.get(k), t))
        out.extend(f"{what}: unknown field '{k}'" for k in item.keys() - needed.keys() - optional.keys())
        out.extend(f"{what}: '{k}' has the wrong type" for k, t in optional.items() if k in item and type(item[k]) is not t)

    fields("design", design, DESIGN, {"source": str, "questions": list, "run": list})
    if out:
        return out
    nodes, links = design["nodes"], design["links"]
    for n in nodes:
        fields(f"node {n.get('id')}", n, NODE, {"number": int, "size": str, "settings": dict, "screen": list, "notes": list})
    for l in links:
        fields(f"link {l.get('from')} to {l.get('to')}", l, LINK, {"label": str})
    for r in design.get("run", []):
        fields("run step", r, RUN, {})
    for q in design.get("questions", []):
        fields(f"question {q.get('ask')}", q, QUESTION, {})
        if q.get("node") not in [n.get("id") for n in nodes]:
            out.append(f"question {q.get('ask')}: no node '{q.get('node')}'")
    if out:
        return out
    by_id, cells = {n["id"]: n for n in nodes}, {}
    if not nodes or len(by_id) < len(nodes):
        out.append("node ids must be unique, and there must be at least one")
    if len(nodes) > 14 or sum("screen" in n for n in nodes) > 8:
        out.append("the drawing holds at most 14 nodes, 8 of them with a screen")
    for n in nodes:
        if n["service"] != "client" and n["service"] not in icons:
            out.append(f"node {n['id']}: no logo for '{n['service']}', make it with icon.py")
        if len(n["at"]) != 2 or not all(type(v) is int and v >= 0 for v in n["at"]):
            out.append(f"node {n['id']}: 'at' must be [column, row], counted from 0")
        elif cells.setdefault(tuple(n["at"]), n["id"]) != n["id"]:
            out.append(f"nodes {cells[tuple(n['at'])]} and {n['id']} are in the same place")
        if n.get("size", "small") != "small":
            out.append(f"node {n['id']}: 'size' can only be 'small'")
        if not all(isinstance(v, str) for v in [*n.get("settings", {}).values(), *n.get("screen", ["-"]), *n.get("notes", [])]) or n.get("screen") == []:
            out.append(f"node {n['id']}: settings, screen lines and notes must be text")
        if len(n["role"]) > 22:
            out.append(f"node {n['id']}: 'role' is over 22 characters")
        if len(n.get("screen", [])) > 4 or any(len(line) > 16 for line in n.get("screen", []) if isinstance(line, str)):
            out.append(f"node {n['id']}: 'screen' holds 4 lines of 16 characters")
        if len(n.get("notes", [])) > (3 if n["service"] == "firehose" else 1):
            out.append(f"node {n['id']}: too many notes")
    numbers = [n["number"] for n in nodes if "number" in n]
    if len(set(numbers)) < len(numbers):
        out.append("each 'number' can be used once")
    if out:
        return out
    for l in links:
        name = f"link {l['from']} to {l['to']}"
        if l["kind"] not in KINDS:
            out.append(f"{name}: unknown kind '{l['kind']}'")
        if l["from"] not in by_id or l["to"] not in by_id or l["from"] == l["to"]:
            out.append(f"{name}: both ends must be different nodes of this design")
            continue
        (column, a), (_, b) = by_id[l["from"]]["at"], by_id[l["to"]]["at"]
        if hidden := [cells[column, row] for row in range(min(a, b) + 1, max(a, b)) if (column, row) in cells]:
            out.append(f"{name}: runs under {hidden[0]}, move one of them")
    if found := re.search(r"\b\d{12}\b|amazonaws\.com|AKIA[A-Z0-9]{16}", json.dumps(design)):
        out.append(f"'{found[0]}' looks like an account ID, endpoint or key")
    return out


class DesignTest(unittest.TestCase):
    def test_designs(self):
        icons = {p.stem for p in (DOCS / "_includes/icons").glob("*.svg")}
        self.assertTrue(DESIGNS)
        for path in DESIGNS:
            with self.subTest(path.name):
                self.assertRegex(path.name, r"^[a-z0-9-]+\.json$")
                design = json.loads(path.read_text())
                self.assertEqual(problems(design, icons), [])
                self.assertTrue((DOCS / path.stem / "README.md").is_file(), "the design has no README.md")
                text = re.sub(r"```.*?```", "", (DOCS / path.stem / "README.md").read_text(), flags=re.S)
                heads = re.findall(r"^#{2,} *(.+)", text, re.M)
                self.assertEqual(heads, HEADINGS, "every page has the same headings, in this order")
                ids = {re.sub(r"[^a-z0-9 -]", "", h.lower()).replace(" ", "-") for h in heads}
                self.assertLessEqual({q["section"] for q in design.get("questions", [])}, ids, "a question links to a missing README section")
                self.assertTrue((ROOT / design.get("source", ".")).exists(), "'source' does not exist")

    def test_every_page_has_a_design(self):
        self.assertEqual({p.parent.name for p in DOCS.glob("*/README.md")}, {p.stem for p in DESIGNS})

    def test_site_logos_match_the_skill(self):
        for path in (HERE / "icons").glob("*.svg"):
            self.assertEqual(path.read_text(), (DOCS / "_includes/icons" / path.name).read_text(), path.name)

    def test_mistakes_are_found(self):
        node = {"id": "a", "service": "client", "name": "A", "at": [0, 0], "role": "r", "text": "t"}
        good = {"title": "T", "summary": "S", "nodes": [node, {**node, "id": "b", "at": [0, 1]}, {**node, "id": "c", "at": [0, 2]}],
                "links": [{"from": "a", "to": "b", "kind": "data"}]}
        self.assertEqual(problems(good, set()), [])
        for text, bad in {
            "unknown field": {**good, "extra": 1},
            "is missing": {**good, "nodes": [{"id": "a"}]},
            "same place": {**good, "nodes": [node, {**node, "id": "b"}]},
            "no logo": {**good, "nodes": [{**node, "service": "nope"}], "links": []},
            "both ends": {**good, "links": [{"from": "a", "to": "z", "kind": "data"}]},
            "unknown kind": {**good, "links": [{"from": "a", "to": "b", "kind": "pipe"}]},
            "runs under b": {**good, "links": [{"from": "a", "to": "c", "kind": "data"}]},
            "used once": {**good, "nodes": [{**node, "number": 1}, {**node, "id": "b", "at": [0, 1], "number": 1}]},
            "over 22": {**good, "nodes": [{**node, "role": "r" * 23}], "links": []},
            "4 lines of 16": {**good, "nodes": [{**node, "screen": ["a"] * 5}], "links": []},
            "of 16 characters": {**good, "nodes": [{**node, "screen": ["a" * 17]}], "links": []},
            "too many notes": {**good, "nodes": [{**node, "notes": ["a", "b"]}], "links": []},
            "no node 'z'": {**good, "questions": [{"ask": "Q", "answer": "A", "node": "z", "section": "s"}]},
            "account ID": {**good, "summary": "arn 123456789012"},
        }.items():
            with self.subTest(text):
                self.assertIn(text, " ".join(problems(bad, set())))


if __name__ == "__main__":
    unittest.main()
