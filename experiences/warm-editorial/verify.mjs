// Run with Node 22+ and an existing Chromium executable. No packages or server.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = dirname(fileURLToPath(import.meta.url));
const binary = process.argv[2];
if (!binary) throw Error("Pass the path to an installed Chromium executable.");
const profile = await mkdtemp(join(root, ".qa-profile-"));
const browser = spawn(binary, ["--headless", "--disable-gpu", "--disable-background-networking",
  "--disable-component-update", "--no-first-run", "--disable-extensions",
  "--remote-debugging-port=0", "--user-data-dir=" + profile, "about:blank"],
  { stdio: "ignore", windowsHide: true });
const stopped = once(browser, "exit");
let socket;
const messages = [];
const requests = [];
const pending = new Map();
let seq = 0;
let session;
function send(method, params = {}, sessionId = session) {
  const id = ++seq;
  const promise = new Promise((ok, fail) => pending.set(id, {ok, fail}));
  socket.send(JSON.stringify({id, method, params, sessionId}));
  return promise;
}
async function evaluate(expression) {
  const r = await send("Runtime.evaluate", {expression, returnByValue: true, awaitPromise: true});
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const $ = s => "document.querySelector(" + JSON.stringify(s) + ")";
const click = s => evaluate($(s) + ".click()");
const content = () => evaluate($('#dossier') + ".innerText");
async function key(key, code, vk) {
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent",
    {type, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk,
     text: type === 'keyDown' && key === 'Enter' ? '\r' : undefined});
}
async function viewport(width) {
  await send("Emulation.setDeviceMetricsOverride", {width, height: width === 1366 ? 860 : 844, deviceScaleFactor: 1, mobile: false});
}
async function loaded() {
  for (let i = 0; i < 100; i++) {
    if (await evaluate("document.querySelector('#copy') !== null")) return;
    await delay(30);
  }
  throw Error("Workspace did not initialize.");
}
try {
  let port;
  for (let i = 0; i < 120 && !port; i++) {
    try { port = (await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]; }
    catch { await delay(100); }
  }
  assert.ok(port, "Chromium debugging port");
  const version = await (await fetch("http://127.0.0.1:" + port + "/json/version")).json();
  socket = new WebSocket(version.webSocketDebuggerUrl);
  socket.onmessage = ({data}) => {
    const m = JSON.parse(data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.fail(Error(m.error.message)); else p.ok(m.result);
    }
    if (m.method === "Network.requestWillBeSent") requests.push(m.params.request.url);
    if (["Runtime.exceptionThrown", "Runtime.consoleAPICalled", "Log.entryAdded"].includes(m.method)) messages.push(m);
  };
  await once(socket, "open");
  const targets = await send("Target.getTargets");
  const target = targets.targetInfos.find(t => t.type === "page");
  session = (await send("Target.attachToTarget", {targetId: target.targetId, flatten: true})).sessionId;
  for (const domain of ["Page", "Runtime", "Network", "Log"]) await send(domain + ".enable");
  await viewport(1366);
  const clipboardStub = `window.copies = []; Object.defineProperty(navigator, "clipboard", {value: {
    async writeText(text) { window.copies.push(text); if (window.denyCopy) throw Error("denied"); if (window.waitCopy) await new Promise(ok => window.finishCopy = ok); }
  }});`;
  await send("Page.addScriptToEvaluateOnNewDocument", {source: clipboardStub});
  const url = pathToFileURL(join(root, "index.html")).href;
  await send("Page.navigate", {url});
  await loaded();
  assert.match(await content(), /Hold · Do not bill/);
  assert.match(await content(), /T-504 \/ Desk log \/ L7/);
  assert.match(await content(), /T-508 \/ Field note \/ L3/);
  assert.equal(await evaluate("copies.length"), 0);
  for (const width of [1366, 390, 320]) {
    await viewport(width);
    await evaluate("new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok)))");
    assert.equal(await evaluate("document.documentElement.scrollWidth <= innerWidth"), true, "overflow at " + width);
    const bounds = await evaluate("document.querySelector('.ticket[aria-current=true]').getBoundingClientRect().toJSON()");
    assert.ok(bounds.left >= 0 && bounds.right <= width, "selected ticket visible at " + width);
    const shot = await send("Page.captureScreenshot", {format: "png", captureBeyondViewport: true,
      clip: {x: 0, y: 0, width, height: await evaluate("Math.max(innerHeight,document.documentElement.scrollHeight)"), scale: 1}});
    await mkdir(join(root, "captures"), {recursive: true});
    await writeFile(join(root, "captures", width + ".png"), Buffer.from(shot.data, "base64"));
  }
  await viewport(1366);
  await key("Tab", "Tab", 9);
  assert.equal(await evaluate("document.activeElement.matches(':focus-visible')"), true);
  await evaluate($('#copy') + ".focus()");
  await key("Enter", "Enter", 13);
  assert.equal(await evaluate($('#feedback') + ".textContent"), "Question copied.");
  assert.equal(await evaluate("copies[0]"), await evaluate($(".question p") + ".textContent"));
  await evaluate("window.denyCopy=true");
  await click("#copy");
  assert.match(await evaluate($('#feedback') + ".textContent"), /unavailable/);
  await click("#sources");
  // Billing disposition is independent of which revision is current.
  async function badgesByCitation(citation) {
    return evaluate("Array.from(document.querySelectorAll('#dossier li')).filter(row => row.querySelector('small')?.textContent === " + JSON.stringify(citation) + ").map(row => row.lastElementChild.textContent)");
  }
  assert.deepEqual(await badgesByCitation("T-504 / Desk log / L7"), ["Hold"]);
  assert.deepEqual(await badgesByCitation("T-508 / Field note / L3"), ["Excluded"]);
  assert.deepEqual(await badgesByCitation("T-504 / Estimate · Rev 2 / L2"), ["Current"]);
  // Move the held source into the alternate Workspace slot and old revision.
  await evaluate(`window.originalMixedFixture = {
    notes: selected.notes.slice(),
    oldLines: selected.revisions[0].lines,
    currentLines: selected.revisions[1].lines
  };
  [selected.notes[2], selected.notes[3]] = [selected.notes[3], selected.notes[2]];
  selected.revisions[0].lines = [0, 2];
  selected.revisions[1].lines = [1, 3];
  renderDossier();`);
  for (const view of ["sources", "workspace"]) {
    await click("#" + view);
    assert.deepEqual(await badgesByCitation("T-504 / Desk log / L7"), ["Hold"], view + " must not clear mixed hold");
    assert.match(await content(), /Superseded revision/, view + " preserves separate freshness");
    assert.match(await content(), /Hold.*Do not bill/, view + " preserves ticket disposition");
  }
  await evaluate(`selected.notes = window.originalMixedFixture.notes;
    selected.revisions[0].lines = window.originalMixedFixture.oldLines;
    selected.revisions[1].lines = window.originalMixedFixture.currentLines;
    delete window.originalMixedFixture; renderDossier();`);
  // Explicit same-ticket holds outside the standard slots still belong in Workspace.
  await evaluate('selected.notes.push(["Office amendment", 8, "Void the prior $420.00 authorization pending warranty.", "hold"], ["Desk FYI", 9, "Courtesy callback recorded."]); renderDossier();');
  assert.deepEqual(await badgesByCitation("T-504 / Office amendment / L8"), ["Hold"]);
  assert.deepEqual(await badgesByCitation("T-504 / Desk FYI / L9"), []);
  assert.deepEqual(await badgesByCitation("T-504 / Desk log / L7"), ["Hold"]);
  assert.deepEqual(await badgesByCitation("T-508 / Field note / L3"), ["Excluded"]);
  assert.match(await content(), /5 entries/i);
  await evaluate("window.denyCopy = false");
  await click("#copy");
  assert.equal(await evaluate("copies.at(-1)"), await evaluate($(".question p") + ".textContent"));
  assert.doesNotMatch(await evaluate("copies.at(-1)"), /\$420|warranty/);
  await evaluate("copies.pop(); window.denyCopy = true");
  await click("#sources");
  assert.deepEqual(await badgesByCitation("T-504 / Office amendment / L8"), ["Hold"]);
  assert.deepEqual(await badgesByCitation("T-504 / Desk FYI / L9"), ["Current"]);
  assert.deepEqual(await badgesByCitation("T-504 / Estimate · Rev 1 / L1"), ["Superseded"]);
  await evaluate("selected.notes.splice(-2); renderDossier();");

  await click("#sources");
  assert.match(await content(), /Superseded/);
  assert.match(await content(), /T-504 \/ Estimate · Rev 2 \/ L2/);
  await click('[data-filter="Review"]');
  assert.equal(await evaluate("document.querySelectorAll('.ticket').length"), 2);
  assert.doesNotMatch(await content(), /T-504|T-508|Apex|coil flush/i);
  await evaluate($('[data-ticket="T-505"]') + ".focus()");
  await key(" ", "Space", 32);
  assert.match(await content(), /T-505 \/ Field note \/ L3/);
  assert.equal(await evaluate("document.activeElement.id"), "ticket-name");
  await click("#workspace");
  assert.match(await content(), /Remy, how much time/);
  assert.equal(await evaluate($('#feedback') + ".textContent"), "");
  await click('[data-filter="Excluded"]');
  assert.doesNotMatch(await content(), /Directed question|Copy question|Ready/i);
  assert.match(await content(), /T-509 \/ Visit note \/ L2/);
  await click('[data-filter="Hold"]');
  assert.equal(await evaluate("document.querySelectorAll('.ticket').length"), 3);
  await click('[data-ticket="T-504"]');
  assert.match(await content(), /Hold · Do not bill/);
  assert.doesNotMatch(await evaluate($(".question") + ".textContent"), /T-508|west annex/i);
  assert.equal(await evaluate("copies.length"), 2);
  await evaluate("window.denyCopy = false; window.waitCopy = true");
  await click("#copy");
  await click('[data-ticket="T-501"]');
  await evaluate("window.finishCopy()");
  assert.equal(await evaluate($('#feedback') + ".textContent"), "");
  await click('[data-filter="All"]');
  for (const id of ["T-501", "T-502", "T-503", "T-504", "T-505", "T-506"]) {
    await click('[data-ticket="' + id + '"]');
    assert.equal(await evaluate($(".file-head .mono") + ".textContent"), id);
    for (const mode of ["sources", "workspace"]) {
      await click("#" + mode);
      const rows = await evaluate("Array.from(document.querySelectorAll('.evidence li'), row => [row.querySelector('small').textContent, row.querySelector('.badge').textContent])");
      for (const [ref, status] of rows) {
        if (status === "Excluded") assert.equal(ref, id === "T-504" ? "T-508 / Field note / L3" : "T-509 / Visit note / L2");
        else assert.ok(ref.includes(id), "own-ticket evidence for " + id);
      }
      const actions = await evaluate("Array.from(document.querySelectorAll('#dossier button, #dossier a, #dossier input, #dossier form'), el => el.id)");
      assert.deepEqual(actions, mode === "workspace" && id !== "T-506" ? ["copy"] : []);
    }
  }
  assert.equal(await evaluate("copies.length"), 3);
  await send("Page.reload");
  await loaded();
  assert.equal(await evaluate("document.querySelectorAll('.ticket').length"), 6);
  assert.equal(await evaluate("copies.length"), 0);
  const app = await readFile(join(root, "desk.js"), "utf8");
  assert.doesNotMatch(app, /fetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage|sessionStorage|indexedDB|document\.cookie|serviceWorker|execCommand|window\.open/);
  assert.doesNotMatch(await evaluate("Array.from(document.querySelectorAll('button,a')).map(e=>e.textContent).join(' ')"), /sign off|authorize|send message|approve|release hold/i);
  const localFiles = ["index.html", "style.css", "desk.js"].map(file => pathToFileURL(join(root, file)).href);
  assert.deepEqual([...new Set(requests)].sort(), localFiles.sort());
  assert.deepEqual(messages, []);
  console.log("Verified layouts 1366/390/320, filters, ticket and view switches, citations, quarantine, late hold, keyboard, copy success/failure, reload, local-only requests and clean console.");
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({id: ++seq, method:"Browser.close"}));
    socket.close();
  } else { browser.kill(); }
  await stopped;
  assert.equal(dirname(resolve(profile)), root);
  await rm(profile, {recursive:true, force:true, maxRetries:5});
}
