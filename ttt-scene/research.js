const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)];
const root='assets/research/';
const compare=[['TTT-Scene','Alaya-EVOKE (Turbo)','LingBot-World','Lyra 2.0','Matrix-Game 3.5','Spatia'],['TTT-Scene','DreamX-World','HY-WorldPlay','Infinite-World','EchoWM','SANA-WM (streaming)']];
let path=0,more=false;
function matrix(el,names,order,prefix,third){
 const heads=['First visit','Revisit',third];
 el.innerHTML='<div class="result labels"><span></span>'+heads.map(v=>'<span>'+v+'</span>').join('')+'</div>'+order.map(i=>'<div class="result '+(i?'':'ours')+'"><b>'+names[i]+'</b>'+heads.map((h,j)=>'<img tabindex="0" role="button" loading="lazy" src="'+root+prefix+i+'-'+j+'.webp" alt="'+names[i]+': '+h+'">').join('')+'</div>').join('');
 el.querySelectorAll('img').forEach(im=>{
  im.onclick=()=>{const d=$('dialog');d.querySelector('img').src=im.src;d.querySelector('img').alt=im.alt;d.showModal()};
  im.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();im.click()}};
 });
}
function results(){
 const rows=path?[0,1,2,4,3,5]:[0,5,3,4,1,2];
 matrix($('#results'),compare[path],rows.slice(0,more?6:4),'c'+path+'-','Point cloud');
 $('#more').setAttribute('aria-expanded',more);
 $('#more').textContent=more?'Show fewer methods':'Show all methods';
}
function press(sel,selected){all(sel).forEach(b=>b.setAttribute('aria-pressed',b===selected))}
all('[data-path]').forEach(b=>b.onclick=()=>{press('[data-path]',b);path=+b.dataset.path;results()});
$('#more').onclick=()=>{more=!more;results()};
results();

import {createViewer} from './viewer.js';
if(document.readyState==='complete')createViewer();
else window.addEventListener('DOMContentLoaded',createViewer,{once:true});
