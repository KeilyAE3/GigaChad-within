-- ============================================================
-- selectViews.sql
-- dialogues_ver2 조회용 View 및 SELECT 예시
-- ============================================================

USE dialogues_ver2;

CREATE OR REPLACE VIEW v_character_profiles AS
SELECT character_id, character_code, character_name, original_name, role, concept, profile_json, created_at, updated_at
FROM character_profile;

CREATE OR REPLACE VIEW v_event_triggers AS
SELECT event_trigger_id, event_code, event_name, description, created_at, updated_at
FROM event_trigger;

CREATE OR REPLACE VIEW v_score_types AS
SELECT score_type_id, score_code, score_name, min_value, max_value, description, created_at, updated_at
FROM score_type;

CREATE OR REPLACE VIEW v_dialogues AS
SELECT d.dialogue_id, d.dialogue_code, c.character_code, c.character_name, d.dialogue_text,
       d.tone, d.emotion, d.source, d.is_active, d.created_at, d.updated_at
FROM dialogue d
JOIN character_profile c ON d.character_id = c.character_id;

CREATE OR REPLACE VIEW v_dialogue_event_conditions AS
SELECT
    evc.dialogue_event_condition_id,
    d.dialogue_code,
    d.dialogue_text,
    et.event_code,
    et.event_name,
    evc.condition_description,
    evc.created_at,
    evc.updated_at
FROM dialogue_event_condition AS evc
JOIN dialogue AS d
    ON evc.dialogue_id = d.dialogue_id
JOIN event_trigger AS et
    ON evc.event_trigger_id = et.event_trigger_id;

CREATE OR REPLACE VIEW v_dialogue_score_conditions AS
SELECT dsc.dialogue_score_condition_id, d.dialogue_code, d.dialogue_text,
       st.score_code, st.score_name, dsc.min_score, dsc.max_score,
       dsc.condition_description, dsc.created_at, dsc.updated_at
FROM dialogue_score_condition dsc
JOIN dialogue d ON dsc.dialogue_id = d.dialogue_id
JOIN score_type st ON dsc.score_type_id = st.score_type_id;

CREATE OR REPLACE VIEW v_dialogue_full_conditions AS
SELECT
    d.dialogue_code,
    c.character_code,
    c.character_name,
    d.dialogue_text,
    d.tone,
    d.emotion,
    et.event_code,
    et.event_name,
    st.score_code,
    st.score_name,
    scc.min_score,
    scc.max_score,
    d.source,
    d.is_active
FROM dialogue AS d
JOIN character_profile AS c
    ON d.character_id = c.character_id
LEFT JOIN dialogue_event_condition AS evc
    ON d.dialogue_id = evc.dialogue_id
LEFT JOIN event_trigger AS et
    ON evc.event_trigger_id = et.event_trigger_id
LEFT JOIN dialogue_score_condition AS scc
    ON d.dialogue_id = scc.dialogue_id
LEFT JOIN score_type AS st
    ON scc.score_type_id = st.score_type_id;

-- ============================================================
-- SELECT 예시
-- ============================================================

-- 전체 캐릭터 조회
-- SELECT * FROM v_character_profiles;

-- 전체 이벤트 정의 조회
-- SELECT * FROM v_event_triggers;

-- 전체 상태 점수 정의 조회
-- SELECT * FROM v_score_types;

-- 전체 대사 조회
-- SELECT * FROM v_dialogues;

-- 이벤트별 대사 개수
-- SELECT event_code, event_name, COUNT(DISTINCT dialogue_code) AS dialogue_count
-- FROM v_dialogue_full_conditions
-- GROUP BY event_code, event_name
-- ORDER BY event_code;

-- 특정 이벤트의 활성 대사 보기
-- SELECT DISTINCT dialogue_code, dialogue_text, tone, emotion
-- FROM v_dialogue_full_conditions
-- WHERE event_code = 'greeting_wave'
--   AND is_active = TRUE;
