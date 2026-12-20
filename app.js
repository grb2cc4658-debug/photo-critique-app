(function () {
  const Critique = window.PhotoCritique;
  const STORAGE_KEY = "photo-critique-history-v3";
  const APP_VERSION = "38";
  const CARD_FONT = '"Noto Sans JP", "Hiragino Sans", "Hiragino Kaku Gothic ProN", sans-serif';
  const COMMENT_FONT = '"Zen Kurenaido", "Hiragino Mincho ProN", serif';

  const state = {
    photoDataUrl: "",
    title: "",
    photographer: "",
    genre: "other",
    shotInfo: null,
    compareBase: null,
    currentResult: null,
    busy: false,
  };

  const els = {
    screens: {
      home: document.getElementById("screen-home"),
      setup: document.getElementById("screen-setup"),
      loading: document.getElementById("screen-loading"),
      result: document.getElementById("screen-result"),
      history: document.getElementById("screen-history"),
      help: null,
    },
    photoInput: document.getElementById("photo-input"),
    albumInput: document.getElementById("album-input"),
    cameraInput: document.getElementById("camera-input"),
    photoPreview: document.getElementById("photo-preview"),
    photoPlaceholder: document.getElementById("photo-placeholder"),
    workTitle: document.getElementById("work-title"),
    photographer: document.getElementById("photographer"),
    genre: document.getElementById("genre"),
    resultCard: document.getElementById("result-card"),
    shareCardPreview: document.getElementById("share-card-preview"),
    historyList: document.getElementById("history-list"),
    toast: document.getElementById("toast"),
    homeCategories: document.getElementById("home-categories"),
    loadingText: document.getElementById("loading-text"),
    shotInfo: document.getElementById("shot-info"),
    compareBanner: document.getElementById("compare-banner"),
  };

  function showScreen(name) {
    Object.keys(els.screens).forEach(function (key) {
      if (els.screens[key]) els.screens[key].classList.toggle("active", key === name);
    });
    document.querySelectorAll(".nav button").forEach(function (button) {
      const nav = button.getAttribute("data-nav");
      button.classList.toggle("active", (name === "history" && nav === "history") || (name === "help" && nav === "help") || (name !== "history" && name !== "help" && nav === "home"));
    });
    window.scrollTo(0, 0);
  }

  function toast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () {
      els.toast.classList.remove("show");
    }, 2200);
  }

  function loadHistory() {
    try {
      const items = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      return Array.isArray(items) ? items : [];
    } catch (error) {
      return [];
    }
  }

  function writeHistory(items) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }

  function slimHistoryItem(item) {
    const previous = item && item.previous
      ? Object.assign({}, item.previous, { photoDataUrl: "" })
      : null;
    return Object.assign({}, item, {
      photoDataUrl: "",
      previous: previous,
    });
  }

  function saveHistory(items) {
    let next = (Array.isArray(items) ? items : []).slice(0, 40);
    while (next.length) {
      try {
        writeHistory(next);
        return true;
      } catch (error) {
        if (next.length === 1) break;
        next = next.slice(0, next.length - 1);
      }
    }
    if (next.length === 1) {
      try {
        writeHistory([slimHistoryItem(next[0])]);
        return true;
      } catch (error) {}
    }
    return false;
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function () {
        const image = new Image();
        image.onload = function () {
          const max = 1280;
          const scale = Math.min(1, max / Math.max(image.width, image.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(image.width * scale);
          canvas.height = Math.round(image.height * scale);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        image.onerror = reject;
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function setPhoto(dataUrl) {
    state.photoDataUrl = dataUrl;
    els.photoPreview.src = dataUrl;
    els.photoPreview.classList.remove("hidden");
    els.photoPlaceholder.classList.add("hidden");
  }

  function renderShotInfo(target, info, emptyText) {
    if (!target) return;
    const lines = window.PhotoExif ? window.PhotoExif.formatShotLines(info) : [];
    if (!lines.length) {
      target.innerHTML = emptyText ? '<p class="lead">' + emptyText + "</p>" : "";
      target.classList.toggle("hidden", !emptyText);
      return;
    }
    target.classList.remove("hidden");
    target.innerHTML = "<h3>撮影情報</h3>" + lines.map(function (line) {
      return "<p>" + line + "</p>";
    }).join("");
  }

  function renderCompareBanner() {
    if (!els.compareBanner) return;
    if (!state.compareBase) {
      els.compareBanner.classList.add("hidden");
      els.compareBanner.innerHTML = "";
      return;
    }
    els.compareBanner.classList.remove("hidden");
    els.compareBanner.innerHTML = "<strong>撮り直し比較</strong><p>前回 " + state.compareBase.total + "点の作品と比べます。新しい写真を選んで講評してください。</p>";
  }

  function comparisonHtml(previous, result, resultPhoto) {
    if (!previous || !result) return "";
    const delta = result.total - previous.total;
    const deltaText = (delta > 0 ? "+" : "") + delta;
    const rows = result.categories.map(function (category) {
      const before = (previous.categories || []).find(function (item) { return item.id === category.id; });
      const oldScore = before ? before.score : "-";
      const diff = before ? category.score - before.score : 0;
      const diffText = before ? ((diff > 0 ? "+" : "") + diff) : "";
      return "<div class=\"compare-row\"><span>" + category.name + "</span><span>" + oldScore + " → " + category.score + "</span><span>" + diffText + "</span></div>";
    }).join("");
    return (
      '<div class="compare-box">' +
        "<h3>撮り直し比較</h3>" +
        '<p class="compare-total">前回 ' + previous.total + "点 → 今回 " + result.total + "点（" + deltaText + "）</p>" +
        (previous.photoDataUrl ? '<div class="compare-photos"><img src="' + previous.photoDataUrl + '" alt="前回の写真" /><img src="' + (resultPhoto || "") + '" alt="今回の写真" /></div>' : "") +
        rows +
      "</div>"
    );
  }

  function createSamplePhoto() {
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 900;
    const ctx = canvas.getContext("2d");
    const sky = ctx.createLinearGradient(0, 0, 0, 900);
    sky.addColorStop(0, "#8ea4b5");
    sky.addColorStop(0.45, "#d7c4a3");
    sky.addColorStop(1, "#3d4a3a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 1200, 900);
    ctx.fillStyle = "#2b3328";
    ctx.beginPath();
    ctx.moveTo(0, 620);
    ctx.lineTo(280, 430);
    ctx.lineTo(520, 610);
    ctx.lineTo(820, 390);
    ctx.lineTo(1200, 640);
    ctx.lineTo(1200, 900);
    ctx.lineTo(0, 900);
    ctx.fill();
    ctx.fillStyle = "#1b2118";
    ctx.fillRect(0, 700, 1200, 200);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.arc(930, 180, 70, 0, Math.PI * 2);
    ctx.fill();
    return canvas.toDataURL("image/jpeg", 0.86);
  }

  function fillGenreOptions() {
    els.genre.innerHTML = Critique.GENRES.map(function (genre) {
      return '<option value="' + genre.id + '">' + genre.name + "</option>";
    }).join("");
  }

  function renderHomeCategories() {
    els.homeCategories.innerHTML = Critique.CATEGORIES.map(function (category) {
      return '<div class="category-review"><strong>' + category.name + " 25点</strong><p>" + category.hint + "</p></div>";
    }).join("");
  }

  function genreName(id) {
    const found = Critique.GENRES.find(function (genre) { return genre.id === id; });
    return found ? found.name : "その他";
  }

  function collectSetup() {
    state.title = els.workTitle.value.trim();
    state.photographer = els.photographer.value.trim();
    state.genre = els.genre.value;
  }

  function resultText(result, meta) {
    const lines = [
      "AI写真採点結果",
      meta.title ? "作品: " + meta.title : "",
      meta.photographer ? "撮影者: " + meta.photographer : "",
      "総合得点: " + result.total + " / 100点",
    ].concat(window.PhotoExif ? window.PhotoExif.formatShotLines(meta.shotInfo) : []).concat([
      meta.previous ? "撮り直し比較: 前回 " + meta.previous.total + "点 → 今回 " + result.total + "点" : "",
      "",
    ]).concat(result.categories.map(function (category) {
      return category.name + "：" + category.score + "/25" + (category.comment ? "\n" + category.comment : "");
    })).concat([""]).concat(result.paragraphs);
    return lines.filter(Boolean).join("\n");
  }

  function renderResult(result, meta) {
    state.currentResult = { result: result, meta: meta, cardBlob: null, cardUrl: "" };
    const bars = result.categories.map(function (category) {
      const width = (category.score / category.max) * 100;
      return '<div class="bar-row"><span>' + category.name + '</span><div class="bar"><span style="width:' + width + '%"></span></div><span>' + category.score + "</span></div>";
    }).join("");
    const reviews = result.categories.map(function (category) {
      return '<div class="category-review"><strong>' + category.name + " " + category.score + "/25</strong><p>" + category.comment + "</p></div>";
    }).join("");
    els.resultCard.innerHTML =
      (meta.photoDataUrl ? '<img class="result-photo" src="' + meta.photoDataUrl + '" alt="講評した写真" />' : "") +
      '<div class="persona-chip">' + result.persona.role + " ・ " + result.persona.tone + "</div>" +
      "<h2>" + result.total + "点 / 100</h2>" +
      '<p class="lead">AI写真採点結果</p>' +
      '<p class="lead">' + (meta.title || "無題") + (meta.photographer ? " ／ 撮影 " + meta.photographer : "") + "</p>" +
      comparisonHtml(meta.previous, result, meta.photoDataUrl) +
      '<div class="shot-info" id="result-shot-info"></div>' +
      (result.seen ? '<p class="lead">写真の内容: ' + result.seen + "</p>" : "") +
      '<div class="bars">' + bars + "</div>" +
      '<div class="critique">' + result.paragraphs.map(function (paragraph) { return "<p>" + paragraph + "</p>"; }).join("") + "</div>" +
      reviews;
    renderShotInfo(document.getElementById("result-shot-info"), meta.shotInfo, "この写真にはカメラ、レンズ、絞り、シャッタースピード、撮影地の情報が残っていません。");
    prepareShareCard();
  }

  function persistResult(result, meta) {
    try {
      const history = loadHistory();
      history.unshift({
        id: meta.id || String(Date.now()),
        createdAt: new Date().toISOString(),
        title: meta.title,
        photographer: meta.photographer,
        genre: meta.genre,
        total: result.total,
        persona: result.persona.role + "・" + result.persona.name,
        photoDataUrl: meta.photoDataUrl,
        shotInfo: meta.shotInfo || null,
        previous: meta.previous || null,
        result: result,
      });
      saveHistory(history);
    } catch (error) {}
  }

  function renderHistory() {
    const history = loadHistory();
    if (!history.length) {
      els.historyList.innerHTML = '<div class="empty">まだ講評がありません。</div>';
      return;
    }
    els.historyList.innerHTML = history.map(function (item) {
      const date = new Date(item.createdAt);
      const stamp = date.toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
      return (
        '<button class="history-item" data-history-id="' + item.id + '" type="button">' +
          '<img src="' + item.photoDataUrl + '" alt="" />' +
          "<div><h3>" + (item.title || "無題") + "</h3><p>" + stamp + " ／ " + item.persona + (item.photographer ? " ／ " + item.photographer : "") + "</p></div>" +
          '<div class="history-score">' + item.total + "</div>" +
        "</button>"
      );
    }).join("");
  }

  function openHistoryItem(id) {
    const item = loadHistory().find(function (entry) { return entry.id === id; });
    if (!item || !item.result) return;
    renderResult(item.result, item);
    showScreen("result");
  }

  function ensureHelpScreen() {
    if (document.getElementById("screen-help")) {
      els.screens.help = document.getElementById("screen-help");
      return;
    }
    const section = document.createElement("section");
    section.id = "screen-help";
    section.className = "screen";
    section.innerHTML =
      '<div class="panel"><h2>使い方</h2>' +
      '<p class="lead">写真を選ぶと、構図・光・色・感動レベルを各25点で採点し、講評します。AIサイトへの登録は不要です。</p>' +
      '<div class="category-review"><strong>口調の変化</strong><p>80点未満は大阪弁の厳しい講評、80点台は辛口の写真評論、90点以上は本気のベタ褒めです。</p></div>' +
      '<div class="category-review"><strong>写真の扱い</strong><p>講評のため、選んだ写真は画像認識サービスへ送られます。会員登録は不要です。</p></div>' +
      '<div class="category-review"><strong>撮影情報</strong><p>写真に残っているカメラ、レンズ、絞り、シャッタースピード、撮影地を読み取って表示します。位置情報は共有カードには載せません。</p></div>' +
      '<div class="category-review"><strong>撮り直し比較</strong><p>講評のあと「撮り直して比較」を押すと、前回と今回の点数差を見られます。</p></div>' +
      '<div class="category-review"><strong>共有</strong><p>「画像カードを共有する」を押すと、元写真と採点結果と講評が入った1枚画像を送れます。</p></div>' +
      "</div>";
    document.querySelector(".app").appendChild(section);
    els.screens.help = section;
  }

  async function handleFile(file) {
    if (!file) return;
    try {
      setPhoto(await compressImage(file));
      renderShotInfo(els.shotInfo, null, "撮影情報を読んでいます。");
      try {
        state.shotInfo = window.PhotoExif ? await window.PhotoExif.readShotInfo(file) : null;
      } catch (error) {
        state.shotInfo = null;
      }
      renderShotInfo(els.shotInfo, state.shotInfo, "この写真にはカメラ、レンズ、絞り、シャッタースピード、撮影地の情報が残っていません。");
    } catch (error) {
      toast("写真を読み込めませんでした");
    }
  }

  function startNew() {
    state.compareBase = null;
    renderCompareBanner();
    showScreen("setup");
  }

  function startRetake() {
    if (!state.currentResult) return;
    const current = state.currentResult;
    state.compareBase = {
      id: current.meta.id || "",
      title: current.meta.title || "",
      total: current.result.total,
      photoDataUrl: current.meta.photoDataUrl,
      categories: current.result.categories.map(function (category) {
        return { id: category.id, name: category.name, score: category.score };
      }),
    };
    state.photoDataUrl = "";
    state.shotInfo = null;
    els.photoPreview.src = "";
    els.photoPreview.classList.add("hidden");
    els.photoPlaceholder.classList.remove("hidden");
    els.photoInput.value = "";
    if (els.albumInput) els.albumInput.value = "";
    els.cameraInput.value = "";
    renderShotInfo(els.shotInfo, null, "");
    renderCompareBanner();
    showScreen("setup");
  }

  function loadSample() {
    state.shotInfo = null;
    setPhoto(createSamplePhoto());
    els.workTitle.value = "サンプル風景";
    els.genre.value = "landscape";
    renderShotInfo(els.shotInfo, null, "サンプル写真には撮影情報がありません。");
  }

  async function runAiCritique() {
    if (state.busy) return;
    if (!state.photoDataUrl) {
      toast("先に写真を選んでください");
      return;
    }
    collectSetup();
    state.busy = true;
    state.currentResult = null;
    showScreen("loading");
    els.loadingText.textContent = "作品として、構図、光、色、感動レベルを見ています。";
    try {
      const meta = {
        id: String(Date.now()),
        title: state.title,
        photographer: state.photographer,
        genre: state.genre,
        genreName: genreName(state.genre),
        photoDataUrl: state.photoDataUrl,
        shotInfo: state.shotInfo,
        previous: state.compareBase,
      };
      const result = await window.PhotoAnalyzer.critiquePhoto(state.photoDataUrl, meta);
      els.loadingText.textContent = "点数帯に合わせて講評をまとめています。";
      renderResult(result, meta);
      persistResult(result, meta);
      state.compareBase = null;
      showScreen("result");
    } catch (error) {
      if (state.currentResult && state.currentResult.result) {
        showScreen("result");
      } else {
        showScreen("setup");
        toast(error && error.message ? error.message : "講評に失敗しました");
      }
    } finally {
      state.busy = false;
    }
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      const image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = reject;
      image.src = src;
    });
  }

  function wrapLines(ctx, text, maxWidth) {
    const chars = String(text || "").split("");
    const lines = [];
    let line = "";
    chars.forEach(function (char) {
      const test = line + char;
      if (line && ctx.measureText(test).width > maxWidth) {
        lines.push(line);
        line = char;
      } else {
        line = test;
      }
    });
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }

  function drawWrapped(ctx, text, x, y, maxWidth, lineHeight) {
    const lines = wrapLines(ctx, text, maxWidth);
    lines.forEach(function (line, index) {
      ctx.fillText(line, x, y + index * lineHeight);
    });
    return lines.length * lineHeight;
  }

  function samplePhotoColors(photo) {
    const canvas = document.createElement("canvas");
    canvas.width = 24;
    canvas.height = 24;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(photo, 0, 0, 24, 24);
    const data = ctx.getImageData(0, 0, 24, 24).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let sat = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      const max = Math.max(data[i], data[i + 1], data[i + 2]);
      const min = Math.min(data[i], data[i + 1], data[i + 2]);
      sat += max === 0 ? 0 : (max - min) / max;
      n += 1;
    }
    r = Math.round(r / n);
    g = Math.round(g / n);
    b = Math.round(b / n);
    return { r: r, g: g, b: b, sat: sat / n, gray: sat / n < 0.12 };
  }

  function cardFont(weight, size) {
    return weight + " " + size + "px " + CARD_FONT;
  }

  async function ensureCardFonts() {
    if (!document.fonts || !document.fonts.load) return;
    try {
      await Promise.all([
        document.fonts.load(cardFont(400, 18)),
        document.fonts.load(cardFont(500, 22)),
        document.fonts.load(cardFont(700, 30)),
        document.fonts.load(cardFont(900, 64)),
        document.fonts.load(cardFont(900, 154)),
        document.fonts.load(cardFont(500, 28)),
        document.fonts.load(cardFont(500, 34)),
        document.fonts.load('400 32px "Zen Kurenaido"'),
      ]);
    } catch (error) {}
  }

  function cardTheme(band, photo) {
    const sample = photo ? samplePhotoColors(photo) : { r: 120, g: 160, b: 200, sat: 0.2, gray: false };
    if (band === "love") {
      return {
        bg: "#fff7fb",
        wash: "#ffeaf3",
        panel: "#ffffff",
        header: "#f4b7cb",
        headerInk: "#5a3144",
        banner: "#ffd0e2",
        banner2: "#ffe7f0",
        text: "#4a3040",
        muted: "#8a6172",
        accent: "#d4537c",
        score: "#b83d6c",
        line: "#f3c6d6",
        photoBg: "#ffe8f1",
        comment: "#b83d6c",
        commentWash: "#ffe4ef",
        commentWash2: "#ffd0e4",
        critiqueBar: "#c4537c",
        critiqueInk: "#ffffff",
        laurel: "#e39ab4",
        catFill: {
          composition: "#fff4f8",
          light: "#fff8f1",
          color: "#ffeef5",
          emotion: "#fff0f7",
        },
        badgeBg: "#ffe0ec",
      };
    }
    if (sample.gray) {
      return {
        bg: "#f4f7fb",
        wash: "#e7eef6",
        panel: "#ffffff",
        header: "#16365c",
        headerInk: "#ffffff",
        banner: "#1f4f86",
        banner2: "#2d6aa8",
        text: "#1b334c",
        muted: "#5d7388",
        accent: "#1f4f86",
        score: "#ffffff",
        line: "#d5e2ee",
        photoBg: "#e4ebf2",
        comment: "#1f4f86",
        commentWash: "#e8f1f8",
        commentWash2: "#dce8f4",
        critiqueBar: "#16365c",
        critiqueInk: "#ffffff",
        laurel: "#d7e6f5",
        catFill: {
          composition: "#f3f8fd",
          light: "#f4f8fc",
          color: "#f2f7fc",
          emotion: "#f5f8fc",
        },
        badgeBg: "#e4eef8",
      };
    }
    return {
      bg: "#f7fbfe",
      wash: "#eaf3fb",
      panel: "#ffffff",
      header: "#c5def4",
      headerInk: "#1d3d5c",
      banner: "#b9daf4",
      banner2: "#f3d5e4",
      text: "#24384c",
      muted: "#6b7c8c",
      accent: "#2b6ea3",
      score: "#1d4e7a",
      line: "#d7e6f2",
      photoBg: "#eef4f8",
      comment: "#2b5f8a",
      commentWash: "#dcecf8",
      commentWash2: "#f6dce8",
      critiqueBar: "#1f4f86",
      critiqueInk: "#ffffff",
      laurel: "#8eb4d4",
      catFill: {
        composition: "#f3f9ff",
        light: "#fff9ee",
        color: "#fff4f8",
        emotion: "#f7f4ff",
      },
      badgeBg: "#e7f2fb",
    };
  }

  function drawHeart(ctx, x, y, size, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y + size * 0.3);
    ctx.bezierCurveTo(x, y, x - size * 0.5, y, x - size * 0.5, y + size * 0.3);
    ctx.bezierCurveTo(x - size * 0.5, y + size * 0.6, x, y + size * 0.85, x, y + size);
    ctx.bezierCurveTo(x, y + size * 0.85, x + size * 0.5, y + size * 0.6, x + size * 0.5, y + size * 0.3);
    ctx.bezierCurveTo(x + size * 0.5, y, x, y, x, y + size * 0.3);
    ctx.fill();
    ctx.restore();
  }

  function drawSpark(ctx, x, y, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x, y + size);
    ctx.moveTo(x - size, y);
    ctx.lineTo(x + size, y);
    ctx.stroke();
    ctx.restore();
  }

  function drawContainedPhoto(ctx, photo, x, y, boxW, boxH, fill) {
    ctx.save();
    roundRect(ctx, x, y, boxW, boxH, 10);
    ctx.clip();
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, boxW, boxH);
    const scale = Math.min(boxW / photo.width, boxH / photo.height);
    const drawW = photo.width * scale;
    const drawH = photo.height * scale;
    ctx.drawImage(photo, x + (boxW - drawW) / 2, y + (boxH - drawH) / 2, drawW, drawH);
    ctx.restore();
    ctx.save();
    roundRect(ctx, x, y, boxW, boxH, 10);
    ctx.strokeStyle = "rgba(255,255,255,0.72)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    return { drawW: drawW, drawH: drawH, dx: x + (boxW - drawW) / 2, dy: y + (boxH - drawH) / 2 };
  }

  function clipCommentPhrase(text, max) {
    const source = String(text || "").replace(/[、。\s]+$/g, "");
    if (source.length <= max) return source;
    const cut = source.slice(0, max);
    const marks = ["と", "の", "や", "、"];
    let idx = -1;
    marks.forEach(function (mark) {
      idx = Math.max(idx, cut.lastIndexOf(mark));
    });
    return (idx >= 4 ? cut.slice(0, idx) : cut).replace(/[とのや、]$/g, "");
  }

  function stripCaptionLead(text) {
    let source = String(text || "").trim();
    const patterns = [
      /^写真の内容[:：]\s*/,
      /^この写真の主題は[:：、]?\s*/,
      /^この画像の主題は[:：、]?\s*/,
      /^画面の主題は[:：、]?\s*/,
      /^写真の主題は[:：、]?\s*/,
      /^主題は[:：、]?\s*/,
      /^主題[:：]\s*/,
      /^この写真は、?/,
      /^この画像は、?/,
      /^画面には、?/,
      /^画面は、?/,
    ];
    let changed = true;
    while (changed) {
      changed = false;
      patterns.forEach(function (pattern) {
        const next = source.replace(pattern, "");
        if (next !== source) {
          source = next.trim();
          changed = true;
        }
      });
    }
    return source;
  }

  function isUsableSubject(subject) {
    const value = String(subject || "");
    if (value.length < 2 && !/^[海波山月花船空]$/.test(value)) return false;
    if (/主題|写真の内容|この写真|この画像|画面の|雰囲気|構図として|として|明るさ|白飛び|黒つぶれ|シャープ|中庸|控えめ|強め|自然寄り/.test(value)) return false;
    if (/[、,]/.test(value)) return false;
    if (/[はがをにへとで]$/.test(value)) return false;
    if (/浮か|映っ|見え|並ん|立っ|写っ|広が|当たる/.test(value)) return false;
    if (/が|を/.test(value) && /[るうくすつぬふむいたっび]$/.test(value)) return false;
    return true;
  }

  function sceneSubject(text) {
    const source = String(text || "");
    const preferred = ["女の子", "男の子", "少女", "少年", "子ども", "子供", "人物", "女性", "男性", "海", "波", "岩場", "港", "山", "月", "花", "船", "建物", "ビル", "空"];
    const found = preferred.filter(function (noun) {
      if (noun === "空") return /空(?!気)/.test(source);
      if (noun === "波") return /波頭|波が|波の|白い波/.test(source);
      return source.indexOf(noun) >= 0;
    });
    const person = ["女の子", "男の子", "少女", "少年", "子ども", "子供", "人物", "女性", "男性"].filter(function (noun) {
      return found.indexOf(noun) >= 0;
    })[0];
    if (found.indexOf("ビル") >= 0 && found.indexOf("建物") >= 0) {
      found.splice(found.indexOf("建物"), 1);
    }
    if (person && found.indexOf("海") >= 0) return "海辺の" + person;
    if (found.indexOf("岩場") >= 0 && found.indexOf("海") >= 0) return "海と岩場";
    if (person && found.length >= 2) return found[1] === person ? found[0] + "の" + person : person + "と" + found[1];
    if (found.indexOf("夜景") < 0 && source.indexOf("夜景") >= 0 && found.indexOf("ビル") >= 0) return "夜景のビル";
    if (found.length >= 2) return found[0] + "と" + found[1];
    if (found.length === 1) return found[0];
    return "";
  }

  function looksLikeSceneClause(subject) {
    return /を|が占め|広が|立って|写って|占め/.test(String(subject || ""));
  }

  function captionSubject(text) {
    const first = stripCaptionLead(String(text || "").split(/[。！？]/)[0] || "");
    let subject = first.split(/で、|です|であり|で塗り/)[0] || first;
    subject = subject
      .replace(/を描いた.*$/, "")
      .replace(/が描かれて.*$/, "")
      .replace(/が写って.*$/, "")
      .replace(/中央に垂直に立つ/, "")
      .replace(/^[、\s]+|[、\s]+$/g, "");
    subject = clipCommentPhrase(subject, 16);
    const scene = sceneSubject(text);
    if (isUsableSubject(subject) && !looksLikeSceneClause(subject) && subject.indexOf("に") < 0) return subject;
    return scene || (isUsableSubject(subject) ? subject : "");
  }

  function commentSeed(text) {
    let hash = 2166136261;
    const source = String(text || "");
    for (let i = 0; i < source.length; i += 1) {
      hash ^= source.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash >>> 0;
  }

  function uniquePush(list, value) {
    const text = String(value || "").replace(/[、。\s]+$/g, "");
    if (text.length < 2) return;
    if (list.indexOf(text) < 0) list.push(text);
  }

  function extractCommentDetails(text, subject) {
    const source = String(text || "");
    const details = {
      subject: subject || "",
      place: "",
      light: "",
      color: "",
      moment: "",
      contrast: "",
      form: "",
      flatColor: /階調の変化もなく|一様な|同じ色で均一|単色で塗りつぶ/.test(source),
    };

    const placeUnclear = /中央も四隅も区別がなく|区別がなく/.test(source);
    if (!placeUnclear && /右端に|右端の|画面の右端/.test(source)) details.place = "右端";
    else if (!placeUnclear && /右上に|右上の|画面の右上|月は画面の右上/.test(source)) details.place = "右上";
    else if (!placeUnclear && /左上に|左上の|画面の左上/.test(source)) details.place = "左上";
    else if (!placeUnclear && /左端に|左端の|画面の左端/.test(source)) details.place = "左端";
    else if (!placeUnclear && /中央に|中央の|ほぼ中央/.test(source)) details.place = "中央";

    const lightUnclear = /光の方向は明確ではな|光の方向は明確には描かれず|光の方向や質は明確には描かれておらず|光の方向や質、立体感、ハイライトとシャドウはまったく存在しません/.test(source);
    const hasGradient = /グラデーション/.test(source) && !/グラデーションもない|グラデーションはな/.test(source);
    if (!lightUnclear && /右上/.test(source) && /光|照ら/.test(source)) details.light = "右上からの光";
    else if (!lightUnclear && /左上/.test(source) && /光/.test(source)) details.light = "左上からの光";
    else if (/逆光/.test(source)) details.light = "逆光の影";
    else if (!lightUnclear && /夕暮|夕焼|夕日|夕景/.test(source)) details.light = "夕暮れの光";
    else if (!lightUnclear && /夜明け|薄明/.test(source)) details.light = "薄明の光";
    else if (/朝日|朝焼|朝の光/.test(source)) details.light = "朝の光";
    else if (!lightUnclear && /柔らか/.test(source) && /光/.test(source)) details.light = "柔らかい光";
    else if (hasGradient && /空/.test(source)) details.light = "空のグラデーション";

    if (/青緑/.test(source)) details.color = source.indexOf("海") >= 0 ? "青緑の海" : "青緑の色";
    else if (/青灰/.test(source) && /ベージュ/.test(source)) details.color = "青灰からベージュの空";
    else if (/青灰/.test(source)) details.color = "青灰の空";
    else if (/濃紺|紺色|深い青|濃い青|青みがかった紺/.test(source)) details.color = "深い青";
    else if (/暗緑/.test(source) && /ベージュ/.test(source)) details.color = "暗緑とベージュ";
    else if (/暗緑/.test(source)) details.color = "暗緑の色面";
    else if (/青/.test(source) && /ベージュ/.test(source)) details.color = "青とベージュ";
    else if (/黄土/.test(source)) details.color = "黄土色の空";
    else if (/赤い花|赤い/.test(source) && /花/.test(source)) details.color = "赤い花の色";
    else if (/白黒|モノクロ|モノトーン/.test(source)) details.color = "白黒の階調";
    else if (/低彩度/.test(source)) details.color = "抑えた彩度";
    else if (hasGradient) details.color = "色のグラデーション";

    if (/白い波頭|波が砕ける|砕ける瞬間/.test(source)) details.moment = "砕ける波";
    else if (/海を見て|海を見つ/.test(source)) details.moment = "海を見つめる姿";
    else if (/月が浮か|円形の月|丸い月|月は画面の右上|浮かぶ丸い月/.test(source)) details.moment = "浮かぶ月";
    else if (/シルエット/.test(source)) details.moment = /港/.test(source) ? "港のシルエット" : "シルエット";
    else if (/クレーン/.test(source)) details.moment = "並ぶクレーン";
    else if (/水面/.test(source) && /映/.test(source)) details.moment = "水面の反射";

    if (/小さな/.test(source) && /海/.test(source) && /女の子|少女|人物|人影/.test(source)) {
      details.contrast = "広い海と小さな人物";
    } else if (/大きな空/.test(source) && /港|小さ/.test(source)) {
      details.contrast = "大きな空と小さな港";
    } else if (/スケール/.test(source)) details.contrast = "スケールの対比";
    else if (/色面の対比|三つの色面|三色/.test(source)) details.contrast = "色面の対比";
    else if (/幾何学/.test(source)) details.contrast = "幾何学的な形";
    else if (/山/.test(source) && /月/.test(source)) details.contrast = "稜線と月の配置";

    if (/長方形/.test(source)) details.form = "長方形";
    else if (/三角形/.test(source)) details.form = "三角形の山";
    else if (/水平線|水平な境界/.test(source)) details.form = "水平線";
    else if (/防波堤/.test(source)) details.form = "防波堤";
    else if (/岩場/.test(source)) details.form = "岩場";

    return details;
  }

  function finishLead(text) {
    let line = String(text || "").replace(/[、。\s]+$/g, "");
    if (line.length > 20) line = clipCommentPhrase(line, 20);
    return line + "、";
  }

  function finishClose(text) {
    let line = String(text || "").replace(/[、。\s]+$/g, "");
    if (line.length > 28) line = clipCommentPhrase(line, 28);
    return line + "。";
  }

  function poeticLeads(text, details, subject) {
    const source = String(text || "");
    const leads = [];
    if (/夕暮|夕焼|夕日|夕景/.test(source)) uniquePush(leads, "夕暮れの光の中にある");
    if (/夜明け|薄明/.test(source)) uniquePush(leads, "夜明けの光の中にある");
    if (/朝日|朝の光|朝焼/.test(source)) uniquePush(leads, "朝の光の中にある");
    if (/夜景|夜空/.test(source)) uniquePush(leads, "夜の光の中にある");
    if (/海/.test(source)) uniquePush(leads, "広い海の前にある");
    if (/港/.test(source)) uniquePush(leads, "大きな空の下にある");
    if (/山/.test(source) && /月/.test(source)) uniquePush(leads, "月明かりの中にある");
    if (/花/.test(source)) uniquePush(leads, "花の色の中にある");
    if (details.flatColor && details.color) uniquePush(leads, details.color + "の中にある");
    if (/柔らか/.test(source) && /光/.test(source) && !/光の方向は明確/.test(source)) {
      uniquePush(leads, "柔らかい光の中にある");
    }
    if (/静か|静けさ|静寂|静謐/.test(source) && !/海/.test(source)) uniquePush(leads, "静けさの中にある");
    if (details.color && !details.flatColor && leads.length < 2) uniquePush(leads, details.color + "の中にある");
    if (!leads.length && isUsableSubject(subject)) uniquePush(leads, clipCommentPhrase(subject, 10) + "の前にある");
    if (!leads.length) uniquePush(leads, "画面に残る光の中にある");
    return leads;
  }

  function isFallbackSeen(text) {
    const source = String(text || "");
    if (!source) return true;
    if (/^(ポートレート|風景|商品・物撮り|イベント・記録|建築|スナップ|その他|写真)として、/.test(source)) return true;
    if (/^(全体に暗め|全体に明るめ|明るさは中庸)で、/.test(source)) return true;
    return /明るさは中庸|全体に暗め|全体に明るめ/.test(source) && /白飛び|黒つぶれ|シャープ|色は控えめ|色が強め|色は自然寄り/.test(source);
  }

  function weakestCategory(result) {
    const categories = (result && result.categories) || [];
    if (!categories.length) return null;
    return categories.slice().sort(function (a, b) {
      return a.score - b.score;
    })[0];
  }

  function improvementCommentLines(result) {
    const text = String((result && result.seen) || "");
    const total = Number((result && result.total) || 0);
    const seed = commentSeed(text + "|" + String(total));
    const weak = weakestCategory(result);
    const weakId = weak && weak.id;
    const specificLeads = [];
    const specificCloses = [];
    const leads = [];
    const closes = [];

    if (/ハンバーガー|バーガー|ポテト|料理|食事|皿の上|テーブルの上/.test(text)) {
      uniquePush(specificLeads, "食事の記録で止まっている");
      uniquePush(specificLeads, "日常の食卓で止まっている");
      uniquePush(specificCloses, "料理を作品として立てたい");
    } else if (/イラスト|図形|単純化|写真というより/.test(text)) {
      uniquePush(specificLeads, "形は整っている");
      uniquePush(specificCloses, "質感と奥行きを足したい");
    }
    if (/甘く見える|ピンボケ|ピントが甘|ピントが甘い|全体に甘い/.test(text)) {
      uniquePush(specificLeads, "描写がまだ甘い");
      uniquePush(specificCloses, "主題のピントを詰めたい");
    }
    if (/平坦|のっぺり|立体感はほとんど|立体感が乏|光の方向は明確ではな/.test(text)) {
      uniquePush(specificLeads, "光の立体感が弱い");
      uniquePush(specificCloses, "陰影で立体感を足したい");
    }
    if (/全体に暗め/.test(text) || (/黒つぶれ/.test(text) && !/黒つぶれは少ない/.test(text))) {
      uniquePush(specificLeads, "暗さに沈んでいる");
      uniquePush(specificCloses, "見せたい部分に光を集めたい");
    }
    if ((/白飛びが目立つ|白飛びしている/.test(text)) && !/白飛びや黒つぶれは少ない/.test(text)) {
      uniquePush(specificLeads, "明るい部分が飛びやすい");
      uniquePush(specificCloses, "ハイライトを残して撮りたい");
    }

    if (weakId === "composition") {
      uniquePush(leads, "主題の置き方がまだ弱い");
      uniquePush(leads, "切り取りがまだ甘い");
      uniquePush(closes, "立ち位置と余白を詰めたい");
    } else if (weakId === "light") {
      uniquePush(leads, "光の向きがまだ弱い");
      uniquePush(leads, "光の見せ場が足りない");
      uniquePush(closes, "見せたい部分に光を集めたい");
    } else if (weakId === "color") {
      uniquePush(leads, "色の方針がまだ散っている");
      uniquePush(leads, "色の印象が定まっていない");
      uniquePush(closes, "残す色をもっと決めたい");
    } else {
      uniquePush(leads, "見る理由がまだ弱い");
      uniquePush(leads, "決定力がまだ足りない");
      uniquePush(closes, "作品としての一点を足したい");
    }

    const leadPool = specificLeads.length ? specificLeads : leads;
    const closePool = specificCloses.length ? specificCloses.concat(closes) : closes;
    if (!leadPool.length) uniquePush(leadPool, "成立はしているが決め手が弱い");
    if (!closePool.length) uniquePush(closePool, "作品としての詰めがまだ足りない");

    const lead = leadPool[seed % leadPool.length];
    let close = closePool[(seed >>> 3) % closePool.length];
    if (close.indexOf(lead.replace(/で止まっている$|がまだ弱い$|がまだ甘い$|がまだ足りない$/, "")) >= 0 && closePool.length > 1) {
      close = closePool[((seed >>> 3) + 1) % closePool.length];
    }
    return [finishLead(lead), finishClose(close)];
  }

  function fallbackCommentLines(text, total) {
    const source = String(text || "");
    const seed = commentSeed(source + "|" + String(total || ""));
    const leads = [];
    if (/全体に暗め/.test(source)) {
      uniquePush(leads, "落ち着いた暗さの中にある");
      uniquePush(leads, "深い影の中にある");
    } else if (/全体に明るめ/.test(source)) {
      uniquePush(leads, "明るい光の中にある");
      uniquePush(leads, "やわらかな明るさの中にある");
    } else {
      uniquePush(leads, "やわらかな光の中にある");
      uniquePush(leads, "画面に残る光の中にある");
    }
    if (/白飛び/.test(source) && !/白飛びや黒つぶれは少ない/.test(source)) uniquePush(leads, "強い光の中にある");
    if (/黒つぶれ/.test(source) && !/白飛びや黒つぶれは少ない/.test(source)) uniquePush(leads, "深い影の中にある");
    if (/色は控えめ/.test(source)) uniquePush(leads, "抑えた色の中にある");
    if (/色が強め/.test(source)) uniquePush(leads, "強い色の中にある");

    const beauties = [];
    if (/色は控えめ/.test(source)) uniquePush(beauties, "抑えた色合いの美しさ");
    if (/色が強め/.test(source)) uniquePush(beauties, "強い色の美しさ");
    if (/色は自然寄り/.test(source)) uniquePush(beauties, "自然な色合いの美しさ");
    if (/細部まで比較的はっきり/.test(source)) uniquePush(beauties, "澄んだ描写の美しさ");
    if (/全体に甘く見える/.test(source)) uniquePush(beauties, "やわらかな描写の美しさ");
    if (/全体に暗め/.test(source)) uniquePush(beauties, "暗さの中に残る光の美しさ");
    if (/全体に明るめ/.test(source)) uniquePush(beauties, "明るい画面の美しさ");
    if (!beauties.length) uniquePush(beauties, "画面に残る色と光の美しさ");

    const lead = leads[seed % leads.length];
    let beauty = beauties[(seed >>> 3) % beauties.length];
    if (beauty.indexOf(lead.replace(/の中にある$/, "")) >= 0 && beauties.length > 1) {
      beauty = beauties[((seed >>> 3) + 1) % beauties.length];
    }
    return [finishLead(lead), finishClose(beauty + "が心に残る一枚です")];
  }

  function beautyPhrase(text, details, subject) {
    const source = String(text || "");
    if (details.contrast === "広い海と小さな人物") return "小さな姿と青緑の海の美しさ";
    if (details.contrast === "大きな空と小さな港") return "大きな空と小さな港の美しさ";
    if (/山/.test(source) && /月/.test(source)) {
      const first = source.split(/[。！？]/)[0] || source;
      return /二つ/.test(first) ? "二つの山と浮かぶ月の美しさ" : "稜線と淡い月の美しさ";
    }
    if (details.flatColor && details.color) return details.color + "の静けさ";
    if (/花/.test(source)) return /赤/.test(source) ? "赤い花の美しさ" : "花の美しさ";
    if (details.color && /長方形|色面|ベージュ/.test(source)) return details.color + "の美しさ";
    if (details.moment === "砕ける波") return "砕ける波と広い海の美しさ";
    if (details.moment === "水面の反射") return "水面に映る夜景の美しさ";
    if (details.color && isUsableSubject(subject)) return clipCommentPhrase(subject, 10) + "の美しさ";
    if (isUsableSubject(subject)) return clipCommentPhrase(subject, 12) + "の美しさ";
    if (details.color) return details.color + "の美しさ";
    return "画面に残る色と光の美しさ";
  }

  function cardCommentLines(result) {
    const text = String((result && result.seen) || "");
    if (Number((result && result.total) || 0) < 80) return improvementCommentLines(result);
    if (isFallbackSeen(text)) return fallbackCommentLines(text, result && result.total);
    const subject = captionSubject(text);
    const details = extractCommentDetails(text, subject);
    const seed = commentSeed(text + "|" + String((result && result.total) || ""));
    const leads = poeticLeads(text, details, subject);
    const beauty = beautyPhrase(text, details, subject);
    let lead = leads[seed % leads.length];
    if (beauty.indexOf(lead.replace(/の中にある$|の前にある$|の下にある$/, "")) >= 0 && leads.length > 1) {
      lead = leads[(seed + 1) % leads.length];
    }
    return [finishLead(lead), finishClose(beauty + "が心に残る一枚です")];
  }

  function drawSoftLeaf(ctx, x, y, angle, length, width, fill, fillAlpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(width, -length * 0.42, 0.2, -length);
    ctx.quadraticCurveTo(-width, -length * 0.42, 0, 0);
    ctx.closePath();
    ctx.globalAlpha = fillAlpha == null ? 0.42 : fillAlpha;
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.globalAlpha = Math.min(1, (fillAlpha == null ? 0.42 : fillAlpha) + 0.4);
    ctx.strokeStyle = fill;
    ctx.lineWidth = 1.35;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.quadraticCurveTo(0.4, -length * 0.5, 0.1, -length + 1.5);
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function drawBlossom(ctx, x, y, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = color;
    for (let i = 0; i < 5; i += 1) {
      const a = (Math.PI * 2 * i) / 5 - Math.PI / 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 3.4, Math.sin(a) * 3.4, 2.6, 1.7, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#f3d7a4";
    ctx.beginPath();
    ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawLeaf(ctx, x, y, flip, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.18, 1.18);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7;
    ctx.lineCap = "round";
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    if (flip) {
      ctx.moveTo(-8, 50);
      ctx.quadraticCurveTo(10, 16, -2, -16);
      ctx.quadraticCurveTo(-12, -38, 2, -56);
    } else {
      ctx.moveTo(8, 46);
      ctx.quadraticCurveTo(-10, 14, 2, -18);
      ctx.quadraticCurveTo(10, -34, -2, -46);
    }
    ctx.stroke();

    const leaves = flip
      ? [
          [-10, 36, -2.15, 18, 7],
          [6, 26, 0.95, 17, 6.5],
          [-8, 14, -2.05, 18, 7],
          [8, 4, 1.05, 16, 6],
          [-6, -8, -1.85, 17, 6.5],
          [6, -20, 0.8, 16, 6],
          [-2, -34, -0.35, 15, 5.5],
          [8, -44, 0.55, 14, 5],
        ]
      : [
          [10, 32, 2.2, 17, 6.5],
          [-6, 22, -1.05, 16, 6],
          [8, 10, 2.05, 17, 6.5],
          [-8, 0, -1.15, 16, 6],
          [4, -14, 1.7, 15, 5.5],
          [-4, -26, -0.7, 14, 5],
        ];
    leaves.forEach(function (leaf) {
      drawSoftLeaf(ctx, leaf[0], leaf[1], leaf[2], leaf[3], leaf[4], color);
    });
    drawBlossom(ctx, flip ? 4 : 0, flip ? -50 : -40, flip ? "#d9c3ea" : "#f0c7b0");
    ctx.restore();
  }

  function drawCameraMark(ctx, x, y, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = "round";
    roundRect(ctx, x, y + 4, 30, 22, 5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + 8, y + 4);
    ctx.lineTo(x + 12, y);
    ctx.lineTo(x + 20, y);
    ctx.lineTo(x + 24, y + 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + 15, y + 15, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawPhotoComment(ctx, result, theme, x, y, w, h) {
    if (h < 70) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    const wash = ctx.createLinearGradient(x, y, x + w, y + h * 0.2);
    wash.addColorStop(0, theme.commentWash || theme.bg);
    wash.addColorStop(0.55, theme.bg);
    wash.addColorStop(1, theme.commentWash2 || theme.wash);
    ctx.fillStyle = wash;
    ctx.fillRect(x, y, w, h);

    const fade = ctx.createLinearGradient(x, y, x, y + 28);
    fade.addColorStop(0, "rgba(255,255,255,0.55)");
    fade.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = fade;
    ctx.fillRect(x, y, w, 28);

    ctx.globalAlpha = 0.22;
    ctx.fillStyle = theme.commentWash || theme.wash;
    ctx.beginPath();
    ctx.ellipse(x + w * 0.34, y + h * 0.62, w * 0.26, Math.max(40, h * 0.28), -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = theme.commentWash2 || theme.wash;
    ctx.beginPath();
    ctx.ellipse(x + w * 0.70, y + h * 0.50, w * 0.24, Math.max(36, h * 0.24), 0.08, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    const lines = cardCommentLines(result);
    const ink = theme.comment || theme.accent;
    const mid = y + Math.min(h * 0.54, Math.max(86, h / 2));
    drawLeaf(ctx, x + 48, mid + 20, false, theme.accent);
    drawLeaf(ctx, x + w - 46, mid + 14, true, theme.accent);

    const maxW = w - 210;
    let fontSize = 32;
    ctx.font = "400 " + fontSize + "px " + COMMENT_FONT;
    while (fontSize > 22 && (ctx.measureText(lines[0]).width > maxW || ctx.measureText(lines[1]).width > maxW)) {
      fontSize -= 1;
      ctx.font = "400 " + fontSize + "px " + COMMENT_FONT;
    }

    ctx.save();
    ctx.translate(x + w * 0.50, mid + 4);
    ctx.rotate(-7 * Math.PI / 180);
    drawCameraMark(ctx, -w * 0.34, -38, ink);
    ctx.fillStyle = ink;
    ctx.font = "400 " + fontSize + "px " + COMMENT_FONT;
    ctx.fillText(lines[0], -w * 0.30, -8);
    ctx.fillText(lines[1], -w * 0.28, 32);
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-w * 0.20, 50);
    ctx.quadraticCurveTo(w * 0.04, 62, w * 0.22, 44);
    ctx.quadraticCurveTo(w * 0.28, 40, w * 0.30, 48);
    ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawLaurel(ctx, x, y, flip, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.beginPath();
    ctx.moveTo(4, 54);
    ctx.quadraticCurveTo(-18, 10, -4, -46);
    ctx.stroke();
    for (let i = 0; i < 9; i += 1) {
      const t = i / 8;
      const ly = 48 - i * 11;
      const lx = -1 - Math.sin(t * Math.PI) * 12;
      drawSoftLeaf(ctx, lx - 9, ly, -1.05, 14, 4.6, color, 0.82);
      drawSoftLeaf(ctx, lx + 7, ly - 4, 0.95, 13, 4.2, color, 0.82);
    }
    ctx.restore();
  }

  function fillSoftCard(ctx, x, y, w, h, r, fill) {
    ctx.save();
    ctx.shadowColor = "rgba(36, 64, 96, 0.08)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 4;
    roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.restore();
    ctx.save();
    roundRect(ctx, x, y, w, h, r);
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
  }

  function categoryChip(id) {
    if (id === "composition") return { bg: "#d7ebfb", ink: "#2b6ea3" };
    if (id === "light") return { bg: "#fff1c9", ink: "#a67c12" };
    if (id === "color") return { bg: "#f8d7e6", ink: "#c4537c" };
    return { bg: "#e6ddf8", ink: "#6b5aa8" };
  }

  function critiqueBodyLines(comment) {
    const text = String(comment || "");
    const matched = text.match(/良い点[:：]\s*([\s\S]*?)\s*悪い点[:：]\s*([\s\S]*?)\s*改善方法[:：]\s*([\s\S]*)/);
    if (matched) {
      return ["良い点：" + matched[1].trim(), "悪い点：" + matched[2].trim(), "改善方法：" + matched[3].trim()];
    }
    return [text];
  }

  function drawCategoryIcon(ctx, id, x, y, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.4;
    if (id === "composition") {
      ctx.strokeRect(x, y, 22, 18);
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 14);
      ctx.lineTo(x + 10, y + 8);
      ctx.lineTo(x + 14, y + 12);
      ctx.lineTo(x + 19, y + 6);
      ctx.stroke();
    } else if (id === "light") {
      ctx.beginPath();
      ctx.arc(x + 11, y + 10, 6, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i += 1) {
        const a = (Math.PI * 2 * i) / 8;
        ctx.beginPath();
        ctx.moveTo(x + 11 + Math.cos(a) * 9, y + 10 + Math.sin(a) * 9);
        ctx.lineTo(x + 11 + Math.cos(a) * 12, y + 10 + Math.sin(a) * 12);
        ctx.stroke();
      }
    } else if (id === "color") {
      ctx.beginPath();
      ctx.arc(x + 11, y + 11, 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + 8, y + 8, 2, 0, Math.PI * 2);
      ctx.arc(x + 14, y + 8, 2, 0, Math.PI * 2);
      ctx.arc(x + 11, y + 14, 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      drawHeart(ctx, x + 11, y + 2, 16, color);
    }
    ctx.restore();
  }

  function scoreLabel(score) {
    if (score >= 22) return "良い";
    if (score >= 19) return "やや良い";
    if (score >= 16) return "標準";
    return "弱い";
  }

  function critiqueSections(result) {
    return result.categories.map(function (category) {
      return {
        id: category.id,
        title: category.name,
        lines: critiqueBodyLines(category.comment),
      };
    });
  }

  function bannerInk(theme) {
    return theme.score;
  }

  function headerInk(theme) {
    return theme.headerInk || theme.text;
  }

  async function buildResultCardCanvas() {
    const result = state.currentResult.result;
    const meta = state.currentResult.meta;
    const photo = meta.photoDataUrl ? await loadImage(meta.photoDataUrl) : null;
    await ensureCardFonts();
    const theme = cardTheme(result.persona.band, photo);
    const sections = critiqueSections(result);
    const width = 1600;
    const pad = 22;
    const photoW = 948;
    const panelX = photoW + 16;
    const panelW = width - panelX - pad;
    const measure = document.createElement("canvas").getContext("2d");
    measure.font = cardFont(400, 17);
    const critiqueTextW = panelW - 118;
    let critiqueHeight = 28;
    sections.forEach(function (section) {
      let block = 18;
      section.lines.forEach(function (line) {
        block += wrapLines(measure, line, critiqueTextW).length * 23;
      });
      critiqueHeight += Math.max(56, block) + 12;
    });
    const photoBoxW = photoW - pad;
    const photoNaturalH = photo ? Math.round(photoBoxW * (photo.height / photo.width)) : 0;
    const commentH = 176;
    const headerH = 68;
    const bannerH = 176;
    const cardH = 142;
    const cardGap = 12;
    const panelHeight = pad + headerH + 14 + bannerH + 16 + cardH * 2 + cardGap + 18 + 50 + critiqueHeight + pad;
    const height = Math.max(1080, panelHeight, photoNaturalH + commentH + pad * 2);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    const bgWash = ctx.createLinearGradient(0, 0, width, height);
    bgWash.addColorStop(0, theme.bg);
    bgWash.addColorStop(1, theme.wash);
    ctx.fillStyle = bgWash;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, width - 10, height - 10);

    if (photo) {
      const photoBoxH = Math.min(photoNaturalH, height - pad * 2 - commentH);
      drawContainedPhoto(ctx, photo, pad, pad, photoBoxW, photoBoxH, theme.photoBg);
      drawPhotoComment(ctx, result, theme, pad, pad + photoBoxH, photoBoxW, height - pad * 2 - photoBoxH);
    }

    let y = pad;
    fillSoftCard(ctx, panelX, y, panelW, headerH, 22, theme.header);
    ctx.fillStyle = headerInk(theme);
    ctx.font = cardFont(700, 30);
    ctx.fillText("AI写真採点結果", panelX + 78, y + 44);
    drawCameraMark(ctx, panelX + 28, y + 24, headerInk(theme));
    drawSpark(ctx, panelX + panelW - 42, y + 22, 8, headerInk(theme));
    drawSpark(ctx, panelX + panelW - 24, y + 38, 5, headerInk(theme));

    y += headerH + 14;
    const bannerGrad = ctx.createLinearGradient(panelX, y, panelX + panelW, y + bannerH);
    bannerGrad.addColorStop(0, theme.banner);
    bannerGrad.addColorStop(1, theme.banner2);
    fillSoftCard(ctx, panelX, y, panelW, bannerH, 24, bannerGrad);
    ctx.fillStyle = bannerInk(theme);
    ctx.font = cardFont(500, 22);
    ctx.fillText("総合得点", panelX + 28, y + 40);
    ctx.font = cardFont(900, 154);
    const totalText = String(result.total);
    const totalW = ctx.measureText(totalText).width;
    const denom = "/100点";
    ctx.font = cardFont(500, 34);
    const denomW = ctx.measureText(denom).width;
    const scoreLeft = panelX + (panelW - totalW - denomW - 8) / 2;
    ctx.fillStyle = bannerInk(theme);
    ctx.font = cardFont(900, 154);
    ctx.fillText(totalText, scoreLeft, y + 142);
    ctx.font = cardFont(500, 34);
    ctx.fillText(denom, scoreLeft + totalW + 8, y + 138);
    drawLaurel(ctx, panelX + 58, y + 92, false, theme.laurel);
    drawLaurel(ctx, panelX + panelW - 58, y + 92, true, theme.laurel);

    y += bannerH + 16;
    const cardW = (panelW - cardGap) / 2;
    result.categories.forEach(function (category, index) {
      const cx = panelX + (index % 2) * (cardW + cardGap);
      const cy = y + Math.floor(index / 2) * (cardH + cardGap);
      const fill = (theme.catFill && theme.catFill[category.id]) || theme.panel;
      fillSoftCard(ctx, cx, cy, cardW, cardH, 20, fill);
      ctx.save();
      roundRect(ctx, cx, cy, cardW, cardH, 20);
      ctx.strokeStyle = theme.line;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
      drawCategoryIcon(ctx, category.id, cx + 16, cy + 18, theme.accent);
      ctx.fillStyle = theme.text;
      ctx.font = cardFont(500, 20);
      ctx.fillText(category.name, cx + 46, cy + 36);
      const badge = scoreLabel(category.score);
      ctx.font = cardFont(500, 14);
      const badgeW = ctx.measureText(badge).width + 16;
      roundRect(ctx, cx + cardW - 14 - badgeW, cy + 14, badgeW, 24, 12);
      ctx.fillStyle = theme.badgeBg || theme.wash;
      ctx.fill();
      ctx.fillStyle = theme.accent;
      ctx.fillText(badge, cx + cardW - 14 - badgeW + 8, cy + 31);
      const num = String(category.score);
      ctx.font = cardFont(900, 64);
      const numW = ctx.measureText(num).width;
      ctx.font = cardFont(500, 28);
      const denW = ctx.measureText("/25").width;
      const scoreRight = cx + cardW - 16;
      ctx.fillStyle = theme.accent;
      ctx.font = cardFont(900, 64);
      ctx.fillText(num, scoreRight - denW - 6 - numW, cy + 118);
      ctx.fillStyle = theme.muted;
      ctx.font = cardFont(500, 28);
      ctx.fillText("/25", scoreRight - denW, cy + 114);
    });

    y += cardH * 2 + cardGap + 18;
    fillSoftCard(ctx, panelX, y, panelW, 46, 16, theme.critiqueBar);
    ctx.fillStyle = theme.critiqueInk;
    ctx.font = cardFont(700, 22);
    ctx.fillText("講評", panelX + 24, y + 31);

    y += 58;
    const remain = height - pad - y;
    fillSoftCard(ctx, panelX, y, panelW, remain, 20, theme.panel);
    let textY = y + 30;
    sections.forEach(function (section) {
      const chip = categoryChip(section.id);
      roundRect(ctx, panelX + 16, textY - 20, 78, 28, 10);
      ctx.fillStyle = chip.bg;
      ctx.fill();
      ctx.fillStyle = chip.ink;
      ctx.font = cardFont(700, 16);
      const chipLabel = section.title;
      ctx.fillText(chipLabel, panelX + 16 + (78 - ctx.measureText(chipLabel).width) / 2, textY);
      const textX = panelX + 106;
      ctx.fillStyle = theme.text;
      ctx.font = cardFont(400, 17);
      section.lines.forEach(function (line) {
        wrapLines(ctx, line, critiqueTextW).forEach(function (wrapped) {
          ctx.fillText(wrapped, textX, textY);
          textY += 23;
        });
      });
      textY += 16;
    });

    if (result.persona.band === "love") {
      drawHeart(ctx, width - 58, 28, 22, theme.accent);
      drawSpark(ctx, width - 96, 40, 8, theme.accent);
    }

    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) { resolve(blob); }, "image/jpeg", 0.9);
    });
  }

  async function prepareShareCard() {
    if (!state.currentResult) return null;
    try {
      const canvas = await buildResultCardCanvas();
      const blob = await canvasToBlob(canvas);
      if (state.currentResult.cardUrl) URL.revokeObjectURL(state.currentResult.cardUrl);
      state.currentResult.cardBlob = blob;
      state.currentResult.cardUrl = URL.createObjectURL(blob);
      if (els.shareCardPreview) {
        els.shareCardPreview.src = state.currentResult.cardUrl;
        els.shareCardPreview.classList.remove("hidden");
      }
      return blob;
    } catch (error) {
      toast("講評カードを作れませんでした");
      return null;
    }
  }

  async function shareResult() {
    if (!state.currentResult) return;
    const blob = state.currentResult.cardBlob || await prepareShareCard();
    if (!blob) return;
    const file = new File([blob], "photo-critique-" + state.currentResult.result.total + ".jpg", { type: "image/jpeg" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: "No photo No life",
          text: "No photo No life " + state.currentResult.result.total + "点",
        });
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    downloadBlob(blob, file.name);
    toast("画像を保存しました。LINEでこの画像を送ってください");
  }

  async function copyResult() {
    if (!state.currentResult) return;
    try {
      await navigator.clipboard.writeText(resultText(state.currentResult.result, state.currentResult.meta));
      toast("講評文をコピーしました");
    } catch (error) {
      toast("コピーできませんでした");
    }
  }

  function downloadBlob(blob, filename) {
    const link = document.createElement("a");
    link.download = filename;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  }

  async function saveResultImage() {
    if (!state.currentResult) return;
    const blob = state.currentResult.cardBlob || await prepareShareCard();
    if (!blob) return;
    downloadBlob(blob, "photo-critique-" + state.currentResult.result.total + ".jpg");
    toast("講評カードを保存しました");
  }

  function bind() {
    document.getElementById("btn-new").addEventListener("click", startNew);
    document.getElementById("btn-sample").addEventListener("click", function () {
      startNew();
      loadSample();
    });
    document.getElementById("btn-setup-sample").addEventListener("click", loadSample);
    els.photoInput.addEventListener("change", function (event) { handleFile(event.target.files[0]); });
    if (els.albumInput) els.albumInput.addEventListener("change", function (event) { handleFile(event.target.files[0]); });
    els.cameraInput.addEventListener("change", function (event) { handleFile(event.target.files[0]); });
    document.getElementById("btn-ai-critique").addEventListener("click", runAiCritique);
    document.getElementById("btn-setup-back").addEventListener("click", function () { showScreen("home"); });
    document.getElementById("btn-share").addEventListener("click", shareResult);
    document.getElementById("btn-copy").addEventListener("click", copyResult);
    document.getElementById("btn-save-image").addEventListener("click", saveResultImage);
    document.getElementById("btn-retake").addEventListener("click", startRetake);
    document.getElementById("btn-result-home").addEventListener("click", function () { showScreen("home"); });
    els.historyList.addEventListener("click", function (event) {
      const item = event.target.closest("[data-history-id]");
      if (item) openHistoryItem(item.getAttribute("data-history-id"));
    });
    document.querySelectorAll(".nav button").forEach(function (button) {
      button.addEventListener("click", function () {
        const nav = button.getAttribute("data-nav");
        if (nav === "history") {
          renderHistory();
          showScreen("history");
        } else if (nav === "help") {
          ensureHelpScreen();
          showScreen("help");
        } else {
          showScreen("home");
        }
      });
    });
  }

  async function ensureFreshApp() {
    try {
      const response = await fetch("./version.json?ts=" + Date.now(), { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (data && data.version && data.version !== APP_VERSION) {
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map(function (key) { return caches.delete(key); }));
        }
        location.replace("./index.html?v=" + encodeURIComponent(data.version));
      }
    } catch (error) {}
  }

  function init() {
    try {
      if (!window.PhotoCritique || !window.PhotoAnalyzer) {
        throw new Error("app-not-ready");
      }
      fillGenreOptions();
      renderHomeCategories();
      ensureHelpScreen();
      bind();
      ensureFreshApp();
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js?v=" + APP_VERSION, { updateViaCache: "none" }).catch(function () {});
      }
    } catch (error) {
      toast("画面の準備に失敗しました。再読み込みしてください");
    }
  }

  init();
})();
