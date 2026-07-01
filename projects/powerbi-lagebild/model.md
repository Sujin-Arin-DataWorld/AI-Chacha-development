# 데이터 모델 (스타 스키마)

```
        dim_zeit                     dim_ortsbezirk
        (jahr, datum)                (ortsbezirk_id, ortsbezirk_name)
             │ 1                            │ 1
             │                              │
             * ────── fakt_bevoelkerung ──── *
                      (ortsbezirk_id, jahr, einwohner, auslaenderanteil)
```

## 관계 (Power BI: 모델 보기에서 드래그)
| 1쪽 (dim) | * 쪽 (fakt) | 카디널리티 | 방향 |
|---|---|---|---|
| `dim_ortsbezirk[ortsbezirk_id]` | `fakt_bevoelkerung[ortsbezirk_id]` | 1:多 | 단일(dim→fakt) |
| `dim_zeit[jahr]` | `fakt_bevoelkerung[jahr]` | 1:多 | 단일(dim→fakt) |

## 설정
- `dim_zeit` → **"날짜 테이블로 표시"**(Mark as Date Table)에 `datum` 지정 → 시간지능(YoY 등) 활성.
- 측정값은 `fakt_bevoelkerung` 에 둔다(측정값 테이블). 슬라이서: `dim_zeit[jahr]`.
- 이것이 트레이너 `wiesbaden-pg-star-schema`(fakt + dim)의 Power BI 판. 차원모델 = SQL도 BI도 동일.
