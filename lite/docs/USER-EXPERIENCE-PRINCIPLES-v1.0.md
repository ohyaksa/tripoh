# TripOh 사용자 안내 및 UI 공통 원칙 v1.1
2026-12-11 / 사용자 지시 반영 / TO-UX-001
- 기본 화면: 여행 정보, 핵심 행동, 짧고 정확한 상태만. 긴 설명은 기본적으로 접어 둔다. 작은 스마트폰에서도 읽고 누르기 쉽게 구성한다.
- 상황별 팝업: 중요한 선택, 실제 문제, 기록 유실 위험에 사용한다. 무슨 일인지, 현재 기록이 어디에 있는지, 무엇을 할지, 선택의 결과를 명확히 설명한다. 안전한 기본 선택, 명시적 버튼 이름, 취소·닫기 지원. 불필요한 팝업 반복 금지.
- 쉬운 비유: 내 수첩과 공용 여행 노트 등 일상적 비유를 사용한다. 비유는 실제 상태와 결과를 왜곡하지 않는다. 가벼운 재미는 도움말 중심이며 권한·자료 유실·결제·개인정보 위험은 정확하고 차분하게 안내한다.
- 도움말: 주 메뉴 도움말과 기능별 펼침 안내를 활용한다. 여행 전 준비, 인터넷 단절, 저장 확인, 로그아웃 등 상황별로 실제 버튼 이름과 구체적 행동을 설명한다. 현재 구현되지 않은 기능을 가능하다고 표현하지 않는다.
- 상태 문구: 기기에 저장, 미전송, 저장 확인 필요, 저장 확인 완료를 구분한다. 인터넷 연결 상태만으로 서버 저장을 확정하지 않는다. 전문용어는 사용자 화면에서 최소화하고 개발 로그에서만 필요에 따라 사용한다.
- 구현: V46.3 로그아웃 팝업에 자세한 설명·선택 버튼·접을 수 있는 비유 도움말을 추가하고 기존 도움말에 오프라인/저장 상태 안내를 추가한다. 다른 화면의 전면 수정은 후속 단계에서 기능 변경과 함께 시행한다. 기존 권한/데이터 저장 방식과 운영 환경은 변경하지 않는다.

## TO-UX-002 — 즐거움을 선물하는 TripOh (2026-12-11 사용자 지시)
- 가족, 친구, 동료에게 여행의 즐거움과 선물 같은 경험을 제공하는 앱을 지향한다. 편리함과 안정성이 재미의 기반이다.
- 도움말과 추가 설명은 필요한 때 펼쳐 볼 수 있도록 유지하며, 구체적인 여행 상황·일상 비유·부담 없는 유머를 적극 활용한다. 쉬운 실제 행동을 먼저 알려 주고 비유와 미소를 더한다.
- 예: 오프라인 안내서는 여행 도시락, 저장 확인은 식당에서 계산했는지 확인하는 것, 초대 링크는 개인 초대장, 준비물은 출발 전 가방 검사, 사진은 추억 한 조각.
- 같은 농담을 정상 상태 화면에 반복하거나 불필요한 팝업으로 사용을 방해하지 않는다. 가족·친구·동료 모두에게 편안한 표현을 쓰고 사용자를 놀리거나 비용·안전·개인정보 문제를 가볍게 취급하지 않는다. 실제 저장 성공·실패·보존 여부와 조치의 결과를 정확히 말한다.
- 이번 변경은 기존 도움말 문구에 적용한다. 사진 저장 완료 등의 다른 상태 메시지와 신규 기능은 실제 동작을 확인하면서 순차적으로 적용한다. 별도 기능·비용·운영 변경은 승인하지 않는다.

