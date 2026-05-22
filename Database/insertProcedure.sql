DELIMITER $$

CREATE PROCEDURE add_dialogue(
    IN p_character_code VARCHAR(50),
    IN p_dialogue_text TEXT,
    IN p_source VARCHAR(50)
)
BEGIN
    DECLARE v_character_id INT;

    SELECT character_id
    INTO v_character_id
    FROM character_profile
    WHERE character_code = p_character_code;

    INSERT INTO dialogue
    (
        character_id,
        dialogue_text,
        source
    )
    VALUES
    (
        v_character_id,
        p_dialogue_text,
        COALESCE(p_source, 'manual')
    );
END $$

DELIMITER ;

DELIMITER $$

CREATE PROCEDURE import_dialogues_from_json(
    IN p_character_code VARCHAR(50),
    IN p_json JSON
)
BEGIN
    DECLARE v_character_id INT;

    SELECT character_id
    INTO v_character_id
    FROM character_profile
    WHERE character_code = p_character_code;

    INSERT INTO dialogue
    (
        character_id,
        dialogue_text,
        source
    )
    SELECT
        v_character_id,
        jt.dialogue_text,
        COALESCE(jt.source, 'json_import')
    FROM JSON_TABLE(
        p_json,
        '$[*]' COLUMNS (
            dialogue_text TEXT PATH '$.dialogue_text',
            source VARCHAR(50) PATH '$.source' DEFAULT 'json_import' ON EMPTY
        )
    ) AS jt;
END $$

DELIMITER ;

DELIMITER $$

CREATE PROCEDURE add_dialogue_attribute(
    IN p_dialogue_id INT,
    IN p_attr_key VARCHAR(100),
    IN p_attr_value TEXT,
    IN p_value_type VARCHAR(30)
)
BEGIN
    INSERT INTO dialogue_attribute
    (
        dialogue_id,
        attr_key,
        attr_value,
        value_type
    )
    VALUES
    (
        p_dialogue_id,
        p_attr_key,
        p_attr_value,
        COALESCE(p_value_type, 'string')
    );
END $$

DELIMITER ;

DELIMITER $$

CREATE PROCEDURE add_dialogue_trigger(
    IN p_dialogue_id INT,
    IN p_trigger_code VARCHAR(100),
    IN p_trigger_name VARCHAR(100),
    IN p_condition_description TEXT
)
BEGIN
    INSERT INTO dialogue_trigger
    (
        dialogue_id,
        trigger_code,
        trigger_name,
        condition_description
    )
    VALUES
    (
        p_dialogue_id,
        p_trigger_code,
        p_trigger_name,
        p_condition_description
    );
END $$

DELIMITER ;

DELIMITER $$

CREATE PROCEDURE add_tag_to_dialogue(
    IN p_dialogue_id INT,
    IN p_tag_name VARCHAR(100)
)
BEGIN
    DECLARE v_tag_id INT;

    INSERT IGNORE INTO tag (tag_name)
    VALUES (p_tag_name);

    SELECT tag_id
    INTO v_tag_id
    FROM tag
    WHERE tag_name = p_tag_name;

    INSERT IGNORE INTO dialogue_tag
    (
        dialogue_id,
        tag_id
    )
    VALUES
    (
        p_dialogue_id,
        v_tag_id
    );
END $$

DELIMITER ;

CALL add_dialogue(
    'prototype_character',
    '안녕하세요. 아직 저는 프로토타입 캐릭터예요.',
    'manual'
);

CALL import_dialogues_from_json(
    'prototype_character',
    JSON_ARRAY(
        JSON_OBJECT(
            'dialogue_text', '안녕하세요. 오늘도 만나서 반가워요.',
            'source', 'llm_generated'
        ),
        JSON_OBJECT(
            'dialogue_text', '조용히 기다리고 있었어요. 필요하면 불러주세요.',
            'source', 'llm_generated'
        ),
        JSON_OBJECT(
            'dialogue_text', '아직 제 성격은 정해지지 않았지만, 열심히 반응해볼게요.',
            'source', 'llm_generated'
        )
    )
);