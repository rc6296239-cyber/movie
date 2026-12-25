import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  CharacterDoc,
  CharacterIdentitySnapshot,
  CharacterReferenceDoc,
  CharacterVersionDoc,
  ConsistencyCheckDoc,
  ExportJobDoc,
  HistoryEntryDoc,
  MediaAssetDoc,
  MovieFormat,
  MovieGenre,
  MovieLanguage,
  ProjectDoc,
  ProjectStatus,
  ResolutionOption,
  SceneCharacterBinding,
  SceneDoc,
  StoryDoc,
  TimelineDoc,
  UserProfile,
} from '../types';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '');
}

function clamp(str: string | undefined, max: number): string {
  return (str || '').slice(0, max);
}

// --- User Profile ---
export async function ensureUserProfile(user: {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'Director'),
        email: String(data.email || user.email || ''),
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : user.photoURL || undefined,
        defaultLanguage: (data.defaultLanguage as MovieLanguage) || 'English',
        defaultStyle: String(data.defaultStyle || 'Realistic Cinematic'),
        defaultResolution: (data.defaultResolution as ResolutionOption) || '720p',
      };
    }

    const profile = {
      displayName: clamp(user.displayName || 'Director', 120),
      email: clamp(user.email || 'user@cineforge.ai', 200),
      photoURL: clamp(user.photoURL || '', 600),
      defaultLanguage: 'English' as MovieLanguage,
      defaultStyle: 'Realistic Cinematic',
      defaultResolution: '720p' as ResolutionOption,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return {
      uid: user.uid,
      displayName: profile.displayName,
      email: profile.email,
      photoURL: profile.photoURL || undefined,
      defaultLanguage: profile.defaultLanguage,
      defaultStyle: profile.defaultStyle,
      defaultResolution: profile.defaultResolution,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Pick<UserProfile, 'displayName' | 'defaultLanguage' | 'defaultStyle' | 'defaultResolution'>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clamp(patch.displayName.trim() || 'Director', 120),
      defaultLanguage: patch.defaultLanguage,
      defaultStyle: clamp(patch.defaultStyle, 80),
      defaultResolution: patch.defaultResolution,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- History ---
export async function logHistory(
  ownerId: string,
  projectId: string,
  action: string,
  summary: string,
  entityType: HistoryEntryDoc['entityType']
): Promise<void> {
  const id = makeId('hist');
  const path = `projects/${projectId}/history/${id}`;
  try {
    await setDoc(doc(db, 'projects', projectId, 'history', id), {
      ownerId,
      projectId,
      action: clamp(action, 80),
      summary: clamp(summary, 500),
      entityType,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listHistory(ownerId: string, projectId: string): Promise<HistoryEntryDoc[]> {
  const path = `projects/${projectId}/history`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'history'),
      where('ownerId', '==', ownerId),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<HistoryEntryDoc, 'id'>) }))
      .sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// --- Projects ---
export async function listProjects(ownerId: string): Promise<ProjectDoc[]> {
  const path = 'projects';
  try {
    const q = query(
      collection(db, 'projects'),
      where('ownerId', '==', ownerId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectDoc, 'id'>) }))
      .sort((a, b) => {
        const ta = (a.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
        const tb = (b.updatedAt as { seconds?: number } | undefined)?.seconds || 0;
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createProject(
  ownerId: string,
  input: {
    title: string;
    logline?: string;
    format: MovieFormat;
    genre: MovieGenre;
    language: MovieLanguage;
    targetDurationMin: number;
    audience: string;
    style: string;
    coverImageUrl?: string;
  }
): Promise<ProjectDoc> {
  const id = makeId('proj');
  const path = `projects/${id}`;
  const payload = {
    ownerId,
    title: clamp(input.title.trim() || 'Untitled Movie', 140),
    logline: clamp(input.logline, 600),
    format: input.format,
    genre: input.genre,
    language: input.language,
    targetDurationMin: Math.max(1, Math.min(240, Number(input.targetDurationMin) || 5)),
    audience: clamp(input.audience || 'General Audience', 60),
    style: clamp(input.style || 'Realistic Cinematic', 100),
    status: 'Draft' as ProjectStatus,
    coverImageUrl: clamp(input.coverImageUrl, 600),
    sceneCount: 0,
    characterCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', id), payload);
    await logHistory(ownerId, id, 'Created project', `Created "${payload.title}" (${payload.genre})`, 'project');
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProject(
  projectId: string,
  patch: Partial<
    Pick<
      ProjectDoc,
      | 'title'
      | 'logline'
      | 'format'
      | 'genre'
      | 'language'
      | 'targetDurationMin'
      | 'audience'
      | 'style'
      | 'status'
      | 'coverImageUrl'
      | 'sceneCount'
      | 'characterCount'
    >
  >
): Promise<void> {
  const path = `projects/${projectId}`;
  const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) safePatch.title = clamp(patch.title, 140);
  if (patch.logline !== undefined) safePatch.logline = clamp(patch.logline, 600);
  if (patch.format !== undefined) safePatch.format = patch.format;
  if (patch.genre !== undefined) safePatch.genre = patch.genre;
  if (patch.language !== undefined) safePatch.language = patch.language;
  if (patch.targetDurationMin !== undefined) {
    safePatch.targetDurationMin = Math.max(1, Math.min(240, Number(patch.targetDurationMin)));
  }
  if (patch.audience !== undefined) safePatch.audience = clamp(patch.audience, 60);
  if (patch.style !== undefined) safePatch.style = clamp(patch.style, 100);
  if (patch.status !== undefined) safePatch.status = patch.status;
  if (patch.coverImageUrl !== undefined) safePatch.coverImageUrl = clamp(patch.coverImageUrl, 600);
  if (patch.sceneCount !== undefined) safePatch.sceneCount = Math.max(0, Math.min(500, patch.sceneCount));
  if (patch.characterCount !== undefined) {
    safePatch.characterCount = Math.max(0, Math.min(200, patch.characterCount));
  }

  try {
    await updateDoc(doc(db, 'projects', projectId), safePatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteProject(projectId: string): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function duplicateProject(ownerId: string, source: ProjectDoc): Promise<ProjectDoc> {
  const copy = await createProject(ownerId, {
    title: `${source.title} (Copy)`.slice(0, 140),
    logline: source.logline,
    format: source.format,
    genre: source.genre,
    language: source.language,
    targetDurationMin: source.targetDurationMin,
    audience: source.audience,
    style: source.style,
    coverImageUrl: source.coverImageUrl,
  });

  const story = await getProjectStory(ownerId, source.id);
  if (story) {
    await saveProjectStory(ownerId, copy.id, {
      rawStory: story.rawStory,
      enhancedStory: story.enhancedStory,
      screenplay: story.screenplay,
      plotTwists: story.plotTwists,
      notes: story.notes,
      manualEdited: story.manualEdited,
    });
  }

  const chars = await listCharacters(ownerId, source.id);
  for (const ch of chars) {
    await saveCharacter(ownerId, copy.id, {
      name: ch.name,
      ageDescription: ch.ageDescription,
      personality: ch.personality,
      physicalAppearance: ch.physicalAppearance,
      clothing: ch.clothing,
      voiceDescription: ch.voiceDescription,
      voiceName: ch.voiceName,
      language: ch.language,
      background: ch.background,
      referenceImageUrl: ch.referenceImageUrl,
      consistencyPrompt: ch.consistencyPrompt,
    });
  }

  const scenes = await listScenes(ownerId, source.id);
  for (const sc of scenes) {
    await saveScene(ownerId, copy.id, {
      sceneNumber: sc.sceneNumber,
      title: sc.title,
      location: sc.location,
      timeOfDay: sc.timeOfDay,
      charactersPresent: sc.charactersPresent,
      description: sc.description,
      dialogue: sc.dialogue,
      cameraAngle: sc.cameraAngle,
      cameraMovement: sc.cameraMovement,
      lighting: sc.lighting,
      atmosphere: sc.atmosphere,
      durationSec: sc.durationSec,
      visualPrompt: sc.visualPrompt,
      imageUrl: sc.imageUrl,
      videoUrl: sc.videoUrl,
      videoStatus: sc.videoStatus,
      status: sc.status,
    });
  }

  await updateProject(copy.id, { sceneCount: scenes.length, characterCount: chars.length });
  await logHistory(ownerId, copy.id, 'Duplicated project', `Cloned from "${source.title}"`, 'project');
  return { ...copy, sceneCount: scenes.length, characterCount: chars.length };
}

// --- Story ---
export async function getProjectStory(ownerId: string, projectId: string): Promise<StoryDoc | null> {
  const path = `projects/${projectId}/stories/main`;
  try {
    const snap = await getDoc(doc(db, 'projects', projectId, 'stories', 'main'));
    if (!snap.exists()) return null;
    const data = snap.data() as Omit<StoryDoc, 'id'>;
    if (data.ownerId !== ownerId) return null;
    return { id: snap.id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveProjectStory(
  ownerId: string,
  projectId: string,
  data: Pick<StoryDoc, 'rawStory' | 'enhancedStory' | 'screenplay' | 'plotTwists' | 'notes' | 'manualEdited'>
): Promise<void> {
  const path = `projects/${projectId}/stories/main`;
  const ref = doc(db, 'projects', projectId, 'stories', 'main');
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        rawStory: clamp(data.rawStory, 60000),
        enhancedStory: clamp(data.enhancedStory, 80000),
        screenplay: clamp(data.screenplay, 120000),
        plotTwists: clamp(data.plotTwists, 20000),
        notes: clamp(data.notes, 10000),
        manualEdited: Boolean(data.manualEdited),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId,
        projectId,
        rawStory: clamp(data.rawStory, 60000),
        enhancedStory: clamp(data.enhancedStory, 80000),
        screenplay: clamp(data.screenplay, 120000),
        plotTwists: clamp(data.plotTwists, 20000),
        notes: clamp(data.notes, 10000),
        manualEdited: Boolean(data.manualEdited),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Characters ---
export async function listCharacters(ownerId: string, projectId: string): Promise<CharacterDoc[]> {
  const path = `projects/${projectId}/characters`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'characters'),
      where('ownerId', '==', ownerId),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CharacterDoc, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

function cleanIdentitySnapshot(snapshot: CharacterIdentitySnapshot): Record<string, string> {
  const out: Record<string, string> = { name: clamp(snapshot.name || 'Unnamed Character', 120) };
  const mapPairs: Array<[keyof CharacterIdentitySnapshot, number]> = [
    ['permanentId', 64],
    ['ageDescription', 120],
    ['genderPresentation', 80],
    ['faceShape', 120],
    ['skinTone', 120],
    ['eyeShapeAndColor', 160],
    ['noseStructure', 160],
    ['hairstyle', 160],
    ['hairColor', 100],
    ['facialHair', 120],
    ['bodyStructure', 160],
    ['heightDescription', 100],
    ['distinctiveFeatures', 600],
    ['defaultClothing', 800],
    ['physicalAppearance', 1000],
    ['personality', 800],
  ];
  for (const [key, max] of mapPairs) {
    const val = snapshot[key];
    if (typeof val === 'string' && val.trim()) {
      out[key] = clamp(val, max);
    }
  }
  return out;
}

function cleanSceneBindings(bindings?: SceneCharacterBinding[]): SceneCharacterBinding[] {
  return (bindings || []).slice(0, 20).map((b) => ({
    characterId: clamp(b.characterId, 128),
    permanentId: clamp(b.permanentId, 64),
    characterName: clamp(b.characterName, 120),
    appearanceVersionId: clamp(b.appearanceVersionId, 128),
    clothingVersion: clamp(b.clothingVersion, 120),
    appearanceInstructions: clamp(b.appearanceInstructions, 600),
    pose: clamp(b.pose, 200),
    expression: clamp(b.expression, 200),
    referenceImageUrls: (b.referenceImageUrls || []).slice(0, 4).map((u) => clamp(u, 600)),
  }));
}

export async function saveCharacter(
  ownerId: string,
  projectId: string,
  data: Partial<CharacterDoc> & Pick<CharacterDoc, 'name' | 'voiceName' | 'language'>
): Promise<CharacterDoc> {
  const id = data.id || makeId('char');
  const path = `projects/${projectId}/characters/${id}`;
  const ref = doc(db, 'projects', projectId, 'characters', id);
  const generatedPermId =
    data.permanentId?.trim() ||
    `CHAR-${Math.random().toString(36).slice(2, 6).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

  const fields: Record<string, unknown> = {
    name: clamp(data.name.trim() || 'Unnamed Character', 120),
    ageDescription: clamp(data.ageDescription, 120),
    genderPresentation: clamp(data.genderPresentation, 80),
    faceShape: clamp(data.faceShape, 120),
    skinTone: clamp(data.skinTone, 120),
    eyeShapeAndColor: clamp(data.eyeShapeAndColor, 160),
    noseStructure: clamp(data.noseStructure, 160),
    hairstyle: clamp(data.hairstyle, 160),
    hairColor: clamp(data.hairColor, 100),
    facialHair: clamp(data.facialHair, 120),
    bodyStructure: clamp(data.bodyStructure, 160),
    heightDescription: clamp(data.heightDescription, 100),
    distinctiveFeatures: clamp(data.distinctiveFeatures, 600),
    defaultClothing: clamp(data.defaultClothing ?? data.clothing, 800),
    personality: clamp(data.personality, 800),
    physicalAppearance: clamp(data.physicalAppearance, 1000),
    clothing: clamp(data.clothing ?? data.defaultClothing, 800),
    voiceDescription: clamp(data.voiceDescription, 500),
    voiceName: data.voiceName,
    language: data.language,
    background: clamp(data.background, 1500),
    referenceImageUrl: clamp(data.referenceImageUrl, 600),
    consistencyPrompt: clamp(data.consistencyPrompt, 1200),
    identityLocked: Boolean(data.identityLocked ?? false),
    currentVersionNumber: Math.max(1, Math.min(1000, Math.round(data.currentVersionNumber || 1))),
    activeAppearanceVersionId: clamp(data.activeAppearanceVersionId, 128),
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingData = snap.data() as Record<string, unknown>;
      const existingPermId = typeof existingData.permanentId === 'string' && existingData.permanentId.trim()
        ? existingData.permanentId
        : generatedPermId;
      fields.permanentId = existingPermId;
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      fields.permanentId = generatedPermId;
      await setDoc(ref, {
        ownerId,
        projectId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id,
      ownerId,
      projectId,
      ...(fields as Omit<CharacterDoc, 'id' | 'ownerId' | 'projectId'>),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCharacter(projectId: string, characterId: string): Promise<void> {
  const path = `projects/${projectId}/characters/${characterId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'characters', characterId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Character Reference Library ---
export async function listCharacterRefs(
  ownerId: string,
  projectId: string
): Promise<CharacterReferenceDoc[]> {
  const path = `projects/${projectId}/characterRefs`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'characterRefs'),
      where('ownerId', '==', ownerId),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CharacterReferenceDoc, 'id'>) }))
      .sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addCharacterRef(
  ownerId: string,
  projectId: string,
  data: Omit<CharacterReferenceDoc, 'id' | 'ownerId' | 'projectId' | 'createdAt' | 'updatedAt'>
): Promise<CharacterReferenceDoc> {
  const id = makeId('cref');
  const path = `projects/${projectId}/characterRefs/${id}`;
  const payload = {
    ownerId,
    projectId,
    characterId: clamp(data.characterId, 128),
    category: data.category,
    label: clamp(data.label.trim() || 'Reference image', 120),
    imageUrl: clamp(data.imageUrl, 600),
    mimeType: clamp(data.mimeType || 'image/png', 100),
    approved: Boolean(data.approved),
    isPrimary: Boolean(data.isPrimary),
    appearanceVersionId: clamp(data.appearanceVersionId, 128),
    notes: clamp(data.notes, 400),
    source: data.source,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'characterRefs', id), payload);
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateCharacterRef(
  projectId: string,
  refId: string,
  patch: Partial<Pick<CharacterReferenceDoc, 'category' | 'label' | 'imageUrl' | 'mimeType' | 'approved' | 'isPrimary' | 'appearanceVersionId' | 'notes'>>
): Promise<void> {
  const path = `projects/${projectId}/characterRefs/${refId}`;
  const safe: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.category !== undefined) safe.category = patch.category;
  if (patch.label !== undefined) safe.label = clamp(patch.label, 120);
  if (patch.imageUrl !== undefined) safe.imageUrl = clamp(patch.imageUrl, 600);
  if (patch.mimeType !== undefined) safe.mimeType = clamp(patch.mimeType, 100);
  if (patch.approved !== undefined) safe.approved = Boolean(patch.approved);
  if (patch.isPrimary !== undefined) safe.isPrimary = Boolean(patch.isPrimary);
  if (patch.appearanceVersionId !== undefined) safe.appearanceVersionId = clamp(patch.appearanceVersionId, 128);
  if (patch.notes !== undefined) safe.notes = clamp(patch.notes, 400);

  try {
    await updateDoc(doc(db, 'projects', projectId, 'characterRefs', refId), safe);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCharacterRef(projectId: string, refId: string): Promise<void> {
  const path = `projects/${projectId}/characterRefs/${refId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'characterRefs', refId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Character Version History (Append-Only) ---
export async function listCharacterVersions(
  ownerId: string,
  projectId: string
): Promise<CharacterVersionDoc[]> {
  const path = `projects/${projectId}/characterVersions`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'characterVersions'),
      where('ownerId', '==', ownerId),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<CharacterVersionDoc, 'id'>) }))
      .sort((a, b) => b.versionNumber - a.versionNumber);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addCharacterVersion(
  ownerId: string,
  projectId: string,
  data: Omit<CharacterVersionDoc, 'id' | 'ownerId' | 'projectId' | 'createdAt'>
): Promise<CharacterVersionDoc> {
  const id = makeId('cver');
  const path = `projects/${projectId}/characterVersions/${id}`;
  const cleanedSnapshot = cleanIdentitySnapshot(data.identitySnapshot);
  const payload = {
    ownerId,
    projectId,
    characterId: clamp(data.characterId, 128),
    versionNumber: Math.max(1, Math.min(1000, Math.round(data.versionNumber))),
    label: clamp(data.label.trim() || `Version ${data.versionNumber}`, 120),
    changeType: data.changeType,
    clothing: clamp(data.clothing, 800),
    hairstyle: clamp(data.hairstyle, 200),
    facialExpression: clamp(data.facialExpression, 200),
    bodyPose: clamp(data.bodyPose, 200),
    accessories: clamp(data.accessories, 400),
    makeup: clamp(data.makeup, 400),
    identitySnapshot: cleanedSnapshot,
    referenceUrls: (data.referenceUrls || []).slice(0, 10).map((u) => clamp(u, 600)),
    notes: clamp(data.notes, 600),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'characterVersions', id), payload);
    return {
      id,
      ownerId,
      projectId,
      characterId: payload.characterId,
      versionNumber: payload.versionNumber,
      label: payload.label,
      changeType: payload.changeType,
      clothing: payload.clothing,
      hairstyle: payload.hairstyle,
      facialExpression: payload.facialExpression,
      bodyPose: payload.bodyPose,
      accessories: payload.accessories,
      makeup: payload.makeup,
      identitySnapshot: data.identitySnapshot,
      referenceUrls: payload.referenceUrls,
      notes: payload.notes,
      createdAt: payload.createdAt,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Visual Consistency Checks ---
export async function listConsistencyChecks(
  ownerId: string,
  projectId: string
): Promise<ConsistencyCheckDoc[]> {
  const path = `projects/${projectId}/consistencyChecks`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'consistencyChecks'),
      where('ownerId', '==', ownerId),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ConsistencyCheckDoc, 'id'>) }))
      .sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addConsistencyCheck(
  ownerId: string,
  projectId: string,
  data: Omit<ConsistencyCheckDoc, 'id' | 'ownerId' | 'projectId' | 'createdAt' | 'updatedAt'>
): Promise<ConsistencyCheckDoc> {
  const id = makeId('cck');
  const path = `projects/${projectId}/consistencyChecks/${id}`;
  const payload = {
    ownerId,
    projectId,
    characterId: clamp(data.characterId, 128),
    sceneId: clamp(data.sceneId, 128),
    appearanceVersionId: clamp(data.appearanceVersionId, 128),
    generatedImageUrl: clamp(data.generatedImageUrl, 600),
    referenceImageUrls: (data.referenceImageUrls || []).slice(0, 6).map((u) => clamp(u, 600)),
    overallStatus: data.overallStatus,
    similarityAssessment: clamp(data.similarityAssessment, 1200),
    visualFlags: (data.visualFlags || []).slice(0, 20).map((f) => ({
      attribute: f.attribute,
      severity: f.severity,
      detail: clamp(f.detail, 300),
    })),
    providerLimitations: clamp(data.providerLimitations, 600),
    reviewDecision: data.reviewDecision,
    reviewNotes: clamp(data.reviewNotes, 600),
    modelUsed: clamp(data.modelUsed, 100),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'consistencyChecks', id), payload);
    return {
      id,
      ...payload,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateConsistencyCheckDecision(
  projectId: string,
  checkId: string,
  reviewDecision: ConsistencyCheckDoc['reviewDecision'],
  reviewNotes?: string
): Promise<void> {
  const path = `projects/${projectId}/consistencyChecks/${checkId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId, 'consistencyChecks', checkId), {
      reviewDecision,
      reviewNotes: clamp(reviewNotes, 600),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Scenes ---
export async function listScenes(ownerId: string, projectId: string): Promise<SceneDoc[]> {
  const path = `projects/${projectId}/scenes`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'scenes'),
      where('ownerId', '==', ownerId),
      limit(200)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<SceneDoc, 'id'>) }))
      .sort((a, b) => a.sceneNumber - b.sceneNumber);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveScene(
  ownerId: string,
  projectId: string,
  data: Partial<SceneDoc> & Pick<SceneDoc, 'sceneNumber' | 'title' | 'durationSec' | 'videoStatus' | 'status'>
): Promise<SceneDoc> {
  const id = data.id || makeId('scene');
  const path = `projects/${projectId}/scenes/${id}`;
  const ref = doc(db, 'projects', projectId, 'scenes', id);
  const fields = {
    sceneNumber: Math.max(1, Math.min(500, Math.round(data.sceneNumber))),
    title: clamp(data.title.trim() || `Scene ${data.sceneNumber}`, 160),
    location: clamp(data.location, 200),
    timeOfDay: clamp(data.timeOfDay, 60),
    charactersPresent: (data.charactersPresent || []).slice(0, 20).map((s) => clamp(String(s), 80)),
    characterBindings: cleanSceneBindings(data.characterBindings),
    consistencyStatus: data.consistencyStatus || 'unchecked',
    description: clamp(data.description, 3000),
    dialogue: clamp(data.dialogue, 5000),
    cameraAngle: clamp(data.cameraAngle, 120),
    cameraMovement: clamp(data.cameraMovement, 120),
    lighting: clamp(data.lighting, 200),
    atmosphere: clamp(data.atmosphere, 200),
    durationSec: Math.max(1, Math.min(600, Number(data.durationSec) || 6)),
    visualPrompt: clamp(data.visualPrompt, 2500),
    backgroundImageUrl: clamp(data.backgroundImageUrl, 600),
    backgroundPrompt: clamp(data.backgroundPrompt, 1500),
    lipsyncAudioUrl: clamp(data.lipsyncAudioUrl, 600),
    imageUrl: clamp(data.imageUrl, 600),
    videoUrl: clamp(data.videoUrl, 600),
    videoStatus: data.videoStatus,
    videoError: clamp(data.videoError, 1000),
    audioUrl: clamp(data.audioUrl, 600),
    status: data.status,
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId,
        projectId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { id, ownerId, projectId, ...fields };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteScene(projectId: string, sceneId: string): Promise<void> {
  const path = `projects/${projectId}/scenes/${sceneId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'scenes', sceneId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function reorderScenes(projectId: string, scenes: SceneDoc[]): Promise<void> {
  const path = `projects/${projectId}/scenes`;
  try {
    const batch = writeBatch(db);
    scenes.forEach((sc, idx) => {
      batch.update(doc(db, 'projects', projectId, 'scenes', sc.id), {
        sceneNumber: idx + 1,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Media Assets ---
export async function listMediaAssets(ownerId: string, projectId: string): Promise<MediaAssetDoc[]> {
  const path = `projects/${projectId}/mediaAssets`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'mediaAssets'),
      where('ownerId', '==', ownerId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MediaAssetDoc, 'id'>) }))
      .sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function addMediaAsset(
  ownerId: string,
  projectId: string,
  data: Omit<MediaAssetDoc, 'id' | 'ownerId' | 'projectId' | 'createdAt'>
): Promise<MediaAssetDoc> {
  const id = makeId('media');
  const path = `projects/${projectId}/mediaAssets/${id}`;
  const payload = {
    ownerId,
    projectId,
    kind: data.kind,
    title: clamp(data.title, 180),
    mimeType: clamp(data.mimeType, 100),
    url: clamp(data.url, 600),
    source: data.source,
    sceneId: clamp(data.sceneId, 128),
    characterId: clamp(data.characterId, 128),
    durationSec: Math.max(0, Math.min(7200, Number(data.durationSec) || 0)),
    sizeBytes: Math.max(0, Math.min(500000000, Number(data.sizeBytes) || 0)),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projects', projectId, 'mediaAssets', id), payload);
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteMediaAsset(projectId: string, assetId: string): Promise<void> {
  const path = `projects/${projectId}/mediaAssets/${assetId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId, 'mediaAssets', assetId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Timeline ---
export async function getTimeline(ownerId: string, projectId: string): Promise<TimelineDoc | null> {
  const path = `projects/${projectId}/timelines/main`;
  try {
    const snap = await getDoc(doc(db, 'projects', projectId, 'timelines', 'main'));
    if (!snap.exists()) return null;
    const data = snap.data() as Omit<TimelineDoc, 'id'>;
    if (data.ownerId !== ownerId) return null;
    return { id: snap.id, ...data };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveTimeline(
  ownerId: string,
  projectId: string,
  data: Pick<TimelineDoc, 'title' | 'zoom' | 'clips' | 'audioTracks' | 'subtitles' | 'textOverlays'>
): Promise<void> {
  const path = `projects/${projectId}/timelines/main`;
  const ref = doc(db, 'projects', projectId, 'timelines', 'main');
  const fields = {
    title: clamp(data.title, 160),
    zoom: Math.max(0.25, Math.min(4, Number(data.zoom) || 1)),
    clips: data.clips.slice(0, 200),
    audioTracks: data.audioTracks.slice(0, 100),
    subtitles: data.subtitles.slice(0, 300),
    textOverlays: data.textOverlays.slice(0, 100),
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ownerId,
        projectId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Exports ---
export async function listExports(ownerId: string, projectId: string): Promise<ExportJobDoc[]> {
  const path = `projects/${projectId}/exports`;
  try {
    const q = query(
      collection(db, 'projects', projectId, 'exports'),
      where('ownerId', '==', ownerId),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ExportJobDoc, 'id'>) }))
      .sort((a, b) => {
        const ta = (a.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        const tb = (b.createdAt as { seconds?: number } | undefined)?.seconds || 0;
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveExportJob(
  ownerId: string,
  projectId: string,
  data: {
    jobId: string;
    title: string;
    resolution: ResolutionOption;
    status: ExportJobDoc['status'];
    progress: number;
    outputUrl?: string;
    error?: string;
  }
): Promise<void> {
  const id = data.jobId;
  const path = `projects/${projectId}/exports/${id}`;
  const ref = doc(db, 'projects', projectId, 'exports', id);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const prev = existing.data() as { status?: string };
      if (prev.status === 'completed' || prev.status === 'failed') return;
      await updateDoc(ref, {
        status: data.status,
        progress: Math.max(0, Math.min(100, Math.round(data.progress))),
        outputUrl: clamp(data.outputUrl, 600),
        error: clamp(data.error, 1000),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId,
        projectId,
        jobId: data.jobId,
        title: clamp(data.title, 180),
        resolution: data.resolution,
        status: data.status,
        progress: Math.max(0, Math.min(100, Math.round(data.progress))),
        outputUrl: clamp(data.outputUrl, 600),
        error: clamp(data.error, 1000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
