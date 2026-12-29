(() => {
  "use strict";

  const bank = window.ANALOG_BANK;
  const app = document.getElementById("app");
  const toastEl = document.getElementById("toast");

  if (!bank || !Array.isArray(bank.questions)) {
    app.innerHTML =
      '<div class="noscript-card"><h1>题库没有加载成功</h1><p>请确认 data/questions.js 与 index.html 在同一个文件夹中。</p></div>';
    return;
  }

  // ------------------------------------------------------------------
  // Constants
  // ------------------------------------------------------------------

  const TYPE_LABEL = { fill: "填空", choice: "选择", judge: "判断" };
  const TYPE_LONG = { fill: "填空题", choice: "选择题", judge: "判断题" };
  const CHAPTER_COLORS = {
    1: "#c4522d",
    2: "#a97b27",
    3: "#2d7167",
    4: "#3e639b",
    5: "#7656a1",
    6: "#ad4864",
    7: "#527a4a",
  };
  const STORE_PREFIX = "ace-v1-ch";

  const ICONS = {
    arrow: '<svg class="arrow-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    eye: '<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.7 12s3.3-6.1 9.3-6.1S21.3 12 21.3 12s-3.3 6.1-9.3 6.1S2.7 12 2.7 12Z" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2.6" stroke="currentColor" stroke-width="1.6"/></svg>',
    trash: '<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4.5 7h15M9.2 7V4.7h5.6V7M6.8 7l.8 12.1h8.8L17.2 7M10 10.4v5.3M14 10.4v5.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chevronLeft: '<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14.3 6 8.5 12l5.8 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chevronRight: '<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9.7 6 5.8 6-5.8 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg class="icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5.2 12.4 4.1 4 9.5-9.1" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };

  // ------------------------------------------------------------------
  // State
  // ------------------------------------------------------------------

  const chapterQuestions = new Map();
  for (const q of bank.questions) {
    if (!chapterQuestions.has(q.chapter)) chapterQuestions.set(q.chapter, []);
    chapterQuestions.get(q.chapter).push(q);
  }

  const questionById = new Map(bank.questions.map((q) => [q.id, q]));
  let active = null; // { no, chapter, questions, responses, revealed, filter }
  let toastTimer = null;

  function getChapter(no) {
    return bank.chapters.find((c) => Number(c.no) === Number(no));
  }

  function storageKey(no) {
    return `${STORE_PREFIX}${no}`;
  }

  function loadResponses(no) {
    try {
      const raw = localStorage.getItem(storageKey(no));
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (err) {
      return {};
    }
  }

  function saveActiveResponses() {
    if (!active) return;
    try {
      localStorage.setItem(storageKey(active.no), JSON.stringify(active.responses));
    } catch (err) {
      /* localStorage can be unavailable in private/file contexts; the UI still works in memory */
    }
  }

  function isAnswered(q, response) {
    if (response === undefined || response === null) return false;
    if (q.type === "fill") {
      return Array.isArray(response) && response.some((v) => typeof v === "string" && v.trim());
    }
    if (q.type === "judge") return typeof response === "boolean";
    return typeof response === "string" && response.length > 0;
  }

  function answeredCount(no) {
    const qs = chapterQuestions.get(Number(no)) || [];
    const responses = loadResponses(no);
    return qs.filter((q) => isAnswered(q, responses[q.id])).length;
  }

  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2400);
  }

  // ------------------------------------------------------------------
  // Small HTML helpers
  // ------------------------------------------------------------------

  function stripHtml(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html || "";
    return (tmp.textContent || "").trim();
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[ch]);
  }

  function heroArt() {
    return `
      <svg class="circuit-art" viewBox="0 0 520 430" role="img" aria-label="LM741 运算放大器和模拟电路连线插画">
        <circle cx="270" cy="215" r="195" fill="#ae8429" opacity=".09"/>
        <circle cx="270" cy="215" r="173" fill="none" stroke="rgba(27,41,37,.25)" stroke-width="1" stroke-dasharray="3 9"/>

        <g class="trace">
          <path d="M16 100 H70 V151 H120"/>
          <path d="M120 187 H79"/>
          <path d="M120 258 H88 V376 H54"/>
          <path d="M372 187 H424 V222 H476"/>
          <path d="M372 258 H410 V316 H452"/>
          <path d="M372 285 H397"/>
        </g>
        <g class="trace-soft">
          <path d="M120 223 H66 V330 H18"/>
          <path d="M372 151 H410 V96 H435"/>
          <path d="M372 223 H446 V250 H476"/>
        </g>
        <path class="trace-accent" d="M18 330 H66 V223 H120"/>

        <g class="node">
          <circle cx="16" cy="100" r="4.3"/>
          <circle cx="79" cy="187" r="4.3"/>
          <circle cx="54" cy="376" r="4.3"/>
          <circle cx="476" cy="222" r="4.3"/>
          <circle cx="452" cy="316" r="4.3"/>
          <circle cx="397" cy="285" r="4.3"/>
        </g>
        <circle class="node-accent" cx="18" cy="330" r="5.2"/>

        <circle class="led-glow" cx="450" cy="96" r="27" style="transform-origin:450px 96px"/>
        <circle class="led" cx="450" cy="96" r="10"/>

        <rect class="chip-shadow" x="162" y="131" width="224" height="172" rx="24"/>
        <rect class="chip-body" x="152" y="120" width="224" height="172" rx="24"/>
        <rect class="chip-inner" x="164" y="132" width="200" height="148" rx="14"/>
        <path class="chip-notch" d="M238 120 A24 24 0 0 0 286 120 Z"/>

        <g class="chip-pin">
          <rect x="125" y="145" width="27" height="10" rx="4"/>
          <rect x="125" y="181" width="27" height="10" rx="4"/>
          <rect x="125" y="217" width="27" height="10" rx="4"/>
          <rect x="125" y="252" width="27" height="10" rx="4"/>
          <rect x="125" y="279" width="27" height="10" rx="4"/>
          <rect x="372" y="145" width="27" height="10" rx="4"/>
          <rect x="372" y="181" width="27" height="10" rx="4"/>
          <rect x="372" y="217" width="27" height="10" rx="4"/>
          <rect x="372" y="252" width="27" height="10" rx="4"/>
          <rect x="372" y="279" width="27" height="10" rx="4"/>
        </g>

        <text class="chip-name" x="264" y="201" text-anchor="middle">LM741</text>
        <text class="chip-sub" x="264" y="221" text-anchor="middle">OPERATIONAL AMPLIFIER</text>
        <path d="M196 247 H332" stroke="rgba(247,240,218,.24)" stroke-width="1"/>
        <text class="chip-sub" x="264" y="264" text-anchor="middle">INVERTING · NON-INVERTING</text>

        <text class="art-label" x="31" y="128">A</text>
        <text class="art-label" x="94" y="205">B</text>
        <text class="art-label" x="424" y="72">Q</text>
        <text class="art-label" x="447" y="293">Y</text>

        <g>
          <rect class="art-badge" x="28" y="24" width="146" height="28" rx="14"/>
          <circle cx="43" cy="38" r="3" fill="var(--accent)"/>
          <text class="art-badge-text" x="54" y="42">SELECT · FILL · JUDGE</text>
        </g>
      </svg>
    `;
  }

  function brandMark() {
    return `
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="8" y="8" width="16" height="16" rx="3.5" stroke="currentColor" stroke-width="1.7"/>
        <path d="M12 3.5V8M16 3.5V8M20 3.5V8M12 24v4.5M16 24v4.5M20 24v4.5M3.5 12H8M3.5 16H8M3.5 20H8M24 12h4.5M24 16h4.5M24 20h4.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
        <path d="M12.5 16h7M16 12.5v7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
      </svg>
    `;
  }

  function headerHtml(opts = {}) {
    const sticky = Boolean(opts.sticky);
    if (sticky) return "";
    return `
      <header class="site-header">
        <a class="brand" href="#/" aria-label="模拟电路期末刷题台，回到首页">
          <span class="brand-mark">${brandMark()}</span>
          <span class="brand-copy"><strong>模电刷题台</strong><small>Analog Circuits · Review</small></span>
        </a>
        <nav class="site-nav" aria-label="页面导航">
          <button type="button" data-scroll="chapters">章节</button>
          <a href="source/analog-circuits-questions-answers.pdf" target="_blank" rel="noopener">答案解析 PDF ↗</a>
          <a href="https://github.com/slendermans997-ai/analog-circuits-exam" target="_blank" rel="noopener">GitHub ↗</a>
        </nav>
      </header>
    `;
  }

  function footerHtml() {
    return `
      <footer class="site-footer">
        <p>
          题库来源：《模拟电路》复习题（含答案与解析） · 仅收录选择 / 填空 / 判断<br>
          答案与解析按原书录入；如与课程要求有出入，以教材和老师讲解为准。
        </p>
        <p class="footer-meta">
          <a href="source/analog-circuits-questions-answers.pdf" target="_blank" rel="noopener">答案解析 PDF</a>
          &nbsp;·&nbsp;
          <a href="source/analog-circuits-review-questions.docx" target="_blank" rel="noopener">原复习题 DOCX</a>
          &nbsp;·&nbsp;
          <a href="https://github.com/slendermans997-ai/analog-circuits-exam" target="_blank" rel="noopener"> GitHub 仓库 </a>
        </p>
      </footer>
    `;
  }

  // ------------------------------------------------------------------
  // Home
  // ------------------------------------------------------------------

  function chapterCardHtml(ch, idx) {
    const no = Number(ch.no);
    const qs = chapterQuestions.get(no) || [];
    const counts = { fill: 0, choice: 0, judge: 0 };
    for (const q of qs) counts[q.type] += 1;
    const done = answeredCount(no);
    const pct = qs.length ? Math.round((done / qs.length) * 100) : 0;
    const cta = done > 0 ? "继续刷题" : "进入章节";
    const topics = (ch.topics || []).map((t) => `<li>${t}</li>`).join("");
    return `
      <a class="chapter-card" href="#/chapter/${no}" data-no="${ch.no}"
         style="--ch:${CHAPTER_COLORS[no] || "var(--accent)"}"
         aria-label="进入 ${ch.name}，共 ${qs.length} 题">
        <div class="card-top">
          <span class="card-no">CHAPTER ${ch.no}</span>
          <span class="card-eyebrow">${ch.eyebrow}</span>
        </div>
        <h3 class="card-title">${ch.name}</h3>
        <p class="card-blurb">${ch.blurb}</p>
        <ul class="card-topics">${topics}</ul>
        <div class="card-foot">
          <span class="card-counts">
            <span><b>填</b> ${counts.fill}</span>
            <span><b>选</b> ${counts.choice}</span>
            <span><b>判</b> ${counts.judge}</span>
          </span>
          <span class="card-enter">${cta} ${ICONS.arrow}</span>
        </div>
        <span class="card-progress" aria-hidden="true"><span style="width:${pct}%"></span></span>
      </a>
    `;
  }

  function renderHome() {
    active = null;
    document.title = "模拟电路 · 期末刷题台";
    const total = bank.questions.length;
    const totals = { fill: 0, choice: 0, judge: 0 };
    for (const q of bank.questions) totals[q.type] += 1;

    app.innerHTML = `
      <div class="page page-home">
        ${headerHtml()}
        <main class="page-inner" id="main">
          <section class="hero" aria-labelledby="home-title">
            <div class="hero-copy">
              <p class="eyebrow"><span class="rule"></span>FINAL REVIEW · 期末复习</p>
              <h1 id="home-title">模拟电路<span class="hero-title-sub">期末刷题台</span></h1>
              <p class="hero-lead">
                从原复习题和 46 页答案解析里，抽出 <strong>选择 · 填空 · 判断</strong>，
                按 ${bank.chapters.length} 个章节排好。选一章直接开刷；不会的题，点一下看参考答案和解析。
              </p>
              <div class="hero-actions">
                <button type="button" class="btn btn-primary" data-scroll="chapters">
                  开始选章节 ${ICONS.arrow}
                </button>
                <a class="btn btn-link" href="source/analog-circuits-questions-answers.pdf" target="_blank" rel="noopener">
                  先看看答案解析 PDF ↗
                </a>
              </div>
              <ul class="hero-stats" aria-label="题库概况">
                <li><strong>${bank.chapters.length}</strong><span>个章节</span></li>
                <li><strong>${total}</strong><span>道题目</span></li>
                <li><strong>3</strong><span>种题型</span></li>
              </ul>
            </div>
            <div class="hero-art">${heroArt()}</div>
          </section>

          <section class="chapters-section" id="chapters" aria-labelledby="chapters-title">
            <div class="section-head">
              <div>
                <p class="eyebrow"><span class="rule"></span>CHAPTERS</p>
                <h2 id="chapters-title">挑一章，直接开刷</h2>
              </div>
              <p>每章都混排了选择、填空、判断。所有作答只保存在当前浏览器里，刷新不丢。</p>
            </div>
            <div class="chapter-grid">
              ${bank.chapters.map(chapterCardHtml).join("")}
            </div>
          </section>

          <ol class="how-strip" aria-label="使用说明">
            <li>
              <span class="how-num">01</span>
              <div><strong>点选项、填答案</strong><p>选择题点一个选项，填空题把答案敲进输入框，判断题选“正确 / 错误”。</p></div>
            </li>
            <li>
              <span class="how-num">02</span>
              <div><strong>每题都能单独看答案</strong><p>每道题下面有“显示答案”；页面顶部还能一次显示或收起整章答案。</p></div>
            </li>
            <li>
              <span class="how-num">03</span>
              <div><strong>想重来就清除</strong><p>顶部的“清除所有答案”会清空本章已选选项、已填文本，并收起答案。</p></div>
            </li>
          </ol>

          <p class="section-note">
            本版只收录 <strong>${totals.fill}</strong> 道填空、<strong>${totals.choice}</strong> 道选择、<strong>${totals.judge}</strong> 道判断；
            ${bank.meta && bank.meta.excluded ? `原书另有 <strong>${bank.meta.excluded}</strong> 道分析计算题，` : "分析计算题"}
            不在本版刷题列表中。
          </p>
        </main>
        ${footerHtml()}
      </div>
    `;

    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------------
  // Chapter rendering
  // ------------------------------------------------------------------

  function figureHTML(q) {
    if (!q.figures || !q.figures.length) return "";
    const figs = q.figures
      .map(
        (src, i) =>
          `<figure class="q-figure"><img src="${src}" alt="第 ${i + 1} 张题目配图" loading="lazy"><figcaption>原卷配图${q.figures.length > 1 ? " " + (i + 1) : ""}</figcaption></figure>`
      )
      .join("");
    return figs;
  }

  function isSymbolOptionQuestion(q) {
    return (
      q.type === "choice" &&
      q.options.length > 0 &&
      q.figures &&
      q.figures.length === q.options.length &&
      q.options.every((o) => stripHtml(o.html) === "")
    );
  }

  function fillFieldsHtml(q) {
    const single = q.blanks.length === 1 ? " single" : "";
    return `
      <div class="fill-grid${single}">
        ${q.blanks
          .map(
            (_answer, i) => `
            <label class="fill-field" for="fill-${q.id}-${i}">
              <span class="fill-label"><i>${i + 1}</i>第 ${i + 1} 空</span>
              <input class="fill-input" id="fill-${q.id}-${i}" type="text"
                     data-fill-index="${i}" data-fill-question="${q.id}"
                     autocomplete="off" autocapitalize="off" autocorrect="off"
                     spellcheck="false" placeholder="在这里写下你的答案…">
            </label>`
          )
          .join("")}
      </div>`;
  }

  function choiceOptionsHtml(q) {
    if (isSymbolOptionQuestion(q)) {
      return `
        <div class="option-figures" role="group" aria-label="选项图示">
          ${q.options
            .map(
              (o, i) => `
              <button type="button" class="symbol-option" data-action="choose"
                      data-value="${o.label}" aria-label="选项 ${o.label}" aria-pressed="false">
                <span class="symbol-letter">${o.label}</span>
                <img src="${q.figures[i]}" alt="选项 ${o.label} 的逻辑符号图" loading="lazy">
              </button>`
            )
            .join("")}
        </div>`;
    }
    return `
      <div class="options" role="group" aria-label="选项">
        ${q.options
          .map(
            (o) => `
            <button type="button" class="option" data-action="choose"
                    data-value="${o.label}" aria-pressed="false">
              <span class="option-key">${o.label}</span>
              <span class="option-text">${o.html}</span>
            </button>`
          )
          .join("")}
      </div>`;
  }

  function judgeOptionsHtml() {
    return `
      <div class="judge-options" role="group" aria-label="判断选项">
        <button type="button" class="judge-option" data-action="choose" data-value="true" aria-pressed="false">
          <span class="judge-mark">√</span><span>正确</span>
        </button>
        <button type="button" class="judge-option" data-action="choose" data-value="false" aria-pressed="false">
          <span class="judge-mark">×</span><span>错误</span>
        </button>
      </div>`;
  }

  function answerHTML(q) {
    let main = "";
    if (q.type === "fill") {
      main = `
        <ul class="answer-blank-list">
          ${q.blanks
            .map(
              (b, i) => `
              <li class="answer-blank-item">
                <span class="answer-blank-tag">${i + 1}</span>
                <span class="answer-blank-text">${b}</span>
              </li>`
            )
            .join("")}
        </ul>`;
    } else if (q.type === "judge") {
      const yes = q.answer === true;
      main = `
        <div class="answer-judge">
          <span class="judge-sign" aria-hidden="true">${yes ? "√" : "×"}</span>
          <span>题干说法${yes ? "正确" : "错误"}</span>
        </div>`;
    } else {
      const right = q.options.find((o) => o.label === q.answer);
      const text = right ? right.html : "";
      main = `
        <div class="answer-choice">
          <span class="answer-letter">${q.answer}</span>
          ${text && stripHtml(text) ? `<div class="answer-option-text">${text}</div>` : ""}
        </div>`;
    }
    const analysis = q.analysis
      ? `<div class="answer-analysis">
           <div class="answer-label">解析</div>
           <p class="analysis-text">${escapeHtml(q.analysis)}</p>
         </div>`
      : "";
    return main + analysis;
  }

  function questionCardHTML(q, i) {
    const symbol = isSymbolOptionQuestion(q);
    const figures = symbol ? "" : figureHTML(q);
    let interaction = "";
    if (q.type === "choice") interaction = choiceOptionsHtml(q);
    else if (q.type === "judge") interaction = judgeOptionsHtml();
    else interaction = fillFieldsHtml(q);
    const extra = q.type === "fill" && q.blanks.length > 1 ? `<span class="q-extra">${q.blanks.length} 空</span>` : "";
    const num = String(i + 1).padStart(2, "0");

    return `
      <article class="question-card" data-id="${q.id}" data-type="${q.type}" id="q-${q.id}">
        <div class="q-head">
          <span class="q-number">题 ${num}</span>
          <span class="q-type ${q.type}">${TYPE_LONG[q.type]}</span>
          ${extra}
          <span class="q-code" title="原卷题号">${q.code}</span>
          <span class="q-page">P.${q.page}</span>
        </div>
        <div class="q-stem">${q.stem}</div>
        ${figures}
        ${interaction}
        <div class="q-footer">
          <button type="button" class="reveal-btn" data-action="reveal"
                  aria-expanded="false" aria-controls="answer-${q.id}">
            ${ICONS.eye}<span class="reveal-text">显示答案</span>
          </button>
        </div>
        <div class="answer-panel" id="answer-${q.id}" hidden>
          <div class="answer-label">参考答案</div>
          <div class="answer-content">${answerHTML(q)}</div>
        </div>
      </article>
    `;
  }

  function chapterPagerHtml(idx, chapter) {
    const prev = bank.chapters[idx - 1];
    const next = bank.chapters[idx + 1];
    const prevHtml = prev
      ? `<a class="pager-link" href="#/chapter/${Number(prev.no)}">
           <span class="pager-label">← 上一章</span>
           <span class="pager-title">${prev.name}</span>
         </a>`
      : `<span class="pager-link disabled"><span class="pager-label">← 上一章</span><span class="pager-title">已是第一章</span></span>`;
    const nextHtml = next
      ? `<a class="pager-link next" href="#/chapter/${Number(next.no)}">
           <span class="pager-label">下一章 →</span>
           <span class="pager-title">${next.name}</span>
         </a>`
      : `<span class="pager-link next disabled"><span class="pager-label">下一章 →</span><span class="pager-title">已是最后一章</span></span>`;
    return `<nav class="chapter-pager" aria-label="章节翻页">${prevHtml}${nextHtml}</nav>`;
  }

  function renderChapter(no) {
    const chapter = getChapter(no);
    if (!chapter) return renderHome();
    const questions = chapterQuestions.get(Number(no)) || [];
    active = {
      no: Number(no),
      chapter,
      questions,
      responses: loadResponses(no),
      revealed: new Set(),
      filter: "all",
    };

    const counts = { fill: 0, choice: 0, judge: 0 };
    for (const q of questions) counts[q.type] += 1;
    const total = questions.length;
    const idx = bank.chapters.indexOf(chapter);
    const color = CHAPTER_COLORS[Number(no)] || "var(--accent)";
    document.title = `${chapter.name} · 模拟电路期末刷题台`;

    app.innerHTML = `
      <div class="page page-chapter" style="--ch:${color}">
        <div class="chapter-sticky">
          <div class="sticky-inner">
            <a class="sticky-brand" href="#/" aria-label="回到首页">
              <span class="brand-mark">${brandMark()}</span>
              <span>模电刷题台</span>
            </a>
            <span class="sticky-title" title="${chapter.name}">${chapter.name}</span>
            <div class="sticky-progress" aria-live="polite">
              <span id="progressText">已答 0 / ${total}</span>
              <span class="progress-track" aria-hidden="true"><span class="progress-fill" id="progressFill"></span></span>
            </div>
            <div class="sticky-actions">
              <button type="button" class="btn btn-outline btn-small" id="showAllBtn" data-action="show-all">
                ${ICONS.eye}<span id="showAllLabel">显示所有答案</span>
              </button>
              <button type="button" class="btn btn-quiet btn-small" id="clearAllBtn" data-action="clear-all">
                ${ICONS.trash}<span>清除所有答案</span>
              </button>
            </div>
          </div>
        </div>

        <header class="chapter-hero">
          <a class="back-link" href="#/">${ICONS.chevronLeft} 全部章节</a>
          <div class="chapter-hero-inner">
            <div>
              <p class="chapter-kicker">CHAPTER ${chapter.no} / ${String(bank.chapters.length).padStart(2, "0")} · ${chapter.eyebrow}</p>
              <h1 class="chapter-title">${chapter.name}</h1>
              <p class="chapter-desc">${chapter.blurb}</p>
              <ul class="topic-list">${(chapter.topics || []).map((t) => `<li>${t}</li>`).join("")}</ul>
              <div class="chapter-summary">
                <span class="summary-item"><span class="summary-value">${total}</span> 题</span>
                <span class="summary-item">填空 <span class="summary-value">${counts.fill}</span></span>
                <span class="summary-item">选择 <span class="summary-value">${counts.choice}</span></span>
                <span class="summary-item">判断 <span class="summary-value">${counts.judge}</span></span>
                <span class="summary-item">已答 <span class="summary-value" id="heroAnswered">0</span> / ${total}</span>
              </div>
            </div>
            <div class="chapter-numeral" aria-hidden="true">${chapter.no}</div>
          </div>
        </header>

        <main class="chapter-main">
          <div class="filter-row">
            <div class="filter-tabs" role="group" aria-label="按题型筛选">
              <button type="button" class="filter-tab" data-filter="all" aria-pressed="true">全部 <span class="tab-count">${total}</span></button>
              <button type="button" class="filter-tab" data-filter="fill" aria-pressed="false">填空 <span class="tab-count">${counts.fill}</span></button>
              <button type="button" class="filter-tab" data-filter="choice" aria-pressed="false">选择 <span class="tab-count">${counts.choice}</span></button>
              <button type="button" class="filter-tab" data-filter="judge" aria-pressed="false">判断 <span class="tab-count">${counts.judge}</span></button>
            </div>
            <p class="filter-hint">选择 / 填空 / 判断 · 题号沿用原卷</p>
          </div>

          <div class="question-list" id="questionList">
            ${questions.map(questionCardHTML).join("")}
          </div>
          <div class="empty-filter" id="emptyFilter" hidden>这个题型暂时没有题目。</div>
          ${chapterPagerHtml(idx, chapter)}
        </main>

        ${footerHtml()}
      </div>
    `;

    restoreChapterView();
    window.scrollTo(0, 0);
  }

  function getCard(qid) {
    return document.querySelector(`.question-card[data-id="${qid}"]`);
  }

  function setCardResponseUI(card, q) {
    const response = active.responses[q.id];
    if (q.type === "choice") {
      const buttons = card.querySelectorAll(".option, .symbol-option");
      buttons.forEach((b) => {
        const on = b.dataset.value === response;
        b.classList.toggle("selected", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    } else if (q.type === "judge") {
      card.querySelectorAll(".judge-option").forEach((b) => {
        const val = b.dataset.value === "true";
        const on = typeof response === "boolean" && response === val;
        b.classList.toggle("selected", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
    } else if (q.type === "fill") {
      card.querySelectorAll(".fill-input").forEach((input, i) => {
        input.value = Array.isArray(response) && typeof response[i] === "string" ? response[i] : "";
      });
    }
    card.classList.toggle("is-answered", isAnswered(q, response));
  }

  function restoreChapterView() {
    for (const q of active.questions) {
      const card = getCard(q.id);
      if (card) setCardResponseUI(card, q);
    }
    updateProgress();
    syncRevealAll();
  }

  function updateProgress() {
    if (!active) return;
    const total = active.questions.length;
    const done = active.questions.filter((q) => isAnswered(q, active.responses[q.id])).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    const text = document.getElementById("progressText");
    const fill = document.getElementById("progressFill");
    const heroAnswered = document.getElementById("heroAnswered");
    if (text) text.textContent = `已答 ${done} / ${total}`;
    if (fill) fill.style.width = `${pct}%`;
    if (heroAnswered) heroAnswered.textContent = String(done);
  }

  function syncRevealAll() {
    if (!active) return;
    const label = document.getElementById("showAllLabel");
    if (!label) return;
    const total = active.questions.length;
    const allShown = total > 0 && active.questions.every((q) => active.revealed.has(q.id));
    label.textContent = allShown ? "隐藏所有答案" : "显示所有答案";
  }

  function setReveal(qid, shown) {
    const card = getCard(qid);
    if (!card) return;
    const panel = document.getElementById(`answer-${qid}`);
    const btn = card.querySelector(".reveal-btn");
    const label = btn ? btn.querySelector(".reveal-text") : null;
    if (shown) active.revealed.add(qid);
    else active.revealed.delete(qid);
    if (panel) panel.hidden = !shown;
    if (btn) btn.setAttribute("aria-expanded", shown ? "true" : "false");
    if (label) label.textContent = shown ? "隐藏答案" : "显示答案";
    card.classList.toggle("is-revealed", shown);
  }

  function revealAll(show) {
    for (const q of active.questions) setReveal(q.id, show);
    syncRevealAll();
  }

  function handleShowAll() {
    const total = active.questions.length;
    const allShown = total > 0 && active.questions.every((q) => active.revealed.has(q.id));
    if (allShown) {
      revealAll(false);
      toast("已隐藏本章全部答案");
    } else {
      revealAll(true);
      toast("已显示本章全部答案");
    }
  }

  function handleClearAll() {
    active.responses = {};
    active.revealed.clear();
    saveActiveResponses();
    for (const q of active.questions) {
      const card = getCard(q.id);
      if (!card) continue;
      setCardResponseUI(card, q);
      setReveal(q.id, false);
    }
    updateProgress();
    syncRevealAll();
    toast("已清除本章的选项、填空文本和答案显示");
  }

  function handleFilter(filter) {
    if (!active) return;
    active.filter = filter;
    document.querySelectorAll(".filter-tab").forEach((b) => {
      b.setAttribute("aria-pressed", b.dataset.filter === filter ? "true" : "false");
    });
    let visible = 0;
    for (const q of active.questions) {
      const card = getCard(q.id);
      if (!card) continue;
      const show = filter === "all" || q.type === filter;
      card.hidden = !show;
      if (show) visible += 1;
    }
    const empty = document.getElementById("emptyFilter");
    if (empty) empty.hidden = visible > 0;
  }

  // ------------------------------------------------------------------
  // Event handlers (delegated)
  // ------------------------------------------------------------------

  function findQuestionCard(target) {
    return target.closest(".question-card");
  }

  function handleClick(event) {
    const scrollTarget = event.target.closest("[data-scroll]");
    if (scrollTarget) {
      event.preventDefault();
      const el = document.getElementById(scrollTarget.dataset.scroll);
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    const filterBtn = event.target.closest(".filter-tab");
    if (filterBtn && active) {
      handleFilter(filterBtn.dataset.filter);
      return;
    }

    const actionEl = event.target.closest("[data-action]");
    if (!actionEl || !active) return;
    const action = actionEl.dataset.action;

    if (action === "show-all") {
      handleShowAll();
      return;
    }
    if (action === "clear-all") {
      handleClearAll();
      return;
    }

    const card = findQuestionCard(actionEl);
    if (!card) return;
    const q = questionById.get(card.dataset.id);
    if (!q) return;

    if (action === "reveal") {
      setReveal(q.id, !active.revealed.has(q.id));
      syncRevealAll();
      return;
    }

    if (action === "choose") {
      const raw = actionEl.dataset.value;
      if (q.type === "judge") {
        const value = raw === "true";
        if (active.responses[q.id] === value) delete active.responses[q.id];
        else active.responses[q.id] = value;
      } else if (q.type === "choice") {
        if (active.responses[q.id] === raw) delete active.responses[q.id];
        else active.responses[q.id] = raw;
      }
      saveActiveResponses();
      setCardResponseUI(card, q);
      updateProgress();
    }
  }

  function handleInput(event) {
    const input = event.target.closest(".fill-input");
    if (!input || !active) return;
    const card = findQuestionCard(input);
    if (!card) return;
    const q = questionById.get(card.dataset.id);
    if (!q || q.type !== "fill") return;

    const inputs = Array.from(card.querySelectorAll(".fill-input"));
    active.responses[q.id] = inputs.map((el) => el.value);
    saveActiveResponses();
    card.classList.toggle("is-answered", isAnswered(q, active.responses[q.id]));
    updateProgress();
  }

  // ------------------------------------------------------------------
  // Router
  // ------------------------------------------------------------------

  function renderRoute() {
    const match = location.hash.match(/^#\/chapter\/(\d+)$/);
    if (match) {
      const no = Number(match[1]);
      if (getChapter(no)) {
        renderChapter(no);
        return;
      }
    }
    renderHome();
  }

  document.addEventListener("click", handleClick);
  document.addEventListener("input", handleInput);
  window.addEventListener("hashchange", renderRoute);
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  renderRoute();
})();
