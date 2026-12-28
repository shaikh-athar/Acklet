#!/usr/bin/env python3
"""
Generates deterministic multilingual test fixtures & ground-truth files across the 23
active languages in `translate-languages.json`:
  - ground_truth.json
  - clean.pdf (Unicode text layer)
  - broken_cmap.pdf (corrupted/PUA/missing ToUnicode CMap test fixture)
  - scanned.pdf (raster-only page with zero text layer)
  - mixed.pdf (English header + native-script body)
  - sample.docx (OOXML paragraphs)
"""

from __future__ import annotations

import json
import sys
import zipfile
from pathlib import Path
from typing import Dict, List
from xml.sax.saxutils import escape

from PIL import Image, ImageDraw
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont as RLTTFont
from reportlab.pdfgen import canvas

REPO_ROOT = Path(__file__).resolve().parent.parent
NLLB_DIR = REPO_ROOT / "backend/translate-nllb"
FIXTURES_ROOT = REPO_ROOT / "server/acklet/src/test/resources/translate-fixtures/multilingual"
sys.path.insert(0, str(NLLB_DIR))

from language_codes import LANGUAGE_REGISTRY  # noqa: E402

ARIAL_UNICODE = "/System/Library/Fonts/Supplemental/Arial Unicode.ttf"
SF_ARABIC = "/System/Library/Fonts/SFArabic.ttf"
BUNDLED_NOTO = REPO_ROOT / "server/acklet/src/main/resources/fonts/NotoSans-Regular.ttf"

