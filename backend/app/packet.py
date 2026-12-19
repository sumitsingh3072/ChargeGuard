"""Builds the PDF the bank receives: the reply first, then each piece of proof."""

import io
from pathlib import Path

from fpdf import FPDF
from PIL import Image
from pypdf import PdfReader, PdfWriter

FONTS = Path(__file__).parent / "fonts"
GREY, BLACK, LINE = (110, 110, 110), (20, 20, 20), (220, 220, 220)


class _Page(FPDF):
    def footer(self) -> None:
        self.set_y(-14)
        self.set_font("body", size=8)
        self.set_text_color(*GREY)
        self.cell(0, 6, f"Page {self.page_no()}", align="C")


def _text(pdf: FPDF, text: str, size: float = 10.5, bold: bool = False, grey: bool = False, gap: float = 2) -> None:
    pdf.set_font("body", "B" if bold else "", size)
    pdf.set_text_color(*(GREY if grey else BLACK))
    pdf.multi_cell(0, size * 0.55, text, align="L", new_x="LMARGIN", new_y="NEXT")
    pdf.ln(gap)


def _rows(pdf: FPDF, rows: list[list[str]]) -> None:
    pdf.set_draw_color(*LINE)
    for label, value in rows:
        top = pdf.get_y()
        pdf.set_font("body", size=10)
        pdf.set_text_color(*GREY)
        pdf.cell(55, 8, label)
        pdf.set_text_color(*BLACK)
        pdf.multi_cell(0, 8, str(value), align="R", new_x="LMARGIN", new_y="NEXT")
        if pdf.get_y() > top:
            pdf.line(pdf.l_margin, pdf.get_y(), pdf.w - pdf.r_margin, pdf.get_y())


def _photo(pdf: FPDF, data: bytes) -> None:
    image = Image.open(io.BytesIO(data))
    image.thumbnail((1600, 1600))
    out = io.BytesIO()
    image.convert("RGB").save(out, "JPEG", quality=80)
    wide = min(pdf.epw, 150 * image.width / image.height)
    if pdf.get_y() + wide * image.height / image.width > pdf.h - 25:
        pdf.add_page()
    pdf.image(out, w=wide)
    pdf.ln(4)


def build(packet: dict, files: dict[str, bytes]) -> bytes:
    """`packet` is the saved copy of a reply. `files` holds the bytes of uploads, by proof id."""
    pdf = _Page()
    pdf.set_margins(20, 20)
    pdf.set_auto_page_break(True, 20)
    pdf.add_font("body", "", str(FONTS / "DejaVuSans.ttf"))
    pdf.add_font("body", "B", str(FONTS / "DejaVuSans-Bold.ttf"))
    pdf.set_title(packet["title"])
    pdf.add_page()
    _text(pdf, packet["store"], 10, bold=True, gap=10)
    _text(pdf, packet["title"], 18, bold=True, gap=1)
    _text(pdf, packet["subtitle"], 10, grey=True, gap=6)
    _text(pdf, packet["reply"], 11, gap=8)

    attached: list[bytes] = []
    for i, x in enumerate(packet["exhibits"]):
        if pdf.get_y() > pdf.h - 60:
            pdf.add_page()
        _text(pdf, f"{chr(65 + i)}. {x['name']}", 13, bold=True, gap=2)
        data = files.get(x["id"])
        match x["kind"]:
            case "image" if data:
                _photo(pdf, data)
            case "file" if data:
                attached.append(data)
                _text(pdf, f"{x['file']['name']}, attached at the end of this document.", grey=True)
            case "record":
                _rows(pdf, x["rows"])
            case "policy":
                _text(pdf, x["text"])
            case "tracking":
                _text(pdf, "\n".join(f"•  {s}" for s in x["steps"]))
            case "messages":
                for m in x["messages"]:
                    _text(pdf, f"{'Customer' if m['from'] == 'customer' else packet['store']}: {m['text']}", gap=1)
            case _:
                _text(pdf, "Sample photo, shown on screen only.", grey=True)
        pdf.ln(6)

    body = bytes(pdf.output())
    if not attached:
        return body
    writer = PdfWriter()
    for part in [body, *attached]:
        writer.append(PdfReader(io.BytesIO(part)))
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()
