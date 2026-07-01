.PHONY: audit audit-broken publish
PY ?= python
audit:            ## 검증(clean CSV) — 통과해야 함(exit 0)
	$(PY) audit.py data/bevoelkerung_clean.csv
audit-broken:     ## 검증(broken CSV) — 실패해야 함(exit 1)
	$(PY) audit.py data/bevoelkerung_broken.csv
publish: audit    ## audit 통과가 전제 → 발행
	@echo "→ PUBLISH: Audit bestanden, Veröffentlichung freigegeben."
