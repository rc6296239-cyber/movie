import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  requireAuth,
  type AuthedRequest,
  verifyMediaSignature,
  verifyFirebaseIdToken,
  getFirebaseProjectId,
} from './server/auth';
import {
  ai,
  audioAi,
  mediaBetaAi,
  hasGeminiKey,
  formatGeminiError,
  mapLanguageToLocale,
} from './server/gemini';
import {
  assertSafeFilename,
  assertSafeId,
  extensionFromMime,
  mimeTypeFromFilename,
  parseStorageUrl,
  resolveMediaFile,
  saveBufferToProjectStorage,
} from './server/storage';
import { createJob, getJobForOwner, listJobsForProject, updateJob } from './server/jobs';
import { executeMovieRender, isFfmpegAvailable, muxDialogueOntoVideo } from './server/ffmpeg';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '15mb' }));

// Upload middleware kept in memory with strict size limit
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});

// Helper: load optional reference image from user's server storage
function loadUserImageAsBase64(url: string | undefined, ownerId: string): { data: string; mimeType: string } | null {
  if (!url) return null;
  try {
    const parsed = parseStorageUrl(url);
    if (!parsed || parsed.uid !== ownerId) return null;
    const filePath = resolveMediaFile(parsed.uid, parsed.projectId, parsed.filename);
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    if (buf.length > 10 * 1024 * 1024) return null;
    return {
      data: buf.toString('base64'),
      mimeType: mimeTypeFromFilename(parsed.filename),
    };
  } catch {
    return null;
  }
}

// --- Public System Capability Endpoint (never returns secrets) ---
app.get('/api/status', async (_req, res) => {
  const ffmpeg = await isFfmpegAvailable();
  res.json({
    geminiConfigured: hasGeminiKey(),
    ffmpegAvailable: ffmpeg.available,
    ffmpegVersion: ffmpeg.version || null,
    firebaseConfigured: Boolean(getFirebaseProjectId()),
    models: {
      text: 'gemini-helium',
      image: 'gemini-3.1-flash-lite-image',
      video: 'gemini-omni-1.2-flash',
      ttsStandard: 'gemini-3.8-flash-lite-tts',
      ttsExpressive: 'gemini-3.8-flash-tts',
      music: 'lyria-3-clip-preview',
      musicFull: 'lyria-4',
    },
    paidModels: ['gemini-3.1-flash-lite-image', 'gemini-omni-1.2-flash', 'lyria-4', 'lyria-3-clip-preview'],
  });
});

