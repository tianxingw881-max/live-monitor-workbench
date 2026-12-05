(() => {
  const platform = location.hostname.includes('douyin.com') ? 'douyin' : 'kuaishou';
  const defaults = {
    douyin: {
      comments: '[data-e2e*="chat-message"], [class*="webcast-chatroom"] [class*="item"], [class*="chatroom"] [class*="message"], [class*="danmu"] [class*="item"]',
      online: '', likes: '', views: ''
    },
    kuaishou: {
      comments: '[class*="chat-list"] [class*="item"], [class*="chatList"] [class*="item"], [class*="comment-list"] [class*="item"], [class*="danmu"] [class*="item"]',
      online: '', likes: '', views: ''
    }
  };
  let rules = defaults[platform];
  const seenNodes = new WeakSet();
  const recent = new Map();
  let firstScan = true;
  let lastMetrics = '';
  let lastSent = 0;
  let timer;

  function safeSelect(selector) {
    if (!selector) return [];
    try { return [...document.querySelectorAll(selector)].slice(-120); }
    catch { return []; }
  }
  function clean(text) { return (text || '').replace(/\s+/g, ' ').trim(); }
  function readNumber(text) {
    const match = clean(text).match(/(\d[\d,.]*)(\s*[万亿wWkK]?)/);
    return match ? clean(match[0]) : '';
  }
  function fromSelector(selector) {
    const element = safeSelect(selector)[0];
    return element ? readNumber(element.textContent) : '';
  }
  function fromLabels(labels) {
    const candidates = document.querySelectorAll('span, p, strong, b, [aria-label], [title]');
    for (const element of candidates) {
      if (element.children.length > 2) continue;
      const value = clean(element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent);
      if (!value || value.length > 45) continue;
      for (const label of labels) {
        const index = value.indexOf(label);
        if (index < 0) continue;
        const after = readNumber(value.slice(index + label.length));
        if (after) return after;
        const before = readNumber(value.slice(0, index));
        if (before) return before;
        const parent = element.parentElement;
        if (parent && clean(parent.textContent).length < 45) {
          const found = readNumber(clean(parent.textContent).replace(label, ''));
          if (found) return found;
        }
      }
    }
    return '';
  }
  function metrics() {
    return {
      online: fromSelector(rules.online) || fromLabels(['在线人数', '在线观众', '人正在看', '人在看']),
      likes: fromSelector(rules.likes) || fromLabels(['点赞数', '点赞', '本场点赞']),
      views: fromSelector(rules.views) || fromLabels(['累计观看', '观看人次', '总观看'])
    };
  }
  function picturePlaying() {
    return [...document.querySelectorAll('video')].some((video) => !video.paused && !video.ended && video.readyState >= 2);
  }
  function scan() {
    const now = Date.now();
    const comments = [];
    for (const element of safeSelect(rules.comments)) {
      if (seenNodes.has(element)) continue;
      seenNodes.add(element);
      const text = clean(element.innerText || element.textContent);
      if (!text || text.length > 280 || firstScan) continue;
      const previous = recent.get(text) || 0;
      if (now - previous < 5000) continue;
      recent.set(text, now);
      comments.push({ text, at: now });
    }
    firstScan = false;
    for (const [key, at] of recent) if (now - at > 15000) recent.delete(key);
    const current = metrics();
    const playing = picturePlaying();
    const signature = JSON.stringify([current, playing]);
    if (comments.length || signature !== lastMetrics || now - lastSent > 5000) {
      lastMetrics = signature;
      lastSent = now;
      chrome.runtime.sendMessage({ type: 'roomData', platform, url: location.href, title: document.title, comments, metrics: current, playing, at: now }).catch(() => {});
    }
  }
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'requestScan') { scan(); return; }
    if (message.type !== 'setRules' || message.platform !== platform) return;
    rules = { ...defaults[platform], ...message.rules };
    firstScan = true;
    scan();
  });
  chrome.storage.local.get(['rules_' + platform]).then((value) => {
    rules = { ...rules, ...(value['rules_' + platform] || {}) };
    scan();
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(scan, 400);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    setInterval(scan, 3000);
  });
})();
