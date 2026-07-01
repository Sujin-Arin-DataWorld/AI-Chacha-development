# hackathon-kit — 새 오픈데이터 → 대시보드, 한 방.
# 전제: pip install pandas pandera  (fetch/clean 는 표준 라이브러리, validate/analyze 는 pandas·pandera)
PY ?= python3
Q  ?= Bevölkerung
PORTAL ?= wiesbaden

.PHONY: help demo offline list validate dashboard serve clean
help:
	@echo "make demo      # 라이브: $(PORTAL) 에서 '$(Q)' 검색 → 대시보드 (Q=... PORTAL=... 로 변경)"
	@echo "make offline   # 네트워크 없이 번들 샘플로 end-to-end (해커톤장 폴백)"
	@echo "make list      # 포털 데이터셋 목록(CSV 표시)"
	@echo "make serve     # out/ 정적 서버 → dashboard.html"
	@echo "make clean     # out/ · 캐시 삭제"

demo:
	$(PY) run.py --portal $(PORTAL) --q "$(Q)"

offline:
	$(PY) run.py --offline

list:
	$(PY) fetch.py list --portal $(PORTAL) --q "$(Q)"

serve:
	$(PY) -m http.server -d out 8000

clean:
	rm -rf out/*.html out/*.json data/cache/*
