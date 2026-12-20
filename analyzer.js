(function (global) {
  const CAPTION_URL = "https://imagecaptionapi.com/caption.php";
  const CAPTION_STYLE = "この写真を日本語で詳しく説明してください。主題、構図、光の方向と質と立体感、ハイライトとシャドウ、色と階調、瞬間、独自性、雰囲気。作品として見るための具体物の名前と位置関係、良いところと足りないところを書いてください。";

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      const image = new Image();
      image.onload = function () { resolve(image); };
      image.onerror = reject;
      image.src = src;
    });
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function scoreFrom(value, bands) {
    for (let i = 0; i < bands.length; i += 1) {
      if (value >= bands[i][0]) return bands[i][1];
    }
    return bands[bands.length - 1][1];
  }

  function withTimeout(promise, ms, message) {
    return new Promise(function (resolve, reject) {
      const timer = setTimeout(function () {
        reject(new Error(message));
      }, ms);
      promise.then(function (value) {
        clearTimeout(timer);
        resolve(value);
      }, function (error) {
        clearTimeout(timer);
        reject(error);
      });
    });
  }

  async function analyzePhoto(dataUrl) {
    const image = await loadImage(dataUrl);
    const maxSide = 480;
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, width, height);
    const pixels = ctx.getImageData(0, 0, width, height).data;

    let sumL = 0;
    let sumL2 = 0;
    let sumS = 0;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let highlights = 0;
    let shadows = 0;
    let count = 0;
    const gray = new Float32Array(width * height);
    const thirds = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const thirdCounts = [0, 0, 0, 0, 0, 0, 0, 0, 0];

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = (y * width + x) * 4;
        const r = pixels[i];
        const g = pixels[i + 1];
        const b = pixels[i + 2];
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const sat = max === 0 ? 0 : (max - min) / max;
        gray[y * width + x] = l;
        sumL += l;
        sumL2 += l * l;
        sumS += sat;
        sumR += r;
        sumG += g;
        sumB += b;
        if (l >= 245) highlights += 1;
        if (l <= 12) shadows += 1;
        const tx = Math.min(2, Math.floor(x / (width / 3)));
        const ty = Math.min(2, Math.floor(y / (height / 3)));
        const ti = ty * 3 + tx;
        thirds[ti] += l;
        thirdCounts[ti] += 1;
        count += 1;
      }
    }

    let lapSum = 0;
    let lapSum2 = 0;
    let lapCount = 0;
    let edgeSum = 0;
    const laps = [];
    const thirdEdges = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const c = gray[y * width + x];
        const lap = Math.abs(
          gray[y * width + x - 1] + gray[y * width + x + 1] + gray[(y - 1) * width + x] + gray[(y + 1) * width + x] - 4 * c
        );
        lapSum += lap;
        lapSum2 += lap * lap;
        lapCount += 1;
        edgeSum += lap;
        laps.push(lap);
        const tx = Math.min(2, Math.floor(x / (width / 3)));
        const ty = Math.min(2, Math.floor(y / (height / 3)));
        thirdEdges[ty * 3 + tx] += lap;
      }
    }
    laps.sort(function (a, b) { return a - b; });
    const detailP90 = laps.length ? laps[Math.min(laps.length - 1, Math.floor(laps.length * 0.9))] : 0;
    const detailP95 = laps.length ? laps[Math.min(laps.length - 1, Math.floor(laps.length * 0.95))] : 0;
    const detailP99 = laps.length ? laps[Math.min(laps.length - 1, Math.floor(laps.length * 0.99))] : 0;
    const edgeMean = lapCount ? edgeSum / lapCount : 0;

    const brightness = sumL / count;
    const contrast = Math.sqrt(Math.max(0, sumL2 / count - brightness * brightness));
    const saturation = sumS / count;
    const highlightRatio = highlights / count;
    const shadowRatio = shadows / count;
    const sharpness = lapCount ? Math.sqrt(Math.max(0, lapSum2 / lapCount - (lapSum / lapCount) * (lapSum / lapCount))) : 0;
    const warmth = (sumR / count) - (sumB / count);
    const thirdAvg = thirds.map(function (value, index) { return value / Math.max(1, thirdCounts[index]); });
    const edgeTotal = thirdEdges.reduce(function (sum, value) { return sum + value; }, 0) || 1;
    const centerShare = thirdEdges[4] / edgeTotal;
    const maxEdgeShare = Math.max.apply(null, thirdEdges) / edgeTotal;
    const balance = 1 - Math.abs(thirdAvg[3] - thirdAvg[5]) / 255;

    return {
      width: image.width,
      height: image.height,
      brightness: brightness,
      contrast: contrast,
      saturation: saturation,
      highlightRatio: highlightRatio,
      shadowRatio: shadowRatio,
      sharpness: sharpness,
      warmth: warmth,
      centerShare: centerShare,
      maxEdgeShare: maxEdgeShare,
      balance: balance,
      edgeSum: edgeSum,
      edgeMean: edgeMean,
      detailP90: detailP90,
      detailP95: detailP95,
      detailP99: detailP99,
    };
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || "").split(",");
    const mimeMatch = parts[0] ? parts[0].match(/:(.*?);/) : null;
    const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    const binary = atob(parts[1] || "");
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function captionPhoto(dataUrl) {
    const blob = dataUrlToBlob(dataUrl);
    const response = await withTimeout(
      fetch(CAPTION_URL + "?style=" + encodeURIComponent(CAPTION_STYLE), {
        method: "POST",
        headers: { "Content-Type": blob.type || "image/jpeg" },
        body: blob,
      }),
      25000,
      "写真の読み取りが時間切れになりました"
    );
    if (!response.ok) throw new Error("写真の内容を読み取れませんでした");
    const text = String(await response.text() || "").trim();
    if (!isUsableCaption(text)) throw new Error("写真の内容を読み取れませんでした");
    return text;
  }

  function isUsableCaption(text) {
    const value = String(text || "").trim();
    if (value.length < 8) return false;
    if (/<[a-z][\s\S]*>/i.test(value)) return false;
    if (/too many images|ask again in a few seconds|rate limit|try again later/i.test(value)) return false;
    return /[ぁ-んァ-ン一-龯]/.test(value);
  }

  function describeScene(stats, meta, caption) {
    if (caption) return caption;
    const tone = stats.brightness < 70 ? "全体に暗め" : stats.brightness > 180 ? "全体に明るめ" : "明るさは中庸";
    const light = stats.highlightRatio > 0.08 ? "白飛びが目立つ" : stats.shadowRatio > 0.12 ? "黒つぶれが目立つ" : "大きな白飛びや黒つぶれは少ない";
    const focus = stats.sharpness < 8 ? "全体に甘く見える" : stats.sharpness > 18 ? "細部まで比較的はっきりしている" : "まずまずのシャープさ";
    const color = stats.saturation < 0.18 ? "色は控えめ" : stats.saturation > 0.45 ? "色が強め" : "色は自然寄り";
    return tone + "で、" + light + "。" + focus + "。" + color + "。";
  }

  function captionHas(caption, words) {
    const text = String(caption || "");
    return words.some(function (word) { return text.indexOf(word) >= 0; });
  }

  function relativeTone(stats) {
    const brightness = Math.max(stats.brightness, 1);
    const detailScale = Math.max(stats.brightness, 36) / 110;
    return {
      contrast: stats.contrast / brightness,
      sharpness: stats.sharpness / detailScale,
      edgeMean: stats.edgeMean / detailScale,
      detailP95: stats.detailP95 / detailScale,
    };
  }

  function isEverydayPhoto(caption, meta) {
    const text = String(caption || "");
    if (meta && (meta.genre === "snap" || meta.genre === "event")) return true;
    return /ハンバーガー|バーガー|フライドポテト|ポテト|料理|食事|ランチ|定食|ラーメン|寿司|弁当|丼|カフェ|レストラン|テーブルの上|皿の上|飲み物|コーラ|スマホで撮|日常|記録写真|記念写真|何気ない/.test(text);
  }

  function scorePhoto(stats, caption, meta) {
    const graphic = captionHas(caption, ["イラスト", "グラフィック", "図形", "単純化", "写真というより", "記号的"]);
    const blurred = captionHas(caption, ["ピンボケ", "手ブレ", "焦点が合っていない", "ピントが外れ", "ピントが甘い", "主題がぼけ", "顔がぼけ", "全体がぼけ", "全体にぼけ"]);
    const weakSubject = captionHas(caption, ["主題がはっきりしない", "何が主題", "主題が弱い", "散漫"]);
    const clippedHighlight = captionHas(caption, ["白飛び", "飛んでいる"]);
    const crushedSubject = captionHas(caption, ["主題が黒つぶれ", "顔が黒つぶれ", "何も見えない"]);
    const unique = captionHas(caption, ["珍しい", "決定的瞬間", "この写真でしか", "独自の視点", "独自の切り取り"]);
    const modeledLight = captionHas(caption, ["逆光", "サイド光", "斜光", "リムライト", "立体感が生", "立体感を"]);
    const flatLight = captionHas(caption, ["平坦", "均一", "のっぺり", "立体感はほとんど", "立体感が乏"]);
    const scaleContrast = captionHas(caption, ["対比", "スケール", "広大"]) && captionHas(caption, ["小さ"]);
    const landscape = meta && meta.genre === "landscape";
    const portrait = meta && meta.genre === "portrait";
    const everyday = isEverydayPhoto(caption, meta);
    const tone = relativeTone(stats);

    const mono = stats.saturation < 0.12 || captionHas(caption, ["モノクロ", "白黒", "モノトーン"]);

    let composition = everyday ? 15 : 17;
    if (stats.centerShare >= 0.10 && stats.centerShare <= 0.32) composition += 1;
    else if (stats.centerShare > 0.40) composition -= 1;
    if (stats.balance > 0.92) composition += 1;
    if (stats.maxEdgeShare < 0.28) composition += 1;
    if (tone.edgeMean < 2.0 && tone.detailP95 < 8) composition -= 2;
    if (weakSubject) composition -= 2;
    if (graphic) composition -= 2;
    if (captionHas(caption, ["対称", "遠近", "導線", "視線誘導"])) composition += 1;
    if (scaleContrast && !everyday) composition += 1;
    if (portrait && captionHas(caption, ["顔", "瞳", "目", "肖像"])) composition += 1;
    if (blurred) composition -= 2;
    if (composition >= 20 && unique && !weakSubject && !graphic && !blurred && !everyday) composition += 1;
    composition = clamp(composition, 10, 24);

    let light = everyday ? 15 : 17;
    if (tone.contrast >= 0.30 && tone.contrast <= 0.90) light += 1;
    else if (tone.contrast < 0.18) light -= 2;
    if (stats.highlightRatio > 0.12) light -= 2;
    else if (stats.highlightRatio > 0.08) light -= 1;
    if (stats.shadowRatio > 0.42 && tone.detailP95 < 10) light -= 2;
    if (clippedHighlight) light -= 1;
    if (crushedSubject) light -= 2;
    if (graphic) light -= 2;
    if (modeledLight && !flatLight) light += 1;
    else if (flatLight) light -= 1;
    if (!everyday && !flatLight && captionHas(caption, ["左上から", "右上から", "差し込", "斜めから"])) light += 1;
    if (captionHas(caption, ["シルエット", "ドラマチック"])) light += 1;
    light = clamp(light, 10, 24);

    let color = everyday ? 15 : 17;
    if (mono) {
      if (tone.contrast >= 0.34) color += 2;
      else if (tone.contrast >= 0.24) color += 1;
      if (captionHas(caption, ["モノクロ", "白黒", "階調", "トーン"])) color += 1;
    } else {
      if (stats.saturation >= 0.16 && stats.saturation <= 0.52) color += 1;
      else if (stats.saturation < 0.10) color -= 1;
      if (stats.saturation > 0.72) color -= landscape ? 1 : 2;
      else if (stats.saturation > 0.60) color -= 1;
      if (Math.abs(stats.warmth) > 62) color -= 1;
    }
    if (tone.contrast >= 0.34) color += 1;
    else if (tone.contrast < 0.18) color -= 1;
    if (graphic) color -= 2;
    if (!everyday && captionHas(caption, ["青緑", "階調が豊か", "色の対比", "鮮やか"])) color += 1;
    color = clamp(color, 10, 24);

    let emotion = everyday ? 13 : 16;
    if (captionHas(caption, ["視線", "表情", "物語性", "佇む", "見つめて"])) emotion += 1;
    if (unique) emotion += 1;
    if (scaleContrast && !everyday) emotion += 1;
    if (composition >= 20 && color >= 19 && !everyday) emotion += 1;
    if (modeledLight && !everyday) emotion += 1;
    if (weakSubject) emotion -= 2;
    if (graphic) emotion -= 3;
    if (blurred) emotion -= 2;
    if (portrait && captionHas(caption, ["目", "瞳", "表情"])) emotion += 1;
    emotion = Math.min(emotion, Math.max(composition, light, color) + 1);
    emotion = clamp(emotion, 10, 24);

    let scores = {
      composition: composition,
      light: light,
      color: color,
      emotion: emotion,
    };
    let total = composition + light + color + emotion;
    const strongCount = [composition, light, color, emotion].filter(function (score) { return score >= 22; }).length;
    if (everyday && total > 76) {
      scores = pullDown(scores, 76);
      total = scores.composition + scores.light + scores.color + scores.emotion;
    }
    if (total >= 95 && (strongCount < 4 || emotion < 23 || !unique)) {
      scores = pullDown(scores, 94);
      total = scores.composition + scores.light + scores.color + scores.emotion;
    }
    if (total >= 90 && (strongCount < 3 || emotion < 22 || graphic || !unique || composition < 21 || light < 21 || everyday)) {
      scores = pullDown(scores, 89);
    }
    if (total >= 80 && (graphic || weakSubject || blurred || everyday)) {
      scores = pullDown(scores, 79);
    }
    if (total >= 85 && (graphic || weakSubject || blurred || everyday)) {
      scores = pullDown(scores, 84);
    }
    return scores;
  }

  function pullDown(scores, maxTotal) {
    const next = {
      composition: scores.composition,
      light: scores.light,
      color: scores.color,
      emotion: scores.emotion,
    };
    while (next.composition + next.light + next.color + next.emotion > maxTotal) {
      const key = ["emotion", "color", "light", "composition"].sort(function (a, b) {
        return next[b] - next[a];
      })[0];
      if (next[key] <= 6) break;
      next[key] -= 1;
    }
    return next;
  }

  function captionSentences(caption) {
    const text = String(caption || "");
    const parts = [];
    let buffer = "";
    for (let i = 0; i < text.length; i += 1) {
      const char = text.charAt(i);
      buffer += char;
      if (char === "。" || char === "！" || char === "？") {
        const sentence = buffer.trim();
        if (sentence) parts.push(sentence);
        buffer = "";
      }
    }
    if (buffer.trim()) parts.push(buffer.trim());
    return parts;
  }

  function pickCaption(caption, labels, keywords) {
    const sentences = captionSentences(caption);
    const labeled = sentences.find(function (sentence) {
      return labels.some(function (label) {
        return sentence.indexOf(label) === 0 || sentence.indexOf(label + "は") === 0;
      });
    });
    if (labeled) return labeled;
    const found = sentences.find(function (sentence) {
      return keywords.some(function (keyword) { return sentence.indexOf(keyword) >= 0; });
    });
    return found || "";
  }

  function clipNote(text, fallback, max) {
    const value = String(text || fallback || "").replace(/\s+/g, " ").trim().replace(/[。！？]$/, "");
    if (value.length <= max) return value;
    const cut = value.slice(0, max);
    const idx = Math.max(cut.lastIndexOf("、"), cut.lastIndexOf("。"));
    if (idx >= 16) return cut.slice(0, idx).replace(/[。！？、]$/, "");
    return String(fallback || value).replace(/[。！？]$/, "");
  }

  function shortGood(text, fallback) {
    const cleaned = String(text || "")
      .replace(/^(構図|光|色|雰囲気|感動レベル)は/, "")
      .replace(/^(構図|光|色)の/, "")
      .trim();
    if (!cleaned || /(ない|弱い|乏し|不足|単調|ほとんど)/.test(cleaned)) {
      return clipNote(fallback, fallback, 56);
    }
    return clipNote(cleaned, fallback, 56);
  }

  function pickGoodSentence(caption, labels, keywords, fallback) {
    const sentences = captionSentences(caption);
    const labeled = sentences.find(function (sentence) {
      return labels.some(function (label) {
        return sentence.indexOf(label) === 0 || sentence.indexOf(label + "は") === 0 || sentence.indexOf(label + "の") >= 0 && sentence.indexOf(label) < 8;
      });
    });
    const found = labeled || sentences.find(function (sentence) {
      return keywords.some(function (keyword) { return sentence.indexOf(keyword) >= 0; });
    });
    return found || fallback;
  }

  function subjectHint(caption, meta) {
    const text = String(caption || "");
    const nouns = ["建物", "クレーン", "人物", "顔", "通路", "港", "車", "花", "鳥", "船"];
    const found = nouns.find(function (noun) { return text.indexOf(noun) >= 0; });
    if (found) return found;
    if (text.indexOf("空") >= 0) return "空";
    return (meta && meta.genreName) || "主題";
  }

  function categoryNotes(stats, scores, caption, meta) {
    const compositionSeen = pickGoodSentence(caption, ["構図"], ["対称", "遠近", "水平", "配置", "余白"], "");
    const lightSeen = pickGoodSentence(caption, ["光"], ["陰影", "逆光", "シルエット", "立体", "ハイライト"], "");
    const colorSeen = pickGoodSentence(caption, ["色"], ["階調", "モノクロ", "グラデーション", "暖色", "彩度"], "");
    const moodSeen = pickGoodSentence(caption, ["雰囲気", "感動"], ["瞬間", "独自", "印象", "静けさ", "孤独"], "");
    const subject = subjectHint(caption, meta);
    const mono = stats.saturation < 0.12 || captionHas(caption, ["モノクロ", "白黒", "モノトーン"]);
    const flatLight = captionHas(caption, ["平坦", "均一", "のっぺり", "立体感はほとんど", "ドラマは弱"]);
    const wideSky = captionHas(caption, ["空の面積", "空が広", "大部分を占める", "壮大な空", "余白が"]);
    const silhouette = captionHas(caption, ["シルエット", "逆光"]);
    return {
      composition: {
        good: shortGood(compositionSeen, stats.balance > 0.9 ? "主題の位置と画面の均衡に大きな破綻はない" : "主題の置き方と余白の設計が弱い"),
        bad: wideSky
          ? "空や余白の面積が大きく、" + subject + "が小さく見えやすい"
          : scores.composition >= 22
            ? subject + "へ視線が集まりすぎて、狙いが強く見えやすい"
            : subject + "の置き方と周辺の整理がまだ一段足りない",
        fix: wideSky
          ? "手前や周辺の面積を少し減らし、" + subject + "の存在感を上げる"
          : "立ち位置と切り取りを詰め、" + subject + "と周辺の関係をさらに厳密に整える",
      },
      light: {
        good: shortGood(lightSeen, stats.highlightRatio < 0.08 ? "光の方向と明暗が作品の空気を作っている" : "ハイライトの飛びが主題を弱めている"),
        bad: flatLight
          ? "光そのもののドラマは弱く、" + subject + "の立体感や陰影も控えめ"
          : silhouette
            ? "被写体側の情報量が少なく、光による立体感や劇的な明暗は弱い"
            : scores.light >= 20
              ? "光の見せ場が一つに絞り切れていない"
              : "光が" + subject + "の立体感や空気まで届いていない",
        fix: silhouette || flatLight
          ? subject + "に光が差す瞬間や斜光を狙い、陰影で立体感を足す"
          : "見せたい部分に光を集め、影との差で" + subject + "を立てる",
      },
      color: {
        good: shortGood(colorSeen, mono ? "モノクロや階調の方針が題材と大きく外れてはいない" : "色の暴れは少なく、画面の調子は保たれている"),
        bad: mono
          ? "階調がやや均質で、中間調の情報量が少ない"
          : scores.color >= 21
            ? "全体の色調がまとまりすぎて、色そのものが作品の決定打になっていない"
            : "色の方針が散って、画面の印象が定まらない",
        fix: mono
          ? "明るい部分を残しながら暗い部分を締め、" + subject + "の質感を中間調で拾う"
          : "残す色を決め、" + subject + "と背景の階調差をさらに明確にする",
      },
      emotion: {
        good: shortGood(moodSeen, scores.emotion >= 18 ? "見る理由が画面に残っている" : "この写真でなければ成立しない強さが弱い"),
        bad: scores.emotion >= 18
          ? "見る側の感情を一気に揺さぶる決定的な瞬間や物語性までは届いていない"
          : "きれいに写っているだけで、" + subject + "を見る理由が弱い",
        fix: "光、動き、小さな痕跡など一点だけ決定的な要素を入れ、" + subject + "固有の物語性を強める",
      },
    };
  }

  function buildCritique(stats, scores, persona, meta, caption) {
    const total = scores.composition + scores.light + scores.color + scores.emotion;
    const seen = describeScene(stats, meta, caption);
    const subjectRaw = pickCaption(caption, ["主題"], ["主題", "写っている"]) || captionSentences(caption)[0] || seen;
    const subject = subjectRaw.length > 42 ? subjectRaw.slice(0, 42) : subjectRaw;
    const notes = categoryNotes(stats, scores, caption, meta);
    const weak = [
      ["構図", scores.composition],
      ["光", scores.light],
      ["色", scores.color],
      ["感動レベル", scores.emotion],
    ].sort(function (a, b) { return a[1] - b[1]; })[0][0];

    if (persona.id === "girlfriend") {
      return {
        seen: seen,
        overall: "まじチュキ♡ 総合" + total + "点。好きなところを、項目ごとに本気で褒めるね♡",
        composition: "この置き方、ずるい。" + scores.composition + "点あげたい。" + notes.composition.good + "。視線の止まり方が好き♡",
        light: "光の感じがもう反則。" + notes.light.good + "。この空気、ずっと見てられる♡ " + scores.light + "点。",
        color: notes.color.good + "。色だけで持っていかれた。" + scores.color + "点、天才すぎる♡",
        emotion: "見終わったあとも残る。" + notes.emotion.good + "。ここが一番好きなところ。" + scores.emotion + "点♡",
      };
    }

    if (persona.id === "osaka") {
      return {
        seen: seen,
        overall: "総合" + total + "点やで。項目ごとに言うで。いちばん弱いのは" + weak + "や。",
        composition: "まず構図から見るで。" + scores.composition + "点や。ええとこは、" + notes.composition.good + "。ただな、" + notes.composition.bad + "。直すなら、" + notes.composition.fix + "。",
        light: "光の当たり方は" + scores.light + "点やねん。" + notes.light.good + "。せやけど、" + notes.light.bad + "。次は、" + notes.light.fix + "。",
        color: "色のまとまりで言うと、" + scores.color + "点や。" + notes.color.good + "。ほんまは、" + notes.color.bad + "。整えるなら、" + notes.color.fix + "。",
        emotion: "最後に心に残るか、やな。" + scores.emotion + "点や。" + notes.emotion.good + "。けど、" + notes.emotion.bad + "。足すなら、" + notes.emotion.fix + "。",
      };
    }

    return {
      seen: seen,
      overall: "総合" + total + "点。項目ごとに見るポイントを変えて書く。弱いのは" + weak + "。",
      composition: "画面の骨格を見ると、" + notes.composition.good + "。一方で、" + notes.composition.bad + "。" + notes.composition.fix + "と、視線が定まりやすい。",
      light: notes.light.good + "。ただし陰影の役割が弱く、" + notes.light.bad + "。改善するなら、" + notes.light.fix + "。",
      color: "色の方針としては、" + notes.color.good + "。気になるのは、" + notes.color.bad + "。" + notes.color.fix + "。",
      emotion: "見たあとに残るものは、" + notes.emotion.good + "。まだ、" + notes.emotion.bad + "。" + notes.emotion.fix + "と、作品の理由が立つ。",
    };
  }

  async function critiquePhoto(dataUrl, meta) {
    const statsPromise = analyzePhoto(dataUrl);
    const captionPromise = captionPhoto(dataUrl).catch(function () { return ""; });
    const stats = await statsPromise;
    const caption = await captionPromise;
    const scores = scorePhoto(stats, caption, meta || {});
    const total = scores.composition + scores.light + scores.color + scores.emotion;
    const persona = global.PhotoCritique.getPersona(total);
    const critique = buildCritique(stats, scores, persona, meta || {}, caption);
    return global.PhotoCritique.buildResult(scores, critique, critique.seen);
  }

  global.PhotoAnalyzer = {
    analyzePhoto: analyzePhoto,
    captionPhoto: captionPhoto,
    scorePhoto: scorePhoto,
    critiquePhoto: critiquePhoto,
  };
})(window);
