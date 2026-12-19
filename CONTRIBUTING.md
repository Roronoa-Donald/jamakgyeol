# 기여 방법 · Contributing

줄바꿈이 어색한 문장은 웹 앱의 **이 줄 이상해요** 단추로 바로 신고할 수 있습니다(그 문장 하나만 담깁니다). 그 밖의 문제가 발생했다면 짧은 가상 자막과 사용한 설정, 예상 결과와 실제 결과, 브라우저 또는 Node.js 버전을 함께 알려 주세요. 실제 고객 영상·미공개 대본·개인정보는 제외해 주세요.

- 분할과 시간 처리 변경은 `core.js`에 작성하고 `test/`에 회귀 테스트를 추가합니다.
- `node --test`를 실행합니다. 브라우저 변경은 `index.html`과 `node bundle.js`로 만든 HTML에서 확인합니다.
- 한글 줄바꿈 개선은 조정 전후의 자막과 선택 이유를 함께 남겨 주세요. 결과가 달라지면 `test/ko-corpus.json`의 기대값도 함께 고치고, 왜 나아졌는지 설명해 주세요.

Please use short synthetic inputs. Include settings, expected output, actual output and browser or Node version. Do not post private media or transcripts. Include a regression test for changes to cue text or timing. If line breaking changes, update `test/ko-corpus.json` deliberately and explain why the new output reads better. Run `node --test` and check both browser entry points for UI changes.
