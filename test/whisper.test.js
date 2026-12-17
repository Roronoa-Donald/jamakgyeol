'use strict';
// Whisper-family JSON. The examples are synthetic and follow the field names in each
// project's source: OpenAI API verbose_json, whisper.cpp -ojf, WhisperX, openai/whisper.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const J = require('../core');
const example = file => path.join(__dirname, '../examples', file);
const read = file => J.parse(fs.readFileSync(example(file), 'utf8'));
const expected = [
  [520, 2360, '오늘은 집에서 간단하게'],
  [2360, 4860, '만들 수 있는 김치찌개를\n알려 드릴게요.'],
  [5400, 9100, '먼저 돼지고기 200g을 넣고'],
  [9100, 12300, '겉면이 하얗게 될 때까지\n볶아 줍니다.']
];
const rows = cues => cues.map(c => [c.start, c.end, c.text]);

for (const file of ['openai-verbose.json', 'openai-words.json', 'whispercpp.json', 'whisperx.json'])
  test(file + ' splits on word timing', () => {
    const out = J.convert(read(file), {width:16, rows:2});
    assert.equal(out.timed, 2);
    assert.equal(out.estimated, 0);
    assert.deepEqual(out.warnings, []);
    assert.deepEqual(rows(out.cues).slice(0, 4), expected);
  });

test('OpenAI verbose_json: top-level words go to the segment around them', () => {
  const cues = read('openai-verbose.json');
  assert.deepEqual(cues.map(c => c.words.length), [9, 10]);
  assert.equal(cues[1].words[0].word, '먼저');
  // Words without punctuation still match a punctuated segment.
  assert.equal(cues[0].text.at(-1), '.');
});

test('OpenAI words only: punctuation comes back from text, segments end at sentences and pauses', () => {
  const cues = read('openai-words.json');
  assert.deepEqual(cues.map(c => [c.start, c.end, c.text]), [
    [520, 4860, '오늘은 집에서 간단하게 만들 수 있는 김치찌개를 알려 드릴게요.'],
    [5400, 12300, '먼저 돼지고기 200g을 넣고 겉면이 하얗게 될 때까지 볶아 줍니다.']
  ]);
  const paused = J.parse(JSON.stringify({words:[
    {word:'잠깐', start:0, end:0.5}, {word:'쉬고', start:0.6, end:1}, {word:'다시', start:2.6, end:3}, {word:'시작', start:3.1, end:3.5}
  ]}));
  assert.deepEqual(paused.map(c => [c.start, c.end, c.text]), [[0, 1000, '잠깐 쉬고'], [2600, 3500, '다시 시작']]);
  assert.throws(() => J.parse('{"words":[{"word":"가","start":0}]}'), /단어/);
});

test('whisper.cpp: ms offsets, sub-word tokens joined, timing tokens ignored', () => {
  const cues = read('whispercpp.json');
  assert.deepEqual(cues.map(c => [c.start, c.end]), [[520, 4860], [5400, 12300]]);
  assert.deepEqual(cues[0].words.slice(0, 2), [
    {word:' 오늘은', start:0.52, end:0.98}, {word:' 집에서', start:1.04, end:1.55}
  ]);
  assert.ok(cues.every(c => c.words.every(w => !w.word.includes('[_'))));
  // -oj without tokens, and timestamps without offsets
  assert.deepEqual(J.parse(JSON.stringify({transcription:[
    {timestamps:{from:'00:00:01,000', to:'00:00:02,500'}, text:' 한 줄'},
    {offsets:{from:3000, to:4000}, text:' '}
  ]})), [{start:1000, end:2500, text:'한 줄'}]);
});

test('whisper.cpp JSON with broken UTF-8 bytes is read, not mistaken for CP949', () => {
  const bytes = Buffer.concat([Buffer.from('{"transcription":[{"offsets":{"from":0,"to":900},"text":" 가","tokens":[{"text":"'),
    Buffer.from([0xEA, 0xB0]), Buffer.from('"}]}]}')]);
  const {text, encoding} = J.decode(bytes);
  assert.match(encoding, /UTF-8/);
  assert.deepEqual(J.parse(text).map(c => c.text), ['가']);
});

