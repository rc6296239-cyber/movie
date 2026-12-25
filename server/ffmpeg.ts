import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { signMediaPath } from './auth';
import { resolveMediaFile, saveBufferToProjectStorage, parseStorageUrl } from './storage';
import { updateJob } from './jobs';

export interface RenderClipInput {
  id: string;
  sceneTitle: string;
  mediaUrl?: string;
  mediaKind: 'video' | 'image' | 'color';
  startOffsetSec: number;
  durationSec: number;
  transition: 'none' | 'fade' | 'dip-black';
  volume: number;
}

export interface RenderAudioInput {
  id: string;
  url: string;
  startSec: number;
  durationSec: number;
  volume: number;
  kind: 'dialogue' | 'music' | 'sfx';
}

export interface RenderSubtitleInput {
  startSec: number;
  endSec: number;
  text: string;
}

export interface RenderMovieRequest {
  jobId: string;
  ownerId: string;
  projectId: string;
  title: string;
  resolution: '720p' | '1080p';
  clips: RenderClipInput[];
  audioTracks: RenderAudioInput[];
  subtitles: RenderSubtitleInput[];
}

function runFfmpeg(
  args: string[],
  expectedDurationSec: number,
  onProgress?: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { shell: false });
    let stderr = '';

    proc.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf-8');
      stderr = (stderr + text).slice(-6000);
      if (onProgress && expectedDurationSec > 0) {
        const match = text.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
        if (match) {
          const secs = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
          const pct = Math.min(99, Math.max(0, Math.round((secs / expectedDurationSec) * 100)));
          onProgress(pct);
        }
      }
    });

    proc.on('error', (err) => {
      reject(new Error(`Unable to start FFmpeg: ${err.message}`));
    });

    proc.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        const tail = stderr.split('\n').filter(Boolean).slice(-6).join(' | ');
        reject(new Error(`FFmpeg exited with code ${code}: ${tail}`));
      }
    });
  });
}

