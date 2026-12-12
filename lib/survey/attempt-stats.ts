import {
  getAttemptStatus,
  type SurveyAttemptRecord,
} from "./attempts";

export type DropOffEntry = {
  /** Question id, or null when the participant left before reaching any question. */
  questionId: string | null;
  count: number;
};

export type AbandonmentStats = {
  started: number;
  completed: number;
  abandoned: number;
  inProgress: number;
  /** completed / (completed + abandoned); null until at least one attempt is finished. */
  completionRate: number | null;
  /** abandoned / (completed + abandoned). */
  abandonmentRate: number | null;
  dropOff: DropOffEntry[];
  mobile: number;
  desktop: number;
  unknownDevice: number;
};

export function computeAbandonmentStats(
  attempts: SurveyAttemptRecord[],
  options: {
    pilot: boolean;
    now?: number;
    /** Survey question ids in order, used to sort drop-off entries. */
    questionOrder?: string[];
    /**
     * When true (default for pilot), only count attempts that used a personalized
     * pilot invite — so admin/self-tests via the open public link are excluded.
     */
    invitedOnly?: boolean;
  },
): AbandonmentStats {
  const now = options.now ?? Date.now();
  const invitedOnly = options.invitedOnly ?? options.pilot;
  const scoped = attempts.filter((attempt) => {
    if (attempt.staffTest) {
      return false;
    }
    if (attempt.pilot !== options.pilot) {
      return false;
    }
    if (invitedOnly && !attempt.pilotInviteId) {
      return false;
    }
    return true;
  });

  let completed = 0;
  let abandoned = 0;
  let inProgress = 0;
  let mobile = 0;
  let desktop = 0;
  let unknownDevice = 0;
  const dropOffCounts = new Map<string | null, number>();

  for (const attempt of scoped) {
    if (attempt.device === "mobile") {
      mobile += 1;
    } else if (attempt.device === "desktop") {
      desktop += 1;
    } else {
      unknownDevice += 1;
    }
    const status = getAttemptStatus(attempt, now);
    if (status === "completed") {
      completed += 1;
    } else if (status === "abandoned") {
      abandoned += 1;
      const key = attempt.lastQuestionId ?? null;
      dropOffCounts.set(key, (dropOffCounts.get(key) ?? 0) + 1);
    } else {
      inProgress += 1;
    }
  }

  const finished = completed + abandoned;
  const order = options.questionOrder ?? [];
  const dropOff = [...dropOffCounts.entries()]
    .map(([questionId, count]) => ({ questionId, count }))
    .sort((a, b) => {
      if (a.questionId === null) return -1;
      if (b.questionId === null) return 1;
      const ai = order.indexOf(a.questionId);
      const bi = order.indexOf(b.questionId);
      if (ai === -1 || bi === -1) {
        return b.count - a.count;
      }
      return ai - bi;
    });

  return {
    started: scoped.length,
    completed,
    abandoned,
    inProgress,
    completionRate: finished === 0 ? null : completed / finished,
    abandonmentRate: finished === 0 ? null : abandoned / finished,
    dropOff,
    mobile,
    desktop,
    unknownDevice,
  };
}
