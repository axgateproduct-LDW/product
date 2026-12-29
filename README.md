# 부품 재고 관리 (웹앱)

발주·입고·사용 기록으로 위치·제조사별 현재고를 계산하는 웹앱입니다.
이 저장소에는 앱 화면만 있습니다. 데이터는 비공개 저장소 `product-data`에 있고, 로그인 서버(Cloudflare Worker, `server/worker.js`)를 거쳐서만 읽고 씁니다.

## 로그인
- ID + 비밀번호로 로그인합니다. 처음 비밀번호는 0000이고, 첫 로그인 때 새 비밀번호(7자 이상, 영문 대·소문자, 특수문자)로 바꿉니다.
- 관리자는 목록·내보내기 → 사용자 ID 관리에서 비밀번호를 0000으로 초기화할 수 있습니다.

## 서버 (Cloudflare Worker `parts-inventory`)
- 코드: `server/worker.js` — 바꾸면 Cloudflare 대시보드의 Edit code에 붙여 넣고 Deploy.
- 설정값: GITHUB_TOKEN(비공개 저장소 Contents 읽기·쓰기 토큰, 만료 전에 새로 발급해 교체), SESSION_SECRET, DATA_REPO, ALLOWED_ORIGINS.

## 안드로이드 앱
`android/parts-inventory.apk` — 앱 화면은 이 사이트를 불러오므로 화면 수정은 재설치 없이 반영됩니다.
