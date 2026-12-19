# 자막결 · Jamakgyeol

> **English:** Offline Korean subtitle editor and CLI. Re-splits Whisper JSON (openai/whisper, OpenAI API, whisper.cpp, WhisperX), SRT, WebVTT and SMI into readable Korean cues, breaking where the speaker pauses and timing each new cue from Whisper's word timestamps. Runs in the browser with no upload. [Read the English guide →](docs/README.en.md)

한국어 자막을 읽기 좋은 길이로 나누고 영상에 맞춰 시간을 조정하는 오프라인 도구입니다. SRT, WebVTT, SMI(SAMI), Whisper JSON을 읽고 SRT, WebVTT, SMI로 저장합니다. Whisper JSON은 openai/whisper, OpenAI API(`verbose_json`), whisper.cpp, WhisperX, faster-whisper 계열 출력을 그대로 받습니다. 오래된 CP949(EUC-KR) 자막 파일도 그대로 열 수 있습니다.

**[브라우저에서 바로 열기](https://next9112me-png.github.io/jamakgyeol/)** · [단일 HTML 다운로드](https://github.com/next9112me-png/jamakgyeol/releases/latest/download/jamakgyeol.html) · [English](docs/README.en.md) · [예제](examples) · [기여 방법](CONTRIBUTING.md)

![자막결에서 비가 그친 오후 예제를 나누는 화면](docs/desktop.png)

## Whisper 원본 → 자막결 결과

Whisper는 말한 구간을 통째로 한 자막으로 냅니다. [가상 예제](examples/openai-verbose.json)를 Whisper 자체 SRT로 저장하면 7초 가까이 한 줄 38자(공백 포함)가 화면에 떠 있습니다.

```
2
00:00:05,400 --> 00:00:12,300
먼저 돼지고기 200g을 넣고 겉면이 하얗게 될 때까지 볶아 줍니다.
```

같은 파일을 `node cli.js examples/openai-verbose.json result.srt --width 16`으로 바꾸면 화면마다 두 줄 이하로 나뉘고, 나뉜 시각은 Whisper가 기록한 단어 시작 시각을 따릅니다. 1.2초 쉬고 다시 말하는 ‘겉면이’에서 화면이 바뀝니다.

| 시작 | 끝 | 자막 |
|---|---|---|
| 00:00:00,520 | 00:00:02,360 | 오늘은 집에서 간단하게 |
| 00:00:02,360 | 00:00:04,860 | 만들 수 있는 김치찌개를<br>알려 드릴게요. |
| 00:00:05,400 | 00:00:09,100 | 먼저 돼지고기 200g을 넣고 |
| 00:00:09,100 | 00:00:12,300 | 겉면이 하얗게 될 때까지<br>볶아 줍니다. |

‘만들 수 / 있는’, ‘볶아 / 줍니다’처럼 한 덩어리로 읽어야 할 말은 갈라 놓지 않습니다. [whisper.cpp](examples/whispercpp.json), [WhisperX](examples/whisperx.json), [단어만 있는 OpenAI API 출력](examples/openai-words.json)도 같은 결과를 냅니다.

## 1분 안에 시작하기

1. **브라우저에서 바로 열기**를 누르거나, 위의 HTML을 내려받아 최신 Chrome 또는 Edge에서 엽니다. 어느 쪽이든 파일은 내 기기 안에서만 처리됩니다. 소스 ZIP을 받았다면 압축을 풀고 `index.html`을 엽니다.
2. 예제에서 **한 줄 글자 수**를 18자로, **화면당 줄 수**를 1줄로 설정하고 결과를 비교해 보세요.
3. **파일 열기**로 자막을 읽거나 원본 영역에 붙여 넣습니다. UTF-8, UTF-16, CP949를 자동으로 구분하며 UTF-8이 아니면 파일 이름 옆에 표시합니다. **영상 열기**로 같은 영상도 불러오면 결과 목록을 눌러 해당 위치를 확인할 수 있습니다.
4. 자막이 0.3초 일찍 나오면 전체 이동에 `300`을 입력합니다. 시간이 지날수록 오차가 늘면 배율도 조정합니다. 예를 들어 100초 자막이 101초에 나와야 한다면 배율은 `1.01`입니다. 자막끼리 겹치면 **겹침 정리**를 켜서 앞 자막을 다음 자막 시작 시각에 끝냅니다. ‘네.’처럼 순식간에 지나가는 자막은 **최소 표시**에 `1000`을 넣으면 1초가 될 때까지 늘어납니다. 다음 자막과 겹치게 늘리지는 않습니다.
5. 저장 형식(SRT, WebVTT, SMI)을 고르고 **자막 저장**으로 새 파일을 받습니다. 저장 파일은 항상 UTF-8입니다. 입력 내용을 따로 보관하지 않으므로 페이지를 닫기 전에 저장하세요.

줄이 어색하게 나뉜 곳이 있으면 그 구간을 누르고 **이 줄 이상해요**를 누르세요. 그 문장 하나와 나뉜 결과, 글자 수·줄 수 설정만 채운 GitHub 이슈 작성 창을 새 창으로 엽니다. 무엇이 담기는지 먼저 보여 주고, 자동으로 보내지 않습니다.

파일을 서버로 전송하지 않습니다. 설치, 로그인, API 키가 필요 없습니다. 영상 재생 가능 여부는 브라우저의 코덱 지원에 따라 달라집니다.

## 분할 시점은 어떻게 정하나요?

[단어 시각 예제](examples/words.json)를 7자, 1줄로 변환하면 다음 결과가 나옵니다.

| 시작 | 끝 | 자막 |
|---|---|---|
| 00:00:00,400 | 00:00:04,300 | 비가 내리고 |
| 00:00:04,300 | 00:00:06,100 | 바람이 분다. |

두 번째 구간은 Whisper가 기록한 ‘바람이’의 시작 시각을 따릅니다. 중간에 쉼이 있어도 앞 자막이 다음 자막 직전까지 유지됩니다.

- **줄바꿈**은 띄어쓰기 자리마다 점수를 매겨 가장 자연스러운 조합을 고릅니다. 문장 끝과 쉼표, ‘-고’, ‘-는데’ 같은 연결 어미 뒤를 선호하고, 숫자와 단위(`3억 5천만 원`, `3장 16절`, `한 장`), 의존 명사(`만들 수 있는`, `만드는 데`), 보조 용언(`볶아 줍니다`, `해 보려고 합니다`), 관형사·짧은 부사(`새 영상`, `잘 이해가`, `전혀 달랐어요`), 인용(`늘린다고 밝혔습니다`)은 붙여 둡니다. 형태소 분석기 없이 어미 모양으로 판단하므로 틀릴 수 있고, 긴 단어나 주소는 중간에서 나뉠 수 있습니다.
- **화면 나누기**는 두 줄을 한 화면으로 묶을 때 문장이나 절이 끝나는 자리에서 화면을 바꾸고, ‘밝혔습니다.’ 한 단어만 남는 화면을 피합니다. 단어 시각이 있으면 말하는 사람이 쉰 자리(0.2초부터, 1초 이상이면 최대)를 문장부호처럼 좋은 끊을 자리로 봅니다. 판단 기준은 [가상 문장 결과](test/ko-corpus.json)로 고정해 두었습니다.
- **단어 시각**은 단어의 글자와 숫자를 이어 붙인 것이 원문과 같고(띄어쓰기·문장부호 차이는 무시), 단어 시작 시각이 순서대로이며, 모든 분할점이 단어 경계일 때 사용합니다. WhisperX가 숫자처럼 시각을 못 붙인 단어에서 나눌 때는 앞 단어가 끝난 시각을 씁니다.
- **시간 추정**은 나머지 구간의 표시 시간을 공백을 제외한 글자 수 비율로 배분합니다. 음성 인식이나 파형 분석은 수행하지 않습니다.
- **원문 줄바꿈 유지**를 선택하면 재분할 없이 시간만 조정할 수 있습니다. 기본 모드에서는 기존 줄바꿈과 연속 공백이 한 칸으로 바뀝니다.

## 명령줄과 라이브러리

Node.js 20 이상이면 설치 없이 바로 쓸 수 있습니다. 외부 패키지는 없습니다.

```sh
npx jamakgyeol 자막.json 결과.srt --width 16
```

저장소를 받았다면 루트에서 `node cli.js`로 같은 명령을 실행합니다.

```sh
node cli.js examples/words.json result.srt --width 7 --rows 1
node cli.js examples/rain.srt result.vtt --offset=-250 --rate 1.001 --keep
node cli.js examples/rain-cp949.smi result.srt --width 16 --trim
node cli.js examples/whispercpp.json result.srt --width 16 --min-duration 1000
node --test
node bundle.js
```

출력 형식은 확장자(`.srt`, `.vtt`, `.smi`)로 정합니다. CLI는 기존 출력 파일에 덮어쓰지 않습니다. 마지막 명령은 현재 폴더에 배포용 `jamakgyeol.html`을 다시 생성합니다.

```js
const fs = require('node:fs');
const {parse, convert, format} = require('./core');
const cues = parse(fs.readFileSync('examples/rain.srt', 'utf8'));
const {cues: out, warnings} = convert(cues, {width: 18, rows: 2, offset: 300, minDuration: 1000});
console.log(format(out, 'srt'));
console.error(warnings);
```

| 옵션 | 기본값 | 의미 |
|---|---|---|
| `--width` | 18 | 공백 포함 4~80자. 글자 수는 유니코드 자소군 기준이며 픽셀 폭은 다를 수 있습니다. |
| `--rows` | 2 | 한 화면에 1줄 또는 2줄 |
| `--offset` | 0 | 밀리초 단위 정수. 음수는 `--offset=-250` 형태로 입력 |
| `--rate` | 1 | 보정 시간 = 반올림(원본 시간 × 배율) + 전체 이동 |
| `--keep` | 꺼짐 | 재분할 생략 |
| `--trim` | 꺼짐 | 겹친 자막의 끝을 다음 자막 시작에 맞춤 |
| `--min-duration` | 0 | 밀리초. 이보다 짧은 자막을 다음 자막 시작 전까지 늘림. 다음 자막과 겹치게 늘리지는 않음 |

## 지원 범위

- 시간순 일반 텍스트 자막에 맞춰 만들었습니다. WebVTT 스타일·위치 설정, 인라인 태그는 지원하지 않습니다. 내보내면 원본 식별자와 주석, JSON 부가 정보는 남지 않습니다. 원본을 보관하세요.
- SMI는 `SYNC Start`(밀리초)와 문단 텍스트만 읽습니다. 언어 클래스가 여럿이면 `KRCC`처럼 `KR`로 시작하는 클래스를, 없으면 처음 나온 클래스를 씁니다. 글꼴·색 태그는 지우고 `<br>`은 줄바꿈으로 바꿉니다. 마지막 자막 뒤에 지우는 SYNC(`&nbsp;`)가 없으면 3초 동안 표시합니다.
- SMI 저장 파일은 BOM이 붙은 UTF-8이며 클래스는 `KRCC` 하나입니다. SMI는 겹친 자막을 표현할 수 없으므로 다음 자막이 시작될 때 앞 자막이 사라집니다.
- CP949 확장 한글(예: 똠, 펲)은 브라우저에서 바르게 읽습니다. Node.js 공식 배포판의 디코더는 이 글자를 읽지 못하므로 CLI는 글자를 잃는 대신 오류로 멈춥니다. 이때는 브라우저 화면을 쓰거나 파일을 UTF-8로 저장하세요.
- Whisper JSON은 아래 형식을 자동으로 구분합니다. 시각이 없는 빈 구간은 건너뜁니다.

| 출력 | 읽는 값 |
|---|---|
| openai/whisper `--output_format json`, faster-whisper 계열, stable-ts | `segments[]`의 `start`, `end`(초), `text`, 선택 `words[]` |
| OpenAI API `verbose_json` | 최상위 `words[]`를 시각에 맞는 구간에 나눠 붙임. `segments`가 없으면 `text`의 문장부호로 문장을 나누고 1.5초 이상 쉬면 새 구간 |
| whisper.cpp `-oj`, `-ojf` | `transcription[]`의 `offsets`(밀리초). `-ojf`의 `tokens`를 단어로 합치고 `[_BEG_]` 같은 시각 토큰은 버림 |
| WhisperX | `segments[].words[]`. 정렬 못 한 구간(`words: []`)은 글자 수로 나눔 |
| whisper-timestamped | 단어 글자가 `text` 키에 있어도 읽음 |

- whisper.cpp 1.9.6 이전 `-ojf`는 한글 토큰이 바이트 중간에서 잘려 깨진 UTF-8이 나올 수 있습니다. 이런 JSON은 깨진 바이트만 바꿔 읽고 그 구간은 글자 수로 나눕니다. whisper.cpp `-ml 1`처럼 단어마다 구간을 나눈 출력은 문장으로 다시 합치지 않습니다.
- 구간 겹침, 0.8초 미만 표시, 초당 15자 초과를 경고합니다. 이 값은 검토용 기준입니다. 겹친 구간은 파일에 유지되며 영상 미리보기는 한 번에 한 구간만 표시합니다.
- 음수 시각이 생기거나 밀리초 단위로 구간을 나눌 수 없으면 변환을 중단합니다.

[MIT 라이선스](LICENSE)
