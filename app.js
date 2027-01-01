/* 提瓦特词境 · offline vocabulary trainer
 * Data: window.TIYVAT_DATA (see data.js, generated from english/data by
 * english/pipeline/build_app_data.py).
 * Progress is local to this browser (localStorage); export/import is in 设置.
 */
(function () {
  'use strict';

  const DATA = window.TIYVAT_DATA;
  if (!DATA) {
    document.body.innerHTML = '<p style="padding:32px;font-family:sans-serif">未找到 data.js，请先运行 english/pipeline/build_app_data.py。</p>';
    return;
  }

  // ---------------------------------------------------------------------
  // Data maps
  // ---------------------------------------------------------------------
  const EX = new Map();
  const LEMMAS = new Map();
  const LEMMA_LIST = [];

  function exampleFromRow(r) {
    return {
      id: r[0], en: r[1], zh: r[2], citation: r[3], quality: r[4],
      confidence: r[5], curated: !!r[6], note: r[7], raw_path: r[8],
      raw_lines: r[9], zh_original: r[10]
    };
  }

  function mergeExamples(rows) {
    for (const r of (rows || [])) EX.set(r[0], exampleFromRow(r));
  }

  function mergeLemmas(rows) {
    for (const r of (rows || [])) {
      const item = LEMMAS.get(r[0]);
      if (!item) continue;
      item.count = r[1];
      item.forms = Array.isArray(r[2]) ? r[2] : [];
      item.ex_ids = Array.isArray(r[3]) ? r[3] : [];
      item.uk_ipa = r[4] || '';
      item.us_ipa = r[5] || '';
      item.senses = Array.isArray(r[6]) ? r[6] : [];
      item.audio_online = !!r[7];
      item.level = Number(r[8] || item.level);
      item.detailLoaded = true;
    }
  }

  // Light index first: library search/filter only needs lemma, count, forms
  // and level, so it is available without downloading the full details.
  for (const r of (DATA.lemma_index || [])) {
    const item = {
      lemma: r[0], count: r[1],
      forms: Array.isArray(r[2]) ? r[2] : [],
      ex_ids: null, uk_ipa: '', us_ipa: '', senses: [],
      audio_online: false, level: Number(r[3] || 4),
      chunk: r[4] || 'core', detailLoaded: false
    };
    LEMMAS.set(item.lemma, item);
    LEMMA_LIST.push(item);
  }
  mergeExamples(DATA.starter_examples || []);
  mergeLemmas(DATA.starter_lemmas || []);
  const LEVELS = Array.isArray(DATA.levels) ? DATA.levels : [];
  const LEVEL_BY_ID = new Map(LEVELS.map((lv) => [Number(lv.id), lv]));
  const FORM_MAP = new Map();
  for (const item of LEMMA_LIST) {
    for (const f of item.forms) FORM_MAP.set(f, item.lemma);
  }

  // Detailed records (definitions/IPA/examples) are split into small chunks
  // under data-parts/ and fetched on demand.
  const loadedChunks = new Set();
  const chunkPromises = new Map();

  function mergeChunk(id) {
    if (!id || loadedChunks.has(id)) return;
    const bank = window.TIYVAT_DETAILS || {};
    const detail = bank[id];
    if (!detail) return;
    loadedChunks.add(id);
    mergeExamples(detail.examples || []);
    mergeLemmas(detail.lemmas || []);
  }

  // Allows tests (and prefetched pages) to supply chunks before app.js runs.
  if (window.TIYVAT_DETAILS) {
    for (const id of Object.keys(window.TIYVAT_DETAILS)) mergeChunk(id);
  }

  function loadChunk(id) {
    if (!id || id === 'core' || loadedChunks.has(id)) return Promise.resolve();
    if (chunkPromises.has(id)) return chunkPromises.get(id);
    const promise = new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      script.src = 'data-parts/chunk-' + id + '.js';
      script.async = true;
      script.onload = function () {
        if (!(window.TIYVAT_DETAILS && window.TIYVAT_DETAILS[id])) {
          reject(new Error('词条数据文件内容为空'));
          return;
        }
        mergeChunk(id);
        resolve();
      };
      script.onerror = function () { reject(new Error('词条数据下载失败')); };
      const host = document.head || document.getElementsByTagName('head')[0] || document.body;
      host.appendChild(script);
    });
    chunkPromises.set(id, promise);
    promise.catch(function () { chunkPromises.delete(id); });
    return promise;
  }

  function ensureDetails(lemmas) {
    const ids = new Set();
    for (const w of lemmas) {
      const info = LEMMAS.get(w);
      if (info && !info.detailLoaded && info.chunk) ids.add(info.chunk);
    }
    if (!ids.size) return Promise.resolve();
    return Promise.all(Array.from(ids).map(loadChunk)).then(function () {});
  }
  const DEFAULT_DECK = (DATA.decks && DATA.decks[0] && DATA.decks[0].words ? DATA.decks[0].words : [])
    .filter((w) => LEMMAS.has(w));
  const DECK_META = (DATA.decks && DATA.decks[0]) || { name: '首批词表', description: '' };

  const STORAGE_KEY = 'tiyvat-vocab-state-v1';
  const DEFAULT_SETTINGS = { newPerDay: 20, tts: true, showConfidence: true };
  const INTERVALS = [
    10 * 60 * 1000,
    1 * 86400000,
    3 * 86400000,
    7 * 86400000,
    14 * 86400000,
    30 * 86400000,
    60 * 86400000,
    120 * 86400000,
    240 * 86400000
  ];

  // ---------------------------------------------------------------------
  // DOM
  // ---------------------------------------------------------------------
  const $ = (sel) => document.querySelector(sel);
  const els = {
    studyStats: $('#study-stats'),
    studyProgress: $('#study-progress'),
    cardArea: $('#card-area'),
    libSearch: $('#lib-search'),
    libFilters: $('#lib-filters'),
    libLevels: $('#lib-levels'),
    libLevelStatus: $('#lib-level-status'),
    libHint: $('#lib-hint'),
    libDeckCount: $('#lib-deck-count'),
    wordList: $('#word-list'),
    libMore: $('#lib-more'),
    settingsRoot: $('#settings-root'),
    modalRoot: $('#modal-root'),
    toast: $('#toast'),
    tabs: Array.from(document.querySelectorAll('.tab')),
    views: {
      study: $('#view-study'),
      library: $('#view-library'),
      settings: $('#view-settings')
    }
  };

  // ---------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------
  let storageOk = true;
  let S = loadState();
  const session = {
    queue: [], reviewCount: 0, newCount: 0, current: null,
    mode: null, revealed: false, userAnswer: ''
  };
  let currentView = 'study';
  let libFilter = 'deck';
  let libLevel = null;
  let libLimit = 60;
  let libQuery = '';
  let modalLemma = null;
  let toastTimer = null;

  function todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function sanitizeDeck(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const seen = new Set();
    for (const w of list) {
      if (typeof w !== 'string') continue;
      if (!LEMMAS.has(w) || seen.has(w)) continue;
      seen.add(w);
      out.push(w);
    }
    return out;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            deck: Array.isArray(parsed.deck) ? sanitizeDeck(parsed.deck) : DEFAULT_DECK.slice(),
            progress: parsed.progress && typeof parsed.progress === 'object' ? parsed.progress : {},
            settings: Object.assign({}, DEFAULT_SETTINGS, parsed.settings || {}),
            daily: parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : { date: todayStr(), newCount: 0 }
          };
        }
      }
    } catch (e) {
      storageOk = false;
    }
    return {
      deck: DEFAULT_DECK.slice(),
      progress: {},
      settings: Object.assign({}, DEFAULT_SETTINGS),
      daily: { date: todayStr(), newCount: 0 }
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(S));
    } catch (e) {
      storageOk = false;
    }
  }

  function ensureToday() {
    const today = todayStr();
    if (!S.daily || S.daily.date !== today) {
      S.daily = { date: today, newCount: 0 };
      saveState();
    }
  }

  // ---------------------------------------------------------------------
  // Utilities
  // ---------------------------------------------------------------------
  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function fmtNo(n) {
    return Number(n || 0).toLocaleString('zh-CN');
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
  }

  let currentAudio = null;

  function stopCurrentAudio() {
    if (currentAudio) {
      try { currentAudio.pause(); } catch (e) {}
      currentAudio = null;
    }
  }

  function speak(text, accent) {
    if (!S.settings.tts) {
      showToast('朗读已在设置中关闭');
      return;
    }
    if (!('speechSynthesis' in window)) {
      showToast('当前浏览器不支持语音朗读');
      return;
    }
    accent = accent === 'GB' ? 'GB' : 'US';
    try {
      stopCurrentAudio();
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text));
      const lang = accent === 'GB' ? 'en-GB' : 'en-US';
      u.lang = lang;
      u.rate = 0.95;
      u.pitch = 1.0;
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      const exact = voices.find((v) => (v.lang || '').replace('_', '-').toLowerCase().startsWith(lang.toLowerCase()));
      const fallback = voices.find((v) => /^en([-_]|$)/i.test(v.lang || ''));
      if (exact) {
        u.voice = exact;
      } else if (fallback) {
        u.voice = fallback;
        showToast((accent === 'GB' ? '英式' : '美式') + '语音不可用，暂用其他英文语音');
      }
      window.speechSynthesis.speak(u);
    } catch (e) {
      showToast('朗读失败：' + e.message);
    }
  }

  function playWord(word, accent) {
    if (!S.settings.tts) {
      showToast('朗读已在设置中关闭');
      return;
    }
    accent = accent === 'GB' ? 'GB' : 'US';
    const info = LEMMAS.get(word);
    try {
      if (info && info.audio_online && navigator.onLine !== false) {
        stopCurrentAudio();
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        const audio = new Audio('https://dict.youdao.com/dictvoice?audio=' + encodeURIComponent(word) + '&type=' + (accent === 'GB' ? 1 : 2));
        currentAudio = audio;
        let fellBack = false;
        const fallback = () => {
          if (!fellBack) {
            fellBack = true;
            speak(word, accent);
          }
        };
        audio.onerror = fallback;
        const p = audio.play();
        if (p && p.catch) p.catch(fallback);
        return;
      }
    } catch (e) {}
    speak(word, accent);
  }

  function relativeTime(ts) {
    const diff = ts - Date.now();
    if (diff <= 0) return '现在';
    const minutes = Math.ceil(diff / 60000);
    if (minutes < 60) return minutes + ' 分钟后';
    const hours = Math.ceil(diff / 3600000);
    if (hours < 24) return hours + ' 小时后';
    return Math.ceil(diff / 86400000) + ' 天后';
  }

  function normalizeAnswer(s) {
    return String(s || '').trim().toLowerCase().replace(/[’']/g, "'").replace(/[^a-z']/g, '');
  }

  // ---------------------------------------------------------------------
  // Example rendering
  // ---------------------------------------------------------------------
  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function wordRegex(forms) {
    const parts = Array.from(new Set(forms)).sort((a, b) => b.length - a.length).map(escapeRe);
    return new RegExp('\\b(?:' + parts.join('|') + ')(?:[\'’]s)?\\b', 'gi');
  }

  function renderSentence(text, forms, mode) {
    let re;
    try {
      re = wordRegex(forms);
    } catch (e) {
      return { html: esc(text), count: 0 };
    }
    let html = '';
    let last = 0;
    let count = 0;
    let m;
    while ((m = re.exec(text))) {
      count += 1;
      html += esc(text.slice(last, m.index));
      if (mode === 'mask') {
        html += '<span class="blank" aria-label="空格">＿＿＿＿</span>';
      } else {
        html += '<mark>' + esc(m[0]) + '</mark>';
      }
      last = m.index + m[0].length;
      if (m[0].length === 0) re.lastIndex += 1;
    }
    html += esc(text.slice(last));
    return { html, count };
  }

  function citeTitle(ex) {
    let t = '原文：' + (ex.raw_path || '');
    if (Array.isArray(ex.raw_lines) && ex.raw_lines.length === 2) {
      t += '（行 ' + ex.raw_lines[0] + '–' + ex.raw_lines[1] + '）';
    }
    return t;
  }

  function renderExampleFull(ex, info, opts) {
    opts = opts || {};
    const masked = !!opts.mask;
    const sent = renderSentence(ex.en, info.forms, masked ? 'mask' : 'highlight');
    const showTts = opts.showTts !== false;
    const showCitation = opts.showCitation !== false;
    const cite = showCitation
      ? '<div class="cite" title="' + esc(citeTitle(ex)) + '">——' + esc(ex.citation) + '</div>'
      : '';
    let conf = '';
    if (S.settings.showConfidence && ex.confidence && ex.confidence !== 'high') {
      const label = ex.confidence === 'medium' ? '中' : '低';
      conf = '<span class="badge warn" title="自动句对齐置信度：' + esc(ex.confidence) + '">对齐置信度：' + label + '</span>';
    }
    let note = '';
    if (ex.note) {
      note += '<div class="note"><span class="tag">学习用译文</span>' + esc(ex.note) + '</div>';
    }
    if (ex.zh_original) {
      note += '<div class="note"><span class="tag">原文中文</span>' + esc(ex.zh_original) + '</div>';
    }
    const tts = showTts
      ? '<span class="accent-buttons">'
        + '<button class="accent-btn" type="button" data-tts-example="' + esc(ex.id) + '" data-accent="GB" title="朗读例句（英式）" aria-label="朗读例句（英式）">英</button>'
        + '<button class="accent-btn" type="button" data-tts-example="' + esc(ex.id) + '" data-accent="US" title="朗读例句（美式）" aria-label="朗读例句（美式）">美</button>'
        + '</span>'
      : '';
    return '<div class="example-card">'
      + '<div class="sentence-row"><p class="sentence">' + sent.html + '</p>' + tts + '</div>'
      + '<p class="translation">' + esc(ex.zh) + '</p>'
      + '<div class="example-foot">' + cite + conf + '</div>'
      + note
      + '</div>';
  }

  function wordHead(lemma) {
    return '<div class="word-head"><h2 class="word">' + esc(lemma) + '</h2>'
      + '<span class="accent-buttons">'
      + '<button class="accent-btn" type="button" data-tts-word="' + esc(lemma) + '" data-accent="GB" title="英式发音" aria-label="英式发音">英</button>'
      + '<button class="accent-btn" type="button" data-tts-word="' + esc(lemma) + '" data-accent="US" title="美式发音" aria-label="美式发音">美</button>'
      + '</span></div>';
  }

  function renderWordInfo(info) {
    const parts = [];
    if (info.uk_ipa) parts.push('<span class="ipa-item"><span class="accent-label">英</span>' + esc(info.uk_ipa) + '</span>');
    if (info.us_ipa) parts.push('<span class="ipa-item"><span class="accent-label">美</span>' + esc(info.us_ipa) + '</span>');
    let html = '';
    if (parts.length) {
      html += '<div class="phonetics">' + parts.join('') + '</div>';
    } else {
      html += '<div class="phonetics muted">音标暂缺</div>';
    }
    if (info.senses && info.senses.length) {
      html += '<div class="senses">';
      for (const s of info.senses) {
        const pos = Array.isArray(s) ? s[0] : (s.pos || '');
        const meaning = Array.isArray(s) ? s[1] : (s.meaning || '');
        html += '<div class="sense"><span class="pos">' + esc(pos) + '</span>' + esc(meaning) + '</div>';
      }
      html += '</div>';
    } else {
      html += '<div class="senses muted">释义暂缺</div>';
    }
    return html;
  }

  function formsLine(info) {
    if (!info.forms || info.forms.length <= 1) return '';
    return '<p class="forms">词形：' + info.forms.map((f) => '<code>' + esc(f) + '</code>').join(' · ') + '</p>';
  }

  // ---------------------------------------------------------------------
  // Scheduling
  // ---------------------------------------------------------------------
  function computeStats() {
    ensureToday();
    const now = Date.now();
    const seen = new Set();
    let due = 0, learning = 0, mastered = 0, reviews = 0, newTotal = 0;
    for (const w of S.deck) {
      if (seen.has(w) || !LEMMAS.has(w)) continue;
      seen.add(w);
      const p = S.progress[w];
      if (!p) {
        newTotal += 1;
      } else {
        reviews += (p.reviews || 0);
        if (p.due <= now) due += 1;
        if ((p.stage || 0) >= 4) mastered += 1;
        else learning += 1;
      }
    }
    const remainingNew = Math.max(0, (S.settings.newPerDay || 20) - (S.daily.newCount || 0));
    const availableNew = Math.min(newTotal, remainingNew);
    return {
      deckSize: seen.size, due, newTotal, availableNew, remainingNew,
      learning, mastered, reviews
    };
  }

  function nextDueInDeck() {
    const now = Date.now();
    const seen = new Set();
    let next = Infinity;
    for (const w of S.deck) {
      if (seen.has(w) || !LEMMAS.has(w)) continue;
      seen.add(w);
      const p = S.progress[w];
      if (p && p.due > now) next = Math.min(next, p.due);
    }
    return Number.isFinite(next) ? next : null;
  }

  function buildQueue() {
    ensureToday();
    const now = Date.now();
    const due = [];
    const fresh = [];
    const seen = new Set();
    for (const w of S.deck) {
      if (seen.has(w) || !LEMMAS.has(w)) continue;
      seen.add(w);
      const p = S.progress[w];
      if (!p) fresh.push(w);
      else if (p.due <= now) due.push(w);
    }
    due.sort((a, b) => (S.progress[a].due || 0) - (S.progress[b].due || 0));
    const remainingNew = Math.max(0, (S.settings.newPerDay || 20) - (S.daily.newCount || 0));
    const queue = due.concat(fresh.slice(0, remainingNew));
    session.reviewCount = due.length;
    session.newCount = Math.min(fresh.length, remainingNew);
    session.queue = queue;
    session.current = queue.length ? queue[0] : null;
    session.mode = session.current ? (S.progress[session.current] ? 'review' : 'new') : null;
    session.revealed = false;
    session.userAnswer = '';
    renderStudy();
  }

  function revealCurrent() {
    if (!session.current || session.revealed) return;
    const input = document.getElementById('answer-input');
    session.userAnswer = input ? input.value : '';
    session.revealed = true;
    renderStudy();
  }

  function gradeCurrent(grade) {
    const lemma = session.current;
    if (!lemma || !LEMMAS.has(lemma)) return;
    const isNew = !S.progress[lemma];
    if (isNew) {
      ensureToday();
      S.daily.newCount = (S.daily.newCount || 0) + 1;
    }
    const p = S.progress[lemma] || { stage: 0, due: 0, lapses: 0, reviews: 0 };
    let stage = p.stage || 0;
    if (grade === 0) {
      stage = 0;
      p.lapses = (p.lapses || 0) + 1;
    } else if (grade === 1) {
      stage = Math.max(0, stage - 1);
    } else if (grade === 2) {
      stage = Math.min(stage + 1, INTERVALS.length - 1);
    } else if (grade === 3) {
      stage = Math.min(stage + 2, INTERVALS.length - 1);
    }
    p.stage = stage;
    p.due = Date.now() + INTERVALS[stage];
    p.last = Date.now();
    p.reviews = (p.reviews || 0) + 1;
    S.progress[lemma] = p;
    saveState();
    buildQueue();
  }

  // ---------------------------------------------------------------------
  // Study view
  // ---------------------------------------------------------------------
  function renderStudy() {
    const st = computeStats();
    els.studyStats.innerHTML =
      statCard(st.due, '待复习')
      + statCard(st.availableNew, '今日新词')
      + statCard(st.learning, '学习中')
      + statCard(st.mastered, '已掌握');

    const progressBits = [];
    progressBits.push('词表 <strong>' + fmtNo(st.deckSize) + '</strong> 词');
    if (session.current) {
      progressBits.push('本轮 <strong>' + session.queue.length + '</strong> 张（复习 ' + session.reviewCount + ' · 新词 ' + session.newCount + '）');
    }
    progressBits.push('今日新词 <strong>' + (S.daily.newCount || 0) + '</strong> / ' + (S.settings.newPerDay || 20));
    els.studyProgress.innerHTML = progressBits.map((s) => '<span>' + s + '</span>').join('');

    if (!session.current) {
      renderEmptyStudy(st);
      return;
    }
    const currentInfo = LEMMAS.get(session.current);
    if (currentInfo && !currentInfo.detailLoaded) {
      els.cardArea.innerHTML = '<div class="empty-state"><div class="emblem">◌</div><h3>正在加载词条…</h3>'
        + '<p>首次遇到该词，正在按需读取释义与例句。</p></div>';
      ensureDetails([session.current]).then(function () {
        if (session.current === currentInfo.lemma) renderStudy();
      }).catch(function (err) {
        if (session.current !== currentInfo.lemma) return;
        els.cardArea.innerHTML = '<div class="empty-state"><div class="emblem">⚠</div><h3>词条加载失败</h3>'
          + '<p>' + esc((err && err.message) || '网络异常') + '，请检查网络后重试。</p>'
          + '<button class="btn primary" type="button" data-action="retry-detail">重试</button></div>';
      });
      return;
    }
    if (session.mode === 'new') renderNewCard(session.current);
    else if (!session.revealed) renderReviewFront(session.current);
    else renderReviewAnswer(session.current);
  }

  function statCard(num, label) {
    return '<div class="stat"><div class="stat-num">' + fmtNo(num) + '</div><div class="stat-label">' + esc(label) + '</div></div>';
  }

  function renderEmptyStudy(st) {
    let html = '';
    if (st.deckSize === 0) {
      html = emptyState('◇', '词表还是空的', '去词库挑词，或恢复默认的首批词表。',
        '<button class="btn primary" type="button" data-go="library">去词库挑词</button>'
        + '<button class="btn ghost" type="button" data-action="restore-deck">恢复默认词表</button>');
    } else if (st.due === 0 && st.newTotal > 0 && st.availableNew === 0) {
      html = emptyState('✦', '今日新词已达标', '待复习卡片已清空，明天再继续。也可以调高每日新词上限。',
        '<button class="btn primary" type="button" data-go="library">去词库看看</button>'
        + '<button class="btn ghost" type="button" data-go="settings">调整学习节奏</button>');
    } else if (st.due === 0 && st.newTotal === 0) {
      const next = nextDueInDeck();
      const nextText = next ? '下一次复习：' + relativeTime(next) + '。' : '词表里的词都已掌握。';
      html = emptyState('✦', '本轮学习完成', '所有词条都在按计划复习中。' + nextText,
        '<button class="btn primary" type="button" data-go="library">去词库添加更多</button>'
        + '<button class="btn ghost" type="button" data-go="settings">查看设置</button>');
    } else {
      html = emptyState('◇', '本轮学习完成', '暂时没有需要复习的卡片。',
        '<button class="btn primary" type="button" data-go="library">去词库看看</button>');
    }
    els.cardArea.innerHTML = html;
  }

  function emptyState(emblem, title, text, actions) {
    return '<div class="empty-state"><div class="emblem">' + emblem + '</div><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>'
      + '<div class="empty-actions">' + (actions || '') + '</div></div>';
  }

  function renderNewCard(lemma) {
    const info = LEMMAS.get(lemma);
    const exs = info.ex_ids.map((id) => EX.get(id)).filter(Boolean);
    const first = exs[0] || null;
    const more = exs.slice(1);
    let body = '';
    if (first) {
      body += renderExampleFull(first, info, {});
    } else {
      body += '<p class="hint">这个词暂时没有可用的例句。</p>';
    }
    if (more.length) {
      body += '<details class="more"><summary>更多例句（' + more.length + '）</summary>'
        + more.map((e) => renderExampleFull(e, info, {})).join('') + '</details>';
    }
    let html = '<div class="card">'
      + '<div class="card-top"><span class="pill new">新词</span><span class="card-meta">语料中出现 ' + fmtNo(info.count) + ' 次</span></div>'
      + wordHead(lemma) + renderWordInfo(info) + formsLine(info)
      + body
      + '<div class="grade-row">'
      + '<button class="btn hard" type="button" data-grade="1">没把握</button>'
      + '<button class="btn primary" type="button" data-grade="2">记住了</button>'
      + '<button class="btn ghost" type="button" data-grade="3">已经会了</button>'
      + '</div>'
      + '<p class="hint">这是第一次遇到它：先读例句。选择“没把握”会在约 10 分钟后再出现；“记住了”安排在 1 天后复习。</p>'
      + '</div>';
    els.cardArea.innerHTML = html;
  }

  function reviewProgressMeta(p) {
    const stageText = ['10 分钟', '1 天', '3 天', '7 天', '14 天', '30 天', '60 天', '120 天', '240 天'][Math.min(p.stage || 0, 8)];
    return '阶段 ' + ((p.stage || 0) + 1) + '/9 · 已复习 ' + (p.reviews || 0) + ' 次 · 下次间隔 ' + stageText;
  }

  function renderReviewFront(lemma) {
    const info = LEMMAS.get(lemma);
    const p = S.progress[lemma] || {};
    const ex = info.ex_ids.length ? EX.get(info.ex_ids[0]) : null;
    let prompt;
    if (ex) {
      const masked = renderSentence(ex.en, info.forms, 'mask');
      prompt = '<div class="example-card prompt"><p class="sentence">' + masked.html + '</p>'
        + '<p class="translation">' + esc(ex.zh) + '</p></div>';
    } else {
      prompt = '<div class="example-card prompt"><p class="hint">这个词暂时没有语境例句，请直接回忆它的拼写。</p></div>';
    }
    const html = '<div class="card">'
      + '<div class="card-top"><span class="pill review">复习</span><span class="card-meta">' + esc(reviewProgressMeta(p)) + '</span></div>'
      + '<p class="hint" style="margin-top:12px">根据语境和中文翻译，回忆空格处是哪个英文词。</p>'
      + prompt
      + '<div class="reveal-row">'
      + '<input id="answer-input" class="answer-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入英文单词（可选），按 Enter 或点击“显示答案”">'
      + '<button class="btn primary" type="button" data-reveal="1">显示答案</button>'
      + '</div>'
      + '<p class="hint">空格数量 = 目标词在原句中的出现次数；写出原形或任一屈折形式都算对。</p>'
      + '</div>';
    els.cardArea.innerHTML = html;
    const input = document.getElementById('answer-input');
    if (input) {
      try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
    }
  }

  function renderReviewAnswer(lemma) {
    const info = LEMMAS.get(lemma);
    const p = S.progress[lemma] || {};
    const exs = info.ex_ids.map((id) => EX.get(id)).filter(Boolean);
    const first = exs[0] || null;
    const more = exs.slice(1);

    let feedback = '';
    const typed = session.userAnswer.trim();
    if (typed) {
      const ans = normalizeAnswer(typed);
      const ok = ans && (ans === info.lemma || info.forms.indexOf(ans) !== -1 || FORM_MAP.get(ans) === info.lemma);
      feedback = '<p class="feedback ' + (ok ? 'good' : 'bad') + '">'
        + (ok ? '✓ 答对了：' + esc(typed) : '你输入的是“' + esc(typed) + '”，正确答案是“' + esc(lemma) + '”')
        + '</p>';
    }

    let body = first ? renderExampleFull(first, info, {}) : '<p class="hint">没有可用的例句。</p>';
    if (more.length) {
      body += '<details class="more"><summary>更多例句（' + more.length + '）</summary>'
        + more.map((e) => renderExampleFull(e, info, {})).join('') + '</details>';
    }

    const html = '<div class="card">'
      + '<div class="card-top"><span class="pill review">复习</span><span class="card-meta">' + esc(reviewProgressMeta(p)) + '</span></div>'
      + wordHead(lemma) + renderWordInfo(info) + formsLine(info) + feedback + body
      + '<div class="grade-row">'
      + '<button class="btn forgot" type="button" data-grade="0">忘了</button>'
      + '<button class="btn hard" type="button" data-grade="1">模糊</button>'
      + '<button class="btn good" type="button" data-grade="2">记得</button>'
      + '<button class="btn easy" type="button" data-grade="3">太简单</button>'
      + '</div>'
      + '<p class="hint">按实际回忆情况选择；间隔会从 10 分钟逐步延长到 240 天。键盘：1 忘了 · 2 模糊 · 3 记得 · 4 太简单。</p>'
      + '</div>';
    els.cardArea.innerHTML = html;
  }

  // ---------------------------------------------------------------------
  // Library
  // ---------------------------------------------------------------------
  function levelInfo(id) {
    return LEVEL_BY_ID.get(Number(id)) || null;
  }

  function levelTag(id) {
    const lv = levelInfo(id);
    if (!lv) return '';
    return '<span class="level-tag level-' + lv.id + '">' + esc(lv.label) + '</span>';
  }

  function levelCounts() {
    const deckSet = new Set(S.deck);
    const counts = new Map();
    const added = new Map();
    for (const x of LEMMA_LIST) {
      counts.set(x.level, (counts.get(x.level) || 0) + 1);
      if (deckSet.has(x.lemma)) added.set(x.level, (added.get(x.level) || 0) + 1);
    }
    return { counts, added };
  }

  function renderLevelCards() {
    if (!els.libLevels) return;
    const { counts, added } = levelCounts();
    els.libLevels.innerHTML = LEVELS.map((lv) => {
      const total = counts.get(lv.id) || 0;
      const mine = added.get(lv.id) || 0;
      const active = libLevel === lv.id;
      const allAdded = total > 0 && mine === total;
      return '<article class="level-card' + (active ? ' active' : '') + '" data-level-card="' + lv.id + '">'
        + '<div class="level-card-top"><span class="level-no">Lv.' + lv.id + '</span><h4>' + esc(lv.label) + '</h4></div>'
        + '<p class="level-desc">' + esc(lv.desc || '') + '</p>'
        + '<p class="level-nums">共 ' + fmtNo(total) + ' 词 · 当前词表 <b>' + fmtNo(mine) + '</b></p>'
        + '<div class="level-actions">'
        + '<button class="btn ghost level-view-btn" type="button" data-level-view="' + lv.id + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + (active ? '正在查看' : '查看该级') + '</button>'
        + '<button class="btn primary" type="button" data-level-add="' + lv.id + '"' + (allAdded ? ' disabled' : '') + '>' + (allAdded ? '已全部加入' : '全部加入') + '</button>'
        + '</div>'
        + (mine
          ? '<button class="level-remove" type="button" data-level-remove="' + lv.id + '">已在词表 ' + fmtNo(mine) + ' 词 · 全部移除</button>'
          : '<span class="level-none">尚未加入当前词表</span>')
        + '</article>';
    }).join('');
    if (els.libLevelStatus) {
      const current = libLevel ? levelInfo(libLevel) : null;
      els.libLevelStatus.innerHTML = current
        ? '<span>当前范围：<b>' + esc(current.label) + '</b>层（' + fmtNo(counts.get(current.id) || 0) + ' 词）</span><button class="text-btn" type="button" data-level-clear="1">显示全部难度</button>'
        : '<span>当前范围：全部难度（' + fmtNo(LEMMA_LIST.length) + ' 词）</span>';
    }
  }

  function viewLevel(id) {
    const lv = levelInfo(id);
    if (!lv) return;
    libLevel = lv.id;
    libFilter = 'all';
    libQuery = '';
    if (els.libSearch) els.libSearch.value = '';
    libLimit = 60;
    renderLibrary();
  }

  function setLevelFilter(id) {
    const lv = id === null || id === undefined || id === '' ? null : levelInfo(id);
    libLevel = lv ? lv.id : null;
    libLimit = 60;
    renderLibrary();
    return libLevel;
  }

  function updateChips() {
    if (!els.libFilters) return;
    for (const b of els.libFilters.querySelectorAll('[data-filter]')) {
      b.classList.toggle('active', b.dataset.filter === libFilter);
    }
  }

  function filteredLemmas() {
    const q = libQuery.trim().toLowerCase();
    const deckSet = new Set(S.deck);
    let pool = libLevel ? LEMMA_LIST.filter((x) => x.level === libLevel) : LEMMA_LIST;
    if (libFilter === 'deck') pool = pool.filter((x) => deckSet.has(x.lemma));
    else if (libFilter === 'high') pool = pool.filter((x) => x.count >= 100);
    else if (libFilter === 'advanced') pool = pool.filter((x) => x.count >= 3 && x.count <= 60 && x.lemma.length >= 6);

    if (q) {
      const exactLemma = FORM_MAP.get(q) || (LEMMAS.has(q) ? q : null);
      pool = pool.filter((x) => x.lemma.indexOf(q) !== -1 || x.forms.some((f) => f.indexOf(q) !== -1));
      pool = pool.slice().sort((a, b) => {
        const score = (x) => {
          if (x.lemma === q) return 0;
          if (exactLemma && x.lemma === exactLemma) return 1;
          if (x.lemma.indexOf(q) === 0) return 2;
          return 3;
        };
        const d = score(a) - score(b);
        return d !== 0 ? d : b.count - a.count;
      });
    } else if (libFilter === 'deck') {
      const order = new Map(S.deck.map((w, i) => [w, i]));
      pool = pool.slice().sort((a, b) => (order.get(a.lemma) || 0) - (order.get(b.lemma) || 0));
    } else {
      pool = pool.slice().sort((a, b) => b.count - a.count);
    }
    return pool;
  }

  function renderLibrary() {
    const q = libQuery.trim().toLowerCase();
    const pool = filteredLemmas();
    const deckSet = new Set(S.deck);
    const currentLevel = libLevel ? levelInfo(libLevel) : null;
    renderLevelCards();
    els.libDeckCount.textContent = '当前词表 ' + fmtNo(S.deck.length) + ' 词 · 词库 ' + fmtNo(LEMMA_LIST.length) + ' 个可学词条';

    let hint = '';
    if (q) {
      hint = '搜索“' + q + '”：' + fmtNo(pool.length) + ' 个词条';
      if (!pool.length) hint += '。没有找到匹配项，请尝试英文原形或任一屈折形式。';
    } else if (libFilter === 'deck') {
      hint = '当前词表共 ' + S.deck.length + ' 词。点击单词查看例句与出处，点击右侧按钮管理词表。';
    } else if (libFilter === 'advanced') {
      hint = '进阶候选：语料出现 3–60 次且词长 ≥ 6 的单词，按出现次数排序。';
    } else if (libFilter === 'high') {
      hint = '高频词：语料出现 ≥ 100 次的单词。';
    } else if (currentLevel) {
      hint = '「' + currentLevel.label + '」层：' + (currentLevel.desc || '') + '。共 ' + fmtNo(currentLevel.count) + ' 个可学词条，按语料出现次数排序。';
    } else {
      hint = '全部可学词条（已排除专有名词、功能词），按语料出现次数排序。';
    }
    if (currentLevel && (q || libFilter !== 'all')) {
      hint += ' · 当前仅在「' + currentLevel.label + '」层内筛选。';
    }
    if (q && libFilter === 'all') hint += ' · 当前在“全部词库”中搜索。';
    els.libHint.textContent = hint;

    const rows = pool.slice(0, libLimit).map((x) => {
      const inDeck = deckSet.has(x.lemma);
      const extraForms = x.forms.filter((f) => f !== x.lemma);
      const formsText = extraForms.length
        ? ' · 词形 ' + extraForms.slice(0, 4).join(' / ') + (extraForms.length > 4 ? ' …' : '')
        : '';
      return '<div class="word-row">'
        + '<button class="word-link" type="button" data-word="' + esc(x.lemma) + '">'
        + '<span class="lemma">' + esc(x.lemma) + '</span>'
        + levelTag(x.level)
        + '<span class="word-meta">出现 ' + fmtNo(x.count) + ' 次' + esc(formsText) + '</span>'
        + '</button>'
        + '<button class="mini-btn ' + (inDeck ? 'on' : '') + '" type="button" data-toggle-word="' + esc(x.lemma) + '" title="' + (inDeck ? '点击从词表移除' : '加入当前词表') + '">' + (inDeck ? '已加入' : '＋ 加入') + '</button>'
        + '</div>';
    }).join('');

    if (!pool.length) {
      els.wordList.innerHTML = '<div class="empty-state"><div class="emblem">◇</div><h3>没有匹配的词</h3>'
        + '<p>搜索只匹配英文单词及词形（例如输入 wandering 会找到 wander）。</p></div>';
    } else {
      els.wordList.innerHTML = rows;
    }
    els.libMore.classList.toggle('hidden', pool.length <= libLimit);
    els.libMore.textContent = '加载更多（已显示 ' + Math.min(pool.length, libLimit) + ' / ' + fmtNo(pool.length) + '）';
    updateChips();
  }

  function addLevelAll(id) {
    const lv = levelInfo(id);
    if (!lv) return 0;
    const deckSet = new Set(S.deck);
    const pool = LEMMA_LIST
      .filter((x) => x.level === lv.id)
      .sort((a, b) => b.count - a.count);
    const toAdd = pool.filter((x) => !deckSet.has(x.lemma));
    if (!toAdd.length) {
      showToast('「' + lv.label + '」层所有单词都已在当前词表中');
      return 0;
    }
    const ok = window.confirm(
      '将「' + lv.label + '」层全部 ' + fmtNo(pool.length) + ' 个单词加入当前词表？\n\n'
      + '已在词表中 ' + fmtNo(pool.length - toAdd.length) + ' 个，本次新增 ' + fmtNo(toAdd.length) + ' 个。'
    );
    if (!ok) return 0;
    for (const x of toAdd) S.deck.push(x.lemma);
    saveState();
    if (currentView === 'library') renderLibrary();
    else if (currentView === 'study') buildQueue();
    showToast('已加入「' + lv.label + '」层 ' + fmtNo(toAdd.length) + ' 词，当前词表 ' + fmtNo(S.deck.length) + ' 词');
    return toAdd.length;
  }

  function removeLevelAll(id) {
    const lv = levelInfo(id);
    if (!lv) return 0;
    const target = new Set(LEMMA_LIST.filter((x) => x.level === lv.id).map((x) => x.lemma));
    const present = S.deck.filter((w) => target.has(w));
    if (!present.length) {
      showToast('当前词表中没有「' + lv.label + '」层的单词');
      return 0;
    }
    const ok = window.confirm(
      '从当前词表移除「' + lv.label + '」层 ' + fmtNo(present.length) + ' 个单词？\n\n'
      + '这些单词的学习进度会保留，之后可以再次加入。'
    );
    if (!ok) return 0;
    S.deck = S.deck.filter((w) => !target.has(w));
    saveState();
    if (currentView === 'library') renderLibrary();
    else if (currentView === 'study') buildQueue();
    showToast('已移除「' + lv.label + '」层 ' + fmtNo(present.length) + ' 词，学习进度已保留');
    return present.length;
  }

  function toggleWord(lemma) {
    if (!LEMMAS.has(lemma)) return;
    const idx = S.deck.indexOf(lemma);
    if (idx >= 0) {
      S.deck.splice(idx, 1);
      showToast('已从词表移除：' + lemma);
    } else {
      S.deck.push(lemma);
      showToast('已加入词表：' + lemma);
    }
    saveState();
    if (currentView === 'library') renderLibrary();
    if (currentView === 'study') buildQueue();
    if (modalLemma === lemma) renderModal();
  }

  function openWordModal(lemma) {
    if (!LEMMAS.has(lemma)) return;
    modalLemma = lemma;
    const info = LEMMAS.get(lemma);
    if (!info.detailLoaded) {
      els.modalRoot.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-label="' + esc(lemma) + '">'
        + '<div class="modal-head"><div><h2 class="modal-title">' + esc(lemma) + '</h2>'
        + '<p class="modal-sub">正在加载释义、音标与例句…</p></div>'
        + '<button class="icon-btn" type="button" data-close-modal="1" aria-label="关闭">✕</button></div></div>';
      els.modalRoot.classList.add('show');
      els.modalRoot.setAttribute('aria-hidden', 'false');
      ensureDetails([lemma]).then(function () {
        if (modalLemma === lemma) renderModal();
      }).catch(function (err) {
        if (modalLemma !== lemma) return;
        els.modalRoot.innerHTML = '<div class="modal" role="dialog" aria-modal="true">'
          + '<div class="modal-head"><div><h2 class="modal-title">' + esc(lemma) + '</h2>'
          + '<p class="modal-sub">词条加载失败：' + esc((err && err.message) || '网络异常') + '。请检查网络后关闭重试。</p></div>'
          + '<button class="icon-btn" type="button" data-close-modal="1" aria-label="关闭">✕</button></div></div>';
      });
      return;
    }
    renderModal();
    els.modalRoot.classList.add('show');
    els.modalRoot.setAttribute('aria-hidden', 'false');
  }

  function closeModal() {
    modalLemma = null;
    els.modalRoot.classList.remove('show');
    els.modalRoot.setAttribute('aria-hidden', 'true');
    els.modalRoot.innerHTML = '';
  }

  function renderModal() {
    if (!modalLemma) return;
    const info = LEMMAS.get(modalLemma);
    if (!info || !info.detailLoaded) return;
    const inDeck = S.deck.indexOf(modalLemma) !== -1;
    const exs = info.ex_ids.map((id) => EX.get(id)).filter(Boolean);
    const examplesHtml = exs.length
      ? exs.map((e) => renderExampleFull(e, info, {})).join('')
      : '<p class="hint">这个词暂时没有选中的例句。</p>';
    els.modalRoot.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-label="' + esc(modalLemma) + '">'
      + '<div class="modal-head">'
      + '<div><h2 class="modal-title">' + esc(modalLemma) + '</h2>'
      + '<p class="modal-sub">语料出现 ' + fmtNo(info.count) + ' 次 · 词形 ' + info.forms.map(esc).join(' / ') + ' · ' + levelTag(info.level) + '</p>'
      + renderWordInfo(info)
      + '</div>'
      + '<button class="icon-btn" type="button" data-close-modal="1" aria-label="关闭">✕</button>'
      + '</div>'
      + '<div class="modal-actions">'
      + '<button class="btn ' + (inDeck ? 'ghost' : 'primary') + '" type="button" data-toggle-word="' + esc(modalLemma) + '">' + (inDeck ? '从词表移除' : '加入词表') + '</button>'
      + '<span class="accent-buttons">'
      + '<button class="accent-btn" type="button" data-tts-word="' + esc(modalLemma) + '" data-accent="GB" title="英式发音" aria-label="英式发音">英</button>'
      + '<button class="accent-btn" type="button" data-tts-word="' + esc(modalLemma) + '" data-accent="US" title="美式发音" aria-label="美式发音">美</button>'
      + '</span>'
      + '</div>'
      + examplesHtml
      + '</div>';
  }

  // ---------------------------------------------------------------------
  // Settings / import-export
  // ---------------------------------------------------------------------
  function renderSettings() {
    const st = computeStats();
    const ds = DATA.meta.stats || {};
    const dict = ds.dictionary || {};
    const warning = storageOk ? '' : '<p class="badge warn">当前浏览器未允许 localStorage；进度可能不会持久保存，请用“导出进度”备份。</p>';
    els.settingsRoot.innerHTML = '<div class="panel-head"><div><h2>设置</h2><p class="sub">学习节奏、朗读、进度备份与语料说明。</p></div></div>'
      + '<div class="settings-grid">'
      + '<div class="setting-card"><h3>学习节奏</h3>'
      + '<div class="setting-line"><label for="set-new">每日新词上限</label><input id="set-new" type="number" min="5" max="100" step="5" value="' + (S.settings.newPerDay || 20) + '"></div>'
      + '<div class="setting-line"><label for="set-tts">朗读英文（单词与例句）</label><input id="set-tts" type="checkbox" ' + (S.settings.tts ? 'checked' : '') + '></div>'
      + '<div class="setting-line"><label for="set-conf">显示自动对齐置信度</label><input id="set-conf" type="checkbox" ' + (S.settings.showConfidence ? 'checked' : '') + '></div>'
      + '<p>复习间隔：10 分钟 → 1 天 → 3 天 → 7 天 → 14 天 → 30 天 → 60 天 → 120 天 → 240 天。选择“忘了”会回到 10 分钟阶段。</p>'
      + '<p>单词发音：有同源在线音频的词条优先播放有道英/美音频，其余或失败时使用系统语音；例句使用系统语音。</p>'
      + '</div>'
      + '<div class="setting-card"><h3>进度</h3>'
      + '<div class="stat-inline"><span>词表 <b>' + fmtNo(st.deckSize) + '</b></span><span>学习中 <b>' + fmtNo(st.learning) + '</b></span><span>已掌握 <b>' + fmtNo(st.mastered) + '</b></span><span>待复习 <b>' + fmtNo(st.due) + '</b></span><span>累计复习 <b>' + fmtNo(st.reviews) + '</b> 次</span></div>'
      + '<div class="setting-actions">'
      + '<button class="btn" type="button" data-action="export">导出进度</button>'
      + '<button class="btn" type="button" data-action="import">导入进度</button>'
      + '<input id="import-file" type="file" accept=".json,application/json" hidden>'
      + '</div>'
      + '<div class="setting-actions">'
      + '<button class="btn danger" type="button" data-action="reset-progress">重置学习进度</button>'
      + '<button class="btn" type="button" data-action="restore-deck">恢复默认词表</button>'
      + '</div>'
      + warning
      + '</div>'
      + '<div class="setting-card full"><h3>语料与出处</h3>'
      + '<p>例句来自本项目 1.0–1.6 原文库（raw/）的剧情任务与任务外文本。任务内文本标版本、活动、一级/二级任务与说话人；任务外文本不标版本，直接标书名/卷名、物品、生物、成就或角色信息等。角色语音和角色故事还带小标题。</p>'
      + '<div class="citation-demo">——1.0 歌仙之章 第一幕 若你困于无风之地，若你困于无风之地，斯坦利</div>'
      + '<div class="citation-demo">——遗迹守卫介绍</div>'
      + '<p>示例：unblemished（任务对白）与 detritus（任务外生物介绍）。像 detritus 例句中的“（它们）”属于学习用补译，单独存放在 annotations/ 中，不写入原文库；原文中文仍保留在例句数据里。</p>'
      + '<p>任务原文来源与版本见 raw/ 各文件；部分早期版本为非官方中英双语读本，尚未逐句与官方客户端核验。自动对齐置信度非“高”的例句会在卡片上标注“对齐置信度：中/低”，复习时可优先跳过可疑例句。</p>'
      + '<p>短语式例句（如 A rather exquisite wine cup used in pre-combat rituals.）在学习显示时改为小写开头并去掉句号；原始英文保存在 en_original 字段和 raw/ 中。</p>'
      + '<div class="stat-inline"><span>全库例句 <b>' + fmtNo(ds.examples_total || 0) + '</b></span><span>可学词条 <b>' + fmtNo(ds.lemmas_studyable || 0) + '</b></span><span>随应用打包例句 <b>' + fmtNo(ds.app_examples || 0) + '</b></span><span>首批词表 <b>' + fmtNo(ds.starter_words || 0) + '</b> 词</span></div>'
      + '<div class="stat-inline"><span>有词条释义 <b>' + fmtNo(dict.with_defs || 0) + '</b> / ' + fmtNo(dict.lemmas || 0) + '</span><span>英美音标均备 <b>' + fmtNo(dict.with_both_ipa || 0) + '</b> / ' + fmtNo(dict.lemmas || 0) + '</span><span>词典来源：有道（完整义项/主音标/发音）、ECDICT（补充释义/词性）、ipa-dict（备用音标）</span></div>'
      + '</div>'
      + '</div>';
  }

  function exportState() {
    const payload = { app: 'tiyvat-vocab', version: 1, exportedAt: new Date().toISOString(), state: S };
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'tiyvat-vocab-progress-' + todayStr() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('进度已导出');
    } catch (e) {
      showToast('导出失败：' + e.message);
    }
  }

  function handleImportFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        const inc = parsed && typeof parsed === 'object' && parsed.state && typeof parsed.state === 'object' ? parsed.state : parsed;
        if (!inc || typeof inc !== 'object' || !inc.progress || typeof inc.progress !== 'object') {
          throw new Error('文件格式不正确');
        }
        if (Array.isArray(inc.deck)) S.deck = sanitizeDeck(inc.deck);
        S.progress = inc.progress;
        S.settings = Object.assign({}, DEFAULT_SETTINGS, inc.settings || {});
        S.daily = inc.daily && typeof inc.daily === 'object' ? inc.daily : { date: todayStr(), newCount: 0 };
        ensureToday();
        saveState();
        renderSettings();
        showToast('进度已导入');
      } catch (e) {
        showToast('导入失败：' + e.message);
      }
    };
    reader.onerror = () => showToast('读取文件失败');
    reader.readAsText(file, 'utf-8');
  }

  // ---------------------------------------------------------------------
  // Navigation and events
  // ---------------------------------------------------------------------
  function switchView(name) {
    currentView = name;
    for (const tab of els.tabs) tab.classList.toggle('active', tab.dataset.view === name);
    for (const key of Object.keys(els.views)) els.views[key].classList.toggle('hidden', key !== name);
    if (name === 'study') buildQueue();
    else if (name === 'library') renderLibrary();
    else renderSettings();
  }

  function restoreDefaultDeck() {
    S.deck = DEFAULT_DECK.slice();
    saveState();
    showToast('已恢复默认词表');
    if (currentView === 'study') buildQueue();
    else if (currentView === 'library') renderLibrary();
    else renderSettings();
  }

  function resetProgress() {
    if (!window.confirm('确定重置全部学习进度吗？词表会保留，已掌握的记录会清空。')) return;
    S.progress = {};
    S.daily = { date: todayStr(), newCount: 0 };
    saveState();
    renderSettings();
    showToast('学习进度已重置');
  }

  function onDocumentClick(e) {
    const t = e.target;
    if (!(t instanceof Element)) return;

    const tab = t.closest('.tab');
    if (tab) { switchView(tab.dataset.view); return; }

    const ttsWord = t.closest('[data-tts-word]');
    if (ttsWord) {
      playWord(ttsWord.getAttribute('data-tts-word'), ttsWord.getAttribute('data-accent') || 'US');
      return;
    }

    const ttsEx = t.closest('[data-tts-example]');
    if (ttsEx) {
      const ex = EX.get(ttsEx.getAttribute('data-tts-example'));
      if (ex) speak(ex.en, ttsEx.getAttribute('data-accent') || 'US');
      return;
    }

    if (els.cardArea.contains(t)) {
      if (t.closest('[data-reveal]')) { revealCurrent(); return; }
      const grade = t.closest('[data-grade]');
      if (grade) { gradeCurrent(Number(grade.getAttribute('data-grade'))); return; }
      const go = t.closest('[data-go]');
      if (go) { switchView(go.getAttribute('data-go')); return; }
      const action = t.closest('[data-action]');
      if (action) {
        const actionName = action.getAttribute('data-action');
        if (actionName === 'restore-deck') { restoreDefaultDeck(); return; }
        if (actionName === 'retry-detail') { renderStudy(); return; }
      }
    }

    if (els.wordList.contains(t)) {
      const toggle = t.closest('[data-toggle-word]');
      if (toggle) { toggleWord(toggle.getAttribute('data-toggle-word')); return; }
      const word = t.closest('[data-word]');
      if (word) { openWordModal(word.getAttribute('data-word')); return; }
    }

    if (els.libLevels && els.libLevels.contains(t)) {
      const view = t.closest('[data-level-view]');
      if (view) { viewLevel(view.getAttribute('data-level-view')); return; }
      const add = t.closest('[data-level-add]');
      if (add) { addLevelAll(add.getAttribute('data-level-add')); return; }
      const remove = t.closest('[data-level-remove]');
      if (remove) { removeLevelAll(remove.getAttribute('data-level-remove')); return; }
    }

    if (els.libLevelStatus && els.libLevelStatus.contains(t)) {
      const clear = t.closest('[data-level-clear]');
      if (clear) { setLevelFilter(null); return; }
    }

    if (els.libFilters && els.libFilters.contains(t)) {
      const chip = t.closest('[data-filter]');
      if (chip) {
        libFilter = chip.getAttribute('data-filter');
        libLimit = 60;
        renderLibrary();
        return;
      }
    }

    if (els.modalRoot.contains(t)) {
      if (t === els.modalRoot || t.closest('[data-close-modal]')) { closeModal(); return; }
      const toggle = t.closest('[data-toggle-word]');
      if (toggle) { toggleWord(toggle.getAttribute('data-toggle-word')); return; }
    }

    if (els.settingsRoot.contains(t)) {
      const action = t.closest('[data-action]');
      if (!action) return;
      const name = action.getAttribute('data-action');
      if (name === 'export') exportState();
      else if (name === 'import') {
        const input = document.getElementById('import-file');
        if (input) input.click();
      } else if (name === 'reset-progress') resetProgress();
      else if (name === 'restore-deck') restoreDefaultDeck();
    }
  }

  function onDocumentChange(e) {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (els.settingsRoot.contains(t)) {
      if (t.id === 'set-new') {
        let n = Number(t.value);
        if (!Number.isFinite(n)) n = 20;
        n = Math.max(5, Math.min(100, Math.round(n)));
        t.value = n;
        S.settings.newPerDay = n;
        saveState();
        showToast('每日新词上限：' + n);
      } else if (t.id === 'set-tts') {
        S.settings.tts = !!t.checked;
        saveState();
      } else if (t.id === 'set-conf') {
        S.settings.showConfidence = !!t.checked;
        saveState();
      } else if (t.id === 'import-file') {
        handleImportFile(t.files && t.files[0]);
      }
    }
  }

  function onSearchInput() {
    libQuery = els.libSearch.value;
    if (libQuery.trim() && libFilter === 'deck') {
      libFilter = 'all';
    }
    libLimit = 60;
    renderLibrary();
  }

  function onDocumentKeydown(e) {
    if (currentView !== 'study' || modalLemma) return;
    const t = e.target;
    const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
    const editing = tag === 'input' || tag === 'textarea' || tag === 'select';
    if (editing) {
      if (e.key === 'Enter' && t.id === 'answer-input') {
        e.preventDefault();
        revealCurrent();
      }
      return;
    }
    if (!session.current) return;
    if (session.mode === 'review' && !session.revealed) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); revealCurrent(); }
      return;
    }
    if (session.revealed) {
      if (e.key === '1') { e.preventDefault(); gradeCurrent(0); }
      else if (e.key === '2') { e.preventDefault(); gradeCurrent(1); }
      else if (e.key === '3') { e.preventDefault(); gradeCurrent(2); }
      else if (e.key === '4') { e.preventDefault(); gradeCurrent(3); }
    }
    if (e.key === 'Escape') closeModal();
  }

  function init() {
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('change', onDocumentChange);
    document.addEventListener('keydown', onDocumentKeydown);
    els.libSearch.addEventListener('input', onSearchInput);
    els.libMore.addEventListener('click', () => { libLimit += 60; renderLibrary(); });
    window.addEventListener('beforeunload', () => {
      if ('speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    });
    updateChips();
    buildQueue();
  }

  // Small read/control hook for local testing and for power users who want to
  // script the trainer from the browser console. It is not used by the UI.
  window.__TIYVAT_APP__ = {
    state: S,
    session,
    buildQueue,
    switchView,
    toggleWord,
    openWordModal,
    closeModal,
    revealCurrent,
    gradeCurrent,
    renderLibrary,
    renderSettings,
    getFilteredLemmas: filteredLemmas,
    getLevels: function () {
      const { counts, added } = levelCounts();
      return LEVELS.map((lv) => Object.assign({}, lv, {
        count: counts.get(lv.id) || 0,
        inDeck: added.get(lv.id) || 0
      }));
    },
    viewLevel,
    setLevelFilter,
    addLevelAll,
    removeLevelAll,
    getLemmaLevel: function (lemma) {
      const info = LEMMAS.get(lemma);
      return info ? info.level : null;
    },
    setFilter: function (f) { libFilter = f; libLimit = 60; renderLibrary(); },
    setQuery: function (q) { libQuery = q; libLimit = 60; renderLibrary(); },
    restoreDefaultDeck,
    resetProgress,
    exportState,
    handleImportFile
  };

  init();
})();
