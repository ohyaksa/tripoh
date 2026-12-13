# TO-ITINERARY-ATOMIC-001 v0.1 — 일정 일괄 저장 계약 후보
2026-12-13 / 00_7 응답 032 / 설계 승인 요청 전 격리 검증.
기준 PR #19 11e3f5e656b9e2c2bad591b98464b97b677e92a2, CI 49091393174 success. 사용자 C안 및 편의 기능 개발 승인 유지. 신규 영구 저장 스키마와 운영 Rules는 아직 승인되지 않음.
## 핵심 위험
현재 travel-store의 saveSchedule, setScheduleDone, archiveRecord(schedules), replaceWithAlternative는 독립 쓰기이며 신규 일정 추가가 일괄 수정 대상 조회 이후 발생할 수 있다. watchCore 및 기존 문서의 transaction read만으로 새 문서 삽입 경쟁을 완전히 차단할 수 없다. 기존 운영 Rules의 tripShape/scheduleShape는 신규 키를 허용하지 않는다.
## 권고 A — 여행별 guard 활성화
선택 필드 후보 trip.scheduleRevision (정수, 단조 증가), schedule.durationMinutes/timeFixed/bufferMinutes (optional, 미설정과 0 구별). 이력 컬렉션 후보 itineraryChanges. 별도 제품 승인 후 격리 구현/검증; 운영 활성화 별도 승인. 활성 여행의 모든 일정 생성/수정/방문완료/보관/대안 교체 경로를 같은 transaction에서 부모 변경번호 +1과 함께 처리. Rules는 기존 활성 부모와 getAfter 부모의 정확한 증가를 강제하며, 구버전 클라이언트의 guard 없는 일정 쓰기는 차단. 변경번호 초기 활성화는 별도 transaction 및 최신 목록 재조회 후 진행; 활성화 전 읽은 초안은 폐기. 일괄 조정은 전체 일차의 최신 상태와 원본 revision 비교 후 계산 재검증 및 최소 patch, history를 같은 transaction에 저장. 변경번호는 일정 이외의 가계부/회원/사진/정산 쓰기에는 불필요. 부모 여행의 기간/완료/보관 변경도 transaction에서 확인. 일괄 최대 일정 수 100은 잠정 보수적 상한이며 Firestore Rules 접근 제한 및 실제 payload 시험 후 확정. 같은 문서 여러 쓰기/동시 추가/다른 일차 수정/재시도/구버전 차단/권한/오프라인 시험 필수.
## 호환
guard 없는 기존 여행은 읽기 및 현재 일반 일정 기능 유지, 새 일괄 저장 기능은 비활성. 활성화 후 오래된 앱의 일반 일정 수정도 차단될 수 있으므로 업데이트 안내 필수. 기존 V42 별도 운영 사이트와 같은 자료를 편집한다면 guard 영향 가능성 조사; 별도 검증 없는 활성화 금지. 신규 필드 보존을 scheduleData 및 restore-store 양 경로에서 검증. 기존 backup-store schema4는 새 이력 경로를 허용하지 않음; 신규 버전 계약 및 복원 지원을 별도로 설계, 기존 schema1~4 보존. 복원은 새 여행만, staging parent 없는 경로를 제한적으로 허용; 일반 활성 여행에 restore 예외 금지. 변경번호는 새 여행 복원 후 독립 초기화하고 과거 이력의 revision과 현재 revision 구분. 공유/오프라인은 기존 표시용 일정 정보와 ID 보존, 새 필드 공개 범위 별도 확인. 기존 수동 이동값은 인접 쌍 변경 시 초기화 후보이며 완료/고정 기록 자체 변경이 필요한 경우 적용 차단.
## 되돌리기
원본 revision과 전후 일차 snapshot, 최소 patch, operation ID 및 변경 이력을 기록. 원자적 반영 확인 후에만 성공 표시. 같은 operation ID 재시도는 동일 결과인지 확인, 다른 요청으로 재사용 금지. 최신 revision과 정확한 변경 후 snapshot이 일치할 때만 undo; 그 사이 다른 일정 변경이 있으면 자동 되돌리기 금지, 새 미리보기. 지출·사진·주문·정산은 원본 그대로. 이력은 삭제하지 않음.
## 현재 순수 프로토타입
itinerary-commit-contract.mjs는 DB에 연결하지 않는다. revision과 일차 snapshot의 정확 비교, 엔진 재계산, 시간 및 무효화된 manualKm/manualMins의 최소 patch, 고정/완료 보호, 원래 행 및 미정/보관 일정 보존, 전후 동일성 확인 및 최신 상태의 undo 후보만 구현. 임시 체류/고정/여유/이동 가정 자체의 영구 저장은 구현하지 않음. revision 보안 강제, operation ID/history 저장, Rules, 복원, 실기기 및 실제 트랜잭션은 아직 미구현. revision과 snapshot은 실제 서버 읽기/Rules로 결합되어야 하며 순수 함수만으로 악성 클라이언트나 전체 동시성 보호를 주장하지 않는다.
## 대안 B
새 영구 구조 없이 미리보기만 유지하고 시간 수정은 기존 개별 저장. 동시 추가 방지/원자적 전체 저장/이력/undo를 보장하지 않으므로 승인한 C안 전체 요구 충족 못함. 권고 A.

## 00_7 033 — A approved; isolated guard stage
TO-DEC-ITINERARY-032-001 A approved 2026-12-13 21:44 KST. Optional durationMinutes/bufferMinutes/timeFixed shape and isolated travel scheduleRevision guard implemented; normal schedule mutation paths use transaction + revision if activated. Activation API not wired to UI; root creation remains unguarded. Preview reads stored planning fields and cannot temporarily unlock a persisted fixed row. New rules tests cover legacy writes before activation, direct old client denial after activation, master/member, create/edit/visit/archive, invalid atomic write and completion protection. Actual bulk history/undo transaction, restore of guarded root/history, permanent input UI and fixed-time ordinary-edit safety contract pending; do not activate real trips. Backup of guarded roots is not yet restorable by current strict restore normalization; fail closed. Rule checks protect revision concurrency, not client algorithm correctness. No live changes.