## TO-UX-003 — TripOh 선물 브랜드 (사용자 제공 디자인 참고)
골드색(#C58A46) 선물 상자, 밝은 배경, 검은색 TripOh, 공식 문구 ‘여행에 즐거움을, 추억에 미소를.’ / ‘소중한 사람들을 위한 작은 여행 선물.’을 브랜드 기준으로 사용한다. 초대·공유 진입과 로그인 화면에 브랜드 블록, 홈 화면 설치 안내에 작은 아이콘을 적용한다. 기존 PWA manifest ID/start URL/scope는 보존하고 192/512 PNG 아이콘만 교체한다. 새 아이콘은 참고 디자인을 바탕으로 재구성한 것이며 원본 스크린샷 자체를 배포하지 않는다. 일반 여행 관리 화면에 큰 배너를 반복 표시하지 않는다. 공개 메타데이터는 일반 브랜드 문구만 사용하며 여행명·초대 토큰·개인정보를 넣지 않는다. 메신저용 이미지 미리보기(og:image)는 실제 배포 주소 확인 후 전용 공개 이미지와 절대 URL로 검증한다. 이번 단계는 제목/설명 메타데이터만 반영하며, 실제 설치/메신저 캐시 반영은 기기 검증 전이다.

## TO-UX-004 — 사용자 확정 여행 선물 디자인 (2026-12-11)
확정 정사각형 디자인의 평면형 반투명 골드 선물 상자, 청색 비행 궤적과 비행기, 자유의 여신상·에펠탑·시드니 오페라하우스·남산서울타워 및 하단 TripOh를 유지한다. 사용자가 승인한 이미지에서 PNG 180/192/512 및 별도 여백을 둔 maskable 512를 생성하여 홈 화면 설치에 사용한다. 가로 초대 배너는 같은 디자인 요소를 사용하고 남산서울타워만 상자 안에, 다른 세 랜드마크는 오른쪽 문구 아래에 배치한다. 1200×600 JPEG로 최적화하고 초대/공유 화면과 OG 이미지에 연결한다. OG 절대 주소는 lite/README.md에 기재된 GitHub Pages /tripoh/lite/ 경로 기준이며 실제 배포 후 카카오톡 미리보기 및 기기 설치 확인이 필요하다. PWA ID/start/scope, 기존 Firebase 및 권한은 변경하지 않는다. 앱 운영 배포 별도 승인 유지.

## TO-UX-004 최종 가로 이미지 확정 (2026-12-11 사용자 승인)
가로형 초대 이미지의 남산서울타워를 선물 상자 오른쪽 아래 구석으로 옮기고 내부 나머지 영역에 여백을 둔 최종 승인 이미지로 교체한다. 오른쪽 문구와 자유의 여신상·에펠탑·시드니 오페라하우스 배치는 유지한다. 원본 디자인을 1200×600 JPEG로 변환하여 기존 lite/icons/tripoh-invite.jpg 경로에 반영한다. 설치용 정사각형 아이콘과 PWA ID, start URL, scope는 변경하지 않는다. 공개 자산 캐시 버전을 v46-brand3으로 갱신한다. 실제 카카오톡 미리보기 갱신 및 운영 배포는 별도 확인 대상이다.


## TO-UX-005 — TripOh의 생명: 편리함·이해하기 쉬움·위트, 내부는 정교하고 꼼꼼하고 정확하게 (2026-12-12 사용자 확정)
이 원칙은 모든 신규 기능, 기존 기능 개편, 도움말, 공유 및 오프라인 화면과 개발 검토에 적용하는 최상위 제품 원칙이다.
- 편리함: 스마트폰에서 필요한 핵심 행동을 바로 할 수 있게 하고, 필수 입력과 터치를 줄인다. 안전한 기본값, 상황별 자동 추천, 사용자가 정한 설정 존중, 입력 보존, 되돌리기 및 접근성을 우선한다.
- 이해하기 쉬움: 일상적인 말과 실제 행동 중심의 버튼을 사용한다. 회계·서버·인증 전문용어 대신 구체적 결과를 알린다. 복잡한 설정은 짧은 질문과 예시로 나누고, 해당하는 후속 질문만 표시한다. 필수 설명은 숨기지 않되 상세 설명은 필요할 때 펼친다.
- 위트와 재미: 정상적인 여행 상황별로 미리 검토된 짧은 유머/따뜻한 표현을 여러 개 준비한다. 상황에 적합한 후보 중 무작위 선택하되 직전 표시 문구 반복을 피한다. 같은 화면 재렌더링이나 분 단위 갱신마다 문구를 바꾸지 않는다. 정상 화면·도움말·완료 축하 등에 보조 문구로 제공하고, 끄기 선택 및 정중한 기본 문구를 제공하는 설계를 권장한다. 네트워크 호출이나 유료 AI 서비스는 필요 없다. 금액·시간·환율·권한·저장 상태 및 안전 경고는 고정된 정확한 문구로 유지한다. 실패·분실·미확정 결제·정산 갈등·응급 상황에는 농담하지 않는다. 개인을 놀리거나 문화적 고정관념을 사용하지 않는다.
- 내부 정교함: 데이터 계약, 권한, 금액·환율 단위, 계산 검산, 시각·시간대, 중복 저장 방지, 동시 수정, 오프라인 미전송, 이력, 백업·복원, 구버전 호환 및 실패 복구를 꼼꼼히 검토한다. 미확인 상태를 확정으로 표현하지 않는다.
- 완료 판정: 사용자가 설명 없이 핵심 행동을 이해할 수 있는지, 작은 화면에서 편하게 조작할 수 있는지, 유머가 방해하지 않는지, 내부 계약과 계산이 정확하고 원본을 보호하는지 검토한다. 신규 변경 경로에 필요한 시험을 집중 수행하고 이미 통과한 동일 기준판의 반복 시험은 지양한다. UI 취향이 권한·공동 정산·원본 데이터에 영향을 주지 않도록 한다.
- 기존 TO-UX-001~004의 안전·브랜드 원칙 유지. 이 결정은 개발 기준 확정이며 운영 배포, 실제 Firebase 변경, 신규 유료 서비스를 승인하지 않는다.

### 선물 같은 여행 안내서
여행 전 설렘, 여행 중 편리함과 웃음, 여행 후 추억. 각 여행의 사람·일정·이야기·사진이 모여 세상에 하나뿐인 안내서가 된다. 새 기능의 존재보다 여행자의 실제 경험을 우선한다.


## 00_7 V47.0.1 audit — 2026-12-13
Rechecked TO-UX-001–005 against current travel home/detail, schedule editor/view, ledger/FX/group settings/settlement, notices/checks/cars, menu orders, member/share, backup, offline and preferences modules. This is source review plus existing browser evidence, not a complete visual/device audit. Preserve role, ledger calculation, database, and existing data contracts. Allow a blank schedule time (existing store and rules already support it); select blank time when adding within the untimed band; constrain new schedule day to trip duration while preserving existing out-of-range day for historical editing; move optional travel-stage override into existing collapsed place details. Participant count feedback and treasurer precheck precede draft save; essential permanent lock warning stays visible and longer context is expandable. Remove inaccurate development-only startup message, replace with concrete retry/preserve-local-data guidance. Existing tested layout fixes retained. No production changes. Remaining review includes actual complete rendered forms, empty/error cases, large-text controls, member/guest role-specific interactions, time-zone consistency outside the existing itinerary clock, and physical device acceptance. Do not claim all UI elements verified from code review alone.


## 00_7 sequential interaction audit — owner request 2026-12-13
Prefer one horizontal row for related controls (quantity, save; navigation; save/cancel where appropriate) without sacrificing accessible hit targets or large-text fallback. Same-trip next itinerary navigation reuses the already loaded data when no server change, editor or write is pending; different trips or detected changes retain existing read and safety gates. Do not claim measured seconds from tap/read counts. Short order save label with explicit accessible action name; narrow screen wraps only if needed. Browser sequence fixtures cover actual clicks on next itinerary from schedule and ledger, existing linked expense shortcut, and guest order controls at narrow width. Production data/rules unchanged. Further cross-role screen and performance scenarios remain pending.


## Approved 00_7 convenience development — 2026-12-13
Owner approved sequential schedule creation, schedule copy, and context-sensitive quick travel actions. New schedules only: explicit save+next awaits successful write and refresh, then opens a blank schedule on the same day with time unspecified; normal save remains. Copy only planned place/date/time/category/budget/address/phone/coordinates/memo/guide stage into a new editable form; never copy done, linked expense records, images, menu orders, IDs, leg overrides or alternate candidates. During ongoing trips show contextual map, authorized expense, existing photo panel and master-only visit completion. Existing safety/role checks and explicit saves preserved; no new services or production changes. Fast expense entry and bulk time adjustment are proposals only, not approved.
