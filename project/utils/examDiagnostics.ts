export type ExamTelemetry = {
  perQuestion: Record<string, { ms: number; visits: number; changes: number }>;
  answerOrder: string[];
};

export type AnalyzedQuestion = {
  q_id: string;
  index: number;
  type: string;
  difficulty?: number;
  points?: number;
  concept_tags?: string[];
  isCorrect: boolean;
  answered: boolean;
  userAnswerText?: string;
  correctAnswerText?: string;
  common_mistake?: string;
  prompt?: string;
};

export type HistoryExamLite = {
  id?: number | string;
  score_percentage?: number;
  exam_title?: string;
  title?: string;
  completed_at?: string | null;
  created_at?: string;
  status?: string;
  source?: string;
};

const normSource = (s?: string) => {
  const x = String(s || '').toLowerCase();
  if (x.startsWith('class')) return 'class';
  if (x === 'personal' || x === 'dashboard') return 'personal';
  return x || 'personal';
};

export type DiagnosticInsight = {
  id: string;
  text: string;
  evidence?: string;
};

export type ExamDiagnostic = {
  headline: string;
  brief: string;
  confidence: 'low' | 'medium' | 'high';
  strengths: string[];
  focus: { topic: string; why: string; doNext: string } | null;
  insights: DiagnosticInsight[];
  lever: { action: string; deltaPoints: number } | null;
  counterfactual: { ifFixed: number; total: number; label: string } | null;
  snapshot: {
    correct: number;
    wrong: number;
    blank: number;
    percent: number;
    bands: { label: string; ok: number; total: number }[];
    types: { label: string; ok: number; total: number }[];
  };
  history: {
    prevAvg: number | null;
    prevOne: number | null;
    count: number;
    delta: number | null;
    trend: 'up' | 'down' | 'flat' | 'first';
    note: string | null;
    mode: 'latest' | 'older' | 'first';
    oneLabel: string;
    avgLabel: string;
  };
  shouldCallAi: boolean;
  aiPayload: Record<string, unknown>;
};

const fa = (n: number) => n.toLocaleString('fa-IR');

const band = (d?: number) => {
  if (d == null || d === undefined || !Number.isFinite(Number(d))) return 'unknown';
  const n = Number(d);
  if (n <= 2) return 'easy';
  if (n <= 3) return 'mid';
  return 'hard';
};

const typeFa = (t: string) => (
  t === 'mcq' ? 'چهارگزینه‌ای' : t === 'tf' ? 'درست/نادرست' : t === 'fitb' ? 'جای‌خالی' : t === 'short' ? 'پاسخ کوتاه' : t
);

function rawRate(items: AnalyzedQuestion[]) {
  if (!items.length) return 0;
  return items.filter((q) => q.isCorrect).length / items.length;
}

function answeredRate(items: AnalyzedQuestion[]) {
  const answered = items.filter((q) => q.answered);
  if (!answered.length) return 1;
  return answered.filter((q) => q.isCorrect).length / answered.length;
}

function answeredCount(items: AnalyzedQuestion[]) {
  return items.filter((q) => q.answered).length;
}

function lostPoints(q: AnalyzedQuestion) {
  return q.isCorrect ? 0 : Number(q.points) || 1;
}

