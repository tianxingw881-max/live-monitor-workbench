import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)).replace(/\/$/, '');
const app = process.env.LIVE_MONITOR_APP || resolve(root, 'dist/直播录制台.app');
const resources = join(app, 'Contents/Resources');
const extension = process.argv.includes('--packaged') ? join(resources, 'extension') : root;
const binary = process.env.LIVE_MONITOR_BROWSER || join(resources, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
const profile = await mkdtemp(join(tmpdir(), 'live-monitor-smoke-'));
const port = 9245;
const chrome = spawn(binary, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--user-data-dir=' + profile, '--disable-extensions-except=' + extension, '--load-extension=' + extension, '--remote-debugging-port=' + port, 'about:blank'], { stdio: 'ignore' });
const sockets = [];
async function connect(url) {
  const socket = new WebSocket(url); sockets.push(socket);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  let id = 0; const pending = new Map();
  socket.addEventListener('message', (event) => { const message = JSON.parse(event.data); if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); } });
  return async (method, params = {}) => { const token = ++id; socket.send(JSON.stringify({ id: token, method, params })); const result = await new Promise((resolve) => pending.set(token, resolve)); if (result.error) throw new Error(method + ': ' + result.error.message); return result.result; };
}
async function waitFor(fn, limit = 50) { for (let i = 0; i < limit; i++) { const result = await fn(); if (result) return result; await new Promise((resolve) => setTimeout(resolve, 100)); } throw new Error('Timed out waiting for browser state'); }
try {
  await waitFor(async () => { try { return (await fetch('http://127.0.0.1:' + port + '/json/version')).ok; } catch { return false; } });
  const version = await (await fetch('http://127.0.0.1:' + port + '/json/version')).json();
  const browser = await connect(version.webSocketDebuggerUrl);
  const extensionId = await waitFor(async () => (await browser('Extensions.getExtensions')).extensions.find((item) => item.path === extension)?.id);
  const target = (await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()).find((item) => item.type === 'page');
  const page = await connect(target.webSocketDebuggerUrl);
  await page('Page.navigate', { url: 'chrome-extension://' + extensionId + '/dashboard.html' });
  async function evaluate(expression) { const result = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value; }
  await waitFor(() => evaluate('document.title === "直播监控工作台" && typeof accounts !== "undefined" && accounts.length === 2'));
  await evaluate("(() => { const f=document.querySelector('#accountForm'); f.elements.id.value=accounts[0].id; f.elements.platform.value='douyin'; f.elements.name.value='测试抖音主号'; f.elements.url.value='https://live.douyin.com/10001'; f.requestSubmit(); })()");
  await waitFor(() => evaluate('accounts[0].url.endsWith("/10001")'));
  await evaluate("(() => { const f=document.querySelector('#accountForm'); f.elements.id.value=accounts[1].id; f.elements.platform.value='kuaishou'; f.elements.name.value='测试快手号'; f.elements.url.value='https://live.kuaishou.com/20002'; f.requestSubmit(); })()");
  await waitFor(() => evaluate('accounts[1].url.endsWith("/20002")'));
  await evaluate("(() => { const f=document.querySelector('#accountForm'); f.elements.id.value=''; f.elements.platform.value='douyin'; f.elements.name.value='测试活动号'; f.elements.url.value='https://live.douyin.com/30003'; f.requestSubmit(); })()");
  await waitFor(() => evaluate('accounts.length === 3 && document.querySelectorAll(".monitor-card").length === 3'));
  await evaluate("window.__files={}; Object.defineProperty(window,'showDirectoryPicker',{configurable:true,value:async()=>({name:'测试素材',getFileHandle:async name=>({createWritable:async()=>{const chunks=[];return{write:async chunk=>chunks.push(chunk),close:async()=>{window.__files[name]=new Blob(chunks)}}}})})}); navigator.mediaDevices.getDisplayMedia=async()=>{const canvas=document.createElement('canvas');canvas.width=320;canvas.height=180;canvas.getContext('2d').fillRect(0,0,320,180);return canvas.captureStream(10)}");
  await evaluate('document.querySelector("#folderSideButton").click()');
  await waitFor(() => evaluate('directory?.name === "测试素材"'));
  await evaluate('startRoom(accounts[0])');
  await waitFor(() => evaluate('runtime(accounts[0]).recording'));
  await evaluate("onRoomData({type:'roomData',platform:'douyin',url:'https://live.douyin.com/10001',at:Date.now(),playing:true,metrics:{online:'123',likes:'456',views:'789'},comments:[{text:'观众：你好',at:Date.now()}]},{tab:{id:101}})");
  await evaluate('startRoom(accounts[1])');
  await waitFor(() => evaluate('runtime(accounts[1]).recording'));
  await evaluate("onRoomData({type:'roomData',platform:'kuaishou',url:'https://live.kuaishou.com/20002',at:Date.now(),playing:true,metrics:{online:'321',likes:'654',views:'987'},comments:[{text:'观众：晚上好',at:Date.now()}]},{tab:{id:102}})");
  await evaluate('showPage("timeline"); document.querySelector("[data-action=star]").click()');
  if (!await evaluate('feed.some(item => item.starred)')) throw new Error('Highlight did not save');
  await new Promise((resolve) => setTimeout(resolve, 1200));
  await evaluate('stopRoom(accounts[0]); stopRoom(accounts[1])');
  await waitFor(() => evaluate('sessions.length === 2 && Object.keys(window.__files).length === 12'));
  const data = await evaluate('(async () => Promise.all(Object.keys(window.__files).filter(name => name.endsWith(".json")).map(async name => JSON.parse(await window.__files[name].text()))))()');
  if (data.some((item) => item.comments.length !== 1 || item.metrics.length < 2)) throw new Error('Recording timeline incomplete');
  if (!data.some((item) => item.comments.some((comment) => comment.starred))) throw new Error('Highlight missing from export');
  const videoSizes = await evaluate('Object.entries(window.__files).filter(([name]) => name.endsWith(".webm")).map(([name,file]) => file.size)');
  if (videoSizes.length !== 2 || videoSizes.some((size) => size < 100)) throw new Error('WebM output empty');
  const sections = await evaluate('(() => { const out={}; for (const [name,selector] of Object.entries({accounts:".account-row",library:".session-row",timeline:".timeline-row",analytics:".bar-row",logs:".log-row",settings:".rule-group"})) { showPage(name); out[name]=document.querySelectorAll(selector).length; } return out; })()');
  if (sections.accounts !== 3 || sections.library !== 2 || sections.timeline !== 2 || sections.analytics !== 3 || sections.logs < 1 || sections.settings !== 2) throw new Error('Section rendering incomplete: ' + JSON.stringify(sections));
  await evaluate('showPage("overview"); document.querySelector("#notice").hidden = true');
  await page('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  if (!await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')) throw new Error('Mobile layout overflows horizontally');
  await page('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1024, deviceScaleFactor: 1, mobile: false });
  const screenshot = await page('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  const preview = fileURLToPath(new URL('../新版界面预览.png', import.meta.url));
  await writeFile(preview, Buffer.from(screenshot.data, 'base64'));
  console.log(JSON.stringify({ ok: true, accounts: await evaluate('accounts.length'), sessions: data.length, comments: await evaluate('feed.length'), videoSizes, preview }));
} finally {
  for (const socket of sockets) socket.close();
  chrome.kill('SIGTERM');
  if (chrome.exitCode === null) await new Promise((resolve) => chrome.once('exit', resolve));
  await rm(profile, { recursive: true, force: true });
}
