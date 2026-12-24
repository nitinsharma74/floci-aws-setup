import json
import tempfile
import unittest
from pathlib import Path

from docs_check import problems, stacks


class DocsCheckTest(unittest.TestCase):
    def test_new_changed_and_removed_stacks(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for folder in ("lib", "stacks/a-stack/lambda", "docs/_data/designs", ".claude/hooks"):
                (root / folder).mkdir(parents=True)
            stack, code = root / "lib/a-stack.ts", root / "stacks/a-stack/lambda/handler.py"
            stack.write_text("one"), code.write_text("one")
            self.assertIn("no design page", problems(root)[0])
            (root / "docs/_data/designs/a.json").write_text(json.dumps({"source": "lib/a-stack.ts"}))
            self.assertIn("changed", problems(root)[0])
            (root / ".claude/hooks/docs-reviewed.json").write_text(json.dumps(stacks(root)))
            self.assertEqual(problems(root), [])
            code.write_text("two")
            self.assertIn("changed", problems(root)[0])
            stack.unlink()
            self.assertIn("gone", problems(root)[0])


if __name__ == "__main__":
    unittest.main()
