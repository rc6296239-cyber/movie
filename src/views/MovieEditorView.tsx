import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Film,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Scissors,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BackgroundJobInfo,
  ExportJobDoc,
  MediaAssetDoc,
  NavSection,
  ProjectDoc,
  ResolutionOption,
  SceneDoc,
  TimelineAudioTrack,
  TimelineClip,
  TimelineDoc,
  TimelineSubtitle,
  TimelineTextOverlay,
} from '../types';
import { apiFetch } from '../lib/api';
import { MediaImage } from '../components/MediaImage';

interface MovieEditorViewProps {
  project: ProjectDoc | null;
  scenes: SceneDoc[];
  mediaAssets: MediaAssetDoc[];
  timeline: TimelineDoc | null;
  exportsList: ExportJobDoc[];
  defaultResolution: ResolutionOption;
  onSaveTimeline: (data: {
    title: string;
    zoom: number;
    clips: TimelineClip[];
    audioTracks: TimelineAudioTrack[];
    subtitles: TimelineSubtitle[];
    textOverlays: TimelineTextOverlay[];
  }) => Promise<void>;
  onSaveExportRecord: (record: {
    jobId: string;
    title: string;
    resolution: ResolutionOption;
    status: ExportJobDoc['status'];
    progress: number;
    outputUrl?: string;
    error?: string;
  }) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  const tenths = Math.floor((s - Math.floor(s)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}.${tenths}`;
}

export const MovieEditorView: React.FC<MovieEditorViewProps> = ({
  project,
  scenes,
  mediaAssets,
  timeline,
  exportsList,
  defaultResolution,
  onSaveTimeline,
  onSaveExportRecord,
  onNavigate,
}) => {
  const [clips, setClips] = useState<TimelineClip[]>([]);
  const [audioTracks, setAudioTracks] = useState<TimelineAudioTrack[]>([]);
  const [subtitles, setSubtitles] = useState<TimelineSubtitle[]>([]);
  const [textOverlays, setTextOverlays] = useState<TimelineTextOverlay[]>([]);
  const [zoom, setZoom] = useState(1);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [resolution, setResolution] = useState<ResolutionOption>(defaultResolution);
  const [inspectorTab, setInspectorTab] = useState<'clip' | 'audio' | 'subtitles' | 'overlays'>('clip');
  const [renderJob, setRenderJob] = useState<BackgroundJobInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);

  // Subtitle / overlay form inputs
  const [newSubText, setNewSubText] = useState('');
  const [newOverlayText, setNewOverlayText] = useState('');
  const [newOverlayPos, setNewOverlayPos] = useState<'top' | 'center' | 'bottom'>('bottom');

  const audioElementsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef<number>(0);

  useEffect(() => {
    setClips(timeline?.clips || []);
    setAudioTracks(timeline?.audioTracks || []);
    setSubtitles(timeline?.subtitles || []);
    setTextOverlays(timeline?.textOverlays || []);
    setZoom(timeline?.zoom || 1);
    setSelectedClipId(timeline?.clips?.[0]?.id || null);
    setPlayheadSec(0);
    setPlaying(false);
  }, [project?.id, timeline?.id]);

  // Compute clip offsets
  const clipRanges = useMemo(() => {
    let cursor = 0;
    return clips.map((clip) => {
      const start = cursor;
      const end = cursor + clip.durationSec;
      cursor = end;
      return { clip, start, end };
    });
  }, [clips]);

  const totalDuration = useMemo(() => {
    const endOfClips = clipRanges.length ? clipRanges[clipRanges.length - 1].end : 0;
    const endOfAudio = audioTracks.reduce((m, t) => Math.max(m, t.startSec + t.durationSec), 0);
    return Math.max(endOfClips, endOfAudio, 1);
  }, [clipRanges, audioTracks]);

  // Active clip, subtitle, overlay at playhead
  const activeEntry = useMemo(() => {
    return clipRanges.find((r) => playheadSec >= r.start && playheadSec < r.end) || clipRanges[0] || null;
  }, [clipRanges, playheadSec]);

  const activeSubtitle = useMemo(() => {
    return subtitles.find((s) => playheadSec >= s.startSec && playheadSec <= s.endSec) || null;
  }, [subtitles, playheadSec]);

  const activeOverlay = useMemo(() => {
    return textOverlays.find((o) => playheadSec >= o.startSec && playheadSec <= o.endSec) || null;
  }, [textOverlays, playheadSec]);

  // Real playback clock + audio synchronization
  useEffect(() => {
    if (!playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      audioElementsRef.current.forEach((el) => el.pause());
      return;
    }
    lastTickRef.current = performance.now();

    const step = (now: number) => {
      const dt = (now - lastTickRef.current) / 1000;
      lastTickRef.current = now;
      setPlayheadSec((prev) => {
        const next = prev + dt;
        if (next >= totalDuration) {
          setPlaying(false);
          return 0;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, totalDuration]);

  // Sync audio elements to playhead
  useEffect(() => {
    audioTracks.forEach((track) => {
      const el = audioElementsRef.current.get(track.id);
      if (!el) return;
      el.volume = Math.max(0, Math.min(1, track.volume));
      const inRange = playheadSec >= track.startSec && playheadSec < track.startSec + track.durationSec;
      if (playing && inRange) {
        const target = playheadSec - track.startSec;
        if (Math.abs(el.currentTime - target) > 0.35) {
          el.currentTime = Math.max(0, target);
        }
        if (el.paused) {
          el.play().catch(() => {});
        }
      } else if (!el.paused) {
        el.pause();
      }
    });
  }, [playing, playheadSec, audioTracks]);

  // Poll active FFmpeg render job
  useEffect(() => {
    if (!renderJob || (renderJob.status !== 'queued' && renderJob.status !== 'running') || !project) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const res = await apiFetch<{ job: BackgroundJobInfo }>(`/api/jobs/${renderJob.id}`);
        const next = res.job;
        setRenderJob(next);
        if (next.status === 'completed' || next.status === 'failed') {
          await onSaveExportRecord({
            jobId: next.id,
            title: next.title,
            resolution,
            status: next.status === 'completed' ? 'completed' : 'failed',
            progress: next.progress,
            outputUrl: next.outputUrl,
            error: next.error,
          });
          setNotice({
            kind: next.status === 'completed' ? 'info' : 'error',
            text: next.status === 'completed' ? next.message : next.error || 'Render failed.',
          });
        }
      } catch {
        // Keep polling
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [renderJob, project, resolution, onSaveExportRecord]);

  if (!project) {
    return (
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center max-w-lg mx-auto mt-8">
        <h2 className="font-display text-2xl font-medium mb-2">Select a project</h2>
        <p className="text-sm text-[#A19E96] mb-5">Open a project to edit scenes and render your final MP4 movie.</p>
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

  const audioAssets = mediaAssets.filter((m) => m.kind === 'voice' || m.kind === 'music' || m.kind === 'sfx');

  const importFromScenes = () => {
    if (!scenes.length) {
      setNotice({ kind: 'error', text: 'Create scenes in Scene Studio first.' });
      return;
    }
    const nextClips: TimelineClip[] = scenes.map((sc) => ({
      id: uid('clip'),
      sceneId: sc.id,
      sceneTitle: sc.title,
      mediaUrl: sc.videoUrl || sc.imageUrl || undefined,
      mediaKind: sc.videoUrl ? 'video' : sc.imageUrl ? 'image' : 'color',
      startOffsetSec: 0,
      durationSec: Math.max(1, Math.min(120, sc.durationSec || 5)),
      transition: 'fade',
      volume: 1,
    }));

    const nextSubs: TimelineSubtitle[] = [];
    const nextAudio: TimelineAudioTrack[] = [...audioTracks];
    let cursor = 0;
    scenes.forEach((sc) => {
      const dur = Math.max(1, Math.min(120, sc.durationSec || 5));
      if (sc.dialogue?.trim()) {
        nextSubs.push({
          id: uid('sub'),
          startSec: cursor + 0.3,
          endSec: cursor + Math.max(1.5, dur - 0.3),
          text: sc.dialogue.trim().slice(0, 140),
        });
      }
      if (sc.audioUrl && !nextAudio.some((a) => a.url === sc.audioUrl)) {
        nextAudio.push({
          id: uid('aud'),
          title: `Dialogue: ${sc.title}`,
          url: sc.audioUrl,
          kind: 'dialogue',
          startSec: cursor,
          durationSec: dur,
          volume: 1,
        });
      }
      cursor += dur;
    });

    setClips(nextClips);
    setSubtitles(nextSubs);
    setAudioTracks(nextAudio);
    setSelectedClipId(nextClips[0]?.id || null);
    setNotice({ kind: 'info', text: `Loaded ${nextClips.length} scenes into timeline.` });
  };

  const handleSplitAtPlayhead = () => {
    const entry = clipRanges.find((r) => playheadSec > r.start + 0.5 && playheadSec < r.end - 0.5);
    if (!entry) {
      setNotice({ kind: 'error', text: 'Move the playhead at least 0.5s inside a clip to split it.' });
      return;
    }
    const leftDur = Number((playheadSec - entry.start).toFixed(2));
    const rightDur = Number((entry.end - playheadSec).toFixed(2));
    const idx = clips.findIndex((c) => c.id === entry.clip.id);
    if (idx < 0) return;
    const left: TimelineClip = { ...entry.clip, durationSec: leftDur };
    const right: TimelineClip = {
      ...entry.clip,
      id: uid('clip'),
      sceneTitle: `${entry.clip.sceneTitle} (Pt 2)`,
      startOffsetSec: entry.clip.startOffsetSec + (entry.clip.mediaKind === 'video' ? leftDur : 0),
      durationSec: rightDur,
    };
    const next = [...clips];
    next.splice(idx, 1, left, right);
    setClips(next);
    setSelectedClipId(right.id);
  };

  const moveClip = (clipId: string, delta: number) => {
    const idx = clips.findIndex((c) => c.id === clipId);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= clips.length) return;
    const copy = [...clips];
    const [item] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, item);
    setClips(copy);
  };

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await onSaveTimeline({
        title: `${project.title} Master Cut`,
        zoom,
        clips,
        audioTracks,
        subtitles,
        textOverlays,
      });
      setNotice({ kind: 'info', text: 'Timeline saved to Firestore.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRenderMp4 = async () => {
    if (!clips.length) {
      setNotice({ kind: 'error', text: 'Add at least one clip to the timeline before rendering.' });
      return;
    }
    setNotice(null);
    try {
      const res = await apiFetch<{ job: BackgroundJobInfo }>('/api/render', {
        body: {
          projectId: project.id,
          title: project.title,
          resolution,
          clips: clips.map((c) => ({
            id: c.id,
            sceneTitle: c.sceneTitle,
            mediaUrl: c.mediaUrl,
            mediaKind: c.mediaKind,
            startOffsetSec: c.startOffsetSec,
            durationSec: c.durationSec,
            transition: c.transition,
            volume: c.volume,
          })),
          audioTracks: audioTracks.map((a) => ({
            id: a.id,
            url: a.url,
            startSec: a.startSec,
            durationSec: a.durationSec,
            volume: a.volume,
            kind: a.kind,
          })),
          subtitles: subtitles.map((s) => ({
            startSec: s.startSec,
            endSec: s.endSec,
            text: s.text,
          })),
        },
      });
      setRenderJob(res.job);
      await onSaveExportRecord({
        jobId: res.job.id,
        title: res.job.title,
        resolution,
        status: 'queued',
        progress: 0,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to start render.' });
    }
  };

  const selectedClip = clips.find((c) => c.id === selectedClipId) || null;
  const pxPerSec = 42 * zoom;

  // Transition opacity calculation for preview monitor
  let previewOpacity = 1;
  if (activeEntry && activeEntry.clip.transition !== 'none') {
    const localT = playheadSec - activeEntry.start;
    const remain = activeEntry.end - playheadSec;
    const fadeWindow = Math.min(0.5, activeEntry.clip.durationSec / 4);
    if (localT < fadeWindow) previewOpacity = Math.max(0.15, localT / fadeWindow);
    else if (remain < fadeWindow) previewOpacity = Math.max(0.15, remain / fadeWindow);
  }

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Movie editor</h1>
          <p className="text-sm text-[#A19E96] mt-1 font-mono tabular-nums">
            {project.title} · {clips.length} clips · Total {formatTime(totalDuration)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={importFromScenes}
            className="px-3.5 py-2 bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium rounded-lg whitespace-nowrap"
          >
            Load scenes
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save'}
          </button>
          <select
            aria-label="Export resolution"
            value={resolution}
            onChange={(e) => setResolution(e.target.value as ResolutionOption)}
            className="px-2.5 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
          >
            <option value="720p">720p HD</option>
            <option value="1080p">1080p Full HD</option>
          </select>
          <button
            type="button"
            disabled={renderJob?.status === 'running' || renderJob?.status === 'queued'}
            onClick={handleRenderMp4}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            {renderJob?.status === 'running' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
            Render MP4
          </button>
        </div>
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

      {/* Render Progress */}
      {renderJob && (renderJob.status === 'queued' || renderJob.status === 'running') && (
        <div className="bg-[#111114] border border-[#C8A45D]/40 rounded-xl p-4 space-y-2">
          <div className="flex justify-between text-xs text-[#F2E2BE]">
            <span>{renderJob.message}</span>
            <span className="font-mono tabular-nums">{renderJob.progress}%</span>
          </div>
          <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#C8A45D] transition-all duration-300"
              style={{ width: `${renderJob.progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Hidden Audio Elements synced to Playhead */}
      <div className="hidden">
        {audioTracks.map((track) => (
          <audio
            key={track.id}
            ref={(el) => {
              if (el) audioElementsRef.current.set(track.id, el);
              else audioElementsRef.current.delete(track.id);
            }}
            src={track.url}
            preload="auto"
          />
        ))}
      </div>

      {/* Preview Monitor + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Preview Monitor */}
        <div className="xl:col-span-2 bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
          <div className="aspect-video bg-black relative overflow-hidden flex items-center justify-center">
            {activeEntry ? (
              <div className="w-full h-full transition-opacity duration-75" style={{ opacity: previewOpacity }}>
                {activeEntry.clip.mediaKind === 'video' && activeEntry.clip.mediaUrl ? (
                  <video
                    src={activeEntry.clip.mediaUrl}
                    className="w-full h-full object-contain"
                    muted
                    playsInline
                  />
                ) : activeEntry.clip.mediaKind === 'image' && activeEntry.clip.mediaUrl ? (
                  <MediaImage
                    src={activeEntry.clip.mediaUrl}
                    alt={activeEntry.clip.sceneTitle}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center bg-[#0D0D10] text-[#A19E96]">
                    <div className="text-xs font-mono text-[#C8A45D] mb-1">Slate</div>
                    <div className="text-lg font-medium">{activeEntry.clip.sceneTitle}</div>
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm text-[#6F6C65]">
                Click &ldquo;Load scenes&rdquo; to populate the timeline.
              </div>
            )}

            {/* Text Overlay */}
            {activeOverlay && (
              <div
                className={`absolute left-6 right-6 text-center pointer-events-none ${
                  activeOverlay.position === 'top'
                    ? 'top-6'
                    : activeOverlay.position === 'center'
                    ? 'top-1/2 -translate-y-1/2'
                    : 'bottom-14'
                }`}
              >
                <span className="inline-block px-4 py-1.5 bg-black/70 text-[#F2F0EC] text-lg font-display font-medium rounded">
                  {activeOverlay.text}
                </span>
              </div>
            )}

            {/* Subtitle Caption */}
            {activeSubtitle && (
              <div className="absolute bottom-4 left-6 right-6 text-center pointer-events-none">
                <span className="inline-block px-3 py-1 bg-black/80 text-[#F2F0EC] text-sm rounded max-w-[90%]">
                  {activeSubtitle.text}
                </span>
              </div>
            )}
          </div>

          {/* Transport Bar */}
          <div className="px-4 py-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setPlayheadSec(0);
                }}
                aria-label="Restart"
                className="p-2 text-[#A19E96] hover:text-[#F2F0EC] rounded-lg hover:bg-white/5"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                aria-label={playing ? 'Pause' : 'Play'}
                className="p-2 bg-[#C8A45D] text-[#09090B] rounded-lg hover:bg-[#D6B672]"
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleSplitAtPlayhead}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-white/[0.06] hover:bg-white/[0.11] rounded-lg"
              >
                <Scissors className="w-3.5 h-3.5" />
                Split
              </button>
              <span className="text-xs font-mono tabular-nums text-[#A19E96] ml-2">
                {formatTime(playheadSec)} / {formatTime(totalDuration)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                aria-label="Zoom out timeline"
                className="p-1.5 text-[#A19E96] hover:text-[#F2F0EC] rounded hover:bg-white/5"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono tabular-nums text-[#6F6C65] w-10 text-center">
                {zoom.toFixed(1)}x
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                aria-label="Zoom in timeline"
                className="p-1.5 text-[#A19E96] hover:text-[#F2F0EC] rounded hover:bg-white/5"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Right Inspector */}
        <div className="bg-[#111114] border border-white/[0.08] rounded-xl flex flex-col max-h-[500px]">
          <div className="flex items-center gap-1 px-2 py-2 border-b border-white/[0.08]">
            {(
              [
                ['clip', 'Clip'],
                ['audio', 'Audio'],
                ['subtitles', 'Subtitles'],
                ['overlays', 'Titles'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setInspectorTab(id)}
                className={`px-2.5 py-1.5 text-xs rounded-md transition-colors ${
                  inspectorTab === id
                    ? 'bg-[#C8A45D]/15 text-[#F2E2BE] font-medium'
                    : 'text-[#A19E96] hover:text-[#F2F0EC]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="p-4 overflow-y-auto flex-1 space-y-4 text-xs">
            {inspectorTab === 'clip' && (
              selectedClip ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[#A19E96] mb-1">Clip title</label>
                    <input
                      type="text"
                      value={selectedClip.sceneTitle}
                      onChange={(e) =>
                        setClips((prev) =>
                          prev.map((c) => (c.id === selectedClip.id ? { ...c, sceneTitle: e.target.value } : c))
                        )
                      }
                      className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[#F2F0EC]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[#A19E96] mb-1">Duration (s)</label>
                      <input
                        type="number"
                        step={0.5}
                        min={0.5}
                        max={300}
                        value={selectedClip.durationSec}
                        onChange={(e) =>
                          setClips((prev) =>
                            prev.map((c) =>
                              c.id === selectedClip.id
                                ? { ...c, durationSec: Math.max(0.5, Number(e.target.value) || 1) }
                                : c
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded font-mono tabular-nums text-[#F2F0EC]"
                      />
                    </div>
                    <div>
                      <label className="block text-[#A19E96] mb-1">Trim in (s)</label>
                      <input
                        type="number"
                        step={0.5}
                        min={0}
                        max={300}
                        value={selectedClip.startOffsetSec}
                        onChange={(e) =>
                          setClips((prev) =>
                            prev.map((c) =>
                              c.id === selectedClip.id
                                ? { ...c, startOffsetSec: Math.max(0, Number(e.target.value) || 0) }
                                : c
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded font-mono tabular-nums text-[#F2F0EC]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[#A19E96] mb-1">Transition</label>
                    <select
                      value={selectedClip.transition}
                      onChange={(e) =>
                        setClips((prev) =>
                          prev.map((c) =>
                            c.id === selectedClip.id
                              ? { ...c, transition: e.target.value as TimelineClip['transition'] }
                              : c
                          )
                        )
                      }
                      className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[#F2F0EC]"
                    >
                      <option value="none">Hard Cut</option>
                      <option value="fade">Fade In / Out</option>
                      <option value="dip-black">Dip to Black</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => moveClip(selectedClip.id, -1)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white/5 hover:bg-white/10 rounded"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" /> Earlier
                    </button>
                    <button
                      type="button"
                      onClick={() => moveClip(selectedClip.id, 1)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white/5 hover:bg-white/10 rounded"
                    >
                      Later <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setClips((prev) => prev.filter((c) => c.id !== selectedClip.id));
                        setSelectedClipId(null);
                      }}
                      className="ml-auto p-1.5 text-[#F87171] hover:bg-white/5 rounded"
                      aria-label="Remove clip"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-[#6F6C65]">Select a clip on the timeline to trim, reorder, or change transitions.</p>
              )
            )}

            {inspectorTab === 'audio' && (
              <div className="space-y-3">
                <div className="text-[#A19E96]">Add from project library</div>
                {audioAssets.length === 0 ? (
                  <p className="text-[#6F6C65]">Generate dialogue in Voice Studio or ambience in Music Studio first.</p>
                ) : (
                  <div className="space-y-1.5">
                    {audioAssets.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() =>
                          setAudioTracks((prev) => [
                            ...prev,
                            {
                              id: uid('aud'),
                              title: a.title,
                              url: a.url,
                              kind: a.kind === 'voice' ? 'dialogue' : a.kind === 'sfx' ? 'sfx' : 'music',
                              startSec: Number(playheadSec.toFixed(1)),
                              durationSec: a.durationSec || 10,
                              volume: a.kind === 'music' ? 0.35 : 0.9,
                            },
                          ])
                        }
                        className="w-full flex items-center justify-between px-2.5 py-2 bg-white/[0.04] hover:bg-white/[0.09] rounded text-left"
                      >
                        <span className="truncate">{a.title}</span>
                        <Plus className="w-3.5 h-3.5 text-[#C8A45D] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
                {audioTracks.length > 0 && (
                  <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                    {audioTracks.map((t) => (
                      <div key={t.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[#F2F0EC]">{t.title}</span>
                          <button
                            type="button"
                            onClick={() => setAudioTracks((prev) => prev.filter((x) => x.id !== t.id))}
                            className="text-[#F87171]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex items-center gap-2 font-mono tabular-nums text-[#6F6C65]">
                          <span>@{t.startSec}s</span>
                          <input
                            type="range"
                            min={0}
                            max={1.5}
                            step={0.05}
                            value={t.volume}
                            onChange={(e) =>
                              setAudioTracks((prev) =>
                                prev.map((x) => (x.id === t.id ? { ...x, volume: Number(e.target.value) } : x))
                              )
                            }
                            className="flex-1 accent-[#C8A45D]"
                          />
                          <span>{Math.round(t.volume * 100)}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {inspectorTab === 'subtitles' && (
              <div className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSubText}
                    onChange={(e) => setNewSubText(e.target.value)}
                    placeholder="Subtitle at playhead..."
                    className="flex-1 px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[#F2F0EC]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newSubText.trim()) return;
                      setSubtitles((prev) => [
                        ...prev,
                        {
                          id: uid('sub'),
                          startSec: Number(playheadSec.toFixed(1)),
                          endSec: Number((playheadSec + 3).toFixed(1)),
                          text: newSubText.trim(),
                        },
                      ]);
                      setNewSubText('');
                    }}
                    className="px-2.5 py-1.5 bg-[#C8A45D] text-[#09090B] font-semibold rounded"
                  >
                    Add
                  </button>
                </div>
                <div className="space-y-2">
                  {subtitles.map((s) => (
                    <div key={s.id} className="p-2 bg-white/[0.03] rounded space-y-1">
                      <div className="flex justify-between text-[#6F6C65] font-mono tabular-nums">
                        <span>{s.startSec}s - {s.endSec}s</span>
                        <button
                          type="button"
                          onClick={() => setSubtitles((prev) => prev.filter((x) => x.id !== s.id))}
                          className="text-[#F87171]"
                        >
                          Remove
                        </button>
                      </div>
                      <div className="text-[#F2F0EC]">{s.text}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {inspectorTab === 'overlays' && (
              <div className="space-y-3">
                <div className="space-y-2">
                  <input
                    type="text"
                    value={newOverlayText}
                    onChange={(e) => setNewOverlayText(e.target.value)}
                    placeholder="Title card text..."
                    className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[#F2F0EC]"
                  />
                  <div className="flex gap-2">
                    <select
                      value={newOverlayPos}
                      onChange={(e) => setNewOverlayPos(e.target.value as 'top' | 'center' | 'bottom')}
                      className="flex-1 px-2 py-1.5 bg-[#09090B] border border-white/10 rounded text-[#F2F0EC]"
                    >
                      <option value="top">Top</option>
                      <option value="center">Center</option>
                      <option value="bottom">Bottom</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newOverlayText.trim()) return;
                        setTextOverlays((prev) => [
                          ...prev,
                          {
                            id: uid('ovl'),
                            text: newOverlayText.trim(),
                            startSec: Number(playheadSec.toFixed(1)),
                            endSec: Number((playheadSec + 3).toFixed(1)),
                            position: newOverlayPos,
                          },
                        ]);
                        setNewOverlayText('');
                      }}
                      className="px-3 py-1.5 bg-[#C8A45D] text-[#09090B] font-semibold rounded"
                    >
                      Add title
                    </button>
                  </div>
                </div>
                {textOverlays.map((o) => (
                  <div key={o.id} className="p-2 bg-white/[0.03] rounded flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[#F2F0EC] truncate">{o.text}</div>
                      <div className="text-[#6F6C65] font-mono tabular-nums">
                        {o.position} · {o.startSec}s-{o.endSec}s
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTextOverlays((prev) => prev.filter((x) => x.id !== o.id))}
                      className="text-[#F87171]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Track Timeline */}
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden">
        <div className="overflow-x-auto p-4 space-y-3">
          <div style={{ minWidth: Math.max(680, totalDuration * pxPerSec + 140) }} className="space-y-2.5">
            {/* Scrubber Ruler */}
            <div className="flex items-center gap-3">
              <div className="w-24 text-[11px] text-[#6F6C65] shrink-0">Playhead</div>
              <input
                type="range"
                min={0}
                max={totalDuration}
                step={0.1}
                value={playheadSec}
                onChange={(e) => setPlayheadSec(Number(e.target.value))}
                style={{ width: Math.max(520, totalDuration * pxPerSec) }}
                className="accent-[#C8A45D]"
              />
            </div>

            {/* Video Track */}
            <div className="flex items-stretch gap-3">
              <div className="w-24 text-xs text-[#A19E96] flex items-center shrink-0">Video</div>
              <div className="flex items-center gap-1 min-h-[54px]">
                {clipRanges.map(({ clip }) => (
                  <button
                    key={clip.id}
                    type="button"
                    onClick={() => setSelectedClipId(clip.id)}
                    style={{ width: Math.max(68, clip.durationSec * pxPerSec) }}
                    className={`h-[52px] px-2.5 rounded-lg border text-left overflow-hidden flex flex-col justify-center shrink-0 transition-colors ${
                      selectedClipId === clip.id
                        ? 'bg-[#C8A45D]/22 border-[#C8A45D] text-[#F5E9CE]'
                        : 'bg-[#1B1B21] border-white/10 text-[#F2F0EC] hover:border-white/25'
                    }`}
                  >
                    <span className="text-xs font-medium truncate">{clip.sceneTitle}</span>
                    <span className="text-[10px] font-mono tabular-nums text-[#A19E96]">
                      {clip.durationSec}s · {clip.mediaKind}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Audio Tracks */}
            <div className="flex items-stretch gap-3">
              <div className="w-24 text-xs text-[#A19E96] flex items-center shrink-0">Audio</div>
              <div
                className="relative h-10 bg-white/[0.02] rounded-lg"
                style={{ width: Math.max(520, totalDuration * pxPerSec) }}
              >
                {audioTracks.map((t) => (
                  <div
                    key={t.id}
                    style={{
                      left: t.startSec * pxPerSec,
                      width: Math.max(56, t.durationSec * pxPerSec),
                    }}
                    className={`absolute top-1 bottom-1 px-2 rounded flex items-center text-[11px] truncate border ${
                      t.kind === 'dialogue'
                        ? 'bg-[#1E3A5F]/60 border-[#60A5FA]/40 text-[#DBEAFE]'
                        : 'bg-[#2E2616] border-[#C8A45D]/40 text-[#F2E2BE]'
                    }`}
                  >
                    {t.title}
                  </div>
                ))}
              </div>
            </div>

            {/* Subtitle Track */}
            <div className="flex items-stretch gap-3">
              <div className="w-24 text-xs text-[#A19E96] flex items-center shrink-0">Subtitles</div>
              <div
                className="relative h-8 bg-white/[0.02] rounded-lg"
                style={{ width: Math.max(520, totalDuration * pxPerSec) }}
              >
                {subtitles.map((s) => (
                  <div
                    key={s.id}
                    style={{
                      left: s.startSec * pxPerSec,
                      width: Math.max(44, (s.endSec - s.startSec) * pxPerSec),
                    }}
                    className="absolute top-1 bottom-1 px-2 rounded bg-white/10 text-[10px] text-[#E5E2DC] flex items-center truncate"
                  >
                    {s.text}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Rendered Exports History */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#F2F0EC]">Exported MP4 renders</h2>
        {exportsList.length === 0 ? (
          <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 text-xs text-[#6F6C65]">
            Completed FFmpeg MP4 renders will appear here with direct download links.
          </div>
        ) : (
          <div className="bg-[#111114] border border-white/[0.08] rounded-xl divide-y divide-white/[0.06]">
            {exportsList.map((exp) => (
              <div key={exp.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-[#F2F0EC]">{exp.title}</div>
                  <div className="text-xs text-[#6F6C65] font-mono tabular-nums">
                    {exp.resolution} · {exp.status} ({exp.progress}%)
                    {exp.error ? ` · ${exp.error}` : ''}
                  </div>
                </div>
                {exp.status === 'completed' && exp.outputUrl && (
                  <div className="flex items-center gap-3">
                    <video src={exp.outputUrl} controls className="h-16 rounded border border-white/10 bg-black" />
                    <a
                      href={exp.outputUrl}
                      download={`${project.title.replace(/\s+/g, '_')}_${exp.resolution}.mp4`}
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#C8A45D] text-[#09090B] text-xs font-semibold rounded-lg whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download MP4
                    </a>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
