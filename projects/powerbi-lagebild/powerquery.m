// Power Query (M) — 독일 로캘 CSV 가져오기 (세미콜론 구분·소수 콤마·UTF-8)
// Power BI: 데이터 가져오기 → 빈 쿼리 → 고급 편집기에 붙여넣고 파일 경로만 수정.
// 세 쿼리(fakt/dim_ortsbezirk/dim_zeit)를 각각 만든다. "Applied Steps" = 재현 가능한 파이프라인(=lineage).

// ── 쿼리 1: fakt_bevoelkerung ──
let
    Quelle = Csv.Document(
        File.Contents("C:\pfad\data\fakt_bevoelkerung.csv"),
        [Delimiter = ";", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]   // 65001 = UTF-8
    ),
    Header = Table.PromoteHeaders(Quelle, [PromoteAllScalars = true]),
    // 타입 지정 — "de-DE" 로 소수 콤마('38,5' → 38.5) 처리, id 는 text(선행 0 보존)
    Typ = Table.TransformColumnTypes(
        Header,
        {
            {"ortsbezirk_id", type text},
            {"jahr", Int64.Type},
            {"einwohner", Int64.Type},
            {"auslaenderanteil", type number}
        },
        "de-DE"
    )
in
    Typ

// ── 쿼리 2: dim_ortsbezirk ──  (Delimiter ";", ortsbezirk_id = text, ortsbezirk_name = text)
// ── 쿼리 3: dim_zeit ──        (jahr = Int64, datum = type date;  "날짜 테이블로 표시" 지정)
// 두 dim 쿼리도 위와 같은 패턴(Csv.Document → PromoteHeaders → TransformColumnTypes).
