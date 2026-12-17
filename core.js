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

  // Line breaking without a morphological analyser: a cost for every gap between two
  // words. a is the text before the gap, b the text after it. Lower is a better break.
  const UNIT = /^(?:명|개|원|년|월|일|분|초|회|시|대|시간|배|살|번|장|권|층|호|가지|주|억|만|천|백|조|퍼센트|kg|km|cm|mm|m|g|GB|MB|%)/iu;
  // Determiners, native numerals and short adverbs that belong to the next word.
  const MODIFIER = /(?:^|\s)(?:새|각|두|세|네|한|몇|이|그|저|첫|모든|어느|무슨|매|총|약|단|딱|및|안|못|잘|더|꼭|좀|제|저희|이런|그런|저런|어떤|여러|온갖|맨|다섯|여섯|일곱|여덟|아홉|열|열한|열두|스무|무려|최대|최소)$/u;
  // A dependent noun (수, 것, 때, 데 …) with an optional particle cannot open a line.
  const DEPENDENT = /^(?:수|것|거|게|걸|건|겁니다|데|때|줄|적|리|뿐|듯|척|채|만큼|대로|뻔|지|중|등|때문)(?:들)?(?:이|가|은|는|을|를|도|만|에|에서|에는|엔|으로|로|이다|입니다|이에요|예요|이죠|죠|라고|라고는|이라고|부터|까지|이나|밖에|처럼|요)?(?:\s|$|[,.?!…])/u;
  const ADNOMINAL = /(?:있는|없는|하는|되는|않는|같은|싶은|라는|다는|이라는|던)$/u;
  const TOPIC_LIKE = '은는만엔선란간원분천년번전반문산편관신인본';
  const syllable = ch => { const c = ch.charCodeAt(0) - 0xAC00; return c >= 0 && c < 11172 ? c : -1; };
  // An auxiliary verb stays with the verb it follows: 볶아 줍니다, 알려 드릴게요,
  // 정리해 보겠습니다, 알고 있는, 무리하지 않는, 해야 합니다, 하려고 합니다, 될 것 같아요.
  function auxiliary(word, b) {
    const last = word.slice(-1);
    if (/[아어여해워줘봐려겨셔쳐켜펴혀져러써꺼떠돼놔둬춰]$/u.test(word) && (word.length > 1 || /[해써봐]/u.test(last)) &&
        /^(?:주|줘|줍|줄|준|줬|드리|드릴|드립|드렸|드려|드린|보|봐|봅|볼|본|봤|놓|놔|둬|두|버리|버려|버렸|버린|버릴|있|계시|계세|싶)/u.test(b)) return true;
    if (/고$/u.test(word) && /^(?:있|계시|계세|싶)/u.test(b)) return true;
    if (word.length > 1 && /지$/u.test(word) && /^(?:않|못하|못해|못했|못합|마세|말|마)/u.test(b)) return true;
    if (word.length > 1 && /게$/u.test(word) && /^(?:되|됐|돼|됩|될)/u.test(b)) return true;
    if (/(?:야|려고)$/u.test(word) && word.length > 1 && /^(?:하|했|합|할|해|돼|됩|되)/u.test(b)) return true;
    if (/(?:^|\s)(?:것|거|듯|척|모양|편)$/u.test(word) && /^같/u.test(b)) return true;
    if (/만$/u.test(word) && /^(?:해도|하면|하더라도)/u.test(b)) return true;
    return false;
  }
  function adnominal(word) {
    if (ADNOMINAL.test(word)) return true;
    const last = word.slice(-1), c = syllable(last);
    return Array.from(word).length > 1 && c >= 0 && c % 28 === 4 && !TOPIC_LIKE.includes(last);
  }
  function penalty(a, b) {
    if (!b) return 0;
    if (/^[,.!?…:;。，？！%)\]}〉」”’]/u.test(b) || /[(\[{〈「“‘]$/u.test(a)) return 600;
    if (/[.!?…。？！][”’)]?$/u.test(a)) return 0;
    if (/[,，:;]$/u.test(a)) return 2;
    if (/\d[\d,.]*(?:조|억|만|천|백)?$/u.test(a) && (/^\d/u.test(b) || UNIT.test(b))) return 160;
    const word = a.split(' ').pop();
    if (/(?:^|\s)(?:수|줄|적|리)(?:가|도|는|밖에)?$/u.test(a) && /^(?:있|없|않|모르)/u.test(b)) return 120;
    // After an adnominal ending (ㄴ or ㄹ) a dependent noun is part of the same phrase.
    if (DEPENDENT.test(b)) return [4, 8].includes(syllable(word.slice(-1)) % 28) ? 150 : 90;
    if (auxiliary(word, b)) return 90;
    // A quotation (…다고, …라고) belongs with the verb that reports it.
    if (/(?:다고|라고|냐고|자고)$/u.test(word) && /^(?:밝|말|전|했|합|하|생각|주장|설명|강조|덧붙|물|답|알려)/u.test(b)) return 60;
    if (MODIFIER.test(a)) return 60;
    if (adnominal(word)) return 25;
    if (/(?:지만|는데|니까|고|며|면|서|은|는|에서|으로|에게|한테|부터|까지|처럼)$/u.test(a)) return 6;
    return 13;
  }
  // Lay text out in screens of up to `rows` lines. A screen break costs more than a line
  // break, so a screen tends to end where a sentence or clause does.
  const LINE = 22, SCREEN = 30;
  function layout(text, width, rows=1) {
    const units = glyphs(line(text));
    const n = units.length;
    const ink = new Int32Array(n+1);
    units.forEach((u,i) => { ink[i+1] = ink[i] + (u===' ' ? 0 : 1); });
    const edge = new Float64Array(n+1);
    for (let j=1; j<n; j++) if (units[j-1]!==' ') {
      const k = units[j]===' ' ? j+1 : j;
      edge[j] = penalty(units.slice(Math.max(0,j-8),j).join(''), units.slice(k,k+8).join('')) + (k===j ? 240 : 0);
    }
    const memo = [];
    const lines = i => {
      if (memo[i]) return memo[i];
      const out = memo[i] = [];
      for (let j=i+1; j<=Math.min(n,i+width); j++) {
        if (units[j-1]===' ') continue;
        const slack = width-(j-i);
        out.push({j, k:units[j]===' ' ? j+1 : j, cost:LINE+slack*slack*(j===n ? .15 : .32)});
      }
      return out;
    };
    const cost = new Float64Array(n+1).fill(Infinity), plan = new Array(n+1);
    cost[n] = 0;
    // Screens with very little text flash by: each glyph short of the floor costs more.
    const floor = Math.min(8, Math.floor(width*rows/3));
    const close = (i, k, base, shape) => {
      const short = Math.max(0, floor-(ink[k]-ink[i]));
      const score = base + short*short*8 + (k===n ? 0 : cost[k] + SCREEN + edge[k-(units[k-1]===' ' ? 1 : 0)]*3);
      if (score < cost[i]) { cost[i] = score; plan[i] = shape; }
    };
    for (let i=n-1; i>=0; i--) {
      if (units[i]===' ') continue;
      for (const first of lines(i)) {
        close(i, first.k, first.cost, [[i, first.j]]);
        if (rows < 2 || first.k >= n) continue;
        for (const second of lines(first.k))
          close(i, second.k, first.cost + edge[first.j] + second.cost, [[i, first.j], [first.k, second.j]]);
      }
    }
    const screens = [];
    for (let i=0; i<n; i=plan[i].at(-1)[1] + (units[plan[i].at(-1)[1]]===' ' ? 1 : 0))
      screens.push(plan[i].map(([a,b]) => units.slice(a,b).join('')));
    return screens;
  }
  const wrap = (text, width, rows=1) => layout(text, width, rows).flat();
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
      const groups = keep ? [c.text] : layout(c.text,width,rows).map(s=>s.join('\n'));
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
