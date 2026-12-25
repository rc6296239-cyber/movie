import { apiFetch } from '../../lib/api';
import {
  addConsistencyCheck,
  saveScene,
  updateConsistencyCheckDecision,
} from '../../lib/db';
import type {
  CharacterDoc,
  CharacterReferenceDoc,
  CharacterVersionDoc,
  ConsistencyCheckDoc,
  ConsistencyFlag,
  SceneCharacterBinding,
  SceneConsistencyStatus,
  SceneDoc,
} from '../../types';
import { CharacterIdentityService } from './CharacterIdentityService';
import { CharacterReferenceService } from './CharacterReferenceService';

export const IMAGE_REVIEW_LIMITATION_NOTE =
  'Visual review uses multimodal AI comparison to flag noticeable differences in structure, eyes, hair, skin tone, or build. Similarity assessments are review aids only and do not guarantee identical identity.';

export const VIDEO_IDENTITY_LIMITATION_NOTE =
  'The configured video model (gemini-omni-1.2-flash) accepts up to one conditioning image per clip and does not guarantee persistent facial identity across separate cuts, angles, or scenes. Always review generated footage manually.';

export interface SceneGenerationConditioning {
  prompt: string;
  referenceImageUrls: string[];
  attachedBindings: SceneCharacterBinding[];
  matchedCharacters: CharacterDoc[];
  warnings: string[];
  providerVideoNote: string;
}

