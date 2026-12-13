import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pipeline as p
import split_source as s

HEADER = ("TransaktionsID;Datum;Monat;SKU;Region;Kanal;BruttoAbsatz;Retouren;NettoAbsatz;ListenpreisEUR;"
          "NettoStückpreisEUR;StückkostenEUR;NettoumsatzEUR;WareneinsatzEUR;BruttogewinnEUR;Promotion")


def row(tid="T1", datum="13.01.2024", monat="2024-01", sku="P01", region="West", kanal="Online",
        brutto=2, ret=0, netto=2, liste="699,00", preis="600,00", kosten="400,00",
        umsatz="1200,00", einsatz="800,00", gewinn="400,00", promo="Nein"):
    return ";".join(map(str, [tid, datum, monat, sku, region, kanal, brutto, ret, netto, liste, preis, kosten,
                             umsatz, einsatz, gewinn, promo]))


def frame(*rows: str) -> pd.DataFrame:
    from io import StringIO
    return pd.read_csv(StringIO("\n".join([HEADER, *rows])), sep=";", dtype=str, keep_default_na=False)


def test_parse_de_number():
    assert p.parse_de_number("1.234,56") == 1234.56
    assert p.parse_de_number("-12,60") == -12.6
    assert p.parse_de_number("") is None


def test_files_to_process_respects_watermark():
    files = [Path(f"2024-0{i}.csv") for i in (3, 1, 2)]
    assert [f.stem for f in p.files_to_process(files, None)] == ["2024-01", "2024-02", "2024-03"]
    assert [f.stem for f in p.files_to_process(files, "2024-02")] == ["2024-03"]


@pytest.mark.parametrize("kwargs,reason", [
    ({"tid": "T2", "netto": 1}, "netto_absatz_mismatch"),
    ({"tid": "T3", "umsatz": "999,00"}, "umsatz_mismatch"),
    ({"tid": "T4", "gewinn": "1,00"}, "gewinn_mismatch"),
    ({"tid": "T5", "region": "Mitte"}, "unknown_region"),
    ({"tid": "T6", "datum": "13.02.2024"}, "datum_monat_mismatch"),
    ({"tid": "T7", "preis": "800,00", "umsatz": "1600,00", "gewinn": "800,00"}, "preis_ueber_liste"),
    ({"tid": "T1"}, "duplicate_id"),
])
def test_validate_rules(kwargs, reason):
    good, bad = p.validate(frame(row(), row(**kwargs)))
    assert list(good["TransaktionsID"]) == ["T1"]
    assert list(bad["reason"]) == [reason]


def test_transform_ratios_from_sums():
    good, _ = p.validate(frame(row(), row(tid="T2", brutto=3, ret=1, netto=2, promo="Ja")))
    kpi = p.transform(good)
    assert len(kpi) == 1
    r = kpi.iloc[0]
    got = (r["Transaktionen"], r["BruttoAbsatz"], r["Retouren"], r["UmsatzEUR"], r["PromoUmsatzEUR"])
    assert got == (2, 5, 1, 2400.0, 1200.0)


def test_upsert_is_idempotent():
    new = pd.DataFrame({"Monat": ["2024-01", "2024-02"], "Region": ["West"] * 2, "Kanal": ["Online"] * 2,
                        "SKU": ["P01"] * 2, "UmsatzEUR": [1.0, 2.0]})
    once = p.upsert(None, new)
    assert len(p.upsert(once, new)) == len(once) == 2


def test_topo_order_and_cycle():
    assert p.topo_order(p.DAG) == ["extract", "validate", "transform", "load"]
    with pytest.raises(ValueError):
        p.topo_order({"a": ["b"], "b": ["a"]})


def test_split_and_incremental_end_to_end(tmp_path, monkeypatch):
    src = tmp_path / "sales.csv"
    src.write_text("\ufeff" + "\n".join([HEADER, row(), row(tid="T2", datum="05.02.2024", monat="2024-02")]) + "\n",
                   encoding="utf-8")
    raw = tmp_path / "raw"
    assert s.split(src, until="2024-01", raw_dir=raw) == {"2024-01": 1}
    monkeypatch.setattr(p, "RAW_DIR", raw)
    monkeypatch.setattr(p, "OUT_DIR", tmp_path / "out")
    monkeypatch.setattr(p, "STATE_FILE", tmp_path / "state" / "wm.json")
    p.run()
    s.split(src, raw_dir=raw)  # 2월 파일 도착
    ctx = p.run()
    assert [f.stem for f in ctx.files] == ["2024-02"]  # 증분: 새 달만
    p.run(full=True)  # 전체 재처리해도 중복 없음(멱등)
    out = pd.read_csv(tmp_path / "out" / "monthly_kpi.csv", dtype={"Monat": str})
    assert list(out["Monat"]) == ["2024-01", "2024-02"]
