export const CAMP_STORY_READ_IDS = Object.freeze(['S01', 'S11']);

export function getCampStoryState(save) {
  const completed = save.profile.completedMainQuests.includes('outer-edge-survey');
  const read = save.profile.campStoryRead ?? [];
  const firstDialogue = completed ? 'S11' : 'S01';
  return { completed, dialogueId: read.includes(firstDialogue) ? null : firstDialogue,
    briefingId: completed ? 'S12' : 'S01', archiveUnlocked: completed };
}

export function acknowledgeCampStory(save, dialogueId) {
  if (save.expedition) return { ok: false, reason: 'configuration_locked' };
  if (!CAMP_STORY_READ_IDS.includes(dialogueId)) return { ok: false, reason: 'unknown_dialogue' };
  const read = save.profile.campStoryRead ?? [];
  if (read.includes(dialogueId)) return { ok: true, duplicate: true, save: structuredClone(save) };
  if (getCampStoryState(save).dialogueId !== dialogueId) return { ok: false, reason: 'dialogue_unavailable' };
  const next = structuredClone(save);
  next.profile.campStoryRead = [...read, dialogueId];
  return { ok: true, save: next };
}
