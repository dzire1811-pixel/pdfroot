const { createCanvas, loadImage } = require('@napi-rs/canvas');
const { cleanJpeg } = require('./ui/portal-jpeg.js');

async function encodePortalJpeg(input, maximumBytes) {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes <= 0) throw new Error('Enter a valid JPG size limit.');
  const image = await loadImage(input);
  if (!image.width || !image.height || image.width > 16000 || image.height > 16000 || image.width * image.height > 50_000_000) throw new Error('Image dimensions are too large.');
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);
  let low = 1, high = 96, best;
  while (low <= high) {
    const quality = Math.floor((low + high) / 2);
    const candidate = Buffer.from(cleanJpeg(await canvas.encode('jpeg', quality)));
    if (candidate.length <= maximumBytes) { best = candidate; low = quality + 1; }
    else high = quality - 1;
  }
  if (!best) throw new Error('This photo cannot fit the upload size limit at its required dimensions. Try a clearer, less noisy source photo.');
  const check = await loadImage(best);
  if (check.width !== canvas.width || check.height !== canvas.height) throw new Error('The exported JPG dimensions could not be verified.');
  return best;
}

module.exports = { encodePortalJpeg };
