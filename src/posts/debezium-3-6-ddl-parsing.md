---
title: Debezium 3.6.0 업그레이드하다 만난 DDL 파싱 버그
topic: Debezium
date: 2026-12-29
---

## GTID 롤백과 커넥터 장애

Debezium은 binlog를 어디까지 읽었는지 카프카의 offset 토픽(`offset.storage.topic`에 설정한 토픽, 보통 `connect-offsets`)에 저장해둔다. 기본은 binlog 파일 이름과 위치고, 데이터베이스가 GTID를 쓰면 GTID도 같이 저장한다. GTID는 트랜잭션마다 붙는 고유 번호다.

파일 위치는 서버마다 다르다. 데이터베이스가 다른 인스턴스로 바뀌면 어디서부터 읽어야 할지 알 수가 없다. GTID는 서버가 바뀌어도 그대로라 이어서 읽을 수 있다. 그래서 CDC를 운영에 내보내기 전에 GTID를 켜달라고 요청했다.

새벽 점검 시간에 데이터베이스 여러 대에 GTID를 켰다. 다른 데이터베이스는 괜찮았는데 메인 데이터베이스에서 복제가 깨졌다.

```
Cannot replicate anonymous transaction when @@GLOBAL.GTID_MODE = ON
```

anonymous transaction은 GTID가 없는 트랜잭션이다. 왜 났는지 궁금해서 나중에 도커로 MySQL 8.0.41 원본이랑 레플리카를 띄워서 재현해봤다.

| 상황 | 결과 |
|---|---|
| 레플리카가 밀린 상태에서 둘 다 `ON` | 같은 에러로 복제가 끊김 |
| `ON_PERMISSIVE`에서 다 따라잡은 뒤 둘 다 `ON` | 정상 |

원본이 `ON`이 되면 GTID 없는 트랜잭션은 레플리카로 안 보낸다. 레플리카가 아직 못 받은 게 남아 있으면 거기서 멈춘다. 그날도 레플리카가 다 따라오기 전에 켜져서 그랬던 것 같다.

재현할 때는 원본이랑 레플리카를 둘 다 `ON_PERMISSIVE`로 내리니까 다시 붙었다. 한쪽만 내리면 안 됐다. 점검 때는 남은 시간이 얼마 없어서 메인 데이터베이스만 GTID를 다시 롤백했다.

그 뒤에 offset을 확인하다가 이상한 걸 발견했다. 새로 들어오는 데이터에는 GTID가 없는데 offset에는 계속 찍히고 있었다.

```
{ file: "mysql-bin.000123", pos: 4567, gtids: "xxxxxxxx:1-8" }
```

커넥터 자체는 정상 동작을 하고 있었기 때문에 GTID가 자연스럽게 사라질 거라고 생각했다.

근데 안 사라졌다.. Debezium은 새 GTID가 오면 offset을 바꾸지만, 안 온다고 지우지는 않는다. 일주일쯤 뒤에 커넥터가 재시작되면서 죽었다.

