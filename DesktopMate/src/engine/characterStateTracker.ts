export type StateType = {
  state_code: string;
  state_name?: string;
  update_time: number;
  description?: string;
};

export type TrackedCharacterState = {
  stateCode: string;
  startedAt: number;
  lastSeenAt: number;
  lastAppliedAt: number | null;
};

export type CharacterTrackedStates = Record<string, Record<string, TrackedCharacterState>>;

function isValidTimestamp(value: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function startOrRefreshState(
  states: CharacterTrackedStates,
  characterCode: string,
  stateCode: string,
  now = Date.now(),
): CharacterTrackedStates {
  if (!characterCode || !stateCode || !isValidTimestamp(now)) return states;

  const characterStates = states[characterCode] ?? {};
  const existingState = characterStates[stateCode];
  const nextState: TrackedCharacterState = existingState
    ? {
        ...existingState,
        lastSeenAt: now,
      }
    : {
        stateCode,
        startedAt: now,
        lastSeenAt: now,
        lastAppliedAt: null,
      };

  return {
    ...states,
    [characterCode]: {
      ...characterStates,
      [stateCode]: nextState,
    },
  };
}

export function stopState(states: CharacterTrackedStates, characterCode: string, stateCode: string): CharacterTrackedStates {
  const characterStates = states[characterCode];
  if (!characterStates?.[stateCode]) return states;

  const nextCharacterStates = { ...characterStates };
  delete nextCharacterStates[stateCode];

  if (Object.keys(nextCharacterStates).length === 0) {
    const nextStates = { ...states };
    delete nextStates[characterCode];
    return nextStates;
  }

  return {
    ...states,
    [characterCode]: nextCharacterStates,
  };
}

export function markStateApplied(
  states: CharacterTrackedStates,
  characterCode: string,
  stateCode: string,
  now = Date.now(),
): CharacterTrackedStates {
  if (!isValidTimestamp(now)) return states;

  const characterStates = states[characterCode];
  const state = characterStates?.[stateCode];
  if (!state) return states;

  return {
    ...states,
    [characterCode]: {
      ...characterStates,
      [stateCode]: {
        ...state,
        lastAppliedAt: now,
      },
    },
  };
}

export function getTrackedState(states: CharacterTrackedStates, characterCode: string, stateCode: string) {
  return states[characterCode]?.[stateCode];
}

export function getElapsedStateMs(state: TrackedCharacterState | undefined, now = Date.now()) {
  if (!state || !isValidTimestamp(state.startedAt) || !isValidTimestamp(now)) return 0;
  return Math.max(0, now - state.startedAt);
}

export function hasReachedStateThreshold(
  states: CharacterTrackedStates,
  characterCode: string,
  stateCode: string,
  stateTypes: StateType[],
  now = Date.now(),
) {
  const state = getTrackedState(states, characterCode, stateCode);
  if (!state) return false;

  const stateType = stateTypes.find((nextStateType) => nextStateType.state_code === stateCode);
  if (!stateType || typeof stateType.update_time !== "number" || !Number.isFinite(stateType.update_time)) return false;
  if (stateType.update_time <= 0) return false;

  return getElapsedStateMs(state, now) >= stateType.update_time * 1000;
}
