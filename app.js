(function () {
  // Day 1 was assigned to the previous calendar day, so today opens on Day 2.
  const courseStartDate = "2026-12-16";
  const todayKey = getDateKey();
  const courseDay = getCourseDayNumber();
  const lesson = window.LESSONS.find((item) => item.day === courseDay) || window.LESSONS[window.LESSONS.length - 1];
  const stateKey = `business-travel-english-${lesson.id}`;
  const globalStateKey = "business-travel-english-progress";
  const historyKey = "business-travel-english-history";
  const dailyPlanKey = `business-travel-english-daily-${todayKey}`;
  const dailyPlanVersion = 3;
  function normalizeTerm(value) {
    return String(value || "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }
  function wordKey(word) { return normalizeTerm(word?.[0]); }
  function unique(items) { return [...new Set(items)]; }
  function normalizeWordKeys(item, values) {
    if (!Array.isArray(values)) return [];
    return unique(values.map((value) => {
      const numericIndex = typeof value === "number" || (typeof value === "string" && /^\d+$/.test(value)) ? Number(value) : null;
      return numericIndex !== null ? wordKey(item.words[numericIndex]) : normalizeTerm(value);
    }).filter(Boolean));
  }
  function readStoredProgress(item) {
    const raw = JSON.parse(localStorage.getItem(`business-travel-english-${item.id}`) || "{}");
    return {
      masteredKeys: normalizeWordKeys(item, raw.masteredKeys ?? raw.mastered),
      reviewKeys: normalizeWordKeys(item, raw.reviewKeys ?? raw.review),
      quiz: raw.quiz
    };
  }
  const savedLesson = readStoredProgress(lesson);
  const savedGlobal = JSON.parse(localStorage.getItem(globalStateKey) || "{}");
  const state = {
    mastered: savedLesson.masteredKeys,
    review: savedLesson.reviewKeys,
    travel: savedGlobal.travel ?? savedLesson.travel ?? false,
    streak: Number(savedGlobal.streak ?? savedLesson.streak) || 0,
    lastCheckin: savedGlobal.lastCheckin ?? savedLesson.lastCheckin ?? "",
    quiz: savedLesson.quiz && savedLesson.quiz.date === todayKey ? savedLesson.quiz : createQuiz()
  };
  function validateStoredProgress() {
    window.LESSONS.forEach((item) => {
      const rawText = localStorage.getItem(`business-travel-english-${item.id}`);
      if (!rawText) return;
      const raw = JSON.parse(rawText);
      const normalized = readStoredProgress(item);
      const repaired = {masteredKeys: normalized.masteredKeys, reviewKeys: normalized.reviewKeys, quiz: raw.quiz};
      if (JSON.stringify(raw) !== JSON.stringify(repaired)) localStorage.setItem(`business-travel-english-${item.id}`, JSON.stringify(repaired));
    });
  }
  validateStoredProgress();
  const dailyPlan = loadOrCreateDailyPlan();
  const pronunciationCache = new Map();
  let preferredVoice = null;
  const $ = (selector) => document.querySelector(selector);
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[char]));

  function getCourseDayNumber(date = new Date()) {
    const [year, month, day] = courseStartDate.split("-").map(Number);
    const start = new Date(year, month - 1, day);
    const current = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    return Math.max(1, Math.floor((current - start) / 86400000) + 1);
  }

  function getDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  function formatHeroDate(date = new Date()) {
    return new Intl.DateTimeFormat("en-US", {weekday: "long", month: "short", day: "numeric"}).format(date).toUpperCase();
  }
  function getYesterdayKey() {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return getDateKey(yesterday);
  }
  function shuffle(items) {
    return [...items].sort(() => Math.random() - 0.5);
  }
  function createQuiz() {
    const indexes = shuffle(lesson.words.map((_, index) => index)).slice(0, 5);
    return {
      date: todayKey,
      current: 0,
      score: 0,
      selected: null,
      completed: false,
      questions: indexes.map((wordIndex, questionIndex) => {
        const distractors = shuffle(lesson.words.map((_, index) => index).filter((index) => index !== wordIndex)).slice(0, 3);
        return { wordIndex, type: questionIndex % 2 === 0 ? "meaning" : "word", options: shuffle([wordIndex, ...distractors]) };
      })
    };
  }
  function readLessonProgress(item) {
    if (item.id === lesson.id) return state;
    return readStoredProgress(item);
  }
  function getMasteredKeys(item) {
    const progress = readLessonProgress(item);
    return Array.isArray(progress.masteredKeys) ? progress.masteredKeys : normalizeWordKeys(item, progress.mastered);
  }
  function getReviewKeys(item) {
    const progress = readLessonProgress(item);
    return Array.isArray(progress.reviewKeys) ? progress.reviewKeys : normalizeWordKeys(item, progress.review);
  }
  function getMasteredIndexes(item) {
    const mastered = new Set(getMasteredKeys(item));
    return item.words.map((word, index) => mastered.has(wordKey(word)) ? index : null).filter((index) => index !== null);
  }
  function getWordEntries(items = window.LESSONS.filter((item) => item.day <= courseDay)) {
    return items.flatMap((item) => item.words.map((word, index) => ({lessonId: item.id, lessonDay: item.day, lessonTitle: item.title, index, word})));
  }
  function getEntryLesson(entry) { return window.LESSONS.find((item) => item.id === entry.lessonId); }
  function isEntryMastered(entry) {
    const item = getEntryLesson(entry);
    return item ? getMasteredKeys(item).includes(wordKey(entry.word)) : false;
  }
  function isEntryInReview(entry) {
    const item = getEntryLesson(entry);
    return item ? getReviewKeys(item).includes(wordKey(entry.word)) : false;
  }
  function rotate(items, offset) {
    if (!items.length) return [];
    const start = offset % items.length;
    return [...items.slice(start), ...items.slice(0, start)];
  }
  function createDailyPlan() {
    const activeLessonIsNew = lesson.day === courseDay;
    const availableEntries = getWordEntries(window.LESSONS.filter((item) => item.day <= courseDay));
    const currentEntries = getWordEntries([lesson]);
    const pastEntries = availableEntries.filter((entry) => entry.lessonDay < lesson.day);
    const seenBeforeCurrent = new Set(pastEntries.map((entry) => wordKey(entry.word)));
    const selected = [];
    const selectedTerms = new Set();
    const add = (entry, category) => {
      const key = wordKey(entry.word);
      if (selectedTerms.has(key)) return false;
      selectedTerms.add(key);
      selected.push({...entry, category});
      return true;
    };
    const unmasteredSource = activeLessonIsNew ? pastEntries : availableEntries;
    const unmastered = rotate(unmasteredSource.filter((entry) => !isEntryMastered(entry)), courseDay * 7);
    unmastered.slice(0, 10).forEach((entry) => add(entry, "unmastered"));
    if (selected.filter((entry) => entry.category === "unmastered").length < 10) {
      unmastered.slice(10).forEach((entry) => {
        if (selected.filter((item) => item.category === "unmastered").length < 10) add(entry, "unmastered");
      });
    }

    const reviewPool = rotate(availableEntries.filter((entry) => isEntryInReview(entry) && !selectedTerms.has(wordKey(entry.word))), courseDay * 11);
    reviewPool.slice(0, 15).forEach((entry) => add(entry, "review"));

    const newPool = rotate(activeLessonIsNew ? currentEntries.filter((entry) => !seenBeforeCurrent.has(wordKey(entry.word)) && !isEntryMastered(entry) && !isEntryInReview(entry) && !selectedTerms.has(wordKey(entry.word))) : [], courseDay * 13);
    newPool.slice(0, 25).forEach((entry) => add(entry, "new"));
    newPool.slice(25).forEach((entry) => { if (selected.length < 50) add(entry, "new"); });
    return selected.slice(0, 50);
  }
  function resolveDailyPlan(rawPlan) {
    const records = Array.isArray(rawPlan) ? rawPlan : rawPlan?.plan;
    if (!Array.isArray(records)) return null;
    const seenTerms = new Set();
    const restored = records.map((entry) => {
      const item = window.LESSONS.find((candidate) => candidate.id === entry.lessonId);
      const word = item?.words?.[entry.index];
      if (!item || !word || !["unmastered", "review", "new"].includes(entry.category)) return null;
      const term = wordKey(word);
      if (seenTerms.has(term)) return null;
      seenTerms.add(term);
      return {...entry, lessonDay: item.day, lessonTitle: item.title, word};
    }).filter(Boolean);
    if (restored.length !== records.length) return null;
    const priorTerms = new Set(getWordEntries(window.LESSONS.filter((item) => item.day < lesson.day)).map((entry) => wordKey(entry.word)));
    const hasInvalidNewWord = restored.some((entry) => entry.category === "new" && (lesson.day !== courseDay || priorTerms.has(wordKey(entry.word))));
    const hasInvalidReviewWord = restored.some((entry) => entry.category === "review" && !isEntryInReview(entry));
    if (hasInvalidNewWord || hasInvalidReviewWord) return null;
    return restored;
  }
  function loadOrCreateDailyPlan() {
    const saved = JSON.parse(localStorage.getItem(dailyPlanKey) || "null");
    const restored = saved?.version === dailyPlanVersion ? resolveDailyPlan(saved) : null;
    if (restored?.length) return restored;
    const plan = createDailyPlan();
    localStorage.setItem(dailyPlanKey, JSON.stringify({version: dailyPlanVersion, plan: plan.map(({lessonId, index, category}) => ({lessonId, index, category}))}));
    return plan;
  }
  function recordHistorySnapshot() {
    const history = JSON.parse(localStorage.getItem(historyKey) || "{}");
    history[lesson.id] = {day: lesson.day, title: lesson.title, mastered: state.mastered.length, total: lesson.words.length, quizScore: state.quiz.completed ? state.quiz.score : null, updatedAt: todayKey};
    localStorage.setItem(historyKey, JSON.stringify(history));
  }
  function save() {
    localStorage.setItem(stateKey, JSON.stringify({masteredKeys: unique(state.mastered), reviewKeys: unique(state.review), quiz: state.quiz}));
    localStorage.setItem(globalStateKey, JSON.stringify({streak: state.streak, lastCheckin: state.lastCheckin, travel: state.travel}));
    recordHistorySnapshot();
  }
  function showToast(message) { const toast = $("#toast"); toast.textContent = message; toast.classList.add("show"); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove("show"), 1800); }
  function selectPreferredVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices().filter((voice) => /^en[-_]/i.test(voice.lang));
    const preferredNames = ["Samantha", "Alex", "Karen", "Daniel", "Moira", "Google US English", "Google UK English", "Microsoft Jenny Online", "Microsoft Aria Online", "Microsoft Jenny", "Microsoft Aria"];
    const score = (voice) => { const name = voice.name.toLowerCase(); const index = preferredNames.findIndex((preferred) => name.includes(preferred.toLowerCase())); return index === -1 ? 99 : index; };
    preferredVoice = voices.sort((a, b) => score(a) - score(b))[0] || voices.find((voice) => voice.lang.toLowerCase().startsWith("en-us")) || voices[0] || null;
    return preferredVoice;
  }
  function speak(text, rate = 0.88, pitch = 1) {
    if (!("speechSynthesis" in window)) { showToast("当前浏览器不支持语音播放"); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = preferredVoice || selectPreferredVoice();
    if (voice) { utterance.voice = voice; utterance.lang = voice.lang; } else utterance.lang = "en-US";
    utterance.rate = rate;
    utterance.pitch = pitch;
    window.speechSynthesis.speak(utterance);
  }
  const dictionaryKey = "business-travel-dictionary-widget";
  let dictionaryOpen = false;
  function localDictionaryMatch(term) {
    const normalized = term.toLowerCase();
    return lesson.words.find((word) => word[0].toLowerCase() === normalized) || lesson.words.find((word) => word.join(" ").toLowerCase().includes(normalized));
  }
  function normalizeGlossaryTerm(term) { return term.trim().toLowerCase().replace(/[\s，。！？、,.!?]/g, ""); }
  function findDomainGlossaryTerm(term) {
    const normalized = normalizeGlossaryTerm(term);
    return (window.DOMAIN_GLOSSARY || []).find((item) => item.aliases.some((alias) => normalizeGlossaryTerm(alias) === normalized));
  }
  function renderCuratedTranslation(term, item) {
    $("#dictionaryStatus").textContent = "中文 → English · 专业词库表达";
    $("#dictionaryResult").innerHTML = `<div class="dictionary-translation"><span>中文</span><strong>${escapeHtml(term)}</strong><b>→</b><span>推荐表达</span><strong>${escapeHtml(item.en)}</strong><button class="dictionary-audio" id="translationAudioButton" type="button">🔊 朗读</button></div><div class="dictionary-alternatives"><span>可替代表达</span>${item.alternatives.map((alternative) => `<b>${escapeHtml(alternative)}</b>`).join("")}</div><p class="dictionary-translation-note">${escapeHtml(item.note)}</p>`;
    $("#translationAudioButton").addEventListener("click", () => speak(item.en));
  }
  function normalizeAudioUrl(url) { return url ? (url.startsWith("//") ? `https:${url}` : url) : ""; }
  function playAudioUrl(url, fallbackText) {
    const player = new Audio(url);
    player.preload = "auto";
    player.play().catch(() => speak(fallbackText, 0.8, 1));
  }
  async function playAudioText(word) {
    if (pronunciationCache.has(word)) { playAudioUrl(pronunciationCache.get(word), word); return; }
    showToast("正在加载原声...");
    try {
      const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`);
      if (!response.ok) throw new Error("pronunciation lookup failed");
      const data = await response.json();
      const audio = normalizeAudioUrl(data[0]?.phonetics?.find((item) => item.audio)?.audio || "");
      if (!audio) throw new Error("pronunciation audio unavailable");
      pronunciationCache.set(word, audio);
      playAudioUrl(audio, word);
    } catch (error) {
      showToast("在线原声暂不可用，使用自然朗读");
      speak(word, 0.8, 1);
    }
  }
  function playWordPronunciation(index) { return playAudioText(lesson.words[index][0]); }
  function isChineseText(text) { return /[\u3400-\u9fff]/.test(text); }
  function renderTranslationResult(term, data) {
    const translated = data.responseData?.translatedText || "";
    const local = localDictionaryMatch(term);
    if (!translated) throw new Error("empty translation result");
    $("#dictionaryStatus").textContent = "中文 → English · 可拖动顶部移动浮窗";
    $("#dictionaryResult").innerHTML = `<div class="dictionary-translation"><span>中文</span><strong>${escapeHtml(term)}</strong><b>→</b><span>English</span><strong>${escapeHtml(translated)}</strong><button class="dictionary-audio" id="translationAudioButton" type="button">🔊 朗读</button></div>${local ? `<div class="dictionary-local-match"><span>词库匹配</span><strong>${escapeHtml(local[0])}</strong><em>${escapeHtml(local[1])} · ${escapeHtml(local[2])}</em><p>${escapeHtml(local[3])}</p></div>` : ""}<p class="dictionary-translation-note">机器翻译结果适合作为表达参考，正式商务场景请结合上下文确认。</p>`;
    $("#translationAudioButton").addEventListener("click", () => speak(translated));
  }
  function renderDictionaryError(term) {
    const local = localDictionaryMatch(term);
    if (local) {
      $("#dictionaryStatus").textContent = "在线词典暂时不可用，已显示本地词库结果";
      $("#dictionaryResult").innerHTML = `<div class="dictionary-word"><strong>${escapeHtml(local[0])}</strong><span>${escapeHtml(local[1])}</span></div><p class="dictionary-meaning">${escapeHtml(local[2])}</p><p class="dictionary-example">${escapeHtml(local[3])}</p>`;
    } else {
      $("#dictionaryStatus").textContent = "未找到结果，请检查拼写或换一个英文词";
      $("#dictionaryResult").innerHTML = `<p class="dictionary-hint">没有找到 “${escapeHtml(term)}”。</p>`;
    }
  }
  function renderDictionaryResult(entry) {
    const phonetic = entry.phonetic || entry.phonetics?.find((item) => item.text)?.text || "";
    const audio = normalizeAudioUrl(entry.phonetics?.find((item) => item.audio)?.audio || "");
    const meanings = (entry.meanings || []).slice(0, 3).map((meaning) => `<div class="dictionary-definition"><span class="dictionary-pos">${escapeHtml(meaning.partOfSpeech || "")}</span>${(meaning.definitions || []).slice(0, 2).map((definition) => `<p>${escapeHtml(definition.definition)}${definition.example ? `<br><em>“${escapeHtml(definition.example)}”</em>` : ""}</p>`).join("")}</div>`).join("");
    $("#dictionaryStatus").textContent = "在线词典结果 · 可拖动顶部移动浮窗";
    $("#dictionaryResult").innerHTML = `<div class="dictionary-word"><strong>${escapeHtml(entry.word || "")}</strong>${phonetic ? `<span>${escapeHtml(phonetic)}</span>` : ""}${audio ? `<button class="dictionary-audio" id="dictionaryAudioButton" type="button">🔊 发音</button>` : ""}</div>${meanings || `<p class="dictionary-hint">暂时没有详细释义。</p>`}${entry.sourceUrls?.[0] ? `<a class="dictionary-source" href="${escapeHtml(entry.sourceUrls[0])}" target="_blank" rel="noreferrer">查看词源</a>` : ""}`;
    if (audio) $("#dictionaryAudioButton").addEventListener("click", () => playAudioUrl(audio, entry.word || ""));
  }
  async function lookupDictionary(term) {
    const cleaned = term.trim().toLowerCase();
    if (!cleaned) { $("#dictionaryStatus").textContent = "请输入要查询的中文或英文词汇"; return; }
    $("#dictionaryStatus").textContent = "正在查询...";
    $("#dictionaryResult").innerHTML = `<p class="dictionary-loading">正在查找 “${escapeHtml(cleaned)}”...</p>`;
    try {
      const curated = isChineseText(cleaned) ? findDomainGlossaryTerm(term) : null;
      if (curated) { renderCuratedTranslation(term.trim(), curated); return; }
      const endpoint = isChineseText(cleaned)
        ? `https://api.mymemory.translated.net/get?q=${encodeURIComponent(term.trim())}&langpair=zh-CN|en&mt=1`
        : `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleaned)}`;
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error("dictionary lookup failed");
      const data = await response.json();
      if (isChineseText(cleaned)) {
        renderTranslationResult(term.trim(), data);
      } else {
        if (!Array.isArray(data) || !data[0]) throw new Error("empty dictionary result");
        renderDictionaryResult(data[0]);
      }
    } catch (error) {
      renderDictionaryError(cleaned);
    }
  }
  function setDictionaryPosition(left, top) {
    const widget = $("#dictionaryWidget");
    const maxLeft = Math.max(8, window.innerWidth - widget.offsetWidth - 8);
    const maxTop = Math.max(8, window.innerHeight - widget.offsetHeight - 8);
    widget.style.left = `${Math.min(Math.max(8, left), maxLeft)}px`;
    widget.style.top = `${Math.min(Math.max(8, top), maxTop)}px`;
    widget.style.right = "auto";
    widget.style.bottom = "auto";
  }
  function initializeDictionary() {
    const widget = $("#dictionaryWidget");
    const launcher = $("#dictionaryLauncher");
    const savedPosition = JSON.parse(localStorage.getItem(dictionaryKey) || "null");
    if (savedPosition) setDictionaryPosition(savedPosition.left, savedPosition.top);
    $("#dictionaryForm").addEventListener("submit", (event) => { event.preventDefault(); lookupDictionary($("#dictionaryInput").value); });
    launcher.addEventListener("click", () => { dictionaryOpen = true; widget.hidden = false; setDictionaryPosition(widget.offsetLeft, widget.offsetTop); launcher.hidden = true; $("#dictionaryInput").focus(); });
    $("#dictionaryClose").addEventListener("click", () => { dictionaryOpen = false; widget.hidden = true; launcher.hidden = false; });
    let drag = null;
    const handle = $("#dictionaryDragHandle");
    handle.addEventListener("pointerdown", (event) => { if (event.target.closest("button")) return; const rect = widget.getBoundingClientRect(); drag = {offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top}; handle.setPointerCapture(event.pointerId); });
    handle.addEventListener("pointermove", (event) => { if (!drag) return; setDictionaryPosition(event.clientX - drag.offsetX, event.clientY - drag.offsetY); });
    handle.addEventListener("pointerup", () => { if (!drag) return; const rect = widget.getBoundingClientRect(); localStorage.setItem(dictionaryKey, JSON.stringify({left: rect.left, top: rect.top})); drag = null; });
    handle.addEventListener("pointercancel", () => { drag = null; });
    window.addEventListener("resize", () => { if (!widget.hidden) setDictionaryPosition(widget.offsetLeft, widget.offsetTop); });
  }
  function updateDictionaryVisibility(view) { const visible = view === "words"; $("#dictionaryLauncher").hidden = !visible || dictionaryOpen; if (!visible) $("#dictionaryWidget").hidden = true; else if (dictionaryOpen) { $("#dictionaryWidget").hidden = false; setDictionaryPosition($("#dictionaryWidget").offsetLeft, $("#dictionaryWidget").offsetTop); } }
  function updateCheckin() {
    $("#streakCount").textContent = state.streak;
    const button = $("#checkinButton");
    const checkedIn = state.lastCheckin === todayKey;
    button.textContent = checkedIn ? "✓ 今日已打卡" : "今日打卡";
    button.classList.toggle("is-checked", checkedIn);
  }
  function updateProgress() {
    const count = dailyPlan.filter((entry) => isEntryMastered(entry)).length; const percent = dailyPlan.length ? Math.round(count / dailyPlan.length * 100) : 0;
    const breakdown = dailyPlan.reduce((result, entry) => { result[entry.category] = (result[entry.category] || 0) + 1; return result; }, {});
    $("#wordCounter").textContent = `${count} / ${dailyPlan.length}`;
    $("#progressText").textContent = `${count} / ${dailyPlan.length} 已掌握 · ${breakdown.unmastered || 0} 未掌握 · ${breakdown.review || 0} 复习 · ${breakdown.new || 0} 新词 · Quiz ${state.quiz.completed ? `${state.quiz.score}/5` : "待完成"}`;
    $("#progressTitle").textContent = count === dailyPlan.length ? "今天完成，做得漂亮" : `先完成今天的 ${dailyPlan.length} 个词`;
    const ring = $("#progressRing"); ring.textContent = `${percent}%`; ring.style.background = `conic-gradient(var(--accent) ${percent * 3.6}deg, #35516c 0deg)`; ring.setAttribute("aria-label", `${percent}% 完成`);
    $("#dayNumber").textContent = courseDay;
    $("#todayLessonLabel").textContent = `DAY ${courseDay} · ${lesson.title.toUpperCase()}`;
    $("#todayDateLabel").textContent = formatHeroDate();
    $("#heroLessonLabel").textContent = lesson.title.toUpperCase();
    $("#heroWordCount").textContent = `${count} / ${dailyPlan.length}`;
    $("#mixUnmastered").textContent = breakdown.unmastered || 0;
    $("#mixReview").textContent = breakdown.review || 0;
    $("#mixNew").textContent = breakdown.new || 0;
    updateCheckin();
  }
  function renderLegacyWords(target, onlyReview = false) {
    const query = ($("#wordSearch")?.value || "").trim().toLowerCase();
    const words = lesson.words.map((word, index) => ({word, index})).filter(({word}) => (!onlyReview || state.review.includes(wordKey(word))) && (!query || word.join(" ").toLowerCase().includes(query)));
    target.innerHTML = words.length ? words.map(({word, index}) => {
      const marked = state.review.includes(wordKey(word)); const mastered = state.mastered.includes(wordKey(word));
      return `<article class="word-card"><div class="word-top"><div><div class="word-title"><strong>${escapeHtml(word[0])}</strong><span class="pos">${escapeHtml(word[1])}</span></div><div class="meaning">${escapeHtml(word[2])}</div></div><button class="mark-button ${marked ? "is-marked" : ""}" data-review="${index}" type="button">${marked ? "已加入复习" : "加入复习"}</button></div><p class="example">${escapeHtml(word[3])}</p><div class="word-actions"><button class="audio-button" data-speak-word="${index}" type="button">🔊 原声单词</button><button class="audio-button" data-speak-example="${index}" type="button">🔊 自然例句</button><button class="small-button master-button" data-master="${index}" type="button">${mastered ? "✓ 已掌握" : "标记为已掌握"}</button></div></article>`;
    }).join("") : `<div class="empty-state"><span>⌕</span><h3>${onlyReview ? "复习卡还是空的" : "没有找到匹配词汇"}</h3><p>${onlyReview ? "去词汇页把容易忘的词加入复习。" : "换个英文或中文关键词试试。"}</p></div>`;
    target.querySelectorAll("[data-review]").forEach((button) => button.addEventListener("click", () => { const index = Number(button.dataset.review); const key = wordKey(lesson.words[index]); state.review = state.review.includes(key) ? state.review.filter((item) => item !== key) : [...state.review, key]; save(); renderAll(); showToast(state.review.includes(key) ? "已加入复习卡" : "已移出复习卡"); }));
    target.querySelectorAll("[data-master]").forEach((button) => button.addEventListener("click", () => { const index = Number(button.dataset.master); const key = wordKey(lesson.words[index]); state.mastered = state.mastered.includes(key) ? state.mastered.filter((item) => item !== key) : [...state.mastered, key]; save(); renderAll(); showToast(state.mastered.includes(key) ? "记为已掌握" : "已取消掌握"); }));
    target.querySelectorAll("[data-speak-word]").forEach((button) => button.addEventListener("click", () => playWordPronunciation(Number(button.dataset.speakWord))));
    target.querySelectorAll("[data-speak-example]").forEach((button) => button.addEventListener("click", () => { const word = lesson.words[Number(button.dataset.speakExample)]; speak(word[3], 0.9, 1.02); }));
  }
  function writeLessonProgress(item, progress) {
    localStorage.setItem(`business-travel-english-${item.id}`, JSON.stringify({masteredKeys: getMasteredKeysFromProgress(item, progress), reviewKeys: getReviewKeysFromProgress(item, progress), quiz: progress.quiz}));
  }
  function getMasteredKeysFromProgress(item, progress) {
    return normalizeWordKeys(item, progress.masteredKeys ?? progress.mastered);
  }
  function getReviewKeysFromProgress(item, progress) {
    return normalizeWordKeys(item, progress.reviewKeys ?? progress.review);
  }
  function toggleEntryReview(entry) {
    const item = getEntryLesson(entry);
    if (!item) return;
    const progress = readLessonProgress(item);
    const word = item.words[entry.index];
    if (!word) return;
    const key = wordKey(word);
    const review = getReviewKeysFromProgress(item, progress);
    const nextReview = review.includes(key) ? review.filter((itemKey) => itemKey !== key) : [...review, key];
    if (item.id === lesson.id) { state.review = nextReview; save(); } else { writeLessonProgress(item, {...progress, reviewKeys: nextReview}); }
    renderAll();
    showToast(nextReview.includes(key) ? "已加入复习卡" : "已移出复习卡");
  }
  function toggleEntryMastered(entry) {
    const item = getEntryLesson(entry);
    if (!item) return;
    const progress = readLessonProgress(item);
    const word = item.words[entry.index];
    if (!word) return;
    const key = wordKey(word);
    const mastered = getMasteredKeys(item);
    const nextMastered = mastered.includes(key) ? mastered.filter((itemKey) => itemKey !== key) : [...mastered, key];
    if (item.id === lesson.id) { state.mastered = nextMastered; save(); } else { writeLessonProgress(item, {...progress, masteredKeys: nextMastered}); }
    renderAll();
    showToast(nextMastered.includes(key) ? "记为已掌握" : "已移出掌握记录");
  }
  function getReviewEntries() { return getWordEntries().filter((entry) => isEntryInReview(entry)); }
  function renderWords(target, onlyReview = false) {
    const query = target.id === "wordList" ? $("#wordSearch").value.trim().toLowerCase() : "";
    const entries = onlyReview ? getReviewEntries() : dailyPlan;
    const words = entries.filter((entry) => !query || `${entry.word.join(" ")} ${entry.lessonTitle} day ${entry.lessonDay}`.toLowerCase().includes(query));
    target.innerHTML = words.length ? words.map((entry) => {
      const marked = isEntryInReview(entry); const mastered = isEntryMastered(entry);
      const category = onlyReview ? "复习" : ({unmastered: "未掌握", review: "复习", new: "新词"}[entry.category] || "词汇");
      return `<article class="word-card"><div class="word-top"><div><div class="word-title"><strong>${escapeHtml(entry.word[0])}</strong><span class="pos">${escapeHtml(entry.word[1])}</span><span class="word-category">${category}</span></div><div class="meaning">Day ${entry.lessonDay} · ${escapeHtml(entry.word[2])}</div></div><button class="mark-button ${marked ? "is-marked" : ""}" data-entry-review="${entry.lessonId}" data-entry-index="${entry.index}" type="button">${marked ? "已加入复习" : "加入复习"}</button></div><p class="example">${escapeHtml(entry.word[3])}</p><div class="word-actions"><button class="audio-button" data-speak-entry="${entry.lessonId}" data-entry-index="${entry.index}" type="button">🔊 原声单词</button><button class="audio-button" data-speak-example-entry="${entry.lessonId}" data-entry-index="${entry.index}" type="button">🔊 自然例句</button><button class="small-button master-button" data-entry-master="${entry.lessonId}" data-entry-index="${entry.index}" type="button">${mastered ? "✓ 已掌握" : "标记为已掌握"}</button></div></article>`;
    }).join("") : `<div class="empty-state"><span>⌕</span><h3>${onlyReview ? "复习卡还是空的" : "没有找到匹配词汇"}</h3><p>${onlyReview ? "在每日词汇中点“加入复习”，这里会自动收集。" : "换个英文、中文或 Day 关键词试试。"}</p></div>`;
    target.querySelectorAll("[data-entry-review]").forEach((button) => button.addEventListener("click", () => toggleEntryReview({lessonId: button.dataset.entryReview, index: Number(button.dataset.entryIndex)})));
    target.querySelectorAll("[data-entry-master]").forEach((button) => button.addEventListener("click", () => toggleEntryMastered({lessonId: button.dataset.entryMaster, index: Number(button.dataset.entryIndex)})));
    target.querySelectorAll("[data-speak-entry]").forEach((button) => button.addEventListener("click", () => { const entry = getWordEntries().find((item) => item.lessonId === button.dataset.speakEntry && item.index === Number(button.dataset.entryIndex)); if (entry) playAudioText(entry.word[0]); }));
    target.querySelectorAll("[data-speak-example-entry]").forEach((button) => button.addEventListener("click", () => { const entry = getWordEntries().find((item) => item.lessonId === button.dataset.speakExampleEntry && item.index === Number(button.dataset.entryIndex)); if (entry) speak(entry.word[3], 0.9, 1.02); }));
  }
  function renderDialogues() {
    $("#dialogueList").innerHTML = lesson.dialogues.map((dialogue, index) => `<article class="dialogue-card"><p class="eyebrow">DIALOGUE 0${index + 1}</p><h3>${escapeHtml(dialogue.title)}</h3><p class="dialogue-scene">${escapeHtml(dialogue.scene)}</p>${dialogue.lines.map(([speaker, line]) => `<div class="line"><span class="speaker">${escapeHtml(speaker)}</span><span>${escapeHtml(line)}</span></div>`).join("")}<div class="useful"><strong>Useful phrases</strong><ul>${dialogue.phrases.map((phrase) => `<li>${escapeHtml(phrase)}</li>`).join("")}</ul></div><div class="dialogue-tools"><button class="dialogue-button" data-copy="${index}" type="button">复制对话</button><button class="dialogue-button" data-done="${index}" type="button">完成朗读</button></div></article>`).join("");
    $("#dialogueList").querySelectorAll("[data-copy]").forEach((button) => button.addEventListener("click", async () => { const dialogue = lesson.dialogues[Number(button.dataset.copy)]; const text = dialogue.lines.map(([speaker, line]) => `${speaker}: ${line}`).join("\n"); try { await navigator.clipboard.writeText(text); showToast("对话已复制"); } catch { showToast("当前浏览器不支持复制"); } }));
    $("#dialogueList").querySelectorAll("[data-done]").forEach((button) => button.addEventListener("click", () => { button.textContent = "✓ 已完成"; button.disabled = true; showToast("太好了，继续保持"); }));
  }
  function renderQuiz() {
    const container = $("#quizContainer");
    if (state.quiz.completed) {
      container.innerHTML = `<div class="quiz-result"><span class="quiz-trophy">${state.quiz.score >= 4 ? "🏆" : "✦"}</span><p class="eyebrow">TODAY’S RESULT</p><h3>你完成了今天的小 Quiz</h3><strong class="quiz-score">${state.quiz.score} / 5</strong><p>${state.quiz.score >= 4 ? "很棒，今天的词汇已经进入工作记忆。" : "再回到词汇卡听一遍发音，再挑战一次。"}</p><button class="quiz-primary" id="restartQuizButton" type="button">再做一次</button></div>`;
      $("#restartQuizButton").addEventListener("click", () => { state.quiz = createQuiz(); save(); renderAll(); });
      return;
    }
    const question = state.quiz.questions[state.quiz.current];
    const word = lesson.words[question.wordIndex];
    const answered = state.quiz.selected !== null;
    const prompt = question.type === "meaning" ? `哪个英文词表示“${escapeHtml(word[2])}”？` : `“${escapeHtml(word[0])}”的意思是什么？`;
    const options = question.options.map((optionIndex, optionPosition) => {
      const option = lesson.words[optionIndex]; const isCorrect = optionIndex === question.wordIndex; const selected = state.quiz.selected === optionPosition;
      const text = question.type === "meaning" ? option[0] : option[2];
      const className = answered ? (isCorrect ? "is-correct" : selected ? "is-wrong" : "is-muted") : "";
      return `<button class="quiz-option ${className}" data-quiz-option="${optionPosition}" type="button" ${answered ? "disabled" : ""}>${escapeHtml(text)}${answered && isCorrect ? " ✓" : ""}${answered && selected && !isCorrect ? " ×" : ""}</button>`;
    }).join("");
    container.innerHTML = `<div class="quiz-progress"><span>第 ${state.quiz.current + 1} / ${state.quiz.questions.length} 题</span><span>${state.quiz.score} 分</span></div><div class="quiz-card"><p class="eyebrow">QUESTION ${String(state.quiz.current + 1).padStart(2, "0")}</p><h3>${prompt}</h3><div class="quiz-options">${options}</div>${answered ? `<div class="quiz-feedback ${state.quiz.questions[state.quiz.current].options[state.quiz.selected] === state.quiz.questions[state.quiz.current].wordIndex ? "correct" : "wrong"}">${state.quiz.questions[state.quiz.current].options[state.quiz.selected] === state.quiz.questions[state.quiz.current].wordIndex ? "答对了！" : `正确答案是：${escapeHtml(question.type === "meaning" ? word[0] : word[2])}`}</div><button class="quiz-primary" id="nextQuizButton" type="button">${state.quiz.current === state.quiz.questions.length - 1 ? "查看结果" : "下一题"}</button>` : ""}</div>`;
    container.querySelectorAll("[data-quiz-option]").forEach((button) => button.addEventListener("click", () => { const selected = Number(button.dataset.quizOption); state.quiz.selected = selected; if (question.options[selected] === question.wordIndex) state.quiz.score += 1; save(); renderQuiz(); updateProgress(); }));
    $("#nextQuizButton")?.addEventListener("click", () => { if (state.quiz.current === state.quiz.questions.length - 1) state.quiz.completed = true; else { state.quiz.current += 1; state.quiz.selected = null; } save(); renderQuiz(); updateProgress(); });
  }
  function getMasteredTermSet() {
    const mastered = new Set();
    window.LESSONS.forEach((item) => {
      getMasteredIndexes(item).forEach((index) => {
        mastered.add(wordKey(item.words[index]));
      });
    });
    return mastered;
  }
  function renderHistory() {
    const history = JSON.parse(localStorage.getItem(historyKey) || "{}");
    const availableLessons = window.LESSONS.filter((item) => item.day <= courseDay).sort((a, b) => b.day - a.day);
    $("#historyList").innerHTML = availableLessons.map((item) => {
      const progress = readLessonProgress(item);
      const mastered = getMasteredIndexes(item).length;
      const percent = Math.round(mastered / item.words.length * 100);
      const quiz = progress.quiz?.completed ? `Quiz ${progress.quiz.score}/5` : (history[item.id]?.quizScore !== null && history[item.id]?.quizScore !== undefined ? `Quiz ${history[item.id].quizScore}/5` : "Quiz 未完成");
      return `<article class="history-card"><span class="history-day">DAY ${item.day}</span><div><strong>${escapeHtml(item.title)}</strong><span>${mastered} / ${item.words.length} 词 · ${quiz}</span></div><span class="history-percent">${percent}%</span></article>`;
    }).join("");
  }
  function renderUnmastered() {
    const query = $("#unmasteredSearch").value.trim().toLowerCase();
    const items = [];
    const seenTerms = new Set();
    window.LESSONS.filter((item) => item.day <= courseDay).forEach((item) => {
      const mastered = new Set(getMasteredKeys(item));
      item.words.forEach((word, index) => {
        const term = wordKey(word);
        const searchable = `${word.join(" ")} day ${item.day} ${item.title}`.toLowerCase();
        if (!mastered.has(term) && !seenTerms.has(term) && (!query || searchable.includes(query))) { seenTerms.add(term); items.push({item, word, index}); }
      });
    });
    $("#unmasteredCounter").textContent = items.length;
    $("#unmasteredList").innerHTML = items.length ? items.map(({item, word, index}) => `<article class="word-card"><div class="word-top"><div><div class="word-title"><strong>${escapeHtml(word[0])}</strong><span class="pos">${escapeHtml(word[1])}</span></div><div class="meaning">Day ${item.day} · ${escapeHtml(word[2])}</div></div><button class="small-button master-button" data-archive-master="${item.id}" data-archive-index="${index}" type="button">标为已掌握</button></div><p class="example">${escapeHtml(word[3])}</p></article>`).join("") : `<div class="empty-state"><span>✓</span><h3>${query ? "没有找到匹配的待掌握词" : "太棒了，当前课程都掌握了"}</h3><p>${query ? "换个英文、中文或 Day 关键词试试。" : "新的课程更新后会自动出现在这里。"}</p></div>`;
    $("#unmasteredList").querySelectorAll("[data-archive-master]").forEach((button) => button.addEventListener("click", () => {
      const item = window.LESSONS.find((candidate) => candidate.id === button.dataset.archiveMaster);
      if (!item) return;
      const index = Number(button.dataset.archiveIndex);
      const progress = readLessonProgress(item);
      const mastered = getMasteredKeys(item);
      const key = wordKey(item.words[index]);
      if (!mastered.includes(key)) mastered.push(key);
      const nextProgress = {masteredKeys: mastered, reviewKeys: getReviewKeysFromProgress(item, progress), quiz: progress.quiz};
      if (item.id === lesson.id) { state.mastered = mastered; save(); } else { localStorage.setItem(`business-travel-english-${item.id}`, JSON.stringify(nextProgress)); }
      renderAll();
      showToast("已加入累计掌握词汇");
    }));
  }
  function renderArchive() {
    const allTerms = new Set();
    window.LESSONS.filter((item) => item.day <= courseDay).forEach((item) => item.words.forEach((word) => allTerms.add(wordKey(word))));
    const masteredTerms = getMasteredTermSet();
    $("#archiveMasteredCount").textContent = masteredTerms.size;
    $("#archiveTotalCount").textContent = allTerms.size;
    $("#archiveUnmasteredCount").textContent = $("#unmasteredCounter").textContent;
    renderHistory();
    renderUnmastered();
    $("#archiveUnmasteredCount").textContent = $("#unmasteredCounter").textContent;
  }
  function renderAll() { renderWords($("#wordList")); renderWords($("#reviewList"), true); $("#reviewEmpty").hidden = state.review.length > 0; renderDialogues(); renderQuiz(); renderArchive(); updateProgress(); }
  function watchForDateChange() {
    window.setInterval(() => {
      if (getDateKey() !== todayKey) window.location.reload();
    }, 60000);
  }
  function switchView(view) { document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("is-active", tab.dataset.view === view)); document.querySelectorAll(".view").forEach((section) => { const active = section.id === `${view}View`; section.hidden = !active; section.classList.toggle("is-visible", active); }); updateDictionaryVisibility(view); if (view === "words") $("#wordSearch").focus({preventScroll:true}); if (view === "archive") $("#unmasteredSearch").focus({preventScroll:true}); }
  document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => switchView(tab.dataset.view)));
  document.querySelectorAll("[data-go]").forEach((button) => button.addEventListener("click", () => switchView(button.dataset.go)));
  $("#wordSearch").addEventListener("input", () => renderWords($("#wordList")));
  $("#unmasteredSearch").addEventListener("input", renderUnmastered);
  $("#startTodayButton").addEventListener("click", () => { switchView("words"); window.scrollTo({top: 0, behavior: "smooth"}); });
  $("#randomWordButton").addEventListener("click", () => { const cards = $("#wordList").querySelectorAll(".word-card"); if (!cards.length) return; cards[Math.floor(Math.random() * cards.length)].scrollIntoView({behavior:"smooth", block:"center"}); });
  $("#checkinButton").addEventListener("click", () => { if (state.lastCheckin === todayKey) { showToast("今天已经打过卡了"); return; } state.streak = state.lastCheckin === getYesterdayKey() ? state.streak + 1 : 1; state.lastCheckin = todayKey; save(); updateCheckin(); showToast(`打卡成功，连续 ${state.streak} 天`); });
  $("#travelModeButton").addEventListener("click", () => { state.travel = !state.travel; document.body.classList.toggle("travel-mode", state.travel); save(); showToast(state.travel ? "已开启旅途模式" : "已关闭旅途模式"); });
  $("#resetButton").addEventListener("click", () => { if (!confirm("确定要清空今天的掌握、复习和 Quiz 记录吗？")) return; state.mastered = []; state.review = []; state.quiz = createQuiz(); save(); renderAll(); showToast("今天的学习进度已重置"); });
  initializeDictionary();
  if ("speechSynthesis" in window) { selectPreferredVoice(); window.speechSynthesis.addEventListener("voiceschanged", selectPreferredVoice); }
  document.body.classList.toggle("travel-mode", state.travel); renderAll(); updateDictionaryVisibility("today"); watchForDateChange();
  if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js"));
})();
