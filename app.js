(function () {
  const Critique = window.PhotoCritique;
  const STORAGE_KEY = "photo-critique-history-v2";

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
      return '<div class="category-review"><strong>' + category.name + " 20点</strong><p>" + category.hint + "</p></div>";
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

  function dataUrlToFile(dataUrl) {
    const parts = dataUrl.split(",");
    const mime = (parts[0].match(/data:(.*?);/) || [])[1] || "image/jpeg";
    const binary = atob(parts[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new File([bytes], "photo.jpg", { type: mime });
  }

  function responseText(response) {
    if (!response) return "";
    if (typeof response === "string") return response;
    if (response.message && typeof response.message.content === "string") return response.message.content;
    if (response.message && Array.isArray(response.message.content)) {
      return response.message.content.map(function (part) {
        return typeof part === "string" ? part : (part.text || "");
      }).join("\n");
    }
    if (typeof response.text === "string") return response.text;
    return String(response);
  }

  async function askAi(prompt, file) {
    if (!window.puter || !puter.ai || !puter.ai.chat) {
      throw new Error("AIの準備ができていません。通信環境を確認して再読み込みしてください。");
    }
    const response = await puter.ai.chat(prompt, file, { model: "google/gemini-2.5-flash" });
    return responseText(response);
  }

  function resultText(result, meta) {
    const lines = [
      "写真講評",
      meta.title ? "作品: " + meta.title : "",
      meta.photographer ? "撮影者: " + meta.photographer : "",
      "合計: " + result.total + " / 100",
      result.summary + "（" + result.persona.tone + "）",
      "",
    ].concat(result.categories.map(function (category) {
      return category.name + " " + category.score + "/20\n" + category.comment;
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
      return '<div class="category-review"><strong>' + category.name + " " + category.score + "/20</strong><p>" + category.comment + "</p></div>";
    }).join("");
    els.resultCard.innerHTML =
      (meta.photoDataUrl ? '<img class="result-photo" src="' + meta.photoDataUrl + '" alt="講評した写真" />' : "") +
      '<div class="persona-chip">' + result.persona.role + " " + result.persona.name + " ・ " + result.persona.tone + "</div>" +
      "<h2>" + result.total + "点 / 100</h2>" +
      '<p class="lead">' + (meta.title || "無題") + (meta.photographer ? " ／ 撮影 " + meta.photographer : "") + "</p>" +
      (result.seen ? '<p class="lead">AIが見た内容: ' + result.seen + "</p>" : "") +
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
      '<p class="lead">写真を選ぶと、AIが5項目を採点し、各項目を講評します。部員が点数を付ける必要はありません。</p>' +
      '<div class="category-review"><strong>口調の変化</strong><p>90点以上はギャル、75〜89点は関西弁、60〜74点はおばちゃん、60点未満はプロの厳しい講評です。</p></div>' +
      '<div class="category-review"><strong>写真の扱い</strong><p>講評のため、選んだ写真はAIサービスへ送られます。</p></div>' +
      '<div class="category-review"><strong>初回の確認</strong><p>AI利用の確認画面が出たら、許可して進めてください。</p></div>' +
      '<div class="category-review"><strong>LINE共有</strong><p>「画像カードを共有する」を押すと、写真と講評が入った1枚画像を送れます。</p></div>' +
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
    els.loadingText.textContent = "まず5項目を採点しています。";
    try {
      const file = dataUrlToFile(state.photoDataUrl);
      const meta = {
        title: state.title,
        photographer: state.photographer,
        genre: state.genre,
        genreName: genreName(state.genre),
        photoDataUrl: state.photoDataUrl,
      };
      const scorePayload = Critique.extractJson(await askAi(Critique.scorePrompt(meta), file));
      const scores = Critique.normalizeScores(scorePayload);
      const persona = Critique.getPersona(Critique.totalScore(scores));
      els.loadingText.textContent = persona.role + "の口調で、各項目を講評しています。";
      const critiquePayload = Critique.extractJson(await askAi(Critique.critiquePrompt(meta, scores, persona), file));
      const result = Critique.buildResult(scores, critiquePayload, scorePayload.seen);
      renderResult(result, meta);
      persistResult(result, meta);
      showScreen("result");
    } catch (error) {
      showScreen("setup");
      toast(error && error.message ? error.message : "AI講評に失敗しました");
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

  async function buildResultCardCanvas() {
    const result = state.currentResult.result;
    const meta = state.currentResult.meta;
    const width = 1080;
    const pad = 64;
    const contentWidth = width - pad * 2;
    const measure = document.createElement("canvas").getContext("2d");
    measure.font = "30px 'Hiragino Sans', sans-serif";

    let photoHeight = 0;
    let photo = null;
    if (meta.photoDataUrl) {
      photo = await loadImage(meta.photoDataUrl);
      photoHeight = Math.round(contentWidth * (photo.height / photo.width));
      photoHeight = Math.max(420, Math.min(photoHeight, 760));
    }

    const blocks = [];
    result.paragraphs.forEach(function (paragraph) {
      blocks.push({ type: "body", text: paragraph });
    });
    result.categories.forEach(function (category) {
      blocks.push({ type: "heading", text: category.name + "  " + category.score + "/20" });
      blocks.push({ type: "body", text: category.comment });
    });

    let textHeight = 0;
    blocks.forEach(function (block) {
      measure.font = block.type === "heading" ? "bold 32px 'Hiragino Sans', sans-serif" : "30px 'Hiragino Sans', sans-serif";
      textHeight += wrapLines(measure, block.text, contentWidth).length * 44 + (block.type === "heading" ? 18 : 22);
    });

    const height = 250 + (photo ? photoHeight + 36 : 0) + 220 + textHeight + 80;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#12110f";
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "#c4a46a";
    ctx.font = "28px 'Hiragino Sans', sans-serif";
    ctx.fillText("写真講評", pad, 78);
    ctx.fillStyle = "#f3eee6";
    ctx.font = "68px 'Hiragino Mincho ProN', serif";
    ctx.fillText(result.total + " / 100", pad, 160);
    ctx.fillStyle = "#a89f91";
    ctx.font = "28px 'Hiragino Sans', sans-serif";
    ctx.fillText(result.persona.role + "  " + result.persona.name + "  ・  " + result.persona.tone, pad, 210);
    ctx.fillText((meta.title || "無題") + (meta.photographer ? "  ／  撮影 " + meta.photographer : ""), pad, 250);

    let y = 280;
    if (photo) {
      const scale = Math.min(contentWidth / photo.width, photoHeight / photo.height);
      const drawW = photo.width * scale;
      const drawH = photo.height * scale;
      const dx = pad + (contentWidth - drawW) / 2;
      ctx.fillStyle = "#1b1916";
      ctx.fillRect(pad, y, contentWidth, photoHeight);
      ctx.drawImage(photo, dx, y + (photoHeight - drawH) / 2, drawW, drawH);
      y += photoHeight + 40;
    }

    result.categories.forEach(function (category) {
      ctx.fillStyle = "#f3eee6";
      ctx.font = "28px 'Hiragino Sans', sans-serif";
      ctx.fillText(category.name, pad, y);
      ctx.fillStyle = "#c4a46a";
      ctx.fillText(String(category.score), pad + contentWidth - 40, y);
      ctx.fillStyle = "#2b2722";
      ctx.fillRect(pad + 220, y - 18, contentWidth - 280, 12);
      ctx.fillStyle = "#c4a46a";
      ctx.fillRect(pad + 220, y - 18, (contentWidth - 280) * (category.score / category.max), 12);
      y += 42;
    });

    y += 18;
    blocks.forEach(function (block) {
      if (block.type === "heading") {
        ctx.fillStyle = "#c4a46a";
        ctx.font = "bold 32px 'Hiragino Sans', sans-serif";
        y += 10;
      } else {
        ctx.fillStyle = "#f3eee6";
        ctx.font = "30px 'Hiragino Sans', sans-serif";
      }
      y += drawWrapped(ctx, block.text, pad, y, contentWidth, 44);
      y += block.type === "heading" ? 8 : 18;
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
          title: "写真講評",
          text: "写真講評 " + state.currentResult.result.total + "点",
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

  function init() {
    fillGenreOptions();
    renderHomeCategories();
    ensureHelpScreen();
    bind();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    }
  }

  init();
})();
