import React from 'react';
import { ArrowRight, Copy, FolderOpen, Plus, Trash2 } from 'lucide-react';
import type {
  ExportJobDoc,
  HistoryEntryDoc,
  NavSection,
  ProjectDoc,
  ServerStatus,
} from '../types';
import { MediaImage } from '../components/MediaImage';

interface DashboardViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  projects: ProjectDoc[];
  activeProject: ProjectDoc | null;
  history: HistoryEntryDoc[];
  exportsList: ExportJobDoc[];
  serverStatus: ServerStatus | null;
  onSelectProject: (project: ProjectDoc, nextSection?: NavSection) => void;
  onDuplicateProject: (project: ProjectDoc) => void;
  onDeleteProject: (project: ProjectDoc) => void;
  onNavigate: (section: NavSection) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  isAuthenticated,
  onSignIn,
  projects,
  activeProject,
  history,
  exportsList,
  serverStatus,
  onSelectProject,
  onDuplicateProject,
  onDeleteProject,
  onNavigate,
}) => {
  if (!isAuthenticated) {
    return (
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="font-display text-2xl font-medium mb-3">Sign in to access your studio</h2>
        <p className="text-sm text-[#A19E96] mb-6 leading-relaxed">
          Your movie projects, screenplays, characters, scenes, timelines, and exports are saved privately to your Google account.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-6 py-2.5 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-sm font-semibold rounded-lg transition-colors"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const totalScenes = projects.reduce((sum, p) => sum + (p.sceneCount || 0), 0);
  const totalChars = projects.reduce((sum, p) => sum + (p.characterCount || 0), 0);
  const completedExports = exportsList.filter((e) => e.status === 'completed').length;

  return (
    <div className="space-y-8">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Production dashboard</h1>
          <p className="text-sm text-[#A19E96] mt-1">
            {activeProject
              ? `Currently focused on ${activeProject.title} · ${activeProject.genre} · ${activeProject.language}`
              : 'Create your first movie project to unlock every studio tool.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('create')}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-sm font-semibold rounded-lg transition-colors whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" strokeWidth={2} />
          Create Movie
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-b border-white/[0.08] divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
        <div className="py-5 px-4 lg:pl-0">
          <div className="text-xs text-[#A19E96] mb-1">Movie projects</div>
          <div className="text-2xl font-semibold text-[#F2F0EC] font-mono tabular-nums">
            {projects.length}
          </div>
        </div>
        <div className="py-5 px-4">
          <div className="text-xs text-[#A19E96] mb-1">Total scenes</div>
          <div className="text-2xl font-semibold text-[#F2F0EC] font-mono tabular-nums">
            {totalScenes}
          </div>
        </div>
        <div className="py-5 px-4">
          <div className="text-xs text-[#A19E96] mb-1">Characters created</div>
          <div className="text-2xl font-semibold text-[#F2F0EC] font-mono tabular-nums">
            {totalChars}
          </div>
        </div>
        <div className="py-5 px-4">
          <div className="text-xs text-[#A19E96] mb-1">Rendered MP4s</div>
          <div className="text-2xl font-semibold text-[#F2F0EC] font-mono tabular-nums">
            {completedExports}
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        {/* Recent Projects Table */}
        <div className="xl:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#F2F0EC]">Recent projects</h2>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="text-xs text-[#C8A45D] hover:text-[#D6B672] inline-flex items-center gap-1"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {projects.length === 0 ? (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center">
              <FolderOpen className="w-8 h-8 text-[#6F6C65] mx-auto mb-3" strokeWidth={1.5} />
              <p className="text-sm text-[#A19E96] mb-4">No movie projects yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('create')}
                className="px-4 py-2 bg-[#C8A45D] text-[#09090B] text-xs font-semibold rounded-lg hover:bg-[#D6B672] transition-colors"
              >
                Create First Movie
              </button>
            </div>
          ) : (
            <div className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[560px]">
                <thead>
                  <tr className="border-b border-white/[0.08] text-xs text-[#6F6C65]">
                    <th className="py-3 px-4 font-medium">Title</th>
                    <th className="py-3 px-4 font-medium">Format</th>
                    <th className="py-3 px-4 font-medium">Stage</th>
                    <th className="py-3 px-4 font-medium text-right">Scenes</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {projects.slice(0, 6).map((p) => (
                    <tr
                      key={p.id}
                      className={`hover:bg-white/[0.03] transition-colors ${
                        activeProject?.id === p.id ? 'bg-[#C8A45D]/[0.05]' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => onSelectProject(p, 'story')}
                          className="flex items-center gap-3 text-left min-w-0"
                        >
                          <MediaImage
                            src={p.coverImageUrl}
                            alt={p.title}
                            className="w-12 h-7 rounded object-cover shrink-0 border border-white/10"
                          />
                          <div className="min-w-0">
                            <div className="font-medium text-[#F2F0EC] truncate max-w-[200px]">
                              {p.title}
                            </div>
                            <div className="text-xs text-[#6F6C65]">
                              {p.genre} · {p.language}
                            </div>
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#A19E96]">{p.format}</td>
                      <td className="py-3 px-4 text-xs text-[#F2F0EC]">{p.status}</td>
                      <td className="py-3 px-4 text-xs text-[#A19E96] text-right font-mono tabular-nums">
                        {p.sceneCount || 0}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onSelectProject(p, 'story')}
                            className="px-2.5 py-1 text-xs text-[#C8A45D] hover:bg-[#C8A45D]/10 rounded transition-colors"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => onDuplicateProject(p)}
                            aria-label={`Duplicate ${p.title}`}
                            title="Duplicate"
                            className="p-1.5 text-[#6F6C65] hover:text-[#F2F0EC] rounded hover:bg-white/5"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProject(p)}
                            aria-label={`Delete ${p.title}`}
                            title="Delete"
                            className="p-1.5 text-[#6F6C65] hover:text-[#F87171] rounded hover:bg-white/5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right Column: Studio Readiness & History */}
        <div className="space-y-6">
          <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5 space-y-3">
            <h2 className="text-base font-semibold text-[#F2F0EC]">Service readiness</h2>
            <div className="divide-y divide-white/[0.06] text-sm">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#A19E96]">Gemini API</span>
                <span className={serverStatus?.geminiConfigured ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}>
                  {serverStatus?.geminiConfigured ? 'Configured' : 'Key missing'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#A19E96]">FFmpeg renderer</span>
                <span className={serverStatus?.ffmpegAvailable ? 'text-[#4ADE80]' : 'text-[#F87171]'}>
                  {serverStatus?.ffmpegAvailable ? 'Ready' : 'Unavailable'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-[#A19E96]">Firebase database</span>
                <span className={serverStatus?.firebaseConfigured ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}>
                  {serverStatus?.firebaseConfigured ? 'Connected' : 'Pending'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="w-full py-2 text-xs text-[#A19E96] hover:text-[#F2F0EC] bg-white/[0.04] hover:bg-white/[0.08] rounded-lg transition-colors"
            >
              View API capabilities
            </button>
          </div>

          <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-5">
            <h2 className="text-base font-semibold text-[#F2F0EC] mb-3">Recent project activity</h2>
            {history.length === 0 ? (
              <p className="text-xs text-[#6F6C65]">
                Actions on the active project will appear here.
              </p>
            ) : (
              <ul className="space-y-3">
                {history.slice(0, 6).map((item) => (
                  <li key={item.id} className="border-b border-white/[0.05] pb-2.5 last:border-0 last:pb-0">
                    <div className="text-xs font-medium text-[#F2F0EC]">{item.action}</div>
                    <div className="text-xs text-[#A19E96] mt-0.5">{item.summary}</div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