export function buildExamDiagnostic(opts: {
  questions: AnalyzedQuestion[];
  score: number;
  totalPoints: number;
  percent: number;
  timeSpent: number;
  examDuration?: number;
  telemetry?: ExamTelemetry | null;
  history?: HistoryExamLite[];
  currentExamId?: number | string | null;
  currentExamSource?: string | null;
  currentExamAt?: string | number | null;
}): ExamDiagnostic {
  const qs = opts.questions || [];
  const n = qs.length;
  const unanswered = qs.filter((q) => !q.answered);
  const correct = qs.filter((q) => q.isCorrect);
  const wrongs = qs.filter((q) => q.answered && !q.isCorrect);
  const easy = qs.filter((q) => band(q.difficulty) === 'easy');
  const mid = qs.filter((q) => band(q.difficulty) === 'mid');
  const hard = qs.filter((q) => band(q.difficulty) === 'hard');
  const easyWrong = easy.filter((q) => q.answered && !q.isCorrect);
  const hardOk = hard.filter((q) => q.isCorrect);

  const tagMap = new Map<string, AnalyzedQuestion[]>();
  qs.forEach((q) => {
    (q.concept_tags || []).forEach((tag) => {
      const t = String(tag || '').trim();
      if (!t) return;
      const list = tagMap.get(t) || [];
      list.push(q);
      tagMap.set(t, list);
    });
  });
  const topics = [...tagMap.entries()]
    .map(([topic, items]) => ({
      topic,
      items,
      n: items.length,
      answered: answeredCount(items),
      rate: answeredRate(items),
      lost: items.reduce((s, q) => s + lostPoints(q), 0),
    }))
    .sort((a, b) => a.rate - b.rate || b.lost - a.lost);

  const weakTopics = topics.filter((t) => t.answered >= 2 && t.rate < 0.55);
  const strongTopics = topics.filter((t) => t.answered >= 2 && t.rate >= 0.75);

  const byType = ['mcq', 'tf', 'fitb', 'short'].map((type) => {
    const items = qs.filter((q) => q.type === type);
    return { type, items, n: items.length, rate: answeredRate(items) };
  }).filter((t) => t.n > 0);

  const mcq = byType.find((t) => t.type === 'mcq');
  const prod = byType.filter((t) => t.type === 'fitb' || t.type === 'short');
  const prodN = prod.reduce((s, t) => s + t.n, 0);
  const prodRate = prodN ? prod.reduce((s, t) => s + t.rate * t.n, 0) / prodN : 0;

  const thirds = [0, 1, 2].map((part) => {
    const a = Math.floor((n * part) / 3);
    const b = Math.floor((n * (part + 1)) / 3);
    const slice = qs.slice(a, b);
    return { part, items: slice, rate: rawRate(slice) };
  });

  const lostTotal = Math.max(0, opts.totalPoints - opts.score);
  const costly = [...wrongs].sort((a, b) => lostPoints(b) - lostPoints(a));
  const costlyShare = lostTotal > 0 ? costly.slice(0, 2).reduce((s, q) => s + lostPoints(q), 0) / lostTotal : 0;

  const careless = easyWrong.length >= 2 && (hard.length ? answeredRate(hard) >= 0.6 : opts.percent >= 70);
  const conceptual = weakTopics.some((t) => {
    const e = t.items.filter((q) => q.answered && band(q.difficulty) !== 'hard');
    return e.length >= 2 && answeredRate(e) < 0.5;
  });
  const formatGap = !!(mcq && mcq.n >= 2 && prodN >= 2 && Math.abs(mcq.rate - prodRate) >= 0.3);
  const fatigue = n >= 6 && thirds[0].items.length && thirds[2].items.length && thirds[0].rate - thirds[2].rate >= 0.35;
  const timePressure = unanswered.length >= 2 && unanswered.filter((q) => q.index > n * 0.66).length >= Math.ceil(unanswered.length * 0.6);

  let rushCount = 0;
  let changeHeavy = 0;
  if (opts.telemetry?.perQuestion) {
    wrongs.forEach((q) => {
      const rec = opts.telemetry!.perQuestion[q.q_id];
      if (!rec) return;
      if (band(q.difficulty) === 'easy' && rec.ms > 0 && rec.ms < 8000) rushCount += 1;
      if (rec.changes >= 2) changeHeavy += 1;
    });
  }
  const durationSec = (Number(opts.examDuration) || 0) * 60;
  const timeRatio = durationSec > 0 ? opts.timeSpent / durationSec : 0;

  const carelessPts = easyWrong.reduce((s, q) => s + lostPoints(q), 0);
  const ifCarelessFixed = Math.min(opts.totalPoints, opts.score + (careless ? carelessPts : 0));

  const insights: DiagnosticInsight[] = [];
  const push = (id: string, text: string, evidence?: string) => {
    if (insights.some((x) => x.id === id)) return;
    if (insights.length >= 5) return;
    insights.push({ id, text, evidence });
  };

  if (careless) {
    push(
      'careless',
      'سؤال‌های سخت را بهتر از آسان‌ها جواب داده‌اید؛ مشکل اصلی دانش نیست، بی‌دقتی است.',
      `آسان غلط: ${fa(easyWrong.length)} از ${fa(easy.length)}${hard.length ? ` · سخت درست: ${fa(hardOk.length)} از ${fa(hard.length)}` : ''}`
    );
  }
  if (conceptual && weakTopics[0]) {
    push(
      'concept',
      `ضعف روی «${weakTopics[0].topic}» مفهومی است، نه فقط یک سؤال سخت.`,
      `${fa(Math.round(weakTopics[0].rate * 100))}٪ درست از ${fa(weakTopics[0].n)} سؤال این مبحث`
    );
  }
  if (formatGap && mcq) {
    const better = mcq.rate > prodRate ? 'چهارگزینه‌ای' : 'تولید پاسخ';
    const worse = mcq.rate > prodRate ? 'جای‌خالی / پاسخ کوتاه' : 'چهارگزینه‌ای';
    push(
      'format',
      `${better} قوی‌تر از ${worse} است؛ تشخیص گزینه با نوشتن پاسخ یکی نیست.`,
      `${typeFa('mcq')} ${fa(Math.round(mcq.rate * 100))}٪ · نوشتاری ${fa(Math.round(prodRate * 100))}٪`
    );
  }
  if (costlyShare >= 0.5 && costly[0]) {
    push(
      'costly',
      'بیشتر نمرهٔ ازدست‌رفته از دو سؤال گران آمده، نه از کل برگه.',
      `سؤال ${fa(costly[0].index)}${costly[1] ? ` و ${fa(costly[1].index)}` : ''} حدود ${fa(Math.round(costlyShare * 100))}٪ نمره ازدست‌رفته`
    );
  }
  if (fatigue) {
    push(
      'fatigue',
      'شروع آزمون بهتر از پایان آن است؛ افت پایانی دیده می‌شود.',
      `سوم اول ${fa(Math.round(thirds[0].rate * 100))}٪ · سوم آخر ${fa(Math.round(thirds[2].rate * 100))}٪`
    );
  }
  if (timePressure) {
    push('time', 'سؤال‌های بدون پاسخ بیشتر در انتهای آزمون جمع شده‌اند؛ وقت کم آمده یا ته برگه رها شده.');
  }
  if (rushCount >= 2) {
    push('rush', 'چند سؤال آسان خیلی سریع و غلط جواب داده شده؛ نشانهٔ عجله است.', `${fa(rushCount)} سؤال زیر ۸ ثانیه`);
  }
  if (changeHeavy >= 2) {
    push('waver', 'در چند سؤال گزینه را چند بار عوض کرده‌اید؛ تزلزل بیشتر از ندانستن دیده می‌شود.');
  }
  if (timeRatio > 0 && timeRatio < 0.45 && opts.percent < 70 && unanswered.length === 0) {
    push('fast', 'آزمون خیلی زود تمام شده و چند غلط مانده؛ سرعت بالا به قیمت دقت تمام شده است.');
  }
  if (!insights.length && weakTopics[0]) {
    push('weak', `تمرکز ضعف روی «${weakTopics[0].topic}» است، نه کل آزمون.`);
  }
  if (!insights.length && opts.percent >= 90) {
    push('strong', 'عملکرد یکنواخت و قوی است؛ اشتباه معناداری برای الگوسازی نمانده.');
  }
  if (!insights.length && unanswered.length === n) {
    push('blank', 'تقریباً پاسخی ثبت نشده؛ تحلیل مبحثی روی این برگه ممکن نیست.');
  }

  const strengths: string[] = [];
  strongTopics.slice(0, 2).forEach((t) => {
    strengths.push(`«${t.topic}»: ${fa(Math.round(t.rate * 100))}٪ پاسخ درست (${fa(t.items.filter((q) => q.isCorrect).length)} از ${fa(t.n)})`);
  });
  const bestType = [...byType].sort((a, b) => b.rate - a.rate)[0];
  if (bestType && bestType.n >= 2 && bestType.rate >= 0.75 && strengths.length < 2) {
    strengths.push(`${typeFa(bestType.type)} با ${fa(Math.round(bestType.rate * 100))}٪ موفقیت`);
  }
  if (hard.length >= 2 && answeredRate(hard) >= 0.7 && strengths.length < 2) {
    strengths.push(`سؤال‌های سخت را بهتر از انتظار جواب داده‌اید`);
  }

  const focusTopic = weakTopics[0] || topics.find((t) => t.lost > 0) || null;
  const focus = focusTopic ? {
    topic: focusTopic.topic,
    why: conceptual
      ? 'سؤال‌های ساده‌تر همین مبحث هم غلط شده‌اند.'
      : `${fa(focusTopic.items.filter((q) => q.answered && !q.isCorrect).length)} پاسخ غلط از ${fa(focusTopic.n)} سؤال این مبحث`,
    doNext: `۳ سؤال تازه فقط از «${focusTopic.topic}» بدون نگاه به گزینه حل کنید.`,
  } : null;

  let lever: ExamDiagnostic['lever'] = null;
  if (careless && carelessPts > 0) {
    lever = { action: 'قبل از ثبت پاسخ آسان، یک‌بار واحد و صورت سؤال را چک کنید.', deltaPoints: Math.round(carelessPts * 10) / 10 };
  } else if (focusTopic && focusTopic.lost > 0) {
    lever = { action: `فقط مبحث «${focusTopic.topic}» را امروز ببندید.`, deltaPoints: Math.round(focusTopic.lost * 10) / 10 };
  }

  const counterfactual = (careless && carelessPts > 0)
    ? { ifFixed: ifCarelessFixed, total: opts.totalPoints, label: 'اگر بی‌دقتی‌های آسان نبود' }
    : (focusTopic && focusTopic.lost > 0
      ? { ifFixed: Math.min(opts.totalPoints, opts.score + focusTopic.lost), total: opts.totalPoints, label: `اگر «${focusTopic.topic}» درست بود` }
      : null);

  const currentPct = Math.round(Number(opts.percent) || 0);
  const currentSrc = normSource(opts.currentExamSource || 'personal');
  const currentAtRaw = opts.currentExamAt;
  const currentAt = currentAtRaw != null && currentAtRaw !== ''
    ? (typeof currentAtRaw === 'number' ? currentAtRaw : new Date(currentAtRaw).getTime())
    : Date.now();
  const currentAtSafe = Number.isFinite(currentAt) && currentAt > 0 ? currentAt : Date.now();

  const dated = (opts.history || []).map((e) => {
    const atRaw = e.completed_at || e.created_at || '';
    const at = atRaw ? new Date(atRaw).getTime() : 0;
    return {
      id: e.id,
      pct: Math.round(Number(e.score_percentage)),
      at: Number.isFinite(at) ? at : 0,
      source: normSource(e.source),
      title: String(e.exam_title || e.title || ''),
    };
  }).filter((e) => Number.isFinite(e.pct) && e.pct >= 0 && e.pct <= 100 && e.at > 0)
    .sort((a, b) => a.at - b.at || String(a.id).localeCompare(String(b.id)));

  const isCurrentRow = (e: { id?: number | string; source: string; at: number; pct: number }) => {
    if (opts.currentExamId != null && String(e.id) === String(opts.currentExamId) && e.source === currentSrc) return true;
    if (opts.currentExamId == null && e.source === currentSrc && e.pct === currentPct && Math.abs(e.at - currentAtSafe) < 20000) return true;
    return false;
  };
  const others = dated.filter((e) => !isCurrentRow(e));
  const latestRow = others.length ? others[others.length - 1] : null;
  const viewingIsLatest = !others.some((e) => e.at > currentAtSafe + 2000);

  const beforeCurrent = others.filter((e) => {
    if (e.at < currentAtSafe) return true;
    if (e.at > currentAtSafe) return false;
    return String(e.id || '') < String(opts.currentExamId || '');
  });
  const recentFive = others.slice(-5);
  const beforeFive = beforeCurrent.slice(-5);

  const compareSet = viewingIsLatest ? beforeFive : recentFive;
  const prevOne = viewingIsLatest
    ? (beforeCurrent.length ? beforeCurrent[beforeCurrent.length - 1].pct : null)
    : (latestRow ? latestRow.pct : null);
  const prevAvg = compareSet.length ? Math.round(compareSet.reduce((s, e) => s + e.pct, 0) / compareSet.length) : null;
  const deltaAvg = prevAvg != null ? currentPct - prevAvg : null;
  const vsPrev = prevOne != null ? currentPct - prevOne : null;
  const histMode: ExamDiagnostic['history']['mode'] = !others.length ? 'first' : (viewingIsLatest ? 'latest' : 'older');
  const oneLabel = histMode === 'older' ? 'آخرین آزمون شما' : 'آزمون قبلی شما';
  const avgLabel = histMode === 'older' ? 'میانگین ۵ آزمون اخیر' : 'میانگین تا ۵ آزمون قبل';

  let trend: ExamDiagnostic['history']['trend'] = 'first';
  let histNote: string | null = null;
  if (!others.length) {
    trend = 'first';
    histNote = 'آزمون تکمیل‌شدهٔ دیگری برای مقایسه نیست.';
  } else {
    if (deltaAvg != null && deltaAvg >= 8) trend = 'up';
    else if (deltaAvg != null && deltaAvg <= -8) trend = 'down';
    else trend = 'flat';
    const bits: string[] = [];
    if (histMode === 'latest') {
      if (prevOne != null && vsPrev != null) {
        if (vsPrev > 0) bits.push(`نسبت به آزمون قبلی (${fa(prevOne)}٪) ${fa(vsPrev)} واحد بهتر شدید.`);
        else if (vsPrev < 0) bits.push(`نسبت به آزمون قبلی (${fa(prevOne)}٪) ${fa(Math.abs(vsPrev))} واحد افت داشتید.`);
        else bits.push(`درصد این آزمون با آزمون قبلی یکی است (${fa(prevOne)}٪).`);
      }
      if (prevAvg != null && compareSet.length > 1 && deltaAvg != null) {
        if (deltaAvg > 0) bits.push(`میانگین ${fa(compareSet.length)} آزمون قبل ${fa(prevAvg)}٪ بود؛ ${fa(deltaAvg)} واحد بالاترید.`);
        else if (deltaAvg < 0) bits.push(`میانگین ${fa(compareSet.length)} آزمون قبل ${fa(prevAvg)}٪ بود؛ ${fa(Math.abs(deltaAvg))} واحد پایین‌ترید.`);
        else bits.push(`درصد شما با میانگین ${fa(compareSet.length)} آزمون قبل (${fa(prevAvg)}٪) یکی است.`);
      }
    } else {
      if (prevOne != null && vsPrev != null) {
        if (vsPrev < 0) bits.push(`از این آزمون تا آخرین آزمون (${fa(prevOne)}٪) ${fa(Math.abs(vsPrev))} واحد رشد داشته‌اید.`);
        else if (vsPrev > 0) bits.push(`آخرین آزمون شما (${fa(prevOne)}٪) از این آزمون ${fa(vsPrev)} واحد پایین‌تر است.`);
        else bits.push(`آخرین آزمون شما هم ${fa(prevOne)}٪ است.`);
      }
      if (prevAvg != null && compareSet.length > 0) {
        const d = currentPct - prevAvg;
        if (d < 0) bits.push(`میانگین اخیر شما ${fa(prevAvg)}٪ است؛ از این آزمون تا الان ${fa(Math.abs(d))} واحد بهتر شده‌اید.`);
        else if (d > 0) bits.push(`میانگین اخیر شما ${fa(prevAvg)}٪ است؛ این آزمون ${fa(d)} واحد بالاتر از میانگین الان بوده.`);
        else bits.push(`درصد این آزمون با میانگین اخیر (${fa(prevAvg)}٪) یکی است.`);
      }
    }
    histNote = bits.join(' ');
    if (histMode === 'latest' && vsPrev != null && Math.abs(vsPrev) >= 15) {
      push('hist', vsPrev > 0
        ? `نسبت به آزمون قبلی جهش داشته‌اید (${fa(prevOne || 0)}٪ → ${fa(currentPct)}٪).`
        : `نسبت به آزمون قبلی افت تند بوده (${fa(prevOne || 0)}٪ → ${fa(currentPct)}٪).`);
    }
  }

  let headline = 'عملکرد این آزمون یک الگو دارد.';
  if (unanswered.length === n) headline = 'پاسخی برای تحلیل مبحثی ثبت نشده.';
  else if (careless && (!conceptual || carelessPts >= (focusTopic?.lost || 0))) headline = 'بی‌دقتی بیشتر از ضعف مفهومی نمره را کم کرده.';
  else if (focusTopic && weakTopics.length === 1) headline = `ضعف متمرکز است: «${focusTopic.topic}».`;
  else if (fatigue) headline = 'افت پایانی آزمون بیشتر از ضعف کلی درس دیده می‌شود.';
  else if (formatGap) headline = 'نوع سؤال، نه کل درس، نمره را جابه‌جا کرده.';
  else if (opts.percent >= 85) headline = 'تسلط یکنواخت و بالاست.';
  else if (opts.percent < 45) headline = 'چند مبحث پایه هنوز جا نیفتاده.';

  const briefBits = [
    `از ${fa(n)} سؤال، ${fa(correct.length)} درست، ${fa(wrongs.length)} غلط و ${fa(unanswered.length)} بدون پاسخ ثبت شده است.`,
  ];
  if (focusTopic) briefBits.push(`بیشترین آسیب از مبحث «${focusTopic.topic}» آمده است.`);
  else if (careless) briefBits.push('الگوی غالب، بی‌دقتی در سؤال‌های آسان است نه ضعف کل درس.');
  if (fatigue) briefBits.push('کیفیت پاسخ در پایان آزمون افت کرده است.');
  const brief = briefBits.join(' ');

  const snapshot = {
    correct: correct.length,
    wrong: wrongs.length,
    blank: unanswered.length,
    percent: Math.round(Number(opts.percent) || 0),
    bands: [
      { label: 'آسان', ok: easy.filter((q) => q.isCorrect).length, total: easy.length },
      { label: 'متوسط', ok: mid.filter((q) => q.isCorrect).length, total: mid.length },
      { label: 'سخت', ok: hard.filter((q) => q.isCorrect).length, total: hard.length },
    ].filter((x) => x.total > 0),
    types: byType.map((t) => ({
      label: typeFa(t.type),
      ok: t.items.filter((q) => q.isCorrect).length,
      total: t.n,
    })),
  };

  const confidence: ExamDiagnostic['confidence'] = n >= 10 && insights.length >= 2 ? 'high' : n >= 6 ? 'medium' : 'low';

  const shouldCallAi = wrongs.length >= 2
    && unanswered.length < n
    && opts.percent < 96
    && insights.length > 0;

  const aiWrongs = wrongs.slice(0, 5).map((q) => ({
    n: q.index,
    tp: q.type,
    df: band(q.difficulty),
    tg: (q.concept_tags || [])[0] || '',
    ua: String(q.userAnswerText || '').slice(0, 40),
    ca: String(q.correctAnswerText || '').slice(0, 40),
    cm: String(q.common_mistake || '').slice(0, 50),
  }));

  return {
    headline,
    brief,
    confidence,
    strengths: strengths.slice(0, 3),
    focus,
    insights: insights.slice(0, 5),
    lever,
    counterfactual,
    snapshot,
    history: {
      prevAvg,
      prevOne: prevOne ?? null,
      count: others.length,
      delta: deltaAvg,
      trend,
      note: histNote,
      mode: histMode,
      oneLabel,
      avgLabel,
    },
    shouldCallAi,
    aiPayload: {
      pct: opts.percent,
      h: headline,
      mix: { w: wrongs.length, u: unanswered.length, c: correct.length },
      ins: insights.map((i) => i.id),
      foc: focusTopic?.topic || '',
      hist: prevAvg == null ? null : { avg: prevAvg, d: deltaAvg },
      w: aiWrongs,
    },
  };
}
