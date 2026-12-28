export interface NewsroomSessionMetricInput {
  id: string;
  updatedAt?: number;
  messages: Array<{
    role: 'user' | 'model';
    text: string;
    error?: string;
    sources?: Array<{ url?: string; tier?: string }>;
  }>;
}

export interface NewsroomKpiSummary {
  totalSessions: number;
  completedArticles: number;
  errorCount: number;
  sourcedArticles: number;
  sourcedRatePercent: number;
  totalSourcesCited: number;
  totalWordsProduced: number;
  averageWordsPerArticle: number;
}

function countArabicAndLatinWords(raw: string): number {
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`|~[\]()]/g, ' ')
    .trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

/** Aggregates newsroom productivity and grounding KPIs purely from local sessions. */
export function computeNewsroomKpis(
  sessions: NewsroomSessionMetricInput[],
): NewsroomKpiSummary {
  let completedArticles = 0;
  let errorCount = 0;
  let sourcedArticles = 0;
  let totalSourcesCited = 0;
  let totalWordsProduced = 0;

  for (const session of sessions) {
    for (const msg of session.messages) {
      if (msg.role !== 'model') continue;
      if (msg.error) {
        errorCount += 1;
        continue;
      }
      const trimmed = msg.text.trim();
      if (!trimmed) continue;
      completedArticles += 1;
      totalWordsProduced += countArabicAndLatinWords(trimmed);
      const validSources = Array.isArray(msg.sources)
        ? msg.sources.filter((s) => Boolean(s?.url))
        : [];
      if (validSources.length > 0) {
        sourcedArticles += 1;
        totalSourcesCited += validSources.length;
      }
    }
  }

  const sourcedRatePercent =
    completedArticles > 0
      ? Math.round((sourcedArticles / completedArticles) * 100)
      : 0;
  const averageWordsPerArticle =
    completedArticles > 0
      ? Math.round(totalWordsProduced / completedArticles)
      : 0;

  return {
    totalSessions: sessions.length,
    completedArticles,
    errorCount,
    sourcedArticles,
    sourcedRatePercent,
    totalSourcesCited,
    totalWordsProduced,
    averageWordsPerArticle,
  };
}
