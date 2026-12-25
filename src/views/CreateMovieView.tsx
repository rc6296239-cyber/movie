import React, { useState } from 'react';
import {
  STATIC_MEDIA,
  type MovieFormat,
  type MovieGenre,
  type MovieLanguage,
} from '../types';
import { MediaImage } from '../components/MediaImage';

interface CreateMovieViewProps {
  isAuthenticated: boolean;
  onSignIn: () => void;
  defaultLanguage: MovieLanguage;
  defaultStyle: string;
  onCreate: (input: {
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
  }) => Promise<void>;
}

const FORMATS: MovieFormat[] = [
  'Short Film',
  'Feature Film',
  'Animated Movie',
  'Realistic Cinematic',
  'Series Pilot',
];

const GENRES: MovieGenre[] = [
  'Science Fiction',
  'Thriller',
  'Fantasy',
  'Action',
  'Horror',
  'Romance',
  'Comedy',
  'Drama',
];

const LANGUAGES: MovieLanguage[] = ['English', 'Telugu', 'Hindi'];

const COVER_OPTIONS = [
  { label: 'Soundstage', url: STATIC_MEDIA.heroStage },
  { label: 'Sci-Fi Horizon', url: STATIC_MEDIA.sampleScifi },
  { label: 'Citadel Fantasy', url: STATIC_MEDIA.sampleFantasy },
  { label: 'Noir Alley', url: STATIC_MEDIA.sampleThriller },
];

