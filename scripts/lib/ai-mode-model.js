'use strict';

// per-mode 로컬 모델 정책의 순수 로직 (2026-07-15, S6). server.js가 배선·유닛 테스트가 검증.
//
// 빈 맵 = 행동 무변화(inert). 값은 사용자가 속도벤치(S5) 후 결정한다(P2) — 예: 빠른 모드(hint/
// concept)는 3B로, 깊은 모드는 9B/원격. 라우터의 원격-vs-로컬·헤지는 건드리지 않는다(여기는 로컬
// 태그 해소 지점일 뿐). 설정됐어도 그 모델이 설치돼 있을 때만 적용 — 아니면 '' 반환해 기존 로직으로
// 폴스루(오타난 태그로 500 나지 않게).

function parseModeModelMap(raw) {
  const out = {};
  for (const pair of String(raw || '').split(',')) {
    const idx = pair.indexOf('=');
    if (idx < 0) continue;
    const k = pair.slice(0, idx).trim().toLowerCase();
    const v = pair.slice(idx + 1).trim();
    if (k && v) out[k] = v;
  }
  return out;
}

// 설치 목록에서 want를 해소(정확 일치 또는 `want:tag` 접두). 없으면 ''.
function resolveInstalled(want, models) {
  if (!want) return '';
  const list = Array.isArray(models) ? models : [];
  if (list.includes(want)) return want;
  return list.find((m) => m.startsWith(`${want}:`)) || '';
}

// 모드에 매핑된 모델이 설치돼 있으면 그 설치명, 아니면 '' (폴스루 신호).
function modeModelFor(mode, map, models) {
  const want = (map || {})[String(mode || '').toLowerCase()];
  return resolveInstalled(want, models);
}

module.exports = { parseModeModelMap, resolveInstalled, modeModelFor };
