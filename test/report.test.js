'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const J = require('../core');

const rain = J.parse(fs.readFileSync(path.join(__dirname, '../examples/rain.srt'), 'utf8'));

test('converted cues point back at their source cue without changing their shape', () => {
  const {cues} = J.convert(rain, {width:18, rows:2, trim:true});
  assert.deepEqual(cues.map(c => c.source), [0, 1, 1, 2]);
  assert.deepEqual(Object.keys(cues[0]), ['start', 'end', 'text']);
  assert.equal(JSON.stringify(cues[0]).includes('source'), false);
});

test('a line report carries only the picked sentence and its split', () => {
  const {cues} = J.convert(rain, {width:18, rows:2});
  const parts = cues.filter(c => c.source === 1).map(c => c.text);
  const r = J.report({source:rain[1].text, parts, picked:1, width:18, rows:2, version:'웹 앱 v0.3.1'});
  const url = new URL(r.url);
  assert.equal(url.origin + url.pathname, 'https://github.com/next9112me-png/jamakgyeol/issues/new');
  const q = Object.fromEntries(url.searchParams);
  assert.deepEqual(Object.keys(q), ['template', 'title', 'source', 'result', 'settings', 'version']);
  assert.equal(q.template, 'linebreak.yml');
  assert.equal(q.source, rain[1].text);
  assert.equal(q.result, [...parts.map((p, i) => (i === 1 ? '* [' : '  [') + (i + 1) + '] ' + p.replace(/\n/g, '\n      ')), '(* 고른 자막)'].join('\n'));
  assert.equal(q.settings, '한 줄 18자 · 화면당 2줄 · 단어 시각 없음');
  assert.match(q.title, /^줄바꿈 신고: 우산을 접고/);
  // The other sentences of the file never go into the link.
  for (const other of [rain[0].text, rain[2].text]) assert.equal(r.url.includes(encodeURIComponent(other.slice(0, 6))), false);
  // What the dialog shows is exactly what the URL carries.
  for (const f of r.fields) assert.equal(q[f.id], f.value);
});

test('a line report stays short for a long Whisper segment', () => {
  const long = '오늘은 아주 긴 문장을 일부러 만들어 봅니다. '.repeat(60);
  const parts = J.wrap(long, 18);
  const r = J.report({source:long, parts, picked:0, width:18, rows:1, words:true, keep:false});
  const q = Object.fromEntries(new URL(r.url).searchParams);
  assert.ok(r.url.length < 8000, 'url length ' + r.url.length);
  assert.ok(q.source.endsWith('…') && [...q.source].length <= 401);
  assert.match(q.result, /… 외 \d+개\n\(\* 고른 자막\)$/);
  assert.equal(q.settings, '한 줄 18자 · 화면당 1줄 · 단어 시각 있음');
  assert.equal('version' in q, false);
  assert.equal(J.report({source:'짧은 문장', parts:['짧은 문장'], keep:true}).fields[2].value, '원문 줄바꿈 유지');
});

test('report fields match the ids of the line break issue form', () => {
  const form = fs.readFileSync(path.join(__dirname, '../.github/ISSUE_TEMPLATE/linebreak.yml'), 'utf8');
  const ids = [...form.matchAll(/^\s+id: (\w+)$/gm)].map(m => m[1]);
  const r = J.report({source:'가', parts:['가'], width:18, rows:2, version:'v'});
  for (const f of r.fields) assert.ok(ids.includes(f.id), f.id + ' missing from linebreak.yml');
});
