"""Unit tests for AnEdiKit PDF worker contracts (src/py/pdf_tools.py)."""

import contextlib
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image
from pypdf import PdfReader, PdfWriter

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC_PY = os.path.join(PROJECT_ROOT, "src", "py")
if SRC_PY not in sys.path:
    sys.path.insert(0, SRC_PY)

import pdf_tools  # noqa: E402


class TestPdfTools(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="anedikit_pdf_")
        self.root = Path(self.tmp.name)
        self.inp_dir = self.root / "in"
        self.inp_dir.mkdir()
        self.out_dir = self.root / "v1.2.out"
        self.out_dir.mkdir()

        self.sample_pdf = self.inp_dir / "sample.pdf"
        writer = PdfWriter()
        for _ in range(4):
            writer.add_blank_page(width=200, height=200)
        with self.sample_pdf.open("wb") as f:
            writer.write(f)

    def tearDown(self):
        self.tmp.cleanup()

    def test_output_path_honors_dotted_directory(self):
        out = pdf_tools.output_path(
            {"files": [str(self.sample_pdf)], "output_dir": str(self.out_dir)},
            "_merged",
        )
        self.assertEqual(out.parent, self.out_dir)
        self.assertEqual(out.name, "sample_merged.pdf")

    def test_selection_mode_none_and_remove_all_rejected(self):
        self.assertEqual(pdf_tools.pages_from_spec("", 4, selection_mode="none"), [])

        with contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaises(ValueError):
                pdf_tools.run({
                    "tool": "Remove Pages",
                    "files": [str(self.sample_pdf)],
                    "pages": "",
                    "selection_mode": "none",
                    "output_dir": str(self.out_dir),
                })

            with self.assertRaises(ValueError):
                pdf_tools.run({
                    "tool": "Remove Pages",
                    "files": [str(self.sample_pdf)],
                    "pages": "1,2,3,4",
                    "selection_mode": "subset",
                    "output_dir": str(self.out_dir),
                })

            res = pdf_tools.run({
                "tool": "Remove Pages",
                "files": [str(self.sample_pdf)],
                "pages": "2",
                "selection_mode": "subset",
                "output_dir": str(self.out_dir),
            })

        out_file = Path(res["output_path"])
        self.assertEqual(out_file.parent, self.out_dir)
        self.assertEqual(len(PdfReader(str(out_file)).pages), 3)

    def test_organize_multi_pdf_does_not_leave_temp_source(self):
        second_pdf = self.inp_dir / "second.pdf"
        writer = PdfWriter()
        for _ in range(2):
            writer.add_blank_page(width=200, height=200)
        with second_pdf.open("wb") as f:
            writer.write(f)

        with contextlib.redirect_stdout(io.StringIO()):
            res = pdf_tools.run({
                "tool": "Organize PDF",
                "files": [str(self.sample_pdf), str(second_pdf)],
                "pages": "1,5,6",
                "selection_mode": "subset",
                "output_dir": str(self.out_dir),
            })

        out_file = Path(res["output_path"])
        self.assertTrue(out_file.is_file())
        self.assertEqual(len(PdfReader(str(out_file)).pages), 3)
        leftover = [p.name for p in self.out_dir.iterdir() if "_organize_source" in p.name]
        self.assertEqual(leftover, [])

    def test_ranged_preview_and_pdf_info(self):
        info = pdf_tools.pdf_info(self.sample_pdf)
        self.assertEqual(info["pages"], 4)

        chunk = pdf_tools.preview_pages(self.sample_pdf, start=1, end=3, scale=0.5)
        self.assertEqual(len(chunk), 2)
        self.assertTrue(all(item.startswith("data:image/png;base64,") for item in chunk))

    def test_jpg_to_pdf_streams_images(self):
        img_path = self.inp_dir / "photo.png"
        Image.new("RGB", (64, 48), color=(20, 120, 220)).save(img_path)

        with contextlib.redirect_stdout(io.StringIO()):
            res = pdf_tools.run({
                "tool": "JPG to PDF",
                "files": [str(img_path)],
                "output_dir": str(self.out_dir),
            })
        out_file = Path(res["output_path"])
        self.assertEqual(out_file.parent, self.out_dir)
        self.assertEqual(len(PdfReader(str(out_file)).pages), 1)


if __name__ == "__main__":
    unittest.main()
