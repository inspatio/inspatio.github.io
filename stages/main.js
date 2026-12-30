const $ = id => document.getElementById(id);

const moreWorks = document.querySelector('.more-works-container');
document.addEventListener('click', event => {
  if (!moreWorks.contains(event.target)) moreWorks.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && moreWorks.open) {
    moreWorks.open = false;
    moreWorks.querySelector('summary').focus();
  }
});

// The compressed scene sizes are embedded so browsing never probes the scene files.
const sizes = {
 "bear": [31060240,35968332],
 "bus": [19494282,0],
 "camel": [35809418,44828044],
 "castle": [4340686,0],
 "crab": [9037146,0],
 "dance": [59562126,38964388],
 "doorstep": [2614830,0],
 "duck": [2831600,0],
 "elephant": [2364124,0],
 "horse": [39702838,24182388],
 "kitchen": [79666482,37847646],
 "kittens": [3998420,0],
 "lounge": [13515400,0],
 "office": [16687586,0],
 "room": [4385662,0],
 "shoes": [4549806,0],
 "teddy": [31128562,0]
};
const groups = {
  single: [
    ['kittens','Kittens',1], ['shoes','Running shoes',1], ['duck','Headphones',1],
    ['doorstep','Doorstep',1], ['elephant','Illustration',1], ['castle','Castle',1], ['room','Sunlit room',1]
  ],
  multi: [['teddy','Teddy bear',8], ['lounge','Living room',3], ['crab','Plush crab',4], ['office','Office',4], ['bus','City bus',5]],
  video: [['horse','Show jumping'], ['bear','Brown bear'], ['dance','Breakdance'], ['camel','Camel']],
  sync: [['kitchen','Cooking spinach']]
};
const modes = {
  single: 'Single image', multi: 'Multi-view images', video: 'Monocular video', sync: 'Synchronized multi-view videos'
};
const dialog = $('explorer');
const lightbox = $('lightbox');
let group, current, controller, viewer;
let total = 0, index = 0, animation = 0, playing = false;
const asset = (id, file, version = 2) => 'assets/figures/' + id + '/' + file + '?v=' + version;
function changeIcon(id, icon, label) {
  $(id).querySelector('use').setAttribute('href', 'assets/icons/symbols.svg#' + icon);
  $(id).setAttribute('aria-label', label);
  $(id).title = label;
}

const sessions = new Map();
const mb = bytes => (bytes / 1e6).toFixed(1) + ' MB';
let state, metadata, ready, extra, previewVideo;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const inputDialog = $('input-dialog');
const selected = () => groups[group][current];

function prepareInputs([id,name,count]) {
  const inputs = $('inputs');
  inputs.replaceChildren();
  $('input-label').textContent = count ? (count === 1 ? 'Input image' : count + ' input views') :
    (id === 'kitchen' ? '3 input videos' : 'Input video');
  inputs.className = count > 1 ? 'multiple' : '';
  inputs.style.setProperty('--rows', Math.ceil(count/2) || 1);
  previewVideo?.pause();
  previewVideo = null;
  if (count) {
    for (let i = 0; i < count; i++) {
      const img = new Image();
      img.src = asset(id,'input-' + i + '.webp');
      img.alt = name + ', input ' + (i + 1);
      img.onclick = () => expandInput(img);
      inputs.append(img);
    }
  } else {
    const video = document.createElement('video');
    video.muted = video.loop = video.playsInline = true;
    video.controls = false;
    video.poster = asset(id, 'poster.webp');
    const stacked = id === 'kitchen' && matchMedia('(max-width:680px) and (orientation:portrait)').matches;
    video.src = asset(id, stacked ? 'row.mp4' : 'input.mp4');
    video.onclick = () => { if (!inputDialog.open) expandInput(); };
    video.onloadedmetadata = syncVideo;
    video.setAttribute('aria-label',name + ' input');
    inputs.append(video);
    previewVideo = video;
    if (!reducedMotion.matches) video.play().catch(() => {});
  }
}

