# コントリビュートガイド

Pulsate プロジェクトへの参加方法を説明するガイドです．

- [Issues](#issues)
- [Pull Requests](#pull-requests)
  - [レビュー](#レビュー)
- [コミットメッセージ](#コミットメッセージ)
- [開発環境](#開発環境)
  - [ツールのインストール](#ツールのインストール)
  - [パッケージのインストール](#パッケージのインストール)
  - [Prisma Client の生成と更新](#prisma-client-の生成と更新)
  - [Docker Compose で起動](#docker-compose-で起動)
- [スタイルガイド](#スタイルガイド)
  - [TypeScript](#typescript)
    - [null と undefined](#null-と-undefined)
    - [any と unknown](#any-と-unknown)
    - [引用符](#引用符)
    - [配列](#配列)
- [データベーススキーマのマイグレーション](#データベーススキーマのマイグレーション)
  - [新しいマイグレーションファイルの作成](#新しいマイグレーションファイルの作成)
    - [SQL マイグレーションファイル作成の推奨事項](#sql-マイグレーションファイル作成の推奨事項)
  - [マイグレーションの適用](#マイグレーションの適用)
  - [マイグレーションのロールバック](#マイグレーションのロールバック)

**「Contribution」の前に**:

- すべてのコントリビューターおよびメンテナーは [Code of Conduct](https://github.com/pulsate-dev/.github?tab=coc-ov-file) に従う必要があります．
- Pulsate のモデルと設計については [Pulsate Specification](https://spec.pulsate.dev) を参照してください．

## Issues

Pulsate では以下の Issue を受け付けています．

- [バグ報告](https://github.com/pulsate-dev/pulsate/issues/new?assignees=&labels=bug&projects=&template=bug_report.yml)
- [機能要望](https://github.com/pulsate-dev/pulsate/issues/new?assignees=&labels=feature&projects=&template=feature_request.yml)

これらの Issue は，フォームに記入することで投稿できます．

投稿したい Issue の種類がここに記載されていない場合は，[こちら](https://github.com/pulsate-dev/pulsate/issues/new) から空の Issue を投稿できます．

投稿前に以下の点を確認してください．

- 同様の Issue がすでに投稿されていないこと．
  - [こちら](https://github.com/pulsate-dev/pulsate/issues?q=) で確認できます．
- (バグ報告のみ)セキュリティに関するバグではないこと．
  - セキュリティに関するバグ報告を行う場合は，**Issue としてではなく**，適切な方法で報告してください．詳しくは [セキュリティポリシー](./SECURITY.md) を確認してください．

## Pull Requests

Pulsate では Pull Request の提出を歓迎します．

Pull Request を提出するには，**なぜこの変更が必要か**と**変更内容の概要**を明確にする必要があります．

Pull Request を作成すると，あらかじめ用意されたテンプレートがプレースホルダーとして表示されます．テンプレートに従って，提出する Pull Request の内容を記述してください．

Pull Request を提出する前に，以下の点を確認してください．

- 提出しようとしている Pull Request が，すでに提出されている Pull Request と同じではないこと．
  - [こちら](https://github.com/pulsate-dev/pulsate/pulls?q=) で確認できます．
- 作業中の Pull Request を提出しようとしていないこと．
  - 作業中の Pull Request を提出する場合は，[Draft として提出](https://docs.github.com/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/changing-the-stage-of-a-pull-request) してください．
- Pull Request のタイトルが [Conventional Commits](#コミットメッセージ) に従っていること

作成が完了したら，`pnpm format` を実行してコードを整形し，`pnpm lint` を実行してコードを検査してください．(VSCode で [Oxc 拡張](https://marketplace.visualstudio.com/items?itemName=oxc.oxc-vscode) を使用している場合は自動で整形されます．)

Pull Request はメンテナーによるレビューと承認を経たあとでマージできます．

### レビュー

レビューを受ける際は，以下の点を心がけてください．

- メンテナーからの質問に答えること．
  - レビュー中に変更内容についてメンテナーから質問があった場合は，回答してください．レビューを円滑に進めるために役立ちます．

## コミットメッセージ

Pulsate のコミットメッセージは [Conventional Commits](https://www.conventionalcommits.org/ja/v1.0.0/) に従う必要があります．

- コミットメッセージは以下の形式で記述してください．

```text
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

- `type` には変更内容に適した「種類」を指定してください．
  - 例えば **新機能の追加** は `feat`，**バグ修正** は `fix` です．
- 後方互換性を損なう変更を行う場合は，`scope` に `!` を設定し，`body` に破壊的変更の内容を記述してください．
  - このような変更を行う場合は，Issue または Discussion でメンテナーに連絡してください．多くの場合，このような変更は望まれていません．

## 開発環境

Pulsate は [mise](https://mise.jdx.dev/) で開発ツールのバージョンを固定しています．Node.js と pnpm のバージョンはリポジトリルートの `.tool-versions` ファイルに記載されており，mise がこのファイルを直接読み込みます．

### ツールのインストール

1. mise をインストールします．詳しくは [mise のインストールガイド](https://mise.jdx.dev/getting-started.html) を参照してください．
2. **Pulsate のルートディレクトリ**で `mise install` を実行します．これにより，`.tool-versions` に記載された Node.js と pnpm がインストールされます．
3. `node --version` と `pnpm --version` を実行し，`.tool-versions` のバージョンと一致していることを確認してください．

> [!WARNING]
>
> mise の外でインストールされた Node.js や pnpm(Corepack を含む)は使用しないでください．Pulsate の CI と Docker イメージは `.tool-versions` のバージョンのみを使用します．

### パッケージのインストール

Pulsate はパッケージの管理に [pnpm](https://pnpm.io/ja/) を使用します．pnpm は mise から提供されるため，先に `mise install` を実行してから，パッケージをインストールしてください．

```sh
mise install
pnpm install
```

### Prisma Client の生成と更新

Prisma のスキーマ定義から Prisma Client を生成するには，以下のコマンドを実行します．(`prepare` スクリプトで定義されており，依存関係の更新時に自動で実行されます．)

```sh
pnpm build:prisma
```

このコマンドは `node_modules/.prisma/client` に Prisma Client を生成します．使用するときは，ここからクライアントをインポートできます．

モデルを変更した場合は，このコマンドを再度実行することで Prisma Client を更新できます．

### Docker Compose で起動

リポジトリルートの `compose.yaml` は，PostgreSQL，Valkey，NATS JetStream，Pulsate 本体を含む開発環境全体を起動します．必要なのは Compose v2 がインストールされた [Docker](https://docs.docker.com/get-started/) のみです．

```sh
docker compose up --build
```

コンテナが起動すると，API は `http://localhost:3000` で，API リファレンスは `http://localhost:3000/reference` で提供されます．

| Service   | Port                       | Description                                                              |
| --------- | -------------------------- | ------------------------------------------------------------------------ |
| `pulsate` | 3000                       | `Dockerfile` からビルドされ，`NODE_ENV=production` で実行される Pulsate |
| `db`      | 5432                       | PostgreSQL 18                                                            |
| `kv`      | 6379                       | Valkey                                                                   |
| `nats`    | 4222                       | JetStream が有効な NATS                                                  |
| `mailpit` | 1025 (SMTP), 8025 (Web UI) | 開発用のメールキャッチャー．`--profile dev` を指定した場合のみ起動します(下記参照)  |

ソースコードはマウントされるのではなく `pulsate` イメージにコピーされるため，コードを変更した後は `docker compose up --build` を再度実行してください．

#### データベースマイグレーションの適用

この環境はマイグレーションを自動で適用しません．Pulsate は常に Prisma リポジトリを使用するため，API を使用する前にスキーマが存在している必要があります．データベースを起動し，ホストからマイグレーションを適用してください．

```sh
docker compose up -d db
env DATABASE_URL='postgresql://pulsate:pulsate_db_pass@localhost:5432/pulsate?schema=public' pnpm exec prisma migrate deploy
```

マイグレーションを追加する変更を pull した後は，2 つ目のコマンドを再度実行してください．

#### 開発用メールキャッチャーの利用

`pulsate` コンテナの `SMTP_HOST` は `mailpit` を指していますが，`mailpit` は `dev` プロファイルを指定した場合のみ起動します．指定しないとメール送信に失敗します．起動するには，以下のコマンドを実行してください．

```sh
docker compose --profile dev up --build
```

送信されたメールは，`http://localhost:8025` の Mailpit Web UI で確認できます．

#### 停止とリセット

```sh
# Stop the containers and keep the data
docker compose down

# Stop the containers and delete the database, Valkey and NATS data
docker compose down --volumes
```

#### Docker の外で Pulsate を実行する

インフラを Docker で実行したまま，ホスト上で `pnpm start` を実行する場合は，依存するサービスのみを起動してください．`pnpm start` はリポジトリルートの `.env` ファイルから環境変数を読み込み，接続先のデフォルトは `localhost` を指しています．

起動には PostgreSQL と Valkey が必要です．また，[マイグレーション](#データベースマイグレーションの適用) を適用しておく必要があります．

```sh
docker compose up -d db kv
pnpm start
```

NATS (EventBus) とメールも使用する場合は，`nats` も起動し，`NODE_ENV=production` を設定してください．

## スタイルガイド

Pulsate 開発のためのスタイルガイドです．

- これらの設定は oxfmt，oxlint，.editorconfig によって適用されます．
  - エディターや IDE によっては，専用のプラグインのインストールが必要な場合があります．
  - 詳しくは [こちら](https://editorconfig.org/#download) を参照してください．

---

- すべてのファイルで，行末の空白を削除してください．
  - Markdown の場合は，行末の空白が改行を意味するため，削除する必要はありません．
- すべてのファイルで，末尾に改行を 1 つ入れてください．
- すべてのファイルで，インデントには `space` を使用してください．
  - インデントの幅は `2` 文字程度です．
- 改行コードには `lf` を使用してください．
- 文字エンコーディングには `utf-8` を使用してください．

### TypeScript

基本的な命名規則は [TypeScript Coding guidelines](https://github.com/microsoft/TypeScript/wiki/Coding-guidelines) に従います．

略語や複合語の短縮形は，1 つの単語として扱います．例えば，`UUUID` の場合は `Uuid` を，`HTTPS` の場合は `Https` を使用します．

1 文字の単語の場合(例: `X_CONTENT`)は，`_` を省略して `XCONTENT` のように書きます．

また，`camelCase` を使用する場面では，全体を 1 つの単語として扱います．例えば，アカウント ID を表す変数名は `accountId` です．

- 変数名と関数名は `camelCase` にします．
- クラス名は `PascalCase` にします．
  - クラスのメンバーとメソッド名は `camelCase` にします．
- インターフェース名は `PascalCase` にします．
  - インターフェースのメンバー名は `camelCase` にします．
- enum の名前とメンバーは `PascalCase` にします．
- 型名は `PascalCase` にします．
  - 型のメンバー名は `camelCase` にします．
- 名前空間名は `PascalCase` にします．
- ファイル名は `camelCase` にします．
  - 単語が 1 つの場合は `lowercase` を使用します．

#### null と undefined

Pulsate は `mini-fn` と呼ばれる関数型プログラミングのライブラリを使用しています．

`mini-fn` には直和型 `Option<T>` があるため，型を `T | undefined` にするか `T | null` にするかを考える必要はありません．

直和型を扱うための専用の関数があるため，`null` や `undefined` を扱いたい場合は，代わりに `Option` や `Result` を使用できます．

```ts
/* Type Guard. Required for TypeScript to determine the type at code branches. */

// The `res` in this state is of type `Option<Account>` and it is not determined whether the value exists or not.
const res = await this.accountRepository.findByName(name);
// Check whether the value `res` exists or not by type guarding. If not, it is an error.
if (Option.isNone(res)) {
  return Result.err(new Error('account not found'));
}
// Fix `res` as `account`.
const account = Option.unwrap(res);
```

値が存在しないかもしれないプロパティを定義する場合は，`null` や `undefined` を使わず，`?` を使用してください．

```ts
// Good
interface Foo {
  x?: string;
}

// Bad
interface Foo {
  x: string | undefined;
  y: string | null;
}
```

#### any と unknown

`any` は使用せず，`unknown` を使用してください．

`any` を返す型付けされた API を使用する場合は，すぐに `unknown` への型アサーションを行ってください．

```ts
// Good
const foo = 'apple' as unknown

// Bad
const foo = 'apple' as any
```

#### 引用符

文字列にはシングルクォートを使用してください．

```ts
// Good
const a = 'hoge';

// Bad
const a = "hoge";
```

#### 配列

配列を宣言するときは，読みやすさのために型注釈を付けてください．

```ts
// Good
const a: string[]

// Bad
const a: Array<string>
```

#### クラス

クラスのフィールドには，ハードプライベートの `#foo` を使用してください．

```ts
// Good
class Foo {
  #bar: number = 0;
}

// Bad
class Foo {
  private bar: number = 0;
}
```

## データベーススキーマのマイグレーション

Pulsate はデータベーススキーマのマイグレーションに Prisma を使用しています．  
詳しくは [Prisma のドキュメント](https://www.prisma.io/docs/orm/prisma-migrate/getting-started) を参照してください．
