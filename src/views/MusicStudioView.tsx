import React, { useRef, useState } from 'react';
import { Download, Loader2, Music2, Play, Upload } from 'lucide-react';
import type { MediaAssetDoc, NavSection, ProjectDoc } from '../types';
import { apiFetch, uploadProjectFile } from '../lib/api';
import { blobToBase64, renderSynthPresetToWav, SYNTH_PRESETS } from '../lib/synthAudio';

interface MusicStudioViewProps {
  project: ProjectDoc | null;
  mediaAssets: MediaAssetDoc[];
  onRecordAsset: (asset: {
    kind: 'music' | 'sfx';
    title: string;
    mimeType: string;
    url: string;
    source: 'ai-generated' | 'synthesized' | 'uploaded';
    durationSec?: number;
    sizeBytes?: number;
  }) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export const MusicStudioView: React.FC<MusicStudioViewProps> = ({
  project,
  mediaAssets,
  onRecordAsset,
  onNavigate,
}) => {
  const [prompt, setPrompt] = useState('Slow orchestral strings and warm brass drone for a midnight observatory reveal');
  const [mode, setMode] = useState<'clip' | 'full'>('clip');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [previewAudio, setPreviewAudio] = useState<{ title: string; url: string; volume: number } | null>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const savedTracks = mediaAssets.filter((m) => m.kind === 'music' || m.kind === 'sfx');

  const handlePreviewSynth = async (presetId: string, title: string) => {
    setBusy(`preview-${presetId}`);
    setNotice(null);
    try {
      const { blob } = await renderSynthPresetToWav(presetId);
      const url = URL.createObjectURL(blob);
      setPreviewAudio({ title: `${title} (local synth preview)`, url, volume: 0.8 });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Preview failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveSynth = async (presetId: string, title: string, category: string) => {
    if (!project) {
      setNotice({ kind: 'error', text: 'Sign in and select a project to save audio tracks.' });
      return;
    }
    setBusy(`save-${presetId}`);
    setNotice(null);
    try {
      const { blob, durationSec } = await renderSynthPresetToWav(presetId);
      const base64Audio = await blobToBase64(blob);
      const res = await apiFetch<{ url: string; mimeType: string; sizeBytes: number }>(
        `/api/projects/${project.id}/audio-save`,
        {
          body: { base64Audio, mimeType: 'audio/wav', prefix: 'synth' },
        }
      );
      await onRecordAsset({
        kind: category === 'Music Score' ? 'music' : 'sfx',
        title,
        mimeType: res.mimeType,
        url: res.url,
        source: 'synthesized',
        durationSec,
        sizeBytes: res.sizeBytes,
      });
      setPreviewAudio({ title, url: res.url, volume: 0.8 });
      setNotice({ kind: 'info', text: `Saved "${title}" to project library and Movie Editor.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to save audio.' });
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateLyria = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project) {
      setNotice({ kind: 'error', text: 'Sign in and select a project first.' });
      return;
    }
    setBusy('lyria');
    setNotice(null);
    try {
      const res = await apiFetch<{ url: string; mimeType: string; sizeBytes: number; model: string }>(
        '/api/ai/music',
        {
          body: { projectId: project.id, prompt, mode },
        }
      );
      await onRecordAsset({
        kind: 'music',
        title: `Score: ${prompt.slice(0, 38)}`,
        mimeType: res.mimeType,
        url: res.url,
        source: 'ai-generated',
        sizeBytes: res.sizeBytes,
      });
      setPreviewAudio({ title: `AI Score (${res.model})`, url: res.url, volume: 0.85 });
      setNotice({ kind: 'info', text: 'Generated soundtrack saved to your project library.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Lyria generation failed. Try the local synthesizer presets below.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !project) return;
    setBusy('upload');
    setNotice(null);
    try {
      const uploaded = await uploadProjectFile(project.id, file);
      if (uploaded.url) {
        await onRecordAsset({
          kind: 'music',
          title: uploaded.originalName || file.name,
          mimeType: uploaded.mimeType || file.type,
          url: uploaded.url,
          source: 'uploaded',
          sizeBytes: uploaded.sizeBytes,
        });
        setPreviewAudio({ title: uploaded.originalName || file.name, url: uploaded.url, volume: 0.85 });
        setNotice({ kind: 'info', text: 'Custom audio uploaded to project library.' });
      }
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Audio upload failed.' });
    } finally {
      setBusy(null);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Music & sound studio</h1>
          <p className="text-sm text-[#A19E96] mt-1">
            Compose AI scores with Lyria, synthesize real local ambience WAVs, or upload licensed audio tracks.
          </p>
        </div>
        {project && (
          <div>
            <input ref={fileRef} type="file" accept="audio/*" onChange={handleUpload} className="hidden" />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium rounded-lg whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Upload custom audio
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`text-sm rounded-lg px-4 py-3 border ${
            notice.kind === 'error'
              ? 'bg-[#7F1D1D]/25 border-[#DC2626]/40 text-[#FCA5A5]'
              : 'bg-[#C8A45D]/10 border-[#C8A45D]/30 text-[#F2E2BE]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Preview Deck */}
      {previewAudio && (
        <div className="bg-[#111114] border border-[#C8A45D]/40 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm font-medium text-[#F2F0EC] truncate">{previewAudio.title}</div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-[#A19E96] font-mono tabular-nums">
                Vol {Math.round(previewAudio.volume * 100)}%
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={previewAudio.volume}
                  onChange={(e) => {
                    const vol = Number(e.target.value);
                    setPreviewAudio({ ...previewAudio, volume: vol });
                    if (audioRef.current) audioRef.current.volume = vol;
                  }}
                  className="w-24 accent-[#C8A45D]"
                />
              </label>
              <a
                href={previewAudio.url}
                download="cineforge_audio.wav"
                className="text-xs text-[#C8A45D] inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                Save
              </a>
            </div>
          </div>
          <audio ref={audioRef} src={previewAudio.url} controls className="w-full" />
        </div>
      )}

      {/* AI Music Generator (Lyria) */}
      <form onSubmit={handleGenerateLyria} className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#F2F0EC]">Lyria AI score generator</h2>
            <p className="text-xs text-[#6F6C65]">
              Requires a billing-enabled API key in Settings &gt; Secrets.
            </p>
          </div>
          <div className="flex items-center gap-1 bg-[#09090B] p-1 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setMode('clip')}
              className={`px-3 py-1 text-xs rounded-md ${mode === 'clip' ? 'bg-[#C8A45D]/20 text-[#F2E2BE]' : 'text-[#A19E96]'}`}
            >
              30s Loop
            </button>
            <button
              type="button"
              onClick={() => setMode('full')}
              className={`px-3 py-1 text-xs rounded-md ${mode === 'full' ? 'bg-[#C8A45D]/20 text-[#F2E2BE]' : 'text-[#A19E96]'}`}
            >
              Full Score
            </button>
          </div>
        </div>
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
        />
        <div className="flex items-center justify-between gap-3">
          <button
            type="submit"
            disabled={busy === 'lyria' || !project}
            className="inline-flex items-center gap-2 px-5 py-2 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] text-xs font-semibold rounded-lg"
          >
            {busy === 'lyria' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Music2 className="w-3.5 h-3.5" />}
            Generate AI music
          </button>
          {!project && (
            <button
              type="button"
              onClick={() => onNavigate('create')}
              className="text-xs text-[#C8A45D]"
            >
              Create a project to save tracks
            </button>
          )}
        </div>
      </form>

      {/* Local Procedural Ambience & SFX Synthesizer */}
      <section className="space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[#F2F0EC]">Local ambience & SFX synthesizer</h2>
          <p className="text-xs text-[#A19E96]">
            Generates genuine 24 kHz stereo WAV files directly in your browser using the Web Audio API — no paid API required.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {SYNTH_PRESETS.map((preset) => (
            <div key={preset.id} className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="text-xs text-[#C8A45D] mb-1 tabular-nums">
                  {preset.category} · {preset.durationSec}s
                </div>
                <h3 className="text-sm font-semibold text-[#F2F0EC] mb-1">{preset.title}</h3>
                <p className="text-xs text-[#A19E96] leading-relaxed">{preset.description}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => handlePreviewSynth(preset.id, preset.title)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/[0.06] hover:bg-white/[0.11] text-xs rounded-lg"
                >
                  {busy === `preview-${preset.id}` ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
                  Preview
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy) || !project}
                  onClick={() => handleSaveSynth(preset.id, preset.title, preset.category)}
                  className="px-3 py-1.5 bg-[#C8A45D]/15 hover:bg-[#C8A45D]/25 disabled:opacity-40 text-[#F2E2BE] text-xs font-medium rounded-lg"
                >
                  {busy === `save-${preset.id}` ? 'Saving...' : 'Add to project'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Saved Music & SFX Library */}
      {savedTracks.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-[#F2F0EC]">Project audio library</h2>
          <div className="bg-[#111114] border border-white/[0.08] rounded-xl divide-y divide-white/[0.06]">
            {savedTracks.map((t) => (
              <div key={t.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F2F0EC] truncate">{t.title}</div>
                  <div className="text-xs text-[#6F6C65]">
                    {t.kind.toUpperCase()} · {t.source}
                  </div>
                </div>
                <audio src={t.url} controls className="h-8 w-full sm:w-72" />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
