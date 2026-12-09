export type TimeRandomMode = 'around' | 'within';

export interface RandomizeTimeOptions {
  jitterMinutes?: number;
  mode?: TimeRandomMode;
  previousKey?: string;
  usedKeys?: Set<string>;
  rng?: () => number;
}

export interface RandomizedTimeResult {
  startStr: string;
  endStr: string;
  key: string;
}

export const parseTimeToMinutes = (hhmm: string): number | null => {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const parts = hhmm.trim().split(':');
  if (parts.length !== 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
};

export const formatMinutesToTime = (totalMinutes: number): string => {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const createSeededRng = (seedInput: string): (() => number) => {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedInput.length; i++) {
    h ^= seedInput.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const randomInt = (rng: () => number, min: number, max: number): number => {
  if (max <= min) return min;
  return Math.floor(rng() * (max - min + 1)) + min;
};

const generateCandidate = (
  startMin: number,
  endMin: number,
  jitterMinutes: number,
  mode: TimeRandomMode,
  rng: () => number
): { newStart: number; newEnd: number } => {
  const span = Math.max(10, endMin - startMin);
  const safeJitter = Math.max(1, Math.min(45, Math.round(jitterMinutes || 8)));

  if (mode === 'within' && span >= 14) {
    if (span <= 45) {
      // Contoh: 07:00 - 07:30 -> tetap di dalam 07:00..07:30 dengan durasi realistis (mis. 07:03-07:26)
      const maxStartOffset = Math.max(1, Math.min(safeJitter, Math.floor(span * 0.32)));
      const maxEndTrim = Math.max(1, Math.min(safeJitter, Math.floor(span * 0.28)));
      const minRealisticDur = Math.max(10, Math.floor(span * 0.55));

      const startOffset = randomInt(rng, 0, maxStartOffset);
      const endTrim = randomInt(rng, 0, maxEndTrim);
      let newStart = startMin + startOffset;
      let newEnd = endMin - endTrim;

      if (newEnd - newStart < minRealisticDur) {
        newEnd = Math.min(endMin, newStart + minRealisticDur);
        if (newEnd - newStart < minRealisticDur) {
          newStart = Math.max(startMin, newEnd - minRealisticDur);
        }
      }
      return { newStart, newEnd };
    }

    // Rentang lebar (mis. 07:00 - 09:00): durasi tetap proporsional (65% - 92% rentang) & bergeser di dalam rentang
    const minDur = Math.max(15, Math.floor(span * 0.65));
    const maxDur = Math.max(minDur, Math.floor(span * 0.92));
    const dur = randomInt(rng, minDur, maxDur);
    const maxStartOffset = Math.max(0, span - dur);
    const startOffset = randomInt(rng, 0, maxStartOffset);
    const newStart = startMin + startOffset;
    const newEnd = Math.min(endMin, newStart + dur);
    return { newStart, newEnd };
  }

  // Mode 'around' (default): bergeser alami sekitar jam dasar ± jitterMinutes & durasi ikut bervariasi wajar
  const minWorkdayStart = startMin < 360 ? 0 : 360; // tidak lebih pagi dari 06:00 kecuali jam dasar memang < 06:00
  const maxDurDelta = Math.min(8, Math.max(3, Math.round(span * 0.22)));
  const minDuration = Math.min(span, Math.max(10, Math.round(span * 0.7)));

  const startDelta = randomInt(rng, -safeJitter, safeJitter);
  const durDelta = randomInt(rng, -maxDurDelta, maxDurDelta);

  const newStart = Math.max(minWorkdayStart, Math.min(23 * 60 + 30, startMin + startDelta));
  const variedDuration = Math.max(minDuration, span + durDelta);
  const newEnd = Math.min(23 * 60 + 55, newStart + variedDuration);

  return { newStart, newEnd };
};

/**
 * Mengacak jam mulai & selesai agar logbook 1 bulan terlihat alami dikerjakan manusia:
 * - Tidak mengulang jam yang persis sama dua hari berturut-turut.
 * - Memprioritaskan kombinasi menit yang belum terpakai di bulan berjalan.
 * - Menghindari hasil yang terlalu kaku (sama persis dengan jam dasar) ketika toleransi >= 3 menit.
 */
export const randomizeTaskTimeWindow = (
  baseStart: string,
  baseEnd: string,
  options: RandomizeTimeOptions = {}
): RandomizedTimeResult => {
  const startMin = parseTimeToMinutes(baseStart);
  const endMin = parseTimeToMinutes(baseEnd);

  if (startMin === null || endMin === null || endMin <= startMin) {
    const key = `${baseStart}|${baseEnd}`;
    return { startStr: baseStart, endStr: baseEnd, key };
  }

  const jitterMinutes = options.jitterMinutes ?? 8;
  const mode: TimeRandomMode = options.mode || 'around';
  const rng = options.rng || Math.random;
  const baseKey = `${formatMinutesToTime(startMin)}|${formatMinutesToTime(endMin)}`;

  let bestCandidate: RandomizedTimeResult | null = null;

  for (let attempt = 0; attempt < 18; attempt++) {
    const { newStart, newEnd } = generateCandidate(startMin, endMin, jitterMinutes, mode, rng);
    const startStr = formatMinutesToTime(newStart);
    const endStr = formatMinutesToTime(newEnd);
    const key = `${startStr}|${endStr}`;
    const candidate = { startStr, endStr, key };

    if (!bestCandidate) {
      bestCandidate = candidate;
    }

    const isSameAsPrevDay = options.previousKey && key === options.previousKey;
    const isAlreadyUsedInMonth = options.usedKeys && options.usedKeys.has(key);
    const isExactBase = jitterMinutes >= 3 && key === baseKey;

    if (!isSameAsPrevDay && !isAlreadyUsedInMonth && !isExactBase) {
      bestCandidate = candidate;
      break;
    }

    // Jika variasi unik penuh, minimal pastikan tidak sama persis dengan hari sebelumnya
    if (!isSameAsPrevDay && (!bestCandidate || bestCandidate.key === options.previousKey)) {
      bestCandidate = candidate;
    }
  }

  const finalResult = bestCandidate || { startStr: baseStart, endStr: baseEnd, key: baseKey };
  if (options.usedKeys) {
    options.usedKeys.add(finalResult.key);
  }
  return finalResult;
};

/**
 * Menghasilkan contoh simulasi beberapa hari secara deterministik untuk pratinjau UI.
 */
export const previewRandomizedTimes = (
  baseStart: string,
  baseEnd: string,
  seedKey: string,
  jitterMinutes: number,
  mode: TimeRandomMode,
  count = 3
): RandomizedTimeResult[] => {
  const rng = createSeededRng(`${seedKey}|${baseStart}|${baseEnd}|${jitterMinutes}|${mode}`);
  const usedKeys = new Set<string>();
  const samples: RandomizedTimeResult[] = [];
  let previousKey: string | undefined;

  for (let i = 0; i < count; i++) {
    const res = randomizeTaskTimeWindow(baseStart, baseEnd, {
      jitterMinutes,
      mode,
      previousKey,
      usedKeys,
      rng,
    });
    samples.push(res);
    previousKey = res.key;
  }

  return samples;
};
