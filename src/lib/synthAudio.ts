export interface SynthPreset {
  id: string;
  title: string;
  category: 'Music Score' | 'Ambience' | 'Sound Effect';
  durationSec: number;
  description: string;
}

export const SYNTH_PRESETS: SynthPreset[] = [
  {
    id: 'deep-space-drone',
    title: 'Orbital Horizon Drone',
    category: 'Ambience',
    durationSec: 12,
    description: 'Low evolving analog drone for sci-fi and suspense exteriors.',
  },
  {
    id: 'night-rain',
    title: 'Midnight Rain Alley',
    category: 'Ambience',
    durationSec: 12,
    description: 'Filtered pink noise rainfall with gentle stereo movement.',
  },
  {
    id: 'noir-pad',
    title: 'Warm Tungsten Chord',
    category: 'Music Score',
    durationSec: 14,
    description: 'Slow minor-ninth harmonic swell suited for emotional openings.',
  },
  {
    id: 'tension-pulse',
    title: 'Thriller Pulse',
    category: 'Music Score',
    durationSec: 10,
    description: 'Low rhythmic sub-bass heartbeat driving rising tension.',
  },
  {
    id: 'cinematic-braam',
    title: 'Trailer Impact Braam',
    category: 'Sound Effect',
    durationSec: 5,
    description: 'Deep brass-like sub hit for title reveals and scene cuts.',
  },
  {
    id: 'wind-citadel',
    title: 'Highland Citadel Wind',
    category: 'Ambience',
    durationSec: 12,
    description: 'Sweeping bandpass wind texture for mountain and fantasy shots.',
  },
];

function encodeWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length * numChannels * 2;
  const arrayBuffer = new ArrayBuffer(44 + length);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, length, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function renderSynthPresetToWav(presetId: string): Promise<{ blob: Blob; durationSec: number }> {
  const preset = SYNTH_PRESETS.find((p) => p.id === presetId) || SYNTH_PRESETS[0];
  const sampleRate = 24000;
  const durationSec = preset.durationSec;
  const ctx = new OfflineAudioContext(2, Math.floor(sampleRate * durationSec), sampleRate);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, 0);
  master.gain.linearRampToValueAtTime(0.42, 1.0);
  master.gain.setValueAtTime(0.42, Math.max(1.2, durationSec - 1.5));
  master.gain.linearRampToValueAtTime(0.001, durationSec);
  master.connect(ctx.destination);

  if (preset.id === 'deep-space-drone' || preset.id === 'noir-pad') {
    const freqs = preset.id === 'noir-pad' ? [110, 130.81, 164.81, 196, 246.94] : [55, 82.41, 110.2];
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, 0);
    filter.frequency.linearRampToValueAtTime(preset.id === 'noir-pad' ? 680 : 480, durationSec * 0.5);
    filter.frequency.linearRampToValueAtTime(240, durationSec);
    filter.connect(master);

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = f;
      osc.detune.value = (idx - 1) * 5;
      const g = ctx.createGain();
      g.gain.value = 0.2 / freqs.length;
      osc.connect(g);
      g.connect(filter);
      osc.start(0);
      osc.stop(durationSec);
    });
  } else if (preset.id === 'night-rain' || preset.id === 'wind-citadel') {
    const noiseBuf = ctx.createBuffer(2, sampleRate * durationSec, sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = noiseBuf.getChannelData(c);
      let b0 = 0;
      let b1 = 0;
      for (let i = 0; i < ch.length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99 * b0 + white * 0.04;
        b1 = 0.96 * b1 + white * 0.08;
        ch[i] = (b0 + b1) * 0.9;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    if (preset.id === 'night-rain') {
      filter.type = 'bandpass';
      filter.frequency.value = 1400;
      filter.Q.value = 0.45;
    } else {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(340, 0);
      filter.frequency.linearRampToValueAtTime(760, durationSec * 0.4);
      filter.frequency.linearRampToValueAtTime(280, durationSec * 0.85);
      filter.Q.value = 2.6;
    }
    src.connect(filter);
    filter.connect(master);
    src.start(0);
    src.stop(durationSec);
  } else if (preset.id === 'tension-pulse') {
    for (let t = 0; t < durationSec; t += 1.0) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(72, t);
      osc.frequency.exponentialRampToValueAtTime(36, t + 0.28);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.85, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.4);
    }
  } else {
    // Trailer Impact Braam
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(920, 0);
    filter.frequency.exponentialRampToValueAtTime(140, durationSec);
    filter.connect(master);
    [41.2, 61.7, 82.4].forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, 0);
      osc.frequency.linearRampToValueAtTime(f * 0.96, durationSec);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, 0);
      g.gain.linearRampToValueAtTime(0.35, 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, durationSec);
      osc.connect(g);
      g.connect(filter);
      osc.start(0);
      osc.stop(durationSec);
    });
  }

  const rendered = await ctx.startRendering();
  return { blob: encodeWav(rendered), durationSec };
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio blob.'));
    reader.readAsDataURL(blob);
  });
}
