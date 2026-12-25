import React from 'react';
import { ArrowRight } from 'lucide-react';
import { STATIC_MEDIA, type NavSection, type ServerStatus } from '../types';
import { MediaImage } from '../components/MediaImage';

interface HomeViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  onNavigate: (section: NavSection) => void;
  serverStatus: ServerStatus | null;
}

const SHOWCASE_FILMS = [
  {
    title: 'Horizon of Dust',
    genre: 'Science Fiction',
    format: 'Short Film',
    duration: '12 min',
    image: STATIC_MEDIA.sampleScifi,
    synopsis: 'A lone observatory archivist decodes a golden-hour signal crossing a canyon world.',
  },
  {
    title: 'Watchers of Basalt',
    genre: 'Fantasy',
    format: 'Animated Movie',
    duration: '24 min',
    image: STATIC_MEDIA.sampleFantasy,
    synopsis: 'Lantern bearers cross the high bridge before the winter fog seals the stone citadel.',
  },
  {
    title: 'Rain on Fourth',
    genre: 'Thriller',
    format: 'Realistic Cinematic',
    duration: '18 min',
    image: STATIC_MEDIA.sampleThriller,
    synopsis: 'An investigator traces a single wet footprint back to a shuttered midnight inn.',
  },
];

const PIPELINE_STEPS = [
  {
    number: '01',
    title: 'Story & Screenplay',
    detail: 'Write, paste, or upload story drafts and expand them into structured screenplays, dialogues, and plot twists.',
    target: 'story' as NavSection,
  },
  {
    number: '02',
    title: 'Character Bible & Lock',
    detail: 'Extract characters with consistent wardrobe, appearance notes, voice assignments, and reference images.',
    target: 'characters' as NavSection,
  },
  {
    number: '03',
    title: 'Scene Breakdown & Video',
    detail: 'Direct camera angles, lighting, and prompts, then generate storyboards and real scene clips asynchronously.',
    target: 'scenes' as NavSection,
  },
  {
    number: '04',
    title: 'Voices, Score & Render',
    detail: 'Record multilingual speech in English, Hindi, or Telugu, mix audio on a multi-track timeline, and export MP4 via FFmpeg.',
    target: 'editor' as NavSection,
  },
];

