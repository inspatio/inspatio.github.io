// Compressed bytes live only in this page. Leaving a scene stops its decoder,
// while the same download can finish and be reused on a later visit.
const memory = new Map();

// Jekyll leaves _scenes out of the shared Pages build. Load these large files
// directly from the same repository, or from disk when serving a local checkout.
const sceneBase = location.hostname === 'inspatio.github.io'
  ? 'https://raw.githubusercontent.com/inspatio/inspatio.github.io/main/stages/_scenes/'
  : '_scenes/';

async function read(url) {
  const response = await fetch(url, {cache:'no-store'});
  if (!response.ok) throw new Error('Scene request failed (' + response.status + ')');
  return response;
}

function stream(root, files, failed) {
  const entry = {layers:[], listeners:new Set(), received:0, complete:false};
  let wake;
  function notify() {
    wake?.();
    entry.changed = new Promise(resolve => { wake = resolve; });
  }
  notify();

  async function receive() {
    for (const file of files) {
      const response = await read(root + file.file);
      const bytes = new Uint8Array(file.size);
      const reader = response.body.getReader();
      let position = 0, next = 0;
      while (true) {
        const {value,done} = await reader.read();
        if (done) break;
        bytes.set(value,position);
        position += value.byteLength;
        entry.received += value.byteLength;
        for (const callback of entry.listeners) callback(entry.received);
        // A complete record is an SPZ block, optional alignment byte and its
        // depth scores. Release it without waiting for the rest of the file.
        while (next < file.layers.length) {
          const [index,start,size,count] = file.layers[next];
          const depth = start + size + size % 2;
          const end = depth + count * 2;
          if (end > position) break;
          entry.layers.push({
            index, length:end-start, spz:bytes.subarray(start,start+size),
            scores:new Uint16Array(bytes.buffer,depth,count)
          });
          next++;
          notify();
        }
      }
      if (position !== file.size || next !== file.layers.length) throw new Error('Incomplete scene');
    }
    entry.complete = true;
    notify();
  }
  receive().catch(error => {
    entry.error = error;
    failed();
    notify();
  });
  return entry;
}

export async function download(id, part, signal, reportBytes) {
  const root = 'assets/scenes/' + id + '/';
  if (!memory.has(id)) {
    const metadata = read(root+'scene.json').then(r => r.json());
    metadata.catch(() => memory.delete(id));
    memory.set(id,{metadata});
  }
  const record = memory.get(id);
  const meta = await record.metadata;
  signal.throwIfAborted();
  const files = meta[part];
  const entry = record[part] ??= stream(sceneBase + id + '/',files,() => delete record[part]);
  const total = files.reduce((sum,f) => sum + f.size,0);
  async function* layers() {
    let index = 0;
    const detach = () => entry.listeners.delete(onBytes);
    entry.listeners.add(onBytes);
    signal.addEventListener('abort',detach,{once:true});
    try {
      onBytes(entry.received);
      while (true) {
        signal.throwIfAborted();
        if (entry.error) throw entry.error;
        if (index < entry.layers.length) yield entry.layers[index++];
        else if (entry.complete) return;
        else await entry.changed;
      }
    } finally {
      signal.removeEventListener('abort',detach);
      detach();
    }
  }
  const onBytes = n => reportBytes(n / total);
  return {meta,total,cached:entry.complete,layers:layers()};
}
