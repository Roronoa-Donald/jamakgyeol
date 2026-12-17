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
  // Korean caption files are often CP949 (Windows EUC-KR). WHATWG "euc-kr" is CP949.
  function decode(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const read = (label, fatal=true) => new TextDecoder(label, {fatal}).decode(b);
    if (b[0]===0xFF && b[1]===0xFE) return {text:read('utf-16le'), encoding:'UTF-16LE'};
    if (b[0]===0xFE && b[1]===0xFF) return {text:read('utf-16be'), encoding:'UTF-16BE'};
    try { return {text:read('utf-8'), encoding:'UTF-8'}; } catch {}
    let text;
    try { text = read('euc-kr'); } catch {
      fail('UTF-8, UTF-16 또는 CP949(EUC-KR) 텍스트 파일만 읽을 수 있습니다.');
    }
    if (!cp949Ready() && hasCp949Extension(b))
      fail('이 실행 환경은 CP949 확장 한글(예: 똠, 펲)을 바르게 읽지 못합니다. 브라우저 화면에서 열거나 파일을 UTF-8로 저장하세요.');
    return {text, encoding:'CP949'};
  }
  // Browsers implement the full WHATWG table. Node's ICU build decodes only KS X 1001
  // and silently mangles the 8,822 extension syllables, so detect those and refuse.
  let cp949;
  function cp949Ready() {
    if (cp949 === undefined) {
      try { cp949 = new TextDecoder('euc-kr', {fatal:true}).decode(new Uint8Array([0x8C, 0x63])) === '똠'; }
      catch { cp949 = false; }
    }
    return cp949;
  }
  function hasCp949Extension(b) {
    for (let i = 0; i < b.length; i++) {
      if (b[i] < 0x80) continue;
      const lead = b[i], trail = b[++i];
      if (lead >= 0xA1 && trail >= 0xA1) continue;
      if (lead >= 0x81 && (trail >= 0x41 && trail <= 0x5A || trail >= 0x61 && trail <= 0x7A || trail >= 0x81)) return true;
    }
    return false;
  }
  const entities = {nbsp:' ', amp:'&', lt:'<', gt:'>', quot:'"', apos:"'"};
  function unescape(s) {
    return s.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));?/gi, (all, dec, hex, name) => {
      const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : NaN;
      if (Number.isFinite(code)) return code <= 0x10FFFF ? String.fromCodePoint(code) : all;
      return entities[name.toLowerCase()] ?? all;
    });
  }
  // SAMI: each SYNC shows its text until the next SYNC. An empty paragraph (&nbsp;) clears.
  // With several caption classes, Korean (KR*) wins, otherwise the first class found.
  const SMI_TAIL = 3000;
  function smi(s) {
    const body = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<\/(?:body|sami)\s*>[\s\S]*$/i, '');
    const syncs = body.split(/<sync\b/i).slice(1).map((part, i) => {
      const close = part.indexOf('>');
      const time = /\bstart\s*=\s*["']?(\d+)/i.exec(close < 0 ? '' : part.slice(0, close));
      if (!time) fail((i+1)+'번 SYNC의 Start 값을 확인하세요.');
      const content = part.slice(close+1);
      const paras = [];
      const tag = /<p\b([^>]*)>/gi;
      let m, from = 0, kind = '';
      while ((m = tag.exec(content))) {
        if (m.index > from || paras.length) paras.push({kind, html:content.slice(from, m.index)});
        kind = (/\bclass\s*=\s*["']?([\w-]+)/i.exec(m[1]) || [,''])[1].toUpperCase();
        from = tag.lastIndex;
      }
      paras.push({kind, html:content.slice(from)});
      return {time:Number(time[1]), paras:paras.map(p => ({kind:p.kind, text:unescape(
        p.html.replace(/\s+/g, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
      ).split('\n').map(line).filter(Boolean).join('\n')}))};
    });
    if (!syncs.length) fail('SMI 파일에서 SYNC를 찾지 못했습니다.');
    const kinds = [...new Set(syncs.flatMap(x => x.paras.map(p => p.kind)))];
    const pick = kinds.find(k => /^KR/.test(k)) ?? kinds.find(Boolean) ?? '';
    const track = syncs.map(x => ({time:x.time,
      text:x.paras.filter(p => p.kind === pick || !p.kind).map(p => p.text).filter(Boolean).join('\n')}))
      .sort((a, b) => a.time - b.time);
    return track.flatMap((x, i) => {
      if (!x.text) return [];
      const next = track.slice(i+1).find(y => y.time > x.time);
      return [{start:x.time, end:next ? next.time : x.time + SMI_TAIL, text:x.text}];
    });
  }
  function parse(raw) {
    const s = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    let cues;
    if (/^</.test(s) && /<sync\b/i.test(s)) cues = smi(s);
    else if (/^[{[]/.test(s)) {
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
  const escape = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  // UTF-8 with BOM so Windows players do not fall back to CP949. A blank SYNC closes a
  // cue whenever there is a gap; an overlapping cue is cut where the next one starts.
  function formatSmi(cues) {
    const rows = [];
    cues.forEach(({start,end,text},i) => {
      rows.push('<SYNC Start='+start+'><P Class=KRCC>'+text.split('\n').map(escape).join('<br>'));
      if (!cues[i+1] || cues[i+1].start > end) rows.push('<SYNC Start='+end+'><P Class=KRCC>&nbsp;');
    });
    return '﻿<SAMI>\n<HEAD>\n<TITLE>Jamakgyeol</TITLE>\n<STYLE TYPE="text/css">\n<!--\n' +
      'P { margin:2pt 8pt; text-align:center; font-family:sans-serif; color:white; }\n' +
      '.KRCC { Name:Korean; lang:ko-KR; SAMIType:CC; }\n-->\n</STYLE>\n</HEAD>\n<BODY>\n' +
      rows.join('\n') + '\n</BODY>\n</SAMI>\n';
  }
  function format(cues, kind='srt') {
    if (kind === 'smi') return formatSmi(cues);
    if (!['srt','vtt'].includes(kind)) fail('srt, vtt, smi 중에서 형식을 선택하세요.');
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
  function convert(cues, {width=18,rows=2,offset=0,rate=1,keep=false,trim=false}={}) {
    if (!Number.isInteger(width) || width<4 || width>80) fail('한 줄은 4~80자로 지정하세요.');
    if (![1,2].includes(rows)) fail('줄 수는 1 또는 2입니다.');
    if (!Number.isSafeInteger(offset) || !Number.isFinite(rate) || rate<=0) fail('보정값을 확인하세요.');
    const result = [], warnings = [];
    let latest = 0, timed=0, estimated=0;
    for (const [i,c] of cues.entries()) {
      const start = Math.round(c.start*rate)+offset, end = Math.round(c.end*rate)+offset;
      if (start<0 || end<=start || !Number.isSafeInteger(end)) fail((i+1)+'번 시간 보정 범위 초과');
      if (start<latest && !trim) warnings.push((i+1)+'번 원본이 앞 자막과 겹칩니다.');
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
    // Optional cleanup: end each cue where the next one begins, so only one is on screen.
    let trimmed=0;
    if (trim) result.forEach((c,i)=>{
      const next=result[i+1];
      if (!next || c.end<=next.start) return;
      if (next.start>c.start) { c.end=next.start; trimmed++; }
      else warnings.push((i+1)+'번 결과가 다음 자막과 같은 시각에 시작해 겹침을 정리하지 못했습니다.');
    });
    result.forEach(({start,end,text},i)=>{
      if (end-start<800) warnings.push((i+1)+'번 결과의 노출 시간이 0.8초 미만입니다.');
      if (glyphs(text.replace(/\s/gu,'')).length*1000 > (end-start)*15)
        warnings.push((i+1)+'번 결과가 초당 15자를 초과합니다.');
    });
    return {cues:result,warnings,timed,estimated,trimmed};
  }
  return {decode,parse,format,convert,wrap,stamp,clock};
})();
if (typeof module !== 'undefined') module.exports = Jamak;
