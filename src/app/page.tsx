import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  CircleDot,
  Hexagon,
  Link2,
  Pause,
  Piano,
  Play,
  RotateCcw,
  Share2,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import {
  CHORDS,
  computeHarmonicRatios,
  gcd,
  hzToNearestNote,
  INTERVAL_LABELS_PT,
  midiLabel,
  midiToHz,
  NOTE_NAMES,
  NOTE_NAMES_PT,
  simplifyFrequencyPair,
  VOICE_PALETTE,
} from '@/core/music/theory';

type SceneMode = 'pulse' | 'polyrhythm' | 'keyboard' | 'polygons';

const VALID_SCENES: SceneMode[] = ['pulse', 'polyrhythm', 'keyboard', 'polygons'];

// White and black keys layout for 1 octave + C (13 semitones: 0..12)
const WHITE_SEMITONES = [0, 2, 4, 5, 7, 9, 11, 12];
const BLACK_KEYS: { semitone: number; leftPercent: number }[] = [
  { semitone: 1, leftPercent: 12.5 },
  { semitone: 3, leftPercent: 25.0 },
  { semitone: 6, leftPercent: 50.0 },
  { semitone: 8, leftPercent: 62.5 },
  { semitone: 10, leftPercent: 75.0 },
];

export default function Home() {
  const [urlHydrated, setUrlHydrated] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);

  const [scene, setScene] = useState<SceneMode>('pulse');
  const [playing, setPlaying] = useState(true);
  const [audioOn, setAudioOn] = useState(false);
  const [volume, setVolume] = useState(0.28);
  const [speed, setSpeed] = useState(1);

  // Scene 1: Pulse / Frequency (1 Hz to 1000 Hz logarithmic slider)
  const [pulseHz, setPulseHz] = useState<number>(440);

  // Scene 2: Polyrhythm 2D (Frequencies + lockable Ratio mode)
  const [polyHzA, setPolyHzA] = useState<number>(200);
  const [polyHzB, setPolyHzB] = useState<number>(300);
  const [polyCustomRatioA, setPolyCustomRatioA] = useState<number>(2);
  const [polyCustomRatioB, setPolyCustomRatioB] = useState<number>(3);
  const [polyBaseMult, setPolyBaseMult] = useState<number>(100);
  const [polyLockRatio, setPolyLockRatio] = useState<boolean>(true);

  // Scene 3 & 4: Root note, octave, chord preset, keyboard intervals, and editable Beats Per Cycle
  const [root, setRoot] = useState<number>(0); // 0 = C (Dó)
  const [octave, setOctave] = useState<number>(4);
  const [chordKey, setChordKey] = useState<string>('major');
  const [activeOffsets, setActiveOffsets] = useState<number[]>([0, 4, 7]);
  const [customBeats, setCustomBeats] = useState<number[] | null>(null);
  const [customCycleHz, setCustomCycleHz] = useState<number | null>(null);
  const [polygonBeatSound, setPolygonBeatSound] = useState<boolean>(true);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animClockRef = useRef<{ lastNow: number | null; elapsed: number }>({
    lastNow: null,
    elapsed: 0,
  });

  // Web Audio refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const oscNodesRef = useRef<OscillatorNode[]>([]);
  const pulseTimerRef = useRef<number | null>(null);
  const lastPolygonBeatsRef = useRef<number[]>([]);

  // ---------------------------------------------------------------------------
  // 1. HYDRATE STATE FROM URL SEARCH PARAMS ON MOUNT
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);

    const sParam = params.get('scene') as SceneMode | null;
    if (sParam && VALID_SCENES.includes(sParam)) {
      setScene(sParam);
    }

    const explainParam = params.get('explain');
    if (explainParam === '1') {
      setShowExplanation(true);
    }

    const hzParam = Number(params.get('hz'));
    if (!Number.isNaN(hzParam) && hzParam >= 1 && hzParam <= 1000) {
      setPulseHz(hzParam);
    }

    const fAParam = Number(params.get('fa'));
    const fBParam = Number(params.get('fb'));
    const rAParam = Number(params.get('ra'));
    const rBParam = Number(params.get('rb'));
    const multParam = Number(params.get('mult'));
    const lockParam = params.get('lock');

    if (lockParam === '0' || lockParam === '1') {
      setPolyLockRatio(lockParam === '1');
    }

    if (
      !Number.isNaN(rAParam) &&
      rAParam >= 1 &&
      rAParam <= 24 &&
      !Number.isNaN(rBParam) &&
      rBParam >= 1 &&
      rBParam <= 24
    ) {
      const g = gcd(rAParam, rBParam || 1);
      const cleanA = Math.round(rAParam / g);
      const cleanB = Math.round(rBParam / g);
      const m = !Number.isNaN(multParam) && multParam >= 5 && multParam <= 500 ? multParam : 100;
      setPolyCustomRatioA(cleanA);
      setPolyCustomRatioB(cleanB);
      setPolyBaseMult(m);
      setPolyHzA(Math.round(cleanA * m));
      setPolyHzB(Math.round(cleanB * m));
    } else if (!Number.isNaN(fAParam) && fAParam >= 10 && !Number.isNaN(fBParam) && fBParam >= 10) {
      setPolyHzA(fAParam);
      setPolyHzB(fBParam);
      const simp = simplifyFrequencyPair(fAParam, fBParam);
      setPolyCustomRatioA(simp.ratioA);
      setPolyCustomRatioB(simp.ratioB);
      setPolyBaseMult(Math.round(simp.multiplierHz));
    }

    const rootParam = Number(params.get('root'));
    if (!Number.isNaN(rootParam) && rootParam >= 0 && rootParam <= 11 && params.has('root')) {
      setRoot(rootParam);
    }

    const octParam = Number(params.get('oct'));
    if (!Number.isNaN(octParam) && octParam >= 2 && octParam <= 6) {
      setOctave(octParam);
    }

    const notesParam = params.get('notes');
    const chordParam = params.get('chord');
    let loadedOffsets: number[] = [0, 4, 7];

    if (notesParam) {
      const parsedOffsets = notesParam
        .split(',')
        .map((x) => Number(x.trim()))
        .filter((x) => !Number.isNaN(x) && x >= 0 && x <= 12);
      const uniqueSorted = Array.from(new Set(parsedOffsets)).sort((a, b) => a - b);
      if (uniqueSorted.length > 0) {
        loadedOffsets = uniqueSorted;
        setActiveOffsets(uniqueSorted);
        const { matchedChordKey } = computeHarmonicRatios(uniqueSorted);
        setChordKey(matchedChordKey || 'custom');
      }
    } else if (chordParam && CHORDS[chordParam]) {
      loadedOffsets = CHORDS[chordParam].intervals;
      setChordKey(chordParam);
      setActiveOffsets(loadedOffsets);
    }

    const beatsParam = params.get('beats');
    if (beatsParam) {
      const parsedBeats = beatsParam
        .split(',')
        .map((x) => Math.round(Number(x.trim())))
        .filter((x) => !Number.isNaN(x) && x >= 1 && x <= 32);
      if (parsedBeats.length === loadedOffsets.length) {
        setCustomBeats(parsedBeats);
      }
    }

    const cycleHzParam = Number(params.get('cycleHz'));
    if (!Number.isNaN(cycleHzParam) && cycleHzParam >= 1 && cycleHzParam <= 500) {
      setCustomCycleHz(cycleHzParam);
    }

    const spdParam = Number(params.get('speed'));
    if (!Number.isNaN(spdParam) && spdParam >= 0.2 && spdParam <= 2.5) {
      setSpeed(spdParam);
    }

    const clicksParam = params.get('clicks');
    if (clicksParam === '0' || clicksParam === '1') {
      setPolygonBeatSound(clicksParam === '1');
    }

    setUrlHydrated(true);
  }, []);

  // ---------------------------------------------------------------------------
  // 2. HARMONIC RATIO, BEATS PER CYCLE & FREQUENCY CALCULATIONS
  // ---------------------------------------------------------------------------

  const baseMidi = 12 * (octave + 1) + root;

  const {
    ratios: autoHarmonicRatios,
    fundamentalMultiplier: autoFundamentalMultiplier,
    matchedChordKey,
  } = useMemo(() => computeHarmonicRatios(activeOffsets), [activeOffsets]);

  // Effective beats per fundamental cycle (uses user-edited customBeats if active, otherwise autoHarmonicRatios)
  const effectiveRatios = useMemo(() => {
    if (customBeats && customBeats.length === activeOffsets.length) {
      return customBeats;
    }
    return autoHarmonicRatios;
  }, [customBeats, activeOffsets.length, autoHarmonicRatios]);

  const firstOffset = activeOffsets[0] ?? 0;
  const firstNoteMidi = baseMidi + firstOffset;
  const firstNoteHz = useMemo(() => midiToHz(firstNoteMidi), [firstNoteMidi]);

  const autoCycleHz = useMemo(
    () => firstNoteHz / Math.max(1, effectiveRatios[0] || autoFundamentalMultiplier),
    [firstNoteHz, effectiveRatios, autoFundamentalMultiplier]
  );

  // Effective fundamental cycle frequency (in Hz / cycles per second)
  const fundamentalCycleHz = useMemo(
    () => (customCycleHz !== null ? customCycleHz : autoCycleHz),
    [customCycleHz, autoCycleHz]
  );

  // Update a single voice's beats-per-cycle
  const handleUpdateVoiceBeat = (voiceIdx: number, newBeatCount: number) => {
    const clamped = Math.max(1, Math.min(24, Math.round(newBeatCount)));
    const next = [...effectiveRatios];
    next[voiceIdx] = clamped;
    setCustomBeats(next);
  };

  const handleResetCustomBeats = () => {
    setCustomBeats(null);
    setCustomCycleHz(null);
  };

  // Select a chord preset and sync active keyboard intervals
  const handleSelectChord = (key: string) => {
    setChordKey(key);
    setCustomBeats(null);
    if (CHORDS[key]) {
      setActiveOffsets(CHORDS[key].intervals);
    }
  };

  // Toggle a key on the interactive keyboard (Scene 3 & 4)
  const toggleSemitoneOffset = (semitone: number) => {
    setCustomBeats(null);
    setActiveOffsets((prev) => {
      const exists = prev.includes(semitone);
      let next: number[];
      if (exists) {
        if (prev.length <= 1) return prev;
        next = prev.filter((s) => s !== semitone).sort((a, b) => a - b);
      } else {
        next = [...prev, semitone].sort((a, b) => a - b);
      }
      const { matchedChordKey: matched } = computeHarmonicRatios(next);
      setChordKey(matched || 'custom');
      return next;
    });
  };

  const activeNotes = useMemo(() => {
    return activeOffsets.map((offset, idx) => {
      const midi = baseMidi + offset;
      const pc = (((root + offset) % 12) + 12) % 12;
      const relSemitone = offset - firstOffset;
      const ratioVal = effectiveRatios[idx] || 1;
      const exactRatioHz = fundamentalCycleHz * ratioVal;

      return {
        offset,
        midi,
        pc,
        label: midiLabel(midi),
        namePt: NOTE_NAMES_PT[pc],
        intervalLabel: INTERVAL_LABELS_PT[relSemitone] || `+${relSemitone} ST`,
        hz: exactRatioHz,
        equalHz: midiToHz(midi),
        ratio: ratioVal,
        color: VOICE_PALETTE[idx % VOICE_PALETTE.length],
        axis: idx === 0 ? 'X' : idx === 1 ? 'Y' : idx === 2 ? 'Z' : `W${idx + 1}`,
      };
    });
  }, [activeOffsets, baseMidi, root, firstOffset, effectiveRatios, fundamentalCycleHz]);

  const activeChordTitlePt = useMemo(() => {
    if (customBeats) {
      return `Proporção Personalizada (${effectiveRatios.join(':')})`;
    }
    if (matchedChordKey && CHORDS[matchedChordKey]) {
      return CHORDS[matchedChordKey].labelPt;
    }
    if (chordKey !== 'custom' && CHORDS[chordKey]) {
      return CHORDS[chordKey].labelPt;
    }
    return `Harmonia (${effectiveRatios.join(':')})`;
  }, [customBeats, matchedChordKey, chordKey, effectiveRatios]);

  // Scene 2: Polyrhythm 2D Ratio & Multiplier
  const polyAnalysis = useMemo(() => {
    if (polyLockRatio) {
      const g = gcd(polyCustomRatioA, polyCustomRatioB);
      const rA = Math.max(1, Math.round(polyCustomRatioA / g));
      const rB = Math.max(1, Math.round(polyCustomRatioB / g));
      return {
        ratioA: rA,
        ratioB: rB,
        multiplierHz: polyBaseMult,
        freqA: Math.round(rA * polyBaseMult),
        freqB: Math.round(rB * polyBaseMult),
        isExact: true,
      };
    }
    const simp = simplifyFrequencyPair(polyHzA, polyHzB, 16);
    return {
      ratioA: simp.ratioA,
      ratioB: simp.ratioB,
      multiplierHz: simp.multiplierHz,
      freqA: polyHzA,
      freqB: polyHzB,
      isExact: simp.isExact,
    };
  }, [polyLockRatio, polyCustomRatioA, polyCustomRatioB, polyBaseMult, polyHzA, polyHzB]);

  const updatePolyRatio = (newA: number, newB: number, newMult = polyBaseMult) => {
    const clampedA = Math.max(1, Math.min(16, Math.round(newA)));
    const clampedB = Math.max(1, Math.min(16, Math.round(newB)));
    const g = gcd(clampedA, clampedB);
    const rA = Math.round(clampedA / g);
    const rB = Math.round(clampedB / g);
    const m = Math.max(10, Math.min(400, Math.round(newMult)));
    setPolyCustomRatioA(rA);
    setPolyCustomRatioB(rB);
    setPolyBaseMult(m);
    setPolyHzA(rA * m);
    setPolyHzB(rB * m);
  };

  const updatePolyFreeHz = (nextA: number, nextB: number) => {
    const a = Math.max(20, Math.min(1600, nextA));
    const b = Math.max(20, Math.min(1600, nextB));
    setPolyHzA(a);
    setPolyHzB(b);
    const simp = simplifyFrequencyPair(a, b, 16);
    setPolyCustomRatioA(simp.ratioA);
    setPolyCustomRatioB(simp.ratioB);
    setPolyBaseMult(Math.max(10, Math.round(simp.multiplierHz)));
  };

  // ---------------------------------------------------------------------------
  // 3. WRITE STATE TO URL SEARCH PARAMS WHENEVER USER INTERACTS
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (!urlHydrated || typeof window === 'undefined') return;

    const params = new URLSearchParams();
    params.set('scene', scene);
    params.set('hz', String(pulseHz));
    params.set('fa', String(polyHzA));
    params.set('fb', String(polyHzB));
    params.set('ra', String(polyCustomRatioA));
    params.set('rb', String(polyCustomRatioB));
    params.set('mult', String(polyBaseMult));
    params.set('lock', polyLockRatio ? '1' : '0');
    params.set('root', String(root));
    params.set('oct', String(octave));
    params.set('chord', chordKey);
    params.set('notes', activeOffsets.join(','));
    if (customBeats && customBeats.length === activeOffsets.length) {
      params.set('beats', customBeats.join(','));
    }
    if (customCycleHz !== null) {
      params.set('cycleHz', String(customCycleHz));
    }
    params.set('speed', String(speed));
    params.set('clicks', polygonBeatSound ? '1' : '0');
    if (showExplanation) {
      params.set('explain', '1');
    }

    const newUrl = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, '', newUrl);
  }, [
    urlHydrated,
    scene,
    pulseHz,
    polyHzA,
    polyHzB,
    polyCustomRatioA,
    polyCustomRatioB,
    polyBaseMult,
    polyLockRatio,
    root,
    octave,
    chordKey,
    activeOffsets,
    customBeats,
    customCycleHz,
    speed,
    polygonBeatSound,
    showExplanation,
  ]);

  const handleCopyShareUrl = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    } catch {}
  };

  // Logarithmic slider helpers for Scene 1 (1 Hz .. 1000 Hz)
  const hzToLogSlider = (hz: number) => {
    const clamped = Math.max(1, Math.min(1000, hz));
    return (Math.log10(clamped) / 3) * 1000;
  };
  const logSliderToHz = (val: number) => {
    const norm = Math.max(0, Math.min(1, val / 1000));
    const raw = 10 ** (norm * 3);
    return raw < 20 ? Number(raw.toFixed(1)) : Math.round(raw);
  };

  // Trigger a short percussive click/pluck in Web Audio
  const triggerClick = useCallback(
    (freq = 800, gainLevel = 0.25) => {
      const ctx = audioCtxRef.current;
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.35), now + 0.045);
      g.gain.setValueAtTime(gainLevel * volume, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    },
    [volume]
  );

  // Stop all active oscillators and rhythm timers
  const stopAllAudio = useCallback(() => {
    if (pulseTimerRef.current) {
      window.clearInterval(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    oscNodesRef.current.forEach((o) => {
      try {
        o.stop();
        o.disconnect();
      } catch {}
    });
    oscNodesRef.current = [];
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      masterGainRef.current = null;
      ctx.close().catch(() => {});
    }
    setAudioOn(false);
  }, []);

  // Synchronize live Web Audio synthesis with current scene & frequencies
  useEffect(() => {
    if (!audioOn) return;

    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;

    if (!audioCtxRef.current) {
      const ctx = new AC();
      const master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.destination);
      audioCtxRef.current = ctx;
      masterGainRef.current = master;
    }

    const ctx = audioCtxRef.current;
    const master = masterGainRef.current;
    if (!ctx || !master) return;
    ctx.resume();

    if (pulseTimerRef.current) {
      window.clearInterval(pulseTimerRef.current);
      pulseTimerRef.current = null;
    }
    oscNodesRef.current.forEach((o) => {
      try {
        o.stop();
        o.disconnect();
      } catch {}
    });
    oscNodesRef.current = [];

    const now = ctx.currentTime;

    if (scene === 'pulse') {
      if (pulseHz < 20) {
        const intervalMs = Math.max(50, 1000 / Math.max(0.5, pulseHz));
        triggerClick(220, 0.5);
        pulseTimerRef.current = window.setInterval(() => {
          triggerClick(220, 0.5);
        }, intervalMs);
      } else {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(pulseHz, now);
        osc.connect(master);
        osc.start();
        oscNodesRef.current = [osc];
      }
    } else if (scene === 'polyrhythm') {
      const freqs = [polyAnalysis.freqA, polyAnalysis.freqB];
      master.gain.setTargetAtTime(volume / Math.sqrt(2), now, 0.02);
      oscNodesRef.current = freqs.map((f) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now);
        osc.connect(master);
        osc.start();
        return osc;
      });
    } else {
      const count = Math.max(1, activeNotes.length);
      master.gain.setTargetAtTime(volume / Math.sqrt(count), now, 0.02);
      oscNodesRef.current = activeNotes.map((n) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.hz, now);
        osc.connect(master);
        osc.start();
        return osc;
      });
    }
  }, [
    audioOn,
    scene,
    pulseHz < 20,
    polyAnalysis.freqA,
    polyAnalysis.freqB,
    activeNotes,
    triggerClick,
    volume,
  ]);

  // Smoothly update oscillator frequency in real-time when dragging the Scene 1 slider (>= 20 Hz)
  useEffect(() => {
    if (!audioOn || scene !== 'pulse') return;
    const ctx = audioCtxRef.current;
    if (!ctx) return;

    if (pulseHz >= 20 && oscNodesRef.current[0]) {
      oscNodesRef.current[0].frequency.setTargetAtTime(pulseHz, ctx.currentTime, 0.015);
    } else if (pulseHz < 20) {
      if (pulseTimerRef.current) window.clearInterval(pulseTimerRef.current);
      const intervalMs = Math.max(50, 1000 / Math.max(0.5, pulseHz));
      pulseTimerRef.current = window.setInterval(() => {
        triggerClick(220, 0.5);
      }, intervalMs);
    }
  }, [pulseHz, audioOn, scene, triggerClick]);

  // Smoothly update volume
  useEffect(() => {
    if (masterGainRef.current && audioCtxRef.current) {
      const divisor =
        scene === 'pulse'
          ? 1
          : scene === 'polyrhythm'
          ? Math.sqrt(2)
          : Math.sqrt(Math.max(1, activeNotes.length));
      masterGainRef.current.gain.setTargetAtTime(
        volume / divisor,
        audioCtxRef.current.currentTime,
        0.02
      );
    }
  }, [volume, scene, activeNotes.length]);

  useEffect(() => () => stopAllAudio(), [stopAllAudio]);

  // ---------------------------------------------------------------------------
  // 4. CANVAS RENDERING LOOP FOR ALL 4 MODULES
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;

    const draw = (now: number) => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Subtle architectural grid background
      ctx.strokeStyle = 'rgba(200, 180, 130, 0.055)';
      ctx.lineWidth = 1;
      const gridSize = 56;
      for (let x = (w % gridSize) / 2; x < w; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = (h % gridSize) / 2; y < h; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      if (playing) {
        if (animClockRef.current.lastNow !== null) {
          const dt = Math.max(0, Math.min(0.1, (now - animClockRef.current.lastNow) / 1000));
          animClockRef.current.elapsed += dt * speed;
        }
        animClockRef.current.lastNow = now;
      } else {
        animClockRef.current.lastNow = null;
      }

      const elapsedSec = Math.max(0, animClockRef.current.elapsed);

      // =========================================================================
      // SCENE 1: PULSO & FREQUÊNCIA
      // =========================================================================
      if (scene === 'pulse') {
        const padX = Math.max(36, w * 0.1);
        const waveW = w - padX * 2;
        const midY = h * 0.45;
        const baseBottom = h * 0.72;
        const amp = h * 0.14;

        const visualCycles =
          pulseHz <= 20 ? pulseHz : 20 + Math.log10(pulseHz / 20) * 32;
        const phaseShift = elapsedSec * (pulseHz <= 20 ? pulseHz * Math.PI * 2 : 18);

        const grad = ctx.createLinearGradient(0, midY - amp, 0, baseBottom);
        grad.addColorStop(0, 'rgba(246, 203, 114, 0.92)');
        grad.addColorStop(0.55, 'rgba(218, 173, 86, 0.65)');
        grad.addColorStop(1, 'rgba(160, 122, 48, 0.08)');

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(padX, baseBottom);

        const steps = Math.max(300, Math.floor(waveW));
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = padX + u * waveW;
          const angle = u * visualCycles * Math.PI * 2 - phaseShift;
          const rawSin = Math.sin(angle);
          const shaped =
            pulseHz < 20 ? Math.sign(rawSin) * Math.abs(rawSin) ** 0.75 : rawSin;
          const y = midY - shaped * amp;
          ctx.lineTo(x, y);
        }

        ctx.lineTo(padX + waveW, baseBottom);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.shadowColor = 'rgba(245, 196, 105, 0.35)';
        ctx.shadowBlur = 22;
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = padX + u * waveW;
          const angle = u * visualCycles * Math.PI * 2 - phaseShift;
          const rawSin = Math.sin(angle);
          const shaped =
            pulseHz < 20 ? Math.sign(rawSin) * Math.abs(rawSin) ** 0.75 : rawSin;
          const y = midY - shaped * amp;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.strokeStyle = '#ffe29e';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(padX + waveW, midY - amp - 18);
        ctx.lineTo(padX + waveW, baseBottom + 14);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.restore();

        const nearest = hzToNearestNote(pulseHz);
        ctx.fillStyle = '#9aa7ba';
        ctx.font = '11px "DM Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(
          pulseHz < 20
            ? `ZONA DE RITMO · ${pulseHz} BATIDAS INDIVIDUAIS POR SEGUNDO (${Math.round(pulseHz * 60)} BPM)`
            : `ZONA DE NOTA MUSICAL · ${nearest ? `NOTA MAIS PRÓXIMA: ${nearest.labelPt} (${nearest.label})` : ''}`,
          w / 2,
          h - 18
        );
      }

      // =========================================================================
      // SCENE 2: POLIRRITMIA 2D (Lissajous curve)
      // =========================================================================
      else if (scene === 'polyrhythm') {
        const cx = w / 2;
        const cy = h / 2;
        const radius = Math.min(w, h) * 0.34;

        ctx.beginPath();
        ctx.arc(cx, cy, radius * 1.05, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const a = polyAnalysis.ratioA;
        const b = polyAnalysis.ratioB;
        const phase = elapsedSec * 0.85;
        const totalSteps = Math.min(2400, Math.max(800, a * b * 140));

        const strokeGrad = ctx.createLinearGradient(
          cx - radius,
          cy - radius,
          cx + radius,
          cy + radius
        );
        strokeGrad.addColorStop(0, '#6bb6ff');
        strokeGrad.addColorStop(0.5, '#f2e8d5');
        strokeGrad.addColorStop(1, '#ff9b55');

        ctx.save();
        ctx.beginPath();
        for (let i = 0; i <= totalSteps; i++) {
          const t = (i / totalSteps) * Math.PI * 2;
          const x = cx + Math.sin(b * t + phase) * radius;
          const y = cy + Math.sin(a * t) * radius;
          i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.strokeStyle = strokeGrad;
        ctx.lineWidth = 3.2;
        ctx.shadowColor = 'rgba(93, 169, 255, 0.55)';
        ctx.shadowBlur = 18;
        ctx.stroke();
        ctx.restore();

        for (let k = 0; k < 3; k++) {
          const tk = elapsedSec * 1.1 + (k * Math.PI * 2) / 3;
          const px = cx + Math.sin(b * tk + phase) * radius;
          const py = cy + Math.sin(a * tk) * radius;
          ctx.save();
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = '#ffffff';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(px, py, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Left label: Vertical frequency (Blue)
        ctx.save();
        ctx.font = '800 19px Manrope, sans-serif';
        ctx.fillStyle = '#68b5ff';
        ctx.shadowColor = 'rgba(104, 181, 255, 0.5)';
        ctx.shadowBlur = 12;
        ctx.textAlign = 'center';
        const leftX = Math.max(80, cx - radius - 86);
        ctx.fillText(`${polyAnalysis.freqA} Hz`, leftX, cy - 10);
        ctx.font = '700 18px Manrope, sans-serif';
        ctx.fillText('↕', leftX, cy + 14);
        ctx.font = '700 12px "DM Mono", monospace';
        ctx.fillStyle = '#a3cdfd';
        ctx.shadowBlur = 0;
        ctx.fillText(`${a} × ${polyAnalysis.multiplierHz} Hz`, leftX, cy + 36);

        // Right label: Horizontal frequency (Orange)
        const rightX = Math.min(w - 80, cx + radius + 86);
        ctx.font = '800 19px Manrope, sans-serif';
        ctx.fillStyle = '#ff9b55';
        ctx.shadowColor = 'rgba(255, 155, 85, 0.5)';
        ctx.shadowBlur = 12;
        ctx.fillText(`${polyAnalysis.freqB} Hz`, rightX, cy - 10);
        ctx.font = '700 18px Manrope, sans-serif';
        ctx.fillText('↔', rightX, cy + 14);
        ctx.font = '700 12px "DM Mono", monospace';
        ctx.fillStyle = '#ffc299';
        ctx.shadowBlur = 0;
        ctx.fillText(`${b} × ${polyAnalysis.multiplierHz} Hz`, rightX, cy + 36);
        ctx.restore();
      }

      // =========================================================================
      // SCENE 3: ACORDE & TECLADO (3D Multi-Frequency Lissajous)
      // =========================================================================
      else if (scene === 'keyboard') {
        const cx = w / 2;
        const cy = h / 2;
        const radius = Math.min(w, h) * 0.37;

        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const r0 = activeNotes[0]?.ratio || 4;
        const r1 = activeNotes[1]?.ratio || r0;
        const r2 = activeNotes[2]?.ratio || r1;

        const rotY = elapsedSec * 0.45;
        const rotX = 0.42 + Math.sin(elapsedSec * 0.25) * 0.15;
        const steps = 2000;

        const grad = ctx.createLinearGradient(
          cx - radius,
          cy - radius,
          cx + radius,
          cy + radius
        );
        activeNotes.forEach((n, idx) => {
          const stop = activeNotes.length === 1 ? 0.5 : idx / (activeNotes.length - 1);
          grad.addColorStop(stop, n.color);
        });

        ctx.save();
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const t = (i / steps) * Math.PI * 2;
          let x3 = Math.sin(r0 * t);
          let y3 = Math.sin(r1 * t + Math.PI / 4);
          let z3 = activeNotes.length >= 3 ? Math.sin(r2 * t + Math.PI / 2) : Math.cos(r0 * t);

          if (activeNotes.length >= 4) {
            const r3 = activeNotes[3].ratio;
            x3 = 0.82 * x3 + 0.18 * Math.cos(r3 * t);
            y3 = 0.82 * y3 + 0.18 * Math.sin(r3 * t);
          }

          const cosY = Math.cos(rotY);
          const sinY = Math.sin(rotY);
          const xRot = x3 * cosY - z3 * sinY;
          const zRot = x3 * sinY + z3 * cosY;

          const cosX = Math.cos(rotX);
          const sinX = Math.sin(rotX);
          const yRot = y3 * cosX - zRot * sinX;

          const sx = cx + xRot * radius;
          const sy = cy + yRot * radius * 0.92;
          i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = 3;
        ctx.shadowColor = activeNotes[0]?.color || '#5da9ff';
        ctx.shadowBlur = 16;
        ctx.stroke();
        ctx.restore();

        activeNotes.slice(0, 4).forEach((n, idx) => {
          const tk = elapsedSec * 0.55 + (idx * Math.PI) / 2;
          const x3 = Math.sin(r0 * tk);
          const y3 = Math.sin(r1 * tk + Math.PI / 4);
          const z3 = activeNotes.length >= 3 ? Math.sin(r2 * tk + Math.PI / 2) : Math.cos(r0 * tk);

          const cosY = Math.cos(rotY);
          const sinY = Math.sin(rotY);
          const xRot = x3 * cosY - z3 * sinY;
          const zRot = x3 * sinY + z3 * cosY;

          const cosX = Math.cos(rotX);
          const sinX = Math.sin(rotX);
          const yRot = y3 * cosX - zRot * sinX;

          const sx = cx + xRot * radius;
          const sy = cy + yRot * radius * 0.92;

          ctx.save();
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = n.color;
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(sx, sy, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
      }

      // =========================================================================
      // SCENE 4: CICLO POLIGONAL (Nested Polygons & Fundamental Cycle Clock)
      // =========================================================================
      else if (scene === 'polygons') {
        const cx = w / 2;
        const cy = h / 2;
        const maxR = Math.min(w, h) * 0.41;
        const minR = maxR * 0.46;

        // 1 fundamental cycle period (3.2 seconds at 1x speed)
        const cycleDurationSec = 3.2;
        const rawProgress = (elapsedSec / cycleDurationSec) % 1;
        const cycleProgress = ((rawProgress % 1) + 1) % 1; // strictly in [0, 1)
        const clockAngle = -Math.PI / 2 + cycleProgress * Math.PI * 2;

        const notesToRender = activeNotes.slice(0, 5);
        const count = notesToRender.length;

        if (lastPolygonBeatsRef.current.length !== count) {
          lastPolygonBeatsRef.current = new Array(count).fill(-1);
        }

        notesToRender.forEach((note, idx) => {
          const sides = Math.max(1, Math.min(24, Math.round(note.ratio) || 1));
          const r =
            count === 1 ? maxR * 0.78 : minR + (idx / (count - 1)) * (maxR - minR);

          // Faint inscribed circle
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
          ctx.lineWidth = 1;
          ctx.stroke();

          // Compute polygon vertices starting at 12 o'clock (-PI/2)
          const vertices: { x: number; y: number; angle: number }[] = [];
          for (let k = 0; k < sides; k++) {
            const a = -Math.PI / 2 + (k / sides) * Math.PI * 2;
            vertices.push({
              x: cx + Math.cos(a) * r,
              y: cy + Math.sin(a) * r,
              angle: a,
            });
          }

          // Draw polygon edges (if sides >= 2) or full circular path if sides === 1
          ctx.save();
          ctx.beginPath();
          if (sides === 1) {
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
          } else {
            vertices.forEach((v, k) => {
              k === 0 ? ctx.moveTo(v.x, v.y) : ctx.lineTo(v.x, v.y);
            });
            ctx.closePath();
          }
          ctx.strokeStyle = note.color;
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.restore();

          // Determine current beat index strictly in 0 .. sides-1
          const exactBeat = Math.max(0, cycleProgress * sides);
          const currentVertexIdx = ((Math.floor(exactBeat) % sides) + sides) % sides;
          const beatFrac = Math.max(0, Math.min(1, exactBeat - Math.floor(exactBeat)));

          if (
            playing &&
            audioOn &&
            polygonBeatSound &&
            lastPolygonBeatsRef.current[idx] !== currentVertexIdx
          ) {
            lastPolygonBeatsRef.current[idx] = currentVertexIdx;
            triggerClick(note.hz, 0.14);
          }

          // Draw vertices (glow bright white when hit!)
          vertices.forEach((v, k) => {
            const isJustHit = k === currentVertexIdx && beatFrac < 0.25;
            ctx.save();
            if (isJustHit) {
              const pulseRadius = 10 + (1 - beatFrac / 0.25) * 9;
              ctx.beginPath();
              ctx.arc(v.x, v.y, pulseRadius, 0, Math.PI * 2);
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
              ctx.lineWidth = 1.5;
              ctx.stroke();
            }

            ctx.beginPath();
            ctx.arc(v.x, v.y, k === 0 ? 6 : 5.2, 0, Math.PI * 2);
            ctx.fillStyle = isJustHit ? '#ffffff' : note.color;
            ctx.shadowColor = isJustHit ? '#ffffff' : note.color;
            ctx.shadowBlur = isJustHit ? 16 : 8;
            ctx.fill();
            ctx.restore();
          });

          // Draw white traveller dot moving along the polygon perimeter
          let tx = cx;
          let ty = cy - r;
          if (sides === 1 || vertices.length < 2) {
            tx = cx + Math.cos(clockAngle) * r;
            ty = cy + Math.sin(clockAngle) * r;
          } else {
            const segIdx = currentVertexIdx;
            const nextIdx = (segIdx + 1) % vertices.length;
            const vA = vertices[segIdx] || vertices[0];
            const vB = vertices[nextIdx] || vertices[0];
            tx = vA.x + (vB.x - vA.x) * beatFrac;
            ty = vA.y + (vB.y - vA.y) * beatFrac;
          }

          ctx.save();
          ctx.beginPath();
          ctx.arc(tx, ty, 13, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(tx, ty, 7.5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = '#ffffff';
          ctx.shadowBlur = 16;
          ctx.fill();
          ctx.restore();
        });

        // Vertical 12-o'clock reference sync line
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx, cy - maxR - 12);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 2.6;
        ctx.shadowColor = '#ffffff';
        ctx.shadowBlur = 12;
        ctx.stroke();

        // Sweeping angular radar line
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(
          cx + Math.cos(clockAngle) * (maxR + 6),
          cy + Math.sin(clockAngle) * (maxR + 6)
        );
        ctx.strokeStyle = 'rgba(245, 196, 105, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Center golden pivot dot
        ctx.beginPath();
        ctx.arc(cx, cy, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = '#f5c469';
        ctx.shadowColor = '#f5c469';
        ctx.shadowBlur = 14;
        ctx.fill();
        ctx.restore();
      }

      if (playing) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [
    scene,
    playing,
    speed,
    pulseHz,
    polyAnalysis,
    activeNotes,
    audioOn,
    polygonBeatSound,
    triggerClick,
  ]);

  const SCENE_META: {
    id: SceneMode;
    step: string;
    title: string;
    desc: string;
    Icon: typeof Waves;
    explanationTitle: string;
    explanationParagraphs: string[];
    explanationFormulas: { label: string; value: string }[];
  }[] = [
    {
      id: 'pulse',
      step: '01 · PULSO & FREQUÊNCIA',
      title: 'Oscilação Periódica (Hz)',
      desc: 'Arraste o cursor de 1 Hz a 1000 Hz e observe batidas rítmicas se fundirem em altura tonal.',
      Icon: Waves,
      explanationTitle: 'Como funciona a transição entre Ritmo e Nota Musical',
      explanationParagraphs: [
        'Tanto o ritmo quanto a altura de uma nota musical são o mesmo fenômeno físico: eventos periódicos que se repetem no tempo, medidos em Hertz (Hz = ciclos ou batidas por segundo).',
        'Abaixo de ~20 Hz, o sistema auditivo humano distingue cada oscilação como um pulso ou batida rítmica individual (por exemplo, 2 Hz equivale a 120 BPM). Acima de 20 Hz, os pulsos são rápidos demais para serem separados individualmente e passam a ser percebidos como uma nota musical contínua.',
      ],
      explanationFormulas: [
        { label: 'Frequência atual', value: `${pulseHz} Hz (${pulseHz} ciclos/s)` },
        { label: 'Período (T = 1/f)', value: `${(1000 / pulseHz).toFixed(2)} ms por ciclo` },
        {
          label: 'Percepção',
          value: pulseHz < 20 ? 'Pulso Rítmico (< 20 Hz)' : 'Altura Tonal / Nota (≥ 20 Hz)',
        },
      ],
    },
    {
      id: 'polyrhythm',
      step: '02 · LISSAJOUS 2D',
      title: 'Polirritmia & Consonância',
      desc: 'Combine duas frequências ortogonais (↕ e ↔) para visualizar a curva paramétrica da razão harmônica.',
      Icon: CircleDot,
      explanationTitle: 'Como funciona a Figura de Lissajous Bimensional',
      explanationParagraphs: [
        'Uma curva de Lissajous mapeia duas oscilações senoidais perpendiculares: uma controla o deslocamento vertical y(t) = sen(A·t) e a outra o deslocamento horizontal x(t) = sen(B·t + φ).',
        'Quando a razão A : B entre as duas frequências é formada por números inteiros pequenos (como 2:3 na Quinta Justa ou 3:4 na Quarta Justa), a trajetória se fecha perfeitamente em um desenho estacionário e o ouvido percebe consonância harmônica.',
      ],
      explanationFormulas: [
        {
          label: 'Eixo Vertical (Y) : Horizontal (X)',
          value: `${polyAnalysis.ratioA} : ${polyAnalysis.ratioB}`,
        },
        {
          label: 'Fator Comum (Ciclo Base)',
          value: `× ${polyAnalysis.multiplierHz} Hz`,
        },
        {
          label: 'Equação Paramétrica',
          value: `x(t) = sen(${polyAnalysis.ratioB}ωt + φ), y(t) = sen(${polyAnalysis.ratioA}ωt)`,
        },
      ],
    },
    {
      id: 'keyboard',
      step: '03 · HARMONIA 3D',
      title: 'Acorde no Teclado',
      desc: 'Combine 3 ou mais notas no teclado para projetar uma figura harmônica tridimensional.',
      Icon: Piano,
      explanationTitle: 'Como um Acorde forma uma Polirritmia Tridimensional',
      explanationParagraphs: [
        'Um acorde musical é uma polirritmia acelerada para a faixa audível. Ao tocar uma tríade Maior (como Dó - Mi - Sol), as três notas vibram na proporção inteira 4 : 5 : 6.',
        'Nesta visualização, cada nota ativa do teclado controla um eixo espacial (X, Y, Z). Para cada 1 ciclo fundamental de base (ex: 65,4 Hz), a Fundamental completa 4 oscilações, a Terça Maior completa 5 e a Quinta Justa completa 6, desenhando um nó harmônico 3D fechado.',
      ],
      explanationFormulas: [
        { label: 'Batidas por Ciclo (X : Y : Z)', value: effectiveRatios.join(' : ') },
        {
          label: 'Frequência do Ciclo Base',
          value: `${fundamentalCycleHz.toFixed(2)} Hz`,
        },
        {
          label: 'Frequências Resultantes',
          value: activeNotes.map((n) => `${n.hz.toFixed(1)} Hz`).join(' · '),
        },
      ],
    },
    {
      id: 'polygons',
      step: '04 · CICLO POLIGONAL',
      title: 'Geometria no Tempo',
      desc: 'Polígonos inscritos mostram quantas batidas cada nota executa dentro de um único ciclo fundamental.',
      Icon: Hexagon,
      explanationTitle: 'Como funciona a Geometria Poligonal do Ciclo Fundamental',
      explanationParagraphs: [
        'Em vez de observar 1 segundo inteiro (onde centenas de oscilações ocorrem), esta representação normaliza o tempo para a duração de 1 único Ciclo Fundamental comum às notas selecionadas.',
        'O número de batidas que cada nota executa dentro desse ciclo determina o número de vértices do seu polígono inscrito (4 batidas = quadrado, 5 = pentágono, 6 = hexágono). Todos os cursores partem juntos do topo (12h) e voltam a se alinhar exatamente ao final de cada ciclo.',
      ],
      explanationFormulas: [
        { label: 'Polígonos Inscritos (Vértices)', value: effectiveRatios.join(' : ') },
        {
          label: 'Taxa de Repetição Real',
          value: `${fundamentalCycleHz.toFixed(2)} ciclos fundamentais / s`,
        },
        {
          label: 'Duração Real de 1 Ciclo',
          value: `${(1000 / Math.max(0.1, fundamentalCycleHz)).toFixed(2)} ms`,
        },
      ],
    },
  ];

  const currentSceneMeta = SCENE_META.find((m) => m.id === scene) || SCENE_META[0];

  return (
    <main className="shell">
      {/* Sidebar */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Activity size={19} />
          </div>
          <span>
            HARMONIC<span className="brand-dot">.</span>
          </span>
        </div>

        <div className="side-label">REPRESENTAÇÕES</div>
        <nav>
          {SCENE_META.map(({ id, title, Icon }) => (
            <button
              key={id}
              className={`nav-item ${scene === id ? 'active' : ''}`}
              onClick={() => setScene(id)}
            >
              <Icon size={17} />
              <span>{title}</span>
              {scene === id && <span className="nav-mark" />}
            </button>
          ))}
        </nav>

        <div className="side-bottom">
          <div className="live-dot" /> URL SYNC <span>ATIVO</span>
        </div>
      </aside>

      {/* Main Content */}
      <section className="main">
        <header className="topbar">
          <div className="crumb">
            VISUALIZADOR HARMÔNICO <span>/</span> <b>ACÚSTICA · PROPORÇÕES · GEOMETRIA</b>
          </div>
          <div className="top-right">
            <span className="selection-chip">
              ESTADO{' '}
              <b>
                {NOTE_NAMES_PT[root]} ({NOTE_NAMES[root]}
                {octave}) · {activeChordTitlePt} · {effectiveRatios.join(':')}
              </b>
            </span>
            <button
              className={`icon-button ${showExplanation ? 'active' : ''}`}
              onClick={() => setShowExplanation((v) => !v)}
              title="Mostrar/ocultar explicação técnica sobre esta visualização"
            >
              <BookOpen size={15} />
              {showExplanation ? 'OCULTAR EXPLICAÇÃO' : 'COMO FUNCIONA?'}
            </button>
            <button
              className={`icon-button ${copiedLink ? 'active' : ''}`}
              onClick={handleCopyShareUrl}
              title="Copiar link com o estado atual (URL Params)"
            >
              {copiedLink ? <Check size={15} /> : <Share2 size={15} />}
              {copiedLink ? 'LINK COPIADO!' : 'COMPARTILHAR URL'}
            </button>
            <button
              className={`icon-button ${audioOn ? 'active' : ''}`}
              onClick={() => (audioOn ? stopAllAudio() : setAudioOn(true))}
              title="Ativar/Desativar som em tempo real"
            >
              {audioOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
              {audioOn ? 'SOM LIGADO' : 'ATIVAR SOM'}
            </button>
          </div>
        </header>

        <div className="content">
          {/* Page Heading */}
          <div className="heading">
            <div>
              <div className="eyebrow">
                ANÁLISE INTERATIVA <span>•</span> FREQUÊNCIA, POLIRRITMIA E PROPORÇÃO HARMÔNICA
              </div>
              <h1>A geometria das frequências e proporções sonoras.</h1>
              <p>
                Explore como oscilações periódicas, razões inteiras e batidas por ciclo fundamental
                se traduzem em consonância visual e auditiva.
              </p>
            </div>
            <div className="heading-actions">
              <button
                className={`btn theory-toggle ${showExplanation ? 'open' : ''}`}
                onClick={() => setShowExplanation((v) => !v)}
              >
                <BookOpen size={14} />
                {showExplanation ? 'Ocultar Explicação' : 'Ver Explicação Visual'}
              </button>
              <button
                className="btn"
                onClick={handleCopyShareUrl}
                title="Copiar URL com todos os parâmetros atuais"
              >
                {copiedLink ? <Check size={14} /> : <Link2 size={14} />}
                {copiedLink ? 'URL Copiada!' : 'Copiar Link'}
              </button>
              <button
                className={`btn audio-btn ${audioOn ? 'on' : ''}`}
                onClick={() => (audioOn ? stopAllAudio() : setAudioOn(true))}
              >
                {audioOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
                {audioOn ? 'Ouvindo Frequência' : 'Ouvir Som'}
              </button>
              <button
                className="btn"
                onClick={() => {
                  animClockRef.current = { lastNow: null, elapsed: 0 };
                  setPlaying(false);
                  setTimeout(() => setPlaying(true), 25);
                }}
              >
                <RotateCcw size={14} /> Reiniciar
              </button>
              <button className="btn primary" onClick={() => setPlaying(!playing)}>
                {playing ? <Pause size={14} /> : <Play size={14} />}
                {playing ? 'Pausar' : 'Animar'}
              </button>
            </div>
          </div>

          {/* 4 Module Cards */}
          <div className="scene-tabs">
            {SCENE_META.map(({ id, step, title, desc, Icon }) => (
              <button
                key={id}
                className={`scene-tab ${scene === id ? 'selected' : ''}`}
                onClick={() => setScene(id)}
              >
                <div className="scene-tab-top">
                  <span>{step}</span>
                  <Icon size={14} />
                </div>
                <div className="scene-tab-title">{title}</div>
                <div className="scene-tab-desc">{desc}</div>
              </button>
            ))}
          </div>

          {/* Optional Collapsible Explanation Panel for the Active Representation */}
          {showExplanation && (
            <aside className="explanation-box">
              <div className="explanation-head">
                <div className="explanation-title">
                  <BookOpen size={16} />
                  <span>
                    {currentSceneMeta.step} — {currentSceneMeta.explanationTitle}
                  </span>
                </div>
                <button
                  className="icon-button"
                  onClick={() => setShowExplanation(false)}
                  title="Fechar explicação"
                >
                  <X size={14} /> FECHAR
                </button>
              </div>
              <div className="explanation-grid">
                <div className="explanation-body">
                  {currentSceneMeta.explanationParagraphs.map((paragraph, i) => (
                    <p key={i}>{paragraph}</p>
                  ))}
                </div>
                <div className="explanation-formula-box">
                  {currentSceneMeta.explanationFormulas.map((item) => (
                    <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <span>{item.label}:</span>
                      <b className="gold">{item.value}</b>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          )}

          {/* Context-aware parameter toolbar */}
          <div className="controls-row">
            {scene === 'pulse' && (
              <>
                <div className="control-block">
                  <label>FREQUÊNCIA EXATA (HZ)</label>
                  <input
                    type="number"
                    min={1}
                    max={1000}
                    step={1}
                    value={pulseHz}
                    onChange={(e) =>
                      setPulseHz(Math.max(1, Math.min(1000, Number(e.target.value) || 1)))
                    }
                  />
                </div>
                <div className="control-block wide">
                  <label>ATALHOS DE FREQUÊNCIA</label>
                  <select
                    value={String(pulseHz)}
                    onChange={(e) => setPulseHz(Number(e.target.value))}
                  >
                    <option value="2">2 Hz (Ritmo Lento · 120 BPM)</option>
                    <option value="8">8 Hz (Pulso Rápido)</option>
                    <option value="20">20 Hz (Limiar Tonal)</option>
                    <option value="110">110 Hz (Lá 2 · Grave)</option>
                    <option value="261.6">261.6 Hz (Dó 4 · Central)</option>
                    <option value="440">440 Hz (Lá 4 · Afinação Padrão)</option>
                    <option value="528">528 Hz (Dó 5 · Agudo)</option>
                    <option value="880">880 Hz (Lá 5 · Oitava Acima)</option>
                  </select>
                </div>
              </>
            )}

            {scene === 'polyrhythm' && (
              <>
                <div className="control-block">
                  <label>MODO DE CONTROLE</label>
                  <select
                    value={polyLockRatio ? 'ratio' : 'free'}
                    onChange={(e) => setPolyLockRatio(e.target.value === 'ratio')}
                  >
                    <option value="ratio">Proporção Exata (A : B × Base)</option>
                    <option value="free">Frequências Livres (Hz)</option>
                  </select>
                </div>

                {polyLockRatio ? (
                  <>
                    <div className="control-block">
                      <label>PROPORÇÃO ↕ : ↔</label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          type="number"
                          min={1}
                          max={16}
                          value={polyCustomRatioA}
                          onChange={(e) =>
                            updatePolyRatio(Number(e.target.value) || 1, polyCustomRatioB)
                          }
                          style={{ width: 58, padding: '0 8px' }}
                        />
                        <span style={{ fontWeight: 700, color: '#f5c469' }}>:</span>
                        <input
                          type="number"
                          min={1}
                          max={16}
                          value={polyCustomRatioB}
                          onChange={(e) =>
                            updatePolyRatio(polyCustomRatioA, Number(e.target.value) || 1)
                          }
                          style={{ width: 58, padding: '0 8px' }}
                        />
                      </div>
                    </div>
                    <div className="control-block">
                      <label>CICLO BASE (× HZ)</label>
                      <input
                        type="number"
                        min={10}
                        max={400}
                        step={5}
                        value={polyBaseMult}
                        onChange={(e) =>
                          updatePolyRatio(
                            polyCustomRatioA,
                            polyCustomRatioB,
                            Number(e.target.value) || 100
                          )
                        }
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="control-block">
                      <label>EIXO VERTICAL ↕ (HZ)</label>
                      <input
                        type="number"
                        min={20}
                        max={1600}
                        step={5}
                        value={polyHzA}
                        onChange={(e) => updatePolyFreeHz(Number(e.target.value) || 200, polyHzB)}
                      />
                    </div>
                    <div className="control-block">
                      <label>EIXO HORIZONTAL ↔ (HZ)</label>
                      <input
                        type="number"
                        min={20}
                        max={1600}
                        step={5}
                        value={polyHzB}
                        onChange={(e) => updatePolyFreeHz(polyHzA, Number(e.target.value) || 300)}
                      />
                    </div>
                  </>
                )}

                <div className="control-block wide">
                  <label>INTERVALOS HARMÔNICOS (PRESETS)</label>
                  <select
                    value={`${polyAnalysis.ratioA}:${polyAnalysis.ratioB}`}
                    onChange={(e) => {
                      const [rA, rB] = e.target.value.split(':').map(Number);
                      if (rA && rB) {
                        updatePolyRatio(rA, rB, polyBaseMult);
                      }
                    }}
                  >
                    <option value="2:3">Quinta Justa · 2 : 3 (200 Hz × 300 Hz)</option>
                    <option value="3:4">Quarta Justa · 3 : 4 (300 Hz × 400 Hz)</option>
                    <option value="4:5">Terça Maior · 4 : 5 (400 Hz × 500 Hz)</option>
                    <option value="5:6">Terça Menor · 5 : 6 (500 Hz × 600 Hz)</option>
                    <option value="1:2">Oitava Justa · 1 : 2 (100 Hz × 200 Hz)</option>
                    <option value="3:5">Sexta Maior · 3 : 5 (300 Hz × 500 Hz)</option>
                    <option value="5:8">Sexta Menor · 5 : 8</option>
                    <option value="8:9">Segunda Maior · 8 : 9</option>
                  </select>
                </div>
              </>
            )}

            {(scene === 'keyboard' || scene === 'polygons') && (
              <>
                <div className="control-block">
                  <label>NOTA FUNDAMENTAL</label>
                  <select
                    value={root}
                    onChange={(e) => {
                      setRoot(Number(e.target.value));
                      setCustomCycleHz(null);
                    }}
                  >
                    {NOTE_NAMES.map((n, i) => (
                      <option value={i} key={n}>
                        {NOTE_NAMES_PT[i]} ({n})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="control-block">
                  <label>OITAVA</label>
                  <select
                    value={octave}
                    onChange={(e) => {
                      setOctave(Number(e.target.value));
                      setCustomCycleHz(null);
                    }}
                  >
                    {[2, 3, 4, 5].map((o) => (
                      <option key={o} value={o}>
                        Oitava {o}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="control-block wide">
                  <label>ACORDE / PROPORÇÃO</label>
                  <select
                    value={customBeats ? 'custom' : matchedChordKey || chordKey}
                    onChange={(e) => handleSelectChord(e.target.value)}
                  >
                    {Object.entries(CHORDS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.labelPt} ({v.ratios.join(':')})
                      </option>
                    ))}
                    {(customBeats || !matchedChordKey) && (
                      <option value="custom">
                        Personalizado ({effectiveRatios.join(':')})
                      </option>
                    )}
                  </select>
                </div>
                <div className="control-block">
                  <label>CICLO FUNDAMENTAL (HZ)</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    step={0.5}
                    value={Number(fundamentalCycleHz.toFixed(1))}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isNaN(val) && val >= 1 && val <= 500) {
                        setCustomCycleHz(val);
                      }
                    }}
                    title="Alterar a frequência base (ciclos por segundo) que multiplica as batidas por ciclo"
                  />
                </div>
                {scene === 'polygons' && (
                  <div className="control-block">
                    <label>PULSO NOS VÉRTICES</label>
                    <button
                      className="btn"
                      onClick={() => setPolygonBeatSound((v) => !v)}
                      style={{
                        borderColor: polygonBeatSound ? '#53d6a4' : undefined,
                        color: polygonBeatSound ? '#7ef0c1' : undefined,
                      }}
                    >
                      {polygonBeatSound ? 'Cliques Ativos' : 'Sem Cliques'}
                    </button>
                  </div>
                )}
              </>
            )}

            <div className="control-spacer" />

            <div className="range-control">
              <label>
                VELOCIDADE <b>{speed.toFixed(1)}×</b>
              </label>
              <input
                type="range"
                min="0.2"
                max="2.5"
                step="0.1"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              />
            </div>

            <div className="range-control">
              <label>
                VOLUME <b>{Math.round(volume * 100)}%</b>
              </label>
              <input
                type="range"
                min="0"
                max="0.8"
                step="0.01"
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
              />
            </div>
          </div>

          {/* =================================================================== */}
          {/* MAIN STAGE CARD                                                     */}
          {/* =================================================================== */}
          <div className="stage-card">
            <div className="stage-header">
              <div className="stage-banner">
                <span>REPRESENTAÇÃO ACÚSTICA & GEOMÉTRICA</span>
                <span>FREQUÊNCIA · POLIRRITMIA · PROPORÇÃO</span>
              </div>

              {scene === 'pulse' && (
                <>
                  <div className="stage-kicker">PULSO & FREQUÊNCIA</div>
                  <div className="stage-hero-number blue-glow">{pulseHz}</div>
                  <div className="stage-sub">BATIDAS POR SEGUNDO · Hz</div>
                </>
              )}

              {scene === 'polyrhythm' && (
                <>
                  <div className="stage-kicker">
                    POLIRRITMIA · PROPORÇÃO{' '}
                    <strong>
                      {polyAnalysis.ratioA} : {polyAnalysis.ratioB}
                    </strong>
                  </div>
                  <div className="stage-hero-number gold-glow">
                    × {String(polyAnalysis.multiplierHz).replace('.', ',')}
                  </div>
                  <div className="stage-sub">
                    {polyAnalysis.ratioA} × {polyAnalysis.multiplierHz} Hz ={' '}
                    {polyAnalysis.freqA} Hz (↕) · {polyAnalysis.ratioB} ×{' '}
                    {polyAnalysis.multiplierHz} Hz = {polyAnalysis.freqB} Hz (↔)
                  </div>
                </>
              )}

              {scene === 'keyboard' && (
                <>
                  <div className="stage-kicker">
                    ESTRUTURA HARMÔNICA · <strong>{activeChordTitlePt.toUpperCase()}</strong>
                  </div>
                  <div className="stage-hero-number gold-glow">
                    × {fundamentalCycleHz.toFixed(1).replace('.', ',')}
                  </div>
                  <div className="stage-sub">
                    BATIDAS POR CICLO FUNDAMENTAL: {effectiveRatios.join(' : ')} (CICLO BASE ={' '}
                    {fundamentalCycleHz.toFixed(1).replace('.', ',')} Hz)
                  </div>
                </>
              )}

              {scene === 'polygons' && (
                <>
                  <div className="stage-kicker">
                    GEOMETRIA DO CICLO · <strong>{activeChordTitlePt.toUpperCase()}</strong>
                  </div>
                  <div className="ratio-hero">
                    {activeNotes.map((n, idx) => (
                      <span
                        key={n.midi}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                      >
                        <span
                          style={{
                            color: n.color,
                            textShadow: `0 0 22px ${n.color}`,
                          }}
                        >
                          {n.ratio}
                        </span>
                        {idx < activeNotes.length - 1 && <span className="colon">:</span>}
                      </span>
                    ))}
                  </div>
                  <div className="stage-sub">
                    BATIDAS POR CICLO FUNDAMENTAL (1 CICLO ={' '}
                    {fundamentalCycleHz.toFixed(1).replace('.', ',')} Hz)
                  </div>
                </>
              )}

              {/* Direct interactive editor for BATIDAS POR CICLO FUNDAMENTAL in scenes 3 & 4 */}
              {(scene === 'keyboard' || scene === 'polygons') && (
                <div className="beats-editor-bar">
                  <span className="beats-editor-label">BATIDAS POR CICLO FUNDAMENTAL:</span>
                  {activeNotes.map((n, idx) => (
                    <div
                      key={n.midi}
                      className="beat-stepper"
                      style={{ borderColor: `${n.color}55` }}
                    >
                      <span className="beat-stepper-name" style={{ color: n.color }}>
                        {n.namePt}
                      </span>
                      <button
                        type="button"
                        className="beat-stepper-btn"
                        onClick={() => handleUpdateVoiceBeat(idx, n.ratio - 1)}
                        title={`Diminuir batidas por ciclo de ${n.namePt}`}
                      >
                        −
                      </button>
                      <input
                        type="number"
                        className="beat-stepper-input"
                        min={1}
                        max={24}
                        value={n.ratio}
                        onChange={(e) =>
                          handleUpdateVoiceBeat(idx, Number(e.target.value) || 1)
                        }
                        title={`Número de batidas/vértices por ciclo para ${n.namePt}`}
                      />
                      <button
                        type="button"
                        className="beat-stepper-btn"
                        onClick={() => handleUpdateVoiceBeat(idx, n.ratio + 1)}
                        title={`Aumentar batidas por ciclo de ${n.namePt}`}
                      >
                        +
                      </button>
                    </div>
                  ))}
                  {(customBeats !== null || customCycleHz !== null) && (
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={handleResetCustomBeats}
                      title="Restaurar proporção natural do acorde selecionado"
                    >
                      Restaurar Proporção do Acorde
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Interactive Canvas */}
            <canvas ref={canvasRef} className="visual-canvas" />

            {/* SCENE 1 FOOTER */}
            {scene === 'pulse' && (
              <div className="pulse-slider-wrap">
                <div className="pulse-zones-header">
                  <div className="pulse-zone-ritmo">RITMO</div>
                  <div className="pulse-zone-nota">NOTA</div>
                </div>

                <div className="pulse-track-container">
                  <div className="pulse-track-bg" />
                  <div className="pulse-threshold-line" />
                  <div className="pulse-threshold-label">20 Hz</div>
                  <input
                    type="range"
                    className="pulse-range-input"
                    min={0}
                    max={1000}
                    step={1}
                    value={hzToLogSlider(pulseHz)}
                    onChange={(e) => {
                      const nextHz = logSliderToHz(Number(e.target.value));
                      setPulseHz(nextHz);
                    }}
                  />
                </div>

                <div className="pulse-ticks">
                  <span>1</span>
                  <span>10</span>
                  <span>100</span>
                  <span>1000</span>
                </div>

                <div className="pulse-quick-notes">
                  {[
                    { label: '2 Hz (Ritmo)', hz: 2 },
                    { label: '10 Hz (Pulso Rápido)', hz: 10 },
                    { label: '20 Hz (Fronteira)', hz: 20 },
                    { label: '110 Hz (Lá 2)', hz: 110 },
                    { label: '261.6 Hz (Dó 4)', hz: 261.6 },
                    { label: '440 Hz (Lá 4)', hz: 440 },
                    { label: '880 Hz (Lá 5)', hz: 880 },
                  ].map((preset) => (
                    <button
                      key={preset.hz}
                      className={`chip-btn ${Math.abs(pulseHz - preset.hz) < 0.5 ? 'active' : ''}`}
                      onClick={() => setPulseHz(preset.hz)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* SCENE 2 FOOTER */}
            {scene === 'polyrhythm' && (
              <div className="pulse-slider-wrap">
                {polyLockRatio ? (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr 1.2fr',
                      gap: 16,
                      marginBottom: 14,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          font: '11px "DM Mono", monospace',
                          color: '#68b5ff',
                          marginBottom: 6,
                        }}
                      >
                        <span>BATIDAS POR CICLO ↕</span>
                        <b>
                          {polyAnalysis.ratioA} ({polyAnalysis.freqA} Hz)
                        </b>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={12}
                        step={1}
                        value={polyCustomRatioA}
                        onChange={(e) =>
                          updatePolyRatio(Number(e.target.value), polyCustomRatioB, polyBaseMult)
                        }
                        style={{ width: '100%', accentColor: '#68b5ff' }}
                      />
                    </div>
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          font: '11px "DM Mono", monospace',
                          color: '#ff9b55',
                          marginBottom: 6,
                        }}
                      >
                        <span>BATIDAS POR CICLO ↔</span>
                        <b>
                          {polyAnalysis.ratioB} ({polyAnalysis.freqB} Hz)
                        </b>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={12}
                        step={1}
                        value={polyCustomRatioB}
                        onChange={(e) =>
                          updatePolyRatio(polyCustomRatioA, Number(e.target.value), polyBaseMult)
                        }
                        style={{ width: '100%', accentColor: '#ff9b55' }}
                      />
                    </div>
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          font: '11px "DM Mono", monospace',
                          color: '#f5c469',
                          marginBottom: 6,
                        }}
                      >
                        <span>CICLO FUNDAMENTAL</span>
                        <b>× {polyBaseMult} Hz</b>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={250}
                        step={5}
                        value={polyBaseMult}
                        onChange={(e) =>
                          updatePolyRatio(
                            polyCustomRatioA,
                            polyCustomRatioB,
                            Number(e.target.value)
                          )
                        }
                        style={{ width: '100%', accentColor: '#f5c469' }}
                      />
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 18,
                      marginBottom: 14,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          font: '11px "DM Mono", monospace',
                          color: '#68b5ff',
                          marginBottom: 6,
                        }}
                      >
                        <span>FREQUÊNCIA VERTICAL ↕</span>
                        <b>{polyHzA} Hz</b>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={800}
                        step={5}
                        value={polyHzA}
                        onChange={(e) => updatePolyFreeHz(Number(e.target.value), polyHzB)}
                        style={{ width: '100%', accentColor: '#68b5ff' }}
                      />
                    </div>
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          font: '11px "DM Mono", monospace',
                          color: '#ff9b55',
                          marginBottom: 6,
                        }}
                      >
                        <span>FREQUÊNCIA HORIZONTAL ↔</span>
                        <b>{polyHzB} Hz</b>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={800}
                        step={5}
                        value={polyHzB}
                        onChange={(e) => updatePolyFreeHz(polyHzA, Number(e.target.value))}
                        style={{ width: '100%', accentColor: '#ff9b55' }}
                      />
                    </div>
                  </div>
                )}

                <div className="pulse-quick-notes" style={{ marginTop: 8 }}>
                  {[
                    { label: '2 : 3 · Quinta Justa (200×300 Hz)', rA: 2, rB: 3, m: 100 },
                    { label: '3 : 4 · Quarta Justa (300×400 Hz)', rA: 3, rB: 4, m: 100 },
                    { label: '4 : 5 · Terça Maior (400×500 Hz)', rA: 4, rB: 5, m: 100 },
                    { label: '5 : 6 · Terça Menor (500×600 Hz)', rA: 5, rB: 6, m: 100 },
                    { label: '1 : 2 · Oitava (200×400 Hz)', rA: 1, rB: 2, m: 200 },
                    { label: '3 : 5 · Sexta Maior (300×500 Hz)', rA: 3, rB: 5, m: 100 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      className={`chip-btn ${
                        polyAnalysis.ratioA === p.rA && polyAnalysis.ratioB === p.rB ? 'active' : ''
                      }`}
                      onClick={() => updatePolyRatio(p.rA, p.rB, p.m)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* SCENE 3 & 4 FOOTER: Axis Frequency Labels + Interactive Piano Keyboard */}
            {(scene === 'keyboard' || scene === 'polygons') && (
              <div className="stage-keyboard-section">
                {/* X · 261,6 Hz   Y · 327,0 Hz   Z · 392,4 Hz */}
                <div className="axis-frequency-strip">
                  {activeNotes.map((n) => (
                    <div
                      key={n.midi}
                      className="axis-pill"
                      style={{
                        color: n.color,
                        borderColor: `${n.color}44`,
                        boxShadow: `0 0 14px ${n.color}22`,
                      }}
                    >
                      <span>{n.axis}</span>
                      <span>·</span>
                      <span>{n.hz.toFixed(1).replace('.', ',')} Hz</span>
                      <span style={{ opacity: 0.8, fontSize: 11 }}>
                        ({n.ratio} batidas × {fundamentalCycleHz.toFixed(1).replace('.', ',')} Hz)
                      </span>
                    </div>
                  ))}
                </div>

                {/* Quick Chord Ratio Preset Chips */}
                <div className="pulse-quick-notes" style={{ marginTop: 0, marginBottom: 14 }}>
                  {Object.entries(CHORDS).map(([key, c]) => (
                    <button
                      key={key}
                      className={`chip-btn ${
                        !customBeats && (matchedChordKey || chordKey) === key ? 'active' : ''
                      }`}
                      onClick={() => handleSelectChord(key)}
                    >
                      {c.labelPt} ({c.ratios.join(':')})
                    </button>
                  ))}
                </div>

                {/* Interactive Piano Keyboard */}
                <div className="piano-shell">
                  <div className="piano-keys">
                    {WHITE_SEMITONES.map((st) => {
                      const pc = (root + st) % 12;
                      const noteIdx = activeOffsets.indexOf(st);
                      const isActive = noteIdx !== -1;
                      const keyColor = isActive
                        ? VOICE_PALETTE[noteIdx % VOICE_PALETTE.length]
                        : '#5da9ff';

                      return (
                        <button
                          key={st}
                          className={`piano-key-white ${isActive ? 'active' : ''}`}
                          style={{ '--key-color': keyColor } as React.CSSProperties}
                          onClick={() => toggleSemitoneOffset(st)}
                          title={`Clique para ativar/desativar ${NOTE_NAMES_PT[pc]}`}
                        >
                          <span>{NOTE_NAMES_PT[pc]}</span>
                        </button>
                      );
                    })}

                    {BLACK_KEYS.map(({ semitone, leftPercent }) => {
                      const pc = (root + semitone) % 12;
                      const noteIdx = activeOffsets.indexOf(semitone);
                      const isActive = noteIdx !== -1;
                      const keyColor = isActive
                        ? VOICE_PALETTE[noteIdx % VOICE_PALETTE.length]
                        : '#5da9ff';

                      return (
                        <button
                          key={semitone}
                          className={`piano-key-black ${isActive ? 'active' : ''}`}
                          style={
                            {
                              left: `${leftPercent}%`,
                              '--key-color': keyColor,
                            } as React.CSSProperties
                          }
                          onClick={() => toggleSemitoneOffset(semitone)}
                          title={`Clique para ativar/desativar ${NOTE_NAMES_PT[pc]}`}
                        >
                          <span>{NOTE_NAMES_PT[pc]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Role badges under piano */}
                <div className="active-notes-under-piano">
                  {activeNotes.map((n) => (
                    <div key={n.midi} className="note-role-badge" style={{ color: n.color }}>
                      <div className="note-role-name">
                        {n.namePt} · {n.ratio} {n.ratio === 1 ? 'batida' : 'batidas'}/ciclo
                      </div>
                      <div className="note-role-pill">{n.intervalLabel}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="canvas-caption">
              <span>
                <i className="pulse" />
                {audioOn ? 'ÁUDIO EM TEMPO REAL ATIVO' : 'ESTADO SALVO AUTOMATICAMENTE NA URL'}
              </span>
              <span>
                {scene === 'pulse'
                  ? 'ESCALA LOGARÍTMICA · 1 Hz ATÉ 1000 Hz (FRONTEIRA RITMO/NOTA EM 20 Hz)'
                  : scene === 'polyrhythm'
                  ? `PROPORÇÃO ${polyAnalysis.ratioA}:${polyAnalysis.ratioB} · CICLO BASE = ${polyAnalysis.multiplierHz} Hz`
                  : `BATIDAS POR CICLO ${effectiveRatios.join(':')} · CICLO FUNDAMENTAL = ${fundamentalCycleHz.toFixed(2)} Hz`}
              </span>
            </div>
          </div>

          {/* Active Harmonic Components Summary Cards */}
          <div className="section-head">
            <div>
              <h2>Componentes Harmônicos Ativos ({effectiveRatios.join(' : ')})</h2>
              <span>
                Você pode alterar as batidas por ciclo de cada voz nos controles acima ou clicar nas
                teclas do piano
              </span>
            </div>
          </div>

          <div className="tone-grid">
            {activeNotes.map((n, idx) => (
              <article className="tone-card" key={n.midi}>
                <div className="tone-head">
                  <span className="tone-index" style={{ color: n.color }}>
                    EIXO {n.axis}
                  </span>
                  <span className="tone-tag">{n.intervalLabel}</span>
                  <span
                    className="tone-dot"
                    style={{ background: n.color, boxShadow: `0 0 12px ${n.color}` }}
                  />
                </div>
                <div className="tone-note" style={{ color: n.color }}>
                  {n.namePt}{' '}
                  <span style={{ fontSize: 13, color: '#8c98ab', fontWeight: 500 }}>
                    ({n.label})
                  </span>
                </div>
                <div className="tone-hz">
                  {n.hz.toFixed(1)}{' '}
                  <span>
                    Hz ({n.ratio} × {fundamentalCycleHz.toFixed(1)} Hz)
                  </span>
                </div>
                <div className="tone-foot">
                  <span>Batidas por Ciclo</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="beat-stepper-btn"
                      style={{ width: 18, height: 18, fontSize: 11 }}
                      onClick={() => handleUpdateVoiceBeat(idx, n.ratio - 1)}
                    >
                      −
                    </button>
                    <b>{n.ratio}</b>
                    <button
                      type="button"
                      className="beat-stepper-btn"
                      style={{ width: 18, height: 18, fontSize: 11 }}
                      onClick={() => handleUpdateVoiceBeat(idx, n.ratio + 1)}
                    >
                      +
                    </button>
                  </span>
                </div>
              </article>
            ))}
          </div>

          <footer>
            HARMONIC <span>·</span> VISUALIZAÇÃO INTERATIVA DE FREQUÊNCIAS, POLIRRITMIAS E ACORDES{' '}
            <span className="foot-right">ESTADO SINCRONIZADO VIA URL PARAMS · WEB AUDIO API</span>
          </footer>
        </div>
      </section>
    </main>
  );
}
