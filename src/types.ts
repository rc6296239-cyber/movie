export type NavSection =
  | 'home'
  | 'dashboard'
  | 'create'
  | 'projects'
  | 'story'
  | 'characters'
  | 'scenes'
  | 'voice'
  | 'music'
  | 'editor'
  | 'media'
  | 'settings';

export type MovieFormat =
  | 'Short Film'
  | 'Feature Film'
  | 'Animated Movie'
  | 'Realistic Cinematic'
  | 'Series Pilot';

export type MovieGenre =
  | 'Horror'
  | 'Action'
  | 'Romance'
  | 'Comedy'
  | 'Thriller'
  | 'Fantasy'
  | 'Science Fiction'
  | 'Drama';

export type MovieLanguage = 'English' | 'Telugu' | 'Hindi';
export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';
export type ResolutionOption = '720p' | '1080p';
export type ProjectStatus = 'Draft' | 'Pre-Production' | 'In Production' | 'Editing' | 'Completed';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  defaultLanguage: MovieLanguage;
  defaultStyle: string;
  defaultResolution: ResolutionOption;
}

export interface ProjectDoc {
  id: string;
  ownerId: string;
  title: string;
  logline?: string;
  format: MovieFormat;
  genre: MovieGenre;
  language: MovieLanguage;
  targetDurationMin: number;
  audience: string;
  style: string;
  status: ProjectStatus;
  coverImageUrl?: string;
  sceneCount: number;
  characterCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoryDoc {
  id: string;
  ownerId: string;
  projectId: string;
  rawStory: string;
  enhancedStory: string;
  screenplay: string;
  plotTwists?: string;
  notes?: string;
  manualEdited: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ReferenceCategory =
  | 'front_portrait'
  | 'side_profile'
  | 'three_quarter'
  | 'full_body'
  | 'expression'
  | 'clothing';

export type CharacterVersionChangeType =
  | 'initial'
  | 'appearance_override'
  | 'reference_update'
  | 'identity_edit'
  | 'restored';

export type ConsistencyAttribute =
  | 'facial_structure'
  | 'eye_shape'
  | 'hairstyle'
  | 'skin_tone'
  | 'body_structure'
  | 'clothing'
  | 'other';

export interface ConsistencyFlag {
  attribute: ConsistencyAttribute;
  severity: 'low' | 'medium' | 'high';
  detail: string;
}

export interface CharacterIdentitySnapshot {
  permanentId?: string;
  name: string;
  ageDescription?: string;
  genderPresentation?: string;
  faceShape?: string;
  skinTone?: string;
  eyeShapeAndColor?: string;
  noseStructure?: string;
  hairstyle?: string;
  hairColor?: string;
  facialHair?: string;
  bodyStructure?: string;
  heightDescription?: string;
  distinctiveFeatures?: string;
  defaultClothing?: string;
  physicalAppearance?: string;
  personality?: string;
}

export interface CharacterDoc {
  id: string;
  ownerId: string;
  projectId: string;
  permanentId?: string;
  name: string;
  ageDescription?: string;
  genderPresentation?: string;
  faceShape?: string;
  skinTone?: string;
  eyeShapeAndColor?: string;
  noseStructure?: string;
  hairstyle?: string;
  hairColor?: string;
  facialHair?: string;
  bodyStructure?: string;
  heightDescription?: string;
  distinctiveFeatures?: string;
  defaultClothing?: string;
  personality?: string;
  physicalAppearance?: string;
  clothing?: string;
  voiceDescription?: string;
  voiceName: VoiceName;
  language: MovieLanguage;
  background?: string;
  referenceImageUrl?: string;
  consistencyPrompt?: string;
  identityLocked?: boolean;
  currentVersionNumber?: number;
  activeAppearanceVersionId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CharacterReferenceDoc {
  id: string;
  ownerId: string;
  projectId: string;
  characterId: string;
  category: ReferenceCategory;
  label: string;
  imageUrl: string;
  mimeType: string;
  approved: boolean;
  isPrimary: boolean;
  appearanceVersionId?: string;
  notes?: string;
  source: 'ai-generated' | 'uploaded';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CharacterVersionDoc {
  id: string;
  ownerId: string;
  projectId: string;
  characterId: string;
  versionNumber: number;
  label: string;
  changeType: CharacterVersionChangeType;
  clothing?: string;
  hairstyle?: string;
  facialExpression?: string;
  bodyPose?: string;
  accessories?: string;
  makeup?: string;
  identitySnapshot: CharacterIdentitySnapshot;
  referenceUrls?: string[];
  notes?: string;
  createdAt?: unknown;
}

export interface ConsistencyCheckDoc {
  id: string;
  ownerId: string;
  projectId: string;
  characterId: string;
  sceneId?: string;
  appearanceVersionId?: string;
  generatedImageUrl: string;
  referenceImageUrls?: string[];
  overallStatus: 'consistent' | 'minor_drift' | 'flagged' | 'error' | 'unverified';
  similarityAssessment: string;
  visualFlags: ConsistencyFlag[];
  providerLimitations: string;
  reviewDecision: 'pending' | 'approved' | 'rejected';
  reviewNotes?: string;
  modelUsed?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SceneCharacterBinding {
  characterId: string;
  permanentId?: string;
  characterName: string;
  appearanceVersionId?: string;
  clothingVersion?: string;
  appearanceInstructions?: string;
  pose?: string;
  expression?: string;
  referenceImageUrls?: string[];
}

export type SceneConsistencyStatus =
  | 'unchecked'
  | 'consistent'
  | 'minor_drift'
  | 'flagged'
  | 'approved'
  | 'rejected';

export interface SceneDoc {
  id: string;
  ownerId: string;
  projectId: string;
  sceneNumber: number;
  title: string;
  location?: string;
  timeOfDay?: string;
  charactersPresent?: string[];
  characterBindings?: SceneCharacterBinding[];
  consistencyStatus?: SceneConsistencyStatus;
  description?: string;
  dialogue?: string;
  cameraAngle?: string;
  cameraMovement?: string;
  lighting?: string;
  atmosphere?: string;
  durationSec: number;
  visualPrompt?: string;
  backgroundImageUrl?: string;
  backgroundPrompt?: string;
  lipsyncAudioUrl?: string;
  imageUrl?: string;
  videoUrl?: string;
  videoStatus: 'idle' | 'queued' | 'generating' | 'ready' | 'failed';
  videoError?: string;
  audioUrl?: string;
  status: 'draft' | 'approved' | 'rendering' | 'ready';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MediaAssetDoc {
  id: string;
  ownerId: string;
  projectId: string;
  kind: 'image' | 'video' | 'voice' | 'music' | 'sfx' | 'upload';
  title: string;
  mimeType: string;
  url: string;
  source: 'ai-generated' | 'synthesized' | 'uploaded' | 'rendered';
  sceneId?: string;
  characterId?: string;
  durationSec?: number;
  sizeBytes?: number;
  createdAt?: unknown;
}

export interface TimelineClip {
  id: string;
  sceneId?: string;
  sceneTitle: string;
  mediaUrl?: string;
  mediaKind: 'video' | 'image' | 'color';
  startOffsetSec: number;
  durationSec: number;
  transition: 'none' | 'fade' | 'dip-black';
  volume: number;
}

export interface TimelineAudioTrack {
  id: string;
  title: string;
  url: string;
  kind: 'dialogue' | 'music' | 'sfx';
  startSec: number;
  durationSec: number;
  volume: number;
}

export interface TimelineSubtitle {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
}

export interface TimelineTextOverlay {
  id: string;
  text: string;
  startSec: number;
  endSec: number;
  position: 'top' | 'center' | 'bottom';
}

export interface TimelineDoc {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  zoom: number;
  clips: TimelineClip[];
  audioTracks: TimelineAudioTrack[];
  subtitles: TimelineSubtitle[];
  textOverlays: TimelineTextOverlay[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExportJobDoc {
  id: string;
  ownerId: string;
  projectId: string;
  jobId: string;
  title: string;
  resolution: ResolutionOption;
  status: 'queued' | 'rendering' | 'completed' | 'failed';
  progress: number;
  outputUrl?: string;
  error?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HistoryEntryDoc {
  id: string;
  ownerId: string;
  projectId: string;
  action: string;
  summary: string;
  entityType: 'project' | 'story' | 'character' | 'scene' | 'voice' | 'music' | 'timeline' | 'export';
  createdAt?: unknown;
}

export interface ServerStatus {
  geminiConfigured: boolean;
  ffmpegAvailable: boolean;
  ffmpegVersion: string | null;
  firebaseConfigured: boolean;
  models: {
    text: string;
    image: string;
    video: string;
    ttsStandard: string;
    ttsExpressive: string;
    music: string;
    musicFull: string;
  };
  paidModels: string[];
}

export interface BackgroundJobInfo {
  id: string;
  ownerId: string;
  projectId: string;
  kind: 'video_generation' | 'movie_render';
  title: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: number;
  message: string;
  outputUrl?: string;
  filename?: string;
  error?: string;
  meta?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export const STATIC_MEDIA = {
  heroStage: '/src/assets/images/cineforge_hero_stage_1798199826350.jpg',
  sampleScifi: '/src/assets/images/cineforge_sample_scifi_1798199827917.jpg',
  sampleFantasy: '/src/assets/images/cineforge_sample_fantasy_1798199827401.jpg',
  sampleThriller: '/src/assets/images/cineforge_sample_thriller_1798199827736.jpg',
  avatarDirector: '/src/assets/images/cineforge_avatar_director_1798199829133.jpg',
};
