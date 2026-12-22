# 부품 재고 관리 (웹앱)

발주·입고·사용 기록으로 위치·제조사별 현재고를 계산하는 웹앱입니다.
데이터는 이 저장소의 `data.json` 하나에 저장되고, 저장할 때마다 커밋이 남습니다.

> ⚠ 공개 저장소에서는 `data.json`(단가·거래처·사용처 포함)을 **인터넷의 누구나 볼 수 있습니다.**
> 숨겨야 하면 저장소를 비공개로 바꾸세요. 앱은 그대로 동작하지만, 비공개 저장소에서 Pages를 쓰려면 유료 요금제가 필요합니다.

## 1. 저장소 만들기
1. GitHub에서 **New repository** → 이름 예: `parts-inventory` → Public → Create.
2. **Add file → Upload files**로 아래 파일 6개를 올리고 Commit합니다.
   `index.html`, `data.json`, `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png`

## 2. 웹앱 주소 열기 (GitHub Pages)
1. 저장소 **Settings → Pages**를 엽니다.
2. Source를 **Deploy from a branch**로, Branch를 **main / (root)**로 고르고 Save합니다.
3. 1~2분 뒤 `https://<계정>.github.io/parts-inventory/` 주소가 열립니다.
   이 주소로 열면 저장소 연결이 자동으로 잡힙니다.
4. 앱으로 설치하는 방법
   - PC(Chrome·Edge): 주소창 오른쪽의 설치 아이콘을 누릅니다.
   - 휴대폰: 브라우저 메뉴에서 **홈 화면에 추가**를 누릅니다.

## 3. 저장용 토큰 넣기 (PC마다 한 번)
토큰 없이도 보기는 됩니다. 입력·수정하려면 토큰이 필요합니다.

**저장소 주인 계정**은 세밀한 권한을 줄 수 있는 Fine-grained 토큰을 씁니다.
1. GitHub 오른쪽 위 프로필 → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
2. Repository access: **Only select repositories** → 이 저장소를 고릅니다.
3. Permissions → Repository permissions → **Contents: Read and write**를 고릅니다.
4. 만료일을 정하고 Generate합니다.

**다른 사용자**는 Classic 토큰을 씁니다. 남의 개인 저장소에는 Fine-grained 토큰을 쓸 수 없기 때문입니다.
1. 저장소 주인이 **Settings → Collaborators**에서 그 사람의 GitHub 계정을 초대하고, 초대받은 사람이 수락합니다.
2. 그 사람이 **Personal access tokens → Tokens (classic) → Generate new token** → scope **public_repo**만 체크해서 만듭니다.

토큰을 만든 뒤 앱에서 넣습니다.
1. 앱의 **목록·내보내기 → 깃허브 연결 → 연결 설정 열기**(또는 화면 오른쪽 위 상태 글씨)를 누릅니다.
2. 토큰을 붙여 넣고 **연결 확인 후 저장**을 누릅니다.

토큰은 그 PC의 브라우저에만 저장됩니다. 공용 PC에는 넣지 마세요.

## 동작 방식
- 저장할 때마다 최신 `data.json`을 받아 내 변경을 얹은 뒤 커밋합니다.
  두 사람이 동시에 저장해도 서로의 기록을 지우지 않습니다. 같은 행을 동시에 고치면 나중에 저장한 쪽이 남습니다.
- 다른 사람이 고친 내용은 30초마다(토큰이 없으면 3분마다), 그리고 앱 창으로 돌아올 때 자동으로 불러옵니다.
- 인터넷이 끊기면 고친 내용을 그 PC에 보관했다가, 연결되면 저장합니다. 화면 오른쪽 위에 "저장 대기 n건"으로 표시됩니다.
- 로그인 ID는 누가 입력했는지 기록하는 용도입니다. 실제 저장 권한은 깃허브 토큰이 정합니다.
- 변경 이력은 저장소의 **Commits** 또는 `data.json`의 History에서 볼 수 있습니다. 잘못 고친 것도 거기서 되돌릴 수 있습니다.

## 안드로이드 앱 (APK)
`android/parts-inventory.apk`를 휴대폰에서 받아 설치하면 위 웹앱 주소를 앱 화면으로 엽니다.
- 설치할 때 "출처를 알 수 없는 앱" 허용이 필요할 수 있습니다.
- 앱 화면은 깃허브 Pages에서 불러오므로, 웹앱을 고치면 APK를 다시 설치하지 않아도 바로 반영됩니다.
- 백업 파일·엑셀 파일은 휴대폰의 **다운로드** 폴더에 저장됩니다.
- APK를 새로 만들 때는 처음 서명에 쓴 키(parts.keystore)가 있어야 기존 앱 위에 업데이트로 설치됩니다. 키는 저장소에 올리지 말고 따로 보관하세요.
