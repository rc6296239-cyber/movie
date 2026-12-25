import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, signInWithGoogle, signOutUser } from './lib/firebase';
import { fetchServerStatus } from './lib/api';
import {
  addMediaAsset,
  createProject,
  deleteCharacter,
  deleteMediaAsset,
  deleteProject,
  deleteScene,
  duplicateProject,
  ensureUserProfile,
  getProjectStory,
  getTimeline,
  listCharacterRefs,
  listCharacters,
  listCharacterVersions,
  listConsistencyChecks,
  listExports,
  listHistory,
  listMediaAssets,
  listProjects,
  listScenes,
  logHistory,
  reorderScenes,
  saveCharacter,
  saveExportJob,
  saveProjectStory,
  saveScene,
  saveTimeline,
  updateProject,
  updateUserProfile,
} from './lib/db';
import type {
  CharacterDoc,
  CharacterReferenceDoc,
  CharacterVersionDoc,
  ConsistencyCheckDoc,
  ExportJobDoc,
  HistoryEntryDoc,
  MediaAssetDoc,
  MovieFormat,
  MovieGenre,
  MovieLanguage,
  NavSection,
  ProjectDoc,
  ProjectStatus,
  ResolutionOption,
  SceneDoc,
  ServerStatus,
  StoryDoc,
  TimelineDoc,
  UserProfile,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StudioShell } from './components/StudioShell';
import { ConfirmModal } from './components/ConfirmModal';
import { HomeView } from './views/HomeView';
import { DashboardView } from './views/DashboardView';
import { CreateMovieView } from './views/CreateMovieView';
import { ProjectsView } from './views/ProjectsView';
import { StoryStudioView } from './views/StoryStudioView';
import { CharacterStudioView } from './views/CharacterStudioView';
import { SceneStudioView } from './views/SceneStudioView';
import { VoiceStudioView } from './views/VoiceStudioView';
import { MusicStudioView } from './views/MusicStudioView';
import { MediaLibraryView } from './views/MediaLibraryView';
import { MovieEditorView } from './views/MovieEditorView';
import { SettingsView } from './views/SettingsView';

