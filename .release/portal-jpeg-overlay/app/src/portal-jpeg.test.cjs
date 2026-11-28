const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { Jimp } = require('jimp');
const { cleanJpeg, jpegAtExactBytes } = require('./ui/portal-jpeg.js');
const { encodePortalJpeg } = require('./portal-jpeg.cjs');
const { processLocalAutoJob } = require('./local-auto.cjs');
const { cropSource, replaceCroppedImage, saveCroppedCopy } = require('./crop-replace.cjs');

function fixture(width = 597, height = 329) {
  const canvas = createCanvas(width, height), context = canvas.getContext('2d');
  // Synthetic blue signature-like strokes; never ship a customer's signature.
  context.strokeStyle = '#142f91'; context.lineWidth = 3;
  context.beginPath();
  for (let at = 10; at < width - 10; at += 3) {
    const y = height / 2 + Math.sin(at / 17) * height / 4;
    if (at === 10) context.moveTo(at, y); else context.lineTo(at, y);
  }
  context.stroke();
  return canvas;
}

// Independent marker walk for assertions, including markers AFTER the scan.
function markers(bytes) {
  const result = [];
  let at = 2;
  while (at < bytes.length) {
    assert.equal(bytes[at++], 255);
    const marker = bytes[at++]; result.push(marker);
    if (marker === 217) { assert.equal(at, bytes.length); return result; }
    const length = bytes.readUInt16BE(at); assert.ok(length >= 2); at += length;
    if (marker === 218) {
      while (at + 1 < bytes.length) {
        if (bytes[at] !== 255) { at++; continue; }
        const next = bytes[at + 1];
        if (next === 0 || (next >= 208 && next <= 215)) { at += 2; continue; }
        break;
      }
    }
  }
  assert.fail('Missing final EOI');
}

function checkJpeg(bytes, maximum, width, height) {
  assert.ok(bytes.length <= maximum, `${bytes.length} exceeds ${maximum}`);
  const list = markers(bytes);
  assert.ok(list.includes(192), 'baseline SOF0 required');
  assert.ok(!list.some(marker => marker === 254 || (marker >= 225 && marker <= 239)), 'unexpected metadata/padding');
  return loadImage(bytes).then(image => assert.deepEqual([image.width, image.height], [width, height]));
}

test('fresh JPG encoding preserves dimensions, removes metadata/padding, and flattens alpha on white', async () => {
  const bytes = await encodePortalJpeg(await fixture().encode('png'), 14000);
  await checkJpeg(bytes, 14000, 597, 329);
  const decoded = await Jimp.read(bytes);
  const pixel = decoded.getPixelColor(0, 0);
  assert.equal(pixel, 0xffffffff, 'transparent background must become white');
});

test('parser removes ICC and zero-filled exact-KB COM segments without changing decoded pixels', async () => {
  const original = Buffer.from(cleanJpeg(await fixture().encode('jpeg', 85)));
  const app2 = Buffer.from([255, 226, 0, 6, 73, 67, 67, 0]);
  const comment = Buffer.concat([Buffer.from([255, 254, 0, 92]), Buffer.alloc(90)]);
  const padded = Buffer.concat([original.subarray(0, 2), app2, original.subarray(2, -2), comment, original.subarray(-2)]);
  assert.deepEqual(Buffer.from(cleanJpeg(padded)), original);
  await checkJpeg(Buffer.from(cleanJpeg(padded)), original.length, 597, 329);
});

test('Exact KB writes the requested bytes with valid COM segments and identical image pixels', async () => {
  const original = Buffer.from(cleanJpeg(await fixture(140, 60).encode('jpeg', 90)));
  const decoded = await Jimp.read(original);
  for (const gap of [0, 4, 90, 65537, 65538, 65539, 65540, 100000]) {
    const target = original.length + gap;
    const output = Buffer.from(jpegAtExactBytes(original, target));
    assert.equal(output.length, target);
    markers(output); // Segment lengths must still land on the final EOI.
    assert.deepEqual(Buffer.from(cleanJpeg(output)), original);
    assert.deepEqual((await Jimp.read(output)).bitmap.data, decoded.bitmap.data);
  }
  for (const gap of [-1, 1, 2, 3]) assert.throws(() => jpegAtExactBytes(original, original.length + gap));
  for (const invalid of [NaN, Infinity, 0, 1.5, 5000 * 1024 + 1]) assert.throws(() => jpegAtExactBytes(original, invalid));
});

