-- ============================================================
-- procedures.sql
-- dialogues_ver2 JSON 입력용 CREATE 프로시저 모음
-- ============================================================

USE dialogues_ver2;

-- ============================================================
-- [구현부]
-- 각 프로시저는 JSON 배열 또는 JSON 객체를 받아 테이블에 데이터를 삽입/갱신한다.
-- 같은 code가 이미 존재하면 기존 row를 갱신한다.
-- ============================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS add_character_profile $$
CREATE PROCEDURE add_character_profile(IN p_json JSON)
BEGIN
    DECLARE v_data JSON; DECLARE v_len INT DEFAULT 0; DECLARE i INT DEFAULT 0;
    SET v_data = IF(JSON_TYPE(p_json) = 'ARRAY', p_json, JSON_ARRAY(p_json));
    SET v_len = JSON_LENGTH(v_data);
    WHILE i < v_len DO
        INSERT INTO character_profile(character_code, character_name, original_name, role, concept, profile_json)
        VALUES (
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].character_code'))),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].character_name'))),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].original_name'))),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].role'))),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].concept'))),
            JSON_EXTRACT(v_data, CONCAT('$[', i, '].profile_json'))
        )
        ON DUPLICATE KEY UPDATE
            character_name = VALUES(character_name), original_name = VALUES(original_name),
            role = VALUES(role), concept = VALUES(concept), profile_json = VALUES(profile_json);
        SET i = i + 1;
    END WHILE;
END $$

DROP PROCEDURE IF EXISTS add_event_trigger $$
CREATE PROCEDURE add_event_trigger(IN p_json JSON)
BEGIN
    DECLARE v_data JSON; DECLARE v_len INT DEFAULT 0; DECLARE i INT DEFAULT 0;
    SET v_data = IF(JSON_TYPE(p_json) = 'ARRAY', p_json, JSON_ARRAY(p_json));
    SET v_len = JSON_LENGTH(v_data);
    WHILE i < v_len DO
        INSERT INTO event_trigger(event_code, event_name, description)
        VALUES (
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].event_code'))),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].event_name'))),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].description')))
        )
        ON DUPLICATE KEY UPDATE event_name = VALUES(event_name), description = VALUES(description);
        SET i = i + 1;
    END WHILE;
END $$

DROP PROCEDURE IF EXISTS add_score_type $$
CREATE PROCEDURE add_score_type(IN p_json JSON)
BEGIN
    DECLARE v_data JSON; DECLARE v_len INT DEFAULT 0; DECLARE i INT DEFAULT 0;
    SET v_data = IF(JSON_TYPE(p_json) = 'ARRAY', p_json, JSON_ARRAY(p_json));
    SET v_len = JSON_LENGTH(v_data);
    WHILE i < v_len DO
        INSERT INTO score_type(score_code, score_name, min_value, max_value, description)
        VALUES (
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].score_code'))),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].score_name'))),
            CAST(JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].min_value'))) AS SIGNED),
            CAST(JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].max_value'))) AS SIGNED),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].description')))
        )
        ON DUPLICATE KEY UPDATE score_name = VALUES(score_name), min_value = VALUES(min_value),
            max_value = VALUES(max_value), description = VALUES(description);
        SET i = i + 1;
    END WHILE;
END $$

DROP PROCEDURE IF EXISTS add_dialogue $$
CREATE PROCEDURE add_dialogue(IN p_json JSON)
BEGIN
    DECLARE v_data JSON; DECLARE v_len INT DEFAULT 0; DECLARE i INT DEFAULT 0;
    DECLARE v_character_id INT; DECLARE v_character_code VARCHAR(100);
    SET v_data = IF(JSON_TYPE(p_json) = 'ARRAY', p_json, JSON_ARRAY(p_json));
    SET v_len = JSON_LENGTH(v_data);
    WHILE i < v_len DO
        SET v_character_id = NULL;
        SET v_character_code = JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].character_code')));
        SELECT character_id INTO v_character_id FROM character_profile WHERE character_code = v_character_code LIMIT 1;
        IF v_character_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add_dialogue failed: character_code does not exist.'; END IF;
        INSERT INTO dialogue(dialogue_code, character_id, dialogue_text, tone, emotion, source, is_active)
        VALUES (
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].dialogue_code'))),
            v_character_id,
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].dialogue_text'))),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].tone'))),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].emotion'))),
            COALESCE(JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].source'))), 'manual'),
            COALESCE(CAST(JSON_EXTRACT(v_data, CONCAT('$[', i, '].is_active')) AS UNSIGNED), TRUE)
        )
        ON DUPLICATE KEY UPDATE character_id = VALUES(character_id), dialogue_text = VALUES(dialogue_text),
            tone = VALUES(tone), emotion = VALUES(emotion), source = VALUES(source), is_active = VALUES(is_active);
        SET i = i + 1;
    END WHILE;
END $$

