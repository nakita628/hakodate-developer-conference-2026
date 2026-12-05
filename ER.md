```mermaid
erDiagram
    users ||--o{ recovery_codes : "(id) - (userId)"
    users ||--o{ refresh_tokens : "(id) - (userId)"
    users ||--o{ posts : "(id) - (authorId)"
    users ||--o{ follows : "(id) - (followerId)"
    users ||--o{ follows : "(id) - (followingId)"
    users ||--o{ reposts : "(id) - (userId)"
    posts ||--o{ reposts : "(id) - (postId)"
    users ||--o{ likes : "(id) - (userId)"
    posts ||--o{ likes : "(id) - (postId)"
    users ||--o{ bookmarks : "(id) - (userId)"
    posts ||--o{ bookmarks : "(id) - (postId)"
    posts ||--o{ comments : "(id) - (postId)"
    users ||--o{ comments : "(id) - (authorId)"
    posts ||--o{ mentions : "(id) - (postId)"
    users ||--o{ mentions : "(id) - (userId)"
    users ||--o{ notifications : "(id) - (fromId)"
    users ||--o{ notifications : "(id) - (toId)"
    posts |o--o{ notifications : "(id) - (postId)"
    users {
        string id PK "ユーザー ID"
        string username "ユーザー名（登録したときの表記のまま表示する）"
        string usernameKey UK "ユーザー名を小文字にしたもの。大文字・小文字を区別しない一意性と検索に使う（alice がいれば Alice は登録できない）"
        string fullName "表示名"
        string email UK "メールアドレス"
        string password "ハッシュ化したパスワード"
        string profileImg "プロフィール画像のキー（未設定なら null）"
        string coverImg "カバー画像のキー（未設定なら null）"
        string bio "自己紹介"
        string link "外部リンク URL"
        string totpSecret "2 段階認証（TOTP）の秘密の値。TOTP_ENCRYPTION_KEY で暗号化したもの（AES-GCM）。設定を始める前は null"
        datetime totpEnabledAt "2 段階認証を有効にした日時。設定の途中（コードを確かめる前）は null"
        int totpLastCounter "最後に受け付けた 6 桁のコードの番号（30 秒ごとの区切り）。同じコードを 2 回使えないようにする"
        int totpFailedCount "6 桁のコードを続けて間違えた回数。合えば 0 に戻す。上限に達したら 0 に戻して totpLockedUntil を入れる"
        datetime totpLockedUntil "6 桁のコードを受け付けない期限（コードを続けて間違えたとき）。リカバリーコードは受け付ける"
        datetime createdAt "作成日時"
        datetime updatedAt "更新日時"
    }
    recovery_codes {
        string id PK "リカバリーコード ID"
        string userId FK "ユーザー ID"
        string codeHash UK "コードの SHA-256（16 進）。コードそのものは保存しない"
        datetime createdAt "作った日時"
        datetime usedAt "使った日時（まだ使っていなければ null）"
    }
    refresh_tokens {
        string id PK "系列 ID（ログインした端末ごと。リフレッシュトークンの fam クレーム）"
        string userId FK "ユーザー ID"
        string currentJti "今有効なリフレッシュトークンの ID（jti）。リフレッシュのたびに新しくする"
        string previousJti "1 つ前のリフレッシュトークンの ID。同時に届いたリクエストのために、入れ替えから少しの間だけ許す"
        datetime rotatedAt "最後に jti を入れ替えた日時"
        datetime createdAt "ログインした日時"
        datetime lastUsedAt "最後にリフレッシュした日時"
        datetime expiresAt "有効期限（最後のリフレッシュから 30 日）"
        datetime absoluteExpiresAt "ログインからの有効期限の上限（90 日）"
        datetime revokedAt "取り消した日時（有効なら null）"
        string revokedReason "取り消した理由（logout / logout_all / remote_logout / password_change / device_limit / reuse_detected）"
        string ip "最後に使った IP アドレス"
        string userAgent "最後に使ったブラウザ（User-Agent）"
    }
    posts {
        string id PK "投稿 ID"
        string text "本文"
        string img "画像のキー"
        string authorId FK "投稿者 ID"
        datetime createdAt "作成日時"
        datetime updatedAt "更新日時"
    }
    follows {
        string followerId PK, FK "フォローする側"
        string followingId PK, FK "フォローされる側"
        datetime createdAt "作成日時"
    }
    reposts {
        string userId PK, FK "ユーザー ID"
        string postId PK, FK "投稿 ID"
        datetime createdAt "作成日時"
    }
    likes {
        string userId PK, FK "いいねしたユーザーの ID"
        string postId PK, FK "いいねされた投稿の ID"
        datetime createdAt "作成日時"
    }
    bookmarks {
        string userId PK, FK "ブックマークしたユーザーの ID"
        string postId PK, FK "ブックマークされた投稿の ID"
        datetime createdAt "作成日時"
    }
    comments {
        string id PK "コメント ID"
        string text "本文"
        string postId FK "コメントされた投稿の ID"
        string authorId FK "コメントを書いたユーザーの ID"
        datetime createdAt "作成日時"
    }
    mentions {
        string postId PK, FK "投稿 ID"
        string userId PK, FK "メンションされたユーザーの ID"
        datetime createdAt "作成日時"
    }
    notifications {
        string id PK "通知 ID"
        notificationtype type UK "種類"
        boolean read "既読フラグ"
        string fromId FK, UK "通知を発生させたユーザーの ID"
        string toId FK, UK "通知先ユーザーの ID"
        string postId FK, UK "通知のもとになった投稿の ID（mention / like / comment のとき。follow では null）"
        datetime createdAt "作成日時"
    }
```
