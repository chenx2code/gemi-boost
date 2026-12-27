<div align="center">
  <img src="https://raw.githubusercontent.com/chenx2code/gemi-boost/master/icons/icon128.png" width="100" alt="GemiBoost Logo" />
  <h1>GemiBoost</h1>
  <p><b>Google Gemini 대화 목차, Markdown / ZIP 다운로드, Obsidian 내보내기</b></p>
  <p><a href="README.md">English</a> · <a href="README_zh.md">简体中文</a> · <a href="README_zh-TW.md">繁體中文</a> · <a href="README_ja.md">日本語</a> · 한국어</p>
  <p>
    <a href="https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke?utm_source=github&utm_medium=referral&utm_campaign=readme_ko"><img src="https://badgen.net/chrome-web-store/v/apnjhdjmlcocophebheeobmbccblnmke?icon=chrome" alt="Chrome Web Store Version" /></a>
    <a href="https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp"><img src="https://badgen.net/edge-addons/v/mbkfokmdjdchlhfdlflkhljlocdidahp?icon=https%3A%2F%2Fapi.iconify.design%2Fbi%2Fbrowser-edge.svg%3Fcolor%3Dwhite" alt="Microsoft Edge Add-ons Version" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPLv3-blue.svg" alt="License: GPL v3" /></a>
    <a href="PRIVACY.md"><img src="https://img.shields.io/badge/Privacy-Local--Only-green.svg" alt="Privacy Policy" /></a>
  </p>
</div>

---

**GemiBoost**는 Google Gemini(`gemini.google.com`)의 사용성을 높여 주는 브라우저 확장 프로그램입니다. Google Chrome, Microsoft Edge 및 기타 Chromium 기반 브라우저와 호환되며, 긴 대화를 한눈에 탐색할 수 있는 접고 펼 수 있는 사이드바 목차, 전체 대화 기록 동기화, 업로드 파일·Gemini 생성 이미지/오디오/동영상 및 Canvas가 포함된 Markdown / ZIP 전체 다운로드, 원클릭 Obsidian 내보내기(로컬 보관함에 직접 저장 및 전용 ZIP), 백그라운드 응답 완료 알림 기능을 제공합니다.

---

## 주요 기능

### 1. 대화 목차 및 빠른 탐색

대화 화면 오른쪽에 접고 펼 수 있는 Material Design 3 사이드바 목차(Gemini 라이트/다크 테마 자동 적응)를 제공해, 긴 대화에서 이전 프롬프트를 찾느라 끝없이 스크롤하는 번거로움을 덜어 줍니다.

* **사이드바 목차 패널:** 상단 툴바의 목록 아이콘을 클릭하면 사이드바가 열리며, 번호가 붙은 사용자 프롬프트 미리보기가 시간순으로 표시되고 현재 보고 있는 위치가 실시간으로 강조 표시됩니다.
* **스마트 첨부 파일 배지:** 이미지(원본 파일명 자동 복원), PDF, 코드 파일 및 GitHub 저장소, 스프레드시트와 문서, 폴더, 오디오/동영상, 압축 파일, 인용 텍스트 등 다양한 첨부 유형을 색상 아이콘과 배지로 깔끔하게 구분해 표시합니다.
* **부드러운 스크롤과 정확한 위치 이동:** 목차 항목을 클릭하면 해당 대화나 첨부 파일로 부드럽게 스크롤되며, 이전 대화가 아직 DOM에 로드되지 않은 경우에도 자연스럽게 불러온 뒤 강조 표시와 함께 정확하게 자리 잡습니다.
* **전체 대화 기록 동기화 및 캐싱:** 목차 헤더의 동기화 아이콘을 클릭하면 긴 대화에서 지연 로드(가상화)된 이전 대화를 모두 자동으로 불러옵니다(다시 클릭해 취소 가능). 동기화된 목차는 Google 계정별로 로컬에 캐싱되어 다시 방문할 때 즉시 복원됩니다.

---

### 2. Markdown 및 ZIP 전체 다운로드(미디어·파일·Canvas 포함)