CORPUS_BY_CODE: Dict[str, Dict[str, str]] = {
    "en": {
        "text": "This document preserves tables, headings, and layout during translation.",
        "corrupt": "This document \uFFFD preserves \uE008 layout.",
        "ref_en": "This document preserves tables, headings, and layout during translation.",
    },
    "hi": {
        "text": "अलंकार भाषा को सुंदर और प्रभावशाली बनाते हैं।",
        "corrupt": "\u093Fक\u0902ताब चदं्र और स\uFFFDदर है।",
        "ref_en": "Figures of speech make language beautiful and impressive.",
    },
    "ar": {
        "text": "تحافظ هذه المنصة على تنسيق المستندات بدقة عالية.",
        "corrupt": "تحافظ هذه \uFFFD المنصة \uE006.",
        "ref_en": "This platform preserves document formatting with high accuracy.",
    },
    "es": {
        "text": "Este documento conserva las tablas, los títulos y el diseño.",
        "corrupt": "Este documento \uFFFD títulos \uE00B.",
        "ref_en": "This document preserves tables, titles, and layout.",
    },
    "fr": {
        "text": "Ce document conserve la mise en page, les tableaux et le style.",
        "corrupt": "Ce document \uFFFD mise en \uE009.",
        "ref_en": "This document preserves the layout, tables, and style.",
    },
    "gu": {
        "text": "અલંકાર ભાષાને સુંદર, આકર્ષક અને પ્રભાવશાળી બનાવે છે.",
        "corrupt": "અલકંાર ભ◌ાષાને સદું ર બનાવ\uE001 છે.",
        "ref_en": "Figures of speech make language beautiful, attractive, and impressive.",
    },
    "de": {
        "text": "Dieses Dokument behält Tabellen, Überschriften und Abstände bei.",
        "corrupt": "Dieses Dokument \uFFFD Tabellen \uE00A.",
        "ref_en": "This document retains tables, headings, and spacing.",
    },
    "pt-BR": {
        "text": "Este documento mantém tabelas, títulos e formatação original.",
        "corrupt": "Este documento \uFFFD tabelas \uE00C.",
        "ref_en": "This document keeps tables, titles, and original formatting.",
    },
    "it": {
        "text": "Questo documento mantiene tabelle, titoli e stile originale.",
        "corrupt": "Questo documento \uFFFD tabelle \uE00D.",
        "ref_en": "This document keeps tables, headings, and original style.",
    },
    "nl": {
        "text": "Dit document behoudt tabellen, koppen en de oorspronkelijke opmaak.",
        "corrupt": "Dit document \uFFFD tabellen \uE00E.",
        "ref_en": "This document keeps tables, headings, and the original layout.",
    },
    "ru": {
        "text": "Этот документ сохраняет таблицы, заголовки и исходное оформление.",
        "corrupt": "Этот документ \uFFFD оформление \uE012.",
        "ref_en": "This document preserves tables, headings, and original formatting.",
    },
    "uk": {
        "text": "Цей документ зберігає таблиці, заголовки та початкове оформлення.",
        "corrupt": "Цей документ \uFFFD оформлення \uE018.",
        "ref_en": "This document preserves tables, headings, and original formatting.",
    },
    "pl": {
        "text": "Ten dokument zachowuje tabele, nagłówki oraz oryginalny układ.",
        "corrupt": "Ten dokument \uFFFD tabele \uE00F.",
        "ref_en": "This document preserves tables, headings, and original layout.",
    },
    "tr": {
        "text": "Bu belge çeviri sırasında tabloları ve düzeni korur.",
        "corrupt": "Bu belge \uFFFD düzeni \uE010.",
        "ref_en": "This document preserves tables and layout during translation.",
    },
    "fa": {
        "text": "این سند ساختار اصلی خود را پس از ترجمه حفظ می‌کند.",
        "corrupt": "این سند \uFFFD ساختار \uE007.",
        "ref_en": "This document preserves its original structure after translation.",
    },
    "id": {
        "text": "Dokumen ini mempertahankan tabel, judul, dan tata letak asli selama penerjemahan.",
        "corrupt": "Dokumen ini \uFFFD tabel \uE019.",
        "ref_en": "This document preserves tables, headings, and original layout during translation.",
    },
    "vi": {
        "text": "Tài liệu này giữ nguyên bảng biểu, tiêu đề và định dạng gốc.",
        "corrupt": "Tài liệu \uFFFD định dạng \uE011.",
        "ref_en": "This document preserves tables, headings, and original formatting.",
    },
    "th": {
        "text": "เอกสารนี้รักษารูปแบบ ตาราง และหัวข้อเดิมไว้ครบถ้วน",
        "corrupt": "เอกสารนี้ \u0E34 \uFFFD รูปแบบ.",
        "ref_en": "This document preserves original formatting, tables, and headings completely.",
    },
    "ja": {
        "text": "この文書は翻訳時に表や見出しと元のレイアウトを保持します。",
        "corrupt": "この文書はフォントの破損により不正文字 \uFFFD と未定義領域 \uE016 を含みます。",
        "ref_en": "This document preserves tables, headings, and original layout during translation.",
    },
    "ko": {
        "text": "이 문서는 번역 시 표와 제목 및 원본 서식을 유지합니다.",
        "corrupt": "이 문서는 글꼴 매핑 오류로 인해 손상된 문자 \uFFFD 와 코드 \uE017 를 포함합니다。",
        "ref_en": "This document maintains tables, headings, and original formatting when translated.",
    },
    "zh-Hans": {
        "text": "该文档在翻译时完整保留表格、标题与原始排版。",
        "corrupt": "该文档在解析字体映射时出现错误字符 \uFFFD 与损坏编码 \uE014，无法识别内容。",
        "ref_en": "This document completely preserves tables, headings, and original layout during translation.",
    },
    "zh-Hant": {
        "text": "該文件在翻譯時完整保留表格、標題與原始排版。",
        "corrupt": "該文件在解析字型映射時出現錯誤字元 \uFFFD 與損壞編碼 \uE015，無法辨識內容。",
        "ref_en": "This document completely preserves tables, headings, and original layout during translation.",
    },
    "sv": {
        "text": "Det här dokumentet bevarar tabeller, rubriker och ursprunglig layout.",
        "corrupt": "Det här \uFFFD dokumentet \uE01A.",
        "ref_en": "This document preserves tables, headings, and original layout.",
    },
}