function formatSrtTime(totalSec: number): string {
  const safe = Math.max(0, totalSec);
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function buildSrtContent(subtitles: RenderSubtitleInput[]): string {
  return subtitles
    .filter((s) => s.text.trim() && s.endSec > s.startSec)
    .sort((a, b) => a.startSec - b.startSec)
    .map((sub, idx) => {
      return `${idx + 1}\n${formatSrtTime(sub.startSec)} --> ${formatSrtTime(sub.endSec)}\n${sub.text.replace(/\r/g, '').trim()}\n`;
    })
    .join('\n');
}

function resolveUserLocalFile(url: string | undefined, ownerId: string): string | null {
  if (!url) return null;
  const parsed = parseStorageUrl(url);
  if (parsed && parsed.uid === ownerId) {
    const filePath = resolveMediaFile(parsed.uid, parsed.projectId, parsed.filename);
    if (fs.existsSync(filePath)) return filePath;
  }
  return null;
}

export async function isFfmpegAvailable(): Promise<{ available: boolean; version?: string }> {
  return new Promise((resolve) => {
    const proc = spawn('ffmpeg', ['-version'], { shell: false });
    let out = '';
    proc.stdout.on('data', (d: Buffer) => {
      out += d.toString('utf-8');
    });
    proc.on('error', () => resolve({ available: false }));
    proc.on('close', (code) => {
      if (code === 0) {
        const firstLine = out.split('\n')[0]?.trim();
        resolve({ available: true, version: firstLine });
      } else {
        resolve({ available: false });
      }
    });
  });
}

export async function executeMovieRender(req: RenderMovieRequest): Promise<void> {
  const { jobId, ownerId, projectId, resolution, clips, audioTracks, subtitles } = req;
  const width = resolution === '1080p' ? 1920 : 1280;
  const height = resolution === '1080p' ? 1080 : 720;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cineforge-render-'));

  try {
    if (!clips.length) {
      throw new Error('Add at least one scene clip to the timeline before rendering.');
    }

    updateJob(jobId, { status: 'running', progress: 5, message: 'Preparing scene clips...' });

    const segmentPaths: string[] = [];
    let totalDurationSec = 0;

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const dur = Math.max(0.5, Math.min(300, Number(clip.durationSec) || 4));
      totalDurationSec += dur;
      const segPath = path.join(tmpDir, `seg_${String(i).padStart(3, '0')}.mp4`);
      const localPath = resolveUserLocalFile(clip.mediaUrl, ownerId);

      const fadeDur = clip.transition === 'fade' || clip.transition === 'dip-black' ? Math.min(0.5, dur / 4) : 0;
      const vfParts = [
        `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
        `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`,
        'setsar=1',
        'fps=24',
        'format=yuv420p',
      ];
      if (fadeDur > 0) {
        vfParts.push(`fade=t=in:st=0:d=${fadeDur.toFixed(2)}`);
        vfParts.push(`fade=t=out:st=${Math.max(0, dur - fadeDur).toFixed(2)}:d=${fadeDur.toFixed(2)}`);
      }
      const vf = vfParts.join(',');

      let args: string[];
      if (localPath && clip.mediaKind === 'video') {
        args = [
          '-y',
          '-ss',
          String(Math.max(0, clip.startOffsetSec || 0)),
          '-i',
          localPath,
          '-f',
          'lavfi',
          '-t',
          String(dur),
          '-i',
          'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-t',
          String(dur),
          '-vf',
          vf,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-shortest',
          segPath,
        ];
      } else if (localPath && clip.mediaKind === 'image') {
        args = [
          '-y',
          '-loop',
          '1',
          '-t',
          String(dur),
          '-i',
          localPath,
          '-f',
          'lavfi',
          '-t',
          String(dur),
          '-i',
          'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-vf',
          vf,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '23',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-shortest',
          segPath,
        ];
      } else {
        // Fallback solid dark cinema slate when no uploaded/generated media is attached to a clip
        args = [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `color=c=#111114:s=${width}x${height}:r=24:d=${dur}`,
          '-f',
          'lavfi',
          '-t',
          String(dur),
          '-i',
          'anullsrc=channel_layout=stereo:sample_rate=44100',
          '-vf',
          vf,
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '24',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-shortest',
          segPath,
        ];
      }

      updateJob(jobId, {
        progress: Math.round(5 + (i / clips.length) * 45),
        message: `Encoding scene ${i + 1} of ${clips.length}: ${clip.sceneTitle}`,
      });
      await runFfmpeg(args, dur);
      segmentPaths.push(segPath);
    }

    // Concat all encoded segments
    const concatListPath = path.join(tmpDir, 'concat.txt');
    const concatContent = segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
    fs.writeFileSync(concatListPath, concatContent, 'utf-8');

    const concatVideoPath = path.join(tmpDir, 'concat.mp4');
    updateJob(jobId, { progress: 55, message: 'Assembling scene sequence...' });
    await runFfmpeg(
      ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c', 'copy', concatVideoPath],
      totalDurationSec
    );

    // Filter valid local audio tracks
    const validAudio = audioTracks
      .map((t) => ({ track: t, localPath: resolveUserLocalFile(t.url, ownerId) }))
      .filter((entry): entry is { track: RenderAudioInput; localPath: string } => Boolean(entry.localPath));

    // Write SRT subtitle file if subtitles present
    const srtContent = buildSrtContent(subtitles);
    const hasSubtitles = srtContent.trim().length > 0;
    const srtPath = path.join(tmpDir, 'subtitles.srt');
    if (hasSubtitles) {
      fs.writeFileSync(srtPath, srtContent, 'utf-8');
    }

    const finalTmpPath = path.join(tmpDir, 'final.mp4');
    updateJob(jobId, { progress: 72, message: 'Mixing audio tracks and subtitles...' });

    if (validAudio.length === 0 && !hasSubtitles) {
      fs.copyFileSync(concatVideoPath, finalTmpPath);
    } else {
      const mixArgs: string[] = ['-y', '-i', concatVideoPath];
      for (const entry of validAudio) {
        mixArgs.push('-i', entry.localPath);
      }
      if (hasSubtitles) {
        mixArgs.push('-i', srtPath);
      }

      if (validAudio.length > 0) {
        const filterParts: string[] = ['[0:a]volume=1.0[basea]'];
        const mixInputs: string[] = ['[basea]'];
        validAudio.forEach((entry, idx) => {
          const inputIdx = idx + 1;
          const vol = Math.max(0, Math.min(2, Number(entry.track.volume) ?? 1));
          const delayMs = Math.max(0, Math.round((Number(entry.track.startSec) || 0) * 1000));
          filterParts.push(
            `[${inputIdx}:a]aresample=44100,volume=${vol.toFixed(2)},adelay=${delayMs}|${delayMs}[a${idx}]`
          );
          mixInputs.push(`[a${idx}]`);
        });
        filterParts.push(
          `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=2[aout]`
        );
        mixArgs.push('-filter_complex', filterParts.join(';'));
        mixArgs.push('-map', '0:v:0', '-map', '[aout]');
      } else {
        mixArgs.push('-map', '0:v:0', '-map', '0:a:0');
      }

      if (hasSubtitles) {
        const subIdx = validAudio.length + 1;
        mixArgs.push('-map', `${subIdx}:0`, '-c:s', 'mov_text', '-metadata:s:s:0', 'language=eng');
      }

      mixArgs.push(
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        finalTmpPath
      );

      await runFfmpeg(mixArgs, totalDurationSec, (pct) => {
        updateJob(jobId, { progress: Math.min(96, 72 + Math.round(pct * 0.24)) });
      });
    }

    const finalBytes = fs.readFileSync(finalTmpPath);
    const saved = saveBufferToProjectStorage(ownerId, projectId, finalBytes, 'mp4', 'render');
    const signedUrl = signMediaPath(ownerId, projectId, saved.filename);

    updateJob(jobId, {
      status: 'completed',
      progress: 100,
      message: `Rendered ${resolution} MP4 successfully (${(finalBytes.length / (1024 * 1024)).toFixed(2)} MB).`,
      outputUrl: signedUrl,
      filename: saved.filename,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    updateJob(jobId, {
      status: 'failed',
      progress: 0,
      message: 'Render failed.',
      error: msg.slice(0, 900),
    });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  }
}

export async function muxDialogueOntoVideo(params: {
  ownerId: string;
  projectId: string;
  videoBuffer: Buffer;
  audioUrl: string;
}): Promise<{ url: string; filename: string; sizeBytes: number; muxed: boolean }> {
  const localAudio = resolveUserLocalFile(params.audioUrl, params.ownerId);
  if (!localAudio) {
    const saved = saveBufferToProjectStorage(
      params.ownerId,
      params.projectId,
      params.videoBuffer,
      'mp4',
      'lipsync'
    );
    return { ...saved, muxed: false };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cineforge-mux-'));
  try {
    const inVideo = path.join(tmpDir, 'input.mp4');
    const outVideo = path.join(tmpDir, 'output.mp4');
    fs.writeFileSync(inVideo, params.videoBuffer);

    await runFfmpeg(
      [
        '-y',
        '-i',
        inVideo,
        '-i',
        localAudio,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-shortest',
        '-movflags',
        '+faststart',
        outVideo,
      ],
      15
    );

    const finalBuf = fs.readFileSync(outVideo);
    const saved = saveBufferToProjectStorage(
      params.ownerId,
      params.projectId,
      finalBuf,
      'mp4',
      'lipsync'
    );
    return { ...saved, muxed: true };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  }
}

