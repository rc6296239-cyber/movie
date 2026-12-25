import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Save, Upload } from 'lucide-react';
import type {
  CharacterDoc,
  MovieGenre,
  MovieLanguage,
  NavSection,
  ProjectDoc,
  SceneDoc,
  StoryDoc,
} from '../types';
import { apiFetch, uploadProjectFile } from '../lib/api';
import { ConfirmModal } from '../components/ConfirmModal';

interface StoryStudioViewProps {
  project: ProjectDoc | null;
  story: StoryDoc | null;
  onSaveStory: (data: {
    rawStory: string;
    enhancedStory: string;
    screenplay: string;
    plotTwists: string;
    notes: string;
    manualEdited: boolean;
  }) => Promise<void>;
  onUpdateProjectConfig: (patch: {
    genre: MovieGenre;
    language: MovieLanguage;
    targetDurationMin: number;
    audience: string;
    style: string;
  }) => Promise<void>;
  onExtractedCharacters: (chars: Array<Partial<CharacterDoc>>) => Promise<void>;
  onExtractedScenes: (scenes: Array<Partial<SceneDoc>>) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

type EditorTab = 'raw' | 'enhanced' | 'screenplay' | 'twists' | 'notes';

export const StoryStudioView: React.FC<StoryStudioViewProps> = ({
  project,
  story,
  onSaveStory,
  onUpdateProjectConfig,
  onExtractedCharacters,
  onExtractedScenes,
  onNavigate,
}) => {
  const [tab, setTab] = useState<EditorTab>('raw');
  const [rawStory, setRawStory] = useState('');
  const [enhancedStory, setEnhancedStory] = useState('');
  const [screenplay, setScreenplay] = useState('');
  const [plotTwists, setPlotTwists] = useState('');
  const [notes, setNotes] = useState('');
  const [manualEdited, setManualEdited] = useState(false);

  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [pendingOverwrite, setPendingOverwrite] = useState<{
    target: 'raw' | 'enhanced' | 'screenplay' | 'twists';
    label: string;
    nextText: string;
  } | null>(null);

  const dirtyRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRawStory(story?.rawStory || '');
    setEnhancedStory(story?.enhancedStory || '');
    setScreenplay(story?.screenplay || '');
    setPlotTwists(story?.plotTwists || '');
    setNotes(story?.notes || '');
    setManualEdited(Boolean(story?.manualEdited));
    dirtyRef.current = false;
    setSaveState('idle');
  }, [project?.id, story?.id]);

  // Debounced autosave (>= 1.8s)
  useEffect(() => {
    if (!project || !dirtyRef.current) return;
    const timer = window.setTimeout(async () => {
      try {
        setSaveState('saving');
        await onSaveStory({
          rawStory,
          enhancedStory,
          screenplay,
          plotTwists,
          notes,
          manualEdited,
        });
        dirtyRef.current = false;
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [rawStory, enhancedStory, screenplay, plotTwists, notes, manualEdited, project, onSaveStory]);

  if (!project) {
    return (
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center max-w-lg mx-auto mt-8">
        <h2 className="font-display text-2xl font-medium mb-2">Select a project</h2>
        <p className="text-sm text-[#A19E96] mb-5">
          Create or choose a movie project to write your story and generate screenplays.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('create')}
          className="px-5 py-2.5 bg-[#C8A45D] text-[#09090B] text-sm font-semibold rounded-lg"
        >
          Create Movie
        </button>
      </div>
    );
  }

  const handleManualSave = async () => {
    setSaveState('saving');
    try {
      await onSaveStory({
        rawStory,
        enhancedStory,
        screenplay,
        plotTwists,
        notes,
        manualEdited,
      });
      dirtyRef.current = false;
      setSaveState('saved');
    } catch (err) {
      setSaveState('error');
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    }
  };

  const applyGeneratedText = (
    target: 'raw' | 'enhanced' | 'screenplay' | 'twists',
    label: string,
    nextText: string
  ) => {
    const existing =
      target === 'raw'
        ? rawStory
        : target === 'enhanced'
        ? enhancedStory
        : target === 'screenplay'
        ? screenplay
        : plotTwists;

    if (existing.trim().length > 0 && manualEdited) {
      setPendingOverwrite({ target, label, nextText });
      return;
    }

    commitOverwrite(target, nextText);
  };

  const commitOverwrite = (target: 'raw' | 'enhanced' | 'screenplay' | 'twists', nextText: string) => {
    if (target === 'raw') {
      setRawStory(nextText);
      setTab('raw');
    } else if (target === 'enhanced') {
      setEnhancedStory(nextText);
      setTab('enhanced');
    } else if (target === 'screenplay') {
      setScreenplay(nextText);
      setTab('screenplay');
    } else {
      setPlotTwists(nextText);
      setTab('twists');
    }
    dirtyRef.current = true;
    setManualEdited(false);
  };

  const runAiAction = async (
    action:
      | 'improve_story'
      | 'expand_story'
      | 'generate_screenplay'
      | 'create_scenes'
      | 'write_dialogues'
      | 'identify_characters'
      | 'plot_twists'
      | 'scene_descriptions',
    label: string
  ) => {
    const source = rawStory.trim() || enhancedStory.trim() || screenplay.trim();
    if (source.length < 10) {
      setMessage({ kind: 'error', text: 'Write or upload at least a short story premise first.' });
      return;
    }
    setMessage(null);
    setAiBusy(action);
    try {
      if (action === 'identify_characters') {
        const res = await apiFetch<{ characters: Array<Partial<CharacterDoc>> }>('/api/ai/story', {
          body: {
            action,
            storyText: source,
            screenplayText: screenplay,
            genre: project.genre,
            language: project.language,
            durationMin: project.targetDurationMin,
            audience: project.audience,
            style: project.style,
            format: project.format,
          },
        });
        await onExtractedCharacters(res.characters || []);
        setMessage({
          kind: 'info',
          text: `Identified ${res.characters?.length || 0} characters. Open Character Studio to review and generate portraits.`,
        });
        return;
      }

      if (action === 'create_scenes') {
        const res = await apiFetch<{ scenes: Array<Partial<SceneDoc>> }>('/api/ai/story', {
          body: {
            action,
            storyText: source,
            screenplayText: screenplay,
            genre: project.genre,
            language: project.language,
            durationMin: project.targetDurationMin,
            audience: project.audience,
            style: project.style,
            format: project.format,
          },
        });
        await onExtractedScenes(res.scenes || []);
        setMessage({
          kind: 'info',
          text: `Created ${res.scenes?.length || 0} scenes. Open Scene Studio to edit, reorder, and generate visuals.`,
        });
        return;
      }

      const res = await apiFetch<{ text: string }>('/api/ai/story', {
        body: {
          action,
          storyText: source,
          screenplayText: screenplay,
          genre: project.genre,
          language: project.language,
          durationMin: project.targetDurationMin,
          audience: project.audience,
          style: project.style,
          format: project.format,
        },
      });

      if (action === 'improve_story' || action === 'expand_story') {
        applyGeneratedText('enhanced', label, res.text);
      } else if (action === 'generate_screenplay' || action === 'write_dialogues' || action === 'scene_descriptions') {
        const combined =
          action === 'generate_screenplay'
            ? res.text
            : `${screenplay ? `${screenplay}\n\n` : ''}${res.text}`;
        applyGeneratedText('screenplay', label, action === 'generate_screenplay' ? res.text : combined);
      } else if (action === 'plot_twists') {
        applyGeneratedText('twists', label, res.text);
      }
      setMessage({ kind: 'info', text: `${label} completed using live Gemini API.` });
    } catch (err) {
      setMessage({
        kind: 'error',
        text: err instanceof Error ? err.message : `${label} failed.`,
      });
    } finally {
      setAiBusy(null);
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await uploadProjectFile(project.id, file);
      if (uploaded.text) {
        if (rawStory.trim()) {
          setPendingOverwrite({ target: 'raw', label: 'Import document', nextText: uploaded.text });
        } else {
          setRawStory(uploaded.text);
          dirtyRef.current = true;
          setManualEdited(true);
        }
        setMessage({ kind: 'info', text: `Loaded text from ${uploaded.originalName || file.name}.` });
      }
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : 'Document import failed.' });
    } finally {
      e.target.value = '';
    }
  };

  const activeValue =
    tab === 'raw'
      ? rawStory
      : tab === 'enhanced'
      ? enhancedStory
      : tab === 'screenplay'
      ? screenplay
      : tab === 'twists'
      ? plotTwists
      : notes;

  const handleTextChange = (val: string) => {
    dirtyRef.current = true;
    if (tab === 'raw') {
      setRawStory(val);
      setManualEdited(true);
    } else if (tab === 'enhanced') {
      setEnhancedStory(val);
      setManualEdited(true);
    } else if (tab === 'screenplay') {
      setScreenplay(val);
      setManualEdited(true);
    } else if (tab === 'twists') {
      setPlotTwists(val);
    } else {
      setNotes(val);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Story studio</h1>
          <p className="text-sm text-[#A19E96] mt-1">
            {project.title} · {project.genre} · {project.language} ·{' '}
            {saveState === 'saving'
              ? 'Saving...'
              : saveState === 'saved'
              ? 'Saved'
              : saveState === 'error'
              ? 'Save error'
              : 'Autosave enabled'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,text/plain,text/markdown"
            onChange={handleUploadDoc}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Import .txt/.md
          </button>
          <button
            type="button"
            onClick={handleManualSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
        </div>
      </div>

      {message && (
        <div
          className={`text-sm rounded-lg px-4 py-3 border ${
            message.kind === 'error'
              ? 'bg-[#7F1D1D]/25 border-[#DC2626]/40 text-[#FCA5A5]'
              : 'bg-[#C8A45D]/10 border-[#C8A45D]/30 text-[#F2E2BE]'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Story Settings Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 bg-[#111114] border border-white/[0.08] rounded-xl p-4">
        <div>
          <label className="block text-[11px] text-[#6F6C65] mb-1">Genre</label>
          <select
            value={project.genre}
            onChange={(e) =>
              onUpdateProjectConfig({
                genre: e.target.value as MovieGenre,
                language: project.language,
                targetDurationMin: project.targetDurationMin,
                audience: project.audience,
                style: project.style,
              })
            }
            className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-xs text-[#F2F0EC]"
          >
            {['Science Fiction', 'Thriller', 'Fantasy', 'Action', 'Horror', 'Romance', 'Comedy', 'Drama'].map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-[#6F6C65] mb-1">Language</label>
          <select
            value={project.language}
            onChange={(e) =>
              onUpdateProjectConfig({
                genre: project.genre,
                language: e.target.value as MovieLanguage,
                targetDurationMin: project.targetDurationMin,
                audience: project.audience,
                style: project.style,
              })
            }
            className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-xs text-[#F2F0EC]"
          >
            {['English', 'Telugu', 'Hindi'].map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-[#6F6C65] mb-1">Duration (min)</label>
          <input
            type="number"
            min={1}
            max={240}
            value={project.targetDurationMin}
            onChange={(e) =>
              onUpdateProjectConfig({
                genre: project.genre,
                language: project.language,
                targetDurationMin: Number(e.target.value) || 5,
                audience: project.audience,
                style: project.style,
              })
            }
            className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-xs text-[#F2F0EC] font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[11px] text-[#6F6C65] mb-1">Audience</label>
          <input
            type="text"
            defaultValue={project.audience}
            onBlur={(e) =>
              onUpdateProjectConfig({
                genre: project.genre,
                language: project.language,
                targetDurationMin: project.targetDurationMin,
                audience: e.target.value || 'General',
                style: project.style,
              })
            }
            className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-xs text-[#F2F0EC]"
          />
        </div>
        <div className="col-span-2 md:col-span-1">
          <label className="block text-[11px] text-[#6F6C65] mb-1">Style</label>
          <input
            type="text"
            defaultValue={project.style}
            onBlur={(e) =>
              onUpdateProjectConfig({
                genre: project.genre,
                language: project.language,
                targetDurationMin: project.targetDurationMin,
                audience: project.audience,
                style: e.target.value || 'Realistic Cinematic',
              })
            }
            className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-xs text-[#F2F0EC]"
          />
        </div>
      </div>

      {/* Main Editor Split */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
        <div className="xl:col-span-3 bg-[#111114] border border-white/[0.08] rounded-xl flex flex-col">
          <div className="flex items-center gap-1 px-3 py-2 border-b border-white/[0.08] overflow-x-auto">
            {(
              [
                ['raw', 'Raw Story'],
                ['enhanced', 'Enhanced Story'],
                ['screenplay', 'Screenplay'],
                ['twists', 'Plot Twists'],
                ['notes', 'Director Notes'],
              ] as Array<[EditorTab, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3 py-1.5 text-xs rounded-md whitespace-nowrap transition-colors ${
                  tab === id
                    ? 'bg-[#C8A45D]/15 text-[#F2E2BE] font-medium'
                    : 'text-[#A19E96] hover:text-[#F2F0EC] hover:bg-white/[0.04]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <textarea
            value={activeValue}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder={
              tab === 'raw'
                ? 'Write or paste your original story here. Gemini actions will never overwrite manual edits without asking.'
                : tab === 'screenplay'
                ? 'Formatted screenplay (INT./EXT. sluglines, action lines, dialogue)...'
                : 'Edit or generate content using the studio actions on the right.'
            }
            className="w-full flex-1 min-h-[440px] p-5 bg-transparent text-sm text-[#F2F0EC] leading-relaxed font-sans placeholder:text-[#6F6C65] focus:outline-none resize-y"
          />
          <div className="px-5 py-2.5 border-t border-white/[0.06] flex items-center justify-between text-xs text-[#6F6C65] font-mono tabular-nums">
            <span>{activeValue.split(/\s+/).filter(Boolean).length} words</span>
            <span>{activeValue.length.toLocaleString()} chars</span>
          </div>
        </div>

        {/* AI Assistant Actions */}
        <aside className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 space-y-5 self-start">
          <div>
            <h2 className="text-sm font-semibold text-[#F2F0EC] mb-1">Gemini writing tools</h2>
            <p className="text-xs text-[#6F6C65]">
              Live model: <span className="font-mono">gemini-helium</span>
            </p>
          </div>
          <div className="space-y-2">
            {(
              [
                ['improve_story', 'Improve story'],
                ['expand_story', 'Expand story'],
                ['generate_screenplay', 'Generate screenplay'],
                ['write_dialogues', 'Write dialogues'],
                ['plot_twists', 'Generate plot twists'],
                ['scene_descriptions', 'Add scene descriptions'],
              ] as const
            ).map(([action, label]) => (
              <button
                key={action}
                type="button"
                disabled={Boolean(aiBusy)}
                onClick={() => runAiAction(action, label)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium bg-white/[0.04] hover:bg-white/[0.09] disabled:opacity-50 rounded-lg transition-colors"
              >
                <span>{label}</span>
                {aiBusy === action && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C8A45D]" />}
              </button>
            ))}
          </div>

          <div className="pt-4 border-t border-white/[0.08] space-y-2">
            <div className="text-xs text-[#A19E96] mb-2">Extract to production</div>
            <button
              type="button"
              disabled={Boolean(aiBusy)}
              onClick={() => runAiAction('identify_characters', 'Identify characters')}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold bg-[#C8A45D]/15 hover:bg-[#C8A45D]/25 text-[#F2E2BE] disabled:opacity-50 rounded-lg transition-colors"
            >
              <span>Identify characters</span>
              {aiBusy === 'identify_characters' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            </button>
            <button
              type="button"
              disabled={Boolean(aiBusy)}
              onClick={() => runAiAction('create_scenes', 'Create scenes')}
              className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-semibold bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] disabled:opacity-50 rounded-lg transition-colors"
            >
              <span>Break into scenes</span>
              {aiBusy === 'create_scenes' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            </button>
          </div>
        </aside>
      </div>

      <ConfirmModal
        open={Boolean(pendingOverwrite)}
        title="Replace existing text?"
        description={`Applying "${pendingOverwrite?.label}" will replace your manually edited text in this tab. Continue?`}
        confirmLabel="Replace text"
        onConfirm={() => {
          if (pendingOverwrite) {
            commitOverwrite(pendingOverwrite.target, pendingOverwrite.nextText);
          }
          setPendingOverwrite(null);
        }}
        onCancel={() => setPendingOverwrite(null)}
      />
    </div>
  );
};
