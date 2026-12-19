(function (global) {
  const CATEGORIES = [
    { id: "composition", name: "構図", max: 20, hint: "主題の置き方、視線誘導、余白、バランス、切り取り" },
    { id: "light", name: "光と露出", max: 20, hint: "光の方向と質、ハイライト、シャドウ、露出の判断" },
    { id: "technique", name: "技術", max: 20, hint: "ピント、ブレ、ノイズ、シャープネス、機材の扱い" },
    { id: "color", name: "色彩と仕上げ", max: 20, hint: "色温度、コントラスト、トーン、レタッチの品位" },
    { id: "expression", name: "表現と意図", max: 20, hint: "主題の強さ、物語、感情、独自性、見る理由" },
  ];

  const GENRES = [
    { id: "portrait", name: "ポートレート" },
    { id: "landscape", name: "風景" },
    { id: "product", name: "商品・物撮り" },
    { id: "event", name: "イベント・記録" },
    { id: "architecture", name: "建築" },
    { id: "snap", name: "スナップ" },
    { id: "other", name: "その他" },
  ];

  const PERSONAS = [
    {
      min: 90,
      max: 100,
      id: "gyaru",
      role: "ギャル講評",
      name: "リナ",
      tone: "テンション高めの褒め",
      voice: "ギャル。テンション高め。『マジ』『それな』『えぐい』『優勝』を自然に使う。ただし中身は具体的で、写真のどこを見ているかが分かること。バカにした口調にはしない。",
    },
    {
      min: 75,
      max: 89,
      id: "kansai",
      role: "関西弁講評",
      name: "阪神の兄さん",
      tone: "親しみのある関西弁",
      voice: "関西弁。『やん』『やで』『ほんま』『もうちょい』『あかん』を自然に使う。馴れ馴れしくても、評価は具体的で公平。",
    },
    {
      min: 60,
      max: 74,
      id: "obachan",
      role: "おばちゃん講評",
      name: "写真部のおばちゃん",
      tone: "世話焼きのおばちゃん風",
      voice: "世話焼きのおばちゃん。『あら〜』『ねえ』『ちょっと』『〜なのよ』『あんた』は使いすぎない。面倒見はいいが、指摘は具体的。人格否定はしない。",
    },
    {
      min: 0,
      max: 59,
      id: "pro",
      role: "プロの厳しい講評",
      name: "審査員・黒川",
      tone: "容赦ないプロ基準",
      voice: "厳しいプロの審査員。丁寧だが容赦ない。基準、欠点、撮り直しの優先順位をはっきり言う。人格攻撃や嘲笑はしない。",
    },
  ];

  function clampScore(value, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(max, Math.round(n)));
  }

  function totalScore(scores) {
    return CATEGORIES.reduce(function (sum, category) {
      return sum + clampScore(scores[category.id], category.max);
    }, 0);
  }

  function getPersona(total) {
    return PERSONAS.find(function (persona) {
      return total >= persona.min && total <= persona.max;
    }) || PERSONAS[PERSONAS.length - 1];
  }

  function extractJson(text) {
    const raw = String(text || "");
    const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const source = fenced ? fenced[1] : raw;
    const start = source.indexOf("{");
    const end = source.lastIndexOf("}");
    if (start < 0 || end <= start) throw new Error("AIの返答を読み取れませんでした");
    return JSON.parse(source.slice(start, end + 1));
  }

  function scorePrompt(meta) {
    return [
      "あなたは写真審査の採点者です。添付写真だけを見て、次の5項目を各20点満点で採点してください。",
      "抽象論ではなく、写真に写っているものを根拠にしてください。",
      "写真審査の厳しい基準で採点してください。欠点があれば必ず減点し、安易に高得点を付けないでください。",
      "ジャンル: " + (meta.genreName || "その他"),
      "タイトル: " + (meta.title || "無題"),
      "出力はJSONのみ。説明文は不要です。",
      "{",
      '  "composition": 0-20の整数,',
      '  "light": 0-20の整数,',
      '  "technique": 0-20の整数,',
      '  "color": 0-20の整数,',
      '  "expression": 0-20の整数,',
      '  "seen": "写真に写っているものの短い説明"',
      "}",
    ].join("\n");
  }

  function critiquePrompt(meta, scores, persona) {
    const total = totalScore(scores);
    return [
      "あなたは写真講評者です。添付写真を見て、各項目をしっかり講評してください。",
      "人格: " + persona.role + " / " + persona.name,
      "口調の指定: " + persona.voice,
      "合計点: " + total + " / 100",
      "項目点: 構図" + scores.composition + " 光と露出" + scores.light + " 技術" + scores.technique + " 色彩と仕上げ" + scores.color + " 表現と意図" + scores.expression,
      "ジャンル: " + (meta.genreName || "その他"),
      "タイトル: " + (meta.title || "無題"),
      "撮影者: " + (meta.photographer || "不明"),
      "条件:",
      "- 写真に写っている具体物、位置、光、色、ピントに触れる",
      "- 各項目は3〜5文で、良い点と直す点を両方書く",
      "- 総合講評は4〜6文",
      "- 口調は指定どおり。ただし写真の事実は曲げない",
      "- 出力はJSONのみ",
      "{",
      '  "overall": "総合講評",',
      '  "composition": "構図の講評",',
      '  "light": "光と露出の講評",',
      '  "technique": "技術の講評",',
      '  "color": "色彩と仕上げの講評",',
      '  "expression": "表現と意図の講評",',
      '  "priority": "次に直す一点"',
      "}",
    ].join("\n");
  }

  function normalizeScores(payload) {
    const scores = {};
    CATEGORIES.forEach(function (category) {
      scores[category.id] = clampScore(payload[category.id], category.max);
    });
    return scores;
  }

  function buildResult(scores, critique, seen) {
    const total = totalScore(scores);
    const persona = getPersona(total);
    const categories = CATEGORIES.map(function (category) {
      return {
        id: category.id,
        name: category.name,
        score: scores[category.id],
        max: category.max,
        comment: String(critique[category.id] || "").trim() || "この項目の講評を取得できませんでした。",
      };
    });
    const paragraphs = [
      String(critique.overall || "").trim(),
      critique.priority ? "次の一手: " + String(critique.priority).trim() : "",
    ].filter(Boolean);
    return {
      total: total,
      persona: persona,
      scores: scores,
      categories: categories,
      paragraphs: paragraphs,
      seen: seen || "",
      summary: persona.role + "・" + persona.name + "によるAI講評",
    };
  }

  global.PhotoCritique = {
    CATEGORIES: CATEGORIES,
    GENRES: GENRES,
    PERSONAS: PERSONAS,
    clampScore: clampScore,
    totalScore: totalScore,
    getPersona: getPersona,
    extractJson: extractJson,
    scorePrompt: scorePrompt,
    critiquePrompt: critiquePrompt,
    normalizeScores: normalizeScores,
    buildResult: buildResult,
  };
})(window);