function expandInput(image) {
  const area = inputDialog.querySelector('div');
  area.replaceChildren();
  if (!image && previewVideo) {
    previewVideo.controls = true;
    area.append(previewVideo);
    previewVideo.play().catch(() => {});
  } else {
    const images = image ? [image] : [...$('inputs').children];
    const columns = images.length <= 3 ? images.length : Math.ceil(images.length / 2);
    area.style.setProperty('--columns',columns);
    for (const item of images) area.append(item.cloneNode());
  }
  inputDialog.showModal();
}
$('expand-input').onclick = () => expandInput();
inputDialog.onclick = e => { if (e.target.tagName !== 'VIDEO') inputDialog.close(); };
inputDialog.onclose = () => {
  if (previewVideo && inputDialog.contains(previewVideo)) {
    $('inputs').append(previewVideo);
    previewVideo.controls = false;
    if (ready) syncVideo();
    else if (!reducedMotion.matches) previewVideo.play().catch(() => {});
  }
};

function syncVideo() {
  if (!previewVideo || inputDialog.open || !ready) return;
  const video = previewVideo;
  const duration = video.duration;
  if (duration && isFinite(duration)) {
    const sourceFrames = (metadata.frameCount - 1) / metadata.factor + 1;
    const target = state.frame / metadata.factor / sourceFrames * duration;
    if (!playing || Math.abs(target - video.currentTime) > .14) video.currentTime = target;
    video.playbackRate = duration / (total * interval() / 1000);
  }
  if (playing && video.paused) video.play().catch(() => {});
  if (!playing) video.pause();
}

function useExtra() { return extra && state.interpolated; }
function interval() { return 1000 / (metadata.frameCount > 30 ? 8 : 4) / (useExtra() ? metadata.factor : 1); }
function showFrame(i, remember = true) {
  if (!total) return;
  index = i;
  const frame = useExtra() ? i : i * metadata.factor;
  if (remember) state.frame = frame;
  viewer.frame(frame);
  $('seek').value = index;
  $('counter').textContent = (index+1) + ' / ' + total;
  syncVideo();
}
function pause() {
  cancelAnimationFrame(animation);
  changeIcon('play','play','Play');
  playing = false;
  if (ready) previewVideo?.pause();
}
function play() {
  if (total < 2 || playing || !ready) return;
  playing = true;
  changeIcon('play','pause','Pause');
  syncVideo();
  let last = performance.now();
  function step(now) {
    if (!playing) return;
    const delay = interval();
    const advance = Math.floor((now-last)/delay);
    if (advance >= 1) {
      showFrame((index+advance)%total);
      last += delay * advance;
    }
    animation = requestAnimationFrame(step);
  }
  animation = requestAnimationFrame(step);
}
$('play').onclick = () => {
  state.autoplay = !playing;
  playing ? pause() : play();
};
$('seek').oninput = e => { state.autoplay = false; pause(); showFrame(Number(e.target.value)); };
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pause();
    previewVideo?.pause();
  } else if (dialog.open && ready && state.autoplay) play();
});

function depthThreshold(value) {
  const midpoint = .07, base = .5 / midpoint - 1;
  return midpoint * Math.expm1(2 * value * Math.log(base)) / (base - 1);
}
function updateSettings() {
  const threshold = depthThreshold(state.slider);
  $('depth-value').textContent = threshold.toFixed(3);
  $('depth-threshold').setAttribute('aria-valuetext',threshold.toFixed(3));
  $('depth-threshold').disabled = !state.depth;
  $('depth-value').hidden = !state.depth;
  viewer.settings({...state,threshold});
}
function updateTimeline() {
  if (!metadata.frameCount) return;
  total = useExtra() ? metadata.frameCount : (metadata.frameCount - 1) / metadata.factor + 1;
  $('seek').max = total - 1;
  // A cached in-between frame may still be decoding when the base layer appears.
  const restoring = state.requestedExtra && state.interpolated && !extra;
  showFrame(useExtra() ? state.frame : Math.round(state.frame / metadata.factor), !restoring);
}
for (const [id,key] of [['show-static','background'],['show-dynamic','motion'],['show-interpolated','interpolated'],['depth-enabled','depth']]) {
  $(id).onchange = () => {
    state[key] = $(id).checked;
    updateSettings();
    if (key === 'interpolated') updateTimeline();
  };
}
$('depth-threshold').oninput = e => { state.slider = Number(e.target.value); updateSettings(); };

function resetCase() {
  pause();
  controller?.abort();
  ready = extra = false;
  total = index = 0;
  for (const id of ['standby','controls','loading','error','stage','view-tools','extra-error']) $(id).hidden = true;
}

