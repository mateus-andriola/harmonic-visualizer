export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const;
export const NOTE_NAMES_PT = ['DÓ', 'DÓ♯', 'RÉ', 'RÉ♯', 'MI', 'FÁ', 'FÁ♯', 'SOL', 'SOL♯', 'LÁ', 'LÁ♯', 'SI'] as const;

export const NOTE_COLORS = [
  '#5da9ff', // C - Blue
  '#7e9bff', // C#
  '#4fd1c5', // D
  '#ad8cff', // D#
  '#53d6a4', // E - Green
  '#f2ba5b', // F
  '#6bc8ff', // F#
  '#ff9b55', // G - Orange
  '#ff8ba7', // G#
  '#ffcc66', // A - Gold
  '#db88ff', // A#
  '#87dba1', // B
];

export const VOICE_PALETTE = ['#5da9ff', '#53d6a4', '#ff9b55', '#ffcc66', '#db88ff', '#ff8ba7'];

// Just Intonation ratios relative to the lowest selected note
export const JUST_SEMITONE_RATIOS: Record<number, [number, number]> = {
  0: [1, 1],
  1: [16, 15],
  2: [9, 8],
  3: [6, 5],
  4: [5, 4],
  5: [4, 3],
  6: [7, 5], // Septimal tritone (7:5) so diminished / tritone intervals form clean polygons (5:6:7)
  7: [3, 2],
  8: [8, 5],
  9: [5, 3],
  10: [7, 4], // Harmonic seventh (7:4) so Dominant 7th forms clean 4:5:6:7!
  11: [15, 8],
  12: [2, 1],
};

export const INTERVAL_LABELS_PT: Record<number, string> = {
  0: 'FUNDAMENTAL',
  1: '2ª MENOR (16:15)',
  2: '2ª MAIOR (9:8)',
  3: '3ª MENOR (6:5)',
  4: '3ª MAIOR (5:4)',
  5: '4ª JUSTA (4:3)',
  6: 'TRÍTONO (7:5)',
  7: '5ª JUSTA (3:2)',
  8: '6ª MENOR (8:5)',
  9: '6ª MAIOR (5:3)',
  10: '7ª MENOR (7:4)',
  11: '7ª MAIOR (15:8)',
  12: 'OITAVA (2:1)',
};

export const CHORDS: Record<
  string,
  { label: string; labelPt: string; intervals: number[]; ratios: number[] }
> = {
  major: { label: 'Major', labelPt: 'Acorde Maior', intervals: [0, 4, 7], ratios: [4, 5, 6] },
  minor: { label: 'Minor', labelPt: 'Acorde Menor', intervals: [0, 3, 7], ratios: [10, 12, 15] },
  power5: { label: 'Fifth (Power)', labelPt: 'Quinta Justa', intervals: [0, 7], ratios: [2, 3] },
  fourth: { label: 'Fourth (4:3)', labelPt: 'Quarta Justa', intervals: [0, 5], ratios: [3, 4] },
  major3: { label: 'Major Third (5:4)', labelPt: 'Terça Maior', intervals: [0, 4], ratios: [4, 5] },
  minor3: { label: 'Minor Third (6:5)', labelPt: 'Terça Menor', intervals: [0, 3], ratios: [5, 6] },
  octave: { label: 'Octave (2:1)', labelPt: 'Oitava Justa', intervals: [0, 12], ratios: [1, 2] },
  sus2: { label: 'Sus 2', labelPt: 'Acorde Sus 2', intervals: [0, 2, 7], ratios: [8, 9, 12] },
  sus4: { label: 'Sus 4', labelPt: 'Acorde Sus 4', intervals: [0, 5, 7], ratios: [6, 8, 9] },
  diminished: { label: 'Diminished', labelPt: 'Acorde Diminuto', intervals: [0, 3, 6], ratios: [5, 6, 7] },
  dom7: { label: 'Dominant 7', labelPt: 'Dominante 7', intervals: [0, 4, 7, 10], ratios: [4, 5, 6, 7] },
  maj7: { label: 'Major 7', labelPt: 'Maior 7M', intervals: [0, 4, 7, 11], ratios: [8, 10, 12, 15] },
};

export const midiToHz = (midi: number, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);

export const hzToNearestNote = (hz: number, a4 = 440) => {
  if (hz < 16) return null;
  const midi = Math.round(69 + 12 * Math.log2(hz / a4));
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return {
    midi,
    label: `${NOTE_NAMES[pc]}${oct}`,
    labelPt: `${NOTE_NAMES_PT[pc]} ${oct}`,
    exactHz: midiToHz(midi, a4),
  };
};

