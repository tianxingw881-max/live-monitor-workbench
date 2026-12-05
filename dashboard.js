const PLATFORM = { douyin: '抖音', kuaishou: '快手' };
const RULE_FIELDS = { comments: '弹幕条目', online: '在线人数', likes: '点赞', views: '累计观看' };
const PAGE_NAMES = { overview: '监控总览', accounts: '监控账号', library: '录制素材', timeline: '评论时间轴', analytics: '数据分析', logs: '运行日志', settings: '采集设置' };
const $ = (id) => document.getElementById(id);
let accounts = [];
let sessions = [];
let feed = [];
let logs = [];
let directory = null;
let page = 'overview';
let platformFilter = 'all';
let noticeTimer;
let saveTimer;
let lastStatusStamp = 0;
const run = new Map();

function escapeHTML(value) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]); }
function clockTime(at) { return new Date(at).toLocaleTimeString('zh-CN', { hour12: false }); }
function dateTime(at) { return new Date(at).toLocaleString('zh-CN', { hour12: false }); }
function duration(ms) { const seconds = Math.max(0, Math.floor(ms / 1000)); return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, '0')).join(':'); }
function filenameTime(date) { const pad = (n) => String(n).padStart(2, '0'); return date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate()) + '_' + pad(date.getHours()) + pad(date.getMinutes()) + pad(date.getSeconds()); }
function id() { return crypto.randomUUID(); }
function notify(message, kind = '') { const node = $('notice'); node.textContent = message; node.className = 'notice ' + kind; node.hidden = false; clearTimeout(noticeTimer); noticeTimer = setTimeout(() => node.hidden = true, 6500); }
function addLog(message) { logs.unshift({ at: Date.now(), message }); logs = logs.slice(0, 150); scheduleSave(); if (page === 'logs') renderLogs(); }
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(() => chrome.storage.local.set({ accounts_v2: accounts.map(({ tabId, lastSeen, playing, metrics, ...rest }) => rest), sessions_v2: sessions.slice(0, 300), feed_v2: feed.slice(-1200), logs_v2: logs }).catch(() => {}), 350); }
function runtime(account) { if (!run.has(account.id)) run.set(account.id, { tabId: null, lastSeen: 0, playing: false, metrics: { online: '', likes: '', views: '' }, recording: false, saving: false, startAt: 0, endAt: 0, comments: [], samples: [], stream: null, recorder: null, writer: null, writeQueue: Promise.resolve(), error: null, base: '' }); return run.get(account.id); }
function status(account) { const r = runtime(account); if (r.recording) return { key: 'recording', text: r.saving ? '正在保存' : '正在录制' }; if (Date.now() - r.lastSeen < 15000) return r.playing ? { key: 'playing', text: '画面播放中' } : { key: 'connected', text: '直播页已连接' }; return { key: 'waiting', text: account.url ? '等待连接' : '待配置' }; }
function roomURL(account) { try { const url = new URL(account.url); return url.origin + url.pathname.replace(/\/$/, ''); } catch { return ''; } }
function accountName(account) { return account.name || PLATFORM[account.platform] + '直播间'; }
function empty(title, detail, button = '') { return '<div class="empty"><strong>' + title + '</strong><span>' + detail + '</span>' + button + '</div>'; }

