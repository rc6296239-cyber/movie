import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clapperboard,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Mic,
  Plus,
  ScanEye,
  ShieldAlert,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type {
  BackgroundJobInfo,
  CharacterDoc,
  CharacterReferenceDoc,
  CharacterVersionDoc,
  ConsistencyCheckDoc,
  NavSection,
  ProjectDoc,
  SceneCharacterBinding,
  SceneDoc,
  StoryDoc,
} from '../types';
import { apiFetch, uploadProjectFile } from '../lib/api';
import { MediaImage } from '../components/MediaImage';
import {
  CharacterConsistencyService,
  CharacterReferenceService,
  CharacterVersionService,
  IMAGE_REVIEW_LIMITATION_NOTE,
  VIDEO_IDENTITY_LIMITATION_NOTE,
} from '../services/characterConsistency';

interface SceneStudioViewProps {
  ownerId: string | null;
  project: ProjectDoc | null;
  story: StoryDoc | null;
  characters: CharacterDoc[];
  characterRefs: CharacterReferenceDoc[];
  characterVersions: CharacterVersionDoc[];
  consistencyChecks: ConsistencyCheckDoc[];
  scenes: SceneDoc[];
  onSaveScene: (
    scene: Partial<SceneDoc> & Pick<SceneDoc, 'sceneNumber' | 'title' | 'durationSec' | 'videoStatus' | 'status'>
  ) => Promise<void>;
  onDeleteScene: (sceneId: string) => Promise<void>;
  onReorderScenes: (scenes: SceneDoc[]) => Promise<void>;
  onExtractedScenes: (scenes: Array<Partial<SceneDoc>>) => Promise<void>;
  onRefreshConsistencyData: () => Promise<void>;
  onRefreshScenes: () => Promise<void>;
  onRecordAsset: (asset: {
    kind: 'image' | 'video';
    title: string;
    mimeType: string;
    url: string;
    source: 'ai-generated' | 'uploaded';
    sceneId?: string;
    sizeBytes?: number;
  }) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

const FLAG_LABELS: Record<string, string> = {
  facial_structure: 'Different facial structure',
  eye_shape: 'Different eye shape',
  hairstyle: 'Different hairstyle',
  skin_tone: 'Different skin tone',
  body_structure: 'Unexpected body change',
  clothing: 'Clothing mismatch',
  other: 'Visual discrepancy',
};

export const SceneStudioView: React.FC<SceneStudioViewProps> = ({
  ownerId,
  project,
  story,
  characters,
  characterRefs,
  characterVersions,
  consistencyChecks,
  scenes,
  onSaveScene,
  onDeleteScene,
  onReorderScenes,
  onExtractedScenes,
  onRefreshConsistencyData,
  onRefreshScenes,
  onRecordAsset,
  onNavigate,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<SceneDoc> | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [activeJobs, setActiveJobs] = useState<Record<string, BackgroundJobInfo>>({});
  const [notice, setNotice] = useState<{ kind: 'info' | 'error' | 'warn'; text: string } | null>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const bgUploadRef = useRef<HTMLInputElement>(null);

  // Background plate generation state
  const [bgWeather, setBgWeather] = useState('');
  const [bgExtra, setBgExtra] = useState('');

  // Character-in-background compositing state
  const [compCharId, setCompCharId] = useState('');
  const [compExpression, setCompExpression] = useState('Neutral');
  const [compFraming, setCompFraming] = useState('Medium shot');
  const [compPose, setCompPose] = useState('');

  // Lip-sync dialogue video state
  const [lsCharId, setLsCharId] = useState('');
  const [lsDialogue, setLsDialogue] = useState('');
  const [lsExpression, setLsExpression] = useState('Determined');
  const [lsDelivery, setLsDelivery] = useState('');

  // Poll any active video generation jobs
  useEffect(() => {
    const entries = Object.entries(activeJobs).filter(
      ([, job]) => job.status === 'queued' || job.status === 'running'
    );
    if (!entries.length || !project) return;

    const timer = window.setInterval(async () => {
      for (const [sceneId, job] of entries) {
        try {
          const res = await apiFetch<{ job: BackgroundJobInfo }>(`/api/jobs/${job.id}`);
          const next = res.job;
          setActiveJobs((prev) => ({ ...prev, [sceneId]: next }));
          if (next.status === 'completed' && next.outputUrl) {
            const targetScene = scenes.find((s) => s.id === sceneId);
            if (targetScene) {
              const jobAudioUrl =
                typeof next.meta?.audioUrl === 'string' ? next.meta.audioUrl : undefined;
              await onSaveScene({
                ...targetScene,
                videoUrl: next.outputUrl,
                lipsyncAudioUrl: jobAudioUrl || targetScene.lipsyncAudioUrl,
                videoStatus: 'ready',
                videoError: '',
                status: 'ready',
              });
              await onRecordAsset({
                kind: 'video',
                title: `Video: ${targetScene.title}`,
                mimeType: 'video/mp4',
                url: next.outputUrl,
                source: 'ai-generated',
                sceneId,
              });
              setNotice({
                kind: 'info',
                text: `Video ready for "${targetScene.title}". Please review character continuity and lip movement manually.`,
              });
            }
          } else if (next.status === 'failed') {
            const targetScene = scenes.find((s) => s.id === sceneId);
            if (targetScene) {
              await onSaveScene({
                ...targetScene,
                videoStatus: 'failed',
                videoError: next.error || 'Video generation failed.',
              });
            }
            setNotice({ kind: 'error', text: next.error || 'Video generation failed.' });
          }
        } catch {
          // Retry next interval
        }
      }
    }, 3000);

    return () => window.clearInterval(timer);
  }, [activeJobs, project, scenes, onSaveScene, onRecordAsset]);

  if (!project) {
    return (
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center max-w-lg mx-auto mt-8">
        <h2 className="font-display text-2xl font-medium mb-2">Select a project</h2>
        <p className="text-sm text-[#A19E96] mb-5">Open a project to manage scenes, consistency bindings, storyboards, and video clips.</p>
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

  const active = draft || scenes.find((s) => s.id === selectedId) || null;
  const activeBindings = active
    ? CharacterConsistencyService.buildSceneBindings(active, characters, characterRefs, characterVersions)
    : [];
  const activeChecks = active?.id
    ? consistencyChecks.filter((c) => c.sceneId === active.id)
    : [];
  const latestCheck = activeChecks[0] || null;

  const startNew = () => {
    setSelectedId(null);
    setDraft({
      sceneNumber: scenes.length + 1,
      title: `Scene ${scenes.length + 1}`,
      location: '',
      timeOfDay: 'Night',
      charactersPresent: [],
      characterBindings: [],
      consistencyStatus: 'unchecked',
      description: '',
      dialogue: '',
      cameraAngle: 'Medium wide shot',
      cameraMovement: 'Slow dolly in',
      lighting: 'Warm tungsten key with deep shadows',
      atmosphere: 'Quiet cinematic haze',
      durationSec: 6,
      visualPrompt: '',
      videoStatus: 'idle',
      status: 'draft',
    });
  };

  const updateBindingField = (
    characterId: string,
    patch: Partial<SceneCharacterBinding>
  ) => {
    if (!active) return;
    const nextBindings = activeBindings.map((b) =>
      b.characterId === characterId ? { ...b, ...patch } : b
    );
    setDraft({ ...active, characterBindings: nextBindings });
  };

  const handleGenerateScenes = async () => {
    const source = story?.screenplay?.trim() || story?.enhancedStory?.trim() || story?.rawStory?.trim() || '';
    if (source.length < 10) {
      setNotice({ kind: 'error', text: 'Write a story or screenplay in Story Studio first.' });
      return;
    }
    setBusy('extract');
    setNotice(null);
    try {
      const res = await apiFetch<{ scenes: Array<Partial<SceneDoc>> }>('/api/ai/story', {
        body: {
          action: 'create_scenes',
          storyText: source,
          screenplayText: story?.screenplay,
          genre: project.genre,
          language: project.language,
          durationMin: project.targetDurationMin,
          audience: project.audience,
          style: project.style,
          format: project.format,
        },
      });
      await onExtractedScenes(res.scenes || []);
      setNotice({ kind: 'info', text: `Generated ${res.scenes?.length || 0} structured scenes.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Scene breakdown failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active?.title?.trim()) return;
    setBusy('save');
    setNotice(null);
    try {
      await onSaveScene({
        ...active,
        sceneNumber: active.sceneNumber || scenes.length + 1,
        title: active.title.trim(),
        characterBindings: activeBindings,
        durationSec: Number(active.durationSec) || 6,
        videoStatus: active.videoStatus || 'idle',
        status: active.status || 'draft',
      });
      setNotice({ kind: 'info', text: `Saved "${active.title}" with ${activeBindings.length} character binding(s).` });
      setDraft(null);
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleMove = async (index: number, delta: number) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= scenes.length) return;
    const copy = [...scenes];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    await onReorderScenes(copy);
  };

  const runConsistencyReviewForScene = async (
    targetScene: Partial<SceneDoc>,
    imageUrl: string,
    bindings: SceneCharacterBinding[]
  ) => {
    if (!ownerId || bindings.length === 0 || !targetScene.id) return null;
    const primaryBinding = bindings[0];
    const char = characters.find((c) => c.id === primaryBinding.characterId);
    if (!char) return null;

    const approvedRefs = CharacterReferenceService.selectOptimalReferences(
      characterRefs,
      char,
      {
        cameraAngle: targetScene.cameraAngle,
        appearanceVersionId: primaryBinding.appearanceVersionId,
        maxCount: 3,
      }
    );

    const check = await CharacterConsistencyService.runVisualConsistencyCheck({
      ownerId,
      projectId: project.id,
      character: char,
      generatedImageUrl: imageUrl,
      referenceImageUrls: approvedRefs,
      sceneId: targetScene.id,
      appearanceVersionId: primaryBinding.appearanceVersionId,
    });
    await onRefreshConsistencyData();
    return check;
  };

  const handleGenerateStoryboard = async () => {
    if (!active) return;
    setBusy('image');
    setNotice(null);
    try {
      const conditioning = CharacterConsistencyService.buildConditionedSceneRequest(
        { ...active, characterBindings: activeBindings },
        project.style,
        characters,
        characterRefs,
        characterVersions
      );

      const res = await apiFetch<{ url: string; mimeType: string; sizeBytes: number; referencesAttached?: number }>(
        '/api/ai/image',
        {
          body: {
            projectId: project.id,
            prompt: conditioning.prompt,
            aspectRatio: '16:9',
            referenceImageUrls:
              conditioning.referenceImageUrls.length > 0
                ? conditioning.referenceImageUrls
                : undefined,
            identityLocked: conditioning.matchedCharacters.some((c) => c.identityLocked),
            prefix: 'scene',
          },
        }
      );

      const updated: Partial<SceneDoc> = {
        ...active,
        imageUrl: res.url,
        characterBindings: conditioning.attachedBindings,
        consistencyStatus: 'unchecked',
        status: 'approved',
      };
      setDraft(updated);

      if (updated.id) {
        await onSaveScene({
          ...updated,
          sceneNumber: updated.sceneNumber || 1,
          title: updated.title || 'Scene',
          durationSec: updated.durationSec || 6,
          videoStatus: updated.videoStatus || 'idle',
          status: 'approved',
        });
      }

      await onRecordAsset({
        kind: 'image',
        title: `Storyboard: ${active.title}`,
        mimeType: res.mimeType,
        url: res.url,
        source: 'ai-generated',
        sceneId: updated.id,
        sizeBytes: res.sizeBytes,
      });

      // Automatically run visual consistency review if characters are bound
      if (updated.id && conditioning.attachedBindings.length > 0) {
        setBusy('check');
        const check = await runConsistencyReviewForScene(
          updated,
          res.url,
          conditioning.attachedBindings
        );
        if (check) {
          const nextStatus =
            check.overallStatus === 'flagged'
              ? 'flagged'
              : check.overallStatus === 'minor_drift'
              ? 'minor_drift'
              : check.overallStatus === 'consistent'
              ? 'consistent'
              : 'unchecked';
          setDraft((prev) => (prev ? { ...prev, consistencyStatus: nextStatus } : prev));
          await onSaveScene({
            ...updated,
            sceneNumber: updated.sceneNumber || 1,
            title: updated.title || 'Scene',
            durationSec: updated.durationSec || 6,
            videoStatus: updated.videoStatus || 'idle',
            status: 'approved',
            consistencyStatus: nextStatus,
          });
        }
      }

      const warnSuffix = conditioning.warnings.length > 0 ? ` Note: ${conditioning.warnings[0]}` : '';
      setNotice({
        kind: conditioning.warnings.length > 0 ? 'warn' : 'info',
        text: `Storyboard generated with ${res.referencesAttached ?? 0} attached reference(s) and locked identity instructions.${warnSuffix}`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Image generation failed. Upload a real image instead if needed.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleManualConsistencyCheck = async () => {
    if (!active?.id || !active.imageUrl || activeBindings.length === 0) return;
    setBusy('check');
    setNotice(null);
    try {
      const check = await runConsistencyReviewForScene(active, active.imageUrl, activeBindings);
      if (check) {
        const nextStatus =
          check.overallStatus === 'flagged'
            ? 'flagged'
            : check.overallStatus === 'minor_drift'
            ? 'minor_drift'
            : check.overallStatus === 'consistent'
            ? 'consistent'
            : 'unchecked';
        setDraft({ ...active, consistencyStatus: nextStatus });
        await onSaveScene({
          ...active,
          sceneNumber: active.sceneNumber || 1,
          title: active.title || 'Scene',
          durationSec: active.durationSec || 6,
          videoStatus: active.videoStatus || 'idle',
          status: active.status || 'draft',
          consistencyStatus: nextStatus,
        });
        setNotice({
          kind: check.overallStatus === 'flagged' ? 'warn' : 'info',
          text: `Visual review complete (${check.overallStatus.replace('_', ' ')}). Review findings below and approve or reject.`,
        });
      }
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Consistency check failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDecision = async (check: ConsistencyCheckDoc, decision: 'approved' | 'rejected') => {
    if (!ownerId || !active?.id) return;
    setBusy(`dec_${decision}`);
    try {
      const sceneDoc = scenes.find((s) => s.id === active.id);
      await CharacterConsistencyService.submitReviewDecision({
        ownerId,
        projectId: project.id,
        check,
        decision,
        scene: sceneDoc,
      });
      await Promise.all([onRefreshConsistencyData(), onRefreshScenes()]);
      setDraft((prev) => (prev ? { ...prev, consistencyStatus: decision } : prev));
      setNotice({
        kind: decision === 'approved' ? 'info' : 'warn',
        text:
          decision === 'approved'
            ? 'Marked scene consistency as approved.'
            : 'Rejected generated scene image due to character inconsistency. Regenerate to try again.',
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to save review decision.' });
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateVideo = async () => {
    if (!active?.id) {
      setNotice({ kind: 'error', text: 'Save this scene first before generating a video clip.' });
      return;
    }
    setBusy('video');
    setNotice(null);
    try {
      const conditioning = CharacterConsistencyService.buildConditionedSceneRequest(
        { ...active, characterBindings: activeBindings },
        project.style,
        characters,
        characterRefs,
        characterVersions
      );

      const res = await apiFetch<{ job: BackgroundJobInfo; providerNote?: string }>('/api/ai/video', {
        body: {
          projectId: project.id,
          sceneId: active.id,
          sceneTitle: active.title || 'Scene',
          prompt: conditioning.prompt,
          aspectRatio: '16:9',
          durationSec: Math.max(3, Math.min(15, Math.round(active.durationSec || 6))),
          resolution: '720p',
          referenceImageUrl: active.imageUrl || conditioning.referenceImageUrls[0] || undefined,
        },
      });

      setActiveJobs((prev) => ({ ...prev, [active.id!]: res.job }));
      await onSaveScene({
        ...active,
        characterBindings: conditioning.attachedBindings,
        sceneNumber: active.sceneNumber || 1,
        title: active.title || 'Scene',
        durationSec: active.durationSec || 6,
        videoStatus: 'queued',
        videoError: '',
        status: active.status || 'draft',
      });
      setNotice({
        kind: 'info',
        text: `Video queued. ${res.providerNote || VIDEO_IDENTITY_LIMITATION_NOTE}`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to queue video job.' });
    } finally {
      setBusy(null);
    }
  };

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !active) return;
    setBusy('upload');
    setNotice(null);
    try {
      const uploaded = await uploadProjectFile(project.id, file);
      if (!uploaded.url) return;
      const isVideo = (uploaded.mimeType || file.type).startsWith('video/');
      const updated: Partial<SceneDoc> = isVideo
        ? { ...active, videoUrl: uploaded.url, videoStatus: 'ready', videoError: '', status: 'ready' }
        : { ...active, imageUrl: uploaded.url, consistencyStatus: 'unchecked', status: 'approved' };
      setDraft(updated);
      if (updated.id) {
        await onSaveScene({
          ...updated,
          sceneNumber: updated.sceneNumber || 1,
          title: updated.title || 'Scene',
          durationSec: updated.durationSec || 6,
          videoStatus: updated.videoStatus || 'idle',
          status: updated.status || 'approved',
        });
      }
      await onRecordAsset({
        kind: isVideo ? 'video' : 'image',
        title: `${isVideo ? 'Clip' : 'Frame'}: ${active.title}`,
        mimeType: uploaded.mimeType || file.type,
        url: uploaded.url,
        source: 'uploaded',
        sceneId: updated.id,
        sizeBytes: uploaded.sizeBytes,
      });
      setNotice({ kind: 'info', text: `Uploaded ${isVideo ? 'video clip' : 'storyboard image'} to scene.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setBusy(null);
      e.target.value = '';
    }
  };

  const handleGenerateBackground = async () => {
    if (!active) return;
    const loc = active.location?.trim() || active.title?.trim() || '';
    if (loc.length < 2) {
      setNotice({ kind: 'error', text: 'Enter a location or scene title before generating a background.' });
      return;
    }
    setBusy('bg');
    setNotice(null);
    try {
      const res = await apiFetch<{
        url: string;
        mimeType: string;
        sizeBytes: number;
        promptUsed: string;
      }>('/api/ai/background', {
        body: {
          projectId: project.id,
          location: loc,
          timeOfDay: active.timeOfDay || 'Night',
          weather: bgWeather.trim() || undefined,
          lighting: active.lighting || undefined,
          atmosphere: active.atmosphere || undefined,
          cameraAngle: active.cameraAngle || undefined,
          style: project.style,
          extraDetails: bgExtra.trim() || active.description || undefined,
          aspectRatio: '16:9',
        },
      });
      const updated = {
        ...active,
        backgroundImageUrl: res.url,
        backgroundPrompt: res.promptUsed,
      };
      setDraft(updated);
      if (updated.id) {
        await onSaveScene({
          ...updated,
          sceneNumber: updated.sceneNumber || 1,
          title: updated.title || 'Scene',
          durationSec: updated.durationSec || 6,
          videoStatus: updated.videoStatus || 'idle',
          status: updated.status || 'draft',
        });
      }
      await onRecordAsset({
        kind: 'image',
        title: `Background: ${active.title}`,
        mimeType: res.mimeType,
        url: res.url,
        source: 'ai-generated',
        sceneId: updated.id,
        sizeBytes: res.sizeBytes,
      });
      setNotice({
        kind: 'info',
        text: 'Clean empty background plate generated. Now fit your character naturally into this background in Step 2.',
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Background generation failed.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleUploadBackground = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !active) return;
    setBusy('bg_upload');
    setNotice(null);
    try {
      const uploaded = await uploadProjectFile(project.id, file);
      if (!uploaded.url) return;
      const updated = { ...active, backgroundImageUrl: uploaded.url };
      setDraft(updated);
      if (updated.id) {
        await onSaveScene({
          ...updated,
          sceneNumber: updated.sceneNumber || 1,
          title: updated.title || 'Scene',
          durationSec: updated.durationSec || 6,
          videoStatus: updated.videoStatus || 'idle',
          status: updated.status || 'draft',
        });
      }
      await onRecordAsset({
        kind: 'image',
        title: `Background: ${active.title}`,
        mimeType: uploaded.mimeType || file.type,
        url: uploaded.url,
        source: 'uploaded',
        sceneId: updated.id,
        sizeBytes: uploaded.sizeBytes,
      });
      setNotice({ kind: 'info', text: 'Uploaded background plate attached to scene.' });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Background upload failed.' });
    } finally {
      setBusy(null);
      e.target.value = '';
    }
  };

  const handleCompositeCharacter = async () => {
    if (!active) return;
    if (!active.backgroundImageUrl) {
      setNotice({ kind: 'error', text: 'Generate or upload a background plate first (Step 1).' });
      return;
    }
    const targetChar =
      characters.find((c) => c.id === compCharId) ||
      characters.find((c) => c.id === activeBindings[0]?.characterId) ||
      characters[0];
    if (!targetChar) {
      setNotice({ kind: 'error', text: 'Create a character in Character Studio first.' });
      return;
    }

    // Prefer an expression reference matching the requested emotion + primary portrait
    const charRefs = CharacterReferenceService.getReferencesForCharacter(characterRefs, targetChar.id);
    const exprMatch = charRefs.find(
      (r) => r.category === 'expression' && r.label.toLowerCase().includes(compExpression.toLowerCase())
    );
    const primaryRefs = CharacterReferenceService.selectOptimalReferences(
      characterRefs,
      targetChar,
      { cameraAngle: compFraming, maxCount: 2 }
    );
    const selectedUrls = Array.from(
      new Set([exprMatch?.imageUrl, ...primaryRefs].filter((u): u is string => Boolean(u)))
    ).slice(0, 2);

    if (selectedUrls.length === 0) {
      setNotice({
        kind: 'error',
        text: `${targetChar.name} needs at least one portrait or expression reference image in Character Studio.`,
      });
      return;
    }

    setBusy('composite');
    setNotice(null);
    try {
      const charDesc = [
        `${targetChar.name} (${targetChar.permanentId || targetChar.id})`,
        targetChar.physicalAppearance,
        targetChar.clothing || targetChar.defaultClothing
          ? `wearing ${targetChar.clothing || targetChar.defaultClothing}`
          : '',
      ]
        .filter(Boolean)
        .join(', ');

      const res = await apiFetch<{ url: string; mimeType: string; sizeBytes: number }>(
        '/api/ai/composite-scene',
        {
          body: {
            projectId: project.id,
            backgroundImageUrl: active.backgroundImageUrl,
            characterReferenceUrls: selectedUrls,
            characterDescription: charDesc,
            expression: compExpression,
            pose: compPose.trim() || undefined,
            framing: compFraming,
            lighting: active.lighting || undefined,
            sceneAction: active.description || undefined,
            style: project.style,
            aspectRatio: '16:9',
          },
        }
      );

      const updated: Partial<SceneDoc> = {
        ...active,
        imageUrl: res.url,
        consistencyStatus: 'unchecked',
        status: 'approved',
      };
      setDraft(updated);
      if (updated.id) {
        await onSaveScene({
          ...updated,
          sceneNumber: updated.sceneNumber || 1,
          title: updated.title || 'Scene',
          durationSec: updated.durationSec || 6,
          videoStatus: updated.videoStatus || 'idle',
          status: 'approved',
        });
      }
      await onRecordAsset({
        kind: 'image',
        title: `Composite: ${targetChar.name} in ${active.title}`,
        mimeType: res.mimeType,
        url: res.url,
        source: 'ai-generated',
        sceneId: updated.id,
        sizeBytes: res.sizeBytes,
      });

      if (updated.id && activeBindings.length > 0) {
        setBusy('check');
        const check = await runConsistencyReviewForScene(updated, res.url, activeBindings);
        if (check) {
          const nextStatus =
            check.overallStatus === 'flagged'
              ? 'flagged'
              : check.overallStatus === 'minor_drift'
              ? 'minor_drift'
              : check.overallStatus === 'consistent'
              ? 'consistent'
              : 'unchecked';
          setDraft((prev) => (prev ? { ...prev, consistencyStatus: nextStatus } : prev));
        }
      }

      setNotice({
        kind: 'info',
        text: `Composited ${targetChar.name} (${compExpression} expression) into the background plate with matched perspective, lighting, and shadows.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Character-background compositing failed.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateLipsyncVideo = async () => {
    if (!active?.id) {
      setNotice({ kind: 'error', text: 'Save this scene first before generating a lip-sync video.' });
      return;
    }
    const baseImage = active.imageUrl || active.backgroundImageUrl;
    if (!baseImage) {
      setNotice({
        kind: 'error',
        text: 'Composite the character into the background first (Step 2) or upload a scene frame.',
      });
      return;
    }
    const line = (lsDialogue.trim() || active.dialogue?.trim() || '').trim();
    if (!line) {
      setNotice({ kind: 'error', text: 'Enter the dialogue line the character should speak.' });
      return;
    }
    const targetChar =
      characters.find((c) => c.id === lsCharId) ||
      characters.find((c) => c.id === activeBindings[0]?.characterId) ||
      characters[0];
    if (!targetChar) {
      setNotice({ kind: 'error', text: 'Create or attach a character with a voice assignment first.' });
      return;
    }

    setBusy('lipsync');
    setNotice(null);
    try {
      const res = await apiFetch<{ job: BackgroundJobInfo; providerNote?: string }>(
        '/api/ai/lipsync-video',
        {
          body: {
            projectId: project.id,
            sceneId: active.id,
            sceneTitle: active.title || 'Scene',
            characterName: targetChar.name,
            dialogueText: line,
            voice: targetChar.voiceName || 'Kore',
            language: targetChar.language || project.language,
            expression: lsExpression,
            deliveryStyle: lsDelivery.trim() || undefined,
            compositedImageUrl: baseImage,
            durationSec: Math.max(3, Math.min(15, Math.round(active.durationSec || 6))),
            resolution: '720p',
            cameraMovement: active.cameraMovement || undefined,
            style: project.style,
          },
        }
      );

      setActiveJobs((prev) => ({ ...prev, [active.id!]: res.job }));
      await onSaveScene({
        ...active,
        sceneNumber: active.sceneNumber || 1,
        title: active.title || 'Scene',
        durationSec: active.durationSec || 6,
        videoStatus: 'queued',
        videoError: '',
        status: active.status || 'draft',
      });
      setNotice({
        kind: 'info',
        text: `Lip-sync speaking video queued (${targetChar.name}, voice ${targetChar.voiceName}). ${
          res.providerNote || ''
        }`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to queue lip-sync video.',
      });
    } finally {
      setBusy(null);
    }
  };

  const currentJob = active?.id ? activeJobs[active.id] : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Scene studio</h1>
          <p className="text-sm text-[#A19E96] mt-1">
            Order shots, bind locked character identities & appearance versions, generate conditioned storyboards, and review visual consistency.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy === 'extract'}
            onClick={handleGenerateScenes}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium rounded-lg whitespace-nowrap"
          >
            {busy === 'extract' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Clapperboard className="w-3.5 h-3.5" />}
            Break down screenplay
          </button>
          <button
            type="button"
            onClick={startNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add scene
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`text-sm rounded-lg px-4 py-3 border ${
            notice.kind === 'error'
              ? 'bg-[#7F1D1D]/25 border-[#DC2626]/40 text-[#FCA5A5]'
              : notice.kind === 'warn'
              ? 'bg-[#78350F]/25 border-[#D97706]/40 text-[#FCD34D]'
              : 'bg-[#C8A45D]/10 border-[#C8A45D]/30 text-[#F2E2BE]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Scene List */}
        <div className="lg:col-span-4 space-y-2.5">
          {scenes.length === 0 ? (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-8 text-center">
              <p className="text-sm text-[#A19E96] mb-3">No scenes yet.</p>
              <button
                type="button"
                onClick={startNew}
                className="px-4 py-2 bg-[#C8A45D] text-[#09090B] text-xs font-semibold rounded-lg"
              >
                Create First Scene
              </button>
            </div>
          ) : (
            scenes.map((sc, idx) => (
              <div
                key={sc.id}
                className={`p-3 rounded-xl border transition-colors flex items-center gap-3 ${
                  (draft?.id || selectedId) === sc.id
                    ? 'bg-[#17171B] border-[#C8A45D]/60'
                    : 'bg-[#111114] border-white/[0.08] hover:border-white/20'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(sc.id);
                    setDraft({ ...sc });
                    setNotice(null);
                  }}
                  className="flex-1 flex items-center gap-3 text-left min-w-0"
                >
                  <MediaImage
                    src={sc.imageUrl}
                    alt={sc.title}
                    className="w-16 h-10 rounded object-cover shrink-0 border border-white/10"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-mono text-[#C8A45D] tabular-nums">
                      Scene {sc.sceneNumber} · {sc.durationSec}s
                    </div>
                    <div className="text-sm font-medium text-[#F2F0EC] truncate">{sc.title}</div>
                    <div className="text-[11px] text-[#6F6C65] truncate">
                      {sc.consistencyStatus && sc.consistencyStatus !== 'unchecked'
                        ? `Consistency: ${sc.consistencyStatus.replace('_', ' ')}`
                        : `${sc.location || 'Unspecified'} · Video: ${sc.videoStatus}`}
                    </div>
                  </div>
                </button>
                <div className="flex flex-col gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    aria-label="Move scene up"
                    className="p-1 text-[#6F6C65] hover:text-[#F2F0EC] disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === scenes.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    aria-label="Move scene down"
                    className="p-1 text-[#6F6C65] hover:text-[#F2F0EC] disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Scene Inspector */}
        <div className="lg:col-span-8">
          {!active ? (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-12 text-center text-sm text-[#A19E96]">
              Select a scene to edit its cinematography, attach locked characters, generate storyboards, or inspect visual consistency.
            </div>
          ) : (
            <form onSubmit={handleSave} className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-5">
              {/* Preview Frame / Video */}
              <div className="aspect-video rounded-xl overflow-hidden bg-[#09090B] border border-white/10 relative">
                {active.videoUrl ? (
                  <video
                    src={active.videoUrl}
                    controls
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <MediaImage
                    src={active.imageUrl}
                    alt={active.title || 'Scene storyboard'}
                    className="w-full h-full object-cover"
                    fallbackTitle={active.title || 'No visual attached yet'}
                  />
                )}
              </div>

              {(currentJob?.status === 'queued' || currentJob?.status === 'running') && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-[#F2E2BE]">
                    <span>{currentJob.message}</span>
                    <span className="font-mono tabular-nums">{currentJob.progress}%</span>
                  </div>
                  <div className="h-1.5 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#C8A45D] transition-all duration-300"
                      style={{ width: `${currentJob.progress}%` }}
                    />
                  </div>
                </div>
              )}

              {active.videoStatus === 'failed' && active.videoError && (
                <div className="text-xs text-[#FCA5A5] bg-[#7F1D1D]/25 border border-[#DC2626]/40 rounded-lg px-3.5 py-2.5">
                  Last video generation error: {active.videoError}
                </div>
              )}

              {/* Media Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={handleGenerateStoryboard}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] text-xs font-semibold rounded-lg"
                >
                  {busy === 'image' || busy === 'check' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ImageIcon className="w-3.5 h-3.5" />
                  )}
                  {busy === 'check'
                    ? 'Checking consistency...'
                    : active.imageUrl
                    ? 'Regenerate storyboard'
                    : 'Generate storyboard'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy) || currentJob?.status === 'running'}
                  onClick={handleGenerateVideo}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-50 text-xs font-medium rounded-lg"
                >
                  {busy === 'video' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5 text-[#C8A45D]" />}
                  {active.videoUrl ? 'Regenerate video' : 'Generate video'}
                </button>
                {active.imageUrl && activeBindings.length > 0 && active.id && (
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={handleManualConsistencyCheck}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-50 text-xs font-medium rounded-lg"
                  >
                    <ScanEye className="w-3.5 h-3.5 text-[#C8A45D]" />
                    Run visual check
                  </button>
                )}
                <input
                  ref={uploadRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime"
                  onChange={handleUploadMedia}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => uploadRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.05] hover:bg-white/[0.1] text-xs font-medium rounded-lg"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload image / video
                </button>
              </div>

              {/* Video Model Honest Disclosure */}
              <div className="text-[11px] text-[#A19E96] bg-white/[0.03] border border-white/[0.06] rounded-lg px-3 py-2 flex items-start gap-2">
                <AlertTriangle className="w-3.5 h-3.5 text-[#C8A45D] shrink-0 mt-0.5" />
                <span>{VIDEO_IDENTITY_LIMITATION_NOTE}</span>
              </div>

              {/* 3-Stage Production Studio: Background -> Fit Character -> Lip-Sync Dialogue */}
              <div className="bg-[#09090B] border border-white/[0.08] rounded-xl p-4 space-y-4">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#C8A45D]" />
                  <span className="text-xs font-medium text-[#F2F0EC]">
                    Background, Character Compositing &amp; Lip-Sync Pipeline
                  </span>
                </div>

                {/* Stage 1: Clean Background Plate */}
                <div className="p-3 bg-[#111114] border border-white/[0.08] rounded-lg space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F2F0EC]">
                      1. Scene Background Plate (no characters)
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        ref={bgUploadRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleUploadBackground}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => bgUploadRef.current?.click()}
                        className="px-2.5 py-1 bg-white/[0.06] hover:bg-white/[0.12] rounded text-[11px] text-[#F2F0EC]"
                      >
                        Upload plate
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={handleGenerateBackground}
                        className="inline-flex items-center gap-1 px-3 py-1 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] rounded text-[11px] font-semibold"
                      >
                        {busy === 'bg' ? <Loader2 className="w-3 h-3 animate-spin" /> : <ImageIcon className="w-3 h-3" />}
                        {active.backgroundImageUrl ? 'Regenerate background' : 'Generate background'}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={bgWeather}
                      onChange={(e) => setBgWeather(e.target.value)}
                      placeholder="Weather (e.g., light rain, foggy dusk)"
                      className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                    />
                    <input
                      type="text"
                      value={bgExtra}
                      onChange={(e) => setBgExtra(e.target.value)}
                      placeholder="Set details (architecture, props, wet streets)"
                      className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                    />
                  </div>
                  {active.backgroundImageUrl && (
                    <div className="aspect-video max-h-40 rounded-lg overflow-hidden border border-white/10">
                      <MediaImage
                        src={active.backgroundImageUrl}
                        alt="Generated background plate"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                </div>

                {/* Stage 2: Fit Character into Background */}
                <div className="p-3 bg-[#111114] border border-white/[0.08] rounded-lg space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F2F0EC]">
                      2. Fit Character into Background (matched lighting &amp; shadows)
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(busy) || !active.backgroundImageUrl}
                      onClick={handleCompositeCharacter}
                      className="inline-flex items-center gap-1 px-3 py-1 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] rounded text-[11px] font-semibold"
                    >
                      {busy === 'composite' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Layers className="w-3 h-3" />
                      )}
                      Composite character
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <select
                      value={compCharId || activeBindings[0]?.characterId || characters[0]?.id || ''}
                      onChange={(e) => setCompCharId(e.target.value)}
                      className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                    >
                      {characters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={compExpression}
                      onChange={(e) => setCompExpression(e.target.value)}
                      className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                    >
                      {['Neutral', 'Happy', 'Angry', 'Sad', 'Surprised', 'Fearful', 'Determined', 'Smirk'].map((ex) => (
                        <option key={ex} value={ex}>
                          Expression: {ex}
                        </option>
                      ))}
                    </select>
                    <select
                      value={compFraming}
                      onChange={(e) => setCompFraming(e.target.value)}
                      className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                    >
                      {['Close-up', 'Medium shot', 'Three-quarter shot', 'Full body shot'].map((fr) => (
                        <option key={fr} value={fr}>
                          {fr}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={compPose}
                      onChange={(e) => setCompPose(e.target.value)}
                      placeholder="Pose (e.g., leaning by window)"
                      className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                    />
                  </div>
                </div>

                {/* Stage 3: Speaking & Lip-Sync Dialogue Video */}
                <div className="p-3 bg-[#111114] border border-white/[0.08] rounded-lg space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F2F0EC] flex items-center gap-1.5">
                      <Mic className="w-3.5 h-3.5 text-[#C8A45D]" />
                      3. Speaking Character &amp; Lip-Sync Dialogue Video
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(busy) || currentJob?.status === 'running'}
                      onClick={handleGenerateLipsyncVideo}
                      className="inline-flex items-center gap-1 px-3 py-1 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] rounded text-[11px] font-semibold"
                    >
                      {busy === 'lipsync' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Video className="w-3 h-3" />
                      )}
                      Generate lip-sync video
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <select
                      value={lsCharId || activeBindings[0]?.characterId || characters[0]?.id || ''}
                      onChange={(e) => setLsCharId(e.target.value)}
                      className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                    >
                      {characters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.voiceName} · {c.language})
                        </option>
                      ))}
                    </select>
                    <select
                      value={lsExpression}
                      onChange={(e) => setLsExpression(e.target.value)}
                      className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                    >
                      {['Neutral', 'Happy', 'Angry', 'Sad', 'Surprised', 'Fearful', 'Determined', 'Smirk'].map((ex) => (
                        <option key={ex} value={ex}>
                          Acting: {ex}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={lsDelivery}
                      onChange={(e) => setLsDelivery(e.target.value)}
                      placeholder="Voice delivery (e.g., quiet urgent)"
                      className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={lsDialogue || active.dialogue || ''}
                    onChange={(e) => setLsDialogue(e.target.value)}
                    placeholder="Enter the dialogue line the character speaks..."
                    className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                  />
                  {active.lipsyncAudioUrl && (
                    <audio controls src={active.lipsyncAudioUrl} className="w-full h-8" />
                  )}
                  <p className="text-[11px] text-[#6F6C65]">
                    Synthesizes real character dialogue audio (Gemini TTS) and muxes it into the speaking MP4 with FFmpeg. Visual mouth movement is prompt-guided approximation by gemini-omni-1.2-flash (not frame-accurate phoneme alignment).
                  </p>
                </div>
              </div>

              {/* Attached Character Identity Bindings */}
              <div className="bg-[#09090B] border border-white/[0.08] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-medium text-[#F2F0EC] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#C8A45D]" />
                    Attached Character Identity Bindings ({activeBindings.length})
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('characters')}
                    className="text-[11px] text-[#C8A45D] hover:underline"
                  >
                    Manage in Character Studio
                  </button>
                </div>

                {activeBindings.length === 0 ? (
                  <p className="text-xs text-[#6F6C65]">
                    No character bible entries matched yet. Enter character names under &ldquo;Characters present&rdquo; below or batch-attach from Character Studio.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {activeBindings.map((binding) => {
                      const charVersions = CharacterVersionService.getVersionsForCharacter(
                        characterVersions,
                        binding.characterId
                      );
                      return (
                        <div
                          key={binding.characterId}
                          className="p-3 bg-[#111114] border border-white/[0.08] rounded-lg space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <div className="flex -space-x-2">
                                {(binding.referenceImageUrls || []).slice(0, 3).map((url, idx) => (
                                  <MediaImage
                                    key={`${url}_${idx}`}
                                    src={url}
                                    alt={binding.characterName}
                                    className="w-8 h-8 rounded object-cover border border-[#09090B]"
                                  />
                                ))}
                              </div>
                              <div>
                                <div className="text-xs font-semibold text-[#F2F0EC]">
                                  {binding.characterName}
                                </div>
                                <div className="text-[11px] font-mono text-[#C8A45D] tabular-nums">
                                  {binding.permanentId || binding.characterId}
                                </div>
                              </div>
                            </div>
                            <span className="text-[11px] text-[#A19E96]">
                              {(binding.referenceImageUrls || []).length} ref(s) auto-attached
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                              value={binding.appearanceVersionId || ''}
                              onChange={(e) => {
                                const ver = charVersions.find((v) => v.id === e.target.value);
                                updateBindingField(binding.characterId, {
                                  appearanceVersionId: e.target.value,
                                  clothingVersion: ver ? ver.label : 'Default Wardrobe',
                                  appearanceInstructions: ver?.clothing || binding.appearanceInstructions,
                                });
                              }}
                              className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                            >
                              <option value="">Default wardrobe</option>
                              {charVersions.map((v) => (
                                <option key={v.id} value={v.id}>
                                  v{v.versionNumber}: {v.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={binding.pose || ''}
                              onChange={(e) =>
                                updateBindingField(binding.characterId, { pose: e.target.value })
                              }
                              placeholder="Scene pose"
                              className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                            />
                            <input
                              type="text"
                              value={binding.expression || ''}
                              onChange={(e) =>
                                updateBindingField(binding.characterId, { expression: e.target.value })
                              }
                              placeholder="Scene expression"
                              className="px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                            />
                          </div>
                          <input
                            type="text"
                            value={binding.appearanceInstructions || ''}
                            onChange={(e) =>
                              updateBindingField(binding.characterId, {
                                appearanceInstructions: e.target.value,
                              })
                            }
                            placeholder="Wardrobe / appearance instructions (does not change facial identity)"
                            className="w-full px-2.5 py-1.5 bg-[#09090B] border border-white/10 rounded text-[11px] text-[#F2F0EC]"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Consistency Review Panel */}
              {latestCheck && (
                <div className="bg-[#09090B] border border-white/[0.08] rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert
                        className={`w-4 h-4 ${
                          latestCheck.overallStatus === 'flagged'
                            ? 'text-[#F87171]'
                            : latestCheck.overallStatus === 'minor_drift'
                            ? 'text-[#FCD34D]'
                            : latestCheck.overallStatus === 'consistent'
                            ? 'text-[#86EFAC]'
                            : 'text-[#A19E96]'
                        }`}
                      />
                      <span className="text-xs font-medium text-[#F2F0EC]">
                        Visual Consistency Review — {latestCheck.overallStatus.replace('_', ' ')}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#A19E96]">
                      Decision: <span className="text-[#F2F0EC] capitalize">{latestCheck.reviewDecision}</span>
                    </span>
                  </div>

                  <p className="text-xs text-[#E5E2DC] leading-relaxed">
                    {latestCheck.similarityAssessment}
                  </p>

                  {latestCheck.visualFlags && latestCheck.visualFlags.length > 0 && (
                    <div className="space-y-1.5">
                      {latestCheck.visualFlags.map((flag, i) => (
                        <div
                          key={`${flag.attribute}_${i}`}
                          className="text-[11px] px-3 py-2 rounded-lg bg-[#111114] border border-white/[0.06] flex items-start justify-between gap-3"
                        >
                          <div>
                            <span className="font-medium text-[#F2F0EC]">
                              {FLAG_LABELS[flag.attribute] || flag.attribute}:
                            </span>{' '}
                            <span className="text-[#A19E96]">{flag.detail}</span>
                          </div>
                          <span
                            className={`uppercase font-mono text-[10px] shrink-0 ${
                              flag.severity === 'high'
                                ? 'text-[#F87171]'
                                : flag.severity === 'medium'
                                ? 'text-[#FCD34D]'
                                : 'text-[#A19E96]'
                            }`}
                          >
                            {flag.severity}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-[11px] text-[#6F6C65]">
                    {latestCheck.providerLimitations || IMAGE_REVIEW_LIMITATION_NOTE}
                  </p>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => handleDecision(latestCheck, 'approved')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
                        latestCheck.reviewDecision === 'approved'
                          ? 'bg-[#14532D]/50 text-[#86EFAC]'
                          : 'bg-white/[0.06] hover:bg-[#14532D]/40 text-[#F2F0EC]'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve result
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => handleDecision(latestCheck, 'rejected')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${
                        latestCheck.reviewDecision === 'rejected'
                          ? 'bg-[#7F1D1D]/50 text-[#FCA5A5]'
                          : 'bg-white/[0.06] hover:bg-[#7F1D1D]/40 text-[#F2F0EC]'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                      Reject result
                    </button>
                  </div>
                </div>
              )}

              {/* Scene Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#A19E96] mb-1">Title</label>
                  <input
                    type="text"
                    value={active.title || ''}
                    onChange={(e) => setDraft({ ...active, title: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#A19E96] mb-1">Duration (sec)</label>
                    <input
                      type="number"
                      min={1}
                      max={600}
                      value={active.durationSec || 6}
                      onChange={(e) => setDraft({ ...active, durationSec: Number(e.target.value) })}
                      className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm font-mono tabular-nums text-[#F2F0EC]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#A19E96] mb-1">Status</label>
                    <select
                      value={active.status || 'draft'}
                      onChange={(e) => setDraft({ ...active, status: e.target.value as SceneDoc['status'] })}
                      className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                    >
                      <option value="draft">Draft</option>
                      <option value="approved">Approved</option>
                      <option value="ready">Ready</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-[#A19E96] mb-1">Location</label>
                  <input
                    type="text"
                    value={active.location || ''}
                    onChange={(e) => setDraft({ ...active, location: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A19E96] mb-1">Time of day</label>
                  <input
                    type="text"
                    value={active.timeOfDay || ''}
                    onChange={(e) => setDraft({ ...active, timeOfDay: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A19E96] mb-1">Camera angle</label>
                  <input
                    type="text"
                    value={active.cameraAngle || ''}
                    onChange={(e) => setDraft({ ...active, cameraAngle: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A19E96] mb-1">Camera movement</label>
                  <input
                    type="text"
                    value={active.cameraMovement || ''}
                    onChange={(e) => setDraft({ ...active, cameraMovement: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A19E96] mb-1">Lighting</label>
                  <input
                    type="text"
                    value={active.lighting || ''}
                    onChange={(e) => setDraft({ ...active, lighting: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#A19E96] mb-1">Atmosphere</label>
                  <input
                    type="text"
                    value={active.atmosphere || ''}
                    onChange={(e) => setDraft({ ...active, atmosphere: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#A19E96] mb-1">Characters present (comma-separated)</label>
                  <input
                    type="text"
                    value={(active.charactersPresent || []).join(', ')}
                    onChange={(e) =>
                      setDraft({
                        ...active,
                        charactersPresent: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#A19E96] mb-1">Scene action description</label>
                  <textarea
                    rows={2}
                    value={active.description || ''}
                    onChange={(e) => setDraft({ ...active, description: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#A19E96] mb-1">Dialogue</label>
                  <textarea
                    rows={3}
                    value={active.dialogue || ''}
                    onChange={(e) => setDraft({ ...active, dialogue: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#A19E96] mb-1">Visual generation prompt</label>
                  <textarea
                    rows={2}
                    value={active.visualPrompt || ''}
                    onChange={(e) => setDraft({ ...active, visualPrompt: e.target.value })}
                    className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-white/[0.08]">
                {active.id ? (
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteScene(active.id!);
                      setDraft(null);
                      setSelectedId(null);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs text-[#F87171] hover:text-[#FCA5A5]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete scene
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={busy === 'save'}
                  className="px-5 py-2 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-xs font-semibold rounded-lg"
                >
                  {busy === 'save' ? 'Saving...' : 'Save scene'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