// --- Protected Media Delivery Route (accepts HMAC signature or Firebase Bearer token) ---
app.get('/api/media/:uid/:projectId/:filename', async (req, res) => {
  try {
    const uid = assertSafeId(req.params.uid, 'user');
    const projectId = assertSafeId(req.params.projectId, 'project');
    const filename = assertSafeFilename(req.params.filename);

    const exp = String(req.query.exp || '');
    const sig = String(req.query.sig || '');
    let authorized = false;

    if (exp && sig && verifyMediaSignature(uid, projectId, filename, exp, sig)) {
      authorized = true;
    } else if (req.headers.authorization?.startsWith('Bearer ')) {
      const token = req.headers.authorization.slice(7).trim();
      const verified = await verifyFirebaseIdToken(token);
      if (verified.uid === uid) {
        authorized = true;
      }
    }

    if (!authorized) {
      res.status(403).json({ error: 'Access denied to media asset.' });
      return;
    }

    const fullPath = resolveMediaFile(uid, projectId, filename);
    if (!fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', mimeTypeFromFilename(filename));
    res.setHeader('Accept-Ranges', 'bytes');
    res.sendFile(fullPath);
  } catch {
    res.status(400).json({ error: 'Invalid media request.' });
  }
});

// --- Upload Real User Media (Images, Videos, Audio, Story Docs) ---
app.post('/api/projects/:projectId/upload', requireAuth, upload.single('file'), (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const projectId = assertSafeId(req.params.projectId, 'project');
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded.' });
      return;
    }
    const allowedMime = [
      'image/png',
      'image/jpeg',
      'image/webp',
      'video/mp4',
      'video/webm',
      'video/quicktime',
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/ogg',
      'audio/mp4',
      'text/plain',
      'text/markdown',
    ];
    if (!allowedMime.includes(req.file.mimetype)) {
      res.status(400).json({ error: `Unsupported file type: ${req.file.mimetype}` });
      return;
    }

    if (req.file.mimetype.startsWith('text/')) {
      res.json({
        kind: 'document',
        text: req.file.buffer.toString('utf-8').slice(0, 60000),
        originalName: req.file.originalname,
        sizeBytes: req.file.size,
      });
      return;
    }

    const ext = extensionFromMime(req.file.mimetype);
    const saved = saveBufferToProjectStorage(uid, projectId, req.file.buffer, ext, 'upload');
    res.json({
      url: saved.url,
      filename: saved.filename,
      mimeType: req.file.mimetype,
      sizeBytes: saved.sizeBytes,
      originalName: req.file.originalname,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
  }
});

// --- Save Browser-Synthesized Audio (WAV) to Project Storage ---
const saveAudioSchema = z.object({
  base64Audio: z.string().min(10).max(20_000_000),
  mimeType: z.enum(['audio/wav', 'audio/mpeg', 'audio/ogg']),
  prefix: z.string().max(24).optional(),
});

app.post('/api/projects/:projectId/audio-save', requireAuth, (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const projectId = assertSafeId(req.params.projectId, 'project');
    const parsed = saveAudioSchema.parse(req.body);
    const buf = Buffer.from(parsed.base64Audio, 'base64');
    const saved = saveBufferToProjectStorage(
      uid,
      projectId,
      buf,
      extensionFromMime(parsed.mimeType),
      parsed.prefix || 'synth'
    );
    res.json({
      url: saved.url,
      filename: saved.filename,
      mimeType: parsed.mimeType,
      sizeBytes: saved.sizeBytes,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid audio payload.' });
  }
});

// --- Story Studio: Gemini Text & Screenplay Workflow ---
const storyActionSchema = z.object({
  action: z.enum([
    'improve_story',
    'expand_story',
    'generate_screenplay',
    'create_scenes',
    'write_dialogues',
    'identify_characters',
    'plot_twists',
    'scene_descriptions',
  ]),
  storyText: z.string().min(10).max(60000),
  screenplayText: z.string().max(120000).optional(),
  genre: z.string().max(60),
  language: z.string().max(40),
  durationMin: z.number().min(1).max(240),
  audience: z.string().max(60),
  style: z.string().max(100),
  format: z.string().max(60),
});

app.post('/api/ai/story', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const input = storyActionSchema.parse(req.body);
    const baseContext = `Movie Format: ${input.format}
Genre: ${input.genre}
Language: ${input.language}
Target Duration: ${input.durationMin} minutes
Target Audience: ${input.audience}
Storytelling Style: ${input.style}`;

    if (input.action === 'identify_characters') {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are an experienced casting director and film development executive. Extract distinct characters from the provided story/screenplay and return complete visual and vocal descriptions for character consistency across scenes.',
        input: `${baseContext}\n\nSource Material:\n${input.screenplayText?.trim() || input.storyText}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              characters: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    ageDescription: { type: 'string' },
                    personality: { type: 'string' },
                    physicalAppearance: { type: 'string' },
                    clothing: { type: 'string' },
                    voiceDescription: { type: 'string' },
                    voiceName: { type: 'string', enum: ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'] },
                    background: { type: 'string' },
                    consistencyPrompt: { type: 'string' },
                  },
                  required: ['name', 'ageDescription', 'personality', 'physicalAppearance', 'clothing', 'voiceDescription', 'voiceName', 'background', 'consistencyPrompt'],
                },
              },
            },
            required: ['characters'],
          },
        },
        store: false,
      });
      const text = interaction.output_text?.trim() || '{"characters":[]}';
      res.json(JSON.parse(text));
      return;
    }

    if (input.action === 'create_scenes') {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You are a veteran film director and cinematographer. Break the screenplay into ordered, shootable scenes with precise camera angles, movements, lighting, atmosphere, durations (in seconds suitable for short scene clips), dialogue, and rich visual prompts for image/video generation.',
        input: `${baseContext}\n\nSource Material:\n${input.screenplayText?.trim() || input.storyText}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              scenes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    sceneNumber: { type: 'number' },
                    title: { type: 'string' },
                    location: { type: 'string' },
                    timeOfDay: { type: 'string' },
                    charactersPresent: { type: 'array', items: { type: 'string' } },
                    description: { type: 'string' },
                    dialogue: { type: 'string' },
                    cameraAngle: { type: 'string' },
                    cameraMovement: { type: 'string' },
                    lighting: { type: 'string' },
                    atmosphere: { type: 'string' },
                    durationSec: { type: 'number' },
                    visualPrompt: { type: 'string' },
                  },
                  required: [
                    'sceneNumber',
                    'title',
                    'location',
                    'timeOfDay',
                    'charactersPresent',
                    'description',
                    'dialogue',
                    'cameraAngle',
                    'cameraMovement',
                    'lighting',
                    'atmosphere',
                    'durationSec',
                    'visualPrompt',
                  ],
                },
              },
            },
            required: ['scenes'],
          },
        },
        store: false,
      });
      const text = interaction.output_text?.trim() || '{"scenes":[]}';
      res.json(JSON.parse(text));
      return;
    }

    const prompts: Record<string, string> = {
      improve_story:
        'Polish and elevate this story for cinematic pacing, emotional resonance, clear character stakes, and vivid visual storytelling. Preserve the core premise and write in the requested language.',
      expand_story:
        'Expand this story into a richer multi-act narrative treatment with strong opening hook, rising conflict, character turns, midpoint reversal, climax, and resolution. Write in the requested language.',
      generate_screenplay:
        'Adapt this story into a properly formatted screenplay with sluglines (INT./EXT. LOCATION - TIME), crisp visual action lines, character cues, natural dialogue, and emotional beats. Write in the requested language.',
      write_dialogues:
        'Write compelling, character-specific cinematic dialogues for key dramatic moments in this story/screenplay. Avoid generic exposition; use subtext and rhythm suitable for voice acting in the requested language.',
      plot_twists:
        'Propose 5 sharp, earned plot twists that deepen character motivations and raise the stakes without breaking story logic. Explain how each twist reshapes Act II or III.',
      scene_descriptions:
        'Write rich visual director descriptions for each major sequence covering framing, lens feel, lighting, color palette, environment texture, and atmosphere.',
    };

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: `${prompts[input.action]} Respond directly with the finished creative text only (no meta commentary).`,
      input: `${baseContext}\n\nStory:\n${input.storyText}${input.screenplayText ? `\n\nExisting Screenplay:\n${input.screenplayText}` : ''}`,
      store: false,
    });

    res.json({ text: interaction.output_text || '' });
  } catch (err) {
    const mapped = formatGeminiError(err, 'Story Studio AI');
    res.status(mapped.status).json({ error: mapped.message, requiresPaidKey: mapped.requiresPaidKey });
  }
});

