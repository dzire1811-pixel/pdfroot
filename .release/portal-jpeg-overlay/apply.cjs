const fs = require('node:fs');
const path = require('node:path');
const app = path.resolve(process.argv[2]);
const manifest = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));
if (manifest.version !== '0.7.0-beta.23') throw new Error('Portal JPG export requires assembled Beta 23 source.');
function edit(file, before, after) {
  const name = path.join(app, file), source = fs.readFileSync(name, 'utf8').replace(/\r\n/g, '\n');
  if (!source.includes(before)) throw new Error(`Patch anchor missing: ${file}: ${String(before).slice(0, 70)}`);
  fs.writeFileSync(name, source.replace(before, after));
}
fs.cpSync(path.join(__dirname, 'app'), app, { recursive: true });
edit('src/local-auto.cjs', 'const { pageId, validatePageOrder }', "const { encodePortalJpeg } = require('./portal-jpeg.cjs');\nconst { pageId, validatePageOrder }");
edit('src/local-auto.cjs',
  '    const maxBytes = preset.maxKb * 1024 - (preset.strictlyUnder ? 1 : 0);\n    let data = await jpegAtFixedDimensions(canvas, maxBytes);',
  `    const portalJpg = ['ojas-photo-resize', 'gpsc-photo-resize'].includes(slug);
    // Keep the existing presets/date strip. Fit both decimal-KB and KiB limits;
    // these portals impose a maximum, so no exact-size COM padding is added.
    const maxBytes = portalJpg ? Math.min(preset.maxKb * 1000 - 1, 14999)
      : preset.maxKb * 1024 - (preset.strictlyUnder ? 1 : 0);
    let data = portalJpg ? await encodePortalJpeg(await pngBuffer(canvas), maxBytes)
      : await jpegAtFixedDimensions(canvas, maxBytes);`);
edit('src/crop-replace.cjs', 'const { Jimp } = require("jimp");', 'const { Jimp } = require("jimp");\nconst { cleanJpeg, jpegAtExactBytes } = require("./ui/portal-jpeg.js");');
edit('src/crop-replace.cjs', '  return { bytes, dimensions };',
  `  let output = mime === "image/jpeg" ? Buffer.from(cleanJpeg(bytes)) : bytes;
  if (payload.exactBytes !== undefined) {
    if (mime !== "image/jpeg" || payload.maximumBytes !== undefined) throw new Error("Invalid Exact KB crop result.");
    output = Buffer.from(jpegAtExactBytes(output, payload.exactBytes));
  }
  if (payload.maximumBytes !== undefined && (!Number.isSafeInteger(payload.maximumBytes) || payload.maximumBytes <= 0 || payload.maximumBytes > MAX_OUTPUT_BYTES || output.length > payload.maximumBytes)) {
    throw new Error("The exported image exceeds the selected maximum KB.");
  }
  return { bytes: output, dimensions };`);
