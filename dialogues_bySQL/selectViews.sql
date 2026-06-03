-- ============================================================
-- selectViews.sql
-- dialogues_ver2 조회용 View 및 SELECT 예시
--
-- 목적:
--   이 파일은 실제 테이블을 직접 JOIN하지 않고도 캐릭터, 이벤트,
--   상태 점수, 대사, 대사 조건을 쉽게 확인하기 위한 View를 정의한다.
--
-- 사용 순서:
--   1. setDatabase.sql 실행
--   2. procedures.sql 실행 및 JSON 데이터 삽입
--   3. 이 파일(selectViews.sql) 실행
--   4. 하단 SELECT 예시로 데이터 검수
-- ============================================================

USE dialogues_ver2;

-- ============================================================
-- View 1. v_character_profiles
-- ------------------------------------------------------------
-- 목적:
--   캐릭터 프로필 테이블을 조회하기 쉽게 정리한 View.
--
-- 포함 정보:
--   캐릭터 식별자, 캐릭터 코드, 이름, 원문 이름, 역할, 컨셉,
--   전체 프로필 JSON, 생성/수정 시각.
--
-- 사용 상황:
--   - 현재 DB에 등록된 캐릭터 목록 확인
--   - 특정 character_code가 정상 등록되었는지 검수
--   - 캐릭터 설정 JSON이 들어갔는지 확인
-- ============================================================
CREATE OR REPLACE VIEW v_character_profiles AS
SELECT
    character_id,
    character_code,
    character_name,
    original_name,
    role,
    concept,
    profile_json,
    created_at,
    updated_at
FROM character_profile;

-- ============================================================
-- View 2. v_event_triggers
-- ------------------------------------------------------------
-- 목적:
--   이벤트 정의 테이블을 조회하기 쉽게 정리한 View.
--
-- 포함 정보:
--   이벤트 ID, 이벤트 코드, 이벤트 이름, 설명, 생성/수정 시각.
--
-- 사용 상황:
--   - 어떤 감지 이벤트가 DB에 등록되어 있는지 확인
--   - 대사 조건 JSON을 넣기 전에 event_code 오타 검수
--   - 팀원에게 이벤트 목록을 설명할 때 사용
-- ============================================================
CREATE OR REPLACE VIEW v_event_triggers AS
SELECT
    event_trigger_id,
    event_code,
    event_name,
    description,
    created_at,
    updated_at
FROM event_trigger;

-- ============================================================
-- View 3. v_score_types
-- ------------------------------------------------------------
-- 목적:
--   상태 점수 정의 테이블을 조회하기 쉽게 정리한 View.
--
-- 포함 정보:
--   상태 점수 ID, 점수 코드, 점수 이름, 최소/최대 범위, 설명,
--   생성/수정 시각.
--
-- 사용 상황:
--   - affection, anger, fatigue, focus 같은 상태 점수 목록 확인
--   - 점수 범위가 0~100 등으로 잘 정의되었는지 검수
--   - dialogue_score_condition을 넣기 전에 score_code 오타 검수
-- ============================================================
CREATE OR REPLACE VIEW v_score_types AS
SELECT
    score_type_id,
    score_code,
    score_name,
    min_value,
    max_value,
    description,
    created_at,
    updated_at
FROM score_type;

-- ============================================================
-- View 4. v_dialogues
-- ------------------------------------------------------------
-- 목적:
--   대사 본문과 해당 대사의 캐릭터 정보를 함께 보여주는 View.
--
-- 포함 정보:
--   대사 ID, 대사 코드, 캐릭터 코드/이름, 대사 내용,
--   말투(tone), 감정(emotion), 출처(source), 활성 여부,
--   생성/수정 시각.
--
-- 사용 상황:
--   - 전체 대사 목록 확인
--   - LLM 생성 대사와 수동 작성 대사를 source로 구분
--   - is_active 값으로 현재 사용 가능한 대사 확인
--   - 캐릭터별 대사 검수
-- ============================================================
CREATE OR REPLACE VIEW v_dialogues AS
SELECT
    d.dialogue_id,
    d.dialogue_code,
    c.character_code,
    c.character_name,
    d.dialogue_text,
    d.tone,
    d.emotion,
    d.source,
    d.is_active,
    d.created_at,
    d.updated_at
FROM dialogue AS d
JOIN character_profile AS c
    ON d.character_id = c.character_id;

-- ============================================================
-- View 5. v_dialogue_event_conditions
-- ------------------------------------------------------------
-- 목적:
--   각 대사가 어떤 이벤트에서 출력 후보가 되는지 보여주는 View.
--
-- 포함 정보:
--   이벤트 조건 ID, 대사 코드/본문, 이벤트 코드/이름,
--   조건 설명, 생성/수정 시각.
--
-- 사용 상황:
--   - 특정 대사가 어떤 이벤트에 연결되어 있는지 확인
--   - greeting_wave, sleepy_no_face 같은 이벤트별 대사 연결 검수
--   - 대사-이벤트 조건 JSON 삽입 결과 확인
--
-- 참고:
--   evc는 dialogue_event_condition의 별칭이다.
--   dec는 MySQL의 DEC/DECIMAL 키워드와 혼동될 수 있어 사용하지 않는다.
-- ============================================================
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

