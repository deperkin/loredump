'use strict';
// Packs the side panel as a .vsix, which is a zip file, without any package.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (data) => {
  let c = 0xffffffff;
  for (const b of data) c = TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** files: [[name, Buffer]]. All of them carry the first day a zip knows, so the same files give the same zip. */
function zip(files) {
  const parts = [], central = [];
  let at = 0;
  for (const [name, data] of files) {
    const id = Buffer.from(name), packed = zlib.deflateRawSync(data), head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0);
    head.writeUInt16LE(0x800, 2); // the names are UTF-8
    head.writeUInt16LE(8, 4);
    head.writeUInt16LE(0x21, 8);
    head.writeUInt32LE(crc(data), 10);
    head.writeUInt32LE(packed.length, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(id.length, 22);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    parts.push(Buffer.from('PK\x03\x04'), head, id, packed);
    central.push(Buffer.from('PK\x01\x02\x14\x00'), head, tail, id);
    at += 30 + id.length + packed.length;
  }
  const middle = Buffer.concat(central), end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(middle.length, 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, middle, Buffer.from('PK\x05\x06'), end]);
}

const version = () => JSON.parse(fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')).version;

/** The files of the extension, with the plugin's version. `state` becomes what its setting is without a choice. */
function contents(state = '') {
  const info = JSON.parse(fs.readFileSync(path.join(ROOT, 'vscode', 'package.json'), 'utf8'));
  info.version = version();
  info.contributes.configuration.properties['loredump.stateFolder'].default = state;
  const files = [['extension/package.json', Buffer.from(JSON.stringify(info, null, 2))]];
  const put = (from, to) => {
    for (const f of fs.readdirSync(path.join(ROOT, from)).sort()) if (f !== 'package.json') files.push([`extension/${to}${f}`, fs.readFileSync(path.join(ROOT, from, f))]);
  };
  put('vscode', '');
  for (const dir of ['lib', 'page', 'scripts']) put(dir, `${dir}/`);
  const manifest = `<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011">
  <Metadata>
    <Identity Language="en-US" Id="${info.name}" Version="${info.version}" Publisher="${info.publisher}"/>
    <DisplayName>${info.displayName}</DisplayName>
    <Description xml:space="preserve">${info.description}</Description>
    <Categories>${info.categories.join(',')}</Categories>
    <Properties><Property Id="Microsoft.VisualStudio.Code.Engine" Value="${info.engines.vscode}"/></Properties>
  </Metadata>
  <Installation><InstallationTarget Id="Microsoft.VisualStudio.Code"/></Installation>
  <Dependencies/>
  <Assets><Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true"/></Assets>
</PackageManifest>
`;
  const types = '<?xml version="1.0" encoding="utf-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension=".json" ContentType="application/json"/><Default Extension=".js" ContentType="application/javascript"/><Default Extension=".html" ContentType="text/html"/><Default Extension=".svg" ContentType="image/svg+xml"/><Default Extension=".vsixmanifest" ContentType="text/xml"/></Types>\n';
  return [['extension.vsixmanifest', Buffer.from(manifest)], ['[Content_Types].xml', Buffer.from(types)], ...files];
}

module.exports = { zip, contents, version, ID: 'deperkin.loredump' };