DROP PROCEDURE IF EXISTS add_dialogue_event_condition $$
CREATE PROCEDURE add_dialogue_event_condition(IN p_json JSON)
BEGIN
    DECLARE v_data JSON; DECLARE v_len INT DEFAULT 0; DECLARE i INT DEFAULT 0;
    DECLARE v_dialogue_id INT; DECLARE v_event_trigger_id INT;
    DECLARE v_dialogue_code VARCHAR(120); DECLARE v_event_code VARCHAR(100);
    SET v_data = IF(JSON_TYPE(p_json) = 'ARRAY', p_json, JSON_ARRAY(p_json));
    SET v_len = JSON_LENGTH(v_data);
    WHILE i < v_len DO
        SET v_dialogue_id = NULL; SET v_event_trigger_id = NULL;
        SET v_dialogue_code = JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].dialogue_code')));
        SET v_event_code = JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].event_code')));
        SELECT dialogue_id INTO v_dialogue_id FROM dialogue WHERE dialogue_code = v_dialogue_code LIMIT 1;
        SELECT event_trigger_id INTO v_event_trigger_id FROM event_trigger WHERE event_code = v_event_code LIMIT 1;
        IF v_dialogue_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add_dialogue_event_condition failed: dialogue_code does not exist.'; END IF;
        IF v_event_trigger_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add_dialogue_event_condition failed: event_code does not exist.'; END IF;
        INSERT INTO dialogue_event_condition(dialogue_id, event_trigger_id, condition_description)
        VALUES (v_dialogue_id, v_event_trigger_id, JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].condition_description'))))
        ON DUPLICATE KEY UPDATE condition_description = VALUES(condition_description);
        SET i = i + 1;
    END WHILE;
END $$

DROP PROCEDURE IF EXISTS add_dialogue_score_condition $$
CREATE PROCEDURE add_dialogue_score_condition(IN p_json JSON)
BEGIN
    DECLARE v_data JSON; DECLARE v_len INT DEFAULT 0; DECLARE i INT DEFAULT 0;
    DECLARE v_dialogue_id INT; DECLARE v_score_type_id INT;
    DECLARE v_dialogue_code VARCHAR(120); DECLARE v_score_code VARCHAR(100);
    SET v_data = IF(JSON_TYPE(p_json) = 'ARRAY', p_json, JSON_ARRAY(p_json));
    SET v_len = JSON_LENGTH(v_data);
    WHILE i < v_len DO
        SET v_dialogue_id = NULL; SET v_score_type_id = NULL;
        SET v_dialogue_code = JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].dialogue_code')));
        SET v_score_code = JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].score_code')));
        SELECT dialogue_id INTO v_dialogue_id FROM dialogue WHERE dialogue_code = v_dialogue_code LIMIT 1;
        SELECT score_type_id INTO v_score_type_id FROM score_type WHERE score_code = v_score_code LIMIT 1;
        IF v_dialogue_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add_dialogue_score_condition failed: dialogue_code does not exist.'; END IF;
        IF v_score_type_id IS NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'add_dialogue_score_condition failed: score_code does not exist.'; END IF;
        INSERT INTO dialogue_score_condition(dialogue_id, score_type_id, min_score, max_score, condition_description)
        VALUES (
            v_dialogue_id, v_score_type_id,
            CAST(JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].min_score'))) AS SIGNED),
            CAST(JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].max_score'))) AS SIGNED),
            JSON_UNQUOTE(JSON_EXTRACT(v_data, CONCAT('$[', i, '].condition_description')))
        )
        ON DUPLICATE KEY UPDATE min_score = VALUES(min_score), max_score = VALUES(max_score), condition_description = VALUES(condition_description);
        SET i = i + 1;
    END WHILE;
END $$

DELIMITER ;

SHOW VARIABLES LIKE 'secure_file_priv';

-- ============================================================
-- [공개 프로시저 설명]
-- add_character_profile(json): character_profile 테이블에 캐릭터 정보를 추가/갱신한다.
-- add_event_trigger(json): event_trigger 테이블에 이벤트 정의를 추가/갱신한다.
-- add_score_type(json): score_type 테이블에 상태 점수 종류를 추가/갱신한다.
-- add_dialogue(json): dialogue 테이블에 대사 본문을 추가/갱신한다.
-- add_dialogue_event_condition(json): dialogue_event_condition에 대사-이벤트 조건을 추가/갱신한다.
-- add_dialogue_score_condition(json): dialogue_score_condition에 대사-상태 점수 조건을 추가/갱신한다.
-- ============================================================

-- ============================================================
-- [실행 예시]
-- 1. SHOW VARIABLES LIKE 'secure_file_priv'; 로 import 폴더 확인
-- 2. JSON 파일 6개를 해당 폴더에 복사
-- 3. 아래 경로를 실제 경로로 수정해 실행
-- ============================================================

SET @base_path = 'C:/ProgramData/MySQL/MySQL Server 8.0/Uploads/';

SET @json_text = CONVERT(LOAD_FILE(CONCAT(@base_path, 'add_character_profile.json')) USING utf8mb4);
CALL add_character_profile(JSON_EXTRACT(@json_text, '$'));

SET @json_text = CONVERT(LOAD_FILE(CONCAT(@base_path, 'add_event_trigger.json')) USING utf8mb4);
CALL add_event_trigger(JSON_EXTRACT(@json_text, '$'));

SET @json_text = CONVERT(LOAD_FILE(CONCAT(@base_path, 'add_score_type.json')) USING utf8mb4);
CALL add_score_type(JSON_EXTRACT(@json_text, '$'));

SET @json_text = CONVERT(LOAD_FILE(CONCAT(@base_path, 'add_dialogue.json')) USING utf8mb4);
CALL add_dialogue(JSON_EXTRACT(@json_text, '$'));

SET @json_text = CONVERT(LOAD_FILE(CONCAT(@base_path, 'add_dialogue_event_condition.json')) USING utf8mb4);
CALL add_dialogue_event_condition(JSON_EXTRACT(@json_text, '$'));

SET @json_text = CONVERT(LOAD_FILE(CONCAT(@base_path, 'add_dialogue_score_condition.json')) USING utf8mb4);
CALL add_dialogue_score_condition(JSON_EXTRACT(@json_text, '$'));
