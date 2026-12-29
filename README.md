# jun-su-lee.github.io

## 로컬 실행

Node.js 22.23.4 이상이 필요합니다.

```sh
npm install
npm run dev
```

http://localhost:4321 에서 봅니다.

## 글 추가

`src/posts/`에 Markdown 파일을 만듭니다. 파일 이름이 주소가 됩니다. (`my-post.md` → `/posts/my-post/`)

```md
---
title: 제목
topic: 주제
version: 1
date: 2026-01-31
links:
  - label: "PR #1"
    url: https://example.com
draft: true
---

본문
```

`version`은 글 번호입니다. 0부터 시작하고, 새 글에는 지금까지 쓴 가장 큰 번호보다 1 큰 값을 적습니다. 글을 숨기거나 지워도 다른 글의 번호는 바꾸지 않습니다. 목록은 번호가 큰 글이 위에 옵니다.

`draft: true`인 글은 `npm run dev`에서만 보이고 빌드 결과에는 나오지 않습니다. 공개할 글은 `date`를 채우고 `draft`를 지웁니다. `links`는 없어도 됩니다.
