const fs = require('fs');
const path = require('path');
const dest = path.join(__dirname, '..', 'www', 'vendor');
fs.mkdirSync(dest, { recursive: true });
const files = [
  ['jszip/dist/jszip.min.js', 'jszip.min.js'],
  ['pdfjs-dist/build/pdf.min.js', 'pdf.min.js'],
  ['pdfjs-dist/build/pdf.worker.min.js', 'pdf.worker.min.js'],
  ['xlsx/dist/xlsx.full.min.js', 'xlsx.full.min.js']
];
for (const [src, name] of files) {
  const from = path.join(__dirname, '..', 'node_modules', src);
  if (!fs.existsSync(from)) throw new Error('Missing dependency file: ' + from);
  fs.copyFileSync(from, path.join(dest, name));
}
console.log('Local vendor libraries copied.');
