const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "..", "..");
const desktopMateRoot = path.resolve(__dirname, "..");

const paths = {
  allDialogues: path.join(desktopMateRoot, "src", "data", "all_dialogues.json"),
  dbDialogues: path.join(projectRoot, "dialogues_ver2_package", "add_dialogue.json"),
  dbEventConditions: path.join(projectRoot, "dialogues_ver2_package", "add_dialogue_event_condition.json"),
  dbScoreConditions: path.join(projectRoot, "dialogues_ver2_package", "add_dialogue_score_condition.json"),
};

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function byCode(entries, label) {
  const map = new Map();
  const duplicates = [];

  for (const entry of entries) {
    if (!entry.dialogue_code) continue;
    if (map.has(entry.dialogue_code)) duplicates.push(entry.dialogue_code);
    map.set(entry.dialogue_code, entry);
  }

  return { label, map, duplicates };
}

function asSortedList(values) {
  return [...values].sort((a, b) => a.localeCompare(b));
}

function setDiff(left, right) {
  return asSortedList([...left].filter((value) => !right.has(value)));
}

function eventKey(condition) {
  return `${condition.dialogue_code}\t${condition.event_code}`;
}

function allDialogueEventKeys(dialogues) {
  return new Set(
    dialogues.flatMap((dialogue) =>
      (dialogue.conditions?.events ?? []).map((condition) =>
        eventKey({
          dialogue_code: dialogue.dialogue_code,
          event_code: condition.event_code,
        }),
      ),
    ),
  );
}

function dbEventKeys(conditions) {
  return new Set(conditions.map(eventKey));
}

function scoreKey(condition) {
  return [
    condition.dialogue_code,
    condition.score_code,
    Number(condition.min_score),
    Number(condition.max_score),
  ].join("\t");
}

function allDialogueScoreKeys(dialogues) {
  return new Set(
    dialogues.flatMap((dialogue) =>
      (dialogue.conditions?.scores ?? []).map((condition) =>
        scoreKey({
          dialogue_code: dialogue.dialogue_code,
          score_code: condition.score_code,
          min_score: condition.min_score,
          max_score: condition.max_score,
        }),
      ),
    ),
  );
}

function dbScoreKeys(conditions) {
  return new Set(conditions.map(scoreKey));
}

function countByEvent(eventKeys) {
  const counts = new Map();
  for (const key of eventKeys) {
    const [, eventCode] = key.split("\t");
    counts.set(eventCode, (counts.get(eventCode) ?? 0) + 1);
  }
  return counts;
}

function compareEventCounts(allEventKeys, dbEventConditionKeys) {
  const allCounts = countByEvent(allEventKeys);
  const dbCounts = countByEvent(dbEventConditionKeys);
  const eventCodes = asSortedList(new Set([...allCounts.keys(), ...dbCounts.keys()]));

  return eventCodes
    .map((eventCode) => ({
      eventCode,
      allDialogues: allCounts.get(eventCode) ?? 0,
      dbConditions: dbCounts.get(eventCode) ?? 0,
    }))
    .filter((row) => row.allDialogues !== row.dbConditions);
}

function summarizeList(label, values, limit = 20) {
  if (values.length === 0) return [`${label}: 0`];

  const lines = [`${label}: ${values.length}`];
  for (const value of values.slice(0, limit)) {
    lines.push(`  - ${value}`);
  }
  if (values.length > limit) lines.push(`  ... ${values.length - limit} more`);
  return lines;
}

