(function (global) {
  const CATEGORIES = [
    { id: "composition", name: "構図", max: 25, hint: "主題の置き方、視線誘導、余白、バランス、切り取り" },
    { id: "light", name: "光", max: 25, hint: "方向、質、立体感、明暗、ハイライトとシャドウ、露出、被写体への当たり方" },
    { id: "color", name: "色", max: 25, hint: "色温度、対比、彩度、トーン、作品への貢献" },
    { id: "emotion", name: "感動レベル", max: 25, hint: "決定力、瞬間、独自性、見る理由、作品としての強さ" },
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
      id: "girlfriend",
      role: "本気のベタ褒め",
      name: "ラブラブ講評",
      tone: "愛情強めの彼女口調",
      band: "love",
    },
    {
      min: 80,
      max: 89,
      id: "critic",
      role: "辛口の写真評論",
      name: "写真評論家",
      tone: "短く具体的な辛口",
      band: "critic",
    },
    {
      min: 0,
      max: 79,
      id: "osaka",
      role: "大阪の講評",
      name: "大阪弁ツッコミ",
      tone: "親しみはあるが厳しい大阪弁",
      band: "osaka",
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
        comment: String(critique[category.id] || "").trim(),
      };
    });
    const paragraphs = [String(critique.overall || "").trim()].filter(Boolean);
    return {
      total: total,
      persona: persona,
      scores: scores,
      categories: categories,
      paragraphs: paragraphs,
      seen: seen || "",
      summary: "AI写真採点結果",
    };
  }

  global.PhotoCritique = {
    CATEGORIES: CATEGORIES,
    GENRES: GENRES,
    PERSONAS: PERSONAS,
    clampScore: clampScore,
    totalScore: totalScore,
    getPersona: getPersona,
    normalizeScores: normalizeScores,
    buildResult: buildResult,
  };
})(window);