function showPage(next) {
  if (!PAGE_NAMES[next]) return;
  page = next;
  document.querySelectorAll('.page').forEach((section) => section.classList.toggle('active', section.id === 'page-' + next));
  document.querySelectorAll('.nav').forEach((button) => button.classList.toggle('active', button.dataset.page === next));
  $('breadcrumb').textContent = PAGE_NAMES[next];
  renderAll();
}
function renderAll() {
  renderOverview();
  renderAccounts();
  renderLibrary();
  renderTimeline();
  renderAnalytics();
  renderLogs();
  $('folderSide').textContent = directory?.name || '未选择';
  $('folderSettings').textContent = directory ? '当前保存到：' + directory.name : '尚未选择保存文件夹。开始录制前请先选择。';
}
function renderOverview() {
  const recording = accounts.filter((a) => runtime(a).recording).length;
  const playing = accounts.filter((a) => status(a).key === 'playing').length;
  $('statAccounts').innerHTML = accounts.length + '<small>个</small>';
  $('statLive').innerHTML = playing + '<small>个</small>';
  $('statRecording').innerHTML = recording + '<small>路</small>';
  $('statSessions').innerHTML = sessions.length + '<small>场</small>';
  $('statAccountsDetail').textContent = '已启用 ' + accounts.length + ' 个账号';
  $('statRecordingDetail').textContent = recording ? '请保持工作台开启' : '等待开始录制';
  $('statSessionsDetail').textContent = feed.length + ' 条评论记录';
  $('navAccountCount').textContent = accounts.length;
  $('monitorCount').textContent = accounts.length;
  $('lastRefresh').textContent = lastStatusStamp ? '最近更新 · ' + clockTime(lastStatusStamp) : '等待直播页连接';
  const query = $('searchAccount').value.trim().toLowerCase();
  const statusFilter = $('statusFilter').value;
  const list = accounts.filter((account) => (platformFilter === 'all' || account.platform === platformFilter) && (statusFilter === 'all' || status(account).key === statusFilter) && (!query || (account.name + ' ' + account.url).toLowerCase().includes(query)));
  $('monitorGrid').innerHTML = list.length ? list.map(monitorCard).join('') : empty(accounts.length ? '没有符合条件的监控' : '从第一个直播间开始', accounts.length ? '试试更换平台或状态筛选。' : '添加抖音或快手直播间，开始记录现场。', accounts.length ? '' : '<button class="btn primary" data-action="add">＋ 添加监控</button>');
}
function monitorCard(account) {
  const r = runtime(account), state = status(account), metrics = r.metrics;
  const title = escapeHTML(accountName(account)), url = escapeHTML(account.url || '尚未填写直播间地址');
  const coverText = state.key === 'recording' ? 'RECORDING IN PROGRESS' : state.key === 'playing' ? 'LIVE PICTURE DETECTED' : 'WAITING FOR LIVE';
  return '<article class="monitor-card"><div class="monitor-cover ' + account.platform + ' ' + state.key + '"><div class="cover-top"><span class="platform-badge">' + (account.platform === 'douyin' ? '♪ ' : '▣ ') + PLATFORM[account.platform] + '</span><span class="status-badge ' + state.key + '">● ' + state.text + '</span></div><div class="cover-center"><div><span class="radar">' + (state.key === 'recording' ? '●' : '◷') + '</span><strong>' + coverText + '</strong></div></div><div class="cover-bottom"><span>' + (state.key === 'recording' ? '正在写入本机录像' : state.key === 'playing' ? '可开始录像与弹幕采集' : '打开直播间后读取可见数据') + '</span><span>' + (r.recording ? duration(Date.now() - r.startAt) : 'LOCAL') + '</span></div></div><div class="monitor-body"><div class="account-title"><span class="avatar">' + escapeHTML(title.slice(0, 1)) + '</span><div><strong>' + title + '</strong><small title="' + url + '">' + url + '</small></div></div><div class="card-metrics"><div><span>在线人数</span><strong>' + escapeHTML(metrics.online || '—') + '</strong></div><div><span>点赞</span><strong>' + escapeHTML(metrics.likes || '—') + '</strong></div><div><span>累计观看</span><strong>' + escapeHTML(metrics.views || '—') + '</strong></div></div><div class="card-actions"><button class="btn secondary" data-action="open" data-id="' + account.id + '">打开直播间</button><button class="btn ' + (r.recording ? 'danger' : 'primary') + '" data-action="' + (r.recording ? 'stop' : 'start') + '" data-id="' + account.id + '"' + (r.saving ? ' disabled' : '') + '>' + (r.recording ? '结束并保存' : '● 开始录制') + '</button><button class="btn ghost" data-action="edit" data-id="' + account.id + '">编辑</button></div></div></article>';
}
function renderAccounts() {
  $('accountList').innerHTML = accounts.length ? accounts.map((account) => '<div class="account-row"><span class="avatar">' + escapeHTML(accountName(account).slice(0, 1)) + '</span><div class="main-cell"><strong>' + escapeHTML(accountName(account)) + '</strong><small>' + escapeHTML(account.url || '尚未填写直播间地址') + '</small></div><span class="pill ' + account.platform + '">' + PLATFORM[account.platform] + '</span><span class="status-badge ' + status(account).key + '">● ' + status(account).text + '</span><div class="row-actions"><button data-action="open" data-id="' + account.id + '">打开</button><button data-action="edit" data-id="' + account.id + '">编辑</button><button class="danger" data-action="remove" data-id="' + account.id + '">删除</button></div></div>').join('') : empty('还没有监控账号', '点击右上角添加抖音或快手直播间。');
}
function renderLibrary() {
  $('sessionList').innerHTML = sessions.length ? sessions.map((session) => '<div class="session-row"><span class="session-icon">▣</span><div class="main-cell"><strong>' + escapeHTML(session.accountName) + ' · ' + dateTime(session.startAt) + '</strong><small>' + PLATFORM[session.platform] + ' · ' + duration(session.durationMs) + ' · ' + session.commentCount + ' 条弹幕 · ' + escapeHTML(session.base) + '.webm</small></div><span class="pill">' + (session.saved ? '已保存' : '保存失败') + '</span><div class="row-actions"><button data-action="preview" data-base="' + escapeHTML(session.base) + '">播放录像</button></div></div>').join('') : empty('录制完成的素材会出现在这里', '每场会同时保存 WebM、JSON、CSV、SRT 和 AI 阅读说明。');
}
function renderTimeline() {
  const current = $('timelineAccount').value;
  $('timelineAccount').innerHTML = '<option value="all">全部账号</option>' + accounts.map((a) => '<option value="' + a.id + '">' + escapeHTML(accountName(a)) + '</option>').join('');
  $('timelineAccount').value = accounts.some((a) => a.id === current) ? current : 'all';
  const query = $('searchComment').value.trim().toLowerCase();
  const only = $('onlyHighlights').checked;
  const shown = feed.filter((item) => ($('timelineAccount').value === 'all' || item.accountId === $('timelineAccount').value) && (!only || item.starred) && (!query || item.text.toLowerCase().includes(query))).slice(-300).reverse();
  $('timelineCount').textContent = feed.length + ' 条记录';
  $('timelineList').innerHTML = shown.length ? shown.map((item) => '<div class="timeline-row"><time>' + clockTime(item.at) + '</time><span class="source">' + escapeHTML(item.accountName) + '</span><span class="message">' + escapeHTML(item.text) + '</span><span class="offset">' + (item.offsetMs === null ? '未录制' : '录像 ' + duration(item.offsetMs)) + '</span><button class="star ' + (item.starred ? 'on' : '') + '" title="标记高光" data-action="star" data-id="' + item.id + '">' + (item.starred ? '★ 高光' : '☆ 标记') + '</button></div>').join('') : empty(feed.length ? '没有匹配的评论' : '弹幕会按时间出现在这里', feed.length ? '试试清除搜索或筛选条件。' : '打开直播间并保持工作台开启，页面出现的新弹幕会自动进入时间轴。');
}
function renderAnalytics() {
  const minutes = sessions.reduce((sum, item) => sum + item.durationMs, 0);
  const comments = sessions.reduce((sum, item) => sum + item.commentCount, 0);
  const starred = feed.filter((item) => item.starred).length;
  const counts = accounts.map((account) => ({ name: accountName(account), value: sessions.filter((session) => session.accountId === account.id).length }));
  const max = Math.max(1, ...counts.map((item) => item.value));
  $('analyticsContent').innerHTML = '<div class="analytics-grid"><div class="analytics-mini"><span>累计录制</span><strong>' + duration(minutes) + '</strong></div><div class="analytics-mini"><span>已归档弹幕</span><strong>' + comments + '</strong></div><div class="analytics-mini"><span>高光标记</span><strong>' + starred + '</strong></div></div><div class="analytics-panel"><h2>账号录制场次</h2>' + (counts.length ? counts.map((item) => '<div class="bar-row"><span>' + escapeHTML(item.name) + '</span><div class="bar-track"><i style="width:' + Math.round(item.value / max * 100) + '%"></i></div><strong>' + item.value + ' 场</strong></div>').join('') : '<p>添加监控账号并完成录制后，数据会显示在这里。</p>') + '</div>';
}
function renderLogs() { $('logList').innerHTML = logs.length ? logs.map((entry) => '<div class="log-row"><time>' + dateTime(entry.at) + '</time><p>' + escapeHTML(entry.message) + '</p></div>').join('') : empty('暂无运行记录', '打开直播间或开始录制后会留下操作记录。'); }