export const HomeView: React.FC<HomeViewProps> = ({
  isAuthenticated,
  onSignIn,
  onNavigate,
  serverStatus,
}) => {
  return (
    <div className="space-y-14">
      {/* Hero Banner */}
      <section className="relative rounded-2xl overflow-hidden border border-white/[0.08] min-h-[420px] lg:min-h-[480px] flex items-end">
        <MediaImage
          src={STATIC_MEDIA.heroStage}
          alt="Dark cinema soundstage illuminated by warm tungsten light"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/70 to-[#09090B]/20"
          aria-hidden="true"
        />
        <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-3xl">
          <div className="text-xs font-medium tracking-wider text-[#C8A45D] mb-3">
            End-to-End Filmmaking Workspace
          </div>
          <h1
            className="font-display text-4xl sm:text-5xl lg:text-[56px] leading-[1.08] tracking-tight text-[#F2F0EC] mb-4"
            style={{ textWrap: 'balance' }}
          >
            From raw story to finished cinema.
          </h1>
          <p className="text-[15px] sm:text-base text-[#C8C5BC] leading-relaxed max-w-xl mb-8">
            Write screenplays, keep characters visually consistent, direct scenes, record multilingual dialogue, edit across tracks, and render real MP4 films with FFmpeg.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => (isAuthenticated ? onNavigate('create') : onSignIn())}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cinema-focus"
            >
              <span>{isAuthenticated ? 'Start a Movie Project' : 'Sign in to Start Creating'}</span>
              <ArrowRight className="w-4 h-4" strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={() => onNavigate(isAuthenticated ? 'dashboard' : 'music')}
              className="px-5 py-3 bg-white/[0.08] hover:bg-white/[0.14] text-[#F2F0EC] text-sm font-medium rounded-lg transition-colors whitespace-nowrap cinema-focus"
            >
              {isAuthenticated ? 'Open Dashboard' : 'Try Sound Studio'}
            </button>
          </div>
        </div>
      </section>

      {/* Pipeline Overview */}
      <section>
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#F2F0EC]">
              Production pipeline
            </h2>
            <p className="text-sm text-[#A19E96] mt-1">
              Every module shares one project bible saved to your account.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 border-t border-b border-white/[0.08] divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
          {PIPELINE_STEPS.map((step) => (
            <button
              key={step.number}
              type="button"
              onClick={() => onNavigate(step.target)}
              className="text-left p-6 hover:bg-white/[0.03] transition-colors flex flex-col justify-between gap-4 cinema-focus"
            >
              <div>
                <div className="font-mono text-xs text-[#C8A45D] tabular-nums mb-3">
                  {step.number}
                </div>
                <h3 className="text-base font-semibold text-[#F2F0EC] mb-2">{step.title}</h3>
                <p className="text-sm text-[#A19E96] leading-relaxed">{step.detail}</p>
              </div>
              <span className="text-xs font-medium text-[#F2F0EC] inline-flex items-center gap-1.5">
                Open studio
                <ArrowRight className="w-3.5 h-3.5 text-[#C8A45D]" />
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Reference Lookbook */}
      <section>
        <div className="mb-6">
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#F2F0EC]">
            Visual direction references
          </h2>
          <p className="text-sm text-[#A19E96] mt-1">
            Pre-rendered lookbook frames available when starting a new movie project.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {SHOWCASE_FILMS.map((film) => (
            <article key={film.title} className="group flex flex-col">
              <div className="aspect-video rounded-xl overflow-hidden border border-white/[0.08] mb-3.5 bg-[#111114]">
                <MediaImage
                  src={film.image}
                  alt={`${film.title} visual reference`}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                />
              </div>
              <div className="flex items-center gap-2 text-xs text-[#A19E96] mb-1 tabular-nums">
                <span>{film.genre}</span>
                <span aria-hidden="true">·</span>
                <span>{film.format}</span>
                <span aria-hidden="true">·</span>
                <span>{film.duration}</span>
              </div>
              <h3 className="text-base font-semibold text-[#F2F0EC] mb-1">{film.title}</h3>
              <p className="text-sm text-[#A19E96] leading-relaxed">{film.synopsis}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Transparent Runtime Mode Summary */}
      <section className="border-t border-white/[0.08] pt-8 grid grid-cols-1 md:grid-cols-3 gap-8">
        <div>
          <h3 className="text-sm font-semibold text-[#F2F0EC] mb-1.5">Live API mode</h3>
          <p className="text-sm text-[#A19E96] leading-relaxed">
            Story writing, screenplays, scene breakdowns, and character extraction run live via{' '}
            <span className="font-mono text-xs text-[#F2F0EC]">gemini-helium</span> on the server.
            {serverStatus ? (serverStatus.geminiConfigured ? ' Server key detected.' : ' Server key not yet set.') : ''}
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-[#F2F0EC] mb-1.5">Paid-tier media APIs</h3>
          <p className="text-sm text-[#A19E96] leading-relaxed">
            AI image, video (<span className="font-mono text-xs text-[#F2F0EC]">gemini-omni-1.2-flash</span>), and Lyria music require a billing-enabled key. Real error messages appear if a free key is rate-limited.
          </p>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-[#F2F0EC] mb-1.5">Local studio & FFmpeg</h3>
          <p className="text-sm text-[#A19E96] leading-relaxed">
            Procedural Web Audio ambience synthesis, manual media uploads, timeline editing, and server-side FFmpeg MP4 rendering work without paid generation credits.
            {serverStatus?.ffmpegAvailable ? ' FFmpeg is ready.' : ''}
          </p>
        </div>
      </section>
    </div>
  );
};
