const fs = require('fs'); const path = require('path'); const zlib = require('zlib');
const SRC = path.join(__dirname, '..', 'src');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

// Runs an n8n Code node's source with minimal stand-ins for $input, $(), $json and this.helpers
async function runNode(file, { input = [], nodes = {}, item = {}, json = {}, now, staticData = {} }) {
  const code = fs.readFileSync(path.join(SRC, file), 'utf8');
  const fn = new AsyncFunction('$input', '$', '$json', '__TEST_NOW__', '$getWorkflowStaticData', code);
  const helpers = { getBinaryDataBuffer: async (i, key) => Buffer.from(input[i].binary[key].data, 'base64') };
  const $ = (name) => ({ first: () => nodes[name][0], all: () => nodes[name], item: item[name] });
  return fn.call({ helpers }, { all: () => input, first: () => input[0], item: input[0] }, $, json, now, () => staticData);
}

// Minimal unzip, standing in for n8n's Compression node (decompress)
function unzip(buf) {
  const files = {}; let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8), csize = buf.readUInt32LE(i + 18), nlen = buf.readUInt16LE(i + 26), xlen = buf.readUInt16LE(i + 28);
    const name = buf.slice(i + 30, i + 30 + nlen).toString(); const start = i + 30 + nlen + xlen; const data = buf.slice(start, start + csize);
    files[name] = method === 0 ? data : zlib.inflateRawSync(data); i = start + csize;
  }
  return files;
}
function compressionNode(items) {
  return items.map((it) => {
    const files = unzip(Buffer.from(it.binary.file.data, 'base64'));
    const binary = {}; let k = 0;
    for (const [name, content] of Object.entries(files)) {
      const p = path.posix.parse(name);
      binary[`part_${k++}`] = { data: content.toString('base64'), fileName: p.base, ...(p.dir ? { directory: p.dir } : {}) };
    }
    return { json: it.json, binary };
  });
}
module.exports = { runNode, unzip, compressionNode };
