import type { CharacterDoc, CharacterReferenceDoc, ReferenceCategory } from '../../types';

export const REFERENCE_CATEGORY_META: Record<
  ReferenceCategory,
  { label: string; shortLabel: string; aspectRatio: '3:4' | '1:1' | '16:9'; promptDirective: string }
> = {
  front_portrait: {
    label: 'Front-facing portrait',
    shortLabel: 'Front',
    aspectRatio: '3:4',
    promptDirective:
      'Direct front-facing head-and-shoulders studio portrait looking straight into the lens, neutral relaxed expression, even soft key lighting, neutral charcoal backdrop.',
  },
  side_profile: {
    label: 'Side profile',
    shortLabel: 'Profile',
    aspectRatio: '3:4',
    promptDirective:
      'Strict 90-degree side profile head-and-shoulders portrait showing nose bridge, jawline, ear structure, and hairline accurately, even studio lighting, neutral charcoal backdrop.',
  },
  three_quarter: {
    label: 'Three-quarter portrait',
    shortLabel: '3/4 View',
    aspectRatio: '3:4',
    promptDirective:
      'Three-quarter angle head-and-shoulders portrait rotated 35-45 degrees, natural cinematic studio key light, preserving exact eye shape, nose structure, and cheekbones.',
  },
  full_body: {
    label: 'Full-body reference',
    shortLabel: 'Full Body',
    aspectRatio: '3:4',
    promptDirective:
      'Head-to-toe full-body standing reference shot, relaxed neutral posture, front-three-quarter angle, clearly showing height proportions, body build, posture, and full wardrobe.',
  },
  expression: {
    label: 'Facial expression reference',
    shortLabel: 'Expression',
    aspectRatio: '1:1',
    promptDirective:
      'Close-up facial expression reference portrait preserving exact bone structure, skin tone, eye shape, and hairline while expressing the specified emotion naturally.',
  },
  clothing: {
    label: 'Clothing reference',
    shortLabel: 'Wardrobe',
    aspectRatio: '3:4',
    promptDirective:
      'Upper-to-full body wardrobe reference photograph highlighting outfit cut, fabric texture, colors, layering, and accessories while keeping the character face and build identical.',
  },
};

export const LOCKED_IDENTITY_FIELDS: Array<{ key: keyof CharacterDoc; label: string }> = [
  { key: 'ageDescription', label: 'Age description' },
  { key: 'genderPresentation', label: 'Gender presentation' },
  { key: 'faceShape', label: 'Face shape' },
  { key: 'skinTone', label: 'Skin tone' },
  { key: 'eyeShapeAndColor', label: 'Eye shape & colour' },
  { key: 'noseStructure', label: 'Nose structure' },
  { key: 'hairColor', label: 'Hair colour' },
  { key: 'facialHair', label: 'Facial hair' },
  { key: 'bodyStructure', label: 'Body structure' },
  { key: 'heightDescription', label: 'Height description' },
  { key: 'distinctiveFeatures', label: 'Distinctive facial features' },
];

export const IDENTITY_COMPLETENESS_FIELDS: Array<{ key: keyof CharacterDoc; label: string }> = [
  { key: 'name', label: 'Character name' },
  { key: 'ageDescription', label: 'Age' },
  { key: 'genderPresentation', label: 'Gender presentation' },
  { key: 'faceShape', label: 'Face shape' },
  { key: 'skinTone', label: 'Skin tone' },
  { key: 'eyeShapeAndColor', label: 'Eye shape & colour' },
  { key: 'noseStructure', label: 'Nose structure' },
  { key: 'hairstyle', label: 'Hairstyle' },
  { key: 'hairColor', label: 'Hair colour' },
  { key: 'facialHair', label: 'Facial hair' },
  { key: 'bodyStructure', label: 'Body structure' },
  { key: 'heightDescription', label: 'Height description' },
  { key: 'distinctiveFeatures', label: 'Distinctive features' },
  { key: 'defaultClothing', label: 'Default clothing' },
  { key: 'personality', label: 'Personality' },
];

export interface IdentityValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  filledCount: number;
  totalFields: number;
}

export const CharacterValidationService = {
  validateIdentityProfile(input: Partial<CharacterDoc>): IdentityValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!input.name || input.name.trim().length === 0) {
      errors.push('Character name is required.');
    }
    if ((input.name || '').length > 120) {
      errors.push('Character name must be 120 characters or fewer.');
    }
    if ((input.distinctiveFeatures || '').length > 600) {
      errors.push('Distinctive facial features must be 600 characters or fewer.');
    }
    if ((input.defaultClothing || input.clothing || '').length > 800) {
      errors.push('Clothing description must be 800 characters or fewer.');
    }

    const filledCount = IDENTITY_COMPLETENESS_FIELDS.filter(({ key }) => {
      const value =
        key === 'defaultClothing' ? input.defaultClothing || input.clothing : input[key];
      return typeof value === 'string' && value.trim().length > 0;
    }).length;

    if (!input.faceShape?.trim()) warnings.push('Add face shape to anchor facial structure.');
    if (!input.skinTone?.trim()) warnings.push('Add skin tone to catch tone drift in reviews.');
    if (!input.eyeShapeAndColor?.trim()) warnings.push('Add eye shape and colour for tighter consistency.');
    if (!input.hairstyle?.trim() && !input.hairColor?.trim()) {
      warnings.push('Add hairstyle or hair colour so scenes keep hair consistent.');
    }
    if (!input.bodyStructure?.trim()) warnings.push('Add body structure for full-body shots.');

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      filledCount,
      totalFields: IDENTITY_COMPLETENESS_FIELDS.length,
    };
  },

  detectLockedIdentityChanges(
    existing: Partial<CharacterDoc> | null | undefined,
    next: Partial<CharacterDoc>
  ): string[] {
    if (!existing || !existing.identityLocked) return [];
    const changed: string[] = [];
    for (const { key, label } of LOCKED_IDENTITY_FIELDS) {
      const prevVal = String(existing[key] ?? '').trim();
      const nextVal = String(next[key] ?? '').trim();
      if (prevVal !== nextVal) {
        changed.push(label);
      }
    }
    return changed;
  },

  assertReferenceCanReplace(existingRef: CharacterReferenceDoc): void {
    if (existingRef.approved) {
      throw new Error(
        `Approved reference "${existingRef.label}" is protected and cannot be overwritten automatically. Add a new reference image or explicitly unapprove it first.`
      );
    }
  },

  isValidReferenceCategory(cat: string): cat is ReferenceCategory {
    return cat in REFERENCE_CATEGORY_META;
  },

  sanitizeAppearanceOverride(override: {
    clothing?: string;
    hairstyle?: string;
    facialExpression?: string;
    bodyPose?: string;
    accessories?: string;
    makeup?: string;
  }) {
    return {
      clothing: (override.clothing || '').trim().slice(0, 800),
      hairstyle: (override.hairstyle || '').trim().slice(0, 200),
      facialExpression: (override.facialExpression || '').trim().slice(0, 200),
      bodyPose: (override.bodyPose || '').trim().slice(0, 200),
      accessories: (override.accessories || '').trim().slice(0, 400),
      makeup: (override.makeup || '').trim().slice(0, 400),
    };
  },
};
