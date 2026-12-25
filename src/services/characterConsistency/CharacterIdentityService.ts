import type {
  CharacterDoc,
  CharacterIdentitySnapshot,
  CharacterVersionDoc,
  ReferenceCategory,
} from '../../types';
import { REFERENCE_CATEGORY_META } from './CharacterValidationService';

export interface AppearanceOverrideInput {
  clothing?: string;
  hairstyle?: string;
  facialExpression?: string;
  bodyPose?: string;
  accessories?: string;
  makeup?: string;
}

export const CharacterIdentityService = {
  generatePermanentId(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const chunk = () => {
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        const arr = new Uint8Array(4);
        crypto.getRandomValues(arr);
        return Array.from(arr, (b) => chars[b % chars.length]).join('');
      }
      return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    };
    return `CHAR-${chunk()}-${chunk()}`;
  },

  extractIdentitySnapshot(char: Partial<CharacterDoc>): CharacterIdentitySnapshot {
    return {
      permanentId: char.permanentId || undefined,
      name: (char.name || 'Unnamed Character').trim(),
      ageDescription: char.ageDescription?.trim() || undefined,
      genderPresentation: char.genderPresentation?.trim() || undefined,
      faceShape: char.faceShape?.trim() || undefined,
      skinTone: char.skinTone?.trim() || undefined,
      eyeShapeAndColor: char.eyeShapeAndColor?.trim() || undefined,
      noseStructure: char.noseStructure?.trim() || undefined,
      hairstyle: char.hairstyle?.trim() || undefined,
      hairColor: char.hairColor?.trim() || undefined,
      facialHair: char.facialHair?.trim() || undefined,
      bodyStructure: char.bodyStructure?.trim() || undefined,
      heightDescription: char.heightDescription?.trim() || undefined,
      distinctiveFeatures: char.distinctiveFeatures?.trim() || undefined,
      defaultClothing: (char.defaultClothing || char.clothing || '').trim() || undefined,
      physicalAppearance: char.physicalAppearance?.trim() || undefined,
      personality: char.personality?.trim() || undefined,
    };
  },

  composePhysicalAppearance(char: Partial<CharacterDoc>): string {
    const parts = [
      char.ageDescription,
      char.genderPresentation,
      char.faceShape ? `${char.faceShape} face` : '',
      char.skinTone ? `${char.skinTone} skin tone` : '',
      char.eyeShapeAndColor ? `eyes: ${char.eyeShapeAndColor}` : '',
      char.noseStructure ? `nose: ${char.noseStructure}` : '',
      char.hairstyle || char.hairColor
        ? `hair: ${[char.hairColor, char.hairstyle].filter(Boolean).join(' ')}`
        : '',
      char.facialHair ? `facial hair: ${char.facialHair}` : '',
      char.bodyStructure ? `${char.bodyStructure} build` : '',
      char.heightDescription ? `height: ${char.heightDescription}` : '',
      char.distinctiveFeatures ? `distinctive features: ${char.distinctiveFeatures}` : '',
    ].filter(Boolean);

    if (parts.length > 0) return parts.join(', ');
    return (char.physicalAppearance || '').trim();
  },

  buildIdentityDnaPrompt(
    char: CharacterDoc,
    appearanceVersion?: CharacterVersionDoc | null,
    sceneOverrides?: AppearanceOverrideInput
  ): string {
    const lockedTraits = [
      `Character ID: ${char.permanentId || char.id}`,
      `Name: ${char.name}`,
      char.ageDescription ? `Age: ${char.ageDescription}` : '',
      char.genderPresentation ? `Gender presentation: ${char.genderPresentation}` : '',
      char.faceShape ? `Face shape: ${char.faceShape}` : '',
      char.skinTone ? `Skin tone: ${char.skinTone}` : '',
      char.eyeShapeAndColor ? `Eyes: ${char.eyeShapeAndColor}` : '',
      char.noseStructure ? `Nose: ${char.noseStructure}` : '',
      char.hairColor ? `Hair colour: ${char.hairColor}` : '',
      char.facialHair ? `Facial hair: ${char.facialHair}` : '',
      char.bodyStructure ? `Body structure: ${char.bodyStructure}` : '',
      char.heightDescription ? `Height: ${char.heightDescription}` : '',
      char.distinctiveFeatures ? `Distinctive features: ${char.distinctiveFeatures}` : '',
      char.physicalAppearance ? `Core appearance: ${char.physicalAppearance}` : '',
    ].filter(Boolean);

    const activeClothing =
      sceneOverrides?.clothing ||
      appearanceVersion?.clothing ||
      char.clothing ||
      char.defaultClothing ||
      '';
    const activeHairstyle =
      sceneOverrides?.hairstyle || appearanceVersion?.hairstyle || char.hairstyle || '';
    const activeExpression =
      sceneOverrides?.facialExpression || appearanceVersion?.facialExpression || '';
    const activePose = sceneOverrides?.bodyPose || appearanceVersion?.bodyPose || '';
    const activeAccessories = sceneOverrides?.accessories || appearanceVersion?.accessories || '';
    const activeMakeup = sceneOverrides?.makeup || appearanceVersion?.makeup || '';

    const controlledTraits = [
      activeClothing ? `Wardrobe: ${activeClothing}` : '',
      activeHairstyle ? `Hairstyle: ${activeHairstyle}` : '',
      activeExpression ? `Expression: ${activeExpression}` : '',
      activePose ? `Pose: ${activePose}` : '',
      activeAccessories ? `Accessories: ${activeAccessories}` : '',
      activeMakeup ? `Makeup: ${activeMakeup}` : '',
    ].filter(Boolean);

    return [
      `LOCKED IDENTITY PROFILE (do not redesign face, bone structure, skin tone, eye shape, nose, or body build): ${lockedTraits.join('; ')}.`,
      controlledTraits.length > 0
        ? `CONTROLLED APPEARANCE (must retain identical underlying facial identity): ${controlledTraits.join('; ')}.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
  },

  buildReferencePrompt(
    char: Partial<CharacterDoc>,
    projectStyle: string,
    category: ReferenceCategory,
    options?: {
      appearanceVersion?: CharacterVersionDoc | null;
      expressionNote?: string;
      clothingNote?: string;
      extraNotes?: string;
    }
  ): string {
    const meta = REFERENCE_CATEGORY_META[category];
    const physical = CharacterIdentityService.composePhysicalAppearance(char);
    const clothing =
      options?.clothingNote ||
      options?.appearanceVersion?.clothing ||
      char.clothing ||
      char.defaultClothing ||
      'neutral contemporary wardrobe';
    const hairstyle = options?.appearanceVersion?.hairstyle || char.hairstyle || '';
    const accessories = options?.appearanceVersion?.accessories || '';
    const makeup = options?.appearanceVersion?.makeup || '';

    return [
      `Cinematic character reference sheet photograph for ${char.name || 'character'} (${char.permanentId || 'ID pending'}).`,
      meta.promptDirective,
      physical ? `Permanent facial & body identity: ${physical}.` : '',
      hairstyle ? `Hairstyle: ${hairstyle}.` : '',
      `Wardrobe: ${clothing}.`,
      accessories ? `Accessories: ${accessories}.` : '',
      makeup ? `Makeup: ${makeup}.` : '',
      options?.expressionNote ? `Specific expression: ${options.expressionNote}.` : '',
      char.personality ? `Subtle demeanor: ${char.personality}.` : '',
      options?.extraNotes ? `Notes: ${options.extraNotes}.` : '',
      `Visual style: ${projectStyle}. Sharp photographic detail, exact identity lock, no text, no watermarks.`,
    ]
      .filter(Boolean)
      .join(' ');
  },
};
