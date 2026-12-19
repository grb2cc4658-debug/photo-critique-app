(function () {
  const Critique = window.PhotoCritique;
  const STORAGE_KEY = "photo-critique-history-v3";
  const APP_VERSION = "19";
  const CARD_FONT = '"Zen Maru Gothic", "Hiragino Maru Gothic ProN", "Hiragino Sans", sans-serif';
  const COMMENT_FONT = '"Yomogi", "Zen Maru Gothic", "Hiragino Maru Gothic ProN", sans-serif';

  const state = {
    photoDataUrl: "",
    title: "",
    photographer: "",
    genre: "other",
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
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    } catch (error) {
      return [];
    }
  }

  function saveHistory(items) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 40)));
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
      "",
    ].concat(result.categories.map(function (category) {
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
      (result.seen ? '<p class="lead">写真の内容: ' + result.seen + "</p>" : "") +
      '<div class="bars">' + bars + "</div>" +
      '<div class="critique">' + result.paragraphs.map(function (paragraph) { return "<p>" + paragraph + "</p>"; }).join("") + "</div>" +
      reviews;
    prepareShareCard();
  }

  function persistResult(result, meta) {
    const history = loadHistory();
    history.unshift({
      id: String(Date.now()),
      createdAt: new Date().toISOString(),
      title: meta.title,
      photographer: meta.photographer,
      genre: meta.genre,
      total: result.total,
      persona: result.persona.role + "・" + result.persona.name,
      photoDataUrl: meta.photoDataUrl,
      result: result,
    });
    saveHistory(history);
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
      '<div class="category-review"><strong>共有</strong><p>「画像カードを共有する」を押すと、元写真と採点結果と講評が入った1枚画像を送れます。</p></div>' +
      "</div>";
    document.querySelector(".app").appendChild(section);
    els.screens.help = section;
  }

  async function handleFile(file) {
    if (!file) return;
    try {
      setPhoto(await compressImage(file));
    } catch (error) {
      toast("写真を読み込めませんでした");
    }
  }

  function startNew() {
    showScreen("setup");
  }

  function loadSample() {
    setPhoto(createSamplePhoto());
    els.workTitle.value = "サンプル風景";
    els.genre.value = "landscape";
  }

  async function runAiCritique() {
    if (state.busy) return;
    if (!state.photoDataUrl) {
      toast("先に写真を選んでください");
      return;
    }
    collectSetup();
    state.busy = true;
    showScreen("loading");
    els.loadingText.textContent = "作品として、構図、光、色、感動レベルを見ています。";
    try {
      const meta = {
        title: state.title,
        photographer: state.photographer,
        genre: state.genre,
        genreName: genreName(state.genre),
        photoDataUrl: state.photoDataUrl,
      };
      const result = await window.PhotoAnalyzer.critiquePhoto(state.photoDataUrl, meta);
      els.loadingText.textContent = "点数帯に合わせて講評をまとめています。";
      renderResult(result, meta);
      persistResult(result, meta);
      showScreen("result");
    } catch (error) {
      showScreen("setup");
      toast(error && error.message ? error.message : "講評に失敗しました");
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
        document.fonts.load(cardFont(700, 92)),
        document.fonts.load('400 30px "Yomogi"'),
      ]);
    } catch (error) {}
  }

  function cardTheme(band, photo) {
    if (band === "love") {
      return {
        bg: "#fff4f8",
        panel: "#ffffff",
        header: "#f7b7cc",
        banner: "#ffd6e6",
        text: "#5a3144",
        muted: "#9a6178",
        accent: "#e25b8a",
        score: "#c43d72",
        line: "#f6c9d8",
        chip: "#fff0f6",
        photoBg: "#ffe8f1",
        comment: "#c4537c",
        headerInk: "#5a3144",
      };
    }
    if (band === "osaka") {
      return {
        bg: "#fff6ee",
        panel: "#ffffff",
        header: "#ffb48c",
        banner: "#ffd8bc",
        text: "#4a3428",
        muted: "#8a6a58",
        accent: "#e07a45",
        score: "#c45a28",
        line: "#f0d3c0",
        chip: "#fff4ec",
        photoBg: "#f8ebe1",
        comment: "#c45a28",
        headerInk: "#4a3428",
      };
    }
    const sample = photo ? samplePhotoColors(photo) : { r: 120, g: 160, b: 200, sat: 0.2, gray: false };
    if (sample.gray) {
      return {
        bg: "#f3f8fd",
        panel: "#ffffff",
        header: "#9ec4e6",
        banner: "#d7e9f8",
        text: "#1d3d5c",
        muted: "#5d7388",
        accent: "#2f6ea8",
        score: "#1f4f86",
        line: "#d5e2ee",
        chip: "#f4f8fb",
        photoBg: "#e7eef5",
        comment: "#2f6ea8",
        headerInk: "#1d3d5c",
      };
    }
    const accent = "rgb(" + Math.max(50, sample.r - 20) + "," + Math.max(70, sample.g - 10) + "," + Math.min(190, sample.b + 30) + ")";
    return {
      bg: "#f6fbff",
      panel: "#ffffff",
      header: "#a9cceb",
      banner: "rgb(" + Math.min(255, sample.r + 70) + "," + Math.min(255, sample.g + 60) + "," + Math.min(255, sample.b + 70) + ")",
      text: "#24384c",
      muted: "#6b7c8c",
      accent: accent,
      score: "#1d4e7a",
      line: "#dce7f1",
      chip: "#f7fbfe",
      photoBg: "#eef4f8",
      comment: "#2b5f8a",
      headerInk: "#1d3d5c",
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
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, boxW, boxH);
    const scale = Math.min(boxW / photo.width, boxH / photo.height);
    const drawW = photo.width * scale;
    const drawH = photo.height * scale;
    ctx.drawImage(photo, x + (boxW - drawW) / 2, y + (boxH - drawH) / 2, drawW, drawH);
    return { drawW: drawW, drawH: drawH, dx: x + (boxW - drawW) / 2, dy: y + (boxH - drawH) / 2 };
  }

  function cardCommentLines(result) {
    const text = String((result && result.seen) || "");
    const moodLead = text.indexOf("静") >= 0 || text.indexOf("静寂") >= 0
      ? "静けさの中にある、"
      : text.indexOf("幻想") >= 0
        ? "幻想的な空気の中にある、"
        : text.indexOf("寂") >= 0
          ? "静かな余韻の中にある、"
          : text.indexOf("夕") >= 0 || text.indexOf("朝") >= 0 || text.indexOf("夜") >= 0
            ? "移ろう光の中にある、"
            : "画面に残る空気の中にある、";
    const preferred = ["港", "クレーン", "建物", "通路", "山", "月", "花", "人物", "顔", "船", "鳥", "車", "海", "雲", "空", "光"];
    const found = preferred.filter(function (noun) { return text.indexOf(noun) >= 0; });
    let second;
    if (text.indexOf("空") >= 0 && found.length && found[0] !== "空") {
      second = "大きな空と" + found[0] + "の美しさが心に残る一枚です。";
    } else if (found.length >= 2) {
      second = found[0] + "と" + found[1] + "の美しさが心に残る一枚です。";
    } else if (found.length === 1) {
      second = found[0] + "の印象が心に残る一枚です。";
    } else {
      second = "この写真の空気が心に残る一枚です。";
    }
    return [moodLead, second];
  }

  function drawLeaf(ctx, x, y, flip, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.beginPath();
    ctx.moveTo(0, 28);
    ctx.quadraticCurveTo(-16, 8, -6, -18);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-10, 10, 7, 3, -0.6, 0, Math.PI * 2);
    ctx.ellipse(-8, -2, 7, 3, -0.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawPhotoComment(ctx, result, theme, x, y, w, h) {
    if (h < 70) return;
    ctx.fillStyle = theme.bg;
    ctx.fillRect(x, y, w, h);
    const lines = cardCommentLines(result);
    const ink = theme.comment || theme.accent;
    drawLeaf(ctx, x + 36, y + h / 2, false, theme.accent);
    drawLeaf(ctx, x + w - 36, y + h / 2, true, theme.accent);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.4;
    ctx.strokeRect(x + 78, y + h / 2 - 30, 24, 18);
    ctx.beginPath();
    ctx.arc(x + 90, y + h / 2 - 21, 4.5, 0, Math.PI * 2);
    ctx.stroke();
    const textX = x + 118;
    const maxW = w - 118 - 56;
    let fontSize = 30;
    ctx.font = "400 " + fontSize + "px " + COMMENT_FONT;
    while (fontSize > 20 && (ctx.measureText(lines[0]).width > maxW || ctx.measureText(lines[1]).width > maxW)) {
      fontSize -= 1;
      ctx.font = "400 " + fontSize + "px " + COMMENT_FONT;
    }
    ctx.fillStyle = ink;
    ctx.fillText(lines[0], textX, y + h / 2 - 8);
    ctx.fillText(lines[1], textX, y + h / 2 + 30);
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
    ctx.lineWidth = 3;
    ctx.translate(x, y);
    if (flip) ctx.scale(-1, 1);
    ctx.beginPath();
    ctx.moveTo(0, 46);
    ctx.quadraticCurveTo(-18, 10, -8, -28);
    ctx.stroke();
    for (let i = 0; i < 5; i += 1) {
      const ly = 34 - i * 14;
      ctx.beginPath();
      ctx.ellipse(-10, ly, 8, 4, -0.7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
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
      return { title: category.name + " " + category.score + "/25", body: category.comment };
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
    const pad = 28;
    const photoW = 930;
    const panelX = photoW + 18;
    const panelW = width - panelX - pad;
    const measure = document.createElement("canvas").getContext("2d");
    measure.font = cardFont(400, 18);
    let critiqueHeight = 36;
    sections.forEach(function (section) {
      if (section.title) critiqueHeight += 26;
      critiqueHeight += wrapLines(measure, section.body, panelW - 36).length * 24 + 10;
    });
    const photoBoxW = photoW - pad;
    const photoNaturalH = photo ? Math.round(photoBoxW * (photo.height / photo.width)) : 0;
    const commentH = 150;
    const panelHeight = 28 + 78 + 166 + 92 * 2 + 12 + 16 + 54 + critiqueHeight + 28;
    const height = Math.max(1060, panelHeight, photoNaturalH + commentH + pad * 2);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, width, height);

    if (photo) {
      const photoBoxH = Math.min(photoNaturalH, height - pad * 2 - commentH);
      drawContainedPhoto(ctx, photo, pad, pad, photoBoxW, photoBoxH, theme.photoBg);
      drawPhotoComment(ctx, result, theme, pad, pad + photoBoxH, photoBoxW, height - pad * 2 - photoBoxH);
    }

    let y = pad;
    roundRect(ctx, panelX, y, panelW, 64, 16);
    ctx.fillStyle = theme.header;
    ctx.fill();
    ctx.fillStyle = headerInk(theme);
    ctx.font = cardFont(700, 30);
    ctx.fillText("AI写真採点結果", panelX + 78, y + 42);
    ctx.strokeStyle = headerInk(theme);
    ctx.lineWidth = 3;
    ctx.strokeRect(panelX + 28, y + 20, 28, 22);
    ctx.beginPath();
    ctx.arc(panelX + 42, y + 31, 6, 0, Math.PI * 2);
    ctx.stroke();

    y += 78;
    roundRect(ctx, panelX, y, panelW, 150, 18);
    ctx.fillStyle = theme.banner;
    ctx.fill();
    ctx.fillStyle = bannerInk(theme);
    ctx.font = cardFont(500, 22);
    ctx.fillText("総合得点", panelX + 28, y + 38);
    ctx.font = cardFont(700, 92);
    const totalText = String(result.total);
    const totalW = ctx.measureText(totalText).width;
    ctx.fillText(totalText, panelX + (panelW - totalW) / 2 - 18, y + 112);
    ctx.font = cardFont(500, 28);
    ctx.fillText("/100点", panelX + (panelW - totalW) / 2 + totalW - 8, y + 112);
    drawLaurel(ctx, panelX + 58, y + 78, false, ctx.fillStyle);
    drawLaurel(ctx, panelX + panelW - 58, y + 78, true, ctx.fillStyle);

    y += 166;
    const gap = 12;
    const cardW = (panelW - gap) / 2;
    const cardH = 92;
    result.categories.forEach(function (category, index) {
      const cx = panelX + (index % 2) * (cardW + gap);
      const cy = y + Math.floor(index / 2) * (cardH + gap);
      roundRect(ctx, cx, cy, cardW, cardH, 14);
      ctx.fillStyle = theme.panel;
      ctx.fill();
      ctx.strokeStyle = theme.line;
      ctx.stroke();
      drawCategoryIcon(ctx, category.id, cx + 14, cy + 16, theme.accent);
      ctx.fillStyle = theme.text;
      ctx.font = cardFont(500, 20);
      ctx.fillText(category.name, cx + 44, cy + 34);
      ctx.fillStyle = theme.accent;
      ctx.font = cardFont(700, 30);
      const label = category.score + "/25";
      ctx.fillText(label, cx + cardW - 16 - ctx.measureText(label).width, cy + 68);
      ctx.font = cardFont(500, 16);
      ctx.fillText(scoreLabel(category.score), cx + cardW - 16 - ctx.measureText(scoreLabel(category.score)).width, cy + 34);
    });

    y += cardH * 2 + gap + 16;
    roundRect(ctx, panelX, y, panelW, 42, 12);
    ctx.fillStyle = theme.header;
    ctx.fill();
    ctx.fillStyle = headerInk(theme);
    ctx.font = cardFont(700, 22);
    ctx.fillText("講評", panelX + 22, y + 28);

    y += 54;
    const remain = height - pad - y;
    roundRect(ctx, panelX, y, panelW, remain, 16);
    ctx.fillStyle = theme.panel;
    ctx.fill();
    let textY = y + 28;
    const textX = panelX + 18;
    const textW = panelW - 36;
    sections.forEach(function (section) {
      if (section.title) {
        ctx.fillStyle = theme.accent;
        ctx.font = cardFont(700, 20);
        ctx.fillText(section.title, textX, textY);
        textY += 26;
      }
      ctx.fillStyle = theme.text;
      ctx.font = cardFont(400, 18);
      wrapLines(ctx, section.body, textW).forEach(function (line) {
        ctx.fillText(line, textX, textY);
        textY += 24;
      });
      textY += 10;
    });

    if (result.persona.band === "love") {
      drawHeart(ctx, width - 70, 36, 22, theme.accent);
      drawSpark(ctx, width - 108, 48, 8, theme.accent);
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
          title: "AI写真採点結果",
          text: "AI写真採点結果 " + state.currentResult.result.total + "点",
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
    document.getElementById("btn-camera").addEventListener("click", function () { els.cameraInput.click(); });
    document.getElementById("btn-album").addEventListener("click", function () { els.photoInput.click(); });
    els.photoInput.addEventListener("change", function (event) { handleFile(event.target.files[0]); });
    els.cameraInput.addEventListener("change", function (event) { handleFile(event.target.files[0]); });
    document.getElementById("btn-ai-critique").addEventListener("click", runAiCritique);
    document.getElementById("btn-setup-back").addEventListener("click", function () { showScreen("home"); });
    document.getElementById("btn-share").addEventListener("click", shareResult);
    document.getElementById("btn-copy").addEventListener("click", copyResult);
    document.getElementById("btn-save-image").addEventListener("click", saveResultImage);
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
    fillGenreOptions();
    renderHomeCategories();
    ensureHelpScreen();
    bind();
    ensureFreshApp();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js?v=" + APP_VERSION, { updateViaCache: "none" }).catch(function () {});
    }
  }

  init();
})();
