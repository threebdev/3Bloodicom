// node examples/convert.mjs film.dcm [key]     writes film.png, film.jpg and, with a key, film-shared.dcm
import fs from 'node:fs'; import { open } from '../js/dist/index.js';
const [, , path, key] = process.argv, base = path.replace(/\.dcm$/i, ''), film = await open(fs.readFileSync(path)), { note } = film.scale();
console.log(`${film.width} x ${film.height}, ${film.compression}. ${note}`);
fs.writeFileSync(base + '.png', film.toPNG()); fs.writeFileSync(base + '.jpg', film.toJPEG(0, { quality: 92 }));
if (key) { const { bytes, burnedIn } = film.deidentify({ key }); fs.writeFileSync(base + '-shared.dcm', bytes); console.log('Words burned into the picture, by the file\'s own word:', burnedIn); }