깔끔한 `.md` 파일 다운로드는 물론, **업로드한 파일, Gemini가 생성한 이미지/오디오/동영상 및 Canvas**까지 함께 로컬 `.zip`으로 묶어 저장할 수 있으며 코드 블록, 표, LaTeX 수식을 그대로 보존합니다.

* **원클릭 일괄 다운로드:** 목차 헤더의 다운로드 아이콘을 클릭하면 현재 읽기 위치를 유지한 채 이전 대화 기록을 자동으로 동기화합니다. 기본으로 켜져 있는 '**첨부파일 (ZIP)**'(확장 설정에서 끌 수 있음)을 통해 업로드 파일(이미지, PDF, 문서, 코드 등), Gemini 생성 이미지/오디오/동영상, Canvas(`.md`와 `.html` 모두 `assets/` 아래 독립 파일로 저장되며 일반 ZIP 다운로드에서는 링크로 참조, Obsidian 내보내기에서는 문서형 `.md`를 임베드 구문으로 참조)를 `<대화 제목>.zip`으로 묶어 저장합니다. 텍스트만 있는 대화는 자동으로 ZIP 압축을 건너뛰고 단일 `.md` 파일로 다운로드됩니다.
* **필요 시 이미지 저장 권한 허용:** 오디오/동영상, 이미지가 아닌 업로드 파일, Canvas는 추가 권한 없이 로컬에 묶어 저장할 수 있습니다. Gemini 생성 이미지 및 일부 Google 호스팅 업로드 이미지를 임시 외부 링크 대신 로컬에 함께 저장하려면, 확장 설정의 '**첨부파일 (ZIP)**' 아래에 있는 '**허용**'을 한 번 클릭하세요(허용하지 않아도 외부 링크가 유지된 상태로 정상 다운로드됩니다).
* **제목 수준 자동 조정:** Typora, VS Code, Obsidian에서 문서 아웃라인 구조가 흐트러지지 않도록 AI 응답 내부의 제목을 자동으로 3단계(`###`) 이하로 조정합니다. 코드 블록 내부의 `#` 주석은 변경하지 않고 그대로 유지합니다.
* **유연한 설정 옵션:** 설정 팝업에서 프롬프트 번호(예: `## 1. <프롬프트 내용>`), 원본 대화 URL, 현재 Google 계정 이메일, 첨부파일 ZIP 묶기 여부를 자유롭게 켜고 끌 수 있습니다. 여러 장의 이미지나 파일도 질문별로 보기 좋게 묶어 정리합니다.
* **명확한 저장 기준(로컬 저장 vs 외부 링크):** 브라우저 안정성을 위해 단일 파일 최대 **80 MB**, 1회 다운로드·내보내기 전체 첨부파일 합계 최대 **400 MB**로 제한됩니다(초과 항목은 건너뛰고 안내 또는 원본 링크를 남깁니다). Google 드라이브, Docs, Sheets, Slides 등의 클라우드 파일은 원본 링크 참조로 유지됩니다.

---

### 3. Obsidian 원클릭 내보내기(로컬 보관함에 직접 저장 & 전용 ZIP)

순수 텍스트를 빠르게 보내거나, **업로드한 파일·Gemini 생성 이미지/오디오/동영상 및 Canvas**를 포함한 대화 전체를 Obsidian 보관함에 바로 정리할 수 있습니다.

