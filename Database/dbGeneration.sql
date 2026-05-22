CREATE DATABASE IF NOT EXISTS dialogue_prototype_db
DEFAULT CHARACTER SET utf8mb4
DEFAULT COLLATE utf8mb4_unicode_ci;

USE dialogue_prototype_db;

CREATE TABLE character_profile (
    character_id INT AUTO_INCREMENT PRIMARY KEY,

    character_code VARCHAR(50) NOT NULL UNIQUE,
    character_name VARCHAR(100) NOT NULL,

    description TEXT,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO character_profile
(character_code, character_name, description)
VALUES
('prototype_character', 'Prototype Character', '아직 기획이 확정되지 않은 프로토타입 캐릭터');

CREATE TABLE dialogue (
    dialogue_id INT AUTO_INCREMENT PRIMARY KEY,

    character_id INT NOT NULL,

    dialogue_text TEXT NOT NULL,

    source VARCHAR(50) DEFAULT 'manual',
    is_active BOOLEAN DEFAULT TRUE,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_dialogue_character
        FOREIGN KEY (character_id)
        REFERENCES character_profile(character_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE dialogue_attribute (
    attribute_id INT AUTO_INCREMENT PRIMARY KEY,

    dialogue_id INT NOT NULL,

    attr_key VARCHAR(100) NOT NULL,
    attr_value TEXT NOT NULL,
    value_type VARCHAR(30) DEFAULT 'string',

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_attribute_dialogue
        FOREIGN KEY (dialogue_id)
        REFERENCES dialogue(dialogue_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE dialogue_trigger (
    trigger_id INT AUTO_INCREMENT PRIMARY KEY,

    dialogue_id INT NOT NULL,

    trigger_code VARCHAR(100) NOT NULL,
    trigger_name VARCHAR(100),
    condition_description TEXT,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_trigger_dialogue
        FOREIGN KEY (dialogue_id)
        REFERENCES dialogue(dialogue_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE TABLE tag (
    tag_id INT AUTO_INCREMENT PRIMARY KEY,
    tag_name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE dialogue_tag (
    dialogue_id INT NOT NULL,
    tag_id INT NOT NULL,

    PRIMARY KEY (dialogue_id, tag_id),

    CONSTRAINT fk_dialogue_tag_dialogue
        FOREIGN KEY (dialogue_id)
        REFERENCES dialogue(dialogue_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    CONSTRAINT fk_dialogue_tag_tag
        FOREIGN KEY (tag_id)
        REFERENCES tag(tag_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
);

CREATE VIEW v_dialogue_basic AS
SELECT
    d.dialogue_id,
    c.character_code,
    c.character_name,
    d.dialogue_text,
    d.source,
    d.is_active,
    d.created_at,
    d.updated_at
FROM dialogue d
JOIN character_profile c
    ON d.character_id = c.character_id;