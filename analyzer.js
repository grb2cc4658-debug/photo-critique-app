(function (global) {
  const CAPTION_URL = "https://imagecaptionapi.com/caption.php";
  const CAPTION_STYLE = "この写真を日本語で詳しく説明してください。主題、構図、光の方向と質と立体感、ハイライトとシャドウ、色、瞬間、独自性、雰囲気。作品として見るための具体物と位置関係を書いてください。";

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

  async function captionPhoto(dataUrl) {
    const blob = await (await fetch(dataUrl)).blob();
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
    if (!text) throw new Error("写真の内容を読み取れませんでした");
    return text;
  }

  function describeScene(stats, meta, caption) {
    if (caption) return caption;
    const tone = stats.brightness < 70 ? "全体に暗め" : stats.brightness > 180 ? "全体に明るめ" : "明るさは中庸";
    const light = stats.highlightRatio > 0.08 ? "白飛びが目立つ" : stats.shadowRatio > 0.12 ? "黒つぶれが目立つ" : "大きな白飛びや黒つぶれは少ない";
    const focus = stats.sharpness < 8 ? "全体に甘く見える" : stats.sharpness > 18 ? "細部まで比較的はっきりしている" : "まずまずのシャープさ";
    const color = stats.saturation < 0.18 ? "色は控えめ" : stats.saturation > 0.45 ? "色が強め" : "色は自然寄り";
    return (meta.genreName || "写真") + "として、" + tone + "で、" + light + "。" + focus + "。" + color + "。";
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

  function scorePhoto(stats, caption, meta) {
    const graphic = captionHas(caption, ["イラスト", "グラフィック", "図形", "単純化", "写真というより", "記号的"]);
    const blurred = captionHas(caption, ["ピンボケ", "手ブレ", "焦点が合っていない", "ピントが外れ", "ピントが甘い", "主題がぼけ", "顔がぼけ", "全体がぼけ", "全体にぼけ"]);
    const weakSubject = captionHas(caption, ["主題がはっきりしない", "何が主題", "主題が弱い", "散漫"]);
    const clippedHighlight = captionHas(caption, ["白飛び", "飛んでいる"]);
    const crushedSubject = captionHas(caption, ["主題が黒つぶれ", "顔が黒つぶれ", "何も見えない"]);
    const unique = captionHas(caption, ["独自", "珍しい", "決定的瞬間", "この写真でしか"]);
    const modeledLight = captionHas(caption, ["逆光", "サイド", "陰影", "立体", "リム", "斜光"]);
    const flatLight = captionHas(caption, ["平坦", "均一", "のっぺり"]);
    const landscape = meta && meta.genre === "landscape";
    const portrait = meta && meta.genre === "portrait";
    const tone = relativeTone(stats);

    let composition = 16;
    if (stats.centerShare >= 0.12 && stats.centerShare <= 0.30) composition += 1;
    else if (stats.centerShare > 0.38) composition -= 2;
    else if (stats.centerShare < 0.08) composition -= 1;
    if (stats.balance > 0.90) composition += 1;
    if (stats.maxEdgeShare < 0.28) composition += 1;
    if (tone.edgeMean < 2.0 && tone.detailP95 < 8) composition -= 2;
    if (weakSubject) composition -= 2;
    if (graphic) composition -= 2;
    if (landscape && stats.centerShare >= 0.14 && stats.centerShare <= 0.26) composition += 1;
    if (portrait && captionHas(caption, ["顔", "瞳", "目", "肖像"])) composition += 1;
    if (blurred) composition -= 2;
    if (composition >= 19 && unique && !weakSubject && !graphic && !blurred) composition += 1;
    composition = clamp(composition, 8, 24);

    let light = 16;
    if (tone.contrast >= 0.32 && tone.contrast <= 0.72) light += 2;
    else if (tone.contrast >= 0.24) light += 1;
    else if (tone.contrast < 0.18) light -= 2;
    if (stats.highlightRatio > 0.10) light -= 2;
    else if (stats.highlightRatio > 0.05) light -= 1;
    if (stats.shadowRatio > 0.38 && tone.detailP95 < 10) light -= 2;
    else if (stats.shadowRatio > 0.26 && tone.sharpness < 8) light -= 1;
    if (clippedHighlight) light -= 1;
    if (crushedSubject) light -= 2;
    if (graphic) light -= 2;
    if (modeledLight && !flatLight) light += 1;
    else if (flatLight) light -= 1;
    if (light >= 19 && unique && !graphic && !clippedHighlight) light += 1;
    light = clamp(light, 8, 24);

    let color = 16;
    if (stats.saturation >= 0.16 && stats.saturation <= 0.50) color += 1;
    else if (stats.saturation < 0.10) color -= 2;
    if (stats.saturation > 0.72) color -= landscape ? 1 : 2;
    else if (stats.saturation > 0.60) color -= 1;
    if (Math.abs(stats.warmth) > 62) color -= 1;
    if (tone.contrast >= 0.30 && tone.contrast <= 0.74) color += 1;
    else if (tone.contrast < 0.18) color -= 1;
    if (graphic) color -= 2;
    if (captionHas(caption, ["対比", "統一", "トーン"])) color += 1;
    if (color >= 19 && unique && !graphic) color += 1;
    color = clamp(color, 8, 24);

    let emotion = 15;
    if (captionHas(caption, ["主題", "顔", "人物", "肖像", "視線"])) emotion += 1;
    if (captionHas(caption, ["雰囲気", "印象", "物語"])) emotion += 1;
    if (unique) emotion += 1;
    if (composition >= 18 && color >= 18) emotion += 1;
    if (modeledLight) emotion += 1;
    if (weakSubject) emotion -= 2;
    if (graphic) emotion -= 3;
    if (blurred) emotion -= 2;
    if (portrait && captionHas(caption, ["目", "瞳", "表情"])) emotion += 1;
    emotion = Math.min(emotion, Math.max(composition, light, color) + 2);
    emotion = clamp(emotion, 8, 24);

    let scores = {
      composition: composition,
      light: light,
      color: color,
      emotion: emotion,
    };
    let total = composition + light + color + emotion;
    const strongCount = [composition, light, color, emotion].filter(function (score) { return score >= 22; }).length;
    if (total >= 95 && (strongCount < 4 || emotion < 23 || !unique)) {
      scores = pullDown(scores, 94);
      total = scores.composition + scores.light + scores.color + scores.emotion;
    }
    if (total >= 90 && (strongCount < 3 || emotion < 22 || graphic || !unique || composition < 21 || light < 21)) {
      scores = pullDown(scores, 89);
    }
    if (total >= 85 && (graphic || weakSubject || blurred)) {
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
    return String(caption || "").split(/(?<=[。！？])/).map(function (part) {
      return part.trim();
    }).filter(Boolean);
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

  function categoryNotes(stats, scores, caption) {
    const compositionSeen = pickCaption(caption, ["構図"], ["構図", "配置", "余白"]);
    const lightSeen = pickCaption(caption, ["光"], ["光源", "露出", "ハイライト", "グラデーション", "陰影"]);
    const colorSeen = pickCaption(caption, ["色"], ["配色", "彩度", "色数"]);
    const moodSeen = pickCaption(caption, ["雰囲気", "感動"], ["雰囲気", "印象", "瞬間"]);
    const compGood = stats.centerShare <= 0.28 ? "主題の位置に大きな破綻はない" : "中央への寄りが強く、画面が単調";
    const lightGood = stats.highlightRatio < 0.08 ? "光の方向と明暗が作品の空気を作っている" : "ハイライトの飛びが主題を弱めている";
    const colorGood = stats.saturation >= 0.18 && stats.saturation <= 0.48 ? "色の暴れは少ない" : "彩度か色温度に偏りがある";
    const emotionGood = scores.emotion >= 18 ? "見る理由が画面に残っている" : "この写真でなければ成立しない強さが弱い";
    function shortNote(text, fallback) {
      const value = String(text || fallback || "").replace(/\s+/g, " ").trim();
      return value.length > 36 ? value.slice(0, 36) : value;
    }
    return {
      composition: {
        good: shortNote(compositionSeen, compGood),
        bad: scores.composition >= 20 ? "決定的な切り取りと視線誘導がまだ一段足りない" : "主題の置き方と余白の設計が弱い",
        fix: "主題を三分割の交点寄りへ置き、不要な余白を切る",
      },
      light: {
        good: shortNote(lightSeen, lightGood),
        bad: scores.light >= 20 ? "光の方向と立体感が作品の決め手まで届いていない" : "光が被写体の表情や立体感まで届いていない",
        fix: "被写体に当たる光の向きと陰影を決め、作品の空気に合わせて撮る",
      },
      color: {
        good: shortNote(colorSeen, colorGood),
        bad: scores.color >= 20 ? "色が作品の意図をまだ押し切れていない" : "色の方針が散って、画面の印象が定まらない",
        fix: "主となる色を一つ決め、余計な色被りと彩度を落とす",
      },
      emotion: {
        good: shortNote(moodSeen, emotionGood),
        bad: scores.emotion >= 20 ? "瞬間と独自性が最高点の理由になっていない" : "きれいに写っているだけで、見る理由が弱い",
        fix: "この写真でしか撮れない瞬間か配置を先に決めて撮り直す",
      },
    };
  }

  function buildCritique(stats, scores, persona, meta, caption) {
    const total = scores.composition + scores.light + scores.color + scores.emotion;
    const seen = describeScene(stats, meta, caption);
    const subjectRaw = pickCaption(caption, ["主題"], ["主題", "写っている"]) || captionSentences(caption)[0] || seen;
    const subject = subjectRaw.length > 42 ? subjectRaw.slice(0, 42) : subjectRaw;
    const notes = categoryNotes(stats, scores, caption);
    const weak = [
      ["構図", scores.composition],
      ["光", scores.light],
      ["色", scores.color],
      ["感動レベル", scores.emotion],
    ].sort(function (a, b) { return a[1] - b[1]; })[0][0];

    if (persona.id === "critic") {
      return {
        seen: seen,
        overall: "総合" + total + "点。完成度は足りているが、作品として出すにはまだ穴がある。弱いのは" + weak + "。",
        composition: "良い点: " + notes.composition.good + " 悪い点: " + notes.composition.bad + " 改善方法: " + notes.composition.fix,
        light: "良い点: " + notes.light.good + " 悪い点: " + notes.light.bad + " 改善方法: " + notes.light.fix,
        color: "良い点: " + notes.color.good + " 悪い点: " + notes.color.bad + " 改善方法: " + notes.color.fix,
        emotion: "良い点: " + notes.emotion.good + " 悪い点: " + notes.emotion.bad + " 改善方法: " + notes.emotion.fix,
      };
    }

    if (persona.id === "girlfriend") {
      return {
        seen: seen,
        overall: "まじチュキ♡ 総合" + total + "点、天才すぎる♡ " + subject + " 構図の置き方も、光の当たり方も、色のまとまりも、この写真だから成立してる。瞬間も被写体の配置も独自性もちゃんと残ってて、同棲して飾りたい♡",
        composition: "",
        light: "",
        color: "",
        emotion: "",
      };
    }

    return {
      seen: seen,
      overall: "ちょっと待って。総合" + total + "点で作品として出すん？ " + subject + " 構図は" + scores.composition + "点、光は" + scores.light + "点、色は" + scores.color + "点、感動レベルは" + scores.emotion + "点やで。きれいに写ってるだけではアカンねん。いちばん弱いのは" + weak + "や。決め手がないままやと、見る側は素通りするで。撮り直すなら、まず" + weak + "から立て直さんかい。",
      composition: "",
      light: "",
      color: "",
      emotion: "",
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