// --- AI Image Generation (Characters, Storyboards, Scene Frames, Backgrounds) ---
const imageGenSchema = z.object({
  projectId: z.string().min(1).max(128),
  prompt: z.string().min(5).max(3500),
  aspectRatio: z.enum(['1:1', '3:4', '4:3', '16:9', '9:16']).default('16:9'),
  referenceImageUrls: z.array(z.string().max(600)).max(3).optional(),
  identityLocked: z.boolean().optional(),
  prefix: z.string().max(24).optional(),
});

app.post('/api/ai/image', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = imageGenSchema.parse(req.body);
    const projectId = assertSafeId(body.projectId, 'project');

    const inputParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; data: string; mime_type: string }
    > = [];

    let attachedRefCount = 0;
    for (const refUrl of body.referenceImageUrls || []) {
      const ref = loadUserImageAsBase64(refUrl, uid);
      if (ref) {
        inputParts.push({
          type: 'image',
          data: ref.data,
          mime_type: ref.mimeType,
        });
        attachedRefCount++;
      }
    }

    const identityPrefix =
      attachedRefCount > 0 || body.identityLocked
        ? 'Preserve the exact underlying facial identity (face shape, bone structure, skin tone, eye shape and colour, nose structure, and body build) from the attached reference image(s) and locked identity profile. Only change clothing, hairstyle, facial expression, pose, accessories, or makeup where explicitly requested. '
        : '';

    inputParts.push({
      type: 'text',
      text: `${identityPrefix}${body.prompt}`,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: inputParts,
      response_format: {
        type: 'image',
        aspect_ratio: body.aspectRatio,
      },
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({ error: 'No image data was returned by the image model.' });
      return;
    }

    const mimeType = img.mime_type || 'image/png';
    const buf = Buffer.from(img.data, 'base64');
    const saved = saveBufferToProjectStorage(
      uid,
      projectId,
      buf,
      extensionFromMime(mimeType),
      body.prefix || 'img'
    );

    res.json({
      url: saved.url,
      filename: saved.filename,
      mimeType,
      sizeBytes: saved.sizeBytes,
      referencesAttached: attachedRefCount,
    });
  } catch (err) {
    const mapped = formatGeminiError(err, 'AI Image Generation');
    res.status(mapped.status).json({ error: mapped.message, requiresPaidKey: mapped.requiresPaidKey });
  }
});

// --- Multimodal Character Consistency Visual Review ---
const consistencyCheckSchema = z.object({
  projectId: z.string().min(1).max(128),
  generatedImageUrl: z.string().min(1).max(600),
  referenceImageUrls: z.array(z.string().max(600)).min(1).max(3),
  characterProfile: z.object({
    name: z.string().min(1).max(120),
    permanentId: z.string().max(64).optional(),
    ageDescription: z.string().max(120).optional(),
    faceShape: z.string().max(120).optional(),
    skinTone: z.string().max(120).optional(),
    eyeShapeAndColor: z.string().max(160).optional(),
    noseStructure: z.string().max(160).optional(),
    hairstyle: z.string().max(160).optional(),
    hairColor: z.string().max(100).optional(),
    facialHair: z.string().max(120).optional(),
    bodyStructure: z.string().max(160).optional(),
    heightDescription: z.string().max(100).optional(),
    distinctiveFeatures: z.string().max(600).optional(),
  }),
});