function CineForgeWorkspace() {
  const [activeSection, setActiveSection] = useState<NavSection>('home');
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);

  const [projects, setProjects] = useState<ProjectDoc[]>([]);
  const [activeProject, setActiveProject] = useState<ProjectDoc | null>(null);
  const [story, setStory] = useState<StoryDoc | null>(null);
  const [characters, setCharacters] = useState<CharacterDoc[]>([]);
  const [characterRefs, setCharacterRefs] = useState<CharacterReferenceDoc[]>([]);
  const [characterVersions, setCharacterVersions] = useState<CharacterVersionDoc[]>([]);
  const [consistencyChecks, setConsistencyChecks] = useState<ConsistencyCheckDoc[]>([]);
  const [scenes, setScenes] = useState<SceneDoc[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAssetDoc[]>([]);
  const [timeline, setTimeline] = useState<TimelineDoc | null>(null);
  const [exportsList, setExportsList] = useState<ExportJobDoc[]>([]);
  const [history, setHistory] = useState<HistoryEntryDoc[]>([]);

  const [deleteTarget, setDeleteTarget] = useState<ProjectDoc | null>(null);
  const [authError, setAuthError] = useState('');

  // Load server capability status
  useEffect(() => {
    fetchServerStatus()
      .then(setServerStatus)
      .catch(() => setServerStatus(null));
  }, []);

  // Load project subcollections when activeProject changes
  const refreshProjectData = useCallback(async (uid: string, projectId: string) => {
    const [st, chars, refs, vers, checks, scs, assets, tl, exps, hist] = await Promise.all([
      getProjectStory(uid, projectId),
      listCharacters(uid, projectId),
      listCharacterRefs(uid, projectId),
      listCharacterVersions(uid, projectId),
      listConsistencyChecks(uid, projectId),
      listScenes(uid, projectId),
      listMediaAssets(uid, projectId),
      getTimeline(uid, projectId),
      listExports(uid, projectId),
      listHistory(uid, projectId),
    ]);
    setStory(st);
    setCharacters(chars);
    setCharacterRefs(refs);
    setCharacterVersions(vers);
    setConsistencyChecks(checks);
    setScenes(scs);
    setMediaAssets(assets);
    setTimeline(tl);
    setExportsList(exps);
    setHistory(hist);
  }, []);

  const refreshConsistencyData = useCallback(async () => {
    if (!user || !activeProject) return;
    const [refs, vers, checks, chars] = await Promise.all([
      listCharacterRefs(user.uid, activeProject.id),
      listCharacterVersions(user.uid, activeProject.id),
      listConsistencyChecks(user.uid, activeProject.id),
      listCharacters(user.uid, activeProject.id),
    ]);
    setCharacterRefs(refs);
    setCharacterVersions(vers);
    setConsistencyChecks(checks);
    setCharacters(chars);
  }, [user, activeProject]);

  const refreshScenes = useCallback(async () => {
    if (!user || !activeProject) return;
    const scs = await listScenes(user.uid, activeProject.id);
    setScenes(scs);
  }, [user, activeProject]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const profile = await ensureUserProfile(fbUser);
          setUser(profile);
          const projs = await listProjects(fbUser.uid);
          setProjects(projs);
          if (projs.length > 0) {
            setActiveProject((prev) => projs.find((p) => p.id === prev?.id) || projs[0]);
          }
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to load user workspace.');
        }
      } else {
        setUser(null);
        setProjects([]);
        setActiveProject(null);
        setStory(null);
        setCharacters([]);
        setCharacterRefs([]);
        setCharacterVersions([]);
        setConsistencyChecks([]);
        setScenes([]);
        setMediaAssets([]);
        setTimeline(null);
        setExportsList([]);
        setHistory([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (user && activeProject) {
      refreshProjectData(user.uid, activeProject.id).catch(() => {});
    }
  }, [user?.uid, activeProject?.id, refreshProjectData]);

  const handleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled or failed.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setActiveSection('home');
  };

  const handleSelectProject = (proj: ProjectDoc, nextSection?: NavSection) => {
    setActiveProject(proj);
    if (nextSection) setActiveSection(nextSection);
  };

  const handleCreateMovie = async (input: {
    title: string;
    logline: string;
    format: MovieFormat;
    genre: MovieGenre;
    language: MovieLanguage;
    targetDurationMin: number;
    audience: string;
    style: string;
    coverImageUrl: string;
    initialStory: string;
  }) => {
    if (!user) return;
    const proj = await createProject(user.uid, input);
    if (input.initialStory) {
      await saveProjectStory(user.uid, proj.id, {
        rawStory: input.initialStory,
        enhancedStory: '',
        screenplay: '',
        plotTwists: '',
        notes: '',
        manualEdited: true,
      });
    }
    const projs = await listProjects(user.uid);
    setProjects(projs);
    setActiveProject(proj);
    await refreshProjectData(user.uid, proj.id);
    setActiveSection('story');
  };

  const handleDuplicate = async (proj: ProjectDoc) => {
    if (!user) return;
    const copy = await duplicateProject(user.uid, proj);
    const projs = await listProjects(user.uid);
    setProjects(projs);
    setActiveProject(copy);
  };

  const handleDeleteConfirm = async () => {
    if (!user || !deleteTarget) return;
    await deleteProject(deleteTarget.id);
    const projs = await listProjects(user.uid);
    setProjects(projs);
    if (activeProject?.id === deleteTarget.id) {
      setActiveProject(projs[0] || null);
    }
    setDeleteTarget(null);
  };

  const handleUpdateProjectMeta = async (
    projectId: string,
    patch: { title?: string; logline?: string; status?: ProjectStatus; genre?: MovieGenre; language?: MovieLanguage; targetDurationMin?: number; audience?: string; style?: string }
  ) => {
    if (!user) return;
    await updateProject(projectId, patch);
    const projs = await listProjects(user.uid);
    setProjects(projs);
    const updated = projs.find((p) => p.id === projectId);
    if (updated && activeProject?.id === projectId) {
      setActiveProject(updated);
    }
  };

  const handleSaveStory = useCallback(
    async (data: {
      rawStory: string;
      enhancedStory: string;
      screenplay: string;
      plotTwists: string;
      notes: string;
      manualEdited: boolean;
    }) => {
      if (!user || !activeProject) return;
      await saveProjectStory(user.uid, activeProject.id, data);
      await logHistory(user.uid, activeProject.id, 'Updated story', 'Saved story & screenplay draft', 'story');
      const [st, hist] = await Promise.all([
        getProjectStory(user.uid, activeProject.id),
        listHistory(user.uid, activeProject.id),
      ]);
      setStory(st);
      setHistory(hist);
    },
    [user, activeProject]
  );

  const handleSaveCharacter = async (
    char: Partial<CharacterDoc> & Pick<CharacterDoc, 'name' | 'voiceName' | 'language'>
  ): Promise<CharacterDoc | null> => {
    if (!user || !activeProject) return null;
    const saved = await saveCharacter(user.uid, activeProject.id, char);
    const chars = await listCharacters(user.uid, activeProject.id);
    setCharacters(chars);
    await updateProject(activeProject.id, { characterCount: chars.length });
    setActiveProject((prev) => (prev ? { ...prev, characterCount: chars.length } : prev));
    setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? { ...p, characterCount: chars.length } : p)));
    await logHistory(user.uid, activeProject.id, 'Saved character', char.name, 'character');
    return saved;
  };

  const handleExtractedCharacters = async (chars: Array<Partial<CharacterDoc>>) => {
    if (!user || !activeProject) return;
    for (const c of chars) {
      if (!c.name) continue;
      await saveCharacter(user.uid, activeProject.id, {
        name: c.name,
        ageDescription: c.ageDescription || '',
        personality: c.personality || '',
        physicalAppearance: c.physicalAppearance || '',
        clothing: c.clothing || '',
        voiceDescription: c.voiceDescription || '',
        voiceName: c.voiceName || 'Kore',
        language: activeProject.language,
        background: c.background || '',
        consistencyPrompt: c.consistencyPrompt || '',
      });
    }
    const nextChars = await listCharacters(user.uid, activeProject.id);
    setCharacters(nextChars);
    await updateProject(activeProject.id, { characterCount: nextChars.length });
    setActiveProject((prev) => (prev ? { ...prev, characterCount: nextChars.length } : prev));
    setProjects((prev) =>
      prev.map((p) => (p.id === activeProject.id ? { ...p, characterCount: nextChars.length } : p))
    );
    await logHistory(user.uid, activeProject.id, 'Extracted characters', `Added ${chars.length} characters`, 'character');
  };

  const handleDeleteCharacter = async (characterId: string) => {
    if (!user || !activeProject) return;
    await deleteCharacter(activeProject.id, characterId);
    const nextChars = await listCharacters(user.uid, activeProject.id);
    setCharacters(nextChars);
    await updateProject(activeProject.id, { characterCount: nextChars.length });
    setActiveProject((prev) => (prev ? { ...prev, characterCount: nextChars.length } : prev));
  };

  const handleSaveScene = async (
    scene: Partial<SceneDoc> & Pick<SceneDoc, 'sceneNumber' | 'title' | 'durationSec' | 'videoStatus' | 'status'>
  ) => {
    if (!user || !activeProject) return;
    await saveScene(user.uid, activeProject.id, scene);
    const nextScenes = await listScenes(user.uid, activeProject.id);
    setScenes(nextScenes);
    await updateProject(activeProject.id, { sceneCount: nextScenes.length });
    setActiveProject((prev) => (prev ? { ...prev, sceneCount: nextScenes.length } : prev));
    setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? { ...p, sceneCount: nextScenes.length } : p)));
    await logHistory(user.uid, activeProject.id, 'Saved scene', `Scene ${scene.sceneNumber}: ${scene.title}`, 'scene');
  };

  const handleExtractedScenes = async (newScenes: Array<Partial<SceneDoc>>) => {
    if (!user || !activeProject) return;
    const base = scenes.length;
    for (let i = 0; i < newScenes.length; i++) {
      const s = newScenes[i];
      await saveScene(user.uid, activeProject.id, {
        sceneNumber: base + i + 1,
        title: s.title || `Scene ${base + i + 1}`,
        location: s.location || '',
        timeOfDay: s.timeOfDay || 'Night',
        charactersPresent: s.charactersPresent || [],
        description: s.description || '',
        dialogue: s.dialogue || '',
        cameraAngle: s.cameraAngle || 'Wide shot',
        cameraMovement: s.cameraMovement || 'Slow dolly',
        lighting: s.lighting || 'Cinematic',
        atmosphere: s.atmosphere || '',
        durationSec: Math.max(3, Math.min(60, Number(s.durationSec) || 6)),
        visualPrompt: s.visualPrompt || '',
        videoStatus: 'idle',
        status: 'draft',
      });
    }
    const nextScenes = await listScenes(user.uid, activeProject.id);
    setScenes(nextScenes);
    await updateProject(activeProject.id, { sceneCount: nextScenes.length });
    setActiveProject((prev) => (prev ? { ...prev, sceneCount: nextScenes.length } : prev));
    setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? { ...p, sceneCount: nextScenes.length } : p)));
    await logHistory(user.uid, activeProject.id, 'Created scenes', `Added ${newScenes.length} scenes`, 'scene');
  };

  const handleDeleteScene = async (sceneId: string) => {
    if (!user || !activeProject) return;
    await deleteScene(activeProject.id, sceneId);
    const nextScenes = await listScenes(user.uid, activeProject.id);
    setScenes(nextScenes);
    await updateProject(activeProject.id, { sceneCount: nextScenes.length });
    setActiveProject((prev) => (prev ? { ...prev, sceneCount: nextScenes.length } : prev));
  };

  const handleReorderScenes = async (ordered: SceneDoc[]) => {
    if (!user || !activeProject) return;
    setScenes(ordered.map((s, i) => ({ ...s, sceneNumber: i + 1 })));
    await reorderScenes(activeProject.id, ordered);
  };

  const handleRecordAsset = async (
    asset: Omit<MediaAssetDoc, 'id' | 'ownerId' | 'projectId' | 'createdAt'>
  ) => {
    if (!user || !activeProject) return;
    await addMediaAsset(user.uid, activeProject.id, asset);
    const next = await listMediaAssets(user.uid, activeProject.id);
    setMediaAssets(next);
  };

  const handleDeleteAsset = async (assetId: string) => {
    if (!user || !activeProject) return;
    await deleteMediaAsset(activeProject.id, assetId);
    const next = await listMediaAssets(user.uid, activeProject.id);
    setMediaAssets(next);
  };

  const handleAttachSceneAudio = async (sceneId: string, audioUrl: string) => {
    if (!user || !activeProject) return;
    const sc = scenes.find((s) => s.id === sceneId);
    if (!sc) return;
    await saveScene(user.uid, activeProject.id, { ...sc, audioUrl });
    setScenes(await listScenes(user.uid, activeProject.id));
  };

  const handleSaveTimeline = async (
    data: Pick<TimelineDoc, 'title' | 'zoom' | 'clips' | 'audioTracks' | 'subtitles' | 'textOverlays'>
  ) => {
    if (!user || !activeProject) return;
    await saveTimeline(user.uid, activeProject.id, data);
    setTimeline(await getTimeline(user.uid, activeProject.id));
    await logHistory(user.uid, activeProject.id, 'Saved timeline', `${data.clips.length} clips on timeline`, 'timeline');
  };

  const handleSaveExportRecord = async (record: {
    jobId: string;
    title: string;
    resolution: ResolutionOption;
    status: ExportJobDoc['status'];
    progress: number;
    outputUrl?: string;
    error?: string;
  }) => {
    if (!user || !activeProject) return;
    await saveExportJob(user.uid, activeProject.id, record);
    setExportsList(await listExports(user.uid, activeProject.id));
    if (record.status === 'completed') {
      await logHistory(user.uid, activeProject.id, 'Rendered MP4', record.title, 'export');
    }
  };

  const handleUpdateProfile = async (patch: {
    displayName: string;
    defaultLanguage: MovieLanguage;
    defaultStyle: string;
    defaultResolution: ResolutionOption;
  }) => {
    if (!user) return;
    await updateUserProfile(user.uid, patch);
    setUser({ ...user, ...patch });
  };

  return (
    <StudioShell
      activeSection={activeSection}
      onNavigate={setActiveSection}
      user={user}
      authReady={authReady}
      onSignIn={handleSignIn}
      onSignOut={handleSignOut}
      activeProject={activeProject}
      projects={projects}
      onSelectProject={(p) => handleSelectProject(p)}
    >
      {authError && (
        <div className="mb-6 text-sm text-[#FCA5A5] bg-[#7F1D1D]/25 border border-[#DC2626]/40 rounded-lg px-4 py-3">
          {authError}
        </div>
      )}

      {activeSection === 'home' && (
        <HomeView
          isAuthenticated={Boolean(user)}
          onSignIn={handleSignIn}
          onNavigate={setActiveSection}
          serverStatus={serverStatus}
        />
      )}

      {activeSection === 'dashboard' && (
        <DashboardView
          isAuthenticated={Boolean(user)}
          onSignIn={handleSignIn}
          projects={projects}
          activeProject={activeProject}
          history={history}
          exportsList={exportsList}
          serverStatus={serverStatus}
          onSelectProject={handleSelectProject}
          onDuplicateProject={handleDuplicate}
          onDeleteProject={(p) => setDeleteTarget(p)}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'create' && (
        <CreateMovieView
          isAuthenticated={Boolean(user)}
          onSignIn={handleSignIn}
          defaultLanguage={user?.defaultLanguage || 'English'}
          defaultStyle={user?.defaultStyle || 'Realistic Cinematic'}
          onCreate={handleCreateMovie}
        />
      )}

      {activeSection === 'projects' && (
        <ProjectsView
          isAuthenticated={Boolean(user)}
          onSignIn={handleSignIn}
          projects={projects}
          activeProject={activeProject}
          onSelectProject={handleSelectProject}
          onDuplicateProject={handleDuplicate}
          onDeleteProject={(p) => setDeleteTarget(p)}
          onUpdateProjectMeta={(id, patch) => handleUpdateProjectMeta(id, patch)}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'story' && (
        <StoryStudioView
          project={activeProject}
          story={story}
          onSaveStory={handleSaveStory}
          onUpdateProjectConfig={(patch) =>
            activeProject ? handleUpdateProjectMeta(activeProject.id, patch) : Promise.resolve()
          }
          onExtractedCharacters={handleExtractedCharacters}
          onExtractedScenes={handleExtractedScenes}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'characters' && (
        <CharacterStudioView
          ownerId={user?.uid || null}
          project={activeProject}
          story={story}
          characters={characters}
          characterRefs={characterRefs}
          characterVersions={characterVersions}
          scenes={scenes}
          onSaveCharacter={handleSaveCharacter}
          onDeleteCharacter={handleDeleteCharacter}
          onRefreshConsistencyData={refreshConsistencyData}
          onRefreshScenes={refreshScenes}
          onRecordAsset={handleRecordAsset}
          onExtractedCharacters={handleExtractedCharacters}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'scenes' && (
        <SceneStudioView
          ownerId={user?.uid || null}
          project={activeProject}
          story={story}
          characters={characters}
          characterRefs={characterRefs}
          characterVersions={characterVersions}
          consistencyChecks={consistencyChecks}
          scenes={scenes}
          onSaveScene={handleSaveScene}
          onDeleteScene={handleDeleteScene}
          onReorderScenes={handleReorderScenes}
          onExtractedScenes={handleExtractedScenes}
          onRefreshConsistencyData={refreshConsistencyData}
          onRefreshScenes={refreshScenes}
          onRecordAsset={handleRecordAsset}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'voice' && (
        <VoiceStudioView
          project={activeProject}
          characters={characters}
          scenes={scenes}
          mediaAssets={mediaAssets}
          onRecordAsset={handleRecordAsset}
          onAttachSceneAudio={handleAttachSceneAudio}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'music' && (
        <MusicStudioView
          project={activeProject}
          mediaAssets={mediaAssets}
          onRecordAsset={handleRecordAsset}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'editor' && (
        <MovieEditorView
          project={activeProject}
          scenes={scenes}
          mediaAssets={mediaAssets}
          timeline={timeline}
          exportsList={exportsList}
          defaultResolution={user?.defaultResolution || '720p'}
          onSaveTimeline={handleSaveTimeline}
          onSaveExportRecord={handleSaveExportRecord}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'media' && (
        <MediaLibraryView
          project={activeProject}
          mediaAssets={mediaAssets}
          onRecordAsset={handleRecordAsset}
          onDeleteAsset={handleDeleteAsset}
          onNavigate={setActiveSection}
        />
      )}

      {activeSection === 'settings' && (
        <SettingsView
          user={user}
          onSignIn={handleSignIn}
          onUpdateProfile={handleUpdateProfile}
          serverStatus={serverStatus}
        />
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete movie project?"
        description={`"${deleteTarget?.title || ''}" will be removed from your project list. This action cannot be undone.`}
        confirmLabel="Delete project"
        destructive
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </StudioShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CineForgeWorkspace />
    </ErrorBoundary>
  );
}
