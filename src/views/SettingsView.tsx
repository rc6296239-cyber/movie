import React, { useEffect, useState } from 'react';
import type { MovieLanguage, ResolutionOption, ServerStatus, UserProfile } from '../types';

interface SettingsViewProps {
  user: UserProfile | null;
  onSignIn: () => void;
  onUpdateProfile: (patch: {
    displayName: string;
    defaultLanguage: MovieLanguage;
    defaultStyle: string;
    defaultResolution: ResolutionOption;
  }) => Promise<void>;
  serverStatus: ServerStatus | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  onSignIn,
  onUpdateProfile,
  serverStatus,
}) => {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [defaultLanguage, setDefaultLanguage] = useState<MovieLanguage>(user?.defaultLanguage || 'English');
  const [defaultStyle, setDefaultStyle] = useState(user?.defaultStyle || 'Realistic Cinematic');
  const [defaultResolution, setDefaultResolution] = useState<ResolutionOption>(user?.defaultResolution || '720p');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    setDisplayName(user?.displayName || '');
    setDefaultLanguage(user?.defaultLanguage || 'English');
    setDefaultStyle(user?.defaultStyle || 'Realistic Cinematic');
    setDefaultResolution(user?.defaultResolution || '720p');
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setSavedMsg('');
    try {
      await onUpdateProfile({
        displayName: displayName.trim() || user.displayName,
        defaultLanguage,
        defaultStyle: defaultStyle.trim() || 'Realistic Cinematic',
        defaultResolution,
      });
      setSavedMsg('Profile preferences saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Settings & API capabilities</h1>
        <p className="text-sm text-[#A19E96] mt-1">
          Manage your studio profile defaults and review server-side service availability.
        </p>
      </div>

      {/* User Profile */}
      <section className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-5">
        <h2 className="text-base font-semibold text-[#F2F0EC]">Filmmaker profile</h2>
        {!user ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <p className="text-sm text-[#A19E96]">Sign in with Google to save your studio preferences.</p>
            <button
              type="button"
              onClick={onSignIn}
              className="px-5 py-2 bg-[#C8A45D] text-[#09090B] text-xs font-semibold rounded-lg self-start"
            >
              Sign in with Google
            </button>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-[#A19E96] mb-1">Display name</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A19E96] mb-1">Account email</label>
                <input
                  type="text"
                  value={user.email}
                  disabled
                  className="w-full px-3 py-2 bg-[#09090B]/60 border border-white/5 rounded-lg text-sm text-[#6F6C65]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A19E96] mb-1">Default language</label>
                <select
                  value={defaultLanguage}
                  onChange={(e) => setDefaultLanguage(e.target.value as MovieLanguage)}
                  className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                >
                  <option value="English">English</option>
                  <option value="Telugu">Telugu</option>
                  <option value="Hindi">Hindi</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#A19E96] mb-1">Default render resolution</label>
                <select
                  value={defaultResolution}
                  onChange={(e) => setDefaultResolution(e.target.value as ResolutionOption)}
                  className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                >
                  <option value="720p">720p HD (1280x720)</option>
                  <option value="1080p">1080p Full HD (1920x1080)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#A19E96] mb-1">Default visual style</label>
                <input
                  type="text"
                  value={defaultStyle}
                  onChange={(e) => setDefaultStyle(e.target.value)}
                  className="w-full px-3 py-2 bg-[#09090B] border border-white/10 rounded-lg text-sm text-[#F2F0EC]"
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-xs font-semibold rounded-lg"
              >
                {saving ? 'Saving...' : 'Save preferences'}
              </button>
              {savedMsg && <span className="text-xs text-[#4ADE80]">{savedMsg}</span>}
            </div>
          </form>
        )}
      </section>

      {/* Server Capabilities */}
      <section className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#F2F0EC]">Server-side integrations</h2>
        <p className="text-xs text-[#A19E96] leading-relaxed">
          All API credentials are managed securely in the server environment via <span className="text-[#F2F0EC] font-medium">Settings &gt; Secrets</span> and are never exposed in the browser.
        </p>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[520px]">
            <thead>
              <tr className="border-b border-white/[0.08] text-[#6F6C65]">
                <th className="py-2.5 pr-4 font-medium">Capability</th>
                <th className="py-2.5 pr-4 font-medium">Model / Engine</th>
                <th className="py-2.5 pr-4 font-medium">Tier</th>
                <th className="py-2.5 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              <tr>
                <td className="py-3 pr-4 text-[#F2F0EC]">Story, Screenplay, Characters, Scenes</td>
                <td className="py-3 pr-4 font-mono text-[#A19E96]">{serverStatus?.models.text || 'gemini-helium'}</td>
                <td className="py-3 pr-4 text-[#A19E96]">Standard</td>
                <td className={`py-3 text-right ${serverStatus?.geminiConfigured ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}`}>
                  {serverStatus?.geminiConfigured ? 'Ready' : 'Key missing'}
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 text-[#F2F0EC]">Character & Storyboard Images</td>
                <td className="py-3 pr-4 font-mono text-[#A19E96]">{serverStatus?.models.image || 'gemini-3.1-flash-lite-image'}</td>
                <td className="py-3 pr-4 text-[#FBBF24]">Paid billing key</td>
                <td className="py-3 text-right text-[#A19E96]">Live API</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 text-[#F2F0EC]">AI Video Generation (Veo / Omni)</td>
                <td className="py-3 pr-4 font-mono text-[#A19E96]">{serverStatus?.models.video || 'gemini-omni-1.2-flash'}</td>
                <td className="py-3 pr-4 text-[#FBBF24]">Paid billing key</td>
                <td className="py-3 text-right text-[#A19E96]">Async job</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 text-[#F2F0EC]">Multilingual Voice TTS</td>
                <td className="py-3 pr-4 font-mono text-[#A19E96]">{serverStatus?.models.ttsStandard || 'gemini-3.8-flash-lite-tts'}</td>
                <td className="py-3 pr-4 text-[#A19E96]">Standard (v1beta)</td>
                <td className="py-3 text-right text-[#A19E96]">Live API</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 text-[#F2F0EC]">AI Music Generation</td>
                <td className="py-3 pr-4 font-mono text-[#A19E96]">{serverStatus?.models.music || 'lyria-3-clip-preview'}</td>
                <td className="py-3 pr-4 text-[#FBBF24]">Paid billing key</td>
                <td className="py-3 text-right text-[#A19E96]">Live API</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 text-[#F2F0EC]">Local Ambience & SFX Synth</td>
                <td className="py-3 pr-4 font-mono text-[#A19E96]">Web Audio API</td>
                <td className="py-3 pr-4 text-[#A19E96]">Local / Free</td>
                <td className="py-3 text-right text-[#4ADE80]">Ready</td>
              </tr>
              <tr>
                <td className="py-3 pr-4 text-[#F2F0EC]">MP4 Movie Rendering</td>
                <td className="py-3 pr-4 font-mono text-[#A19E96]">FFmpeg (libx264 / AAC)</td>
                <td className="py-3 pr-4 text-[#A19E96]">Server / Free</td>
                <td className={`py-3 text-right ${serverStatus?.ffmpegAvailable ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
                  {serverStatus?.ffmpegAvailable ? 'Ready' : 'Unavailable'}
                </td>
              </tr>
              <tr>
                <td className="py-3 pr-4 text-[#F2F0EC]">Persistence & Auth</td>
                <td className="py-3 pr-4 font-mono text-[#A19E96]">Firebase Firestore + Google Auth</td>
                <td className="py-3 pr-4 text-[#A19E96]">Configured</td>
                <td className={`py-3 text-right ${serverStatus?.firebaseConfigured ? 'text-[#4ADE80]' : 'text-[#FBBF24]'}`}>
                  {serverStatus?.firebaseConfigured ? 'Connected' : 'Pending'}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Setup & Limitations */}
      <section className="bg-[#111114] border border-white/[0.08] rounded-xl p-6 space-y-3 text-xs text-[#A19E96] leading-relaxed">
        <h2 className="text-base font-semibold text-[#F2F0EC]">Notes on storage & deployment</h2>
        <p>
          Generated and uploaded media files are stored on the server disk inside isolated per-user project directories and served through HMAC-signed URLs. Firestore holds project metadata, screenplays, characters, scenes, timelines, and history.
        </p>
        <p>
          For long-term production deployments across containers, swap <span className="font-mono text-[#F2F0EC]">server/storage.ts</span> to persist media objects in Google Cloud Storage or Firebase Storage while keeping the same signed URL contract.
        </p>
      </section>
    </div>
  );
};
