import * as THREE from 'three';
import {dyno} from './assets/vendor/spark/spark.module.js';

// Row-aligned immutable scores; dragging only changes a GPU uniform.
export class DepthFilter {
  constructor() {
    this.threshold = new dyno.DynoFloat({value:.07});
    this.enabled = new dyno.DynoBool({value:true});
    this.textures = new Map();
  }
  attach(mesh, values) {
    if (values.length !== mesh.numSplats) throw Error('Depth scores and Gaussian rows do not match');
    const width = 1024, height = Math.max(1, Math.ceil(values.length / width));
    const data = new Float32Array(width * height); data.set(values);
    const texture = new THREE.DataTexture(data, width, height, THREE.RedFormat, THREE.FloatType);
    texture.internalFormat = 'R32F'; texture.needsUpdate = true;
    this.textures.set(mesh, texture);
    mesh.enableLod = false;
    mesh.objectModifier = new dyno.Dyno({
      inTypes:{gsplat:dyno.Gsplat, scores:'sampler2D', threshold:'float', enabled:'bool'},
      outTypes:{gsplat:dyno.Gsplat},
      inputs:{scores:new dyno.DynoSampler2D({value:texture}), threshold:this.threshold, enabled:this.enabled},
      statements:({inputs, outputs}) => [
        `${outputs.gsplat} = ${inputs.gsplat};`,
        `if (${inputs.enabled}) {`,
        `  int index = ${inputs.gsplat}.index;`,
        `  float score = texelFetch(${inputs.scores}, ivec2(index % 1024, index / 1024), 0).r;`,
        `  if (score > ${inputs.threshold}) { ${outputs.gsplat}.rgba.a = 0.0; ${outputs.gsplat}.flags = 0u; }`,
        `}`,
      ],
    });
    mesh.updateGenerator(); mesh.updateVersion();
  }
  release(mesh) { this.textures.get(mesh)?.dispose(); this.textures.delete(mesh); }
  update(enabled, threshold) {
    this.enabled.value = enabled; this.threshold.value = threshold;
    for (const mesh of this.textures.keys()) mesh.updateVersion();
  }
}

