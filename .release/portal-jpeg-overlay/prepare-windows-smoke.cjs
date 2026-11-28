const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const old = fs.readFileSync(path.join(root, 'perspective-crop-overlay/windows-smoke.cjs'), 'utf8');
const anchor = '  // Changing Windows startup off';
if (!old.includes(anchor)) throw new Error('Windows smoke anchor missing.');
const extra = `  // Run both installed recruitment tools through their real date-picker IPC.
  const { cleanJpeg } = appRequire('./src/ui/portal-jpeg.js');
  for (const mode of ['exact', 'maximum']) {
    const cropWindow = await page('crop-choice.html');
    launch('crop-image', [photo]);
    await waitFor(mode + ' Crop ready', async () => evaluate(cropWindow, "document.querySelector('#filename').textContent === 'first photo.jpg' && !document.querySelector('#save').disabled"));
    assert.equal(await evaluate(cropWindow, "document.querySelector('#kb-mode').value"), 'exact');
    await evaluate(cropWindow, "document.querySelector('#kb-mode').value = '" + mode + "'; document.querySelector('#kb-mode').dispatchEvent(new Event('change')); document.querySelector('#target-kb').value = '14'; save()");
    const bytes = fs.readFileSync(photo);
    if (mode === 'exact') assert.equal(bytes.length, 14 * 1024);
    else { assert.ok(bytes.length <= 14000); assert.deepEqual(Buffer.from(cleanJpeg(bytes)), bytes); }
    const decoded = await Jimp.read(bytes);
    assert.deepEqual([decoded.width, decoded.height], [48, 36]);
    await evaluate(cropWindow, 'setTimeout(() => window.pdfrootDesktop.closeCrop(), 50); true');
    await waitFor(mode + ' Crop replenished', async () => (await invoke('shortcutEngineStatus')).ready.includes('crop'));
  }
  console.log('Installed Crop Exact KB saves exactly 14 KB; portal Maximum KB saves a clean JPG within 14 KB.');
  for (const [slug, label, width, height, maximum] of [
    ['ojas-photo-resize', 'OJAS', 425, 591, 13999],
    ['gpsc-photo-resize', 'GPSC', 300, 400, 14999],
  ]) {
    const picker = await page('image-choice.html');
    const originalPhoto = fs.readFileSync(photo);
    launch(slug, [photo]);
    await waitFor(slug + ' date picker', async () => evaluate(picker, "document.querySelector('#title').textContent === '" + label + " Photo Resize'"));
    await evaluate(picker, "setTimeout(() => window.pdfrootDesktop.chooseImageSetting({type:'date',value:'2026-11-28'}), 50); true");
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
let updated = old.replace(anchor, extra + anchor);
// Activation navigates to the catalog, and Quit/choice actions destroy their
// renderer. Return the CDP acknowledgement before invoking these UI actions;
// verify the resulting license/process/output instead of racing navigation.
const activation = "assert.equal((await invoke('activate', code)).ok, true);";
const quit = "await invoke('quit');";
if (!updated.includes(activation) || !updated.includes(quit)) throw new Error('Windows navigation-check anchors missing.');
updated = updated.replace(activation,
  "await evaluate(await mainPage(), 'setTimeout(() => window.pdfrootDesktop.activate(' + JSON.stringify(code) + '), 50); true');\n  await waitFor('verified activation', async () => (await invoke('licenseStatus')).ok);");
updated = updated.replace(quit,
  "await evaluate(await mainPage(), 'setTimeout(() => window.pdfrootDesktop.quit(), 50); true');");
fs.writeFileSync(path.join(root, 'work/portal-windows-smoke.cjs'), updated);
