import { addCharacterVersion, saveCharacter, saveScene } from '../../lib/db';
import type {
  CharacterDoc,
  CharacterReferenceDoc,
  CharacterVersionDoc,
  SceneCharacterBinding,
  SceneDoc,
} from '../../types';
import { CharacterIdentityService } from './CharacterIdentityService';
import { CharacterReferenceService } from './CharacterReferenceService';
import { CharacterValidationService } from './CharacterValidationService';

export const CharacterVersionService = {
  getVersionsForCharacter(
    versions: CharacterVersionDoc[],
    characterId: string
  ): CharacterVersionDoc[] {
    return versions
      .filter((v) => v.characterId === characterId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  },

  getNextVersionNumber(versions: CharacterVersionDoc[], characterId: string): number {
    const existing = versions.filter((v) => v.characterId === characterId);
    if (existing.length === 0) return 1;
    return Math.max(...existing.map((v) => v.versionNumber)) + 1;
  },

  async recordIdentityVersion(
    ownerId: string,
    projectId: string,
    character: CharacterDoc,
    existingVersions: CharacterVersionDoc[],
    refs: CharacterReferenceDoc[],
    options: {
      label: string;
      changeType: 'initial' | 'identity_edit' | 'reference_update';
      notes?: string;
    }
  ): Promise<CharacterVersionDoc> {
    const versionNumber = CharacterVersionService.getNextVersionNumber(existingVersions, character.id);
    const snapshot = CharacterIdentityService.extractIdentitySnapshot(character);
    const refUrls = CharacterReferenceService.getReferencesForCharacter(refs, character.id)
      .map((r) => r.imageUrl)
      .slice(0, 10);

    const created = await addCharacterVersion(ownerId, projectId, {
      characterId: character.id,
      versionNumber,
      label: options.label,
      changeType: options.changeType,
      clothing: character.clothing || character.defaultClothing || '',
      hairstyle: character.hairstyle || '',
      facialExpression: '',
      bodyPose: '',
      accessories: '',
      makeup: '',
      identitySnapshot: snapshot,
      referenceUrls: refUrls,
      notes: options.notes || '',
    });

    await saveCharacter(ownerId, projectId, {
      ...character,
      currentVersionNumber: versionNumber,
      activeAppearanceVersionId: character.activeAppearanceVersionId || created.id,
    });

    return created;
  },

  async createAppearanceVersion(
    ownerId: string,
    projectId: string,
    character: CharacterDoc,
    existingVersions: CharacterVersionDoc[],
    refs: CharacterReferenceDoc[],
    input: {
      label: string;
      clothing?: string;
      hairstyle?: string;
      facialExpression?: string;
      bodyPose?: string;
      accessories?: string;
      makeup?: string;
      notes?: string;
      setAsActive?: boolean;
    }
  ): Promise<CharacterVersionDoc> {
    // Strictly preserve locked identity snapshot; controlled appearance changes never mutate face/body DNA.
    const sanitized = CharacterValidationService.sanitizeAppearanceOverride(input);
    const snapshot = CharacterIdentityService.extractIdentitySnapshot(character);
    const versionNumber = CharacterVersionService.getNextVersionNumber(existingVersions, character.id);
    const refUrls = CharacterReferenceService.getReferencesForCharacter(refs, character.id)
      .map((r) => r.imageUrl)
      .slice(0, 10);

    const created = await addCharacterVersion(ownerId, projectId, {
      characterId: character.id,
      versionNumber,
      label: input.label.trim() || `Appearance v${versionNumber}`,
      changeType: 'appearance_override',
      ...sanitized,
      identitySnapshot: snapshot,
      referenceUrls: refUrls,
      notes: input.notes || 'Controlled appearance variant; facial identity preserved unchanged.',
    });

    await saveCharacter(ownerId, projectId, {
      ...character,
      currentVersionNumber: versionNumber,
      activeAppearanceVersionId: input.setAsActive ? created.id : character.activeAppearanceVersionId,
    });

    return created;
  },

  async restoreVersion(
    ownerId: string,
    projectId: string,
    character: CharacterDoc,
    targetVersion: CharacterVersionDoc,
    existingVersions: CharacterVersionDoc[],
    refs: CharacterReferenceDoc[]
  ): Promise<{ character: CharacterDoc; version: CharacterVersionDoc }> {
    const snap = targetVersion.identitySnapshot;
    const versionNumber = CharacterVersionService.getNextVersionNumber(existingVersions, character.id);

    const updatedChar = await saveCharacter(ownerId, projectId, {
      ...character,
      name: snap.name || character.name,
      ageDescription: snap.ageDescription ?? character.ageDescription,
      genderPresentation: snap.genderPresentation ?? character.genderPresentation,
      faceShape: snap.faceShape ?? character.faceShape,
      skinTone: snap.skinTone ?? character.skinTone,
      eyeShapeAndColor: snap.eyeShapeAndColor ?? character.eyeShapeAndColor,
      noseStructure: snap.noseStructure ?? character.noseStructure,
      hairstyle: targetVersion.hairstyle || snap.hairstyle || character.hairstyle,
      hairColor: snap.hairColor ?? character.hairColor,
      facialHair: snap.facialHair ?? character.facialHair,
      bodyStructure: snap.bodyStructure ?? character.bodyStructure,
      heightDescription: snap.heightDescription ?? character.heightDescription,
      distinctiveFeatures: snap.distinctiveFeatures ?? character.distinctiveFeatures,
      defaultClothing: snap.defaultClothing ?? character.defaultClothing,
      clothing: targetVersion.clothing || snap.defaultClothing || character.clothing,
      physicalAppearance: snap.physicalAppearance ?? character.physicalAppearance,
      personality: snap.personality ?? character.personality,
      currentVersionNumber: versionNumber,
      activeAppearanceVersionId: targetVersion.id,
    });

    const refUrls = CharacterReferenceService.getReferencesForCharacter(refs, character.id)
      .map((r) => r.imageUrl)
      .slice(0, 10);

    const restoredVersion = await addCharacterVersion(ownerId, projectId, {
      characterId: character.id,
      versionNumber,
      label: `Restored from v${targetVersion.versionNumber}`,
      changeType: 'restored',
      clothing: targetVersion.clothing || snap.defaultClothing || '',
      hairstyle: targetVersion.hairstyle || snap.hairstyle || '',
      facialExpression: targetVersion.facialExpression || '',
      bodyPose: targetVersion.bodyPose || '',
      accessories: targetVersion.accessories || '',
      makeup: targetVersion.makeup || '',
      identitySnapshot: CharacterIdentityService.extractIdentitySnapshot(updatedChar),
      referenceUrls: refUrls,
      notes: `Non-destructive restore of "${targetVersion.label}" (v${targetVersion.versionNumber}).`,
    });

    return { character: updatedChar, version: restoredVersion };
  },

  async applyCharacterToScenes(
    ownerId: string,
    projectId: string,
    character: CharacterDoc,
    targetScenes: SceneDoc[],
    refs: CharacterReferenceDoc[],
    options: {
      appearanceVersion?: CharacterVersionDoc | null;
      pose?: string;
      expression?: string;
      appearanceInstructions?: string;
    } = {}
  ): Promise<number> {
    let updatedCount = 0;
    const selectedRefs = CharacterReferenceService.selectOptimalReferences(refs, character, {
      appearanceVersionId: options.appearanceVersion?.id,
      maxCount: 3,
    });

    const binding: SceneCharacterBinding = {
      characterId: character.id,
      permanentId: character.permanentId || character.id,
      characterName: character.name,
      appearanceVersionId: options.appearanceVersion?.id || character.activeAppearanceVersionId || '',
      clothingVersion:
        options.appearanceVersion?.label ||
        (character.clothing || character.defaultClothing ? 'Default Wardrobe' : ''),
      appearanceInstructions:
        options.appearanceInstructions ||
        [
          options.appearanceVersion?.clothing || character.clothing || character.defaultClothing || '',
          options.appearanceVersion?.hairstyle ? `Hairstyle: ${options.appearanceVersion.hairstyle}` : '',
          options.appearanceVersion?.accessories ? `Accessories: ${options.appearanceVersion.accessories}` : '',
          options.appearanceVersion?.makeup ? `Makeup: ${options.appearanceVersion.makeup}` : '',
        ]
          .filter(Boolean)
          .join(' | '),
      pose: options.pose || options.appearanceVersion?.bodyPose || '',
      expression: options.expression || options.appearanceVersion?.facialExpression || '',
      referenceImageUrls: selectedRefs,
    };

    for (const scene of targetScenes) {
      const existingNames = new Set(scene.charactersPresent || []);
      existingNames.add(character.name);
      const existingBindings = (scene.characterBindings || []).filter(
        (b) => b.characterId !== character.id
      );

      await saveScene(ownerId, projectId, {
        ...scene,
        charactersPresent: Array.from(existingNames),
        characterBindings: [...existingBindings, binding],
      });
      updatedCount++;
    }

    return updatedCount;
  },
};
