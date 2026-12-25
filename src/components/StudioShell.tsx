import React, { useState } from 'react';
import {
  Clapperboard,
  Film,
  FolderOpen,
  Home,
  Image as ImageIcon,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Mic,
  Music2,
  PlusSquare,
  Scissors,
  ScrollText,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { NavSection, ProjectDoc, UserProfile } from '../types';
import { MediaImage } from './MediaImage';
import { STATIC_MEDIA } from '../types';

interface StudioShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  user: UserProfile | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  activeProject: ProjectDoc | null;
  projects: ProjectDoc[];
  onSelectProject: (project: ProjectDoc) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; group: string }> = [
  { id: 'home', label: 'Home', icon: Home, group: 'Workspace' },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'Workspace' },
  { id: 'create', label: 'Create Movie', icon: PlusSquare, group: 'Workspace' },
  { id: 'projects', label: 'My Projects', icon: FolderOpen, group: 'Workspace' },
  { id: 'story', label: 'Story Studio', icon: ScrollText, group: 'Production' },
  { id: 'characters', label: 'Character Studio', icon: Users, group: 'Production' },
  { id: 'scenes', label: 'Scene Studio', icon: Clapperboard, group: 'Production' },
  { id: 'voice', label: 'Voice Studio', icon: Mic, group: 'Production' },
  { id: 'music', label: 'Music Studio', icon: Music2, group: 'Production' },
  { id: 'editor', label: 'Movie Editor', icon: Scissors, group: 'Post' },
  { id: 'media', label: 'Media Library', icon: ImageIcon, group: 'Post' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'System' },
];

const SECTION_TITLES: Record<NavSection, string> = {
  home: 'Home',
  dashboard: 'Dashboard',
  create: 'Create Movie',
  projects: 'My Projects',
  story: 'Story Studio',
  characters: 'Character Studio',
  scenes: 'Scene Studio',
  voice: 'Voice Studio',
  music: 'Music Studio',
  editor: 'Movie Editor',
  media: 'Media Library',
  settings: 'Settings',
};

export const StudioShell: React.FC<StudioShellProps> = ({
  activeSection,
  onNavigate,
  user,
  authReady,
  onSignIn,
  onSignOut,
  activeProject,
  projects,
  onSelectProject,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (id: NavSection) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const renderNavGroups = () => {
    const groups = ['Workspace', 'Production', 'Post', 'System'];
    return groups.map((group) => (
      <div key={group} className="mb-5">
        <div className="px-3 mb-2 text-[11px] font-medium tracking-wider text-[#6F6C65]">
          {group}
        </div>
        <nav className="space-y-0.5" aria-label={group}>
          {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap cinema-focus ${
                  active
                    ? 'bg-[#C8A45D]/14 text-[#F2E2BE] font-medium'
                    : 'text-[#A19E96] hover:text-[#F2F0EC] hover:bg-white/[0.04]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-[#C8A45D]' : 'text-[#6F6C65]'}`}
                  strokeWidth={1.75}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    ));
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#F2F0EC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-[#0D0D10] border-r border-white/[0.07] z-30">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-white/[0.07] shrink-0">
          <Film className="w-5 h-5 text-[#C8A45D] shrink-0" strokeWidth={1.75} />
          <button
            type="button"
            onClick={() => handleNav('home')}
            className="font-display text-lg font-medium tracking-tight text-[#F2F0EC] whitespace-nowrap shrink-0 cinema-focus"
          >
            CineForge AI
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-4">{renderNavGroups()}</div>

        {user && (
          <div className="p-3 border-t border-white/[0.07] shrink-0">
            <div className="flex items-center gap-2.5 px-2 py-1.5">
              <MediaImage
                src={user.photoURL || STATIC_MEDIA.avatarDirector}
                alt={user.displayName}
                className="w-8 h-8 rounded-full object-cover shrink-0 border border-white/10"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[#F2F0EC] truncate">{user.displayName}</div>
                <div className="text-[11px] text-[#6F6C65] truncate">{user.email}</div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                aria-label="Sign out"
                className="p-1.5 text-[#6F6C65] hover:text-[#F2F0EC] rounded-md hover:bg-white/5 transition-colors cinema-focus"
              >
                <LogOut className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-64 max-w-[82vw] bg-[#0D0D10] border-r border-white/10 flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-white/[0.07]">
              <div className="flex items-center gap-2">
                <Film className="w-4 h-4 text-[#C8A45D]" strokeWidth={1.75} />
                <span className="font-display text-base font-medium">CineForge AI</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="p-2 text-[#A19E96] hover:text-[#F2F0EC] rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-4">{renderNavGroups()}</div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-[#09090B]/95 backdrop-blur border-b border-white/[0.07] px-4 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 text-[#A19E96] hover:text-[#F2F0EC] rounded-lg hover:bg-white/5"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#6F6C65] hidden sm:inline whitespace-nowrap">CineForge AI</span>
              <span className="text-[#6F6C65] hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-medium text-[#F2F0EC] truncate whitespace-nowrap">
                {SECTION_TITLES[activeSection]}
              </span>
              {activeProject && activeSection !== 'home' && activeSection !== 'create' && (
                <>
                  <span className="text-[#6F6C65] hidden md:inline" aria-hidden="true">/</span>
                  <select
                    aria-label="Active project"
                    value={activeProject.id}
                    onChange={(e) => {
                      const found = projects.find((p) => p.id === e.target.value);
                      if (found) onSelectProject(found);
                    }}
                    className="hidden md:block bg-transparent text-[#C8A45D] text-sm font-medium focus:outline-none max-w-[200px] truncate cursor-pointer"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id} className="bg-[#111114] text-[#F2F0EC]">
                        {p.title}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {authReady && user ? (
              <button
                type="button"
                onClick={() => handleNav('create')}
                className="px-4 py-2 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cinema-focus"
              >
                New Movie
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="flex items-center gap-2 px-4 py-2 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cinema-focus"
              >
                <LogIn className="w-3.5 h-3.5" strokeWidth={2} />
                Sign in with Google
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8 max-w-[1400px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
};
