import rawCharacterCatalog from "./characterCatalog.json";

export type CharacterCatalogEntry = {
  characterCode: string;
  displayName: string;
  enabled: boolean;
  previewFrame?: string;
  requiredFrame?: string;
};

export const defaultCharacterCode = "bocchi_gotoh";

export const characterCatalog = rawCharacterCatalog as CharacterCatalogEntry[];

export function normalizeCharacterCode(characterCode: string | undefined | null) {
  if (!characterCode) return defaultCharacterCode;
  if (characterCode === "bocchi_the_rock") return "bocchi_gotoh";
  if (characterCode === "zundamon_demo") return "zundamon";
  return characterCode;
}

export function getCharacterCatalogEntry(characterCode: string | undefined | null) {
  const normalizedCode = normalizeCharacterCode(characterCode);
  return characterCatalog.find((entry) => entry.characterCode === normalizedCode);
}
