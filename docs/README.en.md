# Jamakgyeol · 자막결

Korean subtitle reflow and timing adjustment, locally in a browser or Node.js. Read UTF-8 SRT, plain WebVTT or Whisper JSON. Export SRT or WebVTT. No server, analytics, API key or runtime dependencies.

[Download the standalone HTML](https://github.com/next9112me-png/jamakgyeol/releases/latest/download/jamakgyeol.html) · [한국어](../README.md) · [MIT](../LICENSE)

## Browser

Open the downloaded HTML in a modern browser, or open `index.html` from the extracted source tree. The interface is in Korean. Use **파일 열기** to load captions, **영상 열기** to preview a local video, and **자막 저장** to save. Click a cue to seek. Files stay in the browser. Save before closing.

Choose 4–80 grapheme clusters per line and one or two lines per cue. Use **원문 줄바꿈 유지** to keep existing line breaks. Positive offsets delay captions. To correct drift, a rate of 1.01 moves 100 seconds to 101 seconds before applying the offset.

## CLI

Run from the project root with Node.js 20 or later. Existing output files are never overwritten by the CLI.

```sh
node cli.js examples/words.json output.srt --width 7 --rows 1
node cli.js examples/rain.srt adjusted.vtt --keep --rate 1.001 --offset=-250
node --test
node bundle.js
```

The first command breaks after “비가 내리고” at 4.300 seconds, the recorded start of “바람이”. The last command builds a single offline HTML file.

## Timing and limitations

Break scoring favors whitespace and punctuation and penalizes separating numbers from counters. It is heuristic. Long words may split. Reflow collapses whitespace. Line length is measured in grapheme clusters, not pixels.

Whisper segments need numeric start and end times in seconds and a text field. Optional word timings are used when the complete word sequence matches the text ignoring whitespace, intervals are ordered within the segment, and all cuts align to words. Otherwise timing is estimated from non-space character counts. No speech recognition is performed. The previous cue remains visible through pauses until the next cue starts.

Use plain text in chronological order. Markup and WebVTT layout features are unsupported. Keep the originals, as cue IDs, comments and extra JSON metadata are not exported. Overlaps are retained but only one cue appears at a time in the video preview. Review warnings for overlaps, durations below 800 ms and rates above 15 characters per second. Negative timestamps are rejected.