export const CreateMovieView: React.FC<CreateMovieViewProps> = ({
  isAuthenticated,
  onSignIn,
  defaultLanguage,
  defaultStyle,
  onCreate,
}) => {
  const [title, setTitle] = useState('');
  const [logline, setLogline] = useState('');
  const [format, setFormat] = useState<MovieFormat>('Short Film');
  const [genre, setGenre] = useState<MovieGenre>('Science Fiction');
  const [language, setLanguage] = useState<MovieLanguage>(defaultLanguage);
  const [targetDurationMin, setTargetDurationMin] = useState(5);
  const [audience, setAudience] = useState('Young Adults & Adults');
  const [style, setStyle] = useState(defaultStyle || 'Realistic Cinematic');
  const [coverImageUrl, setCoverImageUrl] = useState(COVER_OPTIONS[1].url);
  const [initialStory, setInitialStory] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isAuthenticated) {
    return (
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center max-w-xl mx-auto mt-10">
        <h2 className="font-display text-2xl font-medium mb-3">Sign in to create a movie</h2>
        <p className="text-sm text-[#A19E96] mb-6">
          Each movie project gets its own unique ID, story bible, character cast, scene list, media storage, and editing timeline.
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Enter a movie title to continue.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreate({
        title: title.trim(),
        logline: logline.trim(),
        format,
        genre,
        language,
        targetDurationMin: Math.max(1, Math.min(240, Number(targetDurationMin) || 5)),
        audience: audience.trim() || 'General Audience',
        style: style.trim() || 'Realistic Cinematic',
        coverImageUrl,
        initialStory: initialStory.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Create a new movie</h1>
        <p className="text-sm text-[#A19E96] mt-1">
          Configure your film format, genre, language, and visual direction. You can adjust any setting later.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8 bg-[#111114] border border-white/[0.08] rounded-xl p-6 sm:p-8">
        {error && (
          <div className="text-sm text-[#FCA5A5] bg-[#7F1D1D]/30 border border-[#DC2626]/40 rounded-lg px-4 py-3">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="md:col-span-2">
            <label htmlFor="movie-title" className="block text-xs font-medium text-[#A19E96] mb-1.5">
              Movie title
            </label>
            <input
              id="movie-title"
              type="text"
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., The Last Observatory"
              className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] placeholder:text-[#6F6C65] focus:outline-none focus:border-[#C8A45D]"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="movie-logline" className="block text-xs font-medium text-[#A19E96] mb-1.5">
              Logline (optional)
            </label>
            <input
              id="movie-logline"
              type="text"
              maxLength={600}
              value={logline}
              onChange={(e) => setLogline(e.target.value)}
              placeholder="One sentence summarizing your protagonist, conflict, and stakes."
              className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] placeholder:text-[#6F6C65] focus:outline-none focus:border-[#C8A45D]"
            />
          </div>

          <div>
            <label htmlFor="movie-format" className="block text-xs font-medium text-[#A19E96] mb-1.5">
              Format
            </label>
            <select
              id="movie-format"
              value={format}
              onChange={(e) => setFormat(e.target.value as MovieFormat)}
              className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] focus:outline-none focus:border-[#C8A45D]"
            >
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="movie-genre" className="block text-xs font-medium text-[#A19E96] mb-1.5">
              Genre
            </label>
            <select
              id="movie-genre"
              value={genre}
              onChange={(e) => setGenre(e.target.value as MovieGenre)}
              className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] focus:outline-none focus:border-[#C8A45D]"
            >
              {GENRES.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="movie-language" className="block text-xs font-medium text-[#A19E96] mb-1.5">
              Primary language
            </label>
            <select
              id="movie-language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as MovieLanguage)}
              className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] focus:outline-none focus:border-[#C8A45D]"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="movie-duration" className="block text-xs font-medium text-[#A19E96] mb-1.5">
              Target duration (minutes)
            </label>
            <input
              id="movie-duration"
              type="number"
              min={1}
              max={240}
              value={targetDurationMin}
              onChange={(e) => setTargetDurationMin(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] font-mono tabular-nums focus:outline-none focus:border-[#C8A45D]"
            />
          </div>

          <div>
            <label htmlFor="movie-audience" className="block text-xs font-medium text-[#A19E96] mb-1.5">
              Target audience
            </label>
            <input
              id="movie-audience"
              type="text"
              maxLength={60}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] focus:outline-none focus:border-[#C8A45D]"
            />
          </div>

          <div>
            <label htmlFor="movie-style" className="block text-xs font-medium text-[#A19E96] mb-1.5">
              Storytelling / visual style
            </label>
            <input
              id="movie-style"
              type="text"
              maxLength={100}
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              placeholder="e.g., 35mm neo-noir, painterly anime, documentary realism"
              className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] focus:outline-none focus:border-[#C8A45D]"
            />
          </div>
        </div>

        {/* Cover Selection */}
        <div>
          <div className="text-xs font-medium text-[#A19E96] mb-2.5">Project lookbook frame</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {COVER_OPTIONS.map((opt) => {
              const selected = coverImageUrl === opt.url;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setCoverImageUrl(opt.url)}
                  className={`text-left rounded-lg overflow-hidden border transition-colors cinema-focus ${
                    selected ? 'border-[#C8A45D]' : 'border-white/[0.08] hover:border-white/25'
                  }`}
                >
                  <MediaImage src={opt.url} alt={opt.label} className="w-full aspect-video object-cover" />
                  <div className={`px-2.5 py-1.5 text-xs ${selected ? 'text-[#C8A45D] font-medium' : 'text-[#A19E96]'}`}>
                    {opt.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Opening Story */}
        <div>
          <label htmlFor="movie-story" className="block text-xs font-medium text-[#A19E96] mb-1.5">
            Initial story idea (optional — opens directly in Story Studio)
          </label>
          <textarea
            id="movie-story"
            rows={5}
            maxLength={60000}
            value={initialStory}
            onChange={(e) => setInitialStory(e.target.value)}
            placeholder="Write or paste your story premise here..."
            className="w-full px-3.5 py-2.5 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC] placeholder:text-[#6F6C65] leading-relaxed focus:outline-none focus:border-[#C8A45D]"
          />
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.08]">
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 bg-[#C8A45D] hover:bg-[#D6B672] disabled:opacity-60 text-[#09090B] text-sm font-semibold rounded-lg transition-colors"
          >
            {submitting ? 'Creating project...' : 'Create Project & Open Story Studio'}
          </button>
        </div>
      </form>
    </div>
  );
};
