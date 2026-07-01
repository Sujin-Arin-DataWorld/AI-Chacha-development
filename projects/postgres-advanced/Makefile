.PHONY: all
DB ?= dbadv
all:      ## 6개 데모 전부 실행 (성능·재귀·트리거·RLS·파티션·MatView)
	@createdb $(DB) 2>/dev/null || true
	@for f in 01_explain_index 02_recursive 03_plpgsql_trigger 04_rls 05_partition 06_matview; do \
	  echo "== $$f =="; psql -d $(DB) -f $$f.sql; done
