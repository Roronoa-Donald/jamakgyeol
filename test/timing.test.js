'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const J=require('../core');
const source=J.parse(JSON.stringify(require('../examples/words.json')));
const options={width:7,rows:1};
test('cut at word start following a long pause',()=>{
  const result=J.convert(source,options);
  assert.equal(result.timed,1);
  assert.deepEqual(result.cues,[
    {start:400,end:4300,text:'비가 내리고'},
    {start:4300,end:6100,text:'바람이 분다.'}
  ]);
});
test('word timing respects drift and offset',()=>{
  const result=J.convert(source,{...options,rate:1.1,offset:-100});
  assert.equal(result.cues[1].start,4630);
});
test('bad or mismatched word data falls back visibly',()=>{
  for (const change of [{word:'다른말'},{start:7},{end:-1},{start:null}]) {
    const data=structuredClone(source);
    Object.assign(data[0].words[1],change);
    const out=J.convert(data,options);
    assert.equal(out.estimated,1);
    assert.match(out.warnings.join(' '),/글자 수/);
    assert.notEqual(out.cues[1].start,4300);
  }
});
test('overlapping source segments remain ordered after splitting',()=>{
  const out=J.convert([...source,{start:500,end:1200,text:'겹침'}],options);
  assert.deepEqual(J.parse(J.format(out.cues)),out.cues);
});
test('minimum duration lengthens short cues into the following silence only',()=>{
  const src=[
    {start:0,end:300,text:'네.'},
    {start:2000,end:2400,text:'아.'},
    {start:2600,end:5000,text:'그래서 시작합니다.'},
    {start:9000,end:9200,text:'끝.'}
  ];
  const out=J.convert(src,{minDuration:1000});
  assert.equal(out.extended,3);
  assert.deepEqual(out.cues.map(c=>[c.start,c.end]),[[0,1000],[2000,2600],[2600,5000],[9000,10000]]);
  // The cue that could only reach 0.6 s is still reported.
  assert.deepEqual(out.warnings.filter(w=>/0\.8초/.test(w)),['2번 결과의 노출 시간이 0.8초 미만입니다.']);
  assert.equal(J.convert(src).extended,0);
  for(const bad of [-1,0.5,10001,NaN]) assert.throws(()=>J.convert(src,{minDuration:bad}),/최소 표시/);
});
