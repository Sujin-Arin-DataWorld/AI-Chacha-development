# finetune/runs/ — QLoRA 실행 손실·게이트 회수 (R1 트립와이어)

노트북(Colab)의 **회수 셀**이 학습 직후 `<OUTPUT_NAME>-<snapshot>-<timestamp>.json`을 여기에 쓴다.
목적: val/train loss가 영구 "미회수"였던 근본원인 — 아무도 `trainer.state.log_history`를 직렬화하지
않은 것 — 을 없애고, **loss 없이는 배포 판정을 기입할 수 없게** 하는 트립와이어의 데이터측이다.

`node scripts/chacha-ft-verdict-guard.js`(npm `chacha:ft:guard`)가 이 파일들의 스키마를 검증하고,
`docs/chacha-finetune.md` 실행기록 표에서 배포 판정 행이 loss를 갖췄는지 대조한다.

## 스키마 (필수 키)

```json
{
  "schemaVersion": 1,
  "snapshotVersion": "v9-2026-07-14",
  "datasetSha256": { "train": "…", "val": "…" },
  "baseLoadId": "unsloth/Qwen3-8B-unsloth-bnb-4bit",   // ⑥-1셀이 실제로 로드한 ID (별칭 아님)
  "hyperparams": { "epochs": 2, "lr": 1e-4, "loraR": 16, "loraAlpha": 32, "loraDropout": 0,
                   "maxSeqLen": 2048, "effBatch": 8, "earlyStopPatience": 2,
                   "metricForBest": "eval_loss", "seed": 20260704 },
  "loss": {
    "perEpoch": [ { "epoch": 1, "trainLoss": 0.0, "evalLoss": 0.0 } ],
    "history":  [ { "step": 25, "loss": 0.0, "eval_loss": 0.0 } ],
    "bestStep": 0, "bestEvalLoss": 0.0, "finalStep": 0, "stoppedEarly": false
  },
  "gate": { "directQA": [ { "id": "direct-answer-sql-count", "ok": true } ],
            "directQaPass": 3, "directQaTotal": 3, "blockedExport": false },
  "artifact": { "adapterDir": "…", "ggufFile": "…", "ggufBytes": 0, "quant": "q4_k_m" },
  "env": { "gpu": "T4", "unsloth": "…", "trl": "…", "transformers": "…" },
  "timestamp": "2026-…", "notebook": "ChachaQLoRAv2v7run.ipynb"
}
```

`loss.perEpoch`/`history` 중 하나는 비어있으면 안 된다(loss 없이는 판정 불가). GGUF 자체는 git에
넣지 않는다(멀티GB·.gitignore) — 이 JSON이 산출물의 존재·품질 증거다(규율 8).
