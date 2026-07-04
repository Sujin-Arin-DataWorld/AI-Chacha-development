#!/usr/bin/env python3
"""spec_models — Chacha Office 문서 스펙(pydantic v2). 4종: docx/xlsx/pptx/design.

설계 원칙(3B 모델 상한 반영):
- 평평한 구조, 필수 필드 최소화. 모르는 필드는 무시(extra="ignore") — 실패 대신 관용.
- 빌더가 죽을 수 있는 것만 엄격 검증: layout enum, 셀 주소, 수식 '=' 시작, 표 형태.
- 오류는 flatten_errors()로 "경로: 메시지" 평문 리스트로 변환 — 수리 왕복에서
  3B 모델이 그대로 반응할 수 있는 형식(최대 5개).

Excel 원칙(claude-for-excel.md 각색): 계산값은 rows에 넣지 않는다 — 파생 수치는
formulas 항목으로만 표현해 열었을 때 수식이 살아있게 한다.
"""
import re
from typing import List, Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

Cell = Union[str, int, float, None]

CELL_RE = re.compile(r"^[A-Z]{1,3}[0-9]+$")
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
SHEET_BAD_CHARS = re.compile(r"[\[\]:*?/\\]")


class _Base(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    @model_validator(mode="before")
    @classmethod
    def _lowercase_keys(cls, value):
        # 3B 모델 관용: 독일어 명사 대문자화 습관 등으로 "Name"/"Rows" 같은 키가 온다.
        if isinstance(value, dict):
            return {(k.lower() if isinstance(k, str) else k): v for k, v in value.items()}
        return value


class TableSpec(_Base):
    headers: List[str] = Field(min_length=1)
    rows: List[List[Cell]] = []


# ---------- docx ----------

class DocxSection(_Base):
    heading: Optional[str] = None
    level: int = Field(default=1, ge=1, le=3)
    paragraphs: List[str] = []
    bullets: List[str] = []
    table: Optional[TableSpec] = None

    @model_validator(mode="after")
    def _has_content(self):
        if not (self.heading or self.paragraphs or self.bullets or self.table):
            raise ValueError("section needs at least one of heading/paragraphs/bullets/table")
        return self


class DocxSpec(_Base):
    type: Literal["docx"] = "docx"
    title: str = Field(min_length=1)
    lang: str = "ko"
    sections: List[DocxSection] = Field(min_length=1)


# ---------- xlsx ----------

class XlsxColumn(_Base):
    name: str = Field(min_length=1)
    format: Optional[str] = None  # 예: "#,##0", "0.0%"


class XlsxFormula(_Base):
    cell: str
    formula: str
    fill_down: bool = False
    label: Optional[str] = None

    @field_validator("cell")
    @classmethod
    def _cell_ok(cls, v):
        v = v.upper()
        if not CELL_RE.match(v):
            raise ValueError("must be an A1-style address like C2")
        return v

    @field_validator("formula")
    @classmethod
    def _formula_ok(cls, v):
        if not v.startswith("="):
            raise ValueError("must start with '='")
        return v


class XlsxSheet(_Base):
    name: str = Field(min_length=1)
    columns: List[XlsxColumn] = []
    rows: List[List[Cell]] = []
    formulas: List[XlsxFormula] = []

    @field_validator("name")
    @classmethod
    def _sheet_name_ok(cls, v):
        v = SHEET_BAD_CHARS.sub(" ", v).strip()
        return v[:31] or "Sheet"


class XlsxSpec(_Base):
    type: Literal["xlsx"] = "xlsx"
    title: str = Field(min_length=1)
    sheets: List[XlsxSheet] = Field(min_length=1)


# ---------- pptx ----------

class PptxSlide(_Base):
    layout: Literal["title", "bullets", "two-col", "table"]
    title: Optional[str] = None
    subtitle: Optional[str] = None
    bullets: List[str] = []
    left: List[str] = []
    right: List[str] = []
    table: Optional[TableSpec] = None

    @model_validator(mode="after")
    def _layout_content(self):
        if self.layout == "table" and self.table is None:
            raise ValueError("layout 'table' requires a table")
        return self


class PptxSpec(_Base):
    type: Literal["pptx"] = "pptx"
    title: str = Field(min_length=1)
    slides: List[PptxSlide] = Field(min_length=1)


# ---------- design (HTML) ----------

class DesignTheme(_Base):
    accent: str = "#0f766e"

    @field_validator("accent")
    @classmethod
    def _accent_ok(cls, v):
        if not HEX_RE.match(v):
            raise ValueError("must be a hex color like #0f766e")
        return v


class StatItem(_Base):
    label: str
    value: str


class BarItem(_Base):
    label: str
    value: float


class DesignBlock(_Base):
    kind: Literal["hero", "stats", "bars", "table", "text"]
    title: Optional[str] = None
    subtitle: Optional[str] = None
    heading: Optional[str] = None
    body: Optional[str] = None
    items: List[StatItem] = []
    data: List[BarItem] = []
    headers: List[str] = []
    rows: List[List[Cell]] = []

    @model_validator(mode="after")
    def _kind_content(self):
        need = {
            "hero": self.title,
            "stats": self.items,
            "bars": self.data,
            "table": self.headers,
            "text": self.body or self.heading,
        }
        if not need[self.kind]:
            field = {"hero": "title", "stats": "items", "bars": "data",
                     "table": "headers", "text": "body"}[self.kind]
            raise ValueError(f"block kind '{self.kind}' requires '{field}'")
        return self


class DesignSpec(_Base):
    type: Literal["design"] = "design"
    title: str = Field(min_length=1)
    theme: DesignTheme = DesignTheme()
    blocks: List[DesignBlock] = Field(min_length=1)



# ---------- pdf ----------


class PdfSpec(_Base):
    """PDF 스펙 — 구조는 DocxSection 재사용 (제목/절/문단/불릿/표), 인쇄용 문서.

    빌더(build_pdf.py)가 reportlab로 렌더하며 한국어(맑은 고딕 등)+움라우트 폰트를 임베드한다.
    """

    type: Literal["pdf"] = "pdf"
    title: str = Field(min_length=1)
    subtitle: Optional[str] = None
    lang: str = "ko"
    sections: List[DocxSection] = Field(min_length=1)
    footer: Optional[str] = None


MODELS = {"docx": DocxSpec, "xlsx": XlsxSpec, "pptx": PptxSpec, "design": DesignSpec, "pdf": PdfSpec}


def flatten_errors(exc: ValidationError, limit: int = 5) -> List[str]:
    """pydantic 오류 → ["sections[0].heading: field required", ...] (모델 수리용 평문)."""
    out = []
    for err in exc.errors()[:limit]:
        path = ""
        for part in err["loc"]:
            path += f"[{part}]" if isinstance(part, int) else (f".{part}" if path else str(part))
        out.append(f"{path or 'spec'}: {err['msg']}")
    return out
