-- PL/pgSQL 함수 + 트리거: 변경 감사(Audit). psql -d dbadv -f 03_plpgsql_trigger.sql
DROP TABLE IF EXISTS konto_audit, konto CASCADE;
CREATE TABLE konto (id int PRIMARY KEY, saldo numeric);
CREATE TABLE konto_audit (id int, alt numeric, neu numeric, geaendert timestamptz DEFAULT now());
CREATE OR REPLACE FUNCTION log_saldo() RETURNS trigger AS $$
BEGIN
  IF NEW.saldo IS DISTINCT FROM OLD.saldo THEN
    INSERT INTO konto_audit(id, alt, neu) VALUES (OLD.id, OLD.saldo, NEW.saldo);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_saldo AFTER UPDATE ON konto FOR EACH ROW EXECUTE FUNCTION log_saldo();
INSERT INTO konto VALUES (1, 100);
UPDATE konto SET saldo = 150 WHERE id = 1;   -- 변경 → audit
UPDATE konto SET saldo = 150 WHERE id = 1;   -- 무변경 → audit 없음
UPDATE konto SET saldo = 90  WHERE id = 1;   -- 변경 → audit
\echo '== Audit-Log (트리거가 잡은 실제 변경만) =='
SELECT id, alt, neu FROM konto_audit ORDER BY geaendert;
