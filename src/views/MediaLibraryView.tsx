import React, { useMemo, useRef, useState } from 'react';
import { Download, Trash2, Upload } from 'lucide-react';
import type { MediaAssetDoc, NavSection, ProjectDoc } from '../types';
import { uploadProjectFile } from '../lib/api';
import { MediaImage } from '../components/MediaImage';

interface MediaLibraryViewProps {
  project: ProjectDoc | null;
  mediaAssets: MediaAssetDoc[];
  onRecordAsset: (asset: {
    kind: MediaAssetDoc['kind'];
    title: string;
    mimeType: string;
    url: string;
    source: 'uploaded';
    sizeBytes?: number;
  }) => Promise<void>;
  onDeleteAsset: (assetId: string) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

const FILTERS: Array<'all' | MediaAssetDoc['kind']> = [
  'all',
  'image',
  'video',
  'voice',
  'music',
  'sfx',
];

export const MediaLibraryView: React.FC<MediaLibraryViewProps> = ({
  project,
  mediaAssets,
  onRecordAsset,
  onDeleteAsset,
  onNavigate,
}) => {
  const [filter, setFilter] = useState<'all' | MediaAssetDoc['kind']>('all');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    return mediaAssets.filter((m) => filter === 'all' || m.kind === filter);
  }, [mediaAssets, filter]);

  if (!project) {
    return (
      <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-10 text-center max-w-lg mx-auto mt-8">
        <h2 className="font-display text-2xl font-medium mb-2">Select a project</h2>
        <p className="text-sm text-[#A19E96] mb-5">Open a project to browse its stored media files.</p>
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

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await uploadProjectFile(project.id, file);
      if (uploaded.url) {
        const mime = uploaded.mimeType || file.type;
        const kind: MediaAssetDoc['kind'] = mime.startsWith('image/')
          ? 'image'
          : mime.startsWith('video/')
          ? 'video'
          : mime.startsWith('audio/')
          ? 'music'
          : 'upload';
        await onRecordAsset({
          kind,
          title: uploaded.originalName || file.name,
          mimeType: mime,
          url: uploaded.url,
          source: 'uploaded',
          sizeBytes: uploaded.sizeBytes,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-medium text-[#F2F0EC]">Media library</h1>
          <p className="text-sm text-[#A19E96] mt-1 tabular-nums">
            {mediaAssets.length} stored assets for {project.title}.
          </p>
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,video/*,audio/*"
            onChange={handleUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#C8A45D] hover:bg-[#D6B672] text-[#09090B] text-xs font-semibold rounded-lg"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Uploading...' : 'Upload media'}
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm text-[#FCA5A5] bg-[#7F1D1D]/25 border border-[#DC2626]/40 rounded-lg px-4 py-3">
          {error}
        </div>
      )}

      <div className="flex items-center gap-1 overflow-x-auto">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 text-xs rounded-md capitalize transition-colors ${
              filter === f
                ? 'bg-[#C8A45D]/15 text-[#F2E2BE] font-medium'
                : 'text-[#A19E96] hover:text-[#F2F0EC] hover:bg-white/[0.05]'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-[#111114] border border-white/[0.08] rounded-xl p-12 text-center text-sm text-[#A19E96]">
          No assets in this category yet. Generate media inside a studio or upload files above.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((asset) => (
            <div key={asset.id} className="bg-[#111114] border border-white/[0.08] rounded-xl overflow-hidden flex flex-col">
              <div className="aspect-video bg-[#09090B] flex items-center justify-center p-2">
                {asset.kind === 'video' ? (
                  <video src={asset.url} controls className="w-full h-full object-contain bg-black rounded" />
                ) : asset.kind === 'voice' || asset.kind === 'music' || asset.kind === 'sfx' ? (
                  <div className="w-full px-4 space-y-2">
                    <div className="text-xs text-[#A19E96] text-center">{asset.title}</div>
                    <audio src={asset.url} controls className="w-full" />
                  </div>
                ) : (
                  <MediaImage src={asset.url} alt={asset.title} className="w-full h-full object-cover rounded" />
                )}
              </div>
              <div className="p-4 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[#F2F0EC] truncate">{asset.title}</div>
                  <div className="text-xs text-[#6F6C65] font-mono tabular-nums">
                    {asset.kind} · {asset.source}
                    {asset.sizeBytes ? ` · ${(asset.sizeBytes / 1024).toFixed(0)} KB` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={asset.url}
                    download={asset.title}
                    aria-label={`Download ${asset.title}`}
                    className="p-1.5 text-[#A19E96] hover:text-[#C8A45D] rounded hover:bg-white/5"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() => onDeleteAsset(asset.id)}
                    aria-label={`Delete ${asset.title}`}
                    className="p-1.5 text-[#A19E96] hover:text-[#F87171] rounded hover:bg-white/5"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
