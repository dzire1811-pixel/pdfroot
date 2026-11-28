const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const app = path.resolve(process.argv[2]);
const { cleanJpeg } = require(path.join(app, 'src/ui/portal-jpeg.js'));
const { Jimp } = require(path.join(app, 'node_modules/jimp'));
const root = path.join(app, 'src/ui');
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html');
    res.end(fs.readFileSync(file));
  } catch { res.writeHead(404).end(); }
});
let browser;
(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  browser = await chromium.launch({headless:true, executablePath:process.env.PDFROOT_BROWSER_EXECUTABLE || undefined});
  const page = await browser.newPage({viewport:{width:1366,height:768}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const canvas = document.createElement('canvas'); canvas.width=597; canvas.height=329;
    const ctx=canvas.getContext('2d'); ctx.fillStyle='white';ctx.fillRect(0,0,597,329);
    ctx.strokeStyle='#142f91';ctx.lineWidth=3;ctx.beginPath();
    for(let x=10;x<587;x+=3) {const y=165+Math.sin(x/17)*80; if(x===10)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
    ctx.stroke(); const jpg=canvas.toDataURL('image/jpeg',.95);
    ctx.clearRect(0,0,597,329);ctx.fillStyle='#142f91';ctx.fillRect(150,80,240,140);
    const png=canvas.toDataURL('image/png');
    window.__saves=[];
    window.pdfrootDesktop={
      onToolActivate(callback){window.addEventListener('load',()=>callback({}));},
      onCropItemsReplaced(callback){window.__replace=callback;},
      cropItems:async()=>[{id:'jpg',name:'signature.jpg',kind:'original',saved:false},{id:'max',name:'maximum.jpg',kind:'original',saved:false},{id:'png',name:'transparent.png',kind:'original',saved:false}],
      cropSource:async id=>({mime:id==='png'?'image/png':'image/jpeg',dataUrl:id==='png'?png:jpg}),
      saveCrop:async payload=>{window.__saves.push(payload);return {ok:true};},
      closeCrop(){},addCropImages:async()=>[],copyCropImage:async()=>({id:'copy',name:'signature.jpg',kind:'copy',saved:false}),
    };
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/crop-choice.html`);
  await page.waitForFunction(()=>!document.querySelector('#save').disabled);
  assert.equal(await page.locator('#kb-label').textContent(),'Exact KB');
  // Actual Crop renderer, including the Save IPC payload and a typed KB limit.
  await page.locator('#target-kb').fill('14');
  await page.click('#save');
  await page.waitForFunction(()=>window.__saves.length===1);
  const saved=await page.evaluate(()=>window.__saves[0]);
  const bytes=Buffer.from(saved.dataUrl.split(',')[1],'base64');
  assert.equal(bytes.length,14*1024);
  assert.equal(saved.exactBytes,14*1024);
  assert.equal(saved.maximumBytes,undefined);
  const decoded=await Jimp.read(bytes);
  assert.deepEqual([decoded.width,decoded.height],[597,329]);
  // The same KB field has a distinct, explicitly selected portal maximum mode.
  await page.waitForFunction(()=>document.querySelector('#filename').textContent==='maximum.jpg' && !document.querySelector('#save').disabled);
  await page.locator('#kb-mode').selectOption('maximum');
  assert.equal(await page.locator('#kb-label').textContent(),'Maximum KB');
  await page.locator('#target-kb').fill('14');
  await page.click('#save');
  await page.waitForFunction(()=>window.__saves.length===2);
  const maximum=await page.evaluate(()=>window.__saves[1]);
  const maxBytes=Buffer.from(maximum.dataUrl.split(',')[1],'base64');
  assert.ok(maxBytes.length<=14000);
  assert.equal(maximum.maximumBytes,14000);
  assert.equal(maximum.exactBytes,undefined);
  assert.deepEqual(Buffer.from(cleanJpeg(maxBytes)),maxBytes,'Maximum mode must emit no padding before IPC');
  // PNG retains its format and alpha. No silent conversion to JPG.
  await page.waitForFunction(()=>document.querySelector('#filename').textContent==='transparent.png' && !document.querySelector('#save').disabled);
  await page.locator('#target-kb').fill('');
  await page.click('#save');
  await page.waitForFunction(()=>window.__saves.length===3);
  const png=await page.evaluate(()=>window.__saves[2]);
  assert.ok(png.dataUrl.startsWith('data:image/png;base64,'));
  const transparent=await Jimp.read(Buffer.from(png.dataUrl.split(',')[1],'base64'));
  assert.equal(transparent.getPixelColor(0,0)&255,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: real Chromium Crop Exact KB, portal Maximum KB, Save payloads, dimensions, PNG alpha and multi-image workflow.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await browser?.close();server.close();});