app.post('/api/ai/consistency-check', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = consistencyCheckSchema.parse(req.body);
    assertSafeId(body.projectId, 'project');

    const generated = loadUserImageAsBase64(body.generatedImageUrl, uid);
    if (!generated) {
      res.status(400).json({
        error: 'Generated image could not be loaded from project storage for visual review.',
      });
      return;
    }

    const loadedRefs: Array<{ data: string; mimeType: string }> = [];
    for (const refUrl of body.referenceImageUrls) {
      const ref = loadUserImageAsBase64(refUrl, uid);
      if (ref) loadedRefs.push(ref);
    }

    if (loadedRefs.length === 0) {
      res.status(400).json({
        error: 'No approved reference images could be loaded from project storage for comparison.',
      });
      return;
    }

    const inputParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; data: string; mime_type: string }
    > = [
      {
        type: 'text',
        text: `Character Reference Profile:
Name: ${body.characterProfile.name} (${body.characterProfile.permanentId || 'ID'})
Age: ${body.characterProfile.ageDescription || 'unspecified'}
Face Shape: ${body.characterProfile.faceShape || 'unspecified'}
Skin Tone: ${body.characterProfile.skinTone || 'unspecified'}
Eyes: ${body.characterProfile.eyeShapeAndColor || 'unspecified'}
Nose: ${body.characterProfile.noseStructure || 'unspecified'}
Hairstyle: ${body.characterProfile.hairstyle || 'unspecified'}
Hair Colour: ${body.characterProfile.hairColor || 'unspecified'}
Facial Hair: ${body.characterProfile.facialHair || 'unspecified'}
Body Structure: ${body.characterProfile.bodyStructure || 'unspecified'}
Height: ${body.characterProfile.heightDescription || 'unspecified'}
Distinctive Features: ${body.characterProfile.distinctiveFeatures || 'unspecified'}

The first ${loadedRefs.length} image(s) below are the approved REFERENCE image(s). The FINAL image is the newly GENERATED image to review for noticeable character drift.`,
      },
    ];

    for (const ref of loadedRefs) {
      inputParts.push({ type: 'image', data: ref.data, mime_type: ref.mimeType });
    }
    inputParts.push({
      type: 'image',
      data: generated.data,
      mime_type: generated.mimeType,
    });

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction:
        'You are a meticulous film continuity supervisor. Compare the FINAL generated image against the approved REFERENCE image(s) and profile. Flag noticeable inconsistencies across facial_structure, eye_shape, hairstyle, skin_tone, body_structure, clothing, or other. Be candid and conservative: if lighting/angle obscures a trait or the character is absent, mark overallStatus as "unverified" or explain clearly. Never claim certainty or guarantee identical identity.',
      input: inputParts,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            overallStatus: {
              type: 'string',
              enum: ['consistent', 'minor_drift', 'flagged', 'unverified'],
            },
            similarityAssessment: { type: 'string' },
            visualFlags: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  attribute: {
                    type: 'string',
                    enum: [
                      'facial_structure',
                      'eye_shape',
                      'hairstyle',
                      'skin_tone',
                      'body_structure',
                      'clothing',
                      'other',
                    ],
                  },
                  severity: { type: 'string', enum: ['low', 'medium', 'high'] },
                  detail: { type: 'string' },
                },
                required: ['attribute', 'severity', 'detail'],
              },
            },
          },
          required: ['overallStatus', 'similarityAssessment', 'visualFlags'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim() || '{}';
    const parsed = JSON.parse(rawText) as {
      overallStatus?: 'consistent' | 'minor_drift' | 'flagged' | 'unverified';
      similarityAssessment?: string;
      visualFlags?: Array<{
        attribute:
          | 'facial_structure'
          | 'eye_shape'
          | 'hairstyle'
          | 'skin_tone'
          | 'body_structure'
          | 'clothing'
          | 'other';
        severity: 'low' | 'medium' | 'high';
        detail: string;
      }>;
    };

    res.json({
      overallStatus: parsed.overallStatus || 'unverified',
      similarityAssessment:
        parsed.similarityAssessment ||
        'Visual comparison returned no detailed summary. Inspect manually.',
      visualFlags: Array.isArray(parsed.visualFlags) ? parsed.visualFlags.slice(0, 20) : [],
      providerLimitations:
        'Multimodal visual review flags noticeable drift as a supervisor aid only. No AI similarity check guarantees identical character identity.',
      modelUsed: 'gemini-helium',
      referencesCompared: loadedRefs.length,
    });
  } catch (err) {
    const mapped = formatGeminiError(err, 'Character Consistency Review');
    res.status(mapped.status).json({ error: mapped.message, requiresPaidKey: mapped.requiresPaidKey });
  }
});

// --- Background / Environment Plate Generation (Clean empty scene plate, no people) ---
const backgroundGenSchema = z.object({
  projectId: z.string().min(1).max(128),
  location: z.string().min(2).max(240),
  timeOfDay: z.string().max(60).default('Night'),
  weather: z.string().max(120).optional(),
  lighting: z.string().max(240).optional(),
  atmosphere: z.string().max(240).optional(),
  cameraAngle: z.string().max(160).optional(),
  style: z.string().max(120).default('Realistic Cinematic'),
  extraDetails: z.string().max(1000).optional(),
  aspectRatio: z.enum(['16:9', '9:16', '4:3', '3:4']).default('16:9'),
});

app.post('/api/ai/background', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = backgroundGenSchema.parse(req.body);
    const projectId = assertSafeId(body.projectId, 'project');

    const prompt = [
      `Clean empty cinematic film background environment plate: ${body.location}.`,
      `Time of day: ${body.timeOfDay}.`,
      body.weather ? `Weather: ${body.weather}.` : '',
      body.lighting ? `Lighting: ${body.lighting}.` : '',
      body.atmosphere ? `Atmosphere: ${body.atmosphere}.` : '',
      body.cameraAngle ? `Camera framing & perspective: ${body.cameraAngle}.` : '',
      body.extraDetails ? `Environment details: ${body.extraDetails}.` : '',
      `Visual style: ${body.style}.`,
      'IMPORTANT: Empty set / background plate ONLY — strictly NO people, NO characters, NO silhouettes, NO crowds, NO foreground actors. Clear horizon line, natural film depth-of-field, grounded floor plane ready for character compositing, no text, no watermarks.',
    ]
      .filter(Boolean)
      .join(' ');

    const interaction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: prompt,
      response_format: {
        type: 'image',
        aspect_ratio: body.aspectRatio,
      },
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({ error: 'No background image was returned by the image model.' });
      return;
    }

    const mimeType = img.mime_type || 'image/png';
    const buf = Buffer.from(img.data, 'base64');
    const saved = saveBufferToProjectStorage(
      uid,
      projectId,
      buf,
      extensionFromMime(mimeType),
      'bg'
    );

    res.json({
      url: saved.url,
      filename: saved.filename,
      mimeType,
      sizeBytes: saved.sizeBytes,
      promptUsed: prompt,
    });
  } catch (err) {
    const mapped = formatGeminiError(err, 'Background Plate Generation');
    res.status(mapped.status).json({ error: mapped.message, requiresPaidKey: mapped.requiresPaidKey });
  }
});

