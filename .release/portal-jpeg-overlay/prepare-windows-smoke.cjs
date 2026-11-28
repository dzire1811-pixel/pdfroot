const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const old = fs.readFileSync(path.join(root, 'perspective-crop-overlay/windows-smoke.cjs'), 'utf8');
const anchor = '  // Changing Windows startup off';
if (!old.includes(anchor)) throw new Error('Windows smoke anchor missing.');
const extra = `  // Run both installed recruitment tools through their real date-picker IPC.
  const { cleanJpeg } = appRequire('./src/ui/portal-jpeg.js');
  for (const [slug, label, width, height, maximum] of [
    ['ojas-photo-resize', 'OJAS', 425, 591, 13999],
    ['gpsc-photo-resize', 'GPSC', 300, 400, 14999],
  ]) {
    const picker = await page('image-choice.html');
    const originalPhoto = fs.readFileSync(photo);
    launch(slug, [photo]);
    await waitFor(slug + ' date picker', async () => evaluate(picker, "document.querySelector('#title').textContent === '" + label + " Photo Resize'"));
    await evaluate(picker, "window.pdfrootDesktop.chooseImageSetting({type:'date',value:'2026-11-28'}); true");
    const output = path.join(scratch, 'first photo-' + label.toLowerCase() + '-photo-2026-11-28.jpg');
    await waitFor(slug + ' installed output', () => fs.existsSync(output));
    const bytes = fs.readFileSync(output);
    assert.ok(bytes.length <= maximum);
    assert.deepEqual(Buffer.from(cleanJpeg(bytes)), bytes);
    const decoded = await Jimp.read(bytes);
    assert.deepEqual([decoded.width, decoded.height], [width, height]);
    assert.deepEqual(fs.readFileSync(photo), originalPhoto);
    await waitFor(slug + ' picker replenished', async () => (await invoke('shortcutEngineStatus')).ready.includes('image'));
  }
  console.log('Installed GPSC/OJAS shortcuts exported clean baseline JPGs within limits.');
`;
fs.mkdirSync(path.join(root, 'work'), {recursive:true});
fs.writeFileSync(path.join(root, 'work/portal-windows-smoke.cjs'), old.replace(anchor, extra + anchor));
