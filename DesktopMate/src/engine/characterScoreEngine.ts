export type CharacterScores = Record<string, number>;

export type ScoreType = {
  score_code: string;
  score_name?: string;
  min_value: number;
  max_value: number;
  default_value?: number;
};

export type ScoreUpdateEntry = {
  score_code: string;
  value: number;
};

export type ScoreUpdateCondition = {
  update_code: string;
  event_code: string | null;
  state_code: string | null;
  state_time: number | null;
  score_updates: ScoreUpdateEntry[];
  condition_description?: string;
};

export type ApplyEventScoreUpdatesOptions = {
  eventCode: string;
  currentScores: CharacterScores;
  scoreTypes: ScoreType[];
  scoreUpdateConditions: ScoreUpdateCondition[];
};

export type ApplyStateScoreUpdatesOptions = {
  stateCode: string;
  currentScores: CharacterScores;
  scoreTypes: ScoreType[];
  scoreUpdateConditions: ScoreUpdateCondition[];
};

const characterScoresStorageKey = "desktopMate.characterScores.v1";
const defaultInitialScores: Record<string, number> = {
  affection: 50,
  focus: 50,
};

function clampScore(value: number, scoreType: ScoreType) {
  return Math.min(scoreType.max_value, Math.max(scoreType.min_value, value));
}

function getInitialScore(scoreType: ScoreType) {
  const defaultValue =
    typeof scoreType.default_value === "number" ? scoreType.default_value : defaultInitialScores[scoreType.score_code] ?? 0;
  return clampScore(defaultValue, scoreType);
}

function readStoredCharacterScores(): Record<string, CharacterScores> {
  try {
    const saved = localStorage.getItem(characterScoresStorageKey);
    if (!saved) return {};

    const parsed = JSON.parse(saved);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, CharacterScores>;
  } catch {
    return {};
  }
}

function writeStoredCharacterScores(scoresByCharacter: Record<string, CharacterScores>) {
  try {
    localStorage.setItem(characterScoresStorageKey, JSON.stringify(scoresByCharacter));
  } catch {
    // Score persistence is best-effort; runtime state can still use sanitized scores.
  }
}

export function createInitialScores(scoreTypes: ScoreType[]): CharacterScores {
  return scoreTypes.reduce<CharacterScores>((scores, scoreType) => {
    if (!scoreType.score_code) return scores;
    scores[scoreType.score_code] = getInitialScore(scoreType);
    return scores;
  }, {});
}

export function sanitizeScores(savedScores: unknown, scoreTypes: ScoreType[]): CharacterScores {
  const saved = savedScores && typeof savedScores === "object" && !Array.isArray(savedScores) ? savedScores : {};
  const savedRecord = saved as Record<string, unknown>;

  return scoreTypes.reduce<CharacterScores>((scores, scoreType) => {
    if (!scoreType.score_code) return scores;

    const savedValue = savedRecord[scoreType.score_code];
    const nextValue = typeof savedValue === "number" && Number.isFinite(savedValue) ? savedValue : getInitialScore(scoreType);
    scores[scoreType.score_code] = clampScore(nextValue, scoreType);
    return scores;
  }, {});
}

export function loadCharacterScores(characterCode: string, scoreTypes: ScoreType[]): CharacterScores {
  const scoresByCharacter = readStoredCharacterScores();
  const sanitizedScores = sanitizeScores(scoresByCharacter[characterCode], scoreTypes);

  scoresByCharacter[characterCode] = sanitizedScores;
  writeStoredCharacterScores(scoresByCharacter);
  return sanitizedScores;
}

export function saveCharacterScores(characterCode: string, scores: CharacterScores) {
  const scoresByCharacter = readStoredCharacterScores();
  scoresByCharacter[characterCode] = { ...scores };
  writeStoredCharacterScores(scoresByCharacter);
}

function applyScoreUpdateConditions(
  currentScores: CharacterScores,
  scoreTypes: ScoreType[],
  matchingConditions: ScoreUpdateCondition[],
) {
  const scoreTypesByCode = new Map(scoreTypes.map((scoreType) => [scoreType.score_code, scoreType]));
  if (matchingConditions.length === 0) return currentScores;

  let changed = false;
  const nextScores = { ...currentScores };

  for (const condition of matchingConditions) {
    if (!Array.isArray(condition.score_updates)) continue;

    for (const update of condition.score_updates) {
      const scoreType = scoreTypesByCode.get(update.score_code);
      if (!scoreType || typeof update.value !== "number" || !Number.isFinite(update.value)) continue;

      const currentValue = typeof nextScores[update.score_code] === "number" ? nextScores[update.score_code] : getInitialScore(scoreType);
      const nextValue = clampScore(currentValue + update.value, scoreType);
      if (nextScores[update.score_code] !== nextValue) changed = true;
      nextScores[update.score_code] = nextValue;
    }
  }

  return changed ? nextScores : currentScores;
}

export function applyEventScoreUpdates({
  eventCode,
  currentScores,
  scoreTypes,
  scoreUpdateConditions,
}: ApplyEventScoreUpdatesOptions): CharacterScores {
  const matchingConditions = scoreUpdateConditions.filter(
    (condition) => condition.event_code === eventCode && condition.state_code === null,
  );

  return applyScoreUpdateConditions(currentScores, scoreTypes, matchingConditions);
}

export function applyStateScoreUpdates({
  stateCode,
  currentScores,
  scoreTypes,
  scoreUpdateConditions,
}: ApplyStateScoreUpdatesOptions): CharacterScores {
  const matchingConditions = scoreUpdateConditions.filter(
    (condition) => condition.event_code === null && condition.state_code === stateCode,
  );

  return applyScoreUpdateConditions(currentScores, scoreTypes, matchingConditions);
}
