#!/usr/bin/env bash
# 진짜 2세션 동시성 실증: 잠금대기 + 데드락. 전제: psql PATH.
set -u
DB="${1:-dbadv}"
psql -d "$DB" -q -c "DROP TABLE IF EXISTS konten; CREATE TABLE konten(id int PRIMARY KEY, saldo int); INSERT INTO konten VALUES (1,100),(2,200);"

echo "== ① Lock-Wait: A가 id=1 을 2초 잠금, B가 같은 행 UPDATE 시도 → 대기 =="
( psql -d "$DB" -q -c "BEGIN; SELECT saldo FROM konten WHERE id=1 FOR UPDATE; SELECT pg_sleep(2); COMMIT;" ) &
sleep 0.4
s=$(python3 -c 'import time;print(time.time())')
psql -d "$DB" -q -c "UPDATE konten SET saldo=saldo+1 WHERE id=1;"
e=$(python3 -c 'import time;print(time.time())')
python3 -c "print(f'   → B UPDATE 는 {$e-$s:.2f}s 대기 후 성공 (A 잠금 해제까지 기다림)')"
wait

echo "== ② Deadlock: A(1→2), B(2→1) 반대 순서 잠금 → PostgreSQL 이 데드락 탐지 =="
( psql -d "$DB" -q -c "BEGIN; UPDATE konten SET saldo=saldo WHERE id=1; SELECT pg_sleep(1); UPDATE konten SET saldo=saldo WHERE id=2; COMMIT;" 2>&1 | sed 's/^/   A: /' ) &
( psql -d "$DB" -q -c "BEGIN; UPDATE konten SET saldo=saldo WHERE id=2; SELECT pg_sleep(1); UPDATE konten SET saldo=saldo WHERE id=1; COMMIT;" 2>&1 | sed 's/^/   B: /' ) &
wait
echo "   → 한 세션이 'deadlock detected' 로 중단(위). 다른 세션은 성공."
