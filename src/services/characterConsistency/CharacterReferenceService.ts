import {
  addCharacterRef,
  deleteCharacterRef,
  updateCharacterRef,
} from '../../lib/db';
import type { CharacterDoc, CharacterReferenceDoc, ReferenceCategory } from '../../types';
import { CharacterValidationService } from './CharacterValidationService';

export const CharacterReferenceService = {
  getReferencesForCharacter(
    refs: CharacterReferenceDoc[],
    characterId: string
  ): CharacterReferenceDoc[] {
    return refs.filter((r) => r.characterId === characterId);
  },

  getApprovedReferences(
    refs: CharacterReferenceDoc[],
    characterId: string
  ): CharacterReferenceDoc[] {
    return refs.filter((r) => r.characterId === characterId && r.approved);
  },

  selectOptimalReferences(
    allRefs: CharacterReferenceDoc[],
    character: CharacterDoc,
    context: {
      cameraAngle?: string;
      appearanceVersionId?: string;
      maxCount?: number;
    } = {}
  ): string[] {
    const maxCount = Math.max(1, Math.min(3, context.maxCount ?? 3));
    const charRefs = allRefs.filter((r) => r.characterId === character.id);
    const approved = charRefs.filter((r) => r.approved);
    const pool = approved.length > 0 ? approved : charRefs;

    const angle = (context.cameraAngle || '').toLowerCase();
    const preferredOrder: ReferenceCategory[] = angle.includes('full') || angle.includes('wide')
      ? ['full_body', 'front_portrait', 'three_quarter', 'clothing', 'side_profile', 'expression']
      : angle.includes('profile') || angle.includes('side')
      ? ['side_profile', 'three_quarter', 'front_portrait', 'clothing', 'full_body', 'expression']
      : ['front_portrait', 'three_quarter', 'clothing', 'expression', 'side_profile', 'full_body'];

    const picked: string[] = [];

    // 1. Version-specific clothing reference if available
    if (context.appearanceVersionId) {
      const versionRef = pool.find(
        (r) => r.category === 'clothing' && r.appearanceVersionId === context.appearanceVersionId
      );
      if (versionRef && !picked.includes(versionRef.imageUrl)) {
        picked.push(versionRef.imageUrl);
      }
    }

    // 2. Primary approved portrait if available
    const primary = pool.find((r) => r.isPrimary);
    if (primary && !picked.includes(primary.imageUrl)) {
      picked.push(primary.imageUrl);
    }

    // 3. Fill remaining slots according to camera angle priority
    for (const cat of preferredOrder) {
      if (picked.length >= maxCount) break;
      const match = pool.find((r) => r.category === cat && !picked.includes(r.imageUrl));
      if (match) picked.push(match.imageUrl);
    }

    // 4. Fallback to legacy single portrait URL on the character document
    if (picked.length === 0 && character.referenceImageUrl) {
      picked.push(character.referenceImageUrl);
    }

    return picked.slice(0, maxCount);
  },

  async addReference(
    ownerId: string,
    projectId: string,
    data: {
      characterId: string;
      category: ReferenceCategory;
      label: string;
      imageUrl: string;
      mimeType: string;
      approved?: boolean;
      isPrimary?: boolean;
      appearanceVersionId?: string;
      notes?: string;
      source: 'ai-generated' | 'uploaded';
    }
  ): Promise<CharacterReferenceDoc> {
    return addCharacterRef(ownerId, projectId, {
      characterId: data.characterId,
      category: data.category,
      label: data.label,
      imageUrl: data.imageUrl,
      mimeType: data.mimeType,
      approved: Boolean(data.approved ?? false),
      isPrimary: Boolean(data.isPrimary ?? false),
      appearanceVersionId: data.appearanceVersionId,
      notes: data.notes,
      source: data.source,
    });
  },

  async setApproval(
    projectId: string,
    refId: string,
    approved: boolean
  ): Promise<void> {
    await updateCharacterRef(projectId, refId, { approved });
  },

  async setPrimary(
    projectId: string,
    allCharRefs: CharacterReferenceDoc[],
    targetRefId: string
  ): Promise<void> {
    for (const ref of allCharRefs) {
      if (ref.id === targetRefId) {
        await updateCharacterRef(projectId, ref.id, { isPrimary: true, approved: true });
      } else if (ref.isPrimary) {
        await updateCharacterRef(projectId, ref.id, { isPrimary: false });
      }
    }
  },

  async replaceUnapprovedReference(
    projectId: string,
    existingRef: CharacterReferenceDoc,
    patch: { imageUrl: string; mimeType: string; label?: string; notes?: string }
  ): Promise<void> {
    CharacterValidationService.assertReferenceCanReplace(existingRef);
    await updateCharacterRef(projectId, existingRef.id, patch);
  },

  async deleteReference(projectId: string, refId: string): Promise<void> {
    await deleteCharacterRef(projectId, refId);
  },
};
