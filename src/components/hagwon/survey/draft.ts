// Draft persistence for the 학원 survey (draft-store.ts). Own key namespace:
// the employee draft in src/lib/survey/storage.ts is never read or written
// from this path. The submitted response still goes through submitResponse()
// (write-once) so both paths share one response slot per browser session.

import { readDraft, removeDraft, writeDraft } from "@/lib/survey/draft-store";
import type { HagwonAnswers, PainItem } from "@/lib/hagwon/types";

export const HAGWON_DRAFT_KEY = "hagwon_draft_v0_2";

/**
 * In-progress answers. Q4 is kept as a 3-slot array (1위, 2위, 3위) with null
 * for slots not yet chosen, so each ranking screen can exclude the others.
 */
export type DraftAnswers = Omit<Partial<HagwonAnswers>, "q4"> & {
  q4?: (PainItem | null)[];
};

export interface HagwonDraft {
  answers: DraftAnswers;
  step: number;
}

export const loadHagwonDraft = () => readDraft<HagwonDraft>(HAGWON_DRAFT_KEY);
export const saveHagwonDraft = (draft: HagwonDraft) => writeDraft(HAGWON_DRAFT_KEY, draft);
export const clearHagwonDraft = () => removeDraft(HAGWON_DRAFT_KEY);
