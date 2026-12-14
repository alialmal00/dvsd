export type RevealMode = 'immediate' | 'delay' | 'at' | 'manual';

export type RevealPolicy = {
  mode: RevealMode;
  delay_minutes?: number;
  at?: string;
};

export type ClassExamAdvanced = {
  shuffle_questions: boolean;
  shuffle_options: boolean;
  no_back: boolean;
  prevent_copy: boolean;
  window_start: string;
  window_end: string;
  max_attempts: number;
  negative_mark: number;
  score_reveal: RevealPolicy;
  key_reveal: RevealPolicy;
  solution_reveal: RevealPolicy;
  retake_grants: Record<string, number>;
};

export const defaultAdvanced = (): ClassExamAdvanced => ({
  shuffle_questions: false,
  shuffle_options: false,
  no_back: false,
  prevent_copy: false,
  window_start: '',
  window_end: '',
  max_attempts: 1,
  negative_mark: 0,
  score_reveal: { mode: 'immediate' },
  key_reveal: { mode: 'immediate' },
  solution_reveal: { mode: 'immediate' },
  retake_grants: {},
});

function asReveal(v: any, fallback: RevealMode = 'immediate'): RevealPolicy {
  const mode = ['immediate', 'delay', 'at', 'manual'].includes(v?.mode) ? v.mode : fallback;
  const out: RevealPolicy = { mode };
  if (mode === 'delay') out.delay_minutes = Math.max(0, Number(v?.delay_minutes) || 0);
  if (mode === 'at') out.at = String(v?.at || '');
  return out;
}

function asConfig(config: any) {
  if (typeof config === 'string') {
    try { return JSON.parse(config); } catch { return {}; }
  }
  return config && typeof config === 'object' ? config : {};
}

export function parseAdvanced(config: any): ClassExamAdvanced {
  const c = asConfig(config);
  return {
    shuffle_questions: c.shuffle_questions === true,
    shuffle_options: c.shuffle_options === true,
    no_back: c.no_back === true,
    prevent_copy: c.prevent_copy === true,
    window_start: c.window_start ? String(c.window_start) : '',
    window_end: c.window_end ? String(c.window_end) : '',
    max_attempts: Math.max(1, Math.min(20, Number(c.max_attempts) || 1)),
    negative_mark: Math.max(0, Math.min(1, Number(c.negative_mark) || 0)),
    score_reveal: asReveal(c.score_reveal),
    key_reveal: asReveal(c.key_reveal),
    solution_reveal: asReveal(c.solution_reveal),
    retake_grants: (() => {
      const out: Record<string, number> = {};
      Object.entries(c.retake_grants && typeof c.retake_grants === 'object' ? c.retake_grants : {}).forEach(([k, val]) => {
        const n = Number(val);
        if (Number.isFinite(n) && n > 0) out[String(k)] = Math.min(30, Math.floor(n));
      });
      return out;
    })(),
  };
}

export function mergeExamConfig(base: any, advanced: ClassExamAdvanced) {
  const prev = asConfig(base);
  return {
    ...prev,
    shuffle_questions: advanced.shuffle_questions,
    shuffle_options: advanced.shuffle_options,
    no_back: advanced.no_back,
    prevent_copy: advanced.prevent_copy,
    window_start: advanced.window_start || null,
    window_end: advanced.window_end || null,
    max_attempts: advanced.max_attempts,
    negative_mark: advanced.negative_mark,
    score_reveal: advanced.score_reveal,
    key_reveal: advanced.key_reveal,
    solution_reveal: advanced.solution_reveal,
    retake_grants: advanced.retake_grants || {},
    results_released_at: prev.results_released_at || null,
  };
}
