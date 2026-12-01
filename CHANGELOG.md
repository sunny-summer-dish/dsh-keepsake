# Changelog

## 0.3.0

- Renamed to **Keepsake / 留念** (`dsh-keepsake`, CLI `keepsake`).
- Two DSH surfaces: `留念 · AI` (read-only) and `留念 · 我的` (delete/export/settings).
- User correction permission is off by default; toggling no longer writes ledger
  records — `memory_find` reports the current state instead.
- Two capture modes (`page` / `compact` / `auto`); turn-level capture with
  `session` / `turn` metadata; real DSH `compaction/start` marker only.
- Optional offline embeddings (`local-onnx`, bge-small-zh-v1.5, ~23 MB, opt-in).
- Hybrid retrieval benchmark: 27/28 vs 24/28 lexical; held-out paraphrases 4/5.
- Inline confirm/edit actions (no `window.prompt` / `window.confirm`); scrollable
  record list.

## 0.2.x

- Two surfaces, page/compact panels, semantic setting, permission split.

## 0.1.0

- CLI/storage/search core: remember, find, correct, forget, export/import.