def _prepare_fonts() -> Dict[str, str]:
    registered: Dict[str, str] = {}
    if Path(ARIAL_UNICODE).exists():
        pdfmetrics.registerFont(RLTTFont("ArialUni", ARIAL_UNICODE))
        registered["default"] = "ArialUni"
    elif BUNDLED_NOTO.exists():
        pdfmetrics.registerFont(RLTTFont("NotoSans", str(BUNDLED_NOTO)))
        registered["default"] = "NotoSans"

    if Path(SF_ARABIC).exists():
        pdfmetrics.registerFont(RLTTFont("SFArabic", SF_ARABIC))
        registered["ARABIC"] = "SFArabic"

    return registered


def _font_for_lang(script: str, fonts: Dict[str, str]) -> str:
    if script == "ARABIC" and "ARABIC" in fonts:
        return fonts["ARABIC"]
    return fonts["default"]


def _write_text_pdf(out_pdf: Path, lines: List[str], font_name: str, font_size: int = 14) -> None:
    c = canvas.Canvas(str(out_pdf), pagesize=A4)
    _, h = A4
    y = h - 72
    c.setFont(font_name, font_size)
    for line in lines:
        c.drawString(54, y, line)
        y -= 28
    c.showPage()
    c.save()


def _write_scanned_pdf(out_pdf: Path, label: str) -> None:
    img = Image.new("RGB", (1240, 1754), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.rectangle([80, 120, 1160, 320], outline=(30, 41, 59), width=4)
    draw.text((120, 190), f"Scanned Image Block ({label})", fill=(15, 23, 42))
    img_path = out_pdf.with_suffix(".png")
    img.save(img_path, format="PNG")
    c = canvas.Canvas(str(out_pdf), pagesize=A4)
    c.drawImage(str(img_path), 0, 0, width=A4[0], height=A4[1])
    c.showPage()
    c.save()
    img_path.unlink(missing_ok=True)


def _write_docx(out_docx: Path, paragraphs: List[str]) -> None:
    p_xml = "".join(f"<w:p><w:r><w:t>{escape(p)}</w:t></w:r></w:p>" for p in paragraphs)
    doc_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{p_xml}</w:body></w:document>"
    )
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        '</Types>'
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        '</Relationships>'
    )
    with zipfile.ZipFile(out_docx, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("[Content_Types].xml", content_types)
        zf.writestr("_rels/.rels", rels)
        zf.writestr("word/document.xml", doc_xml)


def generate_all() -> None:
    FIXTURES_ROOT.mkdir(parents=True, exist_ok=True)
    fonts = _prepare_fonts()

    index_manifest: List[Dict[str, str]] = []
    for entry in LANGUAGE_REGISTRY:
        code = entry["code"]
        name = entry["display_name"]
        script = entry["script"]
        sample = CORPUS_BY_CODE[code]
        lang_dir = FIXTURES_ROOT / code
        lang_dir.mkdir(parents=True, exist_ok=True)

        font_name = _font_for_lang(script, fonts)
        _write_text_pdf(lang_dir / "clean.pdf", [sample["text"]], font_name)
        _write_text_pdf(lang_dir / "broken_cmap.pdf", [sample["corrupt"]], fonts["default"])
        _write_scanned_pdf(lang_dir / "scanned.pdf", name)
        _write_text_pdf(
            lang_dir / "mixed.pdf",
            [f"Section Title: {name} Summary", sample["text"]],
            font_name,
        )
        _write_docx(
            lang_dir / "sample.docx",
            [f"{name} Overview", sample["text"]],
        )
        gt = {
            "code": code,
            "name": name,
            "script": script,
            "text": sample["text"],
            "corrupt": sample["corrupt"],
            "ref_en": sample["ref_en"],
        }
        (lang_dir / "ground_truth.json").write_text(
            json.dumps(gt, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        index_manifest.append({"code": code, "name": name, "script": script})

    (FIXTURES_ROOT / "manifest.json").write_text(
        json.dumps(index_manifest, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"Generated 5 fixtures + ground_truth.json for {len(index_manifest)} languages under {FIXTURES_ROOT}")


if __name__ == "__main__":
    generate_all()
