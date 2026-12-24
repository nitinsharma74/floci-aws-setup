import io
import re
import unittest
import zipfile

import icon

TILE = '<g fill="#ED7100"><rect width="80" height="80"/></g>'


def svg(body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" fill="none">{body}</svg>'.encode()


def package(*names):
    """An in-memory icon package, read back the way icon.py does."""
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as z:
        for name in names:
            z.writestr(f"Architecture-Service-Icons_1/Arch_Any/64/Arch_{name}_64.svg",
                       svg(TILE + '<path fill="white" d="M10,20 L30,60"/>'))
    return zipfile.ZipFile(data)


class IconTest(unittest.TestCase):
    def test_bounds_follow_parent_transforms_and_all_commands(self):
        paths = icon.glyph(svg(
            '<g transform="translate(10, 5)" fill="#FFFFFF"><g transform="translate(-1.0, 0)">'
            '<path d="M1,2 L3-4 H20 V1e1 C0,0 5,30 6,7 Z"/></g></g>'))
        self.assertEqual(icon.bounds(p for p, _ in paths), (9, 1, 29, 35))

    def test_tile_is_removed_and_glyph_is_centred(self):
        with package("AWS-Lambda") as z:
            out = icon.convert(z.read(z.namelist()[0]))
        self.assertNotRegex(out, "rect|#ED7100|white")
        self.assertIn('fill="currentColor"', out)
        self.assertIn('d="M19 6L45 58"', out)

    def test_unsafe_svg_is_refused(self):
        path = '<path fill="white" d="M0,0 L1,1"/>'
        for bad in ("<script/>", "<foreignObject/>", '<image href="https://x.test/a"/>',
                    '<g onload="x()"/>', '<g fill="url(https://x.test/a)"/>',
                    '<g xmlns:x="http://www.w3.org/1999/xlink" x:href="https://x.test"/>'):
            with self.subTest(bad), self.assertRaisesRegex(ValueError, "unsafe"):
                icon.convert(svg(path + bad))
        with self.assertRaisesRegex(ValueError, "unsafe"):
            icon.convert(b"<!DOCTYPE svg>" + svg(path))

    def test_unsupported_drawing_is_refused(self):
        for bad in ('<path fill="white" d="m0,0 l1,1"/>', '<path fill="#123456" d="M0,0 L1,1"/>', TILE):
            with self.subTest(bad), self.assertRaises(ValueError):
                icon.convert(svg(bad))

    def test_find(self):
        with package("AWS-Glue", "AWS-Glue-DataBrew", "Amazon-S3-on-Outposts",
                     "Amazon-Simple-Storage-Service", "AWS-Step-Functions") as z:
            names = z.namelist()
        self.assertEqual(icon.find(names, ["step", "functions"])[0], "AWS-Step-Functions")
        self.assertEqual(icon.find(names, ["AWS", "Glue"])[0], "AWS-Glue")
        self.assertEqual(icon.find(names, ["S3"])[0], "Amazon-Simple-Storage-Service")
        with self.assertRaisesRegex(SystemExit, re.compile("Several.*AWS-Glue.*DataBrew", re.S)):
            icon.find(names, ["glu"])
        with self.assertRaisesRegex(SystemExit, "No service.*step-functions"):
            icon.find(names, ["step", "funtcions"])


if __name__ == "__main__":
    unittest.main()
