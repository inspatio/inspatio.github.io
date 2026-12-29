const datasets = {
  static: {
    methods: ['AnySplat','SplatWeaver','YoNoSplat','InfiniSplatV2','QuerySplat'],
    scenes: [
      ['store','Supermarket','DL3DV'],
      ['playground','Playground','DL3DV'],
      ['courtyard','Courtyard','ETH3D']
    ]
  },
  dynamic: {
    methods: ['C4G','MoVieS','NeoVerse','NoPo4D','4DGT'],
    scenes: [
      ['train','Model train','Temporal interpolation'],
      ['cat','Cat tree','Temporal interpolation'],
      ['teddy','Teddy bear','Novel view'],
      ['windmill','Pinwheel','Novel view'],
      ['swan','Black swan','4× rendering'],
      ['skating','Rollerblading','4× rendering']
    ]
  }
};
const area = document.querySelector('#comparisons');
const picker = document.querySelector('#baseline');
const narrow = matchMedia('(max-width: 899px)');
const tabs = document.querySelectorAll('[data-comparison]');
let mode = 'static';
const picked = {static:0,dynamic:0};

function source(slug,method) {
  const file = method === 'InfiniSplatV2' ? 'infinisplat' : method.toLowerCase();
  return 'assets/nvs/' + slug + '/' + file + '.webp';
}
const clamp = x => Math.max(0,Math.min(1,x));
function makeRow([slug,name,task], methods) {
  const row = document.createElement('section');
  row.className = 'nvs-row';
  row.innerHTML = '<h3>' + name + '<span>' + task + '</span></h3><div class="nvs-images"></div>';
  const images = row.lastElementChild;
  let x = .5, y = .5, locked = false;
  function magnify(u,v) {
    x = clamp(u);
    y = clamp(v);
    row.style.setProperty('--x', x * 100 + '%');
    row.style.setProperty('--y', y * 100 + '%');
    row.classList.add('magnified');
  }
  function atPointer(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    magnify((event.clientX-rect.left)/rect.width,(event.clientY-rect.top)/rect.height);
  }
  function pin(on) {
    locked = on;
    row.classList.toggle('pinned',on);
    for (const button of images.querySelectorAll('button')) button.setAttribute('aria-pressed',on);
  }
  function clear() {
    pin(false);
    row.classList.remove('magnified');
  }
  for (const method of methods) {
    const cell = document.createElement('div');
    cell.className = 'nvs-cell';
    const button = document.createElement('button');
    button.setAttribute('aria-label',name + ', ' + method + ', pin 3× magnification');
    button.setAttribute('aria-pressed','false');
    const img = new Image();
    img.alt = name + ' · ' + method;
    img.draggable = false;
    img.loading = 'lazy';
    img.src = source(slug,method);
    const lens = document.createElement('span');
    lens.className = 'lens';
    lens.setAttribute('aria-hidden','true');
    const detail = img.cloneNode();
    detail.alt = '';
    lens.append(detail);
    button.append(img,lens);
    const label = document.createElement('span');
    label.textContent = method;
    cell.append(button,label);
    images.append(cell);
    button.onpointermove = button.onpointerenter = e => {
      if (!locked && e.pointerType !== 'touch') atPointer(e);
    };
    button.onpointerleave = () => {
      if (!locked) row.classList.remove('magnified');
    };
    button.onfocus = () => {
      if (!locked && button.matches(':focus-visible')) magnify(x,y);
    };
    button.onblur = () => {
      if (!locked) row.classList.remove('magnified');
    };
    button.onclick = e => {
      if (locked) {
        if (e.pointerType === 'touch') {
          const rect = button.getBoundingClientRect();
          if (Math.hypot((e.clientX-rect.left)/rect.width-x,(e.clientY-rect.top)/rect.height-y) > .08) {
            atPointer(e);
            return;
          }
        }
        clear();
      } else {
        if (e.detail) atPointer(e);
        else magnify(x,y);
        pin(true);
      }
    };
    button.onkeydown = e => {
      const shift = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if (e.key === 'Escape') clear();
      if (!shift) return;
      e.preventDefault();
      magnify(x+shift[0]*.04,y+shift[1]*.04);
    };
  }
  return row;
}
function render() {
  const data = datasets[mode];
  const others = narrow.matches ? [data.methods[picked[mode]]] : data.methods;
  const methods = ['GT','STAGEs',...others];
  area.replaceChildren(...data.scenes.map(scene => makeRow(scene,methods)));
}
function switchMode(next) {
  mode = next;
  tabs.forEach(t => t.setAttribute('aria-pressed',t.dataset.comparison===mode));
  picker.replaceChildren(...datasets[mode].methods.map((m,i) => new Option(m,i)));
  picker.selectedIndex = picked[mode];
  document.querySelector('#reference-note').hidden = mode !== 'dynamic';
  document.querySelector('#comparison').href = 'assets/figures/' + mode + '_qualitative.webp';
  render();
}
tabs.forEach(t => t.onclick = () => {
  if (mode !== t.dataset.comparison) switchMode(t.dataset.comparison);
});
picker.onchange = () => {
  picked[mode] = picker.selectedIndex;
  const method = datasets[mode].methods[picker.selectedIndex];
  area.querySelectorAll('.nvs-row').forEach((row,i) => {
    const [slug,name] = datasets[mode].scenes[i];
    const cell = row.querySelector('.nvs-cell:last-child');
    cell.querySelectorAll('img').forEach(img => img.src = source(slug,method));
    cell.querySelector('img').alt = name + ' · ' + method;
    cell.querySelector('button').setAttribute('aria-label',name + ', ' + method + ', pin 3× magnification');
    cell.lastElementChild.textContent = method;
  });
};
narrow.addEventListener('change',render);
switchMode(mode);
