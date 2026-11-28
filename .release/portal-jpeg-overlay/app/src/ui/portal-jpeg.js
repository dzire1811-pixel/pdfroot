(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PortalJpeg = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  // Parse markers rather than searching binary pixels for marker-like strings.
  // Only use this on a freshly encoded, baseline JPEG: decoding the source
  // first applies orientation and colour conversion before metadata is removed.
  function cleanJpeg(input) {
    const bytes = new Uint8Array(input);
    const fail = () => { throw new Error('The JPG export is incomplete or unsupported. Please save again.'); };
    if (bytes[0] !== 255 || bytes[1] !== 216) fail();
    const parts = [bytes.subarray(0, 2)];
    let offset = 2, frame = false, scan = false, ended = false;
    while (offset < bytes.length) {
      const start = offset;
      if (bytes[offset++] !== 255) fail();
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 217) {
        if (!frame || !scan || offset !== bytes.length) fail();
        parts.push(bytes.subarray(start, offset));
        ended = true;
        break;
      }
      if (marker === 0 || marker === 216 || marker === 1 || (marker >= 208 && marker <= 215)) fail();
      if (offset + 2 > bytes.length) fail();
      const length = bytes[offset] * 256 + bytes[offset + 1];
      if (length < 2 || offset + length > bytes.length) fail();
      if (marker >= 192 && marker <= 207 && ![196, 200, 204].includes(marker)) {
        if (marker !== 192 || frame || length < 11 || bytes[offset + 2] !== 8) fail();
        const height = bytes[offset + 3] * 256 + bytes[offset + 4];
        const width = bytes[offset + 5] * 256 + bytes[offset + 6];
        const components = bytes[offset + 7];
        if (![1, 3].includes(components) || length !== 8 + 3 * components || !width || !height || width > 16000 || height > 16000 || width * height > 50_000_000) fail();
        frame = true;
      }
      offset += length;
      // ICC/EXIF/XMP and COM padding are unnecessary for an sRGB upload.
      if (marker !== 254 && !(marker >= 225 && marker <= 239)) parts.push(bytes.subarray(start, offset));
      if (marker === 218) {
        if (!frame || scan) fail();
        scan = true;
        const scanStart = offset;
        while (offset < bytes.length) {
          if (bytes[offset] !== 255) { offset++; continue; }
          let next = offset + 1;
          while (bytes[next] === 255) next++;
          if (next >= bytes.length) fail();
          if (bytes[next] === 0 || (bytes[next] >= 208 && bytes[next] <= 215)) { offset = next + 1; continue; }
          break;
        }
        parts.push(bytes.subarray(scanStart, offset));
      }
    }
    if (!ended) fail();
    const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let at = 0;
    for (const part of parts) { output.set(part, at); at += part.length; }
    return output;
  }

  function dataUrlBytes(dataUrl) {
    if (!dataUrl.startsWith('data:image/jpeg;base64,')) throw new Error('This computer could not export a JPG.');
    return Uint8Array.from(atob(dataUrl.split(',')[1]), char => char.charCodeAt(0));
  }

  function bytesDataUrl(bytes) {
    let binary = '';
    for (let at = 0; at < bytes.length; at += 32768) binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
    return 'data:image/jpeg;base64,' + btoa(binary);
  }

  function jpegAtExactBytes(input, targetBytes) {
    if (!Number.isSafeInteger(targetBytes) || targetBytes <= 0 || targetBytes > 5000 * 1024) throw new Error('Enter an Exact KB value between 1 and 5000.');
    const original = cleanJpeg(input);
    const gap = targetBytes - original.length;
    if (gap === 0) return original;
    if (gap < 4) throw new Error('This JPG cannot fit exactly at that size. Try a slightly larger Exact KB value.');
    const output = new Uint8Array(targetBytes);
    const end = original.length - 2;
    output.set(original.subarray(0, end));
    let offset = end, remaining = gap;
    while (remaining > 0) {
      let segment = Math.min(65537, remaining);
      const leftover = remaining - segment;
      if (leftover > 0 && leftover < 4) segment -= 4 - leftover;
      const length = segment - 2;
      output.set([255, 254, length >> 8, length & 255], offset);
      output.fill(32, offset + 4, offset + segment);
      offset += segment;
      remaining -= segment;
    }
    output.set([255, 217], offset);
    return output;
  }

  function encodeCanvasJpeg(canvas, maximumBytes, exact = false) {
    if (maximumBytes !== undefined && (!Number.isSafeInteger(maximumBytes) || maximumBytes <= 0)) throw new Error('Enter a valid maximum KB.');
    // A fresh, white-backed sRGB canvas drops source metadata and handles alpha.
    const fresh = document.createElement('canvas');
    fresh.width = canvas.width;
    fresh.height = canvas.height;
    const context = fresh.getContext('2d');
    if (!context) throw new Error('Could not export the cropped JPG.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, fresh.width, fresh.height);
    context.drawImage(canvas, 0, 0);
    const encode = quality => cleanJpeg(dataUrlBytes(fresh.toDataURL('image/jpeg', quality / 100)));
    const fits = bytes => bytes.length <= maximumBytes && (!exact || maximumBytes - bytes.length === 0 || maximumBytes - bytes.length >= 4);
    const finish = bytes => bytesDataUrl(exact && maximumBytes !== undefined ? jpegAtExactBytes(bytes, maximumBytes) : bytes);
    let best = encode(92);
    if (maximumBytes === undefined || fits(best)) return finish(best);
    best = undefined;
    let low = 1, high = 91;
    while (low <= high) {
      const quality = Math.floor((low + high) / 2);
      const candidate = encode(quality);
      if (fits(candidate)) { best = candidate; low = quality + 1; }
      else high = quality - 1;
    }
    if (!best) throw new Error('The selected dimensions cannot fit this maximum KB. Reduce Width and Height or increase the limit.');
    return finish(best);
  }

  return { cleanJpeg, jpegAtExactBytes, encodeCanvasJpeg };
});
