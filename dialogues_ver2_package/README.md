# dialogues_ver2 package

실행 순서:
1. setDatabase.sql
2. procedures.sql
3. SHOW VARIABLES LIKE 'secure_file_priv'; 로 MySQL import 폴더 확인
4. JSON 파일 6개를 해당 폴더에 복사
5. procedures.sql 하단 실행 예시를 참고해 JSON import
6. selectViews.sql
7. View로 결과 확인

최종 구조:
- character_profile
- dialogue
- event_trigger
- score_type
- dialogue_event_condition
- dialogue_score_condition