test('WhisperX: unaligned segments and words without timing', () => {
  const cues = read('whisperx.json');
  assert.equal(cues[2].words, undefined);
  assert.equal(J.convert(cues).warnings.length, 0);
  // A word the aligner could not time starts where the previous word ended.
  const out = J.convert([cues[1]], {width:9, rows:1});
  assert.equal(out.timed, 1);
  assert.deepEqual(rows(out.cues).slice(0, 2), [[5400, 6520, '먼저 돼지고기'], [6520, 9100, '200g을 넣고']]);
});

test('whisper-timestamped words keyed "text" and stable-ts NaN', () => {
  const ts = J.parse(JSON.stringify({segments:[{start:0, end:2, text:' 비가 온다', words:[
    {text:'비가', start:0, end:0.8, confidence:0.9}, {text:'온다', start:1.2, end:2, confidence:0.9}]}]}));
  assert.deepEqual(J.convert(ts, {width:4, rows:1}).cues.map(c => c.start), [0, 1200]);
  const st = J.parse('{"segments":[{"start":0,"end":2,"text":"가나","avg_logprob":NaN,"words":[{"word":"가나","start":0,"end":2,"probability":NaN}]}]}');
  assert.equal(st[0].text, '가나');
});

test('segments with empty text are skipped', () => {
  assert.deepEqual(J.parse('{"segments":[{"start":0,"end":1,"text":" "},{"start":1,"end":2,"text":"끝"}]}'),
    [{start:1000, end:2000, text:'끝'}]);
});

test('CLI reads whisper.cpp JSON', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jamak-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const out = path.join(dir, 'cpp.srt');
  const r = spawnSync(process.execPath, [path.join(__dirname, '../cli.js'), example('whispercpp.json'), out, '--width', '16'], {encoding:'utf8'});
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /word timing: 2/);
  assert.deepEqual(rows(J.parse(fs.readFileSync(out, 'utf8'))), expected);
});

test('pauses between words make cheaper break points (#6)', () => {
  // Whisper output without punctuation; the speaker pauses 0.8 s before "다 같이".
  const timing = [['오늘',0,0.3],['본문은',0.35,0.8],['요한복음',0.85,1.4],['3장',1.45,1.7],['16절',1.75,2.1],
    ['말씀입니다',2.15,2.9],['다',3.7,3.8],['같이',3.85,4.1],['한',4.15,4.25],['목소리로',4.3,4.8],['읽겠습니다',4.85,5.6]];
  const text = timing.map(w => w[0]).join(' ');
  const cues = J.parse(JSON.stringify({text, words:timing.map(([word, start, end]) => ({word, start, end}))}));
  // v0.3.0 at 18x1: [오늘 본문은 요한복음] [3장 16절 말씀입니다 다 같이] [한 목소리로 읽겠습니다]
  assert.deepEqual(rows(J.convert(cues, {width:18, rows:1}).cues), [
    [0, 1450, '오늘 본문은 요한복음'], [1450, 3700, '3장 16절 말씀입니다'], [3700, 5600, '다 같이 한 목소리로 읽겠습니다']]);
  for (const width of [12, 16, 18, 20])
    assert.deepEqual(J.convert(cues, {width, rows:2}).cues.map(c => c.start), [0, 3700], 'width ' + width);
  // Without timing the same text has no reason to break there.
  const timed = J.convert(cues, {width:18, rows:2}).cues.map(c => c.text);
  assert.deepEqual(timed, ['오늘 본문은 요한복음\n3장 16절 말씀입니다', '다 같이 한 목소리로 읽겠습니다']);
  assert.notDeepEqual(J.convert([{start:0, end:5600, text}], {width:18, rows:2}).cues.map(c => c.text), timed);
  // A pause never splits an auxiliary verb from its verb.
  const aux = J.parse(JSON.stringify({segments:[{start:0, end:3, text:'고기를 노릇하게 볶아 줍니다', words:[
    {word:'고기를', start:0, end:0.5}, {word:'노릇하게', start:0.6, end:1.2}, {word:'볶아', start:1.3, end:1.6}, {word:'줍니다', start:2.6, end:3}]}]}));
  assert.ok(J.convert(aux, {width:10, rows:1}).cues.some(c => c.text.includes('볶아 줍니다')));
});