// --- Character-in-Background Compositing Generation ---
const compositeSceneSchema = z.object({
  projectId: z.string().min(1).max(128),
  backgroundImageUrl: z.string().min(1).max(600),
  characterReferenceUrls: z.array(z.string().max(600)).min(1).max(2),
  characterDescription: z.string().min(2).max(2000),
  expression: z.string().max(200).optional(),
  pose: z.string().max(240).optional(),
  framing: z.string().max(120).optional(),
  lighting: z.string().max(240).optional(),
  sceneAction: z.string().max(1000).optional(),
  style: z.string().max(120).default('Realistic Cinematic'),
  aspectRatio: z.enum(['16:9', '9:16', '4:3', '3:4']).default('16:9'),
});

app.post('/api/ai/composite-scene', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = compositeSceneSchema.parse(req.body);
    const projectId = assertSafeId(body.projectId, 'project');

    const bgImg = loadUserImageAsBase64(body.backgroundImageUrl, uid);
    if (!bgImg) {
      res.status(400).json({ error: 'Background plate could not be loaded from project storage.' });
      return;
    }

    const inputParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; data: string; mime_type: string }
    > = [
      { type: 'image', data: bgImg.data, mime_type: bgImg.mimeType },
    ];

    let charRefsLoaded = 0;
    for (const refUrl of body.characterReferenceUrls.slice(0, 2)) {
      const ref = loadUserImageAsBase64(refUrl, uid);
      if (ref) {
        inputParts.push({ type: 'image', data: ref.data, mime_type: ref.mimeType });
        charRefsLoaded++;
      }
    }

    if (charRefsLoaded === 0) {
      res.status(400).json({ error: 'No character reference image could be loaded from project storage.' });
      return;
    }

    const compositePrompt = [
      `Image 1 is the EXACT BACKGROUND ENVIRONMENT PLATE. The next ${charRefsLoaded} image(s) are the LOCKED CHARACTER REFERENCE(S).`,
      `Composite and physically integrate the character naturally INTO Image 1's environment.`,
      `Character identity & wardrobe: ${body.characterDescription}.`,
      body.expression ? `Facial expression: ${body.expression}.` : '',
      body.pose ? `Body pose & placement: ${body.pose}.` : '',
      body.framing ? `Shot framing: ${body.framing}.` : '',
      body.sceneAction ? `Action: ${body.sceneAction}.` : '',
      body.lighting ? `Environment lighting to match: ${body.lighting}.` : '',
      `CRITICAL INTEGRATION REQUIREMENTS: Preserve the architecture, horizon line, props, and mood of Image 1. Preserve the exact facial identity, bone structure, skin tone, eye shape, nose, hair, and build from the character reference(s). The character MUST physically fit inside the background: match true-to-life scale and perspective, cast realistic contact shadows onto the floor/ground, wrap ambient bounce light and directional rim lighting from Image 1 onto the character's skin/hair/clothing, match exact film color grading, grain, lens blur, and atmospheric haze so there are zero cutout edges or mismatched lighting. Style: ${body.style}. No text, no watermarks.`,
    ]
      .filter(Boolean)
      .join(' ');

    inputParts.push({ type: 'text', text: compositePrompt });

    const interaction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: inputParts,
      response_format: {
        type: 'image',
        aspect_ratio: body.aspectRatio,
      },
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({ error: 'No composited image was returned by the image model.' });
      return;
    }

    const mimeType = img.mime_type || 'image/png';
    const buf = Buffer.from(img.data, 'base64');
    const saved = saveBufferToProjectStorage(
      uid,
      projectId,
      buf,
      extensionFromMime(mimeType),
      'comp'
    );

    res.json({
      url: saved.url,
      filename: saved.filename,
      mimeType,
      sizeBytes: saved.sizeBytes,
      referencesAttached: charRefsLoaded,
    });
  } catch (err) {
    const mapped = formatGeminiError(err, 'Character-Background Compositing');
    res.status(mapped.status).json({ error: mapped.message, requiresPaidKey: mapped.requiresPaidKey });
  }
});

