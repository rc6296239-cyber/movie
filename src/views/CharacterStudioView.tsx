import React, { useRef, useState } from 'react';
import {
  Check,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  Star,
  Trash2,
  Unlock,
  Upload,
  UserPlus,
} from 'lucide-react';
import type {
  CharacterDoc,
  CharacterReferenceDoc,
  CharacterVersionDoc,
  MovieLanguage,
  NavSection,
  ProjectDoc,
  ReferenceCategory,
  SceneDoc,
  StoryDoc,
  VoiceName,
} from '../types';
import { apiFetch, uploadProjectFile } from '../lib/api';
import { MediaImage } from '../components/MediaImage';
import {
  CharacterIdentityService,
  CharacterReferenceService,
  CharacterValidationService,
  CharacterVersionService,
  REFERENCE_CATEGORY_META,
} from '../services/characterConsistency';

interface CharacterStudioViewProps {
  ownerId: string | null;
  project: ProjectDoc | null;
  story: StoryDoc | null;
  characters: CharacterDoc[];
  characterRefs: CharacterReferenceDoc[];
  characterVersions: CharacterVersionDoc[];
  scenes: SceneDoc[];
  onSaveCharacter: (
    char: Partial<CharacterDoc> & Pick<CharacterDoc, 'name' | 'voiceName' | 'language'>
  ) => Promise<CharacterDoc | null>;
  onDeleteCharacter: (characterId: string) => Promise<void>;
  onRefreshConsistencyData: () => Promise<void>;
  onRefreshScenes: () => Promise<void>;
  onRecordAsset: (asset: {
    kind: 'image';
    title: string;
    mimeType: string;
    url: string;
    source: 'ai-generated' | 'uploaded';
    characterId?: string;
    sizeBytes?: number;
  }) => Promise<void>;
  onExtractedCharacters: (chars: Array<Partial<CharacterDoc>>) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

type StudioTab = 'identity' | 'references' | 'versions' | 'scenes';

const VOICES: VoiceName[] = ['Kore', 'Charon', 'Puck', 'Fenrir', 'Zephyr'];
const LANGUAGES: MovieLanguage[] = ['English', 'Telugu', 'Hindi'];
const CATEGORIES: ReferenceCategory[] = [
  'front_portrait',
  'side_profile',
  'three_quarter',
  'full_body',
  'expression',
  'clothing',
];

const EXPRESSION_PRESETS: Array<{ id: string; label: string; direction: string }> = [
  { id: 'neutral', label: 'Neutral', direction: 'relaxed natural neutral expression, calm eyes, closed lips' },
  { id: 'happy', label: 'Happy', direction: 'genuine warm smile, slightly crinkled eyes, lifted cheeks' },
  { id: 'angry', label: 'Angry', direction: 'intense anger, furrowed brows, focused glare, tense jawline' },
  { id: 'sad', label: 'Sad', direction: 'deep sadness, downcast glistening eyes, slightly parted trembling lips' },
  { id: 'surprised', label: 'Surprised', direction: 'shocked surprise, raised eyebrows, widened eyes, slightly open mouth' },
  { id: 'fearful', label: 'Fearful', direction: 'tense fear, anxious wide eyes, tightened neck and brow' },
  { id: 'determined', label: 'Determined', direction: 'resolute determined focus, steady piercing gaze, firm mouth' },
  { id: 'smirk', label: 'Smirk', direction: 'subtle confident asymmetric smirk, sharp observant eyes' },
];

export const CharacterStudioView: React.FC<CharacterStudioViewProps> = ({
  ownerId,
  project,
  story,
  characters,
  characterRefs,
  characterVersions,
  scenes,
  onSaveCharacter,
  onDeleteCharacter,
  onRefreshConsistencyData,
  onRefreshScenes,
  onRecordAsset,
  onExtractedCharacters,
  onNavigate,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<CharacterDoc> | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>('identity');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error' | 'warn'; text: string } | null>(null);

  // Reference library form state
  const [refCategory, setRefCategory] = useState<ReferenceCategory>('front_portrait');
  const [refLabel, setRefLabel] = useState('');
  const [refNotes, setRefNotes] = useState('');
  const refFileInput = useRef<HTMLInputElement>(null);

  // Controlled appearance version form state
  const [verLabel, setVerLabel] = useState('');
  const [verClothing, setVerClothing] = useState('');
  const [verHairstyle, setVerHairstyle] = useState('');
  const [verExpression, setVerExpression] = useState('');
  const [verPose, setVerPose] = useState('');
  const [verAccessories, setVerAccessories] = useState('');
  const [verMakeup, setVerMakeup] = useState('');
  const [verNotes, setVerNotes] = useState('');

  // Batch scene apply state
  const [selectedSceneIds, setSelectedSceneIds] = useState<string[]>([]);
  const [applyVersionId, setApplyVersionId] = useState('');
  const [applyPose, setApplyPose] = useState('');
  const [applyExpression, setApplyExpression] = useState('');

  // Locked identity edit warning confirmation
  const [pendingLockedChanges, setPendingLockedChanges] = useState<string[] | null>(null);

  if (!project) {
    return (
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center max-w-lg mx-auto mt-8">
        <h2 className="font-display text-2xl font-medium mb-2">Select a project</h2>
        <p className="text-sm text-[#A19E96] mb-5">
          Open a project to build locked character identities, reference libraries, and appearance versions.
        </p>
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

  const persistedActive = characters.find((c) => c.id === (draft?.id || selectedId)) || null;
  const active = draft || persistedActive;
  const activeRefs = persistedActive
    ? CharacterReferenceService.getReferencesForCharacter(characterRefs, persistedActive.id)
    : [];
  const activeApprovedRefs = activeRefs.filter((r) => r.approved);
  const activeVersions = persistedActive
    ? CharacterVersionService.getVersionsForCharacter(characterVersions, persistedActive.id)
    : [];

  const validation = active ? CharacterValidationService.validateIdentityProfile(active) : null;

  const startNew = () => {
    setSelectedId(null);
    setPendingLockedChanges(null);
    setActiveTab('identity');
    setDraft({
      permanentId: CharacterIdentityService.generatePermanentId(),
      name: '',
      ageDescription: '',
      genderPresentation: '',
      faceShape: '',
      skinTone: '',
      eyeShapeAndColor: '',
      noseStructure: '',
      hairstyle: '',
      hairColor: '',
      facialHair: '',
      bodyStructure: '',
      heightDescription: '',
      distinctiveFeatures: '',
      defaultClothing: '',
      clothing: '',
      personality: '',
      physicalAppearance: '',
      voiceDescription: '',
      voiceName: 'Kore',
      language: project.language,
      background: '',
      identityLocked: true,
      currentVersionNumber: 1,
    });
    setNotice(null);
  };

  const selectChar = (c: CharacterDoc) => {
    setSelectedId(c.id);
    setDraft({ ...c });
    setPendingLockedChanges(null);
    setNotice(null);
    setVerClothing(c.clothing || c.defaultClothing || '');
    setVerHairstyle(c.hairstyle || '');
    setApplyVersionId(c.activeAppearanceVersionId || '');
  };

  const commitCharacterSave = async (changeTypeOverride?: 'initial' | 'identity_edit') => {
    if (!active || !ownerId) return;
    const check = CharacterValidationService.validateIdentityProfile(active);
    if (!check.valid) {
      setNotice({ kind: 'error', text: check.errors[0] });
      return;
    }

    setBusy('save');
    setNotice(null);
    setPendingLockedChanges(null);
    try {
      const composed = CharacterIdentityService.composePhysicalAppearance(active);
      const saved = await onSaveCharacter({
        ...active,
        permanentId: active.permanentId || CharacterIdentityService.generatePermanentId(),
        name: active.name!.trim(),
        voiceName: (active.voiceName as VoiceName) || 'Kore',
        language: (active.language as MovieLanguage) || project.language,
        defaultClothing: active.defaultClothing || active.clothing || '',
        clothing: active.clothing || active.defaultClothing || '',
        physicalAppearance: active.physicalAppearance || composed,
        consistencyPrompt:
          active.consistencyPrompt ||
          `${active.name}, ${composed}${active.defaultClothing ? `, wearing ${active.defaultClothing}` : ''}`.trim(),
        identityLocked: active.identityLocked ?? true,
      });

      if (saved) {
        const isFirst = !persistedActive || activeVersions.length === 0;
        const changeType = changeTypeOverride || (isFirst ? 'initial' : 'identity_edit');
        if (isFirst || changeType === 'identity_edit') {
          await CharacterVersionService.recordIdentityVersion(
            ownerId,
            project.id,
            saved,
            characterVersions,
            characterRefs,
            {
              label: isFirst ? 'Baseline Identity' : `Identity Update`,
              changeType,
              notes: isFirst
                ? 'Initial locked character identity profile.'
                : 'Explicitly saved identity profile update.',
            }
          );
          await onRefreshConsistencyData();
        }
        setSelectedId(saved.id);
        setDraft({ ...saved });
        setNotice({
          kind: 'info',
          text: `Saved ${saved.name} (${saved.permanentId || saved.id}). Identity lock ${
            saved.identityLocked ? 'enabled' : 'disabled'
          }.`,
        });
      }
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Save failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active) return;
    const lockedChanges = CharacterValidationService.detectLockedIdentityChanges(
      persistedActive,
      active
    );
    if (lockedChanges.length > 0 && !pendingLockedChanges) {
      setPendingLockedChanges(lockedChanges);
      setNotice({
        kind: 'warn',
        text: `This character's identity is locked. You changed: ${lockedChanges.join(
          ', '
        )}. Confirm below to save a new identity version, or use Appearance Versions for clothing/pose/expression changes.`,
      });
      return;
    }
    await commitCharacterSave(lockedChanges.length > 0 ? 'identity_edit' : undefined);
  };

  const handleExtract = async () => {
    const source =
      story?.screenplay?.trim() || story?.enhancedStory?.trim() || story?.rawStory?.trim() || '';
    if (source.length < 10) {
      setNotice({ kind: 'error', text: 'Write a story or screenplay in Story Studio first.' });
      return;
    }
    setBusy('extract');
    setNotice(null);
    try {
      const res = await apiFetch<{ characters: Array<Partial<CharacterDoc>> }>('/api/ai/story', {
        body: {
          action: 'identify_characters',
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
      await onExtractedCharacters(res.characters || []);
      setNotice({
        kind: 'info',
        text: `Added ${res.characters?.length || 0} characters from screenplay. Complete their locked facial traits in Identity Profile.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Extraction failed.' });
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateReference = async (category: ReferenceCategory) => {
    if (!persistedActive || !ownerId) {
      setNotice({ kind: 'error', text: 'Save the character identity profile first before adding references.' });
      return;
    }
    setBusy(`gen_${category}`);
    setNotice(null);
    try {
      const activeVersion = activeVersions.find(
        (v) => v.id === persistedActive.activeAppearanceVersionId
      );
      const conditioningUrls = CharacterReferenceService.selectOptimalReferences(
        characterRefs,
        persistedActive,
        {
          appearanceVersionId: activeVersion?.id,
          maxCount: 3,
        }
      );
      const meta = REFERENCE_CATEGORY_META[category];
      const prompt = CharacterIdentityService.buildReferencePrompt(
        persistedActive,
        project.style,
        category,
        {
          appearanceVersion: activeVersion,
          expressionNote: category === 'expression' ? refNotes || 'determined focused gaze' : undefined,
          clothingNote: category === 'clothing' ? activeVersion?.clothing || persistedActive.clothing : undefined,
          extraNotes: refNotes || undefined,
        }
      );

      const res = await apiFetch<{ url: string; mimeType: string; sizeBytes: number }>('/api/ai/image', {
        body: {
          projectId: project.id,
          prompt,
          aspectRatio: meta.aspectRatio,
          referenceImageUrls: conditioningUrls.length > 0 ? conditioningUrls : undefined,
          identityLocked: true,
          prefix: 'cref',
        },
      });

      const shouldAutoPrimary = activeRefs.length === 0 && category === 'front_portrait';
      await CharacterReferenceService.addReference(ownerId, project.id, {
        characterId: persistedActive.id,
        category,
        label: refLabel.trim() || meta.label,
        imageUrl: res.url,
        mimeType: res.mimeType,
        approved: false,
        isPrimary: shouldAutoPrimary,
        appearanceVersionId: activeVersion?.id,
        notes: refNotes.trim(),
        source: 'ai-generated',
      });

      // Only set legacy portraitUrl automatically if none exists yet — never overwrite approved portrait
      if (!persistedActive.referenceImageUrl) {
        const updated = await onSaveCharacter({
          ...persistedActive,
          referenceImageUrl: res.url,
        });
        if (updated) setDraft({ ...updated });
      }

      await onRecordAsset({
        kind: 'image',
        title: `${persistedActive.name} — ${refLabel.trim() || meta.label}`,
        mimeType: res.mimeType,
        url: res.url,
        source: 'ai-generated',
        characterId: persistedActive.id,
        sizeBytes: res.sizeBytes,
      });
      await onRefreshConsistencyData();
      setRefLabel('');
      setRefNotes('');
      setNotice({
        kind: 'info',
        text: `Generated ${meta.label} draft. Review it carefully and click Approve to lock it as a canonical reference.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Image generation failed. You can upload a real reference image into any category instead.',
      });
    } finally {
      setBusy(null);
    }
  };

  const generateSingleExpression = async (preset: { id: string; label: string; direction: string }) => {
    if (!persistedActive || !ownerId) return;
    const activeVersion = activeVersions.find(
      (v) => v.id === persistedActive.activeAppearanceVersionId
    );
    const conditioningUrls = CharacterReferenceService.selectOptimalReferences(
      characterRefs,
      persistedActive,
      { appearanceVersionId: activeVersion?.id, maxCount: 3 }
    );
    const prompt = CharacterIdentityService.buildReferencePrompt(
      persistedActive,
      project.style,
      'expression',
      {
        appearanceVersion: activeVersion,
        expressionNote: preset.direction,
        extraNotes: `Keep exact same face shape, eyes, nose, skin tone, hairline, and clothing. Only change facial muscles for the "${preset.label}" expression.`,
      }
    );

    const res = await apiFetch<{ url: string; mimeType: string; sizeBytes: number }>('/api/ai/image', {
      body: {
        projectId: project.id,
        prompt,
        aspectRatio: '1:1',
        referenceImageUrls: conditioningUrls.length > 0 ? conditioningUrls : undefined,
        identityLocked: true,
        prefix: `expr`,
      },
    });

    await CharacterReferenceService.addReference(ownerId, project.id, {
      characterId: persistedActive.id,
      category: 'expression',
      label: `Expression: ${preset.label}`,
      imageUrl: res.url,
      mimeType: res.mimeType,
      approved: false,
      isPrimary: false,
      appearanceVersionId: activeVersion?.id,
      notes: preset.direction,
      source: 'ai-generated',
    });

    await onRecordAsset({
      kind: 'image',
      title: `${persistedActive.name} — Expression: ${preset.label}`,
      mimeType: res.mimeType,
      url: res.url,
      source: 'ai-generated',
      characterId: persistedActive.id,
      sizeBytes: res.sizeBytes,
    });
  };

  const handleGenerateExpression = async (preset: { id: string; label: string; direction: string }) => {
    if (!persistedActive || !ownerId) {
      setNotice({ kind: 'error', text: 'Save the character identity profile first.' });
      return;
    }
    setBusy(`expr_${preset.id}`);
    setNotice(null);
    try {
      await generateSingleExpression(preset);
      await onRefreshConsistencyData();
      setNotice({
        kind: 'info',
        text: `Generated "${preset.label}" expression portrait using locked identity references. Review and approve it below.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : `Failed to generate ${preset.label} expression.`,
      });
    } finally {
      setBusy(null);
    }
  };

  const handleGenerateAllExpressions = async () => {
    if (!persistedActive || !ownerId) {
      setNotice({ kind: 'error', text: 'Save the character identity profile first.' });
      return;
    }
    const missing = EXPRESSION_PRESETS.filter(
      (p) => !activeRefs.some((r) => r.category === 'expression' && r.label.toLowerCase().includes(p.label.toLowerCase()))
    );
    const queue = missing.length > 0 ? missing : EXPRESSION_PRESETS;
    setBusy('expr_all');
    setNotice({ kind: 'info', text: `Generating ${queue.length} facial expressions while keeping facial identity locked...` });
    let created = 0;
    try {
      for (const preset of queue) {
        setBusy(`expr_${preset.id}`);
        await generateSingleExpression(preset);
        created++;
        await onRefreshConsistencyData();
      }
      setNotice({
        kind: 'info',
        text: `Generated ${created} expression reference portraits. Review each one and approve canonical expressions.`,
      });
    } catch (err) {
      setNotice({
        kind: 'error',
        text:
          created > 0
            ? `Generated ${created}/${queue.length} expressions before hitting an error: ${
                err instanceof Error ? err.message : 'Generation failed.'
              }`
            : err instanceof Error
            ? err.message
            : 'Expression pack generation failed.',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleUploadReference = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !persistedActive || !ownerId) return;
    setBusy('upload');
    setNotice(null);
    try {
      const uploaded = await uploadProjectFile(project.id, file);
      if (!uploaded.url) return;
      const meta = REFERENCE_CATEGORY_META[refCategory];
      const shouldAutoPrimary = activeRefs.length === 0 && refCategory === 'front_portrait';
      await CharacterReferenceService.addReference(ownerId, project.id, {
        characterId: persistedActive.id,
        category: refCategory,
        label: refLabel.trim() || meta.label,
        imageUrl: uploaded.url,
        mimeType: uploaded.mimeType || file.type,
        approved: false,
        isPrimary: shouldAutoPrimary,
        appearanceVersionId: persistedActive.activeAppearanceVersionId,
        notes: refNotes.trim(),
        source: 'uploaded',
      });
      if (!persistedActive.referenceImageUrl) {
        const updated = await onSaveCharacter({
          ...persistedActive,
          referenceImageUrl: uploaded.url,
        });
        if (updated) setDraft({ ...updated });
      }
      await onRecordAsset({
        kind: 'image',
        title: `${persistedActive.name} — ${refLabel.trim() || meta.label}`,
        mimeType: uploaded.mimeType || file.type,
        url: uploaded.url,
        source: 'uploaded',
        characterId: persistedActive.id,
        sizeBytes: uploaded.sizeBytes,
      });
      await onRefreshConsistencyData();
      setRefLabel('');
      setRefNotes('');
      setNotice({
        kind: 'info',
        text: `Uploaded ${meta.label} into reference library. Click Approve to lock it against accidental replacement.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setBusy(null);
      e.target.value = '';
    }
  };

  const handleToggleApproveRef = async (ref: CharacterReferenceDoc) => {
    setBusy(`appr_${ref.id}`);
    try {
      await CharacterReferenceService.setApproval(project.id, ref.id, !ref.approved);
      await onRefreshConsistencyData();
      setNotice({
        kind: 'info',
        text: !ref.approved
          ? `Approved "${ref.label}". It is now protected from automatic overwrite.`
          : `Unapproved "${ref.label}".`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to update approval.' });
    } finally {
      setBusy(null);
    }
  };

  const handleSetPrimaryRef = async (ref: CharacterReferenceDoc) => {
    if (!persistedActive) return;
    setBusy(`prim_${ref.id}`);
    try {
      await CharacterReferenceService.setPrimary(project.id, activeRefs, ref.id);
      await onSaveCharacter({ ...persistedActive, referenceImageUrl: ref.imageUrl });
      await onRefreshConsistencyData();
      setDraft((prev) => (prev ? { ...prev, referenceImageUrl: ref.imageUrl } : prev));
      setNotice({ kind: 'info', text: `"${ref.label}" set as primary canonical portrait.` });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to set primary reference.' });
    } finally {
      setBusy(null);
    }
  };

  const handleDeleteRef = async (ref: CharacterReferenceDoc) => {
    if (ref.approved) {
      setNotice({
        kind: 'warn',
        text: 'Unapprove this reference image before deleting it so approved canonical assets are never removed accidentally.',
      });
      return;
    }
    setBusy(`del_${ref.id}`);
    try {
      await CharacterReferenceService.deleteReference(project.id, ref.id);
      await onRefreshConsistencyData();
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to delete reference.' });
    } finally {
      setBusy(null);
    }
  };

  const handleCreateAppearanceVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!persistedActive || !ownerId) return;
    if (!verLabel.trim()) {
      setNotice({ kind: 'error', text: 'Give this appearance version a clear label (e.g., "Rainy Night Trench Coat").' });
      return;
    }
    setBusy('version');
    setNotice(null);
    try {
      await CharacterVersionService.createAppearanceVersion(
        ownerId,
        project.id,
        persistedActive,
        characterVersions,
        characterRefs,
        {
          label: verLabel.trim(),
          clothing: verClothing,
          hairstyle: verHairstyle,
          facialExpression: verExpression,
          bodyPose: verPose,
          accessories: verAccessories,
          makeup: verMakeup,
          notes: verNotes,
          setAsActive: true,
        }
      );
      await onRefreshConsistencyData();
      setVerLabel('');
      setVerExpression('');
      setVerPose('');
      setVerAccessories('');
      setVerMakeup('');
      setVerNotes('');
      setNotice({
        kind: 'info',
        text: `Created controlled appearance version "${verLabel.trim()}". Underlying facial identity remains locked unchanged.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to create appearance version.' });
    } finally {
      setBusy(null);
    }
  };

  const handleRestoreVersion = async (version: CharacterVersionDoc) => {
    if (!persistedActive || !ownerId) return;
    setBusy(`restore_${version.id}`);
    setNotice(null);
    try {
      const { character } = await CharacterVersionService.restoreVersion(
        ownerId,
        project.id,
        persistedActive,
        version,
        characterVersions,
        characterRefs
      );
      await onRefreshConsistencyData();
      setDraft({ ...character });
      setNotice({
        kind: 'info',
        text: `Restored "${version.label}" (v${version.versionNumber}) as a new history entry. Previous versions remain preserved.`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to restore version.' });
    } finally {
      setBusy(null);
    }
  };

  const handleApplyToScenes = async () => {
    if (!persistedActive || !ownerId || selectedSceneIds.length === 0) return;
    setBusy('apply');
    setNotice(null);
    try {
      const targets = scenes.filter((s) => selectedSceneIds.includes(s.id));
      const version = activeVersions.find((v) => v.id === applyVersionId) || null;
      const count = await CharacterVersionService.applyCharacterToScenes(
        ownerId,
        project.id,
        persistedActive,
        targets,
        characterRefs,
        {
          appearanceVersion: version,
          pose: applyPose.trim(),
          expression: applyExpression.trim(),
        }
      );
      await onRefreshScenes();
      setSelectedSceneIds([]);
      setApplyPose('');
      setApplyExpression('');
      setNotice({
        kind: 'info',
        text: `Attached ${persistedActive.name} (${persistedActive.permanentId || persistedActive.id}) and reference profile to ${count} scene(s).`,
      });
    } catch (err) {
      setNotice({ kind: 'error', text: err instanceof Error ? err.message : 'Failed to apply character to scenes.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Character studio</h1>
          <p className="text-sm text-[#A19E96] mt-1">
            Identity Lock Engine: permanent character IDs, multi-angle reference libraries, controlled appearance versions, and scene bindings.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy === 'extract'}
            onClick={handleExtract}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium rounded-lg whitespace-nowrap"
          >
            {busy === 'extract' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserPlus className="w-3.5 h-3.5" />}
            Extract from screenplay
          </button>
          <button
            type="button"
            onClick={startNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-xs font-semibold rounded-lg whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add character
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
        {/* Roster */}
        <div className="lg:col-span-4 space-y-2.5">
          {characters.length === 0 ? (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-8 text-center">
              <p className="text-sm text-[#A19E96] mb-3">No characters created yet.</p>
              <button
                type="button"
                onClick={startNew}
                className="px-4 py-2 bg-[#C8A45D] text-[#09090B] text-xs font-semibold rounded-lg"
              >
                Create Character
              </button>
            </div>
          ) : (
            characters.map((ch) => {
              const refCount = characterRefs.filter((r) => r.characterId === ch.id).length;
              const approvedCount = characterRefs.filter((r) => r.characterId === ch.id && r.approved).length;
              const isSelected = (draft?.id || selectedId) === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => selectChar(ch)}
                  className={`w-full text-left flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                    isSelected
                      ? 'bg-[#17171B] border-[#C8A45D]/60'
                      : 'bg-[#111114] border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  <MediaImage
                    src={ch.referenceImageUrl}
                    alt={ch.name}
                    className="w-12 h-16 rounded-lg object-cover shrink-0 border border-white/10"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F2F0EC] truncate">{ch.name}</span>
                      {ch.identityLocked ? (
                        <Lock className="w-3.5 h-3.5 text-[#C8A45D] shrink-0" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5 text-[#6F6C65] shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-[#C8A45D] tabular-nums truncate mt-0.5">
                      {ch.permanentId || 'ID pending save'}
                    </div>
                    <div className="text-[11px] text-[#A19E96] truncate mt-0.5 tabular-nums">
                      {approvedCount}/{refCount} refs approved · v{ch.currentVersionNumber || 1}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Main Engine Panel */}
        <div className="lg:col-span-8">
          {!active ? (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-12 text-center text-sm text-[#A19E96]">
              Select a character from the roster or click <span className="text-[#F2F0EC]">Add character</span> to configure their locked identity, reference library, and appearance versions.
            </div>
          ) : (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden">
              {/* Top Header Bar */}
              <div className="px-6 py-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <MediaImage
                    src={active.referenceImageUrl}
                    alt={active.name || 'Character'}
                    className="w-11 h-11 rounded-lg object-cover border border-white/10 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-base font-medium text-[#F2F0EC] truncate">
                      {active.name || 'New Character'}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#A19E96] font-mono tabular-nums">
                      <span className="text-[#C8A45D]">{active.permanentId || 'Unassigned'}</span>
                      <span>·</span>
                      <span>
                        {validation?.filledCount ?? 0}/{validation?.totalFields ?? 15} identity fields
                      </span>
                      <span>·</span>
                      <span>{activeApprovedRefs.length} approved refs</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setDraft({ ...active, identityLocked: !active.identityLocked })}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors shrink-0 ${
                    active.identityLocked
                      ? 'bg-[#C8A45D]/15 border-[#C8A45D]/40 text-[#F2E2BE]'
                      : 'bg-white/[0.04] border-white/10 text-[#A19E96]'
                  }`}
                >
                  {active.identityLocked ? (
                    <>
                      <Lock className="w-3.5 h-3.5 text-[#C8A45D]" />
                      Identity locked
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5" />
                      Identity unlocked
                    </>
                  )}
                </button>
              </div>

              {/* Navigation Tabs */}
              <div className="flex overflow-x-auto border-b border-white/[0.08] px-4 bg-[#0D0D10]">
                {[
                  { id: 'identity' as StudioTab, label: 'Identity Profile', icon: ShieldCheck },
                  { id: 'references' as StudioTab, label: `Reference Library (${activeRefs.length})`, icon: ImageIcon },
                  { id: 'versions' as StudioTab, label: `Appearance Versions (${activeVersions.length})`, icon: History },
                  { id: 'scenes' as StudioTab, label: 'Apply to Scenes', icon: Layers },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const activeStyle = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-3 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
                        activeStyle
                          ? 'border-[#C8A45D] text-[#F2F0EC]'
                          : 'border-transparent text-[#A19E96] hover:text-[#F2F0EC]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="p-6">
                {/* TAB 1: IDENTITY PROFILE */}
                {activeTab === 'identity' && (
                  <form onSubmit={handleSaveSubmit} className="space-y-5">
                    {pendingLockedChanges && (
                      <div className="bg-[#78350F]/25 border border-[#D97706]/40 rounded-lg p-4 space-y-2.5">
                        <p className="text-xs text-[#FCD34D]">
                          Confirm identity edit for locked traits ({pendingLockedChanges.join(', ')}). A new immutable version snapshot will be saved so you can always restore the previous identity.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => commitCharacterSave('identity_edit')}
                            className="px-3.5 py-1.5 bg-[#D97706] text-[#09090B] text-xs font-semibold rounded-lg"
                          >
                            Confirm Identity Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingLockedChanges(null)}
                            className="px-3 py-1.5 bg-white/[0.06] text-xs text-[#F2F0EC] rounded-lg"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Character name *</label>
                        <input
                          type="text"
                          value={active.name || ''}
                          onChange={(e) => setDraft({ ...active, name: e.target.value })}
                          placeholder="e.g. Elena Vance"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Age</label>
                        <input
                          type="text"
                          value={active.ageDescription || ''}
                          onChange={(e) => setDraft({ ...active, ageDescription: e.target.value })}
                          placeholder="e.g. 34 years old"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Gender presentation</label>
                        <input
                          type="text"
                          value={active.genderPresentation || ''}
                          onChange={(e) => setDraft({ ...active, genderPresentation: e.target.value })}
                          placeholder="e.g. Female, Male, Androgynous"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Face shape</label>
                        <input
                          type="text"
                          value={active.faceShape || ''}
                          onChange={(e) => setDraft({ ...active, faceShape: e.target.value })}
                          placeholder="e.g. Angular oval, defined jaw"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Skin tone</label>
                        <input
                          type="text"
                          value={active.skinTone || ''}
                          onChange={(e) => setDraft({ ...active, skinTone: e.target.value })}
                          placeholder="e.g. Warm olive medium"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Eye shape & colour</label>
                        <input
                          type="text"
                          value={active.eyeShapeAndColor || ''}
                          onChange={(e) => setDraft({ ...active, eyeShapeAndColor: e.target.value })}
                          placeholder="e.g. Almond dark hazel"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Nose structure</label>
                        <input
                          type="text"
                          value={active.noseStructure || ''}
                          onChange={(e) => setDraft({ ...active, noseStructure: e.target.value })}
                          placeholder="e.g. Straight narrow bridge"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Hairstyle</label>
                        <input
                          type="text"
                          value={active.hairstyle || ''}
                          onChange={(e) => setDraft({ ...active, hairstyle: e.target.value })}
                          placeholder="e.g. Shoulder-length layered bob"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Hair colour</label>
                        <input
                          type="text"
                          value={active.hairColor || ''}
                          onChange={(e) => setDraft({ ...active, hairColor: e.target.value })}
                          placeholder="e.g. Espresso black with subtle silver"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Facial hair</label>
                        <input
                          type="text"
                          value={active.facialHair || ''}
                          onChange={(e) => setDraft({ ...active, facialHair: e.target.value })}
                          placeholder="e.g. None / trimmed short beard"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Body structure</label>
                        <input
                          type="text"
                          value={active.bodyStructure || ''}
                          onChange={(e) => setDraft({ ...active, bodyStructure: e.target.value })}
                          placeholder="e.g. Athletic lean build"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Height description</label>
                        <input
                          type="text"
                          value={active.heightDescription || ''}
                          onChange={(e) => setDraft({ ...active, heightDescription: e.target.value })}
                          placeholder="e.g. 5'8'' / average tall"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>

                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block text-xs text-[#A19E96] mb-1">Distinctive facial features</label>
                        <input
                          type="text"
                          value={active.distinctiveFeatures || ''}
                          onChange={(e) => setDraft({ ...active, distinctiveFeatures: e.target.value })}
                          placeholder="e.g. Small diagonal scar above left eyebrow, light freckles across bridge of nose"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>

                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block text-xs text-[#A19E96] mb-1">Default clothing</label>
                        <textarea
                          rows={2}
                          value={active.defaultClothing ?? active.clothing ?? ''}
                          onChange={(e) =>
                            setDraft({ ...active, defaultClothing: e.target.value, clothing: e.target.value })
                          }
                          placeholder="Signature wardrobe (to create alternate outfits without changing facial identity, use Appearance Versions)."
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>

                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block text-xs text-[#A19E96] mb-1">Personality</label>
                        <textarea
                          rows={2}
                          value={active.personality || ''}
                          onChange={(e) => setDraft({ ...active, personality: e.target.value })}
                          placeholder="Core temperament, posture, and emotional demeanor."
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Assigned voice</label>
                        <select
                          value={active.voiceName || 'Kore'}
                          onChange={(e) => setDraft({ ...active, voiceName: e.target.value as VoiceName })}
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        >
                          {VOICES.map((v) => (
                            <option key={v} value={v}>{v}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Dialogue language</label>
                        <select
                          value={active.language || project.language}
                          onChange={(e) => setDraft({ ...active, language: e.target.value as MovieLanguage })}
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        >
                          {LANGUAGES.map((l) => (
                            <option key={l} value={l}>{l}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-[#A19E96] mb-1">Voice direction</label>
                        <input
                          type="text"
                          value={active.voiceDescription || ''}
                          onChange={(e) => setDraft({ ...active, voiceDescription: e.target.value })}
                          placeholder="e.g. Low measured alto"
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>

                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block text-xs text-[#A19E96] mb-1">Background & arc</label>
                        <textarea
                          rows={2}
                          value={active.background || ''}
                          onChange={(e) => setDraft({ ...active, background: e.target.value })}
                          className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                        />
                      </div>
                    </div>

                    {validation && validation.warnings.length > 0 && (
                      <div className="text-xs text-[#A19E96] bg-white/[0.03] border border-white/[0.06] rounded-lg px-3.5 py-2.5">
                        Profile notes: {validation.warnings.slice(0, 3).join(' ')}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-3 border-t border-white/[0.08]">
                      {active.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteCharacter(active.id!);
                            setDraft(null);
                            setSelectedId(null);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs text-[#F87171] hover:text-[#FCA5A5]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Delete character
                        </button>
                      ) : (
                        <span />
                      )}
                      <button
                        type="submit"
                        disabled={busy === 'save'}
                        className="px-5 py-2 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] text-xs font-semibold rounded-lg"
                      >
                        {busy === 'save' ? 'Saving...' : 'Save identity profile'}
                      </button>
                    </div>
                  </form>
                )}

                {/* TAB 2: REFERENCE LIBRARY */}
                {activeTab === 'references' && (
                  <div className="space-y-6">
                    {!persistedActive ? (
                      <div className="text-sm text-[#A19E96] py-8 text-center">
                        Save the character identity profile first to build their reference library.
                      </div>
                    ) : (
                      <>
                        <div className="bg-[#09090B] border border-white/[0.08] rounded-xl p-4 space-y-3">
                          <div className="text-xs font-medium text-[#F2F0EC]">Add Reference Image</div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <select
                              value={refCategory}
                              onChange={(e) => setRefCategory(e.target.value as ReferenceCategory)}
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                            >
                              {CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {REFERENCE_CATEGORY_META[cat].label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={refLabel}
                              onChange={(e) => setRefLabel(e.target.value)}
                              placeholder="Custom label (optional)"
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                            />
                            <input
                              type="text"
                              value={refNotes}
                              onChange={(e) => setRefNotes(e.target.value)}
                              placeholder="Expression / angle / outfit note"
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={Boolean(busy)}
                              onClick={() => handleGenerateReference(refCategory)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] text-xs font-semibold rounded-lg"
                            >
                              {busy === `gen_${refCategory}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <ImageIcon className="w-3.5 h-3.5" />
                              )}
                              Generate {REFERENCE_CATEGORY_META[refCategory].shortLabel}
                            </button>
                            <input
                              ref={refFileInput}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleUploadReference}
                              className="hidden"
                            />
                            <button
                              type="button"
                              disabled={Boolean(busy)}
                              onClick={() => refFileInput.current?.click()}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium rounded-lg"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              Upload real image
                            </button>
                          </div>
                          <p className="text-[11px] text-[#6F6C65]">
                            Approved references are locked against automatic overwrite and prioritized when conditioning scenes.
                          </p>
                        </div>

                        {/* Facial Expression Pack (8 Core Expressions) */}
                        <div className="bg-[#09090B] border border-white/[0.08] rounded-xl p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-medium text-[#F2F0EC]">
                                Facial Expression Pack (8 core emotions)
                              </div>
                              <p className="text-[11px] text-[#6F6C65] mt-0.5">
                                Generate consistent expression references for dialogue scenes &amp; lip-sync shots while preserving locked identity.
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={Boolean(busy)}
                              onClick={handleGenerateAllExpressions}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] text-xs font-semibold rounded-lg whitespace-nowrap"
                            >
                              {busy === 'expr_all' || busy?.startsWith('expr_') ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <ImageIcon className="w-3.5 h-3.5" />
                              )}
                              Generate all expressions
                            </button>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            {EXPRESSION_PRESETS.map((preset) => {
                              const match = activeRefs.find(
                                (r) =>
                                  r.category === 'expression' &&
                                  r.label.toLowerCase().includes(preset.label.toLowerCase())
                              );
                              const isBusyThis = busy === `expr_${preset.id}`;
                              return (
                                <div
                                  key={preset.id}
                                  className="bg-[#111114] border border-white/[0.08] rounded-lg p-2 space-y-1.5"
                                >
                                  <div className="aspect-square rounded overflow-hidden bg-[#09090B] border border-white/10">
                                    {match ? (
                                      <MediaImage
                                        src={match.imageUrl}
                                        alt={preset.label}
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-[10px] text-[#6F6C65] text-center px-1">
                                        {preset.label}
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-medium text-[#F2F0EC] truncate">
                                      {preset.label}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={Boolean(busy)}
                                      onClick={() => handleGenerateExpression(preset)}
                                      className="text-[10px] text-[#C8A45D] hover:underline disabled:opacity-40 whitespace-nowrap"
                                    >
                                      {isBusyThis ? '...' : match ? 'Redo' : 'Gen'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Category Coverage Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                          {CATEGORIES.map((cat) => {
                            const items = activeRefs.filter((r) => r.category === cat);
                            return (
                              <div
                                key={cat}
                                className="bg-[#09090B] border border-white/[0.08] rounded-xl p-3 space-y-2.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-medium text-[#F2F0EC]">
                                    {REFERENCE_CATEGORY_META[cat].label}
                                  </span>
                                  <span className="text-[11px] font-mono tabular-nums text-[#A19E96]">
                                    {items.length}
                                  </span>
                                </div>
                                {items.length === 0 ? (
                                  <button
                                    type="button"
                                    disabled={Boolean(busy)}
                                    onClick={() => {
                                      setRefCategory(cat);
                                      handleGenerateReference(cat);
                                    }}
                                    className="w-full aspect-[3/4] rounded-lg border border-dashed border-white/15 hover:border-[#C8A45D]/50 flex flex-col items-center justify-center gap-1.5 text-[11px] text-[#6F6C65] hover:text-[#F2E2BE] transition-colors"
                                  >
                                    {busy === `gen_${cat}` ? (
                                      <Loader2 className="w-4 h-4 animate-spin text-[#C8A45D]" />
                                    ) : (
                                      <Plus className="w-4 h-4" />
                                    )}
                                    Generate {REFERENCE_CATEGORY_META[cat].shortLabel}
                                  </button>
                                ) : (
                                  <div className="space-y-2">
                                    {items.map((ref) => (
                                      <div key={ref.id} className="space-y-1.5">
                                        <div className="relative aspect-[3/4] rounded-lg overflow-hidden border border-white/10">
                                          <MediaImage
                                            src={ref.imageUrl}
                                            alt={ref.label}
                                            className="w-full h-full object-cover"
                                          />
                                        </div>
                                        <div className="text-[11px] text-[#F2F0EC] truncate">{ref.label}</div>
                                        <div className="flex items-center justify-between gap-1 text-[11px]">
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              disabled={busy === `appr_${ref.id}`}
                                              onClick={() => handleToggleApproveRef(ref)}
                                              className={`inline-flex items-center gap-1 px-2 py-1 rounded ${
                                                ref.approved
                                                  ? 'bg-[#14532D]/40 text-[#86EFAC]'
                                                  : 'bg-white/[0.06] text-[#A19E96] hover:text-[#F2F0EC]'
                                              }`}
                                              title={ref.approved ? 'Approved & protected' : 'Approve reference'}
                                            >
                                              <Check className="w-3 h-3" />
                                              {ref.approved ? 'Approved' : 'Approve'}
                                            </button>
                                            <button
                                              type="button"
                                              disabled={busy === `prim_${ref.id}`}
                                              onClick={() => handleSetPrimaryRef(ref)}
                                              className={`p-1 rounded ${
                                                ref.isPrimary
                                                  ? 'text-[#C8A45D]'
                                                  : 'text-[#6F6C65] hover:text-[#F2F0EC]'
                                              }`}
                                              title={ref.isPrimary ? 'Primary reference' : 'Set as primary'}
                                            >
                                              <Star className="w-3.5 h-3.5" fill={ref.isPrimary ? 'currentColor' : 'none'} />
                                            </button>
                                          </div>
                                          <button
                                            type="button"
                                            disabled={busy === `del_${ref.id}`}
                                            onClick={() => handleDeleteRef(ref)}
                                            className="p-1 text-[#6F6C65] hover:text-[#F87171]"
                                            title={ref.approved ? 'Unapprove first to delete' : 'Delete reference'}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* TAB 3: CONTROLLED APPEARANCE VERSIONS */}
                {activeTab === 'versions' && (
                  <div className="space-y-6">
                    {!persistedActive ? (
                      <div className="text-sm text-[#A19E96] py-8 text-center">
                        Save the character identity profile first to manage appearance versions.
                      </div>
                    ) : (
                      <>
                        <form
                          onSubmit={handleCreateAppearanceVersion}
                          className="bg-[#09090B] border border-white/[0.08] rounded-xl p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[#F2F0EC]">
                              Create Controlled Appearance Version
                            </span>
                            <span className="text-[11px] text-[#C8A45D]">
                              Facial identity remains locked
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="text"
                              value={verLabel}
                              onChange={(e) => setVerLabel(e.target.value)}
                              placeholder="Version label (e.g., Formal Gala, Rain Coat)"
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                            />
                            <input
                              type="text"
                              value={verHairstyle}
                              onChange={(e) => setVerHairstyle(e.target.value)}
                              placeholder="Hairstyle change (optional)"
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                            />
                            <input
                              type="text"
                              value={verClothing}
                              onChange={(e) => setVerClothing(e.target.value)}
                              placeholder="Clothing / wardrobe override"
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC] sm:col-span-2"
                            />
                            <input
                              type="text"
                              value={verExpression}
                              onChange={(e) => setVerExpression(e.target.value)}
                              placeholder="Facial expression (e.g., guarded calm)"
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                            />
                            <input
                              type="text"
                              value={verPose}
                              onChange={(e) => setVerPose(e.target.value)}
                              placeholder="Body pose (e.g., leaning forward)"
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                            />
                            <input
                              type="text"
                              value={verAccessories}
                              onChange={(e) => setVerAccessories(e.target.value)}
                              placeholder="Accessories (e.g., brass watch, scarf)"
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                            />
                            <input
                              type="text"
                              value={verMakeup}
                              onChange={(e) => setVerMakeup(e.target.value)}
                              placeholder="Makeup (e.g., rain-soaked natural)"
                              className="px-3 py-2 bg-[#111114] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                            />
                          </div>
                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={busy === 'version'}
                              className="px-4 py-2 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] text-xs font-semibold rounded-lg"
                            >
                              {busy === 'version' ? 'Saving...' : 'Save appearance version'}
                            </button>
                          </div>
                        </form>

                        <div className="space-y-2.5">
                          <div className="text-xs font-medium text-[#A19E96]">Version History (Append-Only)</div>
                          {activeVersions.length === 0 ? (
                            <p className="text-xs text-[#6F6C65]">No version snapshots recorded yet.</p>
                          ) : (
                            activeVersions.map((ver) => {
                              const isCurrent = persistedActive.activeAppearanceVersionId === ver.id;
                              return (
                                <div
                                  key={ver.id}
                                  className={`p-4 rounded-xl border space-y-2 ${
                                    isCurrent
                                      ? 'bg-[#17171B] border-[#C8A45D]/50'
                                      : 'bg-[#09090B] border-white/[0.08]'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <span className="text-xs font-mono text-[#C8A45D] tabular-nums mr-2">
                                        v{ver.versionNumber}
                                      </span>
                                      <span className="text-sm font-medium text-[#F2F0EC]">{ver.label}</span>
                                      <span className="text-[11px] text-[#6F6C65] ml-2">
                                        ({ver.changeType.replace('_', ' ')})
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={busy === `restore_${ver.id}`}
                                      onClick={() => handleRestoreVersion(ver)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-white/[0.06] hover:bg-white/[0.12] rounded text-[11px] text-[#F2F0EC]"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      Restore
                                    </button>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-[#A19E96]">
                                    {ver.clothing && <div>Wardrobe: <span className="text-[#F2F0EC]">{ver.clothing}</span></div>}
                                    {ver.hairstyle && <div>Hairstyle: <span className="text-[#F2F0EC]">{ver.hairstyle}</span></div>}
                                    {ver.facialExpression && <div>Expression: <span className="text-[#F2F0EC]">{ver.facialExpression}</span></div>}
                                    {ver.bodyPose && <div>Pose: <span className="text-[#F2F0EC]">{ver.bodyPose}</span></div>}
                                    {ver.accessories && <div>Accessories: <span className="text-[#F2F0EC]">{ver.accessories}</span></div>}
                                    {ver.makeup && <div>Makeup: <span className="text-[#F2F0EC]">{ver.makeup}</span></div>}
                                  </div>
                                  {ver.notes && <div className="text-[11px] text-[#6F6C65]">{ver.notes}</div>}
                                </div>
                              );
                            })
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* TAB 4: APPLY TO SCENES */}
                {activeTab === 'scenes' && (
                  <div className="space-y-4">
                    {!persistedActive ? (
                      <div className="text-sm text-[#A19E96] py-8 text-center">
                        Save the character first before attaching them to scenes.
                      </div>
                    ) : scenes.length === 0 ? (
                      <div className="text-sm text-[#A19E96] py-8 text-center">
                        No scenes exist yet. Create or extract scenes in Scene Studio first.
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <select
                            value={applyVersionId}
                            onChange={(e) => setApplyVersionId(e.target.value)}
                            className="px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                          >
                            <option value="">Default wardrobe & identity</option>
                            {activeVersions.map((v) => (
                              <option key={v.id} value={v.id}>
                                v{v.versionNumber} — {v.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={applyPose}
                            onChange={(e) => setApplyPose(e.target.value)}
                            placeholder="Scene pose (optional)"
                            className="px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                          />
                          <input
                            type="text"
                            value={applyExpression}
                            onChange={(e) => setApplyExpression(e.target.value)}
                            placeholder="Scene expression (optional)"
                            className="px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-xs text-[#F2F0EC]"
                          />
                        </div>

                        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                          {scenes.map((sc) => {
                            const checked = selectedSceneIds.includes(sc.id);
                            const alreadyBound = (sc.characterBindings || []).some(
                              (b) => b.characterId === persistedActive.id
                            );
                            return (
                              <label
                                key={sc.id}
                                className={`flex items-center justify-between gap-3 p-3 rounded-lg border cursor-pointer ${
                                  checked
                                    ? 'bg-[#17171B] border-[#C8A45D]/50'
                                    : 'bg-[#09090B] border-white/[0.08]'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setSelectedSceneIds((prev) =>
                                        prev.includes(sc.id)
                                          ? prev.filter((id) => id !== sc.id)
                                          : [...prev, sc.id]
                                      )
                                    }
                                    className="accent-[#C8A45D]"
                                  />
                                  <div className="min-w-0">
                                    <div className="text-xs font-mono text-[#C8A45D] tabular-nums">
                                      Scene {sc.sceneNumber}
                                    </div>
                                    <div className="text-sm text-[#F2F0EC] truncate">{sc.title}</div>
                                  </div>
                                </div>
                                {alreadyBound && (
                                  <span className="text-[11px] text-[#86EFAC] shrink-0">Already attached</span>
                                )}
                              </label>
                            );
                          })}
                        </div>

                        <div className="flex justify-end pt-2 border-t border-white/[0.08]">
                          <button
                            type="button"
                            disabled={busy === 'apply' || selectedSceneIds.length === 0}
                            onClick={handleApplyToScenes}
                            className="px-4 py-2 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-50 text-[#09090B] text-xs font-semibold rounded-lg"
                          >
                            {busy === 'apply'
                              ? 'Attaching...'
                              : `Attach to ${selectedSceneIds.length} scene(s)`}
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
