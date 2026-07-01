.PHONY: run postgis clean
PY ?= python
run:       ## 전체: ingest → pandera 검증 → KPI → 대시보드 → 3대상 산출물
	$(PY) pipeline.py
postgis:   ## Geodaten 변형(실 PostGIS). 전제: createdb postgis_demo
	psql -d postgis_demo -f postgis.sql
clean:
	rm -rf out deliverables/*.md