// --- Lip-Sync Dialogue Video (Gemini TTS + Omni Flash Speaking Shot + FFmpeg Audio Mux) ---
const lipsyncSchema = z.object({
  projectId: z.string().min(1).max(128),
  sceneId: z.string().min(1).max(128),
  sceneTitle: z.string().min(1).max(160),
  characterName: z.string().min(1).max(120),
  dialogueText: z.string().min(1).max(2000),
  voice: z.enum(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']).default('Kore'),
  language: z.enum(['English', 'Telugu', 'Hindi']).default('English'),
  expression: z.string().max(160).default('natural determined expression'),
  deliveryStyle: z.string().max(240).optional(),
  existingAudioUrl: z.string().max(600).optional(),
  compositedImageUrl: z.string().min(1).max(600),
  durationSec: z.number().min(3).max(15).default(6),
  resolution: z.enum(['720p', '1080p']).default('720p'),
  cameraMovement: z.string().max(160).optional(),
  style: z.string().max(120).default('Realistic Cinematic'),
});

app.post('/api/ai/lipsync-video', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = lipsyncSchema.parse(req.body);
    const projectId = assertSafeId(body.projectId, 'project');

    const refImg = loadUserImageAsBase64(body.compositedImageUrl, uid);
    if (!refImg) {
      res.status(400).json({
        error: 'Composited scene image could not be loaded from project storage.',
      });
      return;
    }

    const providerNote =
      'Real dialogue audio (Gemini TTS) is muxed onto the video via FFmpeg. Visual mouth movement and facial expression are prompt-guided by gemini-omni-1.2-flash and are not frame-accurate phoneme-forced lip-sync.';

    const job = createJob({
      ownerId: uid,
      projectId,
      kind: 'video_generation',
      title: `Lip-Sync: ${body.characterName} (${body.sceneTitle})`,
      message: 'Queued for dialogue TTS & speaking video generation...',
      meta: { sceneId: body.sceneId, providerNote },
    });

    res.status(202).json({ job, providerNote });

    (async () => {
      try {
        let dialogueAudioUrl = body.existingAudioUrl || '';

        // 1. Generate real character dialogue audio if none provided
        if (!dialogueAudioUrl) {
          updateJob(job.id, {
            status: 'running',
            progress: 12,
            message: `Synthesizing ${body.characterName}'s voice (${body.voice}, ${body.language})...`,
          });

          const locale = mapLanguageToLocale(body.language);
          const ttsRes = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-tts',
            input: [
              {
                type: 'text',
                text: body.dialogueText,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style:
                      body.deliveryStyle?.trim() ||
                      `Cinematic acting performance with ${body.expression} emotion`,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [{ language: locale, voice: body.voice }],
            },
            store: false,
          });

          if (!ttsRes.output_audio?.data) {
            throw new Error('No dialogue audio was returned by the TTS model.');
          }

          const wavBuf = Buffer.from(ttsRes.output_audio.data, 'base64');
          const savedAudio = saveBufferToProjectStorage(uid, projectId, wavBuf, 'wav', 'dlg');
          dialogueAudioUrl = savedAudio.url;
        }

        // 2. Generate speaking video conditioned on the composited character-in-background frame
        updateJob(job.id, {
          status: 'running',
          progress: 35,
          message: 'Generating speaking video with facial expression & lip movement...',
          meta: { sceneId: body.sceneId, audioUrl: dialogueAudioUrl, providerNote },
        });

        const durationStr = `${Math.round(Math.max(3, Math.min(15, body.durationSec)))}s` as
          | '3s'
          | '4s'
          | '5s'
          | '6s'
          | '7s'
          | '8s'
          | '9s'
          | '10s'
          | '11s'
          | '12s'
          | '13s'
          | '14s'
          | '15s';

        const videoPrompt = [
          `Cinematic speaking close-up/medium shot starting directly from the attached frame.`,
          `${body.characterName} keeps the exact same face, clothing, background environment, shadows, and lighting.`,
          `Natural expressive facial acting showing "${body.expression}" emotion: realistic eye blinks, micro eyebrow movement, subtle head nods, natural breathing, and clear articulated lip/mouth movements actively speaking the line: "${body.dialogueText}".`,
          `Camera: ${body.cameraMovement || 'subtle slow push-in, steady framing'}.`,
          `Keep background perfectly stable and cohesive with the character. Style: ${body.style}.`,
        ].join(' ');

        const interaction = await mediaBetaAi.interactions.create(
          {
            model: 'gemini-omni-1.2-flash',
            input: [
              { type: 'image', mime_type: refImg.mimeType, data: refImg.data },
              { type: 'text', text: videoPrompt },
            ],
            background: false,
            store: false,
            stream: false,
            response_format: {
              type: 'video',
              aspect_ratio: '16:9',
              duration: durationStr,
              resolution: body.resolution,
            },
          },
          { timeout: 300_000 }
        );

        const videoPart = interaction.output_video;
        let videoBuffer: Buffer;
        if (videoPart?.data) {
          videoBuffer = Buffer.from(videoPart.data, 'base64');
        } else if (videoPart?.uri) {
          const parsedUri = new URL(videoPart.uri);
          if (
            parsedUri.protocol !== 'https:' ||
            parsedUri.hostname !== 'generativelanguage.googleapis.com'
          ) {
            throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
          }
          const upstream = await fetch(parsedUri, {
            headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
          });
          if (!upstream.ok) {
            throw new Error(`Video download failed: HTTP ${upstream.status}`);
          }
          videoBuffer = Buffer.from(await upstream.arrayBuffer());
        } else {
          throw new Error(`No video returned by model (status: ${interaction.status ?? 'unknown'})`);
        }

        // 3. Mux real Gemini TTS dialogue audio onto the speaking MP4 via FFmpeg
        updateJob(job.id, {
          status: 'running',
          progress: 85,
          message: 'Muxing dialogue audio track onto speaking video with FFmpeg...',
        });

        const muxed = await muxDialogueOntoVideo({
          ownerId: uid,
          projectId,
          videoBuffer,
          audioUrl: dialogueAudioUrl,
        });

        updateJob(job.id, {
          status: 'completed',
          progress: 100,
          message: muxed.muxed
            ? 'Speaking video with dialogue audio is ready.'
            : 'Speaking video generated (audio track saved separately).',
          outputUrl: muxed.url,
          filename: muxed.filename,
          meta: {
            sceneId: body.sceneId,
            audioUrl: dialogueAudioUrl,
            muxed: muxed.muxed,
            providerNote,
          },
        });
      } catch (err) {
        const mapped = formatGeminiError(err, 'Lip-Sync Dialogue Video');
        updateJob(job.id, {
          status: 'failed',
          progress: 0,
          message: 'Lip-sync video generation failed.',
          error: mapped.message,
        });
      }
    })();
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid lip-sync request.' });
  }
});