-- ============================================================
-- View 6. v_dialogue_score_conditions
-- ------------------------------------------------------------
-- 목적:
--   각 대사가 어떤 상태 점수 조건에서 출력 가능한지 보여주는 View.
--
-- 포함 정보:
--   상태 조건 ID, 대사 코드/본문, 점수 코드/이름,
--   최소 점수, 최대 점수, 조건 설명, 생성/수정 시각.
--
-- 사용 상황:
--   - affection, anger, fatigue, focus 조건이 잘 연결되었는지 확인
--   - “분노도가 높을 때만 나오는 대사” 같은 조건 검수
--   - 대사-상태 점수 조건 JSON 삽입 결과 확인
--
-- 해석:
--   min_score가 NULL이면 하한 제한이 없다는 뜻이다.
--   max_score가 NULL이면 상한 제한이 없다는 뜻이다.
-- ============================================================
CREATE OR REPLACE VIEW v_dialogue_score_conditions AS
SELECT
    scc.dialogue_score_condition_id,
    d.dialogue_code,
    d.dialogue_text,
    st.score_code,
    st.score_name,
    scc.min_score,
    scc.max_score,
    scc.condition_description,
    scc.created_at,
    scc.updated_at
FROM dialogue_score_condition AS scc
JOIN dialogue AS d
    ON scc.dialogue_id = d.dialogue_id
JOIN score_type AS st
    ON scc.score_type_id = st.score_type_id;

-- ============================================================
-- View 7. v_dialogue_full_conditions
-- ------------------------------------------------------------
-- 목적:
--   대사, 캐릭터, 이벤트 조건, 상태 점수 조건을 한 번에 확인하기 위한
--   종합 검수용 View.
--
-- 포함 정보:
--   대사 코드, 캐릭터 코드/이름, 대사 내용, 말투, 감정,
--   이벤트 코드/이름, 상태 점수 코드/이름, 최소/최대 점수,
--   출처, 활성 여부.
--
-- 사용 상황:
--   - 특정 대사가 최종적으로 어떤 조건에서 나오는지 전체 확인
--   - 이벤트 조건과 상태 조건이 함께 붙은 대사 검수
--   - 팀원에게 “이 이벤트에서는 이 대사들이 후보가 된다”를 보여줄 때
--
-- 주의:
--   이벤트 조건과 상태 조건이 모두 여러 개 붙은 대사는
--   조합 결과 때문에 여러 행으로 보일 수 있다.
--   이는 오류가 아니라 JOIN 결과의 자연스러운 현상이다.
-- ============================================================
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
-- 목적: 현재 등록된 캐릭터 목록과 프로필 JSON 확인
-- SELECT * FROM v_character_profiles;

-- 전체 이벤트 정의 조회
-- 목적: 사용 가능한 이벤트 코드 목록 확인
-- SELECT * FROM v_event_triggers;

-- 전체 상태 점수 정의 조회
-- 목적: 사용 가능한 상태 점수 코드와 범위 확인
-- SELECT * FROM v_score_types;

-- 전체 대사 조회
-- 목적: 캐릭터별 대사 목록, source, is_active 검수
-- SELECT * FROM v_dialogues;

-- 전체 대사-이벤트 조건 조회
-- 목적: 각 대사가 어떤 이벤트에 연결되었는지 확인
-- SELECT * FROM v_dialogue_event_conditions;

-- 전체 대사-상태 점수 조건 조회
-- 목적: 각 대사가 어떤 상태 점수 범위에 연결되었는지 확인
-- SELECT * FROM v_dialogue_score_conditions;

-- 전체 조건 종합 조회
-- 목적: 대사별 캐릭터, 이벤트 조건, 상태 조건을 한 번에 확인
-- SELECT * FROM v_dialogue_full_conditions;

-- 이벤트별 대사 개수
-- 목적: 각 이벤트에 연결된 대사가 몇 개인지 확인
-- 참고: DISTINCT를 사용해 상태 조건 JOIN으로 중복 집계되는 것을 방지
-- SELECT
--     event_code,
--     event_name,
--     COUNT(DISTINCT dialogue_code) AS dialogue_count
-- FROM v_dialogue_full_conditions
-- GROUP BY event_code, event_name
-- ORDER BY event_code;

-- 특정 이벤트의 활성 대사 보기
-- 목적: 특정 감지 이벤트가 발생했을 때 후보가 되는 활성 대사 확인
-- SELECT DISTINCT
--     dialogue_code,
--     dialogue_text,
--     tone,
--     emotion
-- FROM v_dialogue_full_conditions
-- WHERE event_code = 'greeting_wave'
--   AND is_active = TRUE;

-- 특정 캐릭터의 전체 활성 대사 보기
-- 목적: character_code 기준으로 캐릭터별 대사 검수
-- SELECT *
-- FROM v_dialogues
-- WHERE character_code = 'zundamon_demo'
--   AND is_active = TRUE;

-- 특정 상태 점수 조건이 붙은 대사 보기
-- 목적: 예를 들어 anger 조건이 붙은 대사만 확인
-- SELECT *
-- FROM v_dialogue_score_conditions
-- WHERE score_code = 'anger';

-- 특정 이벤트와 상태 점수를 함께 가진 대사 보기
-- 목적: 예를 들어 쓰다듬기 이벤트 + 분노도 조건 같은 조합 검수
-- SELECT DISTINCT
--     dialogue_code,
--     dialogue_text,
--     event_code,
--     score_code,
--     min_score,
--     max_score
-- FROM v_dialogue_full_conditions
-- WHERE event_code = 'petting_detected'
--   AND score_code = 'anger';
