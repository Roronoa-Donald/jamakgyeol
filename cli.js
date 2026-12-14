#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const {parseArgs} = require('node:util');
const {extname} = require('node:path');
const J = require('./core');
try {
  const {values:v, positionals:[src,dest,...extra]} = parseArgs({
    allowPositionals:true,
    options:{width:{type:'string'},rows:{type:'string'},offset:{type:'string'},
      rate:{type:'string'},keep:{type:'boolean'},help:{type:'boolean',short:'h'}}
  });
  if (v.help || !src || !dest || extra.length) {
    console.log('node cli.js INPUT OUTPUT.srt|OUTPUT.vtt [--width 18] [--rows 2] [--offset=-250] [--rate 1] [--keep]');
    if (!v.help) process.exitCode=1;
  } else {
    const input = fs.readFileSync(src);
    const cues = J.parse(new TextDecoder('utf-8',{fatal:true}).decode(input));
    const options = {keep:v.keep};
    for (const key of ['width','rows','offset','rate']) if (v[key]!==undefined) options[key]=Number(v[key]);
    const output = J.convert(cues,options);
    const data = J.format(output.cues,extname(dest).slice(1).toLowerCase());
    fs.writeFileSync(dest,data,{flag:'wx'});
    console.log(cues.length+' → '+output.cues.length+' cues, '+output.warnings.length+' warnings');
    console.log('Split segments by word timing: '+output.timed+', by length: '+output.estimated);
    for (const w of output.warnings) console.error(w);
  }
} catch(err) {
  console.error(err.code==='EEXIST' ? '출력 파일이 이미 있습니다. 새 이름을 지정하세요.' : err.message);
  process.exitCode=1;
}