export const midiLabel = (midi: number) =>
  `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

export const gcd = (a: number, b: number): number => {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
};

export const lcm = (a: number, b: number): number => {
  if (!a || !b) return 1;
  return Math.abs(Math.round(a * b)) / gcd(a, b);
};

/**
 * Finds the cleanest small integer ratio p:q for any two frequencies (fA, fB)
 * using continued fractions / rational approximation with max denominator,
 * plus exact GCD when frequencies share an integer common factor.
 */
export function simplifyFrequencyPair(
  freqA: number,
  freqB: number,
  maxRatio = 16
): { ratioA: number; ratioB: number; multiplierHz: number; isExact: boolean } {
  const a = Math.max(1, freqA);
  const b = Math.max(1, freqB);

  // First check if rounded frequencies share a clean integer ratio within maxRatio
  const intGcd = gcd(Math.round(a * 10), Math.round(b * 10)) / 10;
  const exactA = Math.round(a / intGcd);
  const exactB = Math.round(b / intGcd);

  if (exactA <= maxRatio && exactB <= maxRatio && Math.abs(a / exactA - b / exactB) < 0.5) {
    return {
      ratioA: exactA,
      ratioB: exactB,
      multiplierHz: Number((a / exactA).toFixed(2)),
      isExact: true,
    };
  }

  // Otherwise find best rational approximation p/q <= maxRatio
  const target = a / b;
  let bestP = 1;
  let bestQ = 1;
  let bestErr = Infinity;

  for (let q = 1; q <= maxRatio; q++) {
    for (let p = 1; p <= maxRatio; p++) {
      const err = Math.abs(target - p / q);
      if (err < bestErr - 1e-4) {
        bestErr = err;
        bestP = p;
        bestQ = q;
      }
    }
  }

  const g = gcd(bestP, bestQ);
  const rA = bestP / g;
  const rB = bestQ / g;
  const mult = (a / rA + b / rB) / 2;

  return {
    ratioA: rA,
    ratioB: rB,
    multiplierHz: Number(mult.toFixed(1)),
    isExact: bestErr < 0.015,
  };
}

/**
 * Given a sorted array of semitone offsets (e.g. [0, 4, 7]),
 * checks if it matches a known chord preset or computes simplified whole-number
 * harmonic ratios using Just Intonation (e.g. [4, 5, 6] for Major triad,
 * [10, 12, 15] for Minor triad, [5, 6, 7] for Diminished, [4, 5, 6, 7] for Dom7).
 */
export function computeHarmonicRatios(semitones: number[]): {
  ratios: number[];
  fundamentalMultiplier: number;
  matchedChordKey: string | null;
} {
  if (semitones.length === 0) {
    return { ratios: [1], fundamentalMultiplier: 1, matchedChordKey: null };
  }

  const base = semitones[0];
  const rel = semitones.map((s) => s - base);

  // Check if relative intervals match any known CHORDS entry
  for (const [key, chord] of Object.entries(CHORDS)) {
    if (
      chord.intervals.length === rel.length &&
      chord.intervals.every((val, idx) => val === rel[idx])
    ) {
      return {
        ratios: chord.ratios,
        fundamentalMultiplier: chord.ratios[0] || 1,
        matchedChordKey: key,
      };
    }
  }

  // Convert each relative semitone to rational fraction p/q
  const fractions: [number, number][] = rel.map((st) => {
    const octaves = Math.floor(st / 12);
    const rem = ((st % 12) + 12) % 12;
    const [num, den] = JUST_SEMITONE_RATIOS[rem] || [1, 1];
    const mult = 2 ** Math.max(0, octaves);
    return [num * mult, den];
  });

  const commonDen = fractions.reduce((acc, [, den]) => lcm(acc, den), 1);
  const rawInts = fractions.map(([num, den]) => Math.round((num * commonDen) / den));
  const commonGcd = rawInts.reduce((acc, v) => gcd(acc, v), rawInts[0]);
  let ratios = rawInts.map((v) => Math.max(1, Math.round(v / commonGcd)));

  // If multiple notes produce huge numbers (> 24), scale down proportionally to keep polygons legible
  const maxVal = Math.max(...ratios);
  if (maxVal > 24) {
    const minVal = Math.min(...ratios);
    const scaleFactor = Math.max(2, Math.min(6, Math.round((20 * minVal) / maxVal)));
    ratios = ratios.map((r) => Math.max(1, Math.round((r / minVal) * scaleFactor)));
    const g2 = ratios.reduce((acc, v) => gcd(acc, v), ratios[0]);
    ratios = ratios.map((r) => Math.round(r / g2));
  }

  return {
    ratios,
    fundamentalMultiplier: ratios[0] || 1,
    matchedChordKey: null,
  };
}