export const CharacterConsistencyService = {
  buildSceneBindings(
    scene: Partial<SceneDoc>,
    characters: CharacterDoc[],
    refs: CharacterReferenceDoc[],
    versions: CharacterVersionDoc[]
  ): SceneCharacterBinding[] {
    const existingById = new Map(
      (scene.characterBindings || []).map((b) => [b.characterId, b])
    );
    const matched = characters.filter((c) => {
      if (existingById.has(c.id)) return true;
      return (scene.charactersPresent || []).some(
        (name) =>
          name.toLowerCase() === c.name.toLowerCase() ||
          name.toLowerCase().includes(c.name.toLowerCase()) ||
          c.name.toLowerCase().includes(name.toLowerCase())
      );
    });

    return matched.map((char) => {
      const existing = existingById.get(char.id);
      const versionId =
        existing?.appearanceVersionId || char.activeAppearanceVersionId || '';
      const activeVersion = versions.find(
        (v) => v.characterId === char.id && v.id === versionId
      );
      const optimalRefs = CharacterReferenceService.selectOptimalReferences(
        refs,
        char,
        {
          cameraAngle: scene.cameraAngle,
          appearanceVersionId: activeVersion?.id,
          maxCount: 3,
        }
      );

      return {
        characterId: char.id,
        permanentId: char.permanentId || char.id,
        characterName: char.name,
        appearanceVersionId: activeVersion?.id || '',
        clothingVersion:
          existing?.clothingVersion ||
          activeVersion?.label ||
          'Default Wardrobe',
        appearanceInstructions:
          existing?.appearanceInstructions ||
          activeVersion?.clothing ||
          char.clothing ||
          char.defaultClothing ||
          '',
        pose: existing?.pose || activeVersion?.bodyPose || '',
        expression: existing?.expression || activeVersion?.facialExpression || '',
        referenceImageUrls:
          optimalRefs.length > 0 ? optimalRefs : existing?.referenceImageUrls || [],
      };
    });
  },

  buildConditionedSceneRequest(
    scene: Partial<SceneDoc>,
    projectStyle: string,
    characters: CharacterDoc[],
    refs: CharacterReferenceDoc[],
    versions: CharacterVersionDoc[]
  ): SceneGenerationConditioning {
    const attachedBindings = CharacterConsistencyService.buildSceneBindings(
      scene,
      characters,
      refs,
      versions
    );
    const matchedCharacters = attachedBindings
      .map((b) => characters.find((c) => c.id === b.characterId))
      .filter((c): c is CharacterDoc => Boolean(c));

    const warnings: string[] = [];
    const collectedRefUrls: string[] = [];
    const identityBlocks: string[] = [];

    for (const binding of attachedBindings) {
      const char = characters.find((c) => c.id === binding.characterId);
      if (!char) continue;

      const version = versions.find(
        (v) => v.characterId === char.id && v.id === binding.appearanceVersionId
      );

      if ((binding.referenceImageUrls || []).length === 0) {
        warnings.push(
          `${char.name} has no saved reference image yet. Generating from text profile only reduces consistency.`
        );
      } else {
        const approvedCount = CharacterReferenceService.getApprovedReferences(
          refs,
          char.id
        ).length;
        if (approvedCount === 0) {
          warnings.push(
            `${char.name} has unapproved reference image(s). Approve canonical portraits in Character Studio.`
          );
        }
      }

      for (const u of binding.referenceImageUrls || []) {
        if (!collectedRefUrls.includes(u) && collectedRefUrls.length < 3) {
          collectedRefUrls.push(u);
        }
      }

      identityBlocks.push(
        CharacterIdentityService.buildIdentityDnaPrompt(char, version, {
          clothing: binding.appearanceInstructions || undefined,
          bodyPose: binding.pose || undefined,
          facialExpression: binding.expression || undefined,
        })
      );
    }

    const prompt = [
      scene.visualPrompt || scene.description || scene.title || 'Cinematic scene frame',
      `Location: ${scene.location || 'cinematic interior'}, ${scene.timeOfDay || 'Night'}.`,
      `Camera: ${scene.cameraAngle || 'Medium wide shot'}, ${scene.cameraMovement || 'Static'}.`,
      `Lighting: ${scene.lighting || 'natural dramatic lighting'}. Atmosphere: ${
        scene.atmosphere || 'moody film haze'
      }.`,
      ...identityBlocks,
      `Visual style: ${projectStyle}. 16:9 film still, no text, no watermarks.`,
    ]
      .filter(Boolean)
      .join(' ');

    return {
      prompt,
      referenceImageUrls: collectedRefUrls.slice(0, 3),
      attachedBindings,
      matchedCharacters,
      warnings,
      providerVideoNote: VIDEO_IDENTITY_LIMITATION_NOTE,
    };
  },

  async runVisualConsistencyCheck(params: {
    ownerId: string;
    projectId: string;
    character: CharacterDoc;
    generatedImageUrl: string;
    referenceImageUrls: string[];
    sceneId?: string;
    appearanceVersionId?: string;
  }): Promise<ConsistencyCheckDoc> {
    const {
      ownerId,
      projectId,
      character,
      generatedImageUrl,
      referenceImageUrls,
      sceneId,
      appearanceVersionId,
    } = params;

    if (referenceImageUrls.length === 0) {
      return addConsistencyCheck(ownerId, projectId, {
        characterId: character.id,
        sceneId: sceneId || '',
        appearanceVersionId: appearanceVersionId || '',
        generatedImageUrl,
        referenceImageUrls: [],
        overallStatus: 'unverified',
        similarityAssessment:
          'No reference image was available to compare visually against the generated result.',
        visualFlags: [],
        providerLimitations: IMAGE_REVIEW_LIMITATION_NOTE,
        reviewDecision: 'pending',
        modelUsed: 'none',
      });
    }

    try {
      const response = await apiFetch<{
        overallStatus: 'consistent' | 'minor_drift' | 'flagged' | 'unverified';
        similarityAssessment: string;
        visualFlags: ConsistencyFlag[];
        providerLimitations: string;
        modelUsed: string;
      }>('/api/ai/consistency-check', {
        body: {
          projectId,
          generatedImageUrl,
          referenceImageUrls: referenceImageUrls.slice(0, 3),
          characterProfile: {
            name: character.name,
            permanentId: character.permanentId || character.id,
            ageDescription: character.ageDescription || '',
            faceShape: character.faceShape || '',
            skinTone: character.skinTone || '',
            eyeShapeAndColor: character.eyeShapeAndColor || '',
            noseStructure: character.noseStructure || '',
            hairstyle: character.hairstyle || '',
            hairColor: character.hairColor || '',
            facialHair: character.facialHair || '',
            bodyStructure: character.bodyStructure || '',
            heightDescription: character.heightDescription || '',
            distinctiveFeatures: character.distinctiveFeatures || '',
          },
        },
      });

      return addConsistencyCheck(ownerId, projectId, {
        characterId: character.id,
        sceneId: sceneId || '',
        appearanceVersionId: appearanceVersionId || '',
        generatedImageUrl,
        referenceImageUrls: referenceImageUrls.slice(0, 3),
        overallStatus: response.overallStatus,
        similarityAssessment: response.similarityAssessment,
        visualFlags: response.visualFlags || [],
        providerLimitations: response.providerLimitations || IMAGE_REVIEW_LIMITATION_NOTE,
        reviewDecision: 'pending',
        modelUsed: response.modelUsed || 'gemini-helium',
      });
    } catch (err) {
      return addConsistencyCheck(ownerId, projectId, {
        characterId: character.id,
        sceneId: sceneId || '',
        appearanceVersionId: appearanceVersionId || '',
        generatedImageUrl,
        referenceImageUrls: referenceImageUrls.slice(0, 3),
        overallStatus: 'error',
        similarityAssessment:
          err instanceof Error
            ? `Visual review could not complete: ${err.message}`
            : 'Visual review request failed.',
        visualFlags: [],
        providerLimitations: IMAGE_REVIEW_LIMITATION_NOTE,
        reviewDecision: 'pending',
        modelUsed: 'gemini-helium',
      });
    }
  },

  async submitReviewDecision(params: {
    ownerId: string;
    projectId: string;
    check: ConsistencyCheckDoc;
    decision: 'approved' | 'rejected';
    notes?: string;
    scene?: SceneDoc;
  }): Promise<void> {
    await updateConsistencyCheckDecision(
      params.projectId,
      params.check.id,
      params.decision,
      params.notes
    );
    if (params.scene) {
      const nextSceneStatus: SceneConsistencyStatus =
        params.decision === 'approved' ? 'approved' : 'rejected';
      await saveScene(params.ownerId, params.projectId, {
        ...params.scene,
        consistencyStatus: nextSceneStatus,
      });
    }
  },
};
