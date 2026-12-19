(function (global) {
  const CAPTION_URL = "https://imagecaptionapi.com/caption.php";
  const CAPTION_STYLE = "この写真を日本語で詳しく説明してください。主題、構図、光、ピント、色、雰囲気。写真講評の材料になる具体物と位置関係を書いてください。";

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

  function scorePhoto(stats, caption, meta) {
    const graphic = captionHas(caption, ["イラスト", "グラフィック", "図形", "単純化", "写真というより", "記号的"]);
    const blurred = captionHas(caption, ["ピンボケ", "手ブレ", "焦点が合っていない", "ピントが外れ", "ピントが甘い", "主題がぼけ", "顔がぼけ", "全体がぼけ", "全体にぼけ"]);
    const weakSubject = captionHas(caption, ["主題がはっきりしない", "何が主題", "主題が弱い", "散漫"]);
    const clipped = captionHas(caption, ["白飛び", "飛んでいる", "黒つぶれ"]);
    const landscape = meta && meta.genre === "landscape";
    const portrait = meta && meta.genre === "portrait";

    let lightScore = 12;
    if (stats.brightness >= 95 && stats.brightness <= 155) lightScore += 2;
    else if (stats.brightness < 55 || stats.brightness > 190) lightScore -= 3;
    else if (stats.brightness < 70 || stats.brightness > 180) lightScore -= landscape ? 1 : 2;
    else if (stats.brightness < 85 || stats.brightness > 170) lightScore -= 1;
    if (stats.contrast >= 38 && stats.contrast <= 68) lightScore += 1;
    else if (stats.contrast < 28) lightScore -= 2;
    else if (stats.contrast > 82) lightScore -= 2;
    if (stats.highlightRatio > 0.04) lightScore -= 3;
    else if (stats.highlightRatio > 0.012) lightScore -= 2;
    if (stats.shadowRatio > 0.10) lightScore -= 3;
    else if (stats.shadowRatio > 0.035) lightScore -= 2;
    if (clipped) lightScore -= 2;
    if (graphic) lightScore -= 2;
    if (
      stats.brightness >= 105 && stats.brightness <= 145 &&
      stats.contrast >= 42 && stats.contrast <= 62 &&
      stats.highlightRatio < 0.008 && stats.shadowRatio < 0.02 &&
      !graphic && !clipped
    ) lightScore += 2;
    lightScore = clamp(lightScore, 4, lightScore >= 18 ? 19 : 18);

    let techniqueScore = 8;
    if (stats.detailP95 >= 12) techniqueScore += 2;
    if (stats.detailP95 >= 20) techniqueScore += 2;
    if (stats.detailP95 >= 32) techniqueScore += 2;
    if (stats.detailP95 >= 48) techniqueScore += 2;
    if (stats.detailP99 >= 36) techniqueScore += 1;
    if (stats.detailP95 < 6) techniqueScore -= 3;
    else if (stats.detailP95 < 10) techniqueScore -= 2;
    if (stats.detailP90 < 4) techniqueScore -= 2;
    if (blurred) techniqueScore -= 3;
    if (graphic) techniqueScore -= 2;
    if (stats.detailP95 >= 55 && stats.detailP99 >= 90 && !blurred && !graphic) techniqueScore += 1;
    techniqueScore = clamp(techniqueScore, 3, techniqueScore >= 18 ? 19 : 18);

    let compositionScore = 11;
    if (stats.centerShare >= 0.12 && stats.centerShare <= 0.28) compositionScore += 2;
    else if (stats.centerShare > 0.36) compositionScore -= 2;
    else if (stats.centerShare < 0.08) compositionScore -= 1;
    if (stats.balance > 0.92) compositionScore += 1;
    if (stats.maxEdgeShare < 0.26) compositionScore += 1;
    if (stats.edgeMean < 2.2) compositionScore -= 2;
    if (weakSubject) compositionScore -= 3;
    if (graphic) compositionScore -= 1;
    if (landscape && stats.centerShare >= 0.14 && stats.centerShare <= 0.24 && stats.edgeMean > 8) {
      compositionScore += 1;
    }
    if (portrait && captionHas(caption, ["顔", "瞳", "目", "肖像"])) compositionScore += 1;
    compositionScore = clamp(compositionScore, 4, compositionScore >= 18 ? 19 : 17);

    let colorScore = 12;
    if (stats.saturation >= 0.18 && stats.saturation <= 0.42) colorScore += 1;
    else if (stats.saturation < 0.12) colorScore -= 2;
    else if (stats.saturation < 0.18) colorScore -= 1;
    if (stats.saturation > 0.70) colorScore -= landscape ? 2 : 3;
    else if (stats.saturation > 0.58) colorScore -= landscape ? 1 : 3;
    else if (stats.saturation > 0.48) colorScore -= 2;
    if (Math.abs(stats.warmth) > 55) colorScore -= landscape || portrait ? 1 : 2;
    else if (Math.abs(stats.warmth) > 38) colorScore -= 1;
    if (stats.contrast >= 40 && stats.contrast <= 70) colorScore += 1;
    else if (stats.contrast < 28) colorScore -= 2;
    if (graphic) colorScore -= 1;
    colorScore = clamp(colorScore, 4, colorScore >= 18 ? 19 : 17);

    let expressionScore = 10;
    if (captionHas(caption, ["主題", "顔", "人物", "肖像", "視線"])) expressionScore += 2;
    if (captionHas(caption, ["雰囲気", "印象"])) expressionScore += 1;
    if (compositionScore >= 14 && lightScore >= 14) expressionScore += 1;
    if (weakSubject) expressionScore -= 3;
    if (techniqueScore < 10) expressionScore -= 2;
    if (graphic) expressionScore -= 4;
    if (portrait && captionHas(caption, ["目", "瞳", "表情"])) expressionScore += 1;
    expressionScore = Math.min(expressionScore, compositionScore + 1, lightScore + 1, 17);
    expressionScore = clamp(expressionScore, 3, 17);

    if (lightScore >= 19 && techniqueScore >= 18 && compositionScore >= 17 && colorScore >= 17 && expressionScore >= 16) {
      lightScore = Math.min(20, lightScore + 1);
    }

    return {
      composition: compositionScore,
      light: lightScore,
      technique: techniqueScore,
      color: colorScore,
      expression: expressionScore,
    };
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

  function buildCritique(stats, scores, persona, meta, caption) {
    const total = scores.composition + scores.light + scores.technique + scores.color + scores.expression;
    const seen = describeScene(stats, meta, caption);
    const subject = pickCaption(caption, ["主題"], ["主題", "写っている"]) || captionSentences(caption)[0] || seen;
    const compositionSeen = pickCaption(caption, ["構図"], ["構図", "配置", "余白"]);
    const lightSeen = pickCaption(caption, ["光"], ["光源", "露出", "ハイライト", "グラデーション"]);
    const focusSeen = pickCaption(caption, ["ピント"], ["ピント", "ぼけ", "シャープ"]);
    const colorSeen = pickCaption(caption, ["色"], ["配色", "彩度", "色数"]);
    const moodSeen = pickCaption(caption, ["雰囲気"], ["雰囲気", "印象"]);
    const brightText = stats.brightness < 70 ? "画面全体が暗い" : stats.brightness > 180 ? "画面全体が明るい" : "明るさの大きな破綻はない";
    const clipText = stats.highlightRatio > 0.05
      ? "ハイライト側に白飛びが見える"
      : stats.shadowRatio > 0.08
        ? "シャドウ側が沈みすぎている"
        : "白飛びと黒つぶれは抑えられている";
    const sharpText = stats.sharpness < 8
      ? "輪郭が甘く、見せたい面のキレが足りない"
      : stats.sharpness > 18
        ? "輪郭は比較的はっきりしている"
        : "シャープさは実用範囲だが、もう一段詰められる";
    const colorText = Math.abs(stats.warmth) > 28
      ? (stats.warmth > 0 ? "全体に暖色寄り" : "全体に寒色寄り")
      : "色温度の大きな偏りは少ない";
    const satText = stats.saturation < 0.18 ? "彩度が控えめで印象が弱い" : stats.saturation > 0.45 ? "彩度が強く、色が先に目に入る" : "彩度は落ち着いている";
    const compText = stats.centerShare > 0.34
      ? "見せ場が中央に寄りすぎて、画面が単調になりやすい"
      : "見せ場が中央だけに固まっておらず、視線の動きは作れている";

    const voice = {
      gyaru: {
        overall: "合計" + total + "点！ " + subject + " " + brightText + "し、" + sharpText + "感じ。いいとこはちゃんとあるから、弱いとこだけ直せばマジで化ける！",
        composition: (compositionSeen ? compositionSeen + " " : "") + compText + "。構図は" + scores.composition + "点。主題の置き場所をもう一段意識したら、視線誘導がもっと気持ちよくなる！",
        light: (lightSeen ? lightSeen + " " : "") + brightText + "。" + clipText + "。光と露出は" + scores.light + "点。ここが整うと写真の完成度が一気に上がる！",
        technique: (focusSeen ? focusSeen + " " : "") + sharpText + "。技術は" + scores.technique + "点。ピントかブレのどちらかを見直すと、一気にプロっぽくなる！",
        color: (colorSeen ? colorSeen + " " : "") + colorText + "。" + satText + "。色彩と仕上げは" + scores.color + "点。色の方向が決まると、写真の空気がもっと伝わる！",
        expression: (moodSeen ? moodSeen + " " : "") + "表現と意図は" + scores.expression + "点。何を一番見せたいかを先に決めると、もっと強くなる！",
        priority: scores.light <= scores.technique ? "まずは光と露出を整える" : "まずはピントかブレを見直す",
      },
      kansai: {
        overall: "合計" + total + "点やな。 " + subject + " " + brightText + "し、" + sharpText + "。ええとこもあるから、弱い項目だけ直したらほんまに見違えるで。",
        composition: (compositionSeen ? compositionSeen + " " : "") + compText + "。構図は" + scores.composition + "点や。主題の置き場所をもうちょい意識したら、視線が迷わへんくなるで。",
        light: (lightSeen ? lightSeen + " " : "") + brightText + "。" + clipText + "。光と露出は" + scores.light + "点や。ここが整うと、写真の信頼感が上がるで。",
        technique: (focusSeen ? focusSeen + " " : "") + sharpText + "。技術は" + scores.technique + "点や。ピントかブレを見直したら、一気に締まるで。",
        color: (colorSeen ? colorSeen + " " : "") + colorText + "。" + satText + "。色彩と仕上げは" + scores.color + "点や。色の方向が決まると、空気が伝わりやすくなるで。",
        expression: (moodSeen ? moodSeen + " " : "") + "表現と意図は" + scores.expression + "点や。何を一番見せたいかを先に決めた方がええで。",
        priority: scores.light <= scores.technique ? "まずは光と露出を整えることや" : "まずはピントかブレを見直すことや",
      },
      obachan: {
        overall: "合計" + total + "点ねえ。 " + subject + " " + brightText + "し、" + sharpText + "のよ。いいところもあるから、弱いところだけ直せばぐっと良くなるわ。",
        composition: (compositionSeen ? compositionSeen + " " : "") + compText + "。構図は" + scores.composition + "点ねえ。主題の置き場所を少し意識すると、見る人が迷わなくなるのよ。",
        light: (lightSeen ? lightSeen + " " : "") + brightText + "。" + clipText + "。光と露出は" + scores.light + "点ねえ。ここが整うと、写真がちゃんとして見えるのよ。",
        technique: (focusSeen ? focusSeen + " " : "") + sharpText + "。技術は" + scores.technique + "点ねえ。ピントかブレを見直すと、仕上がりがきれいになるわ。",
        color: (colorSeen ? colorSeen + " " : "") + colorText + "。" + satText + "。色彩と仕上げは" + scores.color + "点ねえ。色の方向が決まると、雰囲気が伝わりやすくなるのよ。",
        expression: (moodSeen ? moodSeen + " " : "") + "表現と意図は" + scores.expression + "点ねえ。何を一番見せたいかを先に決めた方がいいのよ。",
        priority: scores.light <= scores.technique ? "まずは光と露出を整えることねえ" : "まずはピントかブレを見直すことねえ",
      },
      pro: {
        overall: "合計" + total + "点。 " + subject + " " + brightText + "。" + sharpText + "。現状のままでは基準に届かない。弱い項目から順に直してほしい。",
        composition: (compositionSeen ? compositionSeen + " " : "") + compText + "。構図は" + scores.composition + "点。主題の位置と余白の設計が甘い。切り取りから見直すべきだ。",
        light: (lightSeen ? lightSeen + " " : "") + brightText + "。" + clipText + "。光と露出は" + scores.light + "点。露出判断が結果を左右している。撮り直しの優先度は高い。",
        technique: (focusSeen ? focusSeen + " " : "") + sharpText + "。技術は" + scores.technique + "点。ピント面かブレの管理が不足している。このまま提出してはいけない。",
        color: (colorSeen ? colorSeen + " " : "") + colorText + "。" + satText + "。色彩と仕上げは" + scores.color + "点。色の方針が定まっておらず、写真の品位を下げている。",
        expression: (moodSeen ? moodSeen + " " : "") + "表現と意図は" + scores.expression + "点。何を残す写真なのかが弱い。技術の前に、撮る理由を決め直してほしい。",
        priority: scores.light <= scores.technique ? "最優先は光と露出の立て直しだ" : "最優先はピントとブレの管理だ",
      },
    }[persona.id];

    return {
      seen: seen,
      overall: voice.overall,
      composition: voice.composition,
      light: voice.light,
      technique: voice.technique,
      color: voice.color,
      expression: voice.expression,
      priority: voice.priority,
    };
  }

  async function critiquePhoto(dataUrl, meta) {
    const statsPromise = analyzePhoto(dataUrl);
    const captionPromise = captionPhoto(dataUrl).catch(function () { return ""; });
    const stats = await statsPromise;
    const caption = await captionPromise;
    const scores = scorePhoto(stats, caption, meta || {});
    const total = scores.composition + scores.light + scores.technique + scores.color + scores.expression;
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