* **세 가지 원활한 내보내기 방식:**
  * **로컬 보관함에 직접 저장(권장):** 로컬 Obsidian 보관함 폴더를 한 번 연결해 두면 `<노트>.md`와 `./assets/<노트>/`를 지정한 폴더에 바로 저장하며, 완료 후 원클릭 '**Obsidian에서 열기**'를 지원합니다. 로컬 폴더가 연결된 상태에서는 텍스트만 있는 대화도 보관함에 직접 저장됩니다.
  * **Obsidian 전용 ZIP(압축 해제 후 바로 사용):** macOS iCloud 보관함, 시스템 보호 폴더 또는 로컬 폴더 직접 저장을 지원하지 않는 브라우저용 방식입니다. 일반 ZIP 다운로드가 바깥쪽에 `<대화 제목>/` 폴더를 한 겹 더 감싸는 것과 달리, Obsidian 전용 ZIP은 압축을 풀어 대상 노트 폴더에 그대로 넣기만 하면 별도 정리 없이 직접 저장과 동일한 구조로 바로 연결됩니다(첨부파일이 없고 로컬 폴더가 미연결된 경우 단일 파일 ZIP을 만들지 않고 `obsidian://new`로 바로 엽니다).
  * **`obsidian://` URI(순수 텍스트):** 로컬 폴더가 연결되지 않은 상태에서 '**첨부파일 포함**'이 꺼져 있거나 첨부파일이 없는 경우, 공식 `obsidian://new` 클립보드 경유 방식(Obsidian 1.7.2 이상)으로 별도 설정 없이 노트를 열 수 있으며 설정에서 대상 보관함 이름도 지정할 수 있습니다(비워 두면 현재 열려 있는 보관함에 저장).
* **중복 내보내기 정책(업데이트 vs 사본):** 모든 Obsidian 내보내기에서는 YAML Frontmatter에 `chat_id`가 기록됩니다. 로컬 보관함에 직접 저장할 때 같은 폴더로 다시 내보내면 동일 대화 여부를 자동으로 판별하여 '**업데이트**'(`<노트>.md`를 제자리에서 전체 덮어쓰기) 또는 '**사본**'(` (2)`, ` (3)`을 자동 부여해 이전 기록 보존)을 선택할 수 있습니다. 이미 Obsidian에서 수동 메모, 사용자 지정 태그, 백링크를 추가했다면 편집 내용이 덮어쓰이지 않도록 '**사본**'을 선택하거나 제목을 변경해 주세요. 다른 대화가 우연히 같은 제목을 사용하더라도 덮어쓰지 않고 자동으로 번호가 붙은 사본으로 저장됩니다.
* **제목·폴더 지정 및 무음 내보내기:** 내보내기 창에서 노트 제목, 저장 폴더(예: `Gemini` 또는 `Work/AI`), 최근 폴더 항목을 자유롭게 선택할 수 있습니다. '**설정을 기억하고 다시 묻지 않기**'를 체크하거나 설정에서 '**내보내기 전 매번 확인**'을 끄면 다음부터 한 번에 무음 내보내기가 실행됩니다.
* **내장 내보내기 가이드:** 확장 설정의 'Obsidian 설정' 옆 `?` 버튼 또는 저장 제한 알림의 '**자세히 알아보기**'를 통해 인터넷 연결 없이도 폴더 구조, 권한 동작 및 문제 해결 방법을 언제든 확인할 수 있습니다.

---

### 4. 스마트 백그라운드 데스크톱 알림

긴 응답이나 깊은 추론 작업을 기다리는 동안 안심하고 다른 탭에서 작업할 수 있습니다. 모델 응답이 끝나면 OS 기본 데스크톱 알림으로 즉시 알려 줍니다.

* **응답 완료 알림:** 모델 응답이 완료되면 데스크톱 알림을 표시합니다. 알림을 클릭하면 해당 브라우저 창과 대화 탭으로 바로 이동합니다.
* **작업 방해 없는 스마트 알림 제어:** 탭이 숨겨져 있거나 비활성화된 상태(다른 탭으로 전환, 창 최소화, 최근 상호작용이 없는 다른 창에서 작업 등)에서만 작동합니다. 현재 대화를 보고 있는 동안에는 방해하지 않습니다.
* **대화 제목 표시:** 알림에 현재 대화 제목이 함께 표시되어 여러 대화를 동시에 진행할 때도 어떤 작업이 끝났는지 한눈에 파악할 수 있습니다.

---

### 5. 맞춤형 설정

브라우저 툴바의 확장 프로그램 아이콘을 클릭하면 설정 팝업이 열리며, 모든 변경 사항이 즉시 자동 저장됩니다(영어, 중국어 간체, 중국어 번체, 일본어, 한국어 지원).