// --- AI Video Generation (Veo / Omni Flash via background job) ---
const videoGenSchema = z.object({
  projectId: z.string().min(1).max(128),
  sceneId: z.string().min(1).max(128),
  sceneTitle: z.string().min(1).max(160),
  prompt: z.string().min(5).max(3000),
  aspectRatio: z.enum(['16:9', '9:16']).default('16:9'),
  durationSec: z.number().min(3).max(15).default(6),
  resolution: z.enum(['720p', '1080p']).default('720p'),
  referenceImageUrl: z.string().max(600).optional(),
});

app.post('/api/ai/video', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = videoGenSchema.parse(req.body);
    const projectId = assertSafeId(body.projectId, 'project');

    const providerNote = body.referenceImageUrl
      ? 'One conditioning image attached. Note: gemini-omni-1.2-flash does not guarantee persistent facial identity across separate cuts or scenes.'
      : 'No conditioning image attached. Text-only video generation cannot preserve exact character identity across scenes.';

    const job = createJob({
      ownerId: uid,
      projectId,
      kind: 'video_generation',
      title: `Video: ${body.sceneTitle}`,
      message: 'Queued for Omni Flash video generation...',
      meta: { sceneId: body.sceneId, providerNote },
    });

    res.status(202).json({ job, providerNote });

    // Run asynchronously in background
    (async () => {
      try {
        updateJob(job.id, { status: 'running', progress: 15, message: 'Sending scene to video model...' });
        const refImg = loadUserImageAsBase64(body.referenceImageUrl, uid);
        const inputPayload:
          | string
          | Array<{ type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }> = refImg
          ? [
              { type: 'image', mime_type: refImg.mimeType, data: refImg.data },
              { type: 'text', text: body.prompt },
            ]
          : body.prompt;

        const durationStr = `${Math.round(Math.max(3, Math.min(15, body.durationSec)))}s` as
          | '3s'
          | '4s'
          | '5s'
          | '6s'
          | '7s'
          | '8s'
          | '9s'
          | '10s'
          | '11s'
          | '12s'
          | '13s'
          | '14s'
          | '15s';

        const interaction = await mediaBetaAi.interactions.create(
          {
            model: 'gemini-omni-1.2-flash',
            input: inputPayload,
            background: false,
            store: false,
            stream: false,
            response_format: {
              type: 'video',
              aspect_ratio: body.aspectRatio,
              duration: durationStr,
              resolution: body.resolution,
            },
          },
          { timeout: 300_000 }
        );

        const videoPart = interaction.output_video;
        let videoBuffer: Buffer;
        if (videoPart?.data) {
          videoBuffer = Buffer.from(videoPart.data, 'base64');
        } else if (videoPart?.uri) {
          const parsedUri = new URL(videoPart.uri);
          if (
            parsedUri.protocol !== 'https:' ||
            parsedUri.hostname !== 'generativelanguage.googleapis.com'
          ) {
            throw new Error(`Unexpected video output host: ${parsedUri.origin}`);
          }
          const upstream = await fetch(parsedUri, {
            headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
          });
          if (!upstream.ok) {
            throw new Error(`Video download failed: HTTP ${upstream.status}`);
          }
          videoBuffer = Buffer.from(await upstream.arrayBuffer());
        } else {
          throw new Error(`No video returned by model (status: ${interaction.status ?? 'unknown'})`);
        }

        const saved = saveBufferToProjectStorage(uid, projectId, videoBuffer, 'mp4', 'scenevid');
        updateJob(job.id, {
          status: 'completed',
          progress: 100,
          message: 'Scene video generated successfully.',
          outputUrl: saved.url,
          filename: saved.filename,
        });
      } catch (err) {
        const mapped = formatGeminiError(err, 'AI Video Generation');
        updateJob(job.id, {
          status: 'failed',
          progress: 0,
          message: 'Video generation failed.',
          error: mapped.message,
        });
      }
    })();
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid video request.' });
  }
});

