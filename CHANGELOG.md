# Changes

## 0.2.0

- Read CP949 (EUC-KR) and UTF-16 caption files in the browser and CLI. The file label shows the detected encoding.
- Import SAMI (`.smi`) captions: Korean `KR*` class first, `<br>` line breaks, entities and `&nbsp;` clears.
- Export SAMI as UTF-8 with a BOM, closing each cue with a blank SYNC when there is a gap.
- Optional overlap cleanup (`--trim`, 겹침 정리) ends a cue where the next one starts.
- The CLI stops instead of silently dropping CP949 extension syllables when Node's decoder lacks them.
- CI runs the tests on Node.js 20, 22 and 24.

## 0.1.0

- Local subtitle editor with optional video preview and per-cue seeking.
- Korean-aware line breaking with manual line preservation.
- Whisper word timing where available and character-weighted timing otherwise.
- Offset and rate correction, overlap and reading-speed warnings.
- SRT and WebVTT export in the browser and CLI.
