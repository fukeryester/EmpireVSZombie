import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'src');
const outDir = path.join(root, 'dist', 'toy');
const outZip = path.join(root, 'dist', 'empire-vs-zombies-toy.zip');

const ALLOWED_EXT = new Set([
  '.html', '.htm', '.css', '.js', '.json', '.wasm', '.webmanifest',
  '.txt', '.data', '.md', '.csv', '.tsv', '.xml', '.lrc', '.ini', '.pdf',
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.avif', '.ico',
  '.woff2', '.woff', '.ttf', '.eot', '.otf',
  '.mp3', '.wav', '.ogg', '.m4a', '.mp4', '.webm', '.mov'
]);

const SKIP_REL = new Set([
  'gamehub.progression.json',
  'vendor/gamehub-room.js',
  'vendor/gamehub-stats.js',
  'vendor/gamehub-matches.js'
]);

const MAX_INDEX_HTML_BYTES = 1024 * 1024;
const TOY_SDK_HEAD = '<script>window.TOY_MODE=true;</script><script src="//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js"></script>';

const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (data) => {
  let crc = 0xffffffff;
  for (const b of data) crc = crcTable[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

function walk(folder, list = []) {
  for (const d of fs.readdirSync(folder, { withFileTypes: true })) {
    if (d.name.startsWith('.') || d.name === 'node_modules' || d.name === '__MACOSX') continue;
    const full = path.join(folder, d.name);
    if (d.isDirectory()) walk(full, list);
    else if (d.isFile()) list.push(full);
  }
  return list;
}

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const srcFiles = walk(srcDir).sort();
const hashMap = new Map();
let indexHtmlText = '';

for (const file of srcFiles) {
  const rel = path.relative(srcDir, file).split(path.sep).join('/');
  if (SKIP_REL.has(rel) || rel === 'toy.yaml') continue;
  const ext = path.extname(rel).toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    throw new Error(`Disallowed extension for Bilibili Toy: ${rel}`);
  }
  const bytes = fs.readFileSync(file);
  if (/\.(html|js|json|css)$/.test(rel)) {
    const text = bytes.toString('utf8');
    if (/gh_[A-Za-z0-9_-]{25,}/.test(text)) {
      throw new Error(`Refusing to package credential in ${rel}`);
    }
    if (/\/api\/v1\/|\/ws\/rooms/.test(text)) {
      throw new Error(`Unexpected GameHub API reference in Toy bundle: ${rel}`);
    }
  }

  if (rel === 'index.html') {
    indexHtmlText = bytes.toString('utf8');
    continue;
  }

  let outRel = rel;
  if (ext === '.css' || ext === '.js') {
    const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 8);
    const parsed = path.posix.parse(rel);
    outRel = parsed.dir ? `${parsed.dir}/${parsed.name}.${hash}${parsed.ext}` : `${parsed.name}.${hash}${parsed.ext}`;
    hashMap.set(rel, outRel);
  }

  const dest = path.join(outDir, outRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, bytes);
}

if (!indexHtmlText) throw new Error('Missing src/index.html');

// Strip GameHub vendor script tags
indexHtmlText = indexHtmlText.replace(
  /<script\s+src="vendor\/gamehub-[^"]+\.js"><\/script>/g,
  ''
);

// Inject Toy mode flag + official Toy JS SDK in <head>
const styleTag = '<link rel="stylesheet" href="style.css">';
if (!indexHtmlText.includes(styleTag)) {
  throw new Error('Could not locate stylesheet link in index.html');
}
const hashedStyle = hashMap.get('style.css') || 'style.css';
indexHtmlText = indexHtmlText.replace(
  styleTag,
  `${TOY_SDK_HEAD}<link rel="stylesheet" href="${hashedStyle}">`
);

// Rewrite JS script references to content-hashed filenames
for (const [origRel, hashedRel] of hashMap.entries()) {
  if (origRel === 'style.css') continue;
  indexHtmlText = indexHtmlText.split(`src="${origRel}"`).join(`src="${hashedRel}"`);
}

const indexBytes = Buffer.from(indexHtmlText, 'utf8');
if (indexBytes.length > MAX_INDEX_HTML_BYTES) {
  throw new Error(`Toy index.html exceeds 1MB limit: ${indexBytes.length} bytes`);
}
fs.writeFileSync(path.join(outDir, 'index.html'), indexBytes);

// Pack dist/toy/ into standard ZIP with index.html at root
const outFiles = walk(outDir).sort();
const chunks = [];
const central = [];
let offset = 0;

for (const file of outFiles) {
  const rel = path.relative(outDir, file).split(path.sep).join('/');
  const name = Buffer.from(rel, 'utf8');
  const bytes = fs.readFileSync(file);
  const compressed = deflateRawSync(bytes, { level: 9 });
  const crc = crc32(bytes);

  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0x0800, 6);
  header.writeUInt16LE(8, 8);
  header.writeUInt16LE(0x0021, 12);
  header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(compressed.length, 18);
  header.writeUInt32LE(bytes.length, 22);
  header.writeUInt16LE(name.length, 26);
  chunks.push(header, name, compressed);

  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(20, 4);
  entry.writeUInt16LE(20, 6);
  entry.writeUInt16LE(0x0800, 8);
  entry.writeUInt16LE(8, 10);
  entry.writeUInt16LE(0x0021, 14);
  entry.writeUInt32LE(crc, 16);
  entry.writeUInt32LE(compressed.length, 20);
  entry.writeUInt32LE(bytes.length, 24);
  entry.writeUInt16LE(name.length, 28);
  entry.writeUInt32LE(offset, 42);
  central.push(entry, name);

  offset += header.length + name.length + compressed.length;
}

const directory = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(outFiles.length, 8);
end.writeUInt16LE(outFiles.length, 10);
end.writeUInt32LE(directory.length, 12);
end.writeUInt32LE(offset, 16);

const zip = Buffer.concat([...chunks, directory, end]);
fs.writeFileSync(outZip, zip);
console.log(
  `Built dist/empire-vs-zombies-toy.zip (${outFiles.length} files, ${zip.length} bytes; index.html=${indexBytes.length} bytes)`
);