* **내보내기 설정:** '대화 링크', '계정 이메일', '프롬프트 번호' 및 '**첨부파일 (ZIP)**'(기본 켜짐)을 켜고 끌 수 있으며, 필요 시 Google 호스팅 이미지의 로컬 다운로드 권한을 허용할 수 있습니다.
* **알림 설정:** 백그라운드 응답 완료 시 '데스크톱 알림' 사용 여부를 켜고 끕니다.
* **Obsidian 설정:** '**내보내기 전 매번 확인**' 및 '**첨부파일**' 전환, 기본 노트 폴더 설정, 로컬 보관함 연결 관리 또는 Obsidian ZIP 모드 전환, URI 모드에서 저장할 보관함 이름 지정(비워 두면 현재 보관함 사용), '**기존 노트가 있을 때**'(업데이트 / 사본) 기본 정책 설정, 그리고 `?` 아이콘으로 내장 가이드를 열 수 있습니다.

---

## 설치 방법

이 확장 프로그램은 **Google Chrome**과 **Microsoft Edge**를 공식 지원하며, Brave·Arc 등 기타 Chromium 기반 브라우저에서도 정상적으로 작동합니다.

### 방법 1: 공식 스토어에서 설치(권장)

개발자 모드를 켤 필요 없이 가장 간편하게 설치할 수 있으며, 스토어를 통한 **자동 백그라운드 업데이트**를 지원합니다.

