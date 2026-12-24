// Run with Node and Playwright on the local checkout with rendered audio.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {createHash} = require("node:crypto");
const path = require("node:path");
const {pathToFileURL} = require("node:url");
const root = path.resolve(__dirname, "..");

(async () => {
  const audio = path.join(root,"width160","audio");
  const manifest = JSON.parse(fs.readFileSync(path.join(audio,"manifest.json")));
  assert.equal(manifest.renders.length,49);
  const files = new Map();
  for (const row of manifest.renders) {
    assert(row.peak < .999 && row.spread_db < .01 && row.lag_samples === 0);
    for (const [suffix,hash] of Object.entries(row.sha256)) {
      const file = (suffix==="r" ? "long/"+row.clip+"-" : row.prefix)+suffix+".js";
      if (!files.has(file)) {
        const data = fs.readFileSync(path.join(audio,file),"ascii").split('"')[1];
        files.set(file,createHash("sha256").update(Buffer.from(data,"base64")).digest("hex"));
      }
      assert.equal(files.get(file),hash);
    }
  }
  assert.equal(files.size,153);
  console.log("Verified 153 audio assets across all 49 codec/clip combinations");
  const browser = await chromium.launch({channel:"chrome", headless:true, args:["--mute-audio"]});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(9000);
    const errors = [];
    page.on("pageerror", e => errors.push(String(e)));
    page.on("console", m => {if (m.type() === "error") errors.push(m.text())});
    page.on("request", r => {if (/^https?:/.test(r.url())) errors.push(r.url())});
    await page.addInitScript(() => {
      // Trace the actual PCM buffers used by Web Audio without listening.
      const start = AudioBufferSourceNode.prototype.start;
      window.voices = [];
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer.numberOfChannels === 2) window.voices.push(this.buffer);
        return start.apply(this, args);
      };
    });
    const loaded = () => page.waitForSelector("#player:not([inert]) #wave");
    const select = async (id, value) => {
      await page.selectOption("#"+id, value);
      await loaded();
    };
    const download = async id => {
      const [d] = await Promise.all([page.waitForEvent("download"), page.click("#"+id)]);
      console.log("Saved",d.suggestedFilename());
      return JSON.parse(fs.readFileSync(await d.path(),"utf8"));
    };
    await page.goto(pathToFileURL(path.join(root,"index.html")).href);
    await page.click(".new");
    await loaded();
    assert.equal(await page.inputValue("#bitrate"),"48");
    assert.equal(await page.inputValue("#against"),"input");
    for (const width of [320,375,1100]) {
      await page.setViewportSize({width,height:930});
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.click("#preset2");
    await page.click("#vote button:first-child");
    await page.click("#play");
    await page.waitForFunction(() => document.getElementById("action").innerText === "Pause");
    await page.keyboard.press("b");
    await page.keyboard.press("r");
    await select("against","p01");
    assert.equal(await page.inputValue("#start"),"8.00");
    assert.equal(await page.locator("#vote [aria-pressed=true]").count(),0);
    await page.waitForFunction(() => document.getElementById("action").innerText === "Pause");
    await page.click("#play");
    await select("against","input");
    assert.equal(await page.textContent("#vote [aria-pressed=true]"),"A");
    for (const rate of ["32","64","96","128","192","256","320","mixed","48"]) {
      await select("bitrate",rate);
    }
    for (let i=1;i<=6;i++) {
      if (i===2) await page.click("#labels summary");
      await page.click("#vote button:first-child");
      if (i<6) {await page.click("#next"); await loaded()}
    }
    const ab = await download("save");
    assert.equal(ab.length,6);
    assert.equal(ab.filter(t=>t.seenBeforeChoice).length,1);
    assert(ab.every(t=>t.order.includes("Input") && t.order.includes("Width 160 · 12,000")));
    const reopen = async data => {
      await page.setInputFiles("#answerFile", {name:"results.json", mimeType:"application/json",
        buffer:Buffer.from(JSON.stringify(data))});
      await page.waitForSelector("#viewer[open]");
      const text = await page.innerText("#saved");
      await page.click("#viewer button");
      return text;
    };
    assert.match(await reopen(ab),/1 choice/);
    assert.match(await reopen(ab.slice(1)),/Choose a complete/);
    await select("against","p01");
    await select("bitrate","mixed");
    await page.click("#abxLink");
    await loaded();
    assert.equal(await page.inputValue("#against"),"p01");
    assert.equal(await page.inputValue("#bitrate"),"mixed");
    assert(!await page.isVisible("#labels"));
    for (let i=1;i<=6;i++) {
      await page.evaluate(()=>{window.voices=[]});
      await page.click("#play");
      await page.waitForFunction(()=>window.voices.length===4);
      await page.keyboard.press("x");
      const answer = await page.evaluate(()=>{
        const [a,b,x,r]=window.voices;
        return a===b || x===r || a===r || b===r ? null : x===a ? "A" : x===b ? "B" : null;
      });
      assert(answer);
      await page.click('[data-answer="'+answer+'"]');
      if (i===1) await page.click("#vote button:nth-child(2)");
      if (i<6) {await page.click("#next"); await loaded()}
    }
    await page.click("#save");
    await page.waitForSelector("#report table");
    assert.match(await page.innerText("#report"),/6 of 6 X matches correct/);
    const abx = await download("downloadABX");
    assert(abx.trials.every(t=>t.order.includes("Performance 01") && t.order.includes("Width 160 · 12,000")));
    assert.equal(abx.trials[3].codec,"AAC");
    assert.match(await reopen(abx),/6 of 6 X matches correct/);
    assert.deepEqual(errors,[]);
    console.log("Passed offline A/B, ABX, playback, loops, settings, downloads and responsive layout");
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1});