Debezium은 재시작할 때 offset을 보고 어디부터 읽을지 정한다. 여기에 GTID가 있으면 [GTID만 확인하고 파일 위치는 안 본다](https://github.com/debezium/debezium/blob/v3.5.0.Final/debezium-connector-binlog/src/main/java/io/debezium/connector/binlog/jdbc/BinlogConnectorConnection.java#L444-L503). 데이터베이스는 이제 GTID를 안 쓰는데 예전 GTID로 이어서 읽으려고 하니 실패한 거다. 떠 있는 동안에는 offset을 다시 볼 일이 없어서 몰랐다.

offset은 카프카 토픽에 메시지로 저장된다. 그래서 `gtids`만 뺀 offset을 직접 만들어서 토픽에 넣었다.

```
전  { file: "mysql-bin.000123", pos: 4567, gtids: "xxxxxxxx:1-8" }
후  { file: "mysql-bin.000123", pos: 4567 }
```

같은 키로 넣으면 커넥터는 마지막 메시지를 읽는다. GTID가 없으니 파일 위치부터 이어서 읽었다.

## 3.6.0으로 업그레이드

한 달쯤 뒤에 3.6에 `gtid.ignore.on.recovery`라는 옵션이 [들어온 걸 봤다](https://github.com/debezium/dbz/issues/1385). 재시작할 때 GTID를 무시하고 파일 위치부터 읽게 해준다. 카프카에 직접 메시지를 넣어서 했던 걸 옵션 하나로 할 수 있는 거다. 평소에 켜둘 건 아니고, 또 터지면 쓰려고 3.5.0에서 3.6.0으로 올리기로 했다.

## dev에서 난 파싱 에러

운영에 적용하기 전에 dev에서 돌려보는데 이번엔 Debezium이 안 떴다. 코멘트에 따옴표가 들어간 테이블이 있었는데, 파보니까 이거였다.

```sql
CREATE TABLE `t1` (`c` int COMMENT '["A","B"]')
```

MySQL에서는 되는 DDL이고 3.5.0도 잘 읽는다. 3.6.0만 못 읽는다.

## 바뀐 MySQL 문법

binlog의 변경 데이터만으로는 테이블 구조를 다 알 수 없다. 그래서 Debezium은 DDL을 직접 파싱해서 테이블 구조를 알아낸다. 이때 쓰는 MySQL 문법 파일이 3.6.0에서 통째로 바뀌었다.

원래 쓰던 건 Positive Technologies가 MySQL 문서를 보고 만든 문법이다. 이게 문법 저장소에서 [폐기 예정이 됐고](https://github.com/antlr/grammars-v4/issues/4429), MySQL이 거부하는 SQL을 통과시키기도 했다. 그래서 MySQL을 만드는 Oracle 쪽 문법으로 [갈아탔다](https://debezium.io/blog/2026/05/10/mysql-grammar-migration/).

근데 더 정확한 걸로 바꿨는데 왜 멀쩡한 DDL을 못 읽지?

## 큰따옴표와 ANSI_QUOTES

MySQL에서 `"abc"`는 `sql_mode`에 따라 뜻이 달라진다. 기본은 문자열이고, `ANSI_QUOTES`를 켜면 테이블이나 컬럼 이름이 [된다](https://dev.mysql.com/doc/refman/8.4/en/sql-mode.html#sqlmode_ansi_quotes).

새 문법은 둘 다 읽을 줄 안다. 그런데 문법이랑 같이 복사해 온 클래스에 모드가 박혀 있었다.

```java
this.sqlModes = SqlModes.sqlModeFromString("ANSI_QUOTES");
```

이러면 `COMMENT "x"`에서 `"x"`를 이름으로 보니까 파싱이 안 된다. 그래서 파싱하기 전에 `"x"`를 `'x'`로 바꿔주는 `DdlNormalizer`가 들어갔다. 담당자가 쓴 [글](https://debezium.io/blog/2026/05/10/mysql-grammar-migration/)을 보면 문법을 예외 처리로 지저분하게 만드는 것보다 앞에서 바꿔주는 게 낫다고 봤다.

## DdlNormalizer 버그

바꾸는 건 정규식으로 한다. 이 정규식이 큰따옴표랑 백틱은 아는데 작은따옴표를 몰랐다. 그래서 작은따옴표 안에 있는 `"A"`까지 바꿔버렸다.

```
전  COMMENT '["A","B"]'
후  COMMENT '['A','B']'
```

문자열이 중간에 끊기니까 당연히 파싱이 안 된다. 헷갈리는 건 에러에도 바뀐 DDL이 찍힌다는 거다. 메시지만 보면 원래 DDL이 이상한 것처럼 보인다.

원래 DDL을 그대로 새 문법에 넣으면 통과한다. 안 건드렸으면 됐을 DDL이다..

[이슈](https://github.com/debezium/dbz/issues/2224)를 올리고, 원인을 찾아서 PR을 올려도 되냐고 물었다. 그런데 같은 버그가 다른 이슈로도 올라와 있어서 메인테이너가 그쪽으로 [PR](https://github.com/debezium/debezium/pull/7682)을 올렸다. 3.6.1부터는 괜찮다. 3.6.0에서는 `ddl.parser.type=legacy`로 옛날 파서를 쓰면 되는데, 이 옵션은 나중에 없어진다고 한다.

## 백틱 버그

파다 보니 하나 더 나왔다. `DdlNormalizer`는 `RANK` 같은 예약어가 이름으로 쓰이면 백틱도 붙여준다. 근데 이것도 문자열 안인지 안 본다.

```
전  DEFAULT 'FROM RANK'
후  DEFAULT 'FROM `RANK`'
```

이건 에러도 안 난다. 바뀐 것도 멀쩡한 SQL이라 파싱은 되고, 기본값만 틀리게 들어간다.

앞의 수정이 들어간 뒤에도 이건 그대로였다. 그래서 [이슈](https://github.com/debezium/dbz/issues/2254)를 올리고, 문자열이랑 주석은 빼고 백틱을 붙이게 고쳐서 [PR](https://github.com/debezium/debezium/pull/7701)을 올렸다. main이랑 3.6에 들어갔다.

결국 둘 다 SQL을 정규식으로 고치면서 지금 문자열 안인지 안 봐서 생긴 버그였다.
