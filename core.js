// Core shared by the browser, Node library and CLI. All internal times are integer ms.
'use strict';
const Jamak = (() => {
  const segmenter = new Intl.Segmenter('ko', {granularity: 'grapheme'});
  const glyphs = text => Array.from(segmenter.segment(text), x => x.segment);
  const line = s => s.replace(/\s+/gu, ' ').trim();
  const fail = msg => { throw new Error(msg); };
  const number = (v, label) => Number.isFinite(v) ? v : fail(label + ' 값을 확인하세요.');
  function clock(value) {
    const m = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(value);
    if (!m) fail('잘못된 시간 표기 ' + value);
    return ((Number(m[1] || 0)*60 + Number(m[2]))*60 + Number(m[3]))*1000 + Number(m[4]);
  }
  function stamp(ms, dot = false) {
    if (!Number.isSafeInteger(ms) || ms < 0) fail('시간 범위 오류');
    const pad = n => String(Math.floor(n)).padStart(2,'0');
    return [pad(ms/3600000),pad(ms/60000%60),pad(ms/1000%60)].join(':') +
      (dot ? '.' : ',') + String(ms%1000).padStart(3,'0');
  }
  function parse(raw) {
    const s = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    let cues;
    if (/^[{[]/.test(s)) {
      const json = JSON.parse(s);
      const segments = Array.isArray(json) ? json : json?.segments;
      if (!Array.isArray(segments)) fail('Whisper segments 배열이 필요합니다.');
      cues = segments.map((x,i) => ({
        start: Math.round(number(x.start,'start')*1000),
        end: Math.round(number(x.end,'end')*1000),
        text: typeof x.text === 'string' ? x.text.trim() : fail((i+1)+'번 text 누락'),
        ...(x.words === undefined ? {} : {words:x.words})
      }));
    } else {
      const blocks = s.split(/\n[ \t]*\n+/);
      if (/^WEBVTT(?:\s|$)/.test(s)) {
        if (blocks.shift().includes('-->')) fail('WEBVTT 헤더 뒤에 빈 줄을 넣어 주세요.');
      }
      cues = blocks.filter(b=>!/^NOTE(?:\s|$)/.test(b)).map((b,i)=>{
        const lines = b.split('\n');
        if (!lines[0].includes('-->')) lines.shift();
        const times = /^(\S+)\s+-->\s+(\S+)$/.exec((lines.shift() || '').trim());
        if (!times || lines.some(t=>t.includes('-->'))) fail((i+1)+'번 구간의 시간과 빈 줄을 확인하세요.');
        return {start:clock(times[1]), end:clock(times[2]), text:lines.join('\n').trim()};
      });
    }
    if (!cues.length) fail('읽을 수 있는 자막이 없습니다.');
    cues.forEach(({start,end,text},i)=>{
      if (![start,end].every(Number.isSafeInteger) || start < 0 || start >= end)
        fail((i+1)+'번 시작과 종료 시간을 확인하세요.');
      if (!text.trim() || /<[^>\n]+>|-->|(\n[ \t]*\n)/.test(text))
        fail((i+1)+'번은 서식 없는 일반 텍스트만 지원합니다.');
      if (i && start < cues[i-1].start) fail((i+1)+'번 시작 시간이 앞 자막보다 이릅니다.');
    });
    return cues;
  }
  function format(cues, kind='srt') {
    if (!['srt','vtt'].includes(kind)) fail('srt 또는 vtt 형식을 선택하세요.');
    const v = kind === 'vtt';
    return (v ? 'WEBVTT\n\n' : '') + cues.map(({start,end,text},i)=>
      (v ? '' : (i+1)+'\n') + stamp(start,v)+' --> '+stamp(end,v)+'\n'+text
    ).join('\n\n') + '\n';
  }

  // Prefer spaces and phrase boundaries. Keep counters, auxiliaries and punctuation nearby.
  function penalty(a, b) {
    if (!b) return 0;
    if (/^[,.!?…:;。，？！%)\]}〉」”’]/u.test(b) || /[(\[{〈「“‘]$/u.test(a)) return 600;
    if (/[.!?…。？！][”’)]?$/u.test(a)) return 0;
    if (/[,，:;]$/u.test(a)) return 2;
    if (/\d$/u.test(a) && /^(?:명|개|원|년|월|일|분|초|회|시|대|시간|kg|km|%)/iu.test(b)) return 160;
    if (/^(?:수|것|것을|것이|줄|때|등|뿐|듯|중|있다|없다)(?:\s|$|[,.?!])/u.test(b)) return 90;
    if (/(?:지만|는데|니까|고|며|면|은|는|에서)$/u.test(a)) return 6;
    return 13;
  }
  function wrap(text, width) {
    const units = glyphs(line(text));
    const n = units.length;
    const cost = new Float64Array(n+1);
    const next = new Int32Array(n);
    for (let i=n-1;i>=0;i--) {
      cost[i] = Infinity;
      if (units[i]===' ') continue;
      for (let j=i+1; j<=Math.min(n,i+width);j++) {
        if (units[j-1]===' ') continue;
        const k = units[j]===' ' ? j+1 : j;
        const hard = k===j && j<n;
        const edge = penalty(units.slice(Math.max(i,j-5),j).join(''),units.slice(k,k+5).join(''));
        const slack = width-(j-i);
        const score = cost[k]+22+slack*slack*(j===n ? .15 : .32)+edge+(hard ? 240 : 0);
        if (score < cost[i]) { cost[i]=score; next[i]=k; }
      }
    }
    const result = [];
    for (let i=0;i<n;i=next[i]) result.push(units.slice(i,next[i]).join('').trim());
    return result;
  }
  // Only trust a word track when the whole segment matches. Use the next word's
  // start as the changeover so the outer interval and continuity are preserved.
  function wordCuts(c,groups) {
    if (!Array.isArray(c.words) || !c.words.length) return null;
    const clean=s=>s.replace(/\s/gu,'');
    const starts=new Map();
    let phrase='', previous=c.start;
    for (const w of c.words) {
      if (!w || typeof w.word!=='string' || !clean(w.word) ||
          !Number.isFinite(w.start) || !Number.isFinite(w.end)) return null;
      const a=Math.round(w.start*1000), b=Math.round(w.end*1000);
      if (a<previous || b<=a || b>c.end) return null;
      starts.set(phrase.length,a);
      phrase+=clean(w.word);
      previous=b;
    }
    if (phrase!==clean(c.text)) return null;
    let pos=0;
    const cuts=groups.slice(0,-1).map(g=>{pos+=clean(g).length;return starts.get(pos);});
    return cuts.every(Number.isSafeInteger) ? cuts : null;
  }
  function convert(cues, {width=18,rows=2,offset=0,rate=1,keep=false}={}) {
    if (!Number.isInteger(width) || width<4 || width>80) fail('한 줄은 4~80자로 지정하세요.');
    if (![1,2].includes(rows)) fail('줄 수는 1 또는 2입니다.');
    if (!Number.isSafeInteger(offset) || !Number.isFinite(rate) || rate<=0) fail('보정값을 확인하세요.');
    const result = [], warnings = [];
    let latest = 0, timed=0, estimated=0;
    for (const [i,c] of cues.entries()) {
      const start = Math.round(c.start*rate)+offset, end = Math.round(c.end*rate)+offset;
      if (start<0 || end<=start || !Number.isSafeInteger(end)) fail((i+1)+'번 시간 보정 범위 초과');
      if (start<latest) warnings.push((i+1)+'번 원본이 앞 자막과 겹칩니다.');
      latest = Math.max(latest,end);
      const lines = keep ? [c.text] : wrap(c.text,width);
      const groups = [];
      for (let j=0;j<lines.length;j+=rows) groups.push(lines.slice(j,j+rows).join('\n'));
      const cuts=groups.length>1 ? wordCuts(c,groups) : null;
      if (groups.length>1) {
        if(cuts) timed++;
        else {
          estimated++;
          if(c.words!==undefined) warnings.push((i+1)+'번 단어 시각이 맞지 않아 글자 수로 나눴습니다.');
        }
      }
      const weights = groups.map(g=>glyphs(g.replace(/\s/gu,'')).length);
      const total = weights.reduce((a,b)=>a+b,0);
      let cursor = start, done = 0;
      groups.forEach((g,j)=>{
        done += weights[j];
        const finish = j===groups.length-1 ? end : cuts ?
          Math.round(cuts[j]*rate)+offset : start + Math.round((end-start)*(done/total));
        if (finish<=cursor) fail((i+1)+'번 구간이 너무 짧습니다. 원문 유지를 선택하세요.');
        result.push({start:cursor,end:finish,text:g});
        cursor=finish;
      });
    }
    result.sort((a,b)=>a.start-b.start);
    result.forEach(({start,end,text},i)=>{
      if (end-start<800) warnings.push((i+1)+'번 결과의 노출 시간이 0.8초 미만입니다.');
      if (glyphs(text.replace(/\s/gu,'')).length*1000 > (end-start)*15)
        warnings.push((i+1)+'번 결과가 초당 15자를 초과합니다.');
    });
    return {cues:result,warnings,timed,estimated};
  }
  return {parse,format,convert,wrap,stamp,clock};
})();
if (typeof module !== 'undefined') module.exports = Jamak;
