(function () {
  const Critique = window.PhotoCritique;
  const STORAGE_KEY = "photo-critique-history-v3";
  const APP_VERSION = "14";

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
    const reviews = result.persona.band === "critic"
      ? result.categories.map(function (category) {
        return '<div class="category-review"><strong>' + category.name + " " + category.score + "/25</strong><p>" + category.comment + "</p></div>";
      }).join("")
      : "";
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
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n += 1;
    }
    r = Math.round(r / n);
    g = Math.round(g / n);
    b = Math.round(b / n);
    const dark = (r + g + b) / 3 < 140;
    return {
      bg: dark ? "#141311" : "#f3efe6",
      panel: dark ? "#1d1b18" : "#fffdf8",
      text: dark ? "#f4efe6" : "#1d1914",
      muted: dark ? "#b7aea0" : "#6a6358",
      accent: dark ? "#f0e2c4" : "#3d3428",
      line: dark ? "rgba(244,239,230,0.16)" : "rgba(29,25,20,0.12)",
      photoBg: dark ? "#0f0e0c" : "#e8e2d6",
    };
  }

  function cardTheme(band, photo) {
    if (band === "love") {
      return {
        bg: "#fff6f9",
        panel: "#ffffff",
        text: "#4a3040",
        muted: "#8a6172",
        accent: "#e56b96",
        line: "#f3c6d6",
        photoBg: "#ffe8f0",
      };
    }
    if (band === "critic" && photo) return samplePhotoColors(photo);
    return {
      bg: "#0b0b0b",
      panel: "#161616",
      text: "#f4f4f4",
      muted: "#b3b3b3",
      accent: "#ececec",
      line: "#3a3a3a",
      photoBg: "#111111",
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
  }

  function critiqueBlocks(result) {
    const blocks = [];
    if (result.persona.band === "critic") {
      result.categories.forEach(function (category) {
        blocks.push({ type: "heading", text: category.name + "：" + category.score + "/25" });
        blocks.push({ type: "body", text: category.comment });
      });
      return blocks;
    }
    result.paragraphs.forEach(function (paragraph) {
      blocks.push({ type: "body", text: paragraph });
    });
    return blocks;
  }

  async function buildResultCardCanvas() {
    const result = state.currentResult.result;
    const meta = state.currentResult.meta;
    const photo = meta.photoDataUrl ? await loadImage(meta.photoDataUrl) : null;
    const portrait = photo ? photo.height > photo.width : false;
    const theme = cardTheme(result.persona.band, photo);
    const blocks = critiqueBlocks(result);
    const measure = document.createElement("canvas").getContext("2d");
    const width = portrait ? 1920 : 1080;
    const pad = 48;
    const photoBoxW = portrait ? 980 : width - pad * 2;
    const photoBoxH = portrait ? 980 : (photo ? Math.round(photoBoxW * (photo.height / photo.width)) : 0);
    const textX = portrait ? 1048 : pad;
    const textW = portrait ? width - textX - pad : width - pad * 2;
    const bodySize = portrait ? 30 : 32;
    const lineHeight = portrait ? 44 : 46;

    measure.font = bodySize + "px 'Hiragino Sans', sans-serif";
    let textHeight = 280;
    blocks.forEach(function (block) {
      measure.font = block.type === "heading" ? "bold " + bodySize + "px 'Hiragino Sans', sans-serif" : bodySize + "px 'Hiragino Sans', sans-serif";
      textHeight += wrapLines(measure, block.text, textW).length * lineHeight + 16;
    });

    const height = portrait
      ? Math.max(1080, textHeight + pad * 2)
      : pad + 70 + (photo ? photoBoxH + 36 : 0) + textHeight + pad;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, width, height);

    if (result.persona.band === "love") {
      const heartX = portrait ? textX + 18 : 70;
      drawHeart(ctx, heartX, 36, 28, theme.accent);
      drawHeart(ctx, width - 78, 42, 22, theme.accent);
      drawSpark(ctx, heartX + 48, 58, 10, theme.accent);
      drawSpark(ctx, width - 120, 70, 8, theme.accent);
    }

    if (photo && portrait) {
      drawContainedPhoto(ctx, photo, pad, pad, photoBoxW, height - pad * 2, theme.photoBg);
    }

    let y = pad + 36;
    ctx.fillStyle = theme.accent;
    ctx.font = "28px 'Hiragino Sans', sans-serif";
    ctx.fillText("AI写真採点結果", textX, y);
    if (photo && !portrait) {
      drawContainedPhoto(ctx, photo, pad, pad + 70, photoBoxW, photoBoxH, theme.photoBg);
      y = pad + 70 + photoBoxH + 72;
    } else {
      y += 86;
    }
    ctx.fillStyle = theme.text;
    ctx.font = "bold 92px 'Hiragino Mincho ProN', serif";
    ctx.fillText(result.total + "点", textX, y);
    y += 36;
    ctx.fillStyle = theme.muted;
    ctx.font = "26px 'Hiragino Sans', sans-serif";
    ctx.fillText("総合得点", textX, y);
    y += 48;

    result.categories.forEach(function (category) {
      ctx.fillStyle = theme.panel;
      ctx.fillRect(textX, y - 28, textW, 56);
      ctx.strokeStyle = theme.line;
      ctx.strokeRect(textX, y - 28, textW, 56);
      ctx.fillStyle = theme.text;
      ctx.font = "28px 'Hiragino Sans', sans-serif";
      ctx.fillText(category.name, textX + 16, y + 8);
      ctx.fillStyle = theme.accent;
      ctx.font = "bold 32px 'Hiragino Sans', sans-serif";
      const scoreLabel = category.score + "/25";
      ctx.fillText(scoreLabel, textX + textW - 16 - ctx.measureText(scoreLabel).width, y + 10);
      y += 68;
    });

    y += 12;
    blocks.forEach(function (block) {
      if (block.type === "heading") {
        ctx.fillStyle = theme.accent;
        ctx.font = "bold " + bodySize + "px 'Hiragino Sans', sans-serif";
      } else {
        ctx.fillStyle = theme.text;
        ctx.font = bodySize + "px 'Hiragino Sans', sans-serif";
      }
      y += drawWrapped(ctx, block.text, textX, y, textW, lineHeight);
      y += 14;
    });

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
