---
title: Debezium이 DEFAULT 값에 백틱을 넣는 버그
topic: Debezium
links:
  - label: dbz#2254
    url: https://github.com/debezium/dbz/issues/2254
  - label: "PR #7701"
    url: https://github.com/debezium/debezium/pull/7701
draft: true
---

[어쩌다 발견했는지. 뭘 하다가 봤는지 한두 문장]

Debezium 3.6.0에서 아래 DDL을 넣으면

```
CREATE TABLE t (c VARCHAR(20) DEFAULT 'FROM RANK')
```

파서에 들어가기 전에 이렇게 바뀐다.

```
CREATE TABLE t (c VARCHAR(20) DEFAULT 'FROM `RANK`')
```

바뀐 것도 문법상 맞는 SQL이라 에러가 안 난다. 스키마 히스토리에 실제 DB와 다른 기본값이 남는다.

## 원인

`DdlNormalizer`는 따옴표를 먼저 처리하고, 그다음 예약어에 백틱을 붙인다. 두 번째 단계가 문장 전체에 `replaceAll`을 돌려서 문자열 안까지 건드렸다.

## 수정

따옴표를 처리하는 루프 안에서, 문자열과 주석 사이의 SQL에만 백틱을 붙이게 했다.

```diff
-        matcher.appendTail(normalized);
+        normalized.append(addBackticksToReservedKeywords(ddlContent.substring(lastEnd)));
 
-        String result = normalized.toString();
-        result = addBackticksToReservedKeywords(result);
```

main과 3.6에 들어갔다.

[해보고 느낀 점이나 삽질한 것. 없으면 안 써도 됨]
