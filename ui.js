'use strict';
const $ = id => document.getElementById(id);
const raw = $('raw'), sample = raw.value, video = $('video'), list = $('list');
let fileName = 'rain.srt', videoURL, input=[], output=[], selected=-1, timer, opts={};
function show(index, follow=false) {
  if (index===selected) return;
  list.children[selected]?.classList.remove('active');
  selected=index;
  const row=list.children[index];
  row?.classList.add('active');
  if (row && follow) list.scrollTop=row.offsetTop-list.firstElementChild.offsetTop;
  $('caption').textContent=output[index]?.text || '';
  $('index').textContent=index<0 ? '' : String(index+1).padStart(2,'0')+' / '+output.length;
  $('flag').disabled=index<0;
}
function sync(){
  if(video.hidden) return;
  const now=Math.round(video.currentTime*1000);
  let lo=0, hi=output.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(output[mid].start<=now) lo=mid+1;
    else hi=mid;
  }
  const i=lo-1;
  show(i>=0 && now<output[i].end ? i : -1,!video.paused);
}
function error(message){
  $('status').textContent=message;
  $('status').className='error';
  $('save').disabled=true;
  $('warnings').hidden=true;
  input=output=[];
  list.replaceChildren();
  show(-1);
}
function redraw(){
  clearTimeout(timer);
  $('width').disabled=$('rows').disabled=$('keep').checked;
  try {
    const source=Jamak.parse(raw.value);
    opts={keep:$('keep').checked,trim:$('trim').checked};
    for(const k of ['width','rows','offset','rate','minDuration']) opts[k]=$(k).value==='' ? NaN : Number($(k).value);
    if(opts.keep) {opts.width=18;opts.rows=2;}
    const result=Jamak.convert(source,opts);
    input=source;output=result.cues;
    const fragment=document.createDocumentFragment();
    output.forEach((cue,i)=>{
      const button=document.createElement('button');
      button.className='cue';
      const label=document.createElement('span'), time=document.createElement('time'), b=document.createElement('b');
      label.textContent=String(i+1).padStart(2,'0');
      time.textContent=Jamak.stamp(cue.start,true)+' → '+Jamak.stamp(cue.end,true);
      b.textContent=cue.text;
      button.append(label,time,b);
      button.onclick=()=>{
        if(!video.hidden) video.currentTime=cue.start/1000;
        show(i);
      };
      fragment.append(button);
    });
    list.replaceChildren(fragment);
    $('status').className='';
    $('status').textContent='원본 '+source.length+'개  →  결과 '+output.length+'개'+
      (result.timed ? ' · 단어 시각 적용 '+result.timed+'건' : '')+
      (result.estimated ? ' · 시간 추정 '+result.estimated+'건' : '')+
      (result.trimmed ? ' · 겹침 정리 '+result.trimmed+'건' : '')+
      (result.extended ? ' · 최소 표시 '+result.extended+'건' : '');
    const warnings=$('warnings');
    warnings.hidden=!result.warnings.length;
    warnings.querySelector('summary').textContent='확인할 항목 '+result.warnings.length+'건';
    warnings.querySelector('ul').replaceChildren(...result.warnings.map(w=>{
      const li=document.createElement('li');li.textContent=w;return li;
    }));
    $('save').disabled=false;
    show(-1);
    if(video.hidden) show(0); else sync();
  } catch(e){error(e.message);}
}
function loadText(text,name,encoding='UTF-8'){
  fileName=name;raw.value=text;
  $('name').textContent=encoding==='UTF-8' ? name : name+' · '+encoding+'로 읽음';
  redraw();
}
async function read(file){
  if(!file) return;
  try {
    const {text,encoding}=Jamak.decode(await file.arrayBuffer());
    Jamak.parse(text);
    loadText(text,file.name,encoding);
  } catch(e) {
    alert('원본을 유지했습니다. 자막 파일을 확인하세요.\n'+e.message);
  }
}
$('sample').onclick=()=>loadText(sample,'rain.srt');
$('open').onclick=()=>$('file').click();
$('file').onchange=e=>{read(e.target.files[0]);e.target.value='';};
const drop=$('drop');
drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};
drop.ondragleave=()=>drop.classList.remove('over');
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');read(e.dataTransfer.files[0]);};
for(const el of document.querySelectorAll('.input input:not([type=file]),.input select,textarea')){
  el.oninput=()=>{
    if(el===raw && !$('name').textContent.endsWith(' · 수정됨')) $('name').textContent+=' · 수정됨';
    clearTimeout(timer);$('save').disabled=true;timer=setTimeout(redraw,150);
  };
}
$('reset').onclick=()=>{
  $('keep').checked=$('trim').checked=false;
  for(const [k,v] of Object.entries({width:18,rows:2,offset:0,rate:1,minDuration:0})) $(k).value=v;
  redraw();
};
$('save').onclick=()=>{
  const kind=$('kind').value;
  const url=URL.createObjectURL(new Blob([Jamak.format(output,kind)],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url; a.download=fileName.replace(/\.[^.]+$/,'')+'.jamak.'+kind;
  a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
// Line report: show exactly what goes into the GitHub issue URL, then open it only on click.
$('flag').onclick=()=>{
  const cue=output[selected];
  if(!cue) return;
  const parts=output.filter(c=>c.source===cue.source);
  const r=Jamak.report({source:input[cue.source].text,parts:parts.map(c=>c.text),picked:parts.indexOf(cue),
    width:opts.width,rows:opts.rows,keep:opts.keep,words:input[cue.source].words!==undefined,
    version:'웹 앱 '+(document.querySelector('footer').textContent.match(/v[\d.]+/)||[''])[0]});
  $('reportFields').replaceChildren(...[{label:'제목',value:r.title},...r.fields].flatMap(f=>{
    const dt=document.createElement('dt'), dd=document.createElement('dd');
    dt.textContent=f.label;dd.textContent=f.value;return [dt,dd];
  }));
  $('reportGo').href=r.url;
  $('report').showModal();
};
$('reportClose').onclick=()=>$('report').close();
$('reportGo').onclick=()=>setTimeout(()=>$('report').close(),0);
$('attach').onclick=()=>$('videoFile').click();
function detach(){
  video.pause();video.removeAttribute('src');video.load();
  video.hidden=$('remove').hidden=true;
  if(videoURL) URL.revokeObjectURL(videoURL);
  videoURL=null;
  if(output.length) show(0);
}
$('remove').onclick=detach;
$('videoFile').onchange=e=>{
  const file=e.target.files[0];
  if(!file) return;
  detach();
  videoURL=URL.createObjectURL(file);
  video.hidden=$('remove').hidden=false;
  video.src=videoURL;
  e.target.value='';
};
video.onerror=()=>{if(videoURL){detach();alert('브라우저에서 재생할 수 없는 영상입니다.');}};
for(const event of ['loadedmetadata','timeupdate','seeked','ended']) video.addEventListener(event,sync);
redraw();