edit('src/ui/crop-choice.html', '<span>Exact KB</span><input id="target-kb"', '<span id="kb-label">Exact KB</span><input title="Exact KB matches the requested size. For OJAS/GPSC choose Maximum KB." id="target-kb"');
edit('src/ui/crop-choice.html', '<label class="size-field exact-kb">', '<label class="size-field kb-mode"><span>KB mode</span><select id="kb-mode" aria-label="KB mode"><option value="exact" selected>Exact KB</option><option value="maximum">Maximum KB — OJAS/GPSC</option></select></label>\n        <label class="size-field exact-kb">');
edit('src/ui/crop-choice.html', '<link rel="stylesheet" href="perspective-crop.css" />', '<link rel="stylesheet" href="perspective-crop.css" />\n    <link rel="stylesheet" href="portal-jpeg.css" />');
edit('src/ui/crop-choice.html', '<script src="crop-choice.js"></script>', '<script src="portal-jpeg.js"></script>\n    <script src="crop-choice.js"></script>');
// Preserve Crop's Exact KB contract, with a separate maximum mode for portals.
const crop = path.join(app, 'src/ui/crop-choice.js');
let source = fs.readFileSync(crop, 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('function padJpegToExactBytes(');
const end = source.indexOf('function padWebpToExactBytes(', start);
if (start < 0 || end < 0) throw new Error('Crop JPG padding anchors missing.');
source = source.slice(0, start) + source.slice(end);
fs.writeFileSync(crop, source);
edit('src/ui/crop-choice.js',
  '  return source.mime === "image/jpeg"\n    ? padJpegToExactBytes(dataUrl, targetBytes)\n    : padWebpToExactBytes(dataUrl, targetBytes);',
  '  return padWebpToExactBytes(dataUrl, targetBytes);');
edit('src/ui/crop-choice.js', '  const targetKb = Number(targetKbInput.value);',
  `  const targetKb = Number(targetKbInput.value);
  if (source.mime === "image/jpeg") {
    const limits = selectedJpegBytes();
    return PortalJpeg.encodeCanvasJpeg(canvas, limits.exactBytes ?? limits.maximumBytes, limits.exactBytes !== undefined);
  }`);
edit('src/ui/crop-choice.js', 'const targetKbInput = document.querySelector("#target-kb");', `const targetKbInput = document.querySelector("#target-kb");
const kbModeInput = document.querySelector("#kb-mode");
function updateKbMode() {
  kbModeInput.disabled = source?.mime !== "image/jpeg";
  if (kbModeInput.disabled) kbModeInput.value = "exact";
  document.querySelector("#kb-label").textContent = kbModeInput.value === "maximum" ? "Maximum KB" : "Exact KB";
}
function selectedJpegBytes() {
  if (source?.mime !== "image/jpeg" || targetKbInput.value === "") return {};
  const kb = Number(targetKbInput.value);
  if (!Number.isFinite(kb) || kb < 1 || kb > 5000) throw new Error("KB must be between 1 and 5000.");
  return kbModeInput.value === "maximum" ? {maximumBytes: Math.floor(kb * 1000)} : {exactBytes: Math.round(kb * 1024)};
}
kbModeInput.addEventListener("change", () => { updateKbMode(); showError(""); });`);
edit('src/ui/crop-choice.js', '      source = result;', '      source = result;\n      updateKbMode();');
edit('src/ui/crop-choice.js', '  targetKbInput.value = "";', '  targetKbInput.value = "";\n  kbModeInput.value = "exact";\n  updateKbMode();');
edit('src/ui/crop-choice.js', 'saveCrop({ id: item.id, dataUrl })', 'saveCrop({ id: item.id, dataUrl, ...selectedJpegBytes() })');
// The workflow's old VM fixture is intentionally not a real image. Keep its
// copy/batch UI test separate from the new real-JPEG integration tests.
edit('src/crop-choice.test.cjs', '    Image: class {', '    PortalJpeg: { encodeCanvasJpeg: canvas => canvas.toDataURL("image/jpeg") },\n    Image: class {');
const testPath = path.join(app, 'src/crop-choice.test.cjs');
let tests = fs.readFileSync(testPath, 'utf8').replace(/\r\n/g, '\n');
const oldStart = tests.indexOf('  const tinyJpeg = Buffer.from(');
const oldEnd = tests.indexOf('  assert.equal(getElement("#copy-image").disabled', oldStart);
if (oldStart < 0 || oldEnd < 0) throw new Error('Legacy exact-JPG assertion anchors missing.');
tests = tests.slice(0, oldStart) + tests.slice(oldEnd);
tests = tests.replace('pixel, CM and Exact KB controls', 'pixel, CM and Exact/Maximum KB controls');
fs.writeFileSync(testPath, tests);
for (const file of ['package.json', 'package-lock.json']) {
  const name = path.join(app, file);
  fs.writeFileSync(name, fs.readFileSync(name, 'utf8').replaceAll('0.7.0-beta.23', '0.7.0-beta.25'));
}
console.log('Crop Exact/Maximum KB and GPSC/OJAS clean JPEG exports applied (Beta 25).');
