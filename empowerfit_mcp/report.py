"""Generate a Vietnamese PDF from the stored diary."""

import io
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

FONT = "EmpowerFitSans"
MEALS = {
    "breakfast": "Bữa sáng", "snack1": "Bữa phụ sáng", "lunch": "Bữa trưa",
    "snack2": "Bữa phụ chiều", "dinner": "Bữa tối", "snack3": "Bữa phụ tối",
}
pdfmetrics.registerFont(TTFont(FONT, str(Path(__file__).with_name("DiarySans.ttf"))))


def render_pdf(diary: dict) -> bytes:
    def style(size, color="#172b23"):
        return ParagraphStyle(name=f"Diary{size}", fontName=FONT, fontSize=size,
                              leading=size * 1.4, textColor=colors.HexColor(color))

    def paragraph(value, text_style):
        return Paragraph(escape(str(value)).replace("\n", "<br/>"), text_style)

    def nutrient(entry, key):
        return f"{entry[key]:g}" if key in entry else "—"

    profile = diary["profile"]
    entries = diary["entries"]
    body = style(10)
    title = style(22)
    header = style(10, "#ffffff")
    story = [
        paragraph("Nhật ký dinh dưỡng", title),
        paragraph(f'{profile["name"]}  •  {diary["day"]}', style(12)),
        Spacer(1, 12),
    ]
    info = [
        f"{label} {profile[key]:g} {unit}".strip()
        for key, label, unit in (("age", "Tuổi", ""), ("weight", "Cân nặng", "kg"),
                                  ("height", "Chiều cao", "cm"))
        if profile[key] is not None
    ]
    if profile["goal"]:
        info.append(profile["goal"])
    if info:
        story.append(paragraph("  •  ".join(info), body))

    calories = [entry["calories"] for entry in entries if "calories" in entry]
    protein = [entry["protein_g"] for entry in entries if "protein_g" in entry]
    totals = []
    if calories:
        totals.append(f"{sum(calories):.1f} kcal ({len(calories)}/{len(entries)} món)")
    if protein:
        totals.append(f"{sum(protein):.1f} g đạm ({len(protein)}/{len(entries)} món)")
    if totals:
        story.extend([Spacer(1, 8), paragraph("Tổng đã ghi  •  " + "  •  ".join(totals), body)])

    for meal, label in MEALS.items():
        rows = [entry for entry in entries if entry["meal"] == meal]
        if not rows:
            continue
        story.extend([Spacer(1, 14), paragraph(label, style(14))])
        data = [[paragraph(value, header) for value in ("Món ăn", "Khẩu phần", "kcal", "Đạm (g)")]]
        for entry in rows:
            food = entry["food"]
            if entry.get("notes"):
                food += "\n" + entry["notes"]
            data.append([paragraph(value, body) for value in
                         (food, entry.get("amount", "—"), nutrient(entry, "calories"), nutrient(entry, "protein_g"))])
        table = Table(data, colWidths=(240, 112, 55, 60), repeatRows=1)
        table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#246044")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#edf5ef"), colors.white]),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ]))
        story.append(table)

    stream = io.BytesIO()
    SimpleDocTemplate(stream, pagesize=A4, title="EmpowerFit Nutrition Diary",
                      leftMargin=42, rightMargin=42).build(story)
    return stream.getvalue()
