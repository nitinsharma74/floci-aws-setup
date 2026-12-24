"""Stop hook: asks Claude to update the docs site when a CDK stack has no design page, or changed since its page was checked."""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def stacks(root):
    """Each stack in lib/, with a fingerprint of its file and its Lambda code in stacks/<same name>/."""
    out = {}
    for stack in sorted((root / "lib").glob("*.ts")):
        if stack.name.endswith(".d.ts"):
            continue
        code = sorted(p for p in (root / "stacks" / stack.stem).rglob("*") if p.is_file() and "__pycache__" not in p.parts and p.name != ".DS_Store")
        digest = hashlib.sha256()
        for path in [stack, *code]:
            digest.update(f"{path.relative_to(root)}\0".encode() + hashlib.sha256(path.read_bytes()).digest())
        out[stack.stem] = digest.hexdigest()
    return out


def problems(root):
    record = root / ".claude/hooks/docs-reviewed.json"
    reviewed = json.loads(record.read_text()) if record.exists() else {}
    sources = {json.loads(p.read_text()).get("source") for p in (root / "docs/_data/designs").glob("*.json")}
    out = []
    for name, digest in stacks(root).items():
        if f"lib/{name}.ts" not in sources:
            out.append(f"lib/{name}.ts has no design page.")
        elif reviewed.get(name) != digest:
            out.append(f"lib/{name}.ts or its Lambda code changed since its design page was last checked.")
    out += [f"A design page still points to {s}, which is gone." for s in sorted(filter(None, sources)) if not (root / s).exists()]
    return out


def main():
    if sys.argv[1:2] == ["--reviewed"]:
        now, record = stacks(ROOT), ROOT / ".claude/hooks/docs-reviewed.json"
        if not sys.argv[2:] or set(sys.argv[2:]) - now.keys():
            sys.exit(f"Name one or more of: {', '.join(now)}")
        reviewed = json.loads(record.read_text()) if record.exists() else {}
        reviewed = {k: v for k, v in reviewed.items() if k in now} | {k: now[k] for k in sys.argv[2:]}
        record.write_text(json.dumps(reviewed, indent=2, sort_keys=True) + "\n")
        return
    if json.load(sys.stdin).get("stop_hook_active"):
        return  # already asked once this turn
    if found := problems(ROOT):
        print("The docs site is out of date:", *found, "Use the aws-diagram skill to audit each stack, update its page, and record the check. "
              "If the user has not finished the stack or does not want this now, say so in one line and stop.", sep="\n", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
