import React, { useMemo, useState } from 'react';
import { Copy, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import type { MovieGenre, NavSection, ProjectDoc, ProjectStatus } from '../types';
import { MediaImage } from '../components/MediaImage';

interface ProjectsViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  projects: ProjectDoc[];
  activeProject: ProjectDoc | null;
  onSelectProject: (project: ProjectDoc, nextSection?: NavSection) => void;
  onDuplicateProject: (project: ProjectDoc) => void;
  onDeleteProject: (project: ProjectDoc) => void;
  onUpdateProjectMeta: (projectId: string, patch: { title: string; logline: string; status: ProjectStatus; genre: MovieGenre }) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

const GENRE_FILTERS: Array<'All' | MovieGenre> = [
  'All',
  'Science Fiction',
  'Thriller',
  'Fantasy',
  'Action',
  'Horror',
  'Romance',
  'Comedy',
  'Drama',
];

const STATUSES: ProjectStatus[] = [
  'Draft',
  'Pre-Production',
  'In Production',
  'Editing',
  'Completed',
];

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  isAuthenticated,
  onSignIn,
  projects,
  activeProject,
  onSelectProject,
  onDuplicateProject,
  onDeleteProject,
  onUpdateProjectMeta,
  onNavigate,
}) => {
  const [search, setSearch] = useState('');
  const [genreFilter, setGenreFilter] = useState<'All' | MovieGenre>('All');
  const [editing, setEditing] = useState<ProjectDoc | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editLogline, setEditLogline] = useState('');
  const [editStatus, setEditStatus] = useState<ProjectStatus>('Draft');
  const [editGenre, setEditGenre] = useState<MovieGenre>('Drama');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const matchGenre = genreFilter === 'All' || p.genre === genreFilter;
      const matchSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.logline || '').toLowerCase().includes(q) ||
        p.language.toLowerCase().includes(q);
      return matchGenre && matchSearch;
    });
  }, [projects, search, genreFilter]);

  if (!isAuthenticated) {
    return (
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="font-display text-2xl font-medium mb-3">Sign in to view your projects</h2>
        <p className="text-sm text-[#A19E96] mb-6">
          Manage, duplicate, edit, and resume your saved movie productions.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="px-6 py-2.5 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-sm font-semibold rounded-lg"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const openEdit = (p: ProjectDoc) => {
    setEditing(p);
    setEditTitle(p.title);
    setEditLogline(p.logline || '');
    setEditStatus(p.status);
    setEditGenre(p.genre);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editTitle.trim()) return;
    setSaving(true);
    try {
      await onUpdateProjectMeta(editing.id, {
        title: editTitle.trim(),
        logline: editLogline.trim(),
        status: editStatus,
        genre: editGenre,
      });
      setEditing(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">My projects</h1>
          <p className="text-sm text-[#A19E96] mt-1 tabular-nums">
            {projects.length} {projects.length === 1 ? 'project' : 'projects'} saved in your workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('create')}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-sm font-semibold rounded-lg whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Movie
        </button>
      </div>

      {/* Search & Genre Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="relative w-full lg:max-w-xs">
          <Search className="w-4 h-4 text-[#6F6C65] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            className="w-full pl-9 pr-3 py-2 bg-[#111114] border border-white/[0.08] rounded-lg text-sm text-[#F2F0EC] placeholder:text-[#6F6C65] focus:outline-none focus:border-[#C8A45D]"
          />
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-1">
          {GENRE_FILTERS.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setGenreFilter(g)}
              className={`px-3 py-1.5 text-xs rounded-md whitespace-nowrap transition-colors ${
                genreFilter === g
                  ? 'bg-[#C8A45D]/15 text-[#F2E2BE] font-medium'
                  : 'text-[#A19E96] hover:text-[#F2F0EC] hover:bg-white/[0.05]'
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-12 text-center">
          <p className="text-sm text-[#A19E96] mb-4">
            {projects.length === 0
              ? 'You have not created any movie projects yet.'
              : 'No projects match your current search or genre filter.'}
          </p>
          {projects.length === 0 && (
            <button
              type="button"
              onClick={() => onNavigate('create')}
              className="px-5 py-2 bg-[#C8A45D] text-[#09090B] text-xs font-semibold rounded-lg"
            >
              Create First Movie
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filtered.map((p) => {
            const isActive = activeProject?.id === p.id;
            return (
              <article
                key={p.id}
                className={`bg-[#111114] border rounded-xl overflow-hidden flex flex-col ${
                  isActive ? 'border-[#C8A45D]/60' : 'border-white/[0.08]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectProject(p, 'story')}
                  className="aspect-video w-full overflow-hidden bg-[#0D0D10] block"
                >
                  <MediaImage
                    src={p.coverImageUrl}
                    alt={p.title}
                    className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-300"
                    fallbackTitle={p.title}
                  />
                </button>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-center gap-2 text-xs text-[#A19E96] mb-1.5 tabular-nums">
                    <span>{p.genre}</span>
                    <span aria-hidden="true">·</span>
                    <span>{p.language}</span>
                    <span aria-hidden="true">·</span>
                    <span>{p.status}</span>
                  </div>
                  <h3 className="text-base font-semibold text-[#F2F0EC] mb-1.5 truncate">
                    {p.title}
                  </h3>
                  <p className="text-xs text-[#A19E96] line-clamp-2 mb-4 flex-1">
                    {p.logline || `${p.format} targeting ${p.targetDurationMin} min runtime.`}
                  </p>
                  <div className="flex items-center justify-between pt-3 border-t border-white/[0.06] text-xs">
                    <span className="text-[#6F6C65] font-mono tabular-nums">
                      {p.sceneCount || 0} scenes · {p.characterCount || 0} chars
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onSelectProject(p, 'story')}
                        className="px-2.5 py-1 text-[#C8A45D] hover:bg-[#C8A45D]/10 rounded font-medium"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        aria-label={`Edit ${p.title}`}
                        className="p-1.5 text-[#A19E96] hover:text-[#F2F0EC] rounded hover:bg-white/5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(p)}
                        aria-label={`Duplicate ${p.title}`}
                        className="p-1.5 text-[#A19E96] hover:text-[#F2F0EC] rounded hover:bg-white/5"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteProject(p)}
                        aria-label={`Delete ${p.title}`}
                        className="p-1.5 text-[#A19E96] hover:text-[#F87171] rounded hover:bg-white/5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleSaveEdit} className="w-full max-w-md bg-[#111114] border border-white/12 rounded-xl p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[#F2F0EC]">Edit project details</h3>
            <div>
              <label className="block text-xs text-[#A19E96] mb-1">Title</label>
              <input
                type="text"
                maxLength={140}
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] focus:outline-none focus:border-[#C8A45D]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A19E96] mb-1">Logline</label>
              <textarea
                rows={3}
                maxLength={600}
                value={editLogline}
                onChange={(e) => setEditLogline(e.target.value)}
                className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] focus:outline-none focus:border-[#C8A45D]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#A19E96] mb-1">Genre</label>
                <select
                  value={editGenre}
                  onChange={(e) => setEditGenre(e.target.value as MovieGenre)}
                  className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                >
                  {GENRE_FILTERS.filter((g) => g !== 'All').map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#A19E96] mb-1">Production stage</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ProjectStatus)}
                  className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs text-[#A19E96] bg-white/5 rounded-lg hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold bg-[#C8A45D] text-[#09090B] rounded-lg hover:bg-[#D6B672]"
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
