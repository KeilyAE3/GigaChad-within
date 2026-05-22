-- ============================================================
-- setDatabase.sql
-- dialogues_ver2 데이터베이스 및 테이블 정의
-- ============================================================

DROP DATABASE IF EXISTS dialogues_ver2;
CREATE DATABASE dialogues_ver2 DEFAULT CHARACTER SET utf8mb4 DEFAULT COLLATE utf8mb4_unicode_ci;
USE dialogues_ver2;

CREATE TABLE character_profile (
    character_id INT AUTO_INCREMENT PRIMARY KEY,
    character_code VARCHAR(100) NOT NULL UNIQUE,
    character_name VARCHAR(100) NOT NULL,
    original_name VARCHAR(100),
    role VARCHAR(255),
    concept TEXT,
    profile_json JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE event_trigger (
    event_trigger_id INT AUTO_INCREMENT PRIMARY KEY,
    event_code VARCHAR(100) NOT NULL UNIQUE,
    event_name VARCHAR(100) NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE score_type (
    score_type_id INT AUTO_INCREMENT PRIMARY KEY,
    score_code VARCHAR(100) NOT NULL UNIQUE,
    score_name VARCHAR(100) NOT NULL,
    min_value INT DEFAULT 0,
    max_value INT DEFAULT 100,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT chk_score_type_range CHECK (min_value <= max_value)
);

CREATE TABLE dialogue (
    dialogue_id INT AUTO_INCREMENT PRIMARY KEY,
    dialogue_code VARCHAR(120) NOT NULL UNIQUE,
    character_id INT NOT NULL,
    dialogue_text TEXT NOT NULL,
    tone VARCHAR(100),
    emotion VARCHAR(100),
    source VARCHAR(100) DEFAULT 'manual',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_dialogue_character FOREIGN KEY (character_id)
        REFERENCES character_profile(character_id)
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE dialogue_event_condition (
    dialogue_event_condition_id INT AUTO_INCREMENT PRIMARY KEY,
    dialogue_id INT NOT NULL,
    event_trigger_id INT NOT NULL,
    condition_description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_dec_dialogue FOREIGN KEY (dialogue_id)
        REFERENCES dialogue(dialogue_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_dec_event FOREIGN KEY (event_trigger_id)
        REFERENCES event_trigger(event_trigger_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT uq_dialogue_event_condition UNIQUE (dialogue_id, event_trigger_id)
);

CREATE TABLE dialogue_score_condition (
    dialogue_score_condition_id INT AUTO_INCREMENT PRIMARY KEY,
    dialogue_id INT NOT NULL,
    score_type_id INT NOT NULL,
    min_score INT DEFAULT NULL,
    max_score INT DEFAULT NULL,
    condition_description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_dsc_dialogue FOREIGN KEY (dialogue_id)
        REFERENCES dialogue(dialogue_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_dsc_score FOREIGN KEY (score_type_id)
        REFERENCES score_type(score_type_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT chk_dsc_range CHECK (min_score IS NULL OR max_score IS NULL OR min_score <= max_score),
    CONSTRAINT uq_dialogue_score_condition UNIQUE (dialogue_id, score_type_id)
);
