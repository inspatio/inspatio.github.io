import * as T from './assets/research/three.module.min.js';
const $=s=>document.querySelector(s), root='assets/research/';
const tones=['#009bad','#df891b','#9756b0'];
export function createViewer(){
 const v=$('#motion'), canvas=$('#cloud'), scrub=$('#scrub'), toggle=$('#toggle');
 const scene=new T.Scene(), camera=new T.PerspectiveCamera(36,832/480,.01,8);
 scene.background=new T.Color(0xffffff);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let renderer,room,frames,active=-1,visible=false,paused=reduced,drag,yaw=0,pitch=.17,raf=0;
 const cloud=new T.Group();scene.add(cloud);
 let range,config;
 const guide=new T.Group();
 scene.add(guide);
 function makeGuide(key,data){
  const layer=new T.Group();
  function line(parent,points,color,r=.001){
   const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
   const tube=new T.TubeGeometry(curve,Math.max(4,points.length*2),r,6,false);
   parent.add(new T.Mesh(tube,new T.MeshBasicMaterial({color})));
  }
  for(const row of data.rows){
   const color=new T.Color('rgb('+row.color.join(',')+')');
   line(layer,row.xyz,color,.00135);
   line(layer,row.arrow,color,.00135);
   if(row.connector)line(layer,row.connector,0x6c7781);
  }
  let j=0;
  for(const cam of data.cams){
   const node=new T.Group();
   node.position.fromArray(cam.pos);
   const [a,b,c]=cam.rot;
   node.setRotationFromMatrix(new T.Matrix4().set(...a,0,...b,0,...c,0,0,0,0,1));
   const tone=cam.main?[0x009bad,0xe4911f,0x9b59b5,0x2d9d68][j++]:0x73838f;
   const z=cam.main?.05:.018,h=z*Math.tan(.35),w=h*1.77;
   const corners=[[-w,-h,z],[w,-h,z],[w,h,z],[-w,h,z]];
   for(let i=0;i<4;i++){
    const r=cam.main?.00135:.00048;
    line(node,[[0,0,0],corners[i]],tone,r);
    line(node,[corners[i],corners[(i+1)%4]],tone,r);
   }
   if(cam.main){
    const map=new T.TextureLoader().load(root+key+'-'+cam.frame+'.webp',()=>draw());
    map.colorSpace=T.SRGBColorSpace;
    const image=new T.Mesh(new T.PlaneGeometry(w*2,h*2),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
    image.rotation.x=Math.PI;image.position.z=z;node.add(image);
   }
   layer.add(node);
  }
  return layer;
 }
 const cache=new Map();
 function load(key){
  if(!cache.has(key))cache.set(key,Promise.all([fetch(root+key+'-view.bin').then(r=>r.arrayBuffer()),fetch(root+key+'-view.json').then(r=>r.json())]).then(([bytes,data])=>{
   const counts=new Uint32Array(bytes,0,4),view=new DataView(bytes);
   let offset=16;
   const items=Array.from(counts,(n,j)=>{
    const positions=new Float32Array(n*3);
    for(let k=0;k<n*3;k++,offset+=2)positions[k]=view.getInt16(offset,true)/12000;
    const colors=new Uint8Array(bytes,offset,n*3);offset+=n*3;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(positions,3));
    g.setAttribute('color',new T.BufferAttribute(colors,3,true));
    const m=new T.ShaderMaterial({
     uniforms:{fade:{value:j?.1:.72},radius:{value:1}},
     vertexShader:'attribute vec3 color; varying vec3 col; uniform float radius; void main(){col=color;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(radius/(-p.z),1.,7.);}',
     fragmentShader:'varying vec3 col; uniform float fade; void main(){if(length(gl_PointCoord-.5)>.5)discard;gl_FragColor=vec4(mix(col,vec3(1.),fade),1.);}'
    });
    const obj=new T.Points(g,m);
    if(j)obj.position.set((j-2)*data.settings.spacing,0,(j-2)*data.settings.depth);
    return obj;
   });
   return {items,guide:makeGuide(key,data),settings:data.settings};
  }));
  return cache.get(key);
 }
 function draw(){
  if(!renderer||!range)return;
  const y=yaw;
  camera.position.set(range*Math.sin(y)*Math.cos(pitch),.02+range*Math.sin(pitch),range*Math.cos(y)*Math.cos(pitch)-.10);
  camera.lookAt(0,.02,-.10);
  cloud.children.forEach((obj,i)=>{
   obj.material.uniforms.fade.value=i?0:.45;
   obj.material.uniforms.radius.value=canvas.height*(i?config.point_size:config.background_point_size)/(2*Math.tan(camera.fov*Math.PI/360));
  });
  renderer.render(scene,camera);
 }
 function resize(){
  if(!renderer)return;
  camera.aspect=canvas.clientWidth/canvas.clientHeight;
  camera.fov=2*Math.atan(Math.tan(.45)*Math.max(1,1.14/camera.aspect))*180/Math.PI;
  camera.updateProjectionMatrix();
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);draw();
 }
 function reset(){range=Math.hypot(.12,.28,.82);yaw=Math.atan2(.12,.82);pitch=Math.asin(.28/range);draw()}
 function sync(){
  const f=Math.min(+scrub.max,Math.floor(v.currentTime*16+.001));
  const pick=frames.reduce((a,n,i)=>Math.abs(f-n)<Math.abs(f-frames[a])?i:a,0);
  if(active!==pick){
   active=pick;
   Array.from($('#samples').children).forEach((b,i)=>b.setAttribute('aria-pressed',active===i));
  }
  if(scrub.value!=f)scrub.value=f;
  $('#counter').textContent='F'+f;

 }
 function loop(){sync();if(!v.paused&&visible)raf=requestAnimationFrame(loop)}
 function refresh(){
  const run=visible&&!paused&&!document.hidden&&!$('dialog').open&&$('#full-film').paused;
  if(run)v.play().catch(e=>{if(e.name==='NotAllowedError'){paused=true;refresh()}});else v.pause();
  toggle.title=paused?'Play':'Pause';toggle.setAttribute('aria-label',toggle.title);
  toggle.firstChild.className=paused?'play':'stop';
 }
 function seek(f){paused=true;refresh();v.currentTime=(+f+.1)/16;sync()}
 function select(key){
  room=key;active=-1;cloud.clear();
  guide.clear();delete canvas.dataset.scene;
  frames=key==='boy'?[4,36,74]:[4,52,100];
  scrub.max=key==='boy'?129:176;
  v.poster=root+key+'.jpg';v.src=root+key+'.mp4';v.load();
  $('#samples').replaceChildren(...frames.map((f,i)=>{
   const b=document.createElement('button');b.textContent='F'+f;b.style.setProperty('--tone',tones[i]);
   b.onclick=()=>seek(f);return b;
  }));
  document.querySelectorAll('[data-room]').forEach(b=>b.setAttribute('aria-pressed',key===b.dataset.room));
  reset();sync();refresh();
  if(!renderer){fallback(key);return}
  load(key).then(data=>{if(room===key){config=data.settings;guide.add(data.guide);cloud.add(...data.items);draw();sync();canvas.dataset.scene=key}}).catch(()=>fallback(key));
 }

 function fallback(key){
  if(room!==key)return;
  canvas.style.background='center / contain no-repeat url('+root+key+'-still.jpg)';
  $('#resetView').hidden=true;
 }
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,yaw,pitch];manual=true};
 canvas.onpointermove=e=>{if(!drag)return;yaw=drag[2]-(e.clientX-drag[0])*.007;pitch=Math.max(-.75,Math.min(.95,drag[3]+(e.clientY-drag[1])*.006));draw()};
 canvas.onlostpointercapture=()=>drag=null;
 canvas.onkeydown=e=>{if(!e.key.startsWith('Arrow'))return;e.preventDefault();yaw+=(e.key==='ArrowLeft'?1:e.key==='ArrowRight'?-1:0)*.1;pitch=Math.max(-.75,Math.min(.95,pitch+(e.key==='ArrowUp'?.08:e.key==='ArrowDown'?-.08:0)));draw()};
 const expand=$('#expandView'),panel=canvas.closest('.duo>div');
 function maximize(on){
  panel.classList.toggle('maximized',on);
  document.body.style.overflow=on?'hidden':'';
  expand.title=on?'Close expanded view':'Expand reconstruction';
  expand.setAttribute('aria-label',expand.title);
  expand.setAttribute('aria-expanded',on);
  resize();
  if(on)canvas.focus();else expand.focus();
 }
 expand.onclick=()=>maximize(!panel.classList.contains('maximized'));
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel.classList.contains('maximized'))maximize(false)});
 canvas.addEventListener('wheel',e=>{
  if(!panel.classList.contains('maximized')&&document.activeElement!==canvas)return;
  e.preventDefault();range=Math.min(2,Math.max(.38,range*Math.exp(e.deltaY*.001)));draw();
 },{passive:false});
 $('#resetView').onclick=reset;
 v.onplaying=()=>{cancelAnimationFrame(raf);loop()};
 v.onpause=()=>cancelAnimationFrame(raf);
 v.onseeked=sync;
 scrub.oninput=()=>seek(scrub.value);
 toggle.onclick=()=>{paused=!paused;refresh()};
 v.onclick=toggle.onclick;
 document.querySelectorAll('[data-room]').forEach(b=>b.onclick=()=>{if(room!==b.dataset.room)select(b.dataset.room)});
 new IntersectionObserver(([e])=>{
  visible=e.isIntersecting;
  if(visible&&!room){
   try{renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(2,devicePixelRatio));resize();new ResizeObserver(resize).observe(canvas)}catch{}
   select('boy');
  }else if(room)refresh();
 },{rootMargin:'120px'}).observe($('#moments'));
 new MutationObserver(()=>{if(room)refresh()}).observe($('dialog'),{attributes:true,attributeFilter:['open']});
 for(const [el,event] of [[document,'visibilitychange'],[$('#full-film'),'play'],[$('#full-film'),'pause']])el.addEventListener(event,()=>{if(room)refresh()});
}