function main() {
  const allDialogues = readJson(paths.allDialogues);
  const dbDialogues = readJson(paths.dbDialogues);
  const dbEventConditions = readJson(paths.dbEventConditions);
  const dbScoreConditions = readJson(paths.dbScoreConditions);

  const allByCode = byCode(allDialogues, "all_dialogues.json");
  const dbByCode = byCode(dbDialogues, "add_dialogue.json");
  const allCodes = new Set(allByCode.map.keys());
  const dbCodes = new Set(dbByCode.map.keys());

  const missingFromDb = setDiff(allCodes, dbCodes);
  const missingFromAll = setDiff(dbCodes, allCodes);
  const textMismatches = asSortedList(allCodes)
    .filter((code) => dbByCode.map.has(code))
    .filter((code) => allByCode.map.get(code).dialogue_text !== dbByCode.map.get(code).dialogue_text)
    .map((code) => ({
      dialogueCode: code,
      allText: allByCode.map.get(code).dialogue_text,
      dbText: dbByCode.map.get(code).dialogue_text,
    }));

  const allEventKeys = allDialogueEventKeys(allDialogues);
  const dbConditionEventKeys = dbEventKeys(dbEventConditions);
  const eventsMissingFromDb = setDiff(allEventKeys, dbConditionEventKeys);
  const eventsMissingFromAll = setDiff(dbConditionEventKeys, allEventKeys);

  const allScoreKeys = allDialogueScoreKeys(allDialogues);
  const dbConditionScoreKeys = dbScoreKeys(dbScoreConditions);
  const scoresMissingFromDb = setDiff(allScoreKeys, dbConditionScoreKeys);
  const scoresMissingFromAll = setDiff(dbConditionScoreKeys, allScoreKeys);
  const eventCountMismatches = compareEventCounts(allEventKeys, dbConditionEventKeys);

  const failures = [
    allByCode.duplicates.length,
    dbByCode.duplicates.length,
    missingFromDb.length,
    missingFromAll.length,
    textMismatches.length,
    eventsMissingFromDb.length,
    eventsMissingFromAll.length,
    scoresMissingFromDb.length,
    scoresMissingFromAll.length,
    eventCountMismatches.length,
  ].some(Boolean);

  const output = [
    "Dialogue JSON verification",
    "",
    `all_dialogues.json dialogues: ${allDialogues.length}`,
    `add_dialogue.json dialogues: ${dbDialogues.length}`,
    `add_dialogue_event_condition.json rows: ${dbEventConditions.length}`,
    `add_dialogue_score_condition.json rows: ${dbScoreConditions.length}`,
    "",
    ...summarizeList("duplicate dialogue_code in all_dialogues.json", allByCode.duplicates),
    ...summarizeList("duplicate dialogue_code in add_dialogue.json", dbByCode.duplicates),
    ...summarizeList("dialogues in all_dialogues.json but not add_dialogue.json", missingFromDb),
    ...summarizeList("dialogues in add_dialogue.json but not all_dialogues.json", missingFromAll),
    ...summarizeList(
      "dialogue_text mismatches",
      textMismatches.map((row) => row.dialogueCode),
    ),
    ...summarizeList("event condition links in all_dialogues.json but not DB JSON", eventsMissingFromDb),
    ...summarizeList("event condition links in DB JSON but not all_dialogues.json", eventsMissingFromAll),
    ...summarizeList("score condition links in all_dialogues.json but not DB JSON", scoresMissingFromDb),
    ...summarizeList("score condition links in DB JSON but not all_dialogues.json", scoresMissingFromAll),
    ...summarizeList(
      "event_code candidate count mismatches",
      eventCountMismatches.map((row) => `${row.eventCode}: all=${row.allDialogues}, db=${row.dbConditions}`),
    ),
    "",
    failures ? "Result: FAIL" : "Result: PASS",
  ];

  console.log(output.join("\n"));

  if (textMismatches.length > 0) {
    console.log("\nText mismatch details:");
    for (const row of textMismatches.slice(0, 10)) {
      console.log(`- ${row.dialogueCode}`);
      console.log(`  all_dialogues: ${row.allText}`);
      console.log(`  add_dialogue:   ${row.dbText}`);
    }
    if (textMismatches.length > 10) {
      console.log(`  ... ${textMismatches.length - 10} more`);
    }
  }

  process.exitCode = failures ? 1 : 0;
}

main();
