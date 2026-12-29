import * as THREE from 'three';
import { SparkRenderer, SplatMesh } from './assets/vendor/spark/spark.module.js';
import { DepthFilter } from './depth-filter.js';
import { download } from './scene-cache.js?v=3';
import { SceneView } from './scene-view.js';

export function createViewer(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false });
  const gl = renderer.getContext();
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const device = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '';
  const software = /swiftshader|llvmpipe|software rasterizer/i.test(device);
  renderer.setClearColor(0xf7f8fa, 1);
  renderer.setPixelRatio(software ? 1 : Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(52, 1, .001, 100);
  const view = new SceneView(camera, group);
  if (!software) scene.add(new SparkRenderer({ renderer, onDirty: render }));
  scene.add(group);
  const canvas = renderer.domElement;
  host.appendChild(canvas);
  let pending = 0;
  let active;
  let displayed;
  const poses = new Map();
  const filter = new DepthFilter();
  const cutoff = {value:.07};
  const meshes = new Set();
  const revealing = new Map();
  const pointers = new Map();
  // Software WebGL cannot sort millions of translucent splats at interactive rates.
  // Reuse the calibrated positions and colors as a depth-tested point preview.
  function pointsFor(mesh, pose, scores, stride) {
    const count = Math.ceil(mesh.splats.numSplats / stride);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const visibility = new Float32Array(count);
    const color = new THREE.Color();
    let n = 0;
    let sample = 0;
    mesh.forEachSplat((i,p,scale,q,alpha,rgb) => {
      // Avoid stripes on layers whose original pixel rows align with the stride.
      if (i !== sample) return;
      const start = Math.floor(sample / stride + 1) * stride;
      sample = start + Math.floor(stride * (((start * 2654435761) >>> 0) / 4294967296));
      if (alpha < .09) return;
      visibility[n] = scores[i];
      p.toArray(positions, n * 3);
      color.copy(rgb).convertSRGBToLinear().toArray(colors, n * 3);
      n++;
    });
    mesh.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0,n*3), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors.subarray(0,n*3), 3));
    const depth = new THREE.Vector3().fromArray(pose.orbit_center).distanceTo(
      new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().set(...pose.c2w.flat())));
    const radius = Math.min(10, 6.8 + 1.4 * Math.log2(stride));
    const material = new THREE.PointsMaterial({ vertexColors:true, size:radius*depth/pose.image_hw[0] });
    geometry.setAttribute('edgeScore',new THREE.BufferAttribute(visibility.subarray(0,n),1));
    material.onBeforeCompile = shader => {
      shader.uniforms.cutoff = cutoff;
      shader.vertexShader = 'uniform float cutoff; attribute float edgeScore;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nif (edgeScore > cutoff) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);'
      );
    };
    const cloud = new THREE.Points(geometry, material);
    cloud.dispose = () => { geometry.dispose(); material.dispose(); };
    cloud.getBoundingBox = () => new THREE.Box3().setFromObject(cloud);
    return cloud;
  }

  function render() {
    if (pending || !active || host.hidden) return;
    pending = requestAnimationFrame(now => {
      pending = 0;
      if (!active || host.hidden) return;
      for (const [layer,start] of revealing) {
        const t = THREE.MathUtils.clamp((now-start)/225,0,1);
        layer.opacity = 1 - .92*(1-t)**2;
        if (t === 1) revealing.delete(layer);
      }
      renderer.render(scene,camera);
      if (revealing.size) render();
    });
  }
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    view.resize(w, h);
    render();
  }
  new ResizeObserver(resize).observe(host);

  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
  });
  canvas.addEventListener('lostpointercapture', e => pointers.delete(e.pointerId));
  canvas.addEventListener('pointermove', e => {
    const prev = pointers.get(e.pointerId);
    if (!prev || !active) return;
    const dx = e.clientX - prev.clientX, dy = e.clientY - prev.clientY;
    if (pointers.size === 2) {
      const second = [...pointers.values()].find(p => p.pointerId !== e.pointerId);
      const distance = p => Math.hypot(p.clientX - second.clientX, p.clientY - second.clientY);
      const ratio = Math.max(1, distance(prev)) / Math.max(1, distance(e));
      view.zoom(1000 * Math.log(ratio));
      view.pan(dx / 2, dy / 2, host.clientWidth, host.clientHeight);
    } else if ((e.buttons & 2) || e.shiftKey) {
      view.pan(dx, dy, host.clientWidth, host.clientHeight);
    } else {
      view.orbit(dx, dy);
    }
    pointers.set(e.pointerId, e);
    render();
  });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (!active) return;
    view.zoom(Math.max(-150, Math.min(150, e.deltaY * (e.deltaMode ? 24 : 1))));
    render();
  }, { passive: false });
  host.addEventListener('keydown', e => {
    if (!active) return;
    const arrows = {ArrowDown:[0,12],ArrowUp:[0,-12],ArrowRight:[12,0],ArrowLeft:[-12,0]};
    if (arrows[e.key]) view.orbit(...arrows[e.key]);
    else if (e.key === '+' || e.key === '=') view.zoom(-90);
    else if (e.key === '-') view.zoom(90);
    else return;
    e.preventDefault();
    e.stopPropagation();
    render();
  });

  function clear() {
    if (active) {
      poses.set(active.id,{position:camera.position.clone(), quaternion:camera.quaternion.clone(), pivot:view.pivot.clone()});
    }
    active = displayed = null;
    pointers.clear();
    revealing.clear();
    group.clear();
    for (const mesh of meshes) {
      filter.release(mesh);
      mesh.dispose();
    }
    meshes.clear();
    renderer.clear();
  }

  function frame(index) {
    if (!active) return;
    active.frame = index;
    // Until an in-between frame is decoded, hold the closest original frame.
    const exact = active.layers.has(index);
    const step = active.meta.factor;
    const layer = active.layers.get(exact ? index : Math.round(index/step)*step);
    if (layer === displayed) return;
    if (displayed) group.remove(displayed);
    displayed = layer;
    if (layer) {
      layer.visible = active.motion;
      group.add(layer);
    }
    render();
  }

  function settings({background, motion, depth, threshold}) {
    if (!active) return;
    active.background.visible = background;
    active.motion = motion;
    if (displayed) displayed.visible = motion;
    if (depth !== filter.enabled.value || threshold !== filter.threshold.value) {
      filter.update(depth,threshold);
      if (software) cutoff.value = depth ? threshold : 1;
    }
    render();
  }

  async function decode(record, meta, signal, stride) {
    if (!record.scores.length) return null;
    // Spark transfers its input to a worker. Preserve the original buffer in memory.
    const mesh = new SplatMesh({fileBytes:record.spz.slice(),fileType:'spz'});
    try {
      await mesh.initialized;
      signal.throwIfAborted();
      if (mesh.numSplats !== record.scores.length) throw new Error('Layer size mismatch');
      const scores = Float32Array.from(record.scores,score => score / 1e5);
      if (software) return pointsFor(mesh,meta.camera,scores,stride);
      filter.attach(mesh,scores);
      return mesh;
    } catch (err) {
      mesh.dispose();
      throw err;
    }
  }

  function begin(id,meta,first,options) {
    const pose = structuredClone(meta.camera);
    // A fixed camera spanning the full trajectory, including the pan.
    const framing = { horse:[.446,781,176,.416], bear:[.86,254,212,.77] }[id];
    if (framing) {
      const [zoom,x,y,depth] = framing;
      const [fx,fy,cx,cy] = pose.intrinsics;
      pose.intrinsics = [fx*zoom,fy*zoom,cx - (x-cx)*zoom,cy - (y-cy)*zoom];
      const point = new THREE.Vector3((x-cx)*depth/fx,(y-cy)*depth/fy,depth);
      pose.orbit_center = point.applyMatrix4(new THREE.Matrix4().set(...pose.c2w.flat())).toArray();
    }
    const background = new THREE.Group();
    group.add(background);
    view.setInitial(pose,first.getBoundingBox());
    const saved = poses.get(id);
    if (saved) {
      camera.position.copy(saved.position);
      camera.quaternion.copy(saved.quaternion);
      view.pivot.copy(saved.pivot);
    }
    active = {id,meta,layers:new Map(),background,motion:true,interpolated:false,complete:false};
    settings(options);
    resize();
  }

  async function load(id, part, signal, report, options) {
    signal.throwIfAborted();
    const base = part === 'scene';
    if (active?.id === id && active.complete && (base || active.interpolated)) {
      resize();
      return active.meta;
    }
    if (base) clear();
    let received = 0, shown = 0;
    const update = () => report(Math.min(.999,received*.2 + shown*.8),shown);
    const data = await download(id,part,signal,f => { received = f; update(); });
    signal.throwIfAborted();
    const {meta,total,cached} = data;
    const animate = base && !cached && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const staticCount = meta.scene.flatMap(c => c.layers).reduce((sum,[i,,,n]) => sum+(i<0?n:0),0);
    const stride = Math.max(1,Math.ceil(staticCount/660000));
    let visibleAt = 0;
    // Interleave the first moving frame with static splats. Later timestamps stay
    // in memory until selected, never superimposed on one another.
    for await (const record of data.layers) {
      const isStatic = record.index < 0;
      if (!base && active.layers.has(record.index)) {
        shown += record.length/total;
        update();
        continue;
      }
      const layer = await decode(record,meta,signal,isStatic ? stride : 1);
      try {
        // Pace an already buffered burst, but never wait for a complete download.
        const wait = visibleAt - performance.now();
        if (animate && isStatic && wait > 0) await new Promise(resolve => setTimeout(resolve,wait));
        signal.throwIfAborted();
        if (isStatic && !active) begin(id,meta,layer,options);
      } catch (error) {
        if (layer) { filter.release(layer); layer.dispose(); }
        throw error;
      }
      if (layer) meshes.add(layer);
      if (isStatic) {
        active.background.add(layer);
        if (animate) {
          visibleAt = performance.now() + 70;
          if (!software) {
            layer.opacity = .08;
            revealing.set(layer,performance.now());
          }
        }
        render();
      } else {
        active.layers.set(record.index,layer);
        if (record.index === 0 || active.frame === record.index) frame(record.index);
      }
      shown += record.length/total;
      update();
    }
    signal.throwIfAborted();
    if (base) active.complete = true;
    else active.interpolated = true;
    report(1,1);
    return meta;
  }
  function reset() {
    if (!active) return;
    view.reset();
    resize();
  }
  canvas.addEventListener('dblclick', reset);
  return { load, frame, settings, reset, clear, resize, software };
}
