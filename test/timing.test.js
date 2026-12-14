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