function showScene() {
  $('mode').textContent = modes[group];
  if (state.requested) return loadScene();
  const [id] = selected();
  const [base,additional] = sizes[id];
  $('transfer').textContent = mb(base);
  $('load-both').hidden = !additional;
  $('both-size').textContent = mb(base + additional);
  $('standby').hidden = false;
}

async function loadExtra() {
  const button = $('load-interpolation');
  if (!ready || extra || button.disabled) return;
  state.requestedExtra = true;
  const {signal} = controller;
  button.disabled = true;
  $('extra-error').hidden = true;
  const label = button.querySelector('span');
  try {
    await viewer.load(selected()[0],'interpolation',signal,(fraction,shown) => {
      if (signal.aborted) return;
      label.textContent = 'Loading ' + Math.floor(fraction * 100) + '%';
      if (!extra && shown > 0) {
        extra = true;
        updateTimeline();
      }
    });
    if (signal.aborted) return;
    extra = true;
    button.hidden = true;
    $('interpolated-label').hidden = false;
    updateTimeline();
  } catch (e) {
    if (signal.aborted) return;
    console.error(e);
    state.requestedExtra = false;
    extra = false;
    updateTimeline();
    $('extra-error').hidden = false;
    button.disabled = false;
    label.textContent = 'Retry interpolation';
  }
}
async function loadScene(withExtra = false) {
  if (!dialog.open || !$('loading').hidden) return;
  state.requested = true;
  if (withExtra) state.requestedExtra = true;
  $('standby').hidden = $('error').hidden = true;
  const [id] = selected();
  controller = new AbortController();
  const {signal} = controller;
  $('stage').style.visibility = 'hidden';
  $('controls').hidden = $('loading').hidden = $('stage').hidden = false;
  $('timeline').hidden = $('layers').hidden = !sizes[id][1];
  $('load-interpolation').hidden = !!state.requestedExtra;
  $('interpolated-label').hidden = !state.requestedExtra;
  $('load-interpolation').querySelector('small').textContent = mb(sizes[id][1]);
  const status = $('loading').querySelector('output');
  const progress = $('loading').querySelector('progress');
  status.textContent = 'Preparing 3D view';
  progress.value = 0;
  try {
    const {createViewer} = await import('./viewer.js?v=5');
    if (signal.aborted) return;
    viewer ??= createViewer($('stage'));
    if (viewer.software) $('mode').textContent = modes[group] + ' · Point cloud';
    const data = await viewer.load(id,'scene',signal,(f,shown) => {
      if (signal.aborted) return;
      progress.value = f;
      status.textContent = 'Loading scene · ' + Math.floor(f*100) + '%';
      if (shown > 0) {
        $('view-tools').hidden = false;
        $('stage').style.visibility = 'visible';
      }
    },{...state,threshold:depthThreshold(state.slider)});
    if (signal.aborted) return;
    $('stage').style.visibility = 'visible';
    metadata = data;
    ready = true;
    $('loading').hidden = true;
    $('view-tools').hidden = false;
    $('show-static').checked = state.background;
    $('show-dynamic').checked = state.motion;
    $('show-interpolated').checked = state.interpolated;
    $('depth-enabled').checked = state.depth;
    $('depth-threshold').value = state.slider;
    updateSettings();
    if (data.frameCount) {
      const button = $('load-interpolation');
      button.disabled = button.hidden = false;
      button.querySelector('span').textContent = 'Load 4× interpolation';
      $('interpolated-label').hidden = true;
      previewVideo.controls = false;
      updateTimeline();
      if (state.autoplay) play();
      if (state.requestedExtra) loadExtra();
    }
  } catch (err) {
    if (signal.aborted) return;
    console.error(err);
    controller.abort();
    viewer?.clear();
    ready = false;
    $('loading').hidden = $('controls').hidden = $('stage').hidden = $('view-tools').hidden = true;
    $('error').hidden = false;
    $('error').querySelector('p').textContent = /webgl/i.test(err.message) ?
      '3D view requires WebGL 2.' : 'The reconstruction could not be loaded.';
  }
}
$('load-scene').onclick = () => loadScene();
$('load-both').onclick = () => loadScene(true);
$('load-interpolation').onclick = loadExtra;
$('retry').onclick = () => loadScene();
function openCase(mode, i) {
  resetCase();
  group = mode;
  current = i;
  const cases = groups[group];
  const [id] = cases[i];
  if (!sessions.has(id)) sessions.set(id,{
    requested:false, requestedExtra:false, frame:0, depth:true, slider:.5, background:true,
    motion:true, interpolated:true, autoplay:!reducedMotion.matches
  });
  state = sessions.get(id);
  prepareInputs(cases[i]);
  $('previous').disabled = $('next').disabled = cases.length === 1;
  $('case-list').parentElement.hidden = cases.length === 1;
  $('case-title').textContent = cases[current][1];
  $('case-list').replaceChildren();
  for (const [j,[key,name]] of cases.entries()) {
    const item = document.createElement('button');
    item.title = name;
    item.setAttribute('aria-label',name);
    const thumb = new Image(90,60);
    thumb.alt = '';
    thumb.draggable = false;
    if (cases.length > 1) thumb.src = asset(key,'thumb.webp',3);
    const caption = document.createElement('span');
    caption.textContent = name;
    item.append(thumb,caption);
    item.setAttribute('aria-current',i === j);
    item.onclick = () => navigate(j);
    $('case-list').append(item);
  }
  if (!dialog.open) {
    dialog.showModal();
    $('close').focus({preventScroll:true});
  }
  const tray = $('case-list');
  const button = tray.children[i];
  tray.scrollLeft = button.offsetLeft - tray.firstElementChild.offsetLeft - (tray.clientWidth - button.offsetWidth) / 2;
  showScene();
}
function navigate(i) {
  const items = groups[group];
  i = (i + items.length) % items.length;
  if (i === current) return;
  history.replaceState(history.state,'','#scene/' + items[i][0]);
  openCase(group, i);
}
function route() {
  const slug = location.hash.replace(/^#scene\//,'');
  for (const [key, cases] of Object.entries(groups)) {
    const i = cases.findIndex(c => c[0] === slug);
    if (i !== -1) return openCase(key,i);
  }
  if (dialog.open) dialog.close();
}
function close() {
  if (history.state?.caseOpened) history.back();
  else {
    history.replaceState(null,'',location.pathname + location.search);
    dialog.close();
  }
}
document.querySelectorAll('[data-mode]').forEach(tile => {
  tile.onclick = e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    history.pushState({caseOpened:true},'',tile.hash);
    route();
  };
});
window.addEventListener('hashchange',route);
$('close').onclick = close;
dialog.oncancel = e => { e.preventDefault(); close(); };
dialog.onclose = () => {
  if (dialog.open) return;
  resetCase();
  previewVideo?.pause();
  previewVideo = null;
  $('inputs').replaceChildren();
};
dialog.onclick = e => { if (e.target === dialog) close(); };
$('previous').onclick = () => navigate(current - 1);
$('next').onclick = () => navigate(current + 1);
$('reset').onclick = () => viewer.reset();