function editAccount(account) {
  const form = $('accountForm');
  form.reset();
  form.elements.id.value = account?.id || '';
  form.elements.platform.value = account?.platform || 'douyin';
  form.elements.name.value = account?.name || '';
  form.elements.url.value = account?.url || '';
  $('dialogTitle').textContent = account ? '编辑监控账号' : '添加监控账号';
  $('accountDialog').showModal();
  form.elements.name.focus();
}
function validURL(platform, raw) {
  try {
    const url = new URL(raw);
    const host = platform === 'douyin' ? 'douyin.com' : 'kuaishou.com';
    if (url.protocol !== 'https:' || !(url.hostname === host || url.hostname.endsWith('.' + host))) return '';
    return url.href;
  } catch { return ''; }
}
async function saveAccount(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const platform = form.elements.platform.value;
  const url = validURL(platform, form.elements.url.value.trim());
  if (!url) { notify('请填写对应平台的完整 https 直播间地址。', 'error'); return; }
  const existing = accounts.find((a) => a.id === form.elements.id.value);
  if (existing) { Object.assign(existing, { platform, name: form.elements.name.value.trim(), url }); addLog('更新监控账号：' + accountName(existing)); }
  else { const account = { id: id(), platform, name: form.elements.name.value.trim(), url }; accounts.push(account); addLog('添加监控账号：' + accountName(account)); }
  $('accountDialog').close();
  scheduleSave(); renderAll(); notify('监控账号已保存。', 'success');
}
async function openRoom(account) {
  if (!account?.url) { editAccount(account); return; }
  const url = validURL(account.platform, account.url);
  if (!url) { notify('直播间地址与平台不匹配，请编辑账号。', 'error'); return; }
  try {
    const tab = await chrome.tabs.create({ url });
    runtime(account).tabId = tab.id;
    addLog('打开直播间：' + accountName(account));
    notify('已打开 ' + accountName(account) + '。登录并进入直播画面后，返回工作台开始录制。');
  } catch (error) { notify('无法打开直播间：' + error.message, 'error'); }
}
function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('live-monitor-workspace', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('local');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function storeDirectory(handle) {
  const db = await database();
  await new Promise((resolve, reject) => { const transaction = db.transaction('local', 'readwrite'); transaction.objectStore('local').put(handle, 'directory'); transaction.oncomplete = resolve; transaction.onerror = () => reject(transaction.error); });
  db.close();
}
async function restoreDirectory() {
  try {
    const db = await database();
    const handle = await new Promise((resolve, reject) => { const request = db.transaction('local').objectStore('local').get('directory'); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
    db.close();
    if (handle && await handle.queryPermission({ mode: 'readwrite' }) === 'granted') { directory = handle; renderAll(); }
  } catch { /* A fresh workspace has no saved folder yet. */ }
}
async function chooseFolder() {
  if (!window.showDirectoryPicker) { notify('当前浏览器不支持选择保存文件夹。', 'error'); return; }
  try {
    directory = await window.showDirectoryPicker({ mode: 'readwrite', id: 'live-monitor' });
    storeDirectory(directory).catch(() => {});
    addLog('设置录像保存文件夹：' + directory.name);
    renderAll(); notify('已选择保存位置：' + directory.name, 'success');
  } catch (error) { if (error.name !== 'AbortError') notify('无法选择文件夹：' + error.message, 'error'); }
}
function sample(account, at = Date.now()) { const r = runtime(account); r.samples.push({ at: new Date(at).toISOString(), offsetMs: Math.max(0, at - r.startAt), ...r.metrics }); }
async function startRoom(account) {
  const r = runtime(account);
  if (!account.url) { editAccount(account); return; }
  if (!directory) { notify('请先选择录像保存文件夹。', 'error'); return; }
  if (r.recording || r.saving) return;
  let stream;
  try {
    // Keep this as the first awaited call after the button click.
    stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true, preferCurrentTab: false });
  } catch (error) { if (error.name !== 'NotAllowedError') notify('无法选择直播标签页：' + error.message, 'error'); return; }
  try {
    const base = account.platform + '_' + filenameTime(new Date()) + '_' + account.id.slice(0, 5);
    const handle = await directory.getFileHandle(base + '.webm', { create: true });
    const writer = await handle.createWritable();
    const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 3000000 } : {});
    Object.assign(r, { recording: true, saving: false, startAt: Date.now(), endAt: 0, base, stream, writer, recorder, writeQueue: Promise.resolve(), comments: [], samples: [], error: null });
    sample(account, r.startAt);
    recorder.ondataavailable = (event) => {
      if (!event.data.size) return;
      r.writeQueue = r.writeQueue.then(() => writer.write(event.data)).catch((error) => {
        r.error = error; notify('录像写入失败：' + error.message, 'error');
        if (recorder.state !== 'inactive') recorder.stop();
      });
    };
    recorder.onerror = (event) => { r.error = event.error || new Error('录制器出错'); notify('录制失败：' + r.error.message, 'error'); };
    recorder.onstop = () => finishRoom(account);
    stream.getVideoTracks()[0].addEventListener('ended', () => { if (recorder.state !== 'inactive') { r.endAt = Date.now(); recorder.stop(); } });
    recorder.start(1000);
    addLog('开始录制：' + accountName(account));
    renderAll(); notify('已开始录制 ' + accountName(account) + '。请确认分享的是对应直播标签页。', 'success');
  } catch (error) { stream.getTracks().forEach((track) => track.stop()); notify('无法开始录制：' + error.message, 'error'); }
}
function stopRoom(account) {
  const r = runtime(account);
  if (!r.recording || r.saving) return;
  r.saving = true; r.endAt = Date.now(); sample(account, r.endAt);
  if (r.recorder.state !== 'inactive') r.recorder.stop();
  renderAll(); notify('正在保存 ' + accountName(account) + '，请保持工作台开启。');
}
function csvCell(value) { return '"' + String(value ?? '').replaceAll('"', '""') + '"'; }
function csv(rows) { return rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'; }
function srtTime(ms) { const whole = Math.max(0, Math.floor(ms)); return duration(whole) + ',' + String(whole % 1000).padStart(3, '0'); }
async function writeText(name, content) { const handle = await directory.getFileHandle(name, { create: true }); const writer = await handle.createWritable(); await writer.write(content); await writer.close(); }
async function finishRoom(account) {
  const r = runtime(account);
  r.saving = true; r.endAt ||= Date.now();
  r.stream?.getTracks().forEach((track) => track.stop());
  let saved = false;
  try {
    await r.writeQueue;
    if (r.error) throw r.error;
    await r.writer.close();
    const data = {
      version: 2, accountId: account.id, accountName: accountName(account), platform: account.platform,
      roomUrl: account.url, videoFile: r.base + '.webm', startAt: new Date(r.startAt).toISOString(),
      endAt: new Date(r.endAt).toISOString(), durationMs: r.endAt - r.startAt,
      comments: r.comments, metrics: r.samples,
      timeNote: 'offsetMs 是相对本路录像开始的毫秒数；at 是本机实际时间。'
    };
    const commentCsv = csv([['现实时间', '录像毫秒', '录像时间', '高光', '弹幕内容'], ...r.comments.map((item) => [item.at, item.offsetMs, duration(item.offsetMs), item.starred ? '是' : '', item.text])]);
    const metricCsv = csv([['现实时间', '录像毫秒', '在线人数', '点赞', '累计观看'], ...r.samples.map((item) => [item.at, item.offsetMs, item.online, item.likes, item.views])]);
    const subtitles = r.comments.map((item, index) => (index + 1) + '\n' + srtTime(item.offsetMs) + ' --> ' + srtTime(Math.min(item.offsetMs + 3000, data.durationMs)) + '\n' + item.text.replace(/[\r\n]+/g, ' ') + '\n').join('\n');
    const guide = '# ' + accountName(account) + ' · 直播录制交付说明\n\n录像：' + r.base + '.webm\n数据：' + r.base + '.json\n弹幕：' + r.base + '_弹幕.csv / ' + r.base + '.srt\n观众数据：' + r.base + '_数据.csv\n\n录制开始：' + data.startAt + '\n录制结束：' + data.endAt + '\n时长：' + duration(data.durationMs) + '\n弹幕：' + r.comments.length + ' 条\n高光：' + r.comments.filter((item) => item.starred).length + ' 条\n\nCSV 和 JSON 中的 offsetMs 相对录像开头。两路录像可用各自的 startAt 对齐。\n\n请结合录像、弹幕、高光标记和观众数据寻找高互动片段；不要推测空白数据。\n';
    await Promise.all([writeText(r.base + '.json', JSON.stringify(data, null, 2)), writeText(r.base + '_弹幕.csv', commentCsv), writeText(r.base + '_数据.csv', metricCsv), writeText(r.base + '.srt', subtitles), writeText(r.base + '_给AI阅读.md', guide)]);
    saved = true;
    addLog('保存完成：' + r.base + '.webm');
    notify(accountName(account) + ' 的录像和时间轴已保存。', 'success');
  } catch (error) { addLog('保存失败：' + accountName(account) + ' · ' + error.message); notify('保存未完成：' + error.message + '。请检查文件夹权限和剩余空间。', 'error'); }
  finally {
    sessions.unshift({ id: id(), accountId: account.id, accountName: accountName(account), platform: account.platform, base: r.base, startAt: r.startAt, endAt: r.endAt, durationMs: r.endAt - r.startAt, commentCount: r.comments.length, saved });
    r.recording = false; r.saving = false; r.stream = null; r.recorder = null; r.writer = null;
    scheduleSave(); renderAll();
  }
}
function onRoomData(message, sender) {
  if (!sender.tab?.id || !PLATFORM[message.platform]) return;
  let account = accounts.find((item) => runtime(item).tabId === sender.tab.id);
  if (!account) account = accounts.find((item) => item.platform === message.platform && roomURL(item) === roomURL({ url: message.url }));
  if (!account) return;
  const r = runtime(account);
  r.tabId = sender.tab.id; r.lastSeen = Number(message.at) || Date.now(); r.playing = !!message.playing;
  r.metrics = message.metrics || r.metrics;
  lastStatusStamp = Date.now();
  for (const comment of message.comments || []) {
    const at = Number(comment.at) || Date.now();
    if (!comment.text?.trim()) continue;
    const item = { id: id(), accountId: account.id, accountName: accountName(account), platform: account.platform, at, text: comment.text.trim(), offsetMs: r.recording && at >= r.startAt ? at - r.startAt : null, sessionBase: r.recording ? r.base : null, starred: false };
    feed.push(item);
    if (r.recording && !r.saving && item.offsetMs !== null) r.comments.push({ ...item, at: new Date(at).toISOString() });
  }
  if (feed.length > 1200) feed = feed.slice(-1200);
  if (message.comments?.length) scheduleSave();
  renderOverview();
  if (page === 'timeline' && message.comments?.length) renderTimeline();
}

async function preview(base) {
  if (!directory) { notify('请先选择保存该场录像的文件夹。', 'error'); return; }
  try {
    const handle = await directory.getFileHandle(base + '.webm');
    const file = await handle.getFile();
    const player = $('videoPlayer');
    if (player.src.startsWith('blob:')) URL.revokeObjectURL(player.src);
    player.src = URL.createObjectURL(file);
    $('videoTitle').textContent = base + '.webm';
    $('videoDialog').showModal();
  } catch (error) { notify('未找到录像文件：' + error.message, 'error'); }
}
function downloadHighlights() {
  const highlights = feed.filter((item) => item.starred);
  if (!highlights.length) { notify('还没有标记高光弹幕。'); return; }
  const body = '# 直播高光清单\n\n' + highlights.map((item) => '- ' + dateTime(item.at) + ' | ' + item.accountName + ' | ' + (item.offsetMs === null ? '未录制' : '录像 ' + duration(item.offsetMs)) + ' | ' + item.text).join('\n') + '\n';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([body], { type: 'text/markdown;charset=utf-8' }));
  link.download = '直播高光清单_' + filenameTime(new Date()) + '.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  addLog('导出高光清单：' + highlights.length + ' 条');
}
function setupRules() {
  for (const platform of Object.keys(PLATFORM)) {
    const group = document.createElement('div'); group.className = 'rule-group';
    const title = document.createElement('h3'); title.textContent = PLATFORM[platform]; group.append(title);
    for (const [key, label] of Object.entries(RULE_FIELDS)) {
      const field = document.createElement('label'); field.textContent = label + ' CSS 选择器';
      const input = document.createElement('input'); input.id = 'rule-' + platform + '-' + key;
      input.placeholder = key === 'comments' ? '例如：[class*="chat"] [class*="item"]' : '留空使用页面文字识别';
      field.append(input); group.append(field);
    }
    const button = document.createElement('button'); button.className = 'btn secondary'; button.textContent = '保存' + PLATFORM[platform] + '规则';
    button.addEventListener('click', async () => {
      const rules = Object.fromEntries(Object.keys(RULE_FIELDS).map((key) => [key, $('rule-' + platform + '-' + key).value.trim()]));
      try { for (const selector of Object.values(rules)) if (selector) document.querySelector(selector); }
      catch { notify('CSS 选择器格式不正确。', 'error'); return; }
      await chrome.storage.local.set({ ['rules_' + platform]: rules });
      for (const account of accounts.filter((item) => item.platform === platform)) {
        const tabId = runtime(account).tabId;
        if (tabId) chrome.tabs.sendMessage(tabId, { type: 'setRules', platform, rules }).catch(() => {});
      }
      addLog('更新采集规则：' + PLATFORM[platform]);
      notify('采集规则已保存。', 'success');
    });
    group.append(button); $('rulesEditor').append(group);
    chrome.storage.local.get(['rules_' + platform]).then((saved) => {
      for (const [key, value] of Object.entries(saved['rules_' + platform] || {})) {
        const input = $('rule-' + platform + '-' + key);
        if (input) input.value = value;
      }
    });
  }
}
document.addEventListener('click', async (event) => {
  const navigation = event.target.closest('[data-page]');
  if (navigation) { showPage(navigation.dataset.page); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const action = button.dataset.action;
  const account = accounts.find((item) => item.id === button.dataset.id);
  if (action === 'add') editAccount();
  if (action === 'edit' && account) editAccount(account);
  if (action === 'open' && account) openRoom(account);
  if (action === 'start' && account) startRoom(account);
  if (action === 'stop' && account) stopRoom(account);
  if (action === 'remove' && account) {
    if (runtime(account).recording) { notify('请先结束该账号的录制。', 'error'); return; }
    if (confirm('删除监控账号“' + accountName(account) + '”？已保存的录像不会删除。')) {
      accounts = accounts.filter((item) => item.id !== account.id);
      run.delete(account.id);
      addLog('删除监控账号：' + accountName(account));
      scheduleSave(); renderAll();
    }
  }
  if (action === 'star') {
    const item = feed.find((entry) => entry.id === button.dataset.id);
    if (!item) return;
    item.starred = !item.starred;
    for (const r of run.values()) {
      const recorded = r.comments.find((entry) => entry.id === item.id);
      if (recorded) recorded.starred = item.starred;
    }
    scheduleSave(); renderTimeline(); renderAnalytics();
  }
  if (action === 'preview') preview(button.dataset.base);
});
document.querySelectorAll('#platformFilter button').forEach((button) => button.addEventListener('click', () => {
  platformFilter = button.dataset.filter;
  document.querySelectorAll('#platformFilter button').forEach((item) => item.classList.toggle('selected', item === button));
  renderOverview();
}));
for (const name of ['searchAccount', 'statusFilter']) $(name).addEventListener(name === 'statusFilter' ? 'change' : 'input', renderOverview);
for (const name of ['timelineAccount', 'searchComment', 'onlyHighlights']) $(name).addEventListener(name === 'searchComment' ? 'input' : 'change', renderTimeline);
for (const name of ['folderSideButton', 'libraryFolder', 'settingsFolder']) $(name).addEventListener('click', chooseFolder);
$('accountForm').addEventListener('submit', saveAccount);
$('closeDialog').addEventListener('click', () => $('accountDialog').close());
$('cancelDialog').addEventListener('click', () => $('accountDialog').close());
$('closeVideo').addEventListener('click', () => $('videoDialog').close());
$('videoDialog').addEventListener('close', () => { $('videoPlayer').pause(); if ($('videoPlayer').src.startsWith('blob:')) URL.revokeObjectURL($('videoPlayer').src); $('videoPlayer').removeAttribute('src'); });
$('exportHighlights').addEventListener('click', downloadHighlights);
$('refreshButton').addEventListener('click', () => {
  for (const account of accounts) {
    const tabId = runtime(account).tabId;
    if (tabId) chrome.tabs.sendMessage(tabId, { type: 'requestScan' }).catch(() => {});
  }
  renderAll(); notify('已请求直播页更新数据。');
});
$('clearLogs').addEventListener('click', () => { if (confirm('清空运行日志？')) { logs = []; scheduleSave(); renderLogs(); } });
$('helpButton').addEventListener('click', () => showPage('settings'));
chrome.runtime.onMessage.addListener((message, sender) => { if (message.type === 'roomData') onRoomData(message, sender); });
window.addEventListener('beforeunload', (event) => { if ([...run.values()].some((r) => r.recording || r.saving)) { event.preventDefault(); event.returnValue = ''; } });
setInterval(() => {
  $('clock').textContent = new Date().toLocaleString('zh-CN', { hour12: false });
  for (const account of accounts) { const r = runtime(account); if (r.recording && !r.saving && (!r.samples.length || Date.now() - new Date(r.samples.at(-1).at).getTime() >= 5000)) sample(account); }
  if (page === 'overview') renderOverview();
}, 1000);
(async () => {
  try {
    const saved = await chrome.storage.local.get(['accounts_v2', 'sessions_v2', 'feed_v2', 'logs_v2', 'url_douyin', 'url_kuaishou']);
    if (Array.isArray(saved.accounts_v2)) accounts = saved.accounts_v2;
    else {
      accounts = [
        { id: id(), platform: 'douyin', name: '抖音直播间', url: saved.url_douyin || '' },
        { id: id(), platform: 'kuaishou', name: '快手直播间', url: saved.url_kuaishou || '' }
      ];
      scheduleSave();
    }
    sessions = Array.isArray(saved.sessions_v2) ? saved.sessions_v2 : [];
    feed = Array.isArray(saved.feed_v2) ? saved.feed_v2 : [];
    logs = Array.isArray(saved.logs_v2) ? saved.logs_v2 : [];
  } catch { accounts = [{ id: id(), platform: 'douyin', name: '抖音直播间', url: '' }, { id: id(), platform: 'kuaishou', name: '快手直播间', url: '' }]; }
  setupRules(); renderAll(); restoreDirectory();
})();