// --- Voice Studio (Google Gemini TTS: English, Hindi, Telugu) ---
const voiceSchema = z.object({
  projectId: z.string().min(1).max(128),
  text: z.string().min(1).max(4000),
  voice: z.enum(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']).default('Kore'),
  language: z.enum(['English', 'Telugu', 'Hindi']).default('English'),
  style: z.string().max(240).optional(),
  expressive: z.boolean().optional(),
});

app.post('/api/ai/voice', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = voiceSchema.parse(req.body);
    const projectId = assertSafeId(body.projectId, 'project');
    const locale = mapLanguageToLocale(body.language);
    const model = body.expressive ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';

    const interaction = await audioAi.interactions.create({
      model,
      input: [
        {
          type: 'text',
          text: body.text,
          annotations: [
            {
              type: 'speech_metadata',
              style: body.style?.trim() || 'Natural cinematic actor performance',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: locale,
            voice: body.voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'No audio data returned by the speech model.' });
      return;
    }

    const wavBuffer = Buffer.from(audio.data, 'base64');
    const saved = saveBufferToProjectStorage(uid, projectId, wavBuffer, 'wav', 'voice');
    res.json({
      url: saved.url,
      filename: saved.filename,
      mimeType: 'audio/wav',
      sizeBytes: saved.sizeBytes,
      model,
    });
  } catch (err) {
    const mapped = formatGeminiError(err, 'Voice Studio TTS');
    res.status(mapped.status).json({ error: mapped.message, requiresPaidKey: mapped.requiresPaidKey });
  }
});

// --- Music Generation (Lyria) ---
const musicSchema = z.object({
  projectId: z.string().min(1).max(128),
  prompt: z.string().min(5).max(1500),
  mode: z.enum(['clip', 'full']).default('clip'),
});

app.post('/api/ai/music', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = musicSchema.parse(req.body);
    const projectId = assertSafeId(body.projectId, 'project');
    const model = body.mode === 'full' ? 'lyria-4' : 'lyria-3-clip-preview';

    const interaction = await mediaBetaAi.interactions.create({
      model,
      input: body.prompt,
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'No music audio returned by Lyria.' });
      return;
    }

    const mimeType = audio.mime_type || 'audio/mpeg';
    const buf = Buffer.from(audio.data, 'base64');
    const saved = saveBufferToProjectStorage(
      uid,
      projectId,
      buf,
      extensionFromMime(mimeType),
      'music'
    );

    res.json({
      url: saved.url,
      filename: saved.filename,
      mimeType,
      sizeBytes: saved.sizeBytes,
      model,
    });
  } catch (err) {
    const mapped = formatGeminiError(err, 'Music Studio (Lyria)');
    res.status(mapped.status).json({ error: mapped.message, requiresPaidKey: mapped.requiresPaidKey });
  }
});

// --- FFmpeg Movie Render Endpoint ---
const renderSchema = z.object({
  projectId: z.string().min(1).max(128),
  title: z.string().min(1).max(180),
  resolution: z.enum(['720p', '1080p']).default('720p'),
  clips: z
    .array(
      z.object({
        id: z.string().max(128),
        sceneTitle: z.string().max(160),
        mediaUrl: z.string().max(600).optional(),
        mediaKind: z.enum(['video', 'image', 'color']),
        startOffsetSec: z.number().min(0).max(3600),
        durationSec: z.number().min(0.5).max(300),
        transition: z.enum(['none', 'fade', 'dip-black']),
        volume: z.number().min(0).max(2),
      })
    )
    .min(1)
    .max(100),
  audioTracks: z
    .array(
      z.object({
        id: z.string().max(128),
        url: z.string().max(600),
        startSec: z.number().min(0).max(7200),
        durationSec: z.number().min(0.1).max(7200),
        volume: z.number().min(0).max(2),
        kind: z.enum(['dialogue', 'music', 'sfx']),
      })
    )
    .max(50),
  subtitles: z
    .array(
      z.object({
        startSec: z.number().min(0).max(7200),
        endSec: z.number().min(0).max(7200),
        text: z.string().max(500),
      })
    )
    .max(200),
});

app.post('/api/render', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const body = renderSchema.parse(req.body);
    const projectId = assertSafeId(body.projectId, 'project');

    const ffmpegCheck = await isFfmpegAvailable();
    if (!ffmpegCheck.available) {
      res.status(503).json({ error: 'FFmpeg is not installed on the rendering server.' });
      return;
    }

    const job = createJob({
      ownerId: uid,
      projectId,
      kind: 'movie_render',
      title: `${body.title} (${body.resolution})`,
      message: 'Queued for FFmpeg rendering...',
    });

    res.status(202).json({ job });

    executeMovieRender({
      jobId: job.id,
      ownerId: uid,
      projectId,
      title: body.title,
      resolution: body.resolution,
      clips: body.clips,
      audioTracks: body.audioTracks,
      subtitles: body.subtitles,
    }).catch(() => {
      // Handled inside executeMovieRender
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid render payload.' });
  }
});

// --- Background Jobs Polling ---
app.get('/api/jobs/:jobId', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.uid;
  const job = getJobForOwner(req.params.jobId, uid);
  if (!job) {
    res.status(404).json({ error: 'Job not found.' });
    return;
  }
  res.json({ job });
});

app.get('/api/projects/:projectId/jobs', requireAuth, (req: AuthedRequest, res) => {
  try {
    const uid = req.user!.uid;
    const projectId = assertSafeId(req.params.projectId, 'project');
    res.json({ jobs: listJobsForProject(projectId, uid) });
  } catch {
    res.status(400).json({ error: 'Invalid project identifier.' });
  }
});

// --- Vite / Static Frontend Serving ---
const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CineForge AI server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