if (!document.fullscreenEnabled) $('fullscreen').hidden = true;
$('fullscreen').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await $('viewport').requestFullscreen();
};
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) changeIcon('fullscreen','minimize','Exit full screen');
  else changeIcon('fullscreen','maximize','Full screen');
});
dialog.onkeydown = e => {
  if (e.target.matches('input') || e.defaultPrevented) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    navigate(current + (e.key === 'ArrowRight' ? 1 : -1));
  }
  if (e.code === 'Space' && e.target === $('stage') && total) {
    e.preventDefault();
    $('play').click();
  }
};
import './nvs.js';
document.querySelectorAll('.zoom').forEach(link => {
  link.onclick = e => {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const image = lightbox.querySelector('img');
    image.src = link.href;
    image.alt = link.querySelector('img').alt;
    lightbox.showModal();
    lightbox.scrollTo(0,0);
  };
});
lightbox.onclick = () => lightbox.close();
let copied;
$('copy').onclick = async () => {
  const code = document.querySelector('pre code');
  try {
    await navigator.clipboard.writeText(code.textContent);
    $('copy').querySelector('span').textContent = 'Copied';
    changeIcon('copy','check','Copied');
    clearTimeout(copied);
    copied = setTimeout(() => {
      $('copy').querySelector('span').textContent = 'Copy';
      changeIcon('copy','copy','Copy citation');
    },1800);
  } catch {
    const selection = window.getSelection();
    selection.selectAllChildren(code);
  }
};
route();
