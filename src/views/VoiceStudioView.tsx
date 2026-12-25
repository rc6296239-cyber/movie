import React, { useState } from 'react';
import { Download, Loader2, Mic } from 'lucide-react';
import type {
  CharacterDoc,
  MediaAssetDoc,
  MovieLanguage,
  NavSection,
  ProjectDoc,
  SceneDoc,
  VoiceName,
} from '../types';
import { apiFetch } from '../lib/api';

interface VoiceStudioViewProps {
  project: ProjectDoc | null;
  characters: CharacterDoc[];
  scenes: SceneDoc[];
  mediaAssets: MediaAssetDoc[];
  onRecordAsset: (asset: {
    kind: 'voice';
    title: string;
    mimeType: string;
    url: string;
    source: 'ai-generated';
    sceneId?: string;
    characterId?: string;
    sizeBytes?: number;
  }) => Promise<void>;
  onAttachSceneAudio: (sceneId: string, audioUrl: string) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

const VOICES: VoiceName[] = ['Kore', 'Charon', 'Puck', 'Fenrir', 'Zephyr'];
const LANGUAGES: MovieLanguage[] = ['English', 'Telugu', 'Hindi'];

export const VoiceStudioView: React.FC<VoiceStudioViewProps> = ({
  project,
  characters,
  scenes,
  mediaAssets,
  onRecordAsset,
  onAttachSceneAudio,
  onNavigate,
}) => {
  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [selectedSceneId, setSelectedSceneId] = useState<string>('');
  const [voice, setVoice] = useState<VoiceName>('Kore');
  const [language, setLanguage] = useState<MovieLanguage>(project?.language || 'English');
  const [style, setStyle] = useState('Measured, emotionally grounded cinema performance');
  const [expressive, setExpressive] = useState(false);
  const [dialogue, setDialogue] = useState('');
  const [generating, setGenerating] = useState(false);
  const [latestAudio, setLatestAudio] = useState<{ url: string; label: string; model: string } | null>(null);
  const [error, setError] = useState('');

  if (!project) {
    return (
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center max-w-lg mx-auto mt-8">
        <h2 className="font-display text-2xl font-medium mb-2">Select a project</h2>
        <p className="text-sm text-[#A19E96] mb-5">Open a project to generate character dialogue audio.</p>
        <button
          type="button"
          onClick={() => onNavigate('projects')}
          className="px-5 py-2.5 bg-[#C8A45D] text-[#09090B] text-sm font-semibold rounded-lg"
        >
          Go to Projects
        </button>
      </div>
    );
  }

  const voiceClips = mediaAssets.filter((m) => m.kind === 'voice');

  const handleCharacterChange = (charId: string) => {
    setSelectedCharId(charId);
    const ch = characters.find((c) => c.id === charId);
    if (ch) {
      setVoice(ch.voiceName);
      setLanguage(ch.language);
      if (ch.voiceDescription) setStyle(ch.voiceDescription);
    }
  };

  const handleSceneChange = (sceneId: string) => {
    setSelectedSceneId(sceneId);
    const sc = scenes.find((s) => s.id === sceneId);
    if (sc?.dialogue && !dialogue.trim()) {
      setDialogue(sc.dialogue);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialogue.trim()) {
      setError('Enter dialogue text to synthesize.');
      return;
    }
    setError('');
    setGenerating(true);
    try {
      const res = await apiFetch<{ url: string; mimeType: string; sizeBytes: number; model: string }>(
        '/api/ai/voice',
        {
          body: {
            projectId: project.id,
            text: dialogue.trim(),
            voice,
            language,
            style,
            expressive,
          },
        }
      );

      const charName = characters.find((c) => c.id === selectedCharId)?.name || voice;
      const label = `${charName} (${language})`;
      setLatestAudio({ url: res.url, label, model: res.model });
      await onRecordAsset({
        kind: 'voice',
        title: `Dialogue: ${label}`,
        mimeType: res.mimeType,
        url: res.url,
        source: 'ai-generated',
        sceneId: selectedSceneId || undefined,
        characterId: selectedCharId || undefined,
        sizeBytes: res.sizeBytes,
      });
      if (selectedSceneId) {
        await onAttachSceneAudio(selectedSceneId, res.url);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speech synthesis failed.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Voice studio</h1>
        <p className="text-sm text-[#A19E96] mt-1">
          Generate character dialogue WAV clips in English, Hindi, or Telugu using authorized Google voices.
        </p>
      </div>

      {error && (
        <div className="text-sm text-[#FCA5A5] bg-[#7F1D1D]/25 border border-[#DC2626]/40 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleGenerate} className="lg:col-span-2 bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#A19E96] mb-1">Character mapping</label>
              <select
                value={selectedCharId}
                onChange={(e) => handleCharacterChange(e.target.value)}
                className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
              >
                <option value="">Custom voice (no character)</option>
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.voiceName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A19E96] mb-1">Attach to scene (optional)</label>
              <select
                value={selectedSceneId}
                onChange={(e) => handleSceneChange(e.target.value)}
                className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
              >
                <option value="">Standalone clip</option>
                {scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    Scene {s.sceneNumber}: {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A19E96] mb-1">Authorized voice</label>
              <select
                value={voice}
                onChange={(e) => setVoice(e.target.value as VoiceName)}
                className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
              >
                {VOICES.map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#A19E96] mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as MovieLanguage)}
                className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
              >
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#A19E96] mb-1">Performance direction</label>
            <input
              type="text"
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
            />
          </div>

          <div>
            <label className="block text-xs text-[#A19E96] mb-1">Dialogue line(s)</label>
            <textarea
              rows={5}
              maxLength={4000}
              value={dialogue}
              onChange={(e) => setDialogue(e.target.value)}
              placeholder="Write dialogue in English, Telugu, or Hindi..."
              className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] leading-relaxed"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#A19E96] cursor-pointer">
            <input
              type="checkbox"
              checked={expressive}
              onChange={(e) => setExpressive(e.target.checked)}
              className="rounded border-white/20 bg-[#09090B] accent-[#C8A45D]"
            />
            <span>Use expressive screenplay TTS model (<span className="font-mono">gemini-3.8-flash-tts</span>)</span>
          </label>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={generating}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] text-sm font-semibold rounded-lg"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic className="w-4 h-4" />}
              {generating ? 'Generating speech...' : 'Generate voice clip'}
            </button>
          </div>

          {latestAudio && (
            <div className="pt-4 border-t border-white/[0.08] space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#F2F0EC] font-medium">{latestAudio.label}</span>
                <a
                  href={latestAudio.url}
                  download={`${latestAudio.label.replace(/\s+/g, '_')}.wav`}
                  className="inline-flex items-center gap-1 text-[#C8A45D] hover:text-[#D6B672]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download WAV
                </a>
              </div>
              <audio src={latestAudio.url} controls className="w-full" />
              <div className="text-[11px] text-[#6F6C65] font-mono">Model: {latestAudio.model}</div>
            </div>
          )}
        </form>

        {/* Saved Clips */}
        <aside className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#F2F0EC]">Saved dialogue clips</h2>
          {voiceClips.length === 0 ? (
            <p className="text-xs text-[#6F6C65]">Generated voice clips for this project will appear here.</p>
          ) : (
            <div className="space-y-3">
              {voiceClips.map((clip) => (
                <div key={clip.id} className="pb-3 border-b border-white/[0.06] last:border-0 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F2F0EC] truncate">{clip.title}</span>
                    <a
                      href={clip.url}
                      download={`${clip.title}.wav`}
                      className="text-xs text-[#C8A45D] shrink-0"
                    >
                      WAV
                    </a>
                  </div>
                  <audio src={clip.url} controls className="w-full h-8" />
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