test('Crop Exact KB remains exact after real Copy/Replace validation', async t => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pdfroot-exact-jpg-'));
  t.after(() => fs.promises.rm(directory, {recursive:true,force:true}));
  const original = Buffer.from(cleanJpeg(await fixture(140, 60).encode('jpeg', 90)));
  const filename = path.join(directory, 'signature.jpg');
  await fs.promises.writeFile(filename, original);
  const version = await cropSource(filename);
  const exactBytes = 14 * 1024;
  const bytes = Buffer.from(jpegAtExactBytes(original, exactBytes));
  const payload = {dataUrl:'data:image/jpeg;base64,' + bytes.toString('base64'), exactBytes};
  await assert.rejects(saveCroppedCopy(filename, {...payload, maximumBytes:exactBytes}), /Invalid Exact/);
  await assert.rejects(saveCroppedCopy(filename, {...payload, exactBytes:NaN}), /Exact KB/);
  const copy = await saveCroppedCopy(filename, payload);
  assert.equal((await fs.promises.stat(copy.outputPath)).size, exactBytes);
  assert.deepEqual(await fs.promises.readFile(filename), original);
  const replaced = await replaceCroppedImage(filename, payload, version);
  assert.equal(replaced.bytes, exactBytes);
  const saved = await fs.promises.readFile(filename);
  assert.equal(saved.length, exactBytes);
  assert.deepEqual(Buffer.from(cleanJpeg(saved)), original);
});

test('invalid, truncated, progressive and trailing-byte JPEG exports are rejected', async () => {
  const original = Buffer.from(cleanJpeg(await fixture().encode('jpeg', 85)));
  for (const input of [Buffer.from('not JPEG'), original.subarray(0, -2), Buffer.concat([original, Buffer.alloc(1)]), Buffer.from([255,216,255,226,255,255])]) assert.throws(() => cleanJpeg(input));
  const progressive = Buffer.from(original);
  const sof = progressive.indexOf(Buffer.from([255,192]));
  assert.ok(sof > 0); progressive[sof + 1] = 194;
  assert.throws(() => cleanJpeg(progressive));
  await assert.rejects(encodePortalJpeg(await fixture().encode('png'), 50), /cannot fit/);
  await assert.rejects(encodePortalJpeg(await fixture().encode('png'), NaN), /valid/);
});

test('both GPSC/OJAS local shortcuts save real baseline JPG under their decimal KB limits and preserve originals', async t => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pdfroot-portal-'));
  t.after(() => fs.promises.rm(directory, {recursive:true,force:true}));
  const input = await fixture(600, 800).encode('png');
  const photo = path.join(directory, 'photo from WhatsApp.png');
  await fs.promises.writeFile(photo, input);
  for (const [slug, maximum, width, height] of [['ojas-photo-resize',13999,425,591], ['gpsc-photo-resize',14999,300,400]]) {
    const result = await processLocalAutoJob({slug, files:[photo], outputDirectory:directory, photoDate:'2026-11-28'});
    assert.equal(result.handled, true);
    assert.equal(result.outputPaths.length, 1);
    assert.equal(path.extname(result.outputPaths[0]), '.jpg');
    await checkJpeg(await fs.promises.readFile(result.outputPaths[0]), maximum, width, height);
    assert.deepEqual(await fs.promises.readFile(photo), input);
  }
});

test('Crop Copy and Replace validate and clean JPG at the real save boundary', async t => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pdfroot-crop-jpg-'));
  t.after(() => fs.promises.rm(directory, {recursive:true,force:true}));
  const original = Buffer.from(cleanJpeg(await fixture().encode('jpeg', 85)));
  const filename = path.join(directory, 'signature.jpg');
  await fs.promises.writeFile(filename, original);
  const version = await cropSource(filename);
  const com = Buffer.from([255,254,0,6,0,0,0,0]);
  const padded = Buffer.concat([original.subarray(0,-2),com,original.subarray(-2)]);
  const payload = {dataUrl:'data:image/jpeg;base64,' + padded.toString('base64')};
  await assert.rejects(saveCroppedCopy(filename, {...payload, maximumBytes:100}), /exceeds/);
  await assert.rejects(replaceCroppedImage(filename, {...payload, maximumBytes:NaN}, version), /exceeds/);
  assert.deepEqual(await fs.promises.readFile(filename), original);
  const copied = await saveCroppedCopy(filename, payload);
  assert.deepEqual(await fs.promises.readFile(copied.outputPath), original);
  assert.deepEqual(await fs.promises.readFile(filename), original);
  const replaced = await replaceCroppedImage(filename, payload, version);
  assert.equal(replaced.bytes, original.length);
  assert.deepEqual(await fs.promises.readFile(filename), original);
});
