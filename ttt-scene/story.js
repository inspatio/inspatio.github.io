'use strict';
const $=(s,root=document)=>root.querySelector(s);
const all=(s,root=document)=>Array.from(root.querySelectorAll(s));
const film=$('#full-film');
const base='assets/story/';
const still=(src,alt)=>'<img tabindex="0" role="button" src="'+base+src+'.jpg" alt="'+alt+'">';
const clip=(src,alt)=>'<video muted playsinline preload="none" poster="'+base+src+'.jpg" data-clip="'+src+'" aria-label="'+alt+'"></video>';
const dialog=document.createElement('dialog');
dialog.innerHTML='<button aria-label="Close">×</button><img alt="">';document.body.append(dialog);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const sessions=[];
function gatherVisits(grid,group){
 // The video is row-major on both screens; mobile comparisons fill by column.
 const cells=all('figure',grid);
 const boxes=cells.map(el=>el.getBoundingClientRect());
 for(const row of [0,1]){
  const scene=2*(group-1)+row, target=row*3+2;
  const from=boxes[narrow.matches?(scene%2)*3+Math.floor(scene/2):scene],to=boxes[target];
  cells[target].style.setProperty('--from',`translate(${from.left-to.left}px,${from.top-to.top}px)`);
 }
 grid.classList.add('gather-visits');
}
function gatherViews(panel,key,flow,visitor){
 const stills=$('.shared-stills',panel);
 const images=all('img',stills);
 // Reconstruct the common pose even when the viewer jumps straight to the comparison.
 const outgoing=document.createElement('div');
 outgoing.className='share-outgoing';outgoing.setAttribute('aria-hidden','true');
 outgoing.innerHTML=flow+'<div class="grid three">'+['A','B','C'].map(v=>visitor(v,'')).join('')+'</div>';
 outgoing.style.setProperty('--render',`url("${base}${key}-common-render.jpg")`);
 panel.prepend(outgoing);
 const stacks=all('.stack',outgoing).map(el=>el.getBoundingClientRect());
 const targets=all('.four img',stills);
 const ends=targets.map(el=>el.getBoundingClientRect());
 targets.forEach((el,i)=>{
  const from=stacks[Math.max(0,i-1)],to=ends[i];
  const dx=from.left-to.left,dy=from.top+(i?0:from.height/2)-to.top;
  el.style.setProperty('--from',`translate(${dx}px,${dy}px) scale(${from.width/to.width},${from.height/2/to.height})`);
 });
 stills.classList.add('gather');
 outgoing.addEventListener('animationend',e=>{if(e.target===outgoing)outgoing.remove()});
}
function renderSharing(panel,key,step){
 const users=['A','B','C'];
 const visitor=(v,content)=>'<div class="visitor"><b>'+v+' · Explore</b><div class="stack">'+content+'<span>Render</span></div></div>';
 const flow='<div class="flow"><i></i><strong>Shared Scene Memory</strong><i></i></div>';
 if(step===0){
  for(const id of ['common-render',...users.flatMap(v=>['common-'+v,'path-'+v])]){
   const img=new Image();img.src=base+key+'-'+id+'.jpg';
  }
 }
 if(step===2){
  panel.innerHTML='<div class="shared-stills"><h3>Different paths</h3><div class="grid three">'+users.map(v=>'<div><b>'+v+'</b>'+still(key+'-path-'+v,'Path '+v)+'</div>').join('')+'</div><h3>Shared view</h3><div class="grid four">'+['Render',...users].map(v=>'<div><b>'+v+'</b>'+still(key+'-common-'+(v==='Render'?'render':v),'Shared view: '+v)+'</div>').join('')+'</div></div>';
  if(!reduced)gatherViews(panel,key,flow,visitor);
  return [];
 }
 if(step===0){
  panel.innerHTML=flow+'<div class="grid three">'+visitor('A',clip(key+'A','A explores above the render'))+'</div>';
  return all('video',panel);
 }
 // Keep the same video element and its final frame during the handoff.
 const a=$('.visitor:first-child video',panel);
 if(!a||!a.ended){
  const frozen=still(key+'-common-A','A at the shared view')+still(key+'-common-render','Shared view render');
  panel.innerHTML=flow+'<div class="grid three">'+visitor('A',frozen)+'</div>';
 }
 const row=$('.grid.three',panel);
 for(const extra of all('.visitor:not(:first-child)',row))extra.remove();
 for(const v of ['B','C'])row.insertAdjacentHTML('beforeend',visitor(v,clip(key+v,v+' explores above the render')));
 return all('.visitor:not(:first-child) video',row);
}
const packs=new Map();
function thumbnails(key){
 if(!packs.has(key)){
  const path=base+'revisit/'+key;
  const pending=fetch(path+'.bin').then(async response=>{
   if(!response.ok)throw Error(response.status);
   const blob=await response.blob(),sizes=revisitData[key].sizes;
   if(blob.size!==Object.values(sizes).reduce((a,b)=>a+b,0))throw Error('Incomplete image pack');
   let offset=0;
   const urls={};
   for(const [id,size] of Object.entries(sizes)){
    urls[id]=URL.createObjectURL(blob.slice(offset,offset+size,'image/jpeg'));
    offset+=size;
   }
   return id=>urls[id];
  }).catch(()=>id=>path+'/'+id+'.jpg');
  packs.set(key,pending);
 }
 return packs.get(key);
}
async function syncRetrieval(panel,key,step){
 const {blocks,hold,overview}=revisitData[key];
 const bank=all('.bank img',panel), context=all('.context .four img',panel).slice(1);
 const video=$('video',panel);
 if(video)video.dataset.loading='true';
 const pack=thumbnails(key);
 const src=step===0?null:await pack;
 if(!bank[0].isConnected)return;
 const paths=i=>[...blocks[i].slots.map(s=>'k'+s),'r'+i,'a'+i,'b'+i].map(src);
 let current=-1,prepared;
 function prepare(i){
  const images=paths(i).map(url=>{
   const img=new Image();img.src=url;img.tabIndex=0;img.setAttribute('role','button');return img;
  });
  const ready=Promise.allSettled(images.map(img=>img.decode()));
  return {i,images,ready};
 }
 function show(i){
  if(i===current)return;
  current=i;
  const {slots,edited}=blocks[i];
  if(step!==0){
   const batch=prepared?.i===i?prepared:prepare(i);
   [...bank,...context].forEach((old,j)=>{
    const img=batch.images[j];img.alt=old.alt;old.replaceWith(img);
    if(j<5)bank[j]=img;else context[j-5]=img;
   });
   prepared=step===1&&i+1<blocks.length?prepare(i+1):null;
  }
  bank.forEach((img,j)=>{
   const changed=edited.includes(slots[j]);
   img.classList.toggle('injected',changed);
   img.alt=(changed?'Edited view ':'Retrieved view ')+(j+1);
  });
 }
 show(step===0?overview:step===2?hold:0);
 if(step!==1)return;
 await Promise.allSettled(all('.context img',panel).map(img=>img.decode()));
 if(!video.isConnected)return;
 delete video.dataset.loading;
 refreshAll();
 // Each retrieval block produces 12 frames at 16 fps, irrespective of playback speed.
 const update=t=>show(Math.min(blocks.length-1,Math.floor(t*16/12)));
 video.onseeked=()=>update(video.currentTime);
 if(video.requestVideoFrameCallback){
  function tick(_,frame){
   if(!video.isConnected)return;
   update(frame.mediaTime);
   video.requestVideoFrameCallback(tick);
  }
  video.requestVideoFrameCallback(tick);
 }else video.ontimeupdate=()=>update(video.currentTime);
}
function renderEdit(panel,key,step){
 const img=(id,alt)=>still(key+'-'+id,alt);
 const thumb=label=>'<img alt="'+label+'">';
 const bank='<div class="history"><b>Edited memory (PastAug)</b><div class="bank">'+[0,1,2,3,4].map(i=>step===0?img(i,'Retrieved view '+(i+1)):thumb('Retrieved view')).join('')+'</div></div>';
 const original='<div><b>Original memory</b>'+img('before','Original memory')+'</div>';
 const edited='<div class="edited"><b>Edited memory</b>'+img('after','Edited memory')+'</div>';
 const render='<div class="muted"><b>Render</b>'+img('render','Render')+'</div>';
 if(step===0){
  panel.innerHTML='<div class="memory">'+original+edited+render+'</div>'+bank;
 }else{
  const context=['Ref','Render','Last: original','Last: edited'].map((label,i)=>'<div><b>'+label+'</b>'+(i?thumb(label):img('ref',label))+'</div>').join('');
  panel.innerHTML='<div class="context">'+bank+'<div class="grid four">'+context+'</div></div><div class="grid two"><b>Generated with original memory</b><b>Generated with edited memory</b></div><div class="pair-wrap">'+(step===1?clip(key,'Original and edited revisits, synchronized'):img('still','Matched revisit comparison').replace('<img ','<img class="pair" '))+'</div>';
 }
 syncRetrieval(panel,key,step);
 return all('video',panel);
}
function story(root){
 const stage=$('.stage',root),steps=all('[data-step]',root),tabs=all('[data-case]',root),pause=$('.pause',root);
 let key=tabs[0]?.dataset.case,step=0,paused=reduced,visible=false,active=[],left=0,stamp=0,timeout;
 let handoff=false,openingTransition;
 function playing(){return visible&&!paused&&!document.hidden&&film.paused&&!dialog.open}
 function refresh(){
  clearTimeout(timeout);
  if(stamp){left-=performance.now()-stamp;stamp=0}
  const run=playing();
  root.dataset.running=String(run);
  for(const v of active){
   if(!run||handoff||v.dataset.loading){v.pause();continue}
   if(!v.src)v.src=base+v.dataset.clip+'.mp4';
   if(!v.ended)v.play().catch(e=>{if(e.name==='NotAllowedError'){paused=true;refresh()}});
  }
  if(run&&(handoff||!active.length)){
   stamp=performance.now();
   timeout=setTimeout(()=>{
    if(!handoff){next();return}
    handoff=false;stamp=0;refresh();
   },Math.max(0,left));
  }
  pause.textContent=paused?'▶':'Ⅱ';pause.title=paused?'Play':'Pause';pause.setAttribute('aria-label',pause.title);
 }
 function next(){go((step+1)%steps.length)}
 function go(i,manual=false){
  const previous=stage.children[step];
  if(openingTransition)openingTransition();
  handoff=root.id==='share'&&i===1&&!reduced;
  if(root.id==='personalize'){
   const cursor=$('.cursor',root);
   cursor.replaceWith(cursor.cloneNode());
  }
  active.forEach(v=>{v.onended=null;v.ontimeupdate=null;v.pause()});
  step=i;root.dataset.phase=i;steps.forEach((el,j)=>el.setAttribute('aria-pressed',String(j===i)));
  if(root.id==='share')active=renderSharing(stage,key,i);
  else if(root.id==='personalize')active=renderEdit(stage,key,i);
  else{
   const current=stage.children[i];
   for(const el of stage.children)el.hidden=el!==current;
   active=current.matches('video')?[current]:[];
   if(root.id==='intro'&&i>0&&previous!==current&&!reduced){
    previous.hidden=false;previous.inert=true;
    const fromScenes=previous.matches('video');
    if(fromScenes)gatherVisits(current,i);
    previous.classList.add(fromScenes?'fade-scenes':'fade-visits');
    const finish=()=>{
     previous.hidden=true;previous.inert=false;
     previous.classList.remove('fade-scenes','fade-visits');
     current.classList.remove('gather-visits');
     openingTransition=null;
    };
    openingTransition=finish;
    const animations=stage.getAnimations({subtree:true});
    Promise.allSettled(animations.map(a=>a.finished)).then(()=>{
     if(openingTransition!==finish)return;
     finish();
     if(manual){paused=true;refresh()}
    });
   }
  }
  left=handoff?1400:root.id==='personalize'?[5000,0,3800][i]:root.id==='explore'?6400:root.id==='share'&&!reduced?5500:4500;stamp=0;
  if(openingTransition)left+=previous.matches('video')?1000:300;
  for(const v of active){
   v.style.background='center / contain no-repeat url("'+v.poster+'")';
   if(v.readyState)v.currentTime=0;
   v.playbackRate=root.id==='share'?1.55:root.id==='personalize'?(key==='sofa'?.52:key==='vent'?1.4:1):1;
   v.onended=()=>{if(active.every(x=>x.ended))next()};
  }
  if(active.length===2){const [a,b]=active;a.ontimeupdate=()=>{if(!a.paused&&!b.paused&&b.readyState>=2&&Math.abs(a.currentTime-b.currentTime)>.14)b.currentTime=a.currentTime}}
  all('img',stage).forEach(img=>{img.tabIndex=0;img.setAttribute('role','button')});refresh();
 }
 steps.forEach((b,i)=>b.onclick=()=>{
  paused=false;go(i,true);
  if(openingTransition)return;
  if(root.id==='share'&&i===2&&!reduced){
   $('.gather .three',stage).addEventListener('animationend',()=>{paused=true;refresh()},{once:true});
   return;
  }
  if(!active.length&&!(root.id==='personalize'&&i===0)){paused=true;refresh()}
 });
 pause.onclick=()=>{paused=!paused;refresh()};$('.replay',root).onclick=()=>{paused=false;go(0)};
 tabs.forEach((b,i)=>{
  b.onclick=()=>{key=b.dataset.case;tabs.forEach(t=>{t.tabIndex=t===b?0:-1;t.setAttribute('aria-selected',String(t===b))});stage.setAttribute('aria-labelledby',b.id);stage.replaceChildren();paused=reduced;go(0)};
  b.onkeydown=e=>{const n=tabs.length,at={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[e.key];if(at!==undefined){e.preventDefault();tabs[at].focus();tabs[at].click()}};
 });
 const io=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting&&entry.intersectionRatio>=.15;refresh()},{threshold:[0,.15]});io.observe(stage);
 go(0);sessions.push(refresh);
}
const gallery=$('.gallery');
const narrow=matchMedia('(max-width:720px)');
function sizeGallery(){
 const name=narrow.matches?'gallery-mobile':'gallery';
 if(name===gallery.dataset.clip)return;
 const resume=!gallery.paused;
 gallery.dataset.clip=name;
 gallery.poster=base+name+'.jpg';
 gallery.style.background='center / contain no-repeat url("'+gallery.poster+'")';
 if(gallery.src){gallery.src=base+name+'.mp4';if(resume)refreshAll()}
}
sizeGallery();
narrow.addEventListener('change',sizeGallery);
all('.story').forEach(story);
function refreshAll(){sessions.forEach(fn=>fn())}
document.addEventListener('visibilitychange',refreshAll);
document.addEventListener('click',e=>{const img=e.target.closest('.stage img');if(!img)return;const full=$('img',dialog);full.src=img.src;full.alt=img.alt;dialog.showModal();refreshAll()});
document.addEventListener('keydown',e=>{if(e.target.matches('.stage img')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}});
dialog.onclick=()=>dialog.close();dialog.onclose=refreshAll;
function playFilm(at){
 $('#film-player').classList.add('started');if(!film.src)film.src=film.dataset.src;
 film.currentTime=at;film.play().catch(()=>{});
}
$('#film-start').onclick=()=>playFilm(0);
const chapters=all('[data-chapter]');chapters.forEach(b=>b.onclick=()=>playFilm(+b.dataset.chapter));
film.onplay=film.onpause=refreshAll;film.ontimeupdate=()=>chapters.forEach((b,i)=>b.classList.toggle('active',film.currentTime>=+b.dataset.chapter&&(!chapters[i+1]||film.currentTime<+chapters[i+1].dataset.chapter)));