* **Google Chrome:** [Chrome 웹 스토어](https://chromewebstore.google.com/detail/apnjhdjmlcocophebheeobmbccblnmke?utm_source=github&utm_medium=referral&utm_campaign=readme_ko)로 이동해 **Chrome에 추가**를 클릭합니다.
* **Microsoft Edge:** [Microsoft Edge 추가 기능](https://microsoftedge.microsoft.com/addons/detail/mbkfokmdjdchlhfdlflkhljlocdidahp)으로 이동해 **가져오기**를 클릭합니다.

설치 후 브라우저 툴바 오른쪽 상단의 확장 프로그램(퍼즐 모양) 아이콘을 클릭하고, **Google Gemini 대화 목차...**를 고정해 두면 언제든 빠르게 설정을 열 수 있습니다.

---

### 방법 2: Release에서 수동 설치(오프라인 환경)

공식 스토어에 접속할 수 없거나 수동으로 버전을 관리하려는 경우 ZIP 패키지로 직접 설치할 수 있습니다.

1. **ZIP 파일 다운로드:**
   [Releases 페이지](https://github.com/chenx2code/gemi-boost/releases)에서 최신 릴리스의 `gemi-boost-vX.X.X.zip` 파일을 다운로드합니다.
2. **압축 해제:**
   다운로드한 `.zip` 파일의 압축을 지정한 로컬 폴더에 풉니다(설치 후에는 해당 폴더를 이동하거나 삭제하지 마세요).
3. **브라우저에서 확장 프로그램 로드:**
   * Chrome(`chrome://extensions/`) 또는 Edge(`edge://extensions/`)를 엽니다.
   * **개발자 모드** 스위치를 켭니다(Chrome은 오른쪽 상단, Edge는 왼쪽 메뉴).
   * Chrome에서는 '**압축해제된 확장 프로그램을 로드합니다.**', Edge에서는 '**압축 풀린 파일 로드**' 버튼을 클릭합니다.
   * 2단계에서 압축을 푼 폴더(`manifest.json` 파일이 들어 있는 폴더)를 선택합니다.
4. **툴바에 고정:**
   브라우저 툴바의 확장 프로그램(퍼즐 모양) 아이콘을 클릭하고 **Google Gemini 대화 목차...** 옆의 고정(압정) 아이콘을 눌러 툴바에 고정합니다.

---

### 방법 3: 소스코드에서 직접 로드(개발자용)

1. **저장소 클론:**
   ```bash
   git clone https://github.com/chenx2code/gemi-boost.git
   ```
2. **확장 프로그램 로드:**
   방법 2의 3단계와 동일하게 `chrome://extensions/`(또는 `edge://extensions/`)에서 클론한 프로젝트 루트 폴더를 선택해 로드합니다.

---

## 자주 묻는 질문(FAQ) 및 알려진 제한 사항

* **긴 대화에서 다운로드, 내보내기 또는 동기화에 시간이 잠시 걸리는 이유는 무엇인가요?**
  Google Gemini는 긴 대화의 이전 기록을 지연 로드(가상화)해 초기에는 최근 메시지만 표시합니다. 다운로드, 내보내기 또는 동기화를 실행하면 GemiBoost가 자동으로 위쪽으로 스크롤해 이전 대화를 모두 불러온 뒤 동기화된 목차를 로컬에 캐싱하므로, 이후 작업은 빠르게 처리됩니다.

* **macOS iCloud 보관함이나 시스템 보호 폴더에 직접 저장할 수 없으면 어떻게 하나요?**
  Chromium 기반 브라우저의 보안 정책에 따라 iCloud Drive나 시스템 보호 폴더에는 확장 프로그램이 직접 저장할 수 없습니다. 보관함을 옮길 필요 없이 알림에서 '**이번만 ZIP 다운로드**' 또는 '**앞으로 항상 ZIP 사용**'을 선택한 뒤, Obsidian 전용 ZIP을 압축 해제해 노트 폴더에 넣으면 직접 저장과 동일한 결과를 얻을 수 있습니다.

* **일부 이미지, 대용량 파일 또는 Google 드라이브 파일이 함께 다운로드되지 않는 이유는 무엇인가요?**
  확장 설정의 '**첨부파일 (ZIP)**' 아래에서 '**허용**'을 클릭했는지 확인해 주세요. 단일 파일 **80 MB** 초과 또는 1회 전체 첨부파일 합계 **400 MB**를 초과하면 건너뛰고 안내 또는 링크로 남깁니다. Google 드라이브, Docs, Sheets, Slides는 클라우드 리소스이므로 원본 링크만 유지됩니다.

* **`.html` 형식의 Canvas가 Obsidian에 표시되지 않거나 미리 볼 수 없으면 어떻게 하나요?**
  Obsidian **설정 → 파일 및 링크**에서 '**모든 파일 확장명 인식**'을 켜 주세요. Obsidian 탭 안에서 인터랙티브 HTML을 바로 미리 보려면 커뮤니티 플러그인 **Local Web Page Viewer**를 함께 사용하는 것을 권장합니다.

* **'Obsidian으로 내보내기' 또는 'Obsidian에서 열기'를 클릭했는데 Obsidian이 열리지 않나요?**
  PC에 **Obsidian 데스크톱 앱**(v1.7.2 이상)이 설치되어 있는지, 브라우저가 `obsidian://` 프로토콜 실행 권한 창을 차단하지 않았는지, 그리고 로컬 보관함에 직접 저장하는 모드에서는 해당 보관함 폴더를 Obsidian 앱에서 한 번 이상 열어 등록했는지 확인해 주세요.

* **브라우저 호환성 안내:**
  **Google Chrome**과 **Microsoft Edge**를 공식 지원하며 Brave, Arc 등 대부분의 Chromium 기반 브라우저에서도 정상적으로 작동합니다. Firefox, Safari 등 Chromium 기반이 아닌 브라우저는 아직 공식 지원하지 않습니다.

* **Google Gemini UI 변경에 따른 영향:**
  이 확장 프로그램은 Google Gemini의 프런트엔드 DOM 구조와 네트워크 응답을 기반으로 작동합니다. Google 측의 대규모 UI 개편이 이루어질 경우 버튼 위치나 목차 분석에 영향을 받을 수 있습니다. 문제가 발생할 경우 Issue를 남겨 주시면 빠르게 업데이트하겠습니다.

---

## 라이선스

이 프로젝트의 소스코드는 [GNU General Public License v3.0 (GPL-3.0)](LICENSE) 라이선스를 따릅니다.

**GemiBoost** 이름, 로고 및 `icons/` 내 모든 시각 자산은 **All Rights Reserved**로 GPL-3.0 적용 대상에서 제외됩니다. 파생 버전을 배포할 때는 자체 이름과 아이콘으로 교체해 주세요(자세한 내용은 [`icons/LICENSE`](icons/LICENSE) 참조).
