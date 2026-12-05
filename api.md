<h1 id="x-api">x API v1.0.0</h1>

> Scroll down for code samples, example requests and responses. Select a language for code samples from the tabs above or the mobile navigation menu.

# Authentication

* API Key (SessionCookieAuth)
    - Parameter Name: **__Host-access**, in: cookie. ログインで発行するアクセストークン（JWT、15 分）の Cookie（`__Host-access`、HttpOnly）。ブラウザが自動で送る。
期限が切れたら、auth ミドルウェアがリフレッシュトークン（`__Host-refresh`、30 日）で両方を出し直す。
検証は `src/api/middleware` の auth が行う。公開する op は `@useAuth(NoAuth)` で外す。

<h1 id="x-api-auth">auth</h1>

## createUser

<a id="opIdcreateUser"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/signup \
  -X POST \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -d '{
    "username": "alice",
    "fullName": "Alice",
    "email": "alice@example.com",
    "password": "secret123"
  }'
```

`POST /auth/signup`

新規登録。ユーザーを作成し、2 段階認証の設定に進む（ログインは設定が終わってから）。
同じ IP アドレスから 60 秒に 5 回を超えると 429。

> Body parameter

```json
{
  "username": "alice",
  "fullName": "Alice",
  "email": "alice@example.com",
  "password": "secret123"
}
```

<h3 id="createuser-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|body|body|[CreateUserRequest](#schemacreateuserrequest)|true|none|
|» username|body|object|true|ユーザー名|
|» fullName|body|object|true|表示名|
|» email|body|object|true|メールアドレス|
|» password|body|object|true|パスワード|

> Example responses

> 201 Response

```json
{
  "step": "verify"
}
```

> 409 Response

```json
{
  "type": "/problems/conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "リソースの現在の状態と衝突しています。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 429 Response

```json
{
  "type": "/problems/too-many-requests",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "試行が多すぎます。しばらく待ってから再度お試しください。",
  "instance": "/api/auth/login"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createuser-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|201|Created|次の手順（setup）。2 段階目の Cookie（__Host-mfa）を発行する。ログインは 2 段階認証の設定が終わってから|[TwoFactorChallenge](#schematwofactorchallenge)|
|409|Conflict|409 Conflict（`application/problem+json`）|[ConflictProblem](#schemaconflictproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|429|Too Many Requests|429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける|[TooManyRequestsProblem](#schematoomanyrequestsproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="success">
This operation does not require authentication
</aside>

## createSession

<a id="opIdcreateSession"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/login \
  -X POST \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -d '{
    "username": "alice",
    "password": "secret123"
  }'
```

`POST /auth/login`

ログインの 1 段階目（パスワード）。合っていれば、2 段階認証の設定（未設定のとき）かコードの入力に進む。
同じ IP アドレスとユーザー名で 60 秒に 10 回、同じ IP アドレスで 100 回を超えると 429。

> Body parameter

```json
{
  "username": "alice",
  "password": "secret123"
}
```

<h3 id="createsession-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|body|body|[CreateSessionRequest](#schemacreatesessionrequest)|true|none|
|» username|body|object|true|ユーザー名|
|» password|body|object|true|パスワード|

> Example responses

> 200 Response

```json
{
  "step": "verify"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 429 Response

```json
{
  "type": "/problems/too-many-requests",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "試行が多すぎます。しばらく待ってから再度お試しください。",
  "instance": "/api/auth/login"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createsession-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|次の手順（setup か verify）。2 段階目の Cookie（__Host-mfa、10 分）を発行する|[TwoFactorChallenge](#schematwofactorchallenge)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|429|Too Many Requests|429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける|[TooManyRequestsProblem](#schematoomanyrequestsproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="success">
This operation does not require authentication
</aside>

## deleteSession

<a id="opIddeleteSession"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/logout \
  -X POST \
  -H 'Accept: application/problem+json'
```

`POST /auth/logout`

ログアウト。セッションを無効にする（冪等）。

> Example responses

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

<h3 id="deletesession-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|204|No Content|ログアウトした（本文なし）。Cookie のセッションを消す|None|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|

<aside class="success">
This operation does not require authentication
</aside>

## createTotpSetup

<a id="opIdcreateTotpSetup"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/totp/setup \
  -X POST \
  -H 'Accept: application/json'
```

`POST /auth/totp/setup`

2 段階認証の設定を始める（まだ設定していないとき）。新しい秘密の値を作り、認証アプリに登録する情報を返す。
2 段階目の Cookie（__Host-mfa、手順 setup）が必要。すでに設定済みなら 409。

> Example responses

> 200 Response

```json
{
  "secret": "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
  "uri": "otpauth://totp/X%20%E3%82%AF%E3%83%AD%E3%83%BC%E3%83%B3:alice?issuer=X%20%E3%82%AF%E3%83%AD%E3%83%BC%E3%83%B3&secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&algorithm=SHA1&digits=6&period=30"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 409 Response

```json
{
  "type": "/problems/conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "リソースの現在の状態と衝突しています。",
  "instance": "/api/posts"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createtotpsetup-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[TotpSetup](#schematotpsetup)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|409|Conflict|409 Conflict（`application/problem+json`）|[ConflictProblem](#schemaconflictproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="success">
This operation does not require authentication
</aside>

## createTotpEnrollment

<a id="opIdcreateTotpEnrollment"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/totp/confirm \
  -X POST \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -d '{
    "code": "123456"
  }'
```

`POST /auth/totp/confirm`

2 段階認証の設定を終える。認証アプリのコードが正しければ有効にし、リカバリーコードを返してログインさせる。
2 段階目の Cookie（手順 setup）が必要。コードが違えば 401、1 人のユーザーで 60 秒に 10 回を超えると 429。

> Body parameter

```json
{
  "code": "123456"
}
```

<h3 id="createtotpenrollment-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|body|body|[ConfirmTotpRequest](#schemaconfirmtotprequest)|true|none|
|» code|body|object|true|認証アプリに表示された 6 桁のコード|

> Example responses

> 200 Response

```json
{
  "user": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "email": "alice@example.com",
    "profileImg": null,
    "coverImg": null,
    "bio": "",
    "link": ""
  },
  "recoveryCodes": [
    "ABCD-EFGH-IJKL-MNOP",
    "QRST-UVWX-YZ23-4567"
  ]
}
```

> 400 Response

```json
{
  "type": "/problems/bad-request",
  "title": "Bad Request",
  "status": 400,
  "detail": "本文を入力するか画像を添付してください",
  "instance": "/api/posts"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 429 Response

```json
{
  "type": "/problems/too-many-requests",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "試行が多すぎます。しばらく待ってから再度お試しください。",
  "instance": "/api/auth/login"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createtotpenrollment-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|ログインしたユーザーとリカバリーコード。Cookie にセッションを発行する|[TotpEnrollment](#schematotpenrollment)|
|400|Bad Request|400 Bad Request（`application/problem+json`）|[BadRequestProblem](#schemabadrequestproblem)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|429|Too Many Requests|429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける|[TooManyRequestsProblem](#schematoomanyrequestsproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="success">
This operation does not require authentication
</aside>

## createTotpSession

<a id="opIdcreateTotpSession"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/totp/verify \
  -X POST \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -d '{
    "code": "123456"
  }'
```

`POST /auth/totp/verify`

2 段階目のコード（認証アプリの 6 桁か、リカバリーコード）を確かめてログインさせる。
2 段階目の Cookie（手順 verify）が必要。同じ 6 桁のコードとリカバリーコードは 2 回使えない。
コードが違えば 401、1 人のユーザーで 60 秒に 10 回を超えると 429。

> Body parameter

```json
{
  "code": "123456"
}
```

<h3 id="createtotpsession-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|body|body|[VerifyTotpRequest](#schemaverifytotprequest)|true|none|
|» code|body|object|true|認証アプリの 6 桁のコードか、リカバリーコード|

> Example responses

> 200 Response

```json
{
  "id": "al9a2b3c4d5e6f7g8h9i0j1k",
  "username": "alice",
  "fullName": "Alice",
  "email": "alice@example.com",
  "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  "bio": "Web とコーヒーが好きです",
  "link": "https://example.com"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 429 Response

```json
{
  "type": "/problems/too-many-requests",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "試行が多すぎます。しばらく待ってから再度お試しください。",
  "instance": "/api/auth/login"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createtotpsession-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|ログインしたユーザー。Cookie にセッションを発行する|[AuthUser](#schemaauthuser)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|429|Too Many Requests|429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける|[TooManyRequestsProblem](#schematoomanyrequestsproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="success">
This operation does not require authentication
</aside>

## updateRecoveryCodes

<a id="opIdupdateRecoveryCodes"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/totp/recovery-codes \
  -X POST \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}" \
  -d '{
    "currentPassword": "secret123",
    "secondFactorCode": "123456"
  }'
```

`POST /auth/totp/recovery-codes`

リカバリーコードを作り直す（セッション必須）。現在のパスワードと 2 段階認証のコードで本人を確かめる
（どちらかが違えば 403、コードの入力が 60 秒に 10 回を超えると 429）。前のコードのうち、まだ使っていないものは
使えなくなる。使ったコードの記録は残す。

> Body parameter

```json
{
  "currentPassword": "secret123",
  "secondFactorCode": "123456"
}
```

<h3 id="updaterecoverycodes-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|body|body|[RecoveryCodesRequest](#schemarecoverycodesrequest)|true|none|
|» currentPassword|body|object|true|現在のパスワード|
|» secondFactorCode|body|object|true|2 段階認証のコード（6 桁かリカバリーコード）|

> Example responses

> 200 Response

```json
{
  "recoveryCodes": [
    "ABCD-EFGH-IJKL-MNOP",
    "QRST-UVWX-YZ23-4567"
  ]
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 403 Response

```json
{
  "type": "/problems/reauthentication-failed",
  "title": "Forbidden",
  "status": 403,
  "detail": "現在のパスワードが正しくありません",
  "instance": "/api/users/me",
  "field": "currentPassword"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 429 Response

```json
{
  "type": "/problems/too-many-requests",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "試行が多すぎます。しばらく待ってから再度お試しください。",
  "instance": "/api/auth/login"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="updaterecoverycodes-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|新しいリカバリーコード|[RecoveryCodes](#schemarecoverycodes)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|403|Forbidden|再認証の失敗のレスポンス（403）。|[ReauthenticationProblem](#schemareauthenticationproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|429|Too Many Requests|429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける|[TooManyRequestsProblem](#schematoomanyrequestsproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deleteSessions

<a id="opIddeleteSessions"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/logout-all \
  -X POST \
  -H 'Accept: application/problem+json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`POST /auth/logout-all`

すべての端末からログアウトする。ログイン中のユーザーの、すべての端末のログインを取り消し、この端末の Cookie も消す。
ほかの端末は、アクセストークンの期限（最大 15 分）が来た時点でログインし直しになる。

> Example responses

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deletesessions-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|204|No Content|すべての端末のログインを取り消した（本文なし）|None|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## readDevices

<a id="opIdreadDevices"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/devices \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /auth/devices`

ログイン中の端末の一覧を、最後に使った順に返す（セッション必須）。

> Example responses

> 200 Response

```json
[
  {
    "id": "rf9a2b3c4d5e6f7g8h9i0j1k",
    "ip": "203.0.113.1",
    "userAgent": "Mozilla/5.0",
    "createdAt": "2024-01-01T00:00:00.000Z",
    "lastUsedAt": "2024-01-02T00:00:00.000Z",
    "current": true
  }
]
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readdevices-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[DeviceList](#schemadevicelist)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deleteDevice

<a id="opIddeleteDevice"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/devices/string \
  -X DELETE \
  -H 'Accept: application/problem+json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`DELETE /auth/devices/{id}`

選んだ端末をログアウトさせる（セッション必須・冪等）。自分の端末だけを取り消せ、ほかの人の端末や、取り消し済みの
端末の ID を送っても何も起きない（204）。その端末は、アクセストークンの期限（最大 15 分）が来た時点でログインし直しになる。

<h3 id="deletedevice-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|id|path|[deviceId](#schemadeviceid)|true|ログアウトさせる端末の ID|

> Example responses

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deletedevice-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|204|No Content|端末のログインを取り消した（本文なし）|None|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## readMe

<a id="opIdreadMe"></a>

> Code samples

```bash
curl http://localhost:8787/api/auth/me \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /auth/me`

ログイン中のユーザーを取得する（セッション必須）。

> Example responses

> 200 Response

```json
{
  "id": "al9a2b3c4d5e6f7g8h9i0j1k",
  "username": "alice",
  "fullName": "Alice",
  "email": "alice@example.com",
  "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  "bio": "Web とコーヒーが好きです",
  "link": "https://example.com"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readme-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[AuthUser](#schemaauthuser)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

<h1 id="x-api-users">users</h1>

## readUsers

<a id="opIdreadUsers"></a>

> Code samples

```bash
curl 'http://localhost:8787/api/users?q=string' \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /users`

ユーザー名の先頭が q に一致するユーザーを、ユーザー名の順に 8 人まで返す（大文字・小文字は区別しない）。認証必須。
投稿フォームで `@` に続けて打った文字から、メンションの候補を出すのに使う。一致するユーザーがいなければ空配列。

<h3 id="readusers-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|q|query|[usernamePrefix](#schemausernameprefix)|true|ユーザー名の先頭の文字（`@al` まで打ったときの `al`）|

> Example responses

> 200 Response

```json
[
  {
    "id": "kx9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/kx9a2b3c4d5e6f7g8h9i0j1k"
  }
]
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readusers-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[UserSummaryList](#schemausersummarylist)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## readSuggestedUsers

<a id="opIdreadSuggestedUsers"></a>

> Code samples

```bash
curl http://localhost:8787/api/users/suggested \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /users/suggested`

おすすめユーザー（自分とフォロー済みのユーザーを除く）。認証必須。

> Example responses

> 200 Response

```json
[
  {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
    "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
    "bio": "Web とコーヒーが好きです",
    "link": "https://example.com",
    "followersCount": 128,
    "followingCount": 87,
    "isFollowing": false,
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
]
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readsuggestedusers-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[UserProfileList](#schemauserprofilelist)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## readUser

<a id="opIdreadUser"></a>

> Code samples

```bash
curl http://localhost:8787/api/users/string \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /users/{username}`

ユーザー名でプロフィールを取得する。

<h3 id="readuser-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|username|path|[username](#schemausername)|true|プロフィールを取得するユーザーのユーザー名|

> Example responses

> 200 Response

```json
{
  "id": "al9a2b3c4d5e6f7g8h9i0j1k",
  "username": "alice",
  "fullName": "Alice",
  "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  "bio": "Web とコーヒーが好きです",
  "link": "https://example.com",
  "followersCount": 128,
  "followingCount": 87,
  "isFollowing": false,
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readuser-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[UserProfile](#schemauserprofile)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## readFollowers

<a id="opIdreadFollowers"></a>

> Code samples

```bash
curl 'http://localhost:8787/api/users/string/followers?rows=1' \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /users/{username}/followers`

このユーザーをフォローしているユーザー（フォロワー）の一覧。フォローした日時の新しい順、ページング。認証必須。
各ユーザーの isFollowing は、閲覧者がそのユーザーをフォローしているか。
`x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。

<h3 id="readfollowers-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|username|path|[username](#schemausername)|true|フォロワーを一覧するユーザーのユーザー名|
|cursor|query|[cursor](#schemacursor)|false|前のページの `nextCursor`（省略すると先頭から）|
|rows|query|[rows](#schemarows)|true|1 ページの件数（1〜50）|

> Example responses

> 200 Response

```json
{
  "items": [],
  "nextCursor": null
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readfollowers-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[UserProfilePage](#schemauserprofilepage)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## readFollowing

<a id="opIdreadFollowing"></a>

> Code samples

```bash
curl 'http://localhost:8787/api/users/string/following?rows=1' \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /users/{username}/following`

このユーザーがフォローしているユーザー（フォロー中）の一覧。フォローした日時の新しい順、ページング。認証必須。
各ユーザーの isFollowing は、閲覧者がそのユーザーをフォローしているか。
`x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。

<h3 id="readfollowing-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|username|path|[username](#schemausername)|true|フォロー中を一覧するユーザーのユーザー名|
|cursor|query|[cursor](#schemacursor)|false|前のページの `nextCursor`（省略すると先頭から）|
|rows|query|[rows](#schemarows)|true|1 ページの件数（1〜50）|

> Example responses

> 200 Response

```json
{
  "items": [],
  "nextCursor": null
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readfollowing-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[UserProfilePage](#schemauserprofilepage)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deleteMe

<a id="opIddeleteMe"></a>

> Code samples

```bash
curl http://localhost:8787/api/users/me \
  -X DELETE \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/problem+json' \
  -H "Cookie: __Host-access=${API_KEY}" \
  -d '{
    "currentPassword": "secret123",
    "secondFactorCode": "123456"
  }'
```

`DELETE /users/me`

自分のアカウントを完全に削除する。認証必須・取り消し不可。
再認証のため現在のパスワードと 2 段階認証のコードを送る（どちらかが誤っていれば 403。401 はセッションがない・無効な
ときだけ。コードの入力が 60 秒に 10 回を超えると 429）。成功すると関連データは
カスケード削除され、R2 の画像も片付け、JWT の Cookie を無効にする（204）。
username を受け取らないので、削除できるのは呼び出し元自身のアカウントだけ。

> Body parameter

```json
{
  "currentPassword": "secret123",
  "secondFactorCode": "123456"
}
```

<h3 id="deleteme-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|body|body|[DeleteMeRequest](#schemadeletemerequest)|true|none|
|» currentPassword|body|object|true|現在のパスワード|
|» secondFactorCode|body|object|true|2 段階認証のコード（6 桁かリカバリーコード）|

> Example responses

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 403 Response

```json
{
  "type": "/problems/reauthentication-failed",
  "title": "Forbidden",
  "status": 403,
  "detail": "現在のパスワードが正しくありません",
  "instance": "/api/users/me",
  "field": "currentPassword"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 429 Response

```json
{
  "type": "/problems/too-many-requests",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "試行が多すぎます。しばらく待ってから再度お試しください。",
  "instance": "/api/auth/login"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deleteme-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|204|No Content|アカウントを削除した（本文なし）。Cookie のセッションを消す|None|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|403|Forbidden|再認証の失敗のレスポンス（403）。|[ReauthenticationProblem](#schemareauthenticationproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|429|Too Many Requests|429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける|[TooManyRequestsProblem](#schematoomanyrequestsproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## updateMe

<a id="opIdupdateMe"></a>

> Code samples

```bash
curl http://localhost:8787/api/users/me \
  -X PATCH \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}" \
  -F 'fullName={}' \
  -F 'bio={}' \
  -F 'link={}' \
  -F 'profileImg=@/path/to/file' \
  -F 'coverImg=@/path/to/file' \
  -F 'currentPassword={}' \
  -F 'newPassword={}' \
  -F 'secondFactorCode={}'
```

`PATCH /users/me`

自分のプロフィールを部分更新する。認証必須。
パスワードを変えるときは、現在のパスワードに加えて 2 段階認証のコードも送る（ステップアップ認証）。
どちらかが誤っていれば 403（401 はセッションがない・無効なときだけ）。コードの入力が 60 秒に 10 回を超えると 429。

> Body parameter

```yaml
fullName: {}
bio: {}
link: {}
profileImg: string
coverImg: string
currentPassword: {}
newPassword: {}
secondFactorCode: {}
```

<h3 id="updateme-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|body|body|[UpdateMeRequest](#schemaupdatemerequest)|true|none|
|» fullName|body|object|false|表示名|
|» bio|body|object|false|自己紹介|
|» link|body|object|false|外部リンク URL|
|» profileImg|body|string(binary)|false|プロフィール画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下）|
|» coverImg|body|string(binary)|false|カバー画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下）|
|» currentPassword|body|object|false|現在のパスワード（パスワード変更時のみ。newPassword と一緒に送る）|
|» newPassword|body|object|false|新しいパスワード（パスワード変更時のみ。currentPassword と一緒に送る）|
|» secondFactorCode|body|object|false|2 段階認証のコード（6 桁かリカバリーコード）。パスワードを変えるときは必須|

> Example responses

> 200 Response

```json
{
  "id": "al9a2b3c4d5e6f7g8h9i0j1k",
  "username": "alice",
  "fullName": "Alice",
  "email": "alice@example.com",
  "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  "bio": "Web とコーヒーが好きです",
  "link": "https://example.com"
}
```

> 400 Response

```json
{
  "type": "/problems/bad-request",
  "title": "Bad Request",
  "status": 400,
  "detail": "本文を入力するか画像を添付してください",
  "instance": "/api/posts"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 403 Response

```json
{
  "type": "/problems/reauthentication-failed",
  "title": "Forbidden",
  "status": 403,
  "detail": "現在のパスワードが正しくありません",
  "instance": "/api/users/me",
  "field": "currentPassword"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 429 Response

```json
{
  "type": "/problems/too-many-requests",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "試行が多すぎます。しばらく待ってから再度お試しください。",
  "instance": "/api/auth/login"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="updateme-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[AuthUser](#schemaauthuser)|
|400|Bad Request|400 Bad Request（`application/problem+json`）|[BadRequestProblem](#schemabadrequestproblem)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|403|Forbidden|再認証の失敗のレスポンス（403）。|[ReauthenticationProblem](#schemareauthenticationproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|429|Too Many Requests|429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける|[TooManyRequestsProblem](#schematoomanyrequestsproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## createFollow

<a id="opIdcreateFollow"></a>

> Code samples

```bash
curl http://localhost:8787/api/users/string/follow \
  -X PUT \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`PUT /users/{username}/follow`

ユーザーをフォローする（冪等）。フォロー済みでも 200。自分自身のフォローは 409。
フォロー関係は PUT で更新するサブリソースとして表す。

<h3 id="createfollow-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|username|path|[username](#schemausername)|true|フォローするユーザーのユーザー名|

> Example responses

> 200 Response

```json
{
  "id": "al9a2b3c4d5e6f7g8h9i0j1k",
  "username": "alice",
  "fullName": "Alice",
  "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  "bio": "Web とコーヒーが好きです",
  "link": "https://example.com",
  "followersCount": 128,
  "followingCount": 87,
  "isFollowing": false,
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 409 Response

```json
{
  "type": "/problems/conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "リソースの現在の状態と衝突しています。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createfollow-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|フォローした相手のプロフィール|[UserProfile](#schemauserprofile)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|409|Conflict|409 Conflict（`application/problem+json`）|[ConflictProblem](#schemaconflictproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deleteFollow

<a id="opIddeleteFollow"></a>

> Code samples

```bash
curl http://localhost:8787/api/users/string/follow \
  -X DELETE \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`DELETE /users/{username}/follow`

フォローを解除する（冪等）。フォローしていなくても 200。

<h3 id="deletefollow-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|username|path|[username](#schemausername)|true|フォローを解除するユーザーのユーザー名|

> Example responses

> 200 Response

```json
{
  "id": "al9a2b3c4d5e6f7g8h9i0j1k",
  "username": "alice",
  "fullName": "Alice",
  "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  "bio": "Web とコーヒーが好きです",
  "link": "https://example.com",
  "followersCount": 128,
  "followingCount": 87,
  "isFollowing": false,
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deletefollow-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|フォローを解除した相手のプロフィール|[UserProfile](#schemauserprofile)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

<h1 id="x-api-posts">posts</h1>

## readPosts

<a id="opIdreadPosts"></a>

> Code samples

```bash
curl 'http://localhost:8787/api/posts?rows=1' \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /posts`

投稿一覧。種類ごとにパスを分けず、1 つのエンドポイントでクエリパラメータにより軸を切り替える。
- feed=all（既定）/ following / bookmarks でタイムラインを切り替える
- author={username} でそのユーザーの投稿とリポストを返す（feed と同時に指定すると feed は無視する）
`x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。
cursor を省略すると先頭から返す。rows の既定値は codec 式側にある（rows=20）。

<h3 id="readposts-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|feed|query|[FeedType](#schemafeedtype)|false|タイムラインの種類（省略すると all）|
|author|query|[username](#schemausername)|false|指定すると、このユーザー名のユーザーの投稿とリポストを返す（feed は無視する）|
|cursor|query|[cursor](#schemacursor)|false|前のページの `nextCursor`（省略すると先頭から）|
|rows|query|[rows](#schemarows)|true|1 ページの件数（1〜50）|

#### Enumerated Values

|Parameter|Value|
|---|---|
|feed|all|
|feed|following|
|feed|bookmarks|

> Example responses

> 200 Response

```json
{
  "items": [],
  "nextCursor": null
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readposts-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[PostPage](#schemapostpage)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## createPost

<a id="opIdcreatePost"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts \
  -X POST \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}" \
  -F 'text={}' \
  -F 'img=@/path/to/file'
```

`POST /posts`

投稿を作成する。認証必須。text か img のどちらかが必要（なければ 400）。
本文の `@ユーザー名` のうち実在するユーザーをメンションとして記録し、自分以外には通知を送る。
メンションが 10 人を超える本文は 422。

> Body parameter

```yaml
text: {}
img: string
```

<h3 id="createpost-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|body|body|[CreatePostRequest](#schemacreatepostrequest)|true|none|
|» text|body|object|false|本文（これか img のどちらかが必須）。前後の空白は契約側で除去する。|
|» img|body|string(binary)|false|添付画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下）|

> Example responses

> 201 Response

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "はじめての投稿です！",
  "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  "author": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
  },
  "repostCount": 3,
  "reposted": false,
  "likeCount": 12,
  "liked": true,
  "commentCount": 2,
  "bookmarked": false,
  "mentions": [],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

> 400 Response

```json
{
  "type": "/problems/bad-request",
  "title": "Bad Request",
  "status": 400,
  "detail": "本文を入力するか画像を添付してください",
  "instance": "/api/posts"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createpost-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|201|Created|作成した投稿|[Post](#schemapost)|
|400|Bad Request|400 Bad Request（`application/problem+json`）|[BadRequestProblem](#schemabadrequestproblem)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## readPost

<a id="opIdreadPost"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /posts/{postId}`

投稿を 1 件取得する。

<h3 id="readpost-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|取得する投稿の ID|

> Example responses

> 200 Response

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "はじめての投稿です！",
  "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  "author": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
  },
  "repostCount": 3,
  "reposted": false,
  "likeCount": 12,
  "liked": true,
  "commentCount": 2,
  "bookmarked": false,
  "mentions": [],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readpost-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[Post](#schemapost)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deletePost

<a id="opIddeletePost"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string \
  -X DELETE \
  -H 'Accept: application/problem+json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`DELETE /posts/{postId}`

投稿を削除する。投稿者本人のみ（それ以外は 403）。認証必須。

<h3 id="deletepost-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|削除する投稿の ID|

> Example responses

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 403 Response

```json
{
  "type": "/problems/forbidden",
  "title": "Forbidden",
  "status": 403,
  "detail": "このリソースにアクセスする権限がありません。",
  "instance": "/api/posts"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deletepost-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|204|No Content|投稿を削除した（本文なし）|None|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|403|Forbidden|403 Forbidden（`application/problem+json`）|[ForbiddenProblem](#schemaforbiddenproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## createRepost

<a id="opIdcreateRepost"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string/repost \
  -X PUT \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`PUT /posts/{postId}/repost`

投稿をリポストする（冪等）。リポスト済みでも 200。認証必須。

<h3 id="createrepost-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|リポストする投稿の ID|

> Example responses

> 200 Response

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "はじめての投稿です！",
  "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  "author": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
  },
  "repostCount": 3,
  "reposted": false,
  "likeCount": 12,
  "liked": true,
  "commentCount": 2,
  "bookmarked": false,
  "mentions": [],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createrepost-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|リポストした投稿|[Post](#schemapost)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deleteRepost

<a id="opIddeleteRepost"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string/repost \
  -X DELETE \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`DELETE /posts/{postId}/repost`

リポストを取り消す（冪等）。リポストしていなくても 200。認証必須。

<h3 id="deleterepost-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|リポストを取り消す投稿の ID|

> Example responses

> 200 Response

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "はじめての投稿です！",
  "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  "author": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
  },
  "repostCount": 3,
  "reposted": false,
  "likeCount": 12,
  "liked": true,
  "commentCount": 2,
  "bookmarked": false,
  "mentions": [],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deleterepost-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|リポストを取り消した投稿|[Post](#schemapost)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## createLike

<a id="opIdcreateLike"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string/like \
  -X PUT \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`PUT /posts/{postId}/like`

投稿にいいねする（冪等）。いいね済みでも 200。認証必須。
自分以外の投稿なら、投稿者に通知（type = like）を送る（同じ投稿へのいいねの通知は 1 人につき 1 件）。

<h3 id="createlike-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|いいねする投稿の ID|

> Example responses

> 200 Response

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "はじめての投稿です！",
  "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  "author": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
  },
  "repostCount": 3,
  "reposted": false,
  "likeCount": 12,
  "liked": true,
  "commentCount": 2,
  "bookmarked": false,
  "mentions": [],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createlike-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|いいねした投稿|[Post](#schemapost)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deleteLike

<a id="opIddeleteLike"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string/like \
  -X DELETE \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`DELETE /posts/{postId}/like`

いいねを取り消す（冪等）。いいねしていなくても 200。認証必須。

<h3 id="deletelike-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|いいねを取り消す投稿の ID|

> Example responses

> 200 Response

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "はじめての投稿です！",
  "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  "author": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
  },
  "repostCount": 3,
  "reposted": false,
  "likeCount": 12,
  "liked": true,
  "commentCount": 2,
  "bookmarked": false,
  "mentions": [],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deletelike-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|いいねを取り消した投稿|[Post](#schemapost)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## createBookmark

<a id="opIdcreateBookmark"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string/bookmark \
  -X PUT \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`PUT /posts/{postId}/bookmark`

投稿をブックマークする（冪等）。ブックマーク済みでも 200。認証必須。
ブックマークは本人にしか見えず、投稿者に通知も送らない。一覧は `GET /posts?feed=bookmarks`。

<h3 id="createbookmark-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|ブックマークする投稿の ID|

> Example responses

> 200 Response

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "はじめての投稿です！",
  "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  "author": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
  },
  "repostCount": 3,
  "reposted": false,
  "likeCount": 12,
  "liked": true,
  "commentCount": 2,
  "bookmarked": false,
  "mentions": [],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createbookmark-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|ブックマークした投稿|[Post](#schemapost)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deleteBookmark

<a id="opIddeleteBookmark"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string/bookmark \
  -X DELETE \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`DELETE /posts/{postId}/bookmark`

ブックマークを外す（冪等）。ブックマークしていなくても 200。認証必須。

<h3 id="deletebookmark-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|ブックマークを外す投稿の ID|

> Example responses

> 200 Response

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "はじめての投稿です！",
  "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  "author": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
  },
  "repostCount": 3,
  "reposted": false,
  "likeCount": 12,
  "liked": true,
  "commentCount": 2,
  "bookmarked": false,
  "mentions": [],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deletebookmark-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|ブックマークを外した投稿|[Post](#schemapost)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## readComments

<a id="opIdreadComments"></a>

> Code samples

```bash
curl 'http://localhost:8787/api/posts/string/comments?rows=1' \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /posts/{postId}/comments`

投稿へのコメントの一覧（新しい順、ページング）。認証必須。投稿がなければ 404。
`x-pagination` により hono-takibi が useInfinite 系の hooks を生成する。

<h3 id="readcomments-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|コメントを一覧する投稿の ID|
|cursor|query|[cursor](#schemacursor)|false|前のページの `nextCursor`（省略すると先頭から）|
|rows|query|[rows](#schemarows)|true|1 ページの件数（1〜50）|

> Example responses

> 200 Response

```json
{
  "items": [],
  "nextCursor": null
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readcomments-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[CommentPage](#schemacommentpage)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## createComment

<a id="opIdcreateComment"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string/comments \
  -X POST \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}" \
  -d '{
    "text": "いいですね！"
  }'
```

`POST /posts/{postId}/comments`

投稿にコメントする。認証必須。投稿がなければ 404。
自分以外の投稿なら、投稿者に通知（type = comment）を送る（同じ投稿へのコメントの通知は 1 人につき 1 件）。

> Body parameter

```json
{
  "text": "いいですね！"
}
```

<h3 id="createcomment-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|コメントする投稿の ID|
|body|body|[CreateCommentRequest](#schemacreatecommentrequest)|true|none|
|» text|body|object|true|本文。前後の空白は契約側で除去する。|

> Example responses

> 201 Response

```json
{
  "id": "co9a2b3c4d5e6f7g8h9i0j1k",
  "postId": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "いいですね！",
  "author": {
    "id": "bo9a2b3c4d5e6f7g8h9i0j1k",
    "username": "bob",
    "fullName": "Bob",
    "profileImg": "/api/media/avatars/bo9a2b3c4d5e6f7g8h9i0j1k"
  },
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="createcomment-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|201|Created|作成したコメント|[Comment](#schemacomment)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deleteComment

<a id="opIddeleteComment"></a>

> Code samples

```bash
curl http://localhost:8787/api/posts/string/comments/string \
  -X DELETE \
  -H 'Accept: application/problem+json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`DELETE /posts/{postId}/comments/{commentId}`

コメントを削除する。コメントを書いた本人のみ（それ以外は 403）。認証必須。
コメントがない・その投稿へのコメントでなければ 404。

<h3 id="deletecomment-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|postId|path|[postId](#schemapostid)|true|コメントされた投稿の ID|
|commentId|path|[commentId](#schemacommentid)|true|削除するコメントの ID|

> Example responses

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 403 Response

```json
{
  "type": "/problems/forbidden",
  "title": "Forbidden",
  "status": 403,
  "detail": "このリソースにアクセスする権限がありません。",
  "instance": "/api/posts"
}
```

> 404 Response

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deletecomment-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|204|No Content|コメントを削除した（本文なし）|None|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|403|Forbidden|403 Forbidden（`application/problem+json`）|[ForbiddenProblem](#schemaforbiddenproblem)|
|404|Not Found|404 Not Found（`application/problem+json`）|[NotFoundProblem](#schemanotfoundproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

<h1 id="x-api-notifications">notifications</h1>

## readNotifications

<a id="opIdreadNotifications"></a>

> Code samples

```bash
curl 'http://localhost:8787/api/notifications?rows=1' \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /notifications`

自分宛ての通知（新しい順、ページング）。認証必須。

<h3 id="readnotifications-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|cursor|query|[cursor](#schemacursor)|false|前のページの `nextCursor`（省略すると先頭から）|
|rows|query|[rows](#schemarows)|true|1 ページの件数（1〜50）|

> Example responses

> 200 Response

```json
{
  "items": [],
  "nextCursor": null,
  "unreadCount": 0
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="readnotifications-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[NotificationPage](#schemanotificationpage)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## deleteNotifications

<a id="opIddeleteNotifications"></a>

> Code samples

```bash
curl http://localhost:8787/api/notifications \
  -X DELETE \
  -H 'Accept: application/problem+json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`DELETE /notifications`

自分宛ての通知をすべて削除する。認証必須（冪等）。

> Example responses

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="deletenotifications-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|204|No Content|通知をすべて削除した（本文なし）|None|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

## updateNotificationsRead

<a id="opIdupdateNotificationsRead"></a>

> Code samples

```bash
curl http://localhost:8787/api/notifications/read \
  -X POST \
  -H 'Accept: application/problem+json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`POST /notifications/read`

自分宛ての通知をすべて既読にする（冪等）。認証必須。

> Example responses

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

> 503 Response

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

<h3 id="updatenotificationsread-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|204|No Content|通知をすべて既読にした（本文なし）|None|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|
|503|Service Unavailable|503 Service Unavailable（`application/problem+json`）|[ServiceUnavailableProblem](#schemaserviceunavailableproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

<h1 id="x-api-media">media</h1>

## readMedia

<a id="opIdreadMedia"></a>

> Code samples

```bash
curl http://localhost:8787/api/media/posts/string \
  -H 'Accept: application/problem+json'
```

`GET /media/{prefix}/{filename}`

投稿画像・アバター・カバー画像を R2 から配信する。キーは prefix/filename。

<h3 id="readmedia-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|prefix|path|[MediaPrefix](#schemamediaprefix)|true|画像の種類（posts / avatars / covers）|
|filename|path|string(cuid2)|true|R2 オブジェクトキーの後半。アップロード時に発行した cuid2（英数字 24 文字）に限る。<br>配信は認証なしだが、`/` と `.` を許さないことで prefix の越境とパストラバーサルを境界で防ぐ。|

#### Enumerated Values

|Parameter|Value|
|---|---|
|prefix|posts|
|prefix|avatars|
|prefix|covers|

> Example responses

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

<h3 id="readmedia-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|画像のバイナリ|Inline|
|404|Not Found|画像が見つからない（本文なし）。R2 にそのキーのオブジェクトが無いとき。|None|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|

<aside class="success">
This operation does not require authentication
</aside>

<h1 id="x-api-link-preview">link-preview</h1>

## readLinkPreview

<a id="opIdreadLinkPreview"></a>

> Code samples

```bash
curl 'http://localhost:8787/api/link-preview?url=string' \
  -H 'Accept: application/json' \
  -H "Cookie: __Host-access=${API_KEY}"
```

`GET /link-preview`

プレビューカード用に URL の Open Graph メタデータを取得する（認証必須・ベストエフォート）。
サーバーは取得した HTML（2MB まで）から正規表現でメタタグを抜き出し、文字列は 300 文字までにする。
フロントは結果をクエリキャッシュに短時間保持する。
http(s) で始まらない URL は 422、内部向けの宛先（SSRF 対策）は 400。取得に失敗しても空のメタデータに
畳み込んで 200 を返す。1 人のユーザーが 60 秒に 30 回を超えると 429。

<h3 id="readlinkpreview-parameters">Parameters</h3>

|Name|In|Type|Required|Description|
|---|---|---|---|---|
|url|query|string|true|メタデータを取得する http(s) の URL（http(s) で始まらなければ入口で 422）|

> Example responses

> 200 Response

```json
{
  "url": "https://hono.dev/",
  "title": "Hono - Web framework built on Web Standards",
  "description": "Fast, lightweight, built on Web Standards. Support for any JavaScript runtime.",
  "image": "https://hono.dev/images/hono-title.png",
  "siteName": "Hono"
}
```

> 400 Response

```json
{
  "type": "/problems/bad-request",
  "title": "Bad Request",
  "status": 400,
  "detail": "本文を入力するか画像を添付してください",
  "instance": "/api/posts"
}
```

> 401 Response

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

> 422 Response

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

> 429 Response

```json
{
  "type": "/problems/too-many-requests",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "試行が多すぎます。しばらく待ってから再度お試しください。",
  "instance": "/api/auth/login"
}
```

> 500 Response

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

<h3 id="readlinkpreview-responses">Responses</h3>

|Status|Meaning|Description|Schema|
|---|---|---|---|
|200|OK|The request has succeeded.|[LinkPreview](#schemalinkpreview)|
|400|Bad Request|400 Bad Request（`application/problem+json`）|[BadRequestProblem](#schemabadrequestproblem)|
|401|Unauthorized|401 Unauthorized（`application/problem+json`）|[UnauthorizedProblem](#schemaunauthorizedproblem)|
|422|Unprocessable Entity|422 Unprocessable Content（`application/problem+json`）。OpenAPIHono の defaultHook が返す|[ValidationProblem](#schemavalidationproblem)|
|429|Too Many Requests|429 Too Many Requests（`application/problem+json`）。handler が `Retry-After: 60`（レート制限の期間）を付ける|[TooManyRequestsProblem](#schematoomanyrequestsproblem)|
|500|Internal Server Error|500 Internal Server Error（`application/problem+json`）|[InternalServerProblem](#schemainternalserverproblem)|

<aside class="warning">
To perform this operation, you must be authenticated by means of one of the following methods:
SessionCookieAuth
</aside>

# Schemas

<h2 id="tocS_UpdateMeRequest">UpdateMeRequest</h2>
<!-- backwards compatibility -->
<a id="schemaupdatemerequest"></a>
<a id="schema_UpdateMeRequest"></a>
<a id="tocSupdatemerequest"></a>
<a id="tocsupdatemerequest"></a>

```json
{
  "fullName": {},
  "bio": {},
  "link": {},
  "profileImg": "string",
  "coverImg": "string",
  "currentPassword": {},
  "newPassword": {},
  "secondFactorCode": {}
}
```

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|fullName|object|false|none|表示名|
|bio|object|false|none|自己紹介|
|link|object|false|none|外部リンク URL|
|profileImg|string(binary)|false|none|プロフィール画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下）|
|coverImg|string(binary)|false|none|カバー画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下）|
|currentPassword|object|false|none|現在のパスワード（パスワード変更時のみ。newPassword と一緒に送る）|
|newPassword|object|false|none|新しいパスワード（パスワード変更時のみ。currentPassword と一緒に送る）|
|secondFactorCode|object|false|none|2 段階認証のコード（6 桁かリカバリーコード）。パスワードを変えるときは必須|

<h2 id="tocS_CreatePostRequest">CreatePostRequest</h2>
<!-- backwards compatibility -->
<a id="schemacreatepostrequest"></a>
<a id="schema_CreatePostRequest"></a>
<a id="tocScreatepostrequest"></a>
<a id="tocscreatepostrequest"></a>

```json
{
  "text": {},
  "img": "string"
}
```

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|text|object|false|none|本文（これか img のどちらかが必須）。前後の空白は契約側で除去する。|
|img|string(binary)|false|none|添付画像ファイル（PNG / JPEG / WebP / GIF、5MB 以下）|

<h2 id="tocS_TwoFactorChallenge">TwoFactorChallenge</h2>
<!-- backwards compatibility -->
<a id="schematwofactorchallenge"></a>
<a id="schema_TwoFactorChallenge"></a>
<a id="tocStwofactorchallenge"></a>
<a id="tocstwofactorchallenge"></a>

```json
{
  "step": "verify"
}
```

パスワードを確かめたあとの、2 段階認証の次の手順。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|step|string|true|none|次の手順。setup は認証アプリの設定（まだ設定していないとき）、verify はコードの入力|

#### Enumerated Values

|Property|Value|
|---|---|
|step|setup|
|step|verify|

<h2 id="tocS_ConflictProblem">ConflictProblem</h2>
<!-- backwards compatibility -->
<a id="schemaconflictproblem"></a>
<a id="schema_ConflictProblem"></a>
<a id="tocSconflictproblem"></a>
<a id="tocsconflictproblem"></a>

```json
{
  "type": "/problems/conflict",
  "title": "Conflict",
  "status": 409,
  "detail": "リソースの現在の状態と衝突しています。",
  "instance": "/api/posts"
}
```

状態の衝突（ユーザー名・メールアドレスの重複、自分自身のフォローなど）の RFC 9457 Problem Details。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/conflict|
|title|Conflict|
|status|409|

<h2 id="tocS_FieldError">FieldError</h2>
<!-- backwards compatibility -->
<a id="schemafielderror"></a>
<a id="schema_FieldError"></a>
<a id="tocSfielderror"></a>
<a id="tocsfielderror"></a>

```json
{
  "field": "password",
  "message": "パスワードは 8 文字以上で入力してください"
}
```

検証に失敗した 1 項目。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|field|string|true|none|エラーが起きた項目のドット区切りパス|
|message|string|true|none|エラーメッセージ|

<h2 id="tocS_ValidationProblem">ValidationProblem</h2>
<!-- backwards compatibility -->
<a id="schemavalidationproblem"></a>
<a id="schema_ValidationProblem"></a>
<a id="tocSvalidationproblem"></a>
<a id="tocsvalidationproblem"></a>

```json
{
  "type": "/problems/validation-failed",
  "title": "Validation Failed",
  "status": 422,
  "detail": "リクエストの検証に失敗しました。該当する項目は `errors` を参照してください。",
  "instance": "/api/auth/signup",
  "errors": [
    {
      "field": "username",
      "message": "ユーザー名は 15 文字以内の英数字とアンダースコアで入力してください"
    }
  ]
}
```

検証に失敗したリクエストの RFC 9457 Problem Details。
`errors` は拡張メンバー（RFC 9457 §3.2 で problem type ごとに追加できる）。
OpenAPIHono の defaultHook が全ルートでこの形を返し、ハンドラより前で打ち切る。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|
|errors|[[FieldError](#schemafielderror)]|true|none|拡張メンバー: 検証に失敗した項目ごとに 1 件|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/validation-failed|
|title|Validation Failed|
|status|422|

<h2 id="tocS_TooManyRequestsProblem">TooManyRequestsProblem</h2>
<!-- backwards compatibility -->
<a id="schematoomanyrequestsproblem"></a>
<a id="schema_TooManyRequestsProblem"></a>
<a id="tocStoomanyrequestsproblem"></a>
<a id="tocstoomanyrequestsproblem"></a>

```json
{
  "type": "/problems/too-many-requests",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "試行が多すぎます。しばらく待ってから再度お試しください。",
  "instance": "/api/auth/login"
}
```

短い時間に同じ操作を繰り返しすぎたときの RFC 9457 Problem Details（ログインの総当たり・リンクプレビューの連打）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/too-many-requests|
|title|Too Many Requests|
|status|429|

<h2 id="tocS_InternalServerProblem">InternalServerProblem</h2>
<!-- backwards compatibility -->
<a id="schemainternalserverproblem"></a>
<a id="schema_InternalServerProblem"></a>
<a id="tocSinternalserverproblem"></a>
<a id="tocsinternalserverproblem"></a>

```json
{
  "type": "/problems/internal-server-error",
  "title": "Internal Server Error",
  "status": 500,
  "detail": "予期しないエラーが発生しました。",
  "instance": "/api/posts"
}
```

契約違反やその他の予期しないサーバー障害の RFC 9457 Problem Details。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/internal-server-error|
|title|Internal Server Error|
|status|500|

<h2 id="tocS_ServiceUnavailableProblem">ServiceUnavailableProblem</h2>
<!-- backwards compatibility -->
<a id="schemaserviceunavailableproblem"></a>
<a id="schema_ServiceUnavailableProblem"></a>
<a id="tocSserviceunavailableproblem"></a>
<a id="tocsserviceunavailableproblem"></a>

```json
{
  "type": "/problems/service-unavailable",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "一時的にサービスを利用できません。時間をおいて再度お試しください。",
  "instance": "/api/posts"
}
```

DB や R2 に届かないなど、下流の一時的な障害の RFC 9457 Problem Details。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/service-unavailable|
|title|Service Unavailable|
|status|503|

<h2 id="tocS_username">username</h2>
<!-- backwards compatibility -->
<a id="schemausername"></a>
<a id="schema_username"></a>
<a id="tocSusername"></a>
<a id="tocsusername"></a>

```json
"string"
```

ユーザー名。ID であり、人が読める自然キーでもある（`/users/{username}` のパスパラメータ）。
userId との取り違えは実バグになるので、形式を制約して brand を付ける。
X にならい、英数字とアンダースコアのみ・15 文字以内。
大文字・小文字は区別せずに一意で、検索も区別しない（alice がいれば Alice は登録できず、`/users/ALICE` でも alice を返す）。
表記は登録したまま返す。

<h2 id="tocS_fullName">fullName</h2>
<!-- backwards compatibility -->
<a id="schemafullname"></a>
<a id="schema_fullName"></a>
<a id="tocSfullname"></a>
<a id="tocsfullname"></a>

```json
"string"
```

表示名（1〜50 文字）。前後の空白は除く。

<h2 id="tocS_email">email</h2>
<!-- backwards compatibility -->
<a id="schemaemail"></a>
<a id="schema_email"></a>
<a id="tocSemail"></a>
<a id="tocsemail"></a>

```json
"user@example.com"
```

メールアドレス（RFC 形式）。正規化（前後の空白除去・小文字化）は zod に任せる。

<h2 id="tocS_password">password</h2>
<!-- backwards compatibility -->
<a id="schemapassword"></a>
<a id="schema_password"></a>
<a id="tocSpassword"></a>
<a id="tocspassword"></a>

```json
"stringst"
```

パスワード（平文、8〜72 文字、UTF-8 で 72 バイト以内）。
新規登録・ログイン・本人確認の「現在のパスワード」に共通で使う。

<h2 id="tocS_CreateUserRequest">CreateUserRequest</h2>
<!-- backwards compatibility -->
<a id="schemacreateuserrequest"></a>
<a id="schema_CreateUserRequest"></a>
<a id="tocScreateuserrequest"></a>
<a id="tocscreateuserrequest"></a>

```json
{
  "username": "alice",
  "fullName": "Alice",
  "email": "alice@example.com",
  "password": "secret123"
}
```

新規登録の入力（すべて必須）。username はログイン ID（ログインは username + password で照合する）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|username|object|true|none|ユーザー名|
|fullName|object|true|none|表示名|
|email|object|true|none|メールアドレス|
|password|object|true|none|パスワード|

<h2 id="tocS_UnauthorizedProblem">UnauthorizedProblem</h2>
<!-- backwards compatibility -->
<a id="schemaunauthorizedproblem"></a>
<a id="schema_UnauthorizedProblem"></a>
<a id="tocSunauthorizedproblem"></a>
<a id="tocsunauthorizedproblem"></a>

```json
{
  "type": "/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "ログインが必要です",
  "instance": "/api/auth/me"
}
```

セッションがない・無効なときの RFC 9457 Problem Details。
認証に失敗した具体的な理由は意図的に区別しない。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/unauthorized|
|title|Unauthorized|
|status|401|

<h2 id="tocS_CreateSessionRequest">CreateSessionRequest</h2>
<!-- backwards compatibility -->
<a id="schemacreatesessionrequest"></a>
<a id="schema_CreateSessionRequest"></a>
<a id="tocScreatesessionrequest"></a>
<a id="tocscreatesessionrequest"></a>

```json
{
  "username": "alice",
  "password": "secret123"
}
```

ログイン（username + password）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|username|object|true|none|ユーザー名|
|password|object|true|none|パスワード|

<h2 id="tocS_TotpSetup">TotpSetup</h2>
<!-- backwards compatibility -->
<a id="schematotpsetup"></a>
<a id="schema_TotpSetup"></a>
<a id="tocStotpsetup"></a>
<a id="tocstotpsetup"></a>

```json
{
  "secret": "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
  "uri": "otpauth://totp/X%20%E3%82%AF%E3%83%AD%E3%83%BC%E3%83%B3:alice?issuer=X%20%E3%82%AF%E3%83%AD%E3%83%BC%E3%83%B3&secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&algorithm=SHA1&digits=6&period=30"
}
```

認証アプリに登録する情報。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|secret|string|true|none|秘密の値（base32）。QR コードを読み取れないときに、認証アプリに手で入力する|
|uri|string|true|none|認証アプリに読み取らせる URI（otpauth://）。画面はこれを QR コードにする|

<h2 id="tocS_userId">userId</h2>
<!-- backwards compatibility -->
<a id="schemauserid"></a>
<a id="schema_userId"></a>
<a id="tocSuserid"></a>
<a id="tocsuserid"></a>

```json
"string"
```

ユーザー ID（サーバー発行の cuid2、英数字 24 文字）。パスパラメータや外部キーの取り違えを防ぐため brand を付ける。

<h2 id="tocS_AuthUser">AuthUser</h2>
<!-- backwards compatibility -->
<a id="schemaauthuser"></a>
<a id="schema_AuthUser"></a>
<a id="tocSauthuser"></a>
<a id="tocsauthuser"></a>

```json
{
  "id": "al9a2b3c4d5e6f7g8h9i0j1k",
  "username": "alice",
  "fullName": "Alice",
  "email": "alice@example.com",
  "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  "bio": "Web とコーヒーが好きです",
  "link": "https://example.com"
}
```

ログイン中のユーザー（auth の me / signup / login のレスポンス）

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|id|object|true|none|ユーザー ID|
|username|object|true|none|ユーザー名|
|fullName|string|true|none|表示名|
|email|object|true|none|メールアドレス（本人にだけ返す）|
|profileImg|string \| null|true|none|プロフィール画像の配信 URL（`/api/media/…`。未設定なら null）|
|coverImg|string \| null|true|none|カバー画像の配信 URL（`/api/media/…`。未設定なら null）|
|bio|string|true|none|自己紹介|
|link|string|true|none|外部リンク URL|

<h2 id="tocS_TotpEnrollment">TotpEnrollment</h2>
<!-- backwards compatibility -->
<a id="schematotpenrollment"></a>
<a id="schema_TotpEnrollment"></a>
<a id="tocStotpenrollment"></a>
<a id="tocstotpenrollment"></a>

```json
{
  "user": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "email": "alice@example.com",
    "profileImg": null,
    "coverImg": null,
    "bio": "",
    "link": ""
  },
  "recoveryCodes": [
    "ABCD-EFGH-IJKL-MNOP",
    "QRST-UVWX-YZ23-4567"
  ]
}
```

2 段階認証の設定が終わったときの応答。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|user|object|true|none|ログインしたユーザー|
|recoveryCodes|[string]|true|none|リカバリーコード（10 個）。認証アプリを使えないときに 1 回ずつ使える。表示はこのときだけ|

<h2 id="tocS_BadRequestProblem">BadRequestProblem</h2>
<!-- backwards compatibility -->
<a id="schemabadrequestproblem"></a>
<a id="schema_BadRequestProblem"></a>
<a id="tocSbadrequestproblem"></a>
<a id="tocsbadrequestproblem"></a>

```json
{
  "type": "/problems/bad-request",
  "title": "Bad Request",
  "status": 400,
  "detail": "本文を入力するか画像を添付してください",
  "instance": "/api/posts"
}
```

業務ルールに反するリクエスト（本文も画像もない投稿など）の RFC 9457 Problem Details。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/bad-request|
|title|Bad Request|
|status|400|

<h2 id="tocS_totpCode">totpCode</h2>
<!-- backwards compatibility -->
<a id="schematotpcode"></a>
<a id="schema_totpCode"></a>
<a id="tocStotpcode"></a>
<a id="tocstotpcode"></a>

```json
"string"
```

認証アプリが表示する 6 桁のコード（TOTP、RFC 6238）。

<h2 id="tocS_ConfirmTotpRequest">ConfirmTotpRequest</h2>
<!-- backwards compatibility -->
<a id="schemaconfirmtotprequest"></a>
<a id="schema_ConfirmTotpRequest"></a>
<a id="tocSconfirmtotprequest"></a>
<a id="tocsconfirmtotprequest"></a>

```json
{
  "code": "123456"
}
```

認証アプリの設定の最後に、表示されたコードを確かめる。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|code|object|true|none|認証アプリに表示された 6 桁のコード|

<h2 id="tocS_secondFactorCode">secondFactorCode</h2>
<!-- backwards compatibility -->
<a id="schemasecondfactorcode"></a>
<a id="schema_secondFactorCode"></a>
<a id="tocSsecondfactorcode"></a>
<a id="tocssecondfactorcode"></a>

```json
"string"
```

2 段階目で入力するコード。認証アプリの 6 桁のコードか、リカバリーコード（XXXX-XXXX-XXXX-XXXX）。
入口の検証で、どちらのコードかを見分けて `{ kind: "totp" | "recovery", code }` に変える（usecase はこれで分岐する）。

<h2 id="tocS_VerifyTotpRequest">VerifyTotpRequest</h2>
<!-- backwards compatibility -->
<a id="schemaverifytotprequest"></a>
<a id="schema_VerifyTotpRequest"></a>
<a id="tocSverifytotprequest"></a>
<a id="tocsverifytotprequest"></a>

```json
{
  "code": "123456"
}
```

2 段階目のコードの入力。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|code|object|true|none|認証アプリの 6 桁のコードか、リカバリーコード|

<h2 id="tocS_RecoveryCodes">RecoveryCodes</h2>
<!-- backwards compatibility -->
<a id="schemarecoverycodes"></a>
<a id="schema_RecoveryCodes"></a>
<a id="tocSrecoverycodes"></a>
<a id="tocsrecoverycodes"></a>

```json
{
  "recoveryCodes": [
    "ABCD-EFGH-IJKL-MNOP",
    "QRST-UVWX-YZ23-4567"
  ]
}
```

作り直したリカバリーコード。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|recoveryCodes|[string]|true|none|新しいリカバリーコード（10 個）。前のコードのうち、まだ使っていないものは使えなくなる。表示はこのときだけ|

<h2 id="tocS_ReauthenticationProblem">ReauthenticationProblem</h2>
<!-- backwards compatibility -->
<a id="schemareauthenticationproblem"></a>
<a id="schema_ReauthenticationProblem"></a>
<a id="tocSreauthenticationproblem"></a>
<a id="tocsreauthenticationproblem"></a>

```json
{
  "type": "/problems/reauthentication-failed",
  "title": "Forbidden",
  "status": 403,
  "detail": "現在のパスワードが正しくありません",
  "instance": "/api/users/me",
  "field": "currentPassword"
}
```

再認証の失敗の RFC 9457 Problem Details。パスワードの変更・アカウントの削除・リカバリーコードの作り直しで
送った現在のパスワードか 2 段階認証のコードが違うときに返す。どちらが違ったかを field で示す（拡張メンバー）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|
|field|string|true|none|違っていた入力（現在のパスワードか、2 段階認証のコード）|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/reauthentication-failed|
|title|Forbidden|
|status|403|
|field|currentPassword|
|field|secondFactorCode|

<h2 id="tocS_RecoveryCodesRequest">RecoveryCodesRequest</h2>
<!-- backwards compatibility -->
<a id="schemarecoverycodesrequest"></a>
<a id="schema_RecoveryCodesRequest"></a>
<a id="tocSrecoverycodesrequest"></a>
<a id="tocsrecoverycodesrequest"></a>

```json
{
  "currentPassword": "secret123",
  "secondFactorCode": "123456"
}
```

リカバリーコードの作り直しのための再認証。現在のパスワードと 2 段階認証のコードを送る。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|currentPassword|object|true|none|現在のパスワード|
|secondFactorCode|object|true|none|2 段階認証のコード（6 桁かリカバリーコード）|

<h2 id="tocS_deviceId">deviceId</h2>
<!-- backwards compatibility -->
<a id="schemadeviceid"></a>
<a id="schema_deviceId"></a>
<a id="tocSdeviceid"></a>
<a id="tocsdeviceid"></a>

```json
"string"
```

ログインした端末の ID（サーバー発行の cuid2、英数字 24 文字。リフレッシュトークンの系列 ID）。

<h2 id="tocS_Device">Device</h2>
<!-- backwards compatibility -->
<a id="schemadevice"></a>
<a id="schema_Device"></a>
<a id="tocSdevice"></a>
<a id="tocsdevice"></a>

```json
{
  "id": "rf9a2b3c4d5e6f7g8h9i0j1k",
  "ip": "203.0.113.1",
  "userAgent": "Mozilla/5.0",
  "createdAt": "2024-01-01T00:00:00.000Z",
  "lastUsedAt": "2024-01-02T00:00:00.000Z",
  "current": true
}
```

ログイン中の端末（今有効なリフレッシュトークンの系列）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|id|object|true|none|端末 ID|
|ip|string \| null|true|none|最後に使った IP アドレス（分からなければ null）|
|userAgent|string \| null|true|none|最後に使ったブラウザ（User-Agent。分からなければ null）|
|createdAt|string(date-time)|true|none|ログインした日時（ISO 8601）|
|lastUsedAt|string(date-time)|true|none|最後に使った日時（ISO 8601）|
|current|boolean|true|none|この端末か|

<h2 id="tocS_DeviceList">DeviceList</h2>
<!-- backwards compatibility -->
<a id="schemadevicelist"></a>
<a id="schema_DeviceList"></a>
<a id="tocSdevicelist"></a>
<a id="tocsdevicelist"></a>

```json
[
  {
    "id": "rf9a2b3c4d5e6f7g8h9i0j1k",
    "ip": "203.0.113.1",
    "userAgent": "Mozilla/5.0",
    "createdAt": "2024-01-01T00:00:00.000Z",
    "lastUsedAt": "2024-01-02T00:00:00.000Z",
    "current": true
  }
]
```

ログイン中の端末の一覧（最後に使った順）

<h2 id="tocS_NotFoundProblem">NotFoundProblem</h2>
<!-- backwards compatibility -->
<a id="schemanotfoundproblem"></a>
<a id="schema_NotFoundProblem"></a>
<a id="tocSnotfoundproblem"></a>
<a id="tocsnotfoundproblem"></a>

```json
{
  "type": "/problems/not-found",
  "title": "Not Found",
  "status": 404,
  "detail": "リソースが見つかりません。",
  "instance": "/api/posts"
}
```

存在しないリソースの RFC 9457 Problem Details。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/not-found|
|title|Not Found|
|status|404|

<h2 id="tocS_usernamePrefix">usernamePrefix</h2>
<!-- backwards compatibility -->
<a id="schemausernameprefix"></a>
<a id="schema_usernamePrefix"></a>
<a id="tocSusernameprefix"></a>
<a id="tocsusernameprefix"></a>

```json
"string"
```

ユーザー名の補完に使う検索語。ユーザー名の先頭の何文字か（`@al` まで打ったときの `al`）。
使える文字と長さは username と同じ。大文字・小文字は区別しない。

<h2 id="tocS_UserSummary">UserSummary</h2>
<!-- backwards compatibility -->
<a id="schemausersummary"></a>
<a id="schema_UserSummary"></a>
<a id="tocSusersummary"></a>
<a id="tocsusersummary"></a>

```json
{
  "id": "kx9a2b3c4d5e6f7g8h9i0j1k",
  "username": "alice",
  "fullName": "Alice",
  "profileImg": "/api/media/avatars/kx9a2b3c4d5e6f7g8h9i0j1k"
}
```

投稿に埋め込む軽量なユーザー表現。
エッジのペイロードを小さく保つため、フォロワー一覧のような重いデータは意図的に含めない。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|id|object|true|none|ユーザー ID|
|username|object|true|none|ユーザー名|
|fullName|string|true|none|表示名|
|profileImg|string \| null|true|none|プロフィール画像の配信 URL（`/api/media/…`。未設定なら null）|

<h2 id="tocS_UserSummaryList">UserSummaryList</h2>
<!-- backwards compatibility -->
<a id="schemausersummarylist"></a>
<a id="schema_UserSummaryList"></a>
<a id="tocSusersummarylist"></a>
<a id="tocsusersummarylist"></a>

```json
[
  {
    "id": "kx9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/kx9a2b3c4d5e6f7g8h9i0j1k"
  }
]
```

ユーザーの概要の一覧（ユーザー名の補完の候補・投稿のメンションなど）

<h2 id="tocS_UserProfile">UserProfile</h2>
<!-- backwards compatibility -->
<a id="schemauserprofile"></a>
<a id="schema_UserProfile"></a>
<a id="tocSuserprofile"></a>
<a id="tocsuserprofile"></a>

```json
{
  "id": "al9a2b3c4d5e6f7g8h9i0j1k",
  "username": "alice",
  "fullName": "Alice",
  "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
  "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
  "bio": "Web とコーヒーが好きです",
  "link": "https://example.com",
  "followersCount": 128,
  "followingCount": 87,
  "isFollowing": false,
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

プロフィール（自分・他人のプロフィール表示）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|id|object|true|none|ユーザー ID|
|username|object|true|none|ユーザー名|
|fullName|string|true|none|表示名|
|profileImg|string \| null|true|none|プロフィール画像の配信 URL（`/api/media/…`。未設定なら null）|
|coverImg|string \| null|true|none|カバー画像の配信 URL（`/api/media/…`。未設定なら null）|
|bio|string|true|none|自己紹介|
|link|string|true|none|外部リンク URL|
|followersCount|integer(int32)|true|none|フォロワー数|
|followingCount|integer(int32)|true|none|フォロー数|
|isFollowing|boolean|true|none|閲覧者がこのユーザーをフォローしているか（自分自身なら false）|
|createdAt|string(date-time)|true|none|アカウント作成日時（ISO 8601）|

<h2 id="tocS_UserProfileList">UserProfileList</h2>
<!-- backwards compatibility -->
<a id="schemauserprofilelist"></a>
<a id="schema_UserProfileList"></a>
<a id="tocSuserprofilelist"></a>
<a id="tocsuserprofilelist"></a>

```json
[
  {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k",
    "coverImg": "/api/media/covers/al9a2b3c4d5e6f7g8h9i0j1k",
    "bio": "Web とコーヒーが好きです",
    "link": "https://example.com",
    "followersCount": 128,
    "followingCount": 87,
    "isFollowing": false,
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
]
```

プロフィール一覧（おすすめユーザーなど）

<h2 id="tocS_cursor">cursor</h2>
<!-- backwards compatibility -->
<a id="schemacursor"></a>
<a id="schema_cursor"></a>
<a id="tocScursor"></a>
<a id="tocscursor"></a>

```json
"string"
```

次のページを取るためのカーソル。前のレスポンスの `nextCursor` をそのまま渡す（中身は見ない前提）。
省略すると先頭から返す。形は「最後の行の日時（UTC、ミリ秒まで）_ID」。形が違えば入口で 422 にする。

<h2 id="tocS_rows">rows</h2>
<!-- backwards compatibility -->
<a id="schemarows"></a>
<a id="schema_rows"></a>
<a id="tocSrows"></a>
<a id="tocsrows"></a>

```json
1
```

1 ページあたりの件数（1〜50）。既定は 20。ほかの数値と取り違えないよう brand を付ける。
D1 は 1 つのクエリに渡せるパラメータが 100 個までなので、投稿 ID を一覧で渡すクエリが
それを超えないよう上限を 50 にする。

<h2 id="tocS_UserProfilePage">UserProfilePage</h2>
<!-- backwards compatibility -->
<a id="schemauserprofilepage"></a>
<a id="schema_UserProfilePage"></a>
<a id="tocSuserprofilepage"></a>
<a id="tocsuserprofilepage"></a>

```json
{
  "items": [],
  "nextCursor": null
}
```

プロフィール一覧の 1 ページ（フォロー中・フォロワーの一覧）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|items|[UserProfileList](#schemauserprofilelist)|true|none|このページのユーザー（フォローした日時の新しい順）|
|nextCursor|string \| null|true|none|次のページのカーソル。もうなければ null|

<h2 id="tocS_bio">bio</h2>
<!-- backwards compatibility -->
<a id="schemabio"></a>
<a id="schema_bio"></a>
<a id="tocSbio"></a>
<a id="tocsbio"></a>

```json
"string"
```

自己紹介（160 文字以内）。空文字は「自己紹介なし」を意味し許可する。

<h2 id="tocS_profileLink">profileLink</h2>
<!-- backwards compatibility -->
<a id="schemaprofilelink"></a>
<a id="schema_profileLink"></a>
<a id="tocSprofilelink"></a>
<a id="tocsprofilelink"></a>

```json
"string"
```

プロフィールの外部リンク URL（http / https のみ、100 文字以内）。
ProfileView はこの値をそのまま `href` に渡すので、`javascript:` などの危険なスキームは
契約の段階で弾く（保存型 XSS 対策）。
空文字は「リンクなし」を意味し許可する（DB の既定値 `''` と同じ）。

<h2 id="tocS_newPassword">newPassword</h2>
<!-- backwards compatibility -->
<a id="schemanewpassword"></a>
<a id="schema_newPassword"></a>
<a id="tocSnewpassword"></a>
<a id="tocsnewpassword"></a>

```json
"stringst"
```

変更後のパスワード（password と同じ制約、8〜72 文字、UTF-8 で 72 バイト以内）。
Password とは別の brand を付け、パスワード変更で currentPassword（Password）と
newPassword を取り違える（新しい方で照合する・古い方を保存する）ことを
実行時バグではなく型エラーにする。

<h2 id="tocS_DeleteMeRequest">DeleteMeRequest</h2>
<!-- backwards compatibility -->
<a id="schemadeletemerequest"></a>
<a id="schema_DeleteMeRequest"></a>
<a id="tocSdeletemerequest"></a>
<a id="tocsdeletemerequest"></a>

```json
{
  "currentPassword": "secret123",
  "secondFactorCode": "123456"
}
```

アカウント削除のための再認証。破壊的で取り消せないので、現在のパスワードと 2 段階認証のコードを必須にする（JSON）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|currentPassword|object|true|none|現在のパスワード|
|secondFactorCode|object|true|none|2 段階認証のコード（6 桁かリカバリーコード）|

<h2 id="tocS_FeedType">FeedType</h2>
<!-- backwards compatibility -->
<a id="schemafeedtype"></a>
<a id="schema_FeedType"></a>
<a id="tocSfeedtype"></a>
<a id="tocsfeedtype"></a>

```json
"all"
```

投稿一覧のフィードの種類。

<h2 id="tocS_postId">postId</h2>
<!-- backwards compatibility -->
<a id="schemapostid"></a>
<a id="schema_postId"></a>
<a id="tocSpostid"></a>
<a id="tocspostid"></a>

```json
"string"
```

投稿 ID（サーバー発行の cuid2、英数字 24 文字）。

<h2 id="tocS_Post">Post</h2>
<!-- backwards compatibility -->
<a id="schemapost"></a>
<a id="schema_Post"></a>
<a id="tocSpost"></a>
<a id="tocspost"></a>

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "はじめての投稿です！",
  "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
  "author": {
    "id": "al9a2b3c4d5e6f7g8h9i0j1k",
    "username": "alice",
    "fullName": "Alice",
    "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
  },
  "repostCount": 3,
  "reposted": false,
  "likeCount": 12,
  "liked": true,
  "commentCount": 2,
  "bookmarked": false,
  "mentions": [],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

投稿（レスポンス表現）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|id|object|true|none|投稿 ID|
|text|string|false|none|本文（任意。img とどちらかは必須）|
|img|string|false|none|添付画像の配信 URL（`/api/media/…`。任意）|
|author|object|true|none|投稿者|
|repostCount|integer(int32)|true|none|リポスト数|
|reposted|boolean|true|none|閲覧者がリポスト済みか|
|likeCount|integer(int32)|true|none|いいね数|
|liked|boolean|true|none|閲覧者がいいね済みか|
|commentCount|integer(int32)|true|none|コメント数|
|bookmarked|boolean|true|none|閲覧者がブックマーク済みか（ブックマークは本人にしか見えないので、数は返さない）|
|repostedBy|object|false|none|このフィード項目をリポストしたユーザー（リポスト由来の項目のときだけ。元の投稿では省略）|
|mentions|[UserSummaryList](#schemausersummarylist)|true|none|本文でメンションされたユーザー（`@ユーザー名`。投稿したときに実在したユーザーだけ）。なければ空配列。<br>画面は、本文の `@ユーザー名` のうちここにあるものだけをプロフィールへのリンクにする。|
|createdAt|string(date-time)|true|none|作成日時（ISO 8601）|
|updatedAt|string(date-time)|true|none|更新日時（ISO 8601）|

<h2 id="tocS_PostList">PostList</h2>
<!-- backwards compatibility -->
<a id="schemapostlist"></a>
<a id="schema_PostList"></a>
<a id="tocSpostlist"></a>
<a id="tocspostlist"></a>

```json
[
  {
    "id": "po9a2b3c4d5e6f7g8h9i0j1k",
    "text": "はじめての投稿です！",
    "img": "/api/media/posts/po9a2b3c4d5e6f7g8h9i0j1k",
    "author": {
      "id": "al9a2b3c4d5e6f7g8h9i0j1k",
      "username": "alice",
      "fullName": "Alice",
      "profileImg": "/api/media/avatars/al9a2b3c4d5e6f7g8h9i0j1k"
    },
    "repostCount": 3,
    "reposted": false,
    "likeCount": 12,
    "liked": true,
    "commentCount": 2,
    "bookmarked": false,
    "mentions": [],
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z"
  }
]
```

投稿一覧

<h2 id="tocS_PostPage">PostPage</h2>
<!-- backwards compatibility -->
<a id="schemapostpage"></a>
<a id="schema_PostPage"></a>
<a id="tocSpostpage"></a>
<a id="tocspostpage"></a>

```json
{
  "items": [],
  "nextCursor": null
}
```

投稿一覧の 1 ページ。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|items|[PostList](#schemapostlist)|true|none|このページの投稿（新しい順）|
|nextCursor|string \| null|true|none|次のページのカーソル。もうなければ null|

<h2 id="tocS_postText">postText</h2>
<!-- backwards compatibility -->
<a id="schemaposttext"></a>
<a id="schema_postText"></a>
<a id="tocSposttext"></a>
<a id="tocsposttext"></a>

```json
"string"
```

投稿の本文（1〜280 文字）。前後の空白は除く。本文なしで画像だけを投稿するときは、項目ごと省略する。
メンション（`@ユーザー名`）は 10 人まで。

<h2 id="tocS_ForbiddenProblem">ForbiddenProblem</h2>
<!-- backwards compatibility -->
<a id="schemaforbiddenproblem"></a>
<a id="schema_ForbiddenProblem"></a>
<a id="tocSforbiddenproblem"></a>
<a id="tocsforbiddenproblem"></a>

```json
{
  "type": "/problems/forbidden",
  "title": "Forbidden",
  "status": 403,
  "detail": "このリソースにアクセスする権限がありません。",
  "instance": "/api/posts"
}
```

権限のない操作（他人の投稿の削除）の RFC 9457 Problem Details。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|type|string|true|none|problem type の識別子（API のベース URI を基準に解決する相対 URI 参照）|
|title|string|true|none|problem type の短い要約|
|status|number|true|none|HTTP ステータスコード（RFC 9457 に従い本文にも記載）|
|detail|string|true|none|この発生に固有の説明|
|instance|string|true|none|この発生を識別する URI 参照（リクエストパス）|

#### Enumerated Values

|Property|Value|
|---|---|
|type|/problems/forbidden|
|title|Forbidden|
|status|403|

<h2 id="tocS_commentId">commentId</h2>
<!-- backwards compatibility -->
<a id="schemacommentid"></a>
<a id="schema_commentId"></a>
<a id="tocScommentid"></a>
<a id="tocscommentid"></a>

```json
"string"
```

コメント ID（サーバー発行の cuid2、英数字 24 文字）。

<h2 id="tocS_Comment">Comment</h2>
<!-- backwards compatibility -->
<a id="schemacomment"></a>
<a id="schema_Comment"></a>
<a id="tocScomment"></a>
<a id="tocscomment"></a>

```json
{
  "id": "co9a2b3c4d5e6f7g8h9i0j1k",
  "postId": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "いいですね！",
  "author": {
    "id": "bo9a2b3c4d5e6f7g8h9i0j1k",
    "username": "bob",
    "fullName": "Bob",
    "profileImg": "/api/media/avatars/bo9a2b3c4d5e6f7g8h9i0j1k"
  },
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

投稿へのコメント（レスポンス表現）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|id|object|true|none|コメント ID|
|postId|object|true|none|コメントされた投稿の ID|
|text|string|true|none|本文|
|author|object|true|none|コメントを書いたユーザー|
|createdAt|string(date-time)|true|none|作成日時（ISO 8601）|

<h2 id="tocS_CommentList">CommentList</h2>
<!-- backwards compatibility -->
<a id="schemacommentlist"></a>
<a id="schema_CommentList"></a>
<a id="tocScommentlist"></a>
<a id="tocscommentlist"></a>

```json
[
  {
    "id": "co9a2b3c4d5e6f7g8h9i0j1k",
    "postId": "po9a2b3c4d5e6f7g8h9i0j1k",
    "text": "いいですね！",
    "author": {
      "id": "bo9a2b3c4d5e6f7g8h9i0j1k",
      "username": "bob",
      "fullName": "Bob",
      "profileImg": "/api/media/avatars/bo9a2b3c4d5e6f7g8h9i0j1k"
    },
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
]
```

コメント一覧

<h2 id="tocS_CommentPage">CommentPage</h2>
<!-- backwards compatibility -->
<a id="schemacommentpage"></a>
<a id="schema_CommentPage"></a>
<a id="tocScommentpage"></a>
<a id="tocscommentpage"></a>

```json
{
  "items": [],
  "nextCursor": null
}
```

コメント一覧の 1 ページ。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|items|[CommentList](#schemacommentlist)|true|none|このページのコメント（新しい順）|
|nextCursor|string \| null|true|none|次のページのカーソル。もうなければ null|

<h2 id="tocS_commentText">commentText</h2>
<!-- backwards compatibility -->
<a id="schemacommenttext"></a>
<a id="schema_commentText"></a>
<a id="tocScommenttext"></a>
<a id="tocscommenttext"></a>

```json
"string"
```

コメントの本文（1〜280 文字）。前後の空白は除く。

<h2 id="tocS_CreateCommentRequest">CreateCommentRequest</h2>
<!-- backwards compatibility -->
<a id="schemacreatecommentrequest"></a>
<a id="schema_CreateCommentRequest"></a>
<a id="tocScreatecommentrequest"></a>
<a id="tocscreatecommentrequest"></a>

```json
{
  "text": "いいですね！"
}
```

コメントの作成。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|text|object|true|none|本文。前後の空白は契約側で除去する。|

<h2 id="tocS_notificationId">notificationId</h2>
<!-- backwards compatibility -->
<a id="schemanotificationid"></a>
<a id="schema_notificationId"></a>
<a id="tocSnotificationid"></a>
<a id="tocsnotificationid"></a>

```json
"string"
```

通知 ID（サーバー発行の cuid2、英数字 24 文字）。

<h2 id="tocS_NotificationType">NotificationType</h2>
<!-- backwards compatibility -->
<a id="schemanotificationtype"></a>
<a id="schema_NotificationType"></a>
<a id="tocSnotificationtype"></a>
<a id="tocsnotificationtype"></a>

```json
"follow"
```

通知の種類。schema.prisma の enum NotificationType と同じ値にそろえる。

<h2 id="tocS_NotificationPost">NotificationPost</h2>
<!-- backwards compatibility -->
<a id="schemanotificationpost"></a>
<a id="schema_NotificationPost"></a>
<a id="tocSnotificationpost"></a>
<a id="tocsnotificationpost"></a>

```json
{
  "id": "po9a2b3c4d5e6f7g8h9i0j1k",
  "text": "@alice こんにちは！"
}
```

通知のもとになった投稿の抜粋（メンションされた投稿・いいねやコメントをされた自分の投稿）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|id|object|true|none|投稿 ID|
|text|string|false|none|本文|

<h2 id="tocS_Notification">Notification</h2>
<!-- backwards compatibility -->
<a id="schemanotification"></a>
<a id="schema_Notification"></a>
<a id="tocSnotification"></a>
<a id="tocsnotification"></a>

```json
{
  "id": "no9a2b3c4d5e6f7g8h9i0j1k",
  "type": "follow",
  "read": false,
  "from": {
    "id": "bo9a2b3c4d5e6f7g8h9i0j1k",
    "username": "bob",
    "fullName": "Bob",
    "profileImg": "/api/media/avatars/bo9a2b3c4d5e6f7g8h9i0j1k"
  },
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

通知

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|id|object|true|none|通知 ID|
|type|object|true|none|種類（follow / mention / like / comment）|
|read|boolean|true|none|既読フラグ|
|from|object|true|none|通知を発生させたユーザー|
|post|object|false|none|通知のもとになった投稿（mention / like / comment のとき。follow では省略）|
|createdAt|string(date-time)|true|none|作成日時（ISO 8601）|

<h2 id="tocS_NotificationList">NotificationList</h2>
<!-- backwards compatibility -->
<a id="schemanotificationlist"></a>
<a id="schema_NotificationList"></a>
<a id="tocSnotificationlist"></a>
<a id="tocsnotificationlist"></a>

```json
[
  {
    "id": "no9a2b3c4d5e6f7g8h9i0j1k",
    "type": "follow",
    "read": false,
    "from": {
      "id": "bo9a2b3c4d5e6f7g8h9i0j1k",
      "username": "bob",
      "fullName": "Bob",
      "profileImg": "/api/media/avatars/bo9a2b3c4d5e6f7g8h9i0j1k"
    },
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
]
```

通知一覧

<h2 id="tocS_NotificationPage">NotificationPage</h2>
<!-- backwards compatibility -->
<a id="schemanotificationpage"></a>
<a id="schema_NotificationPage"></a>
<a id="tocSnotificationpage"></a>
<a id="tocsnotificationpage"></a>

```json
{
  "items": [],
  "nextCursor": null,
  "unreadCount": 0
}
```

通知一覧の 1 ページ。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|items|[NotificationList](#schemanotificationlist)|true|none|このページの通知（新しい順）|
|nextCursor|string \| null|true|none|次のページのカーソル。もうなければ null|
|unreadCount|integer(int32)|true|none|未読の通知の数（ページに関係なく全件）|

<h2 id="tocS_MediaPrefix">MediaPrefix</h2>
<!-- backwards compatibility -->
<a id="schemamediaprefix"></a>
<a id="schema_MediaPrefix"></a>
<a id="tocSmediaprefix"></a>
<a id="tocsmediaprefix"></a>

```json
"posts"
```

画像の種類（R2 オブジェクトキーの prefix）。

<h2 id="tocS_LinkPreview">LinkPreview</h2>
<!-- backwards compatibility -->
<a id="schemalinkpreview"></a>
<a id="schema_LinkPreview"></a>
<a id="tocSlinkpreview"></a>
<a id="tocslinkpreview"></a>

```json
{
  "url": "https://hono.dev/",
  "title": "Hono - Web framework built on Web Standards",
  "description": "Fast, lightweight, built on Web Standards. Support for any JavaScript runtime.",
  "image": "https://hono.dev/images/hono-title.png",
  "siteName": "Hono"
}
```

リンクプレビュー（Open Graph メタデータ）。解決できなかった項目は null。
フロントは title か image があるときだけカードを描き、それ以外は素のリンクのまま残す（ベストエフォート）。

### Properties

|Name|Type|Required|Restrictions|Description|
|---|---|---|---|---|
|url|string|true|none|対象 URL（リクエストされた URL をそのまま返す）|
|title|string \| null|true|none|ページタイトル（og:title、なければ <title>）|
|description|string \| null|true|none|説明（og:description、なければ meta description）|
|image|string \| null|true|none|サムネイル画像 URL（og:image を絶対 URL に解決したもの）|
|siteName|string \| null|true|none|サイト名（og:site_name）|
