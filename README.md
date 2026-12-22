# Pulsate

[![Build CI Badge](https://github.com/pulsate-dev/pulsate/actions/workflows/build.yaml/badge.svg)](https://github.com/pulsate-dev/pulsate/actions/workflows/build.yaml)
[![Discord Badge](https://img.shields.io/discord/1155472831744856164?label=Discord&color=5865F2)](https://link.pulsate.dev/discord)
[![Follow Badge](https://img.shields.io/badge/Follow_me!-black?logo=x&logoColor=white)](https://link.pulsate.dev/x)
[![License Badge](https://img.shields.io/static/v1?label=Licence&message=Apache-2.0&color=BF485A)](./LICENSE)

Pulsate は，[ActivityPub](#activitypub-とは) 実装における次世代の分散型 SNS です．変更が容易で，高速，かつ開発者とユーザーにとって使いやすいことを目指しています．

> [!IMPORTANT]
>
> Pulsate は現在開発段階(pre-alpha)にあります．正式リリース版には，機能が不足していたり，想定外の不具合が含まれていたりする場合があります．

## ナビゲーション

- [ディスカッション](https://link.pulsate.dev/discussions)
- [コントリビューションガイド](./CONTRIBUTING.md)

## 目次

- [ナビゲーション](#ナビゲーション)
- [目次](#目次)
- [機能](#機能)
- [プロジェクトの目標](#プロジェクトの目標)
- [ActivityPub とは](#activitypub-とは)
- [貢献](#貢献)
- [セキュリティポリシー](#セキュリティポリシー)
- [ライセンス](#ライセンス)

## 機能

- 🏎️ **パフォーマンス**: Pulsate は，Misskey や Mastodon などの [ActivityPub](#activitypub-とは) 実装より高速になるよう設計されています．
- 🌎 **連合(Federation)**: Pulsate は ActivityPub プロトコルを使い，他のサーバー([Misskey](https://misskey-hub.net) や [Mastodon](https://joinmastodon.org) など)と通信する分散型 SNS です．
- 🪄 **カスタマイズ性**: Pulsate は，容易に変更・カスタマイズできるよう設計されています．外観の変更，新機能の追加，既存機能の削除が可能です．また API リファレンスと充実したコミュニティサポートがあり，サードパーティ製クライアントの開発も容易です．
- 🔒 **セキュリティ**: Pulsate はセキュリティを重視し，ユーザーデータが保護され安全であることを目指しています．
- ❤️ **使いやすさ**: Pulsate は，直感的で分かりやすいインターフェースにより，簡単に使えるよう設計されています．

## プロジェクトの目標

**高速で安全な ActivityPub 実装**

1. パフォーマンス重視
2. セキュリティへの注力
3. ActivityPub 仕様の重視

Pulsate プロジェクトは，Misskey や Mastodon より高速な次世代の ActivityPub 実装を作ることを目指しています．

私たちは，パフォーマンスの改善とセキュリティに重点を置いたソフトウェアを提供しており，各 API リクエストへの応答もその対象に含めています．

詳しくは [こちら](https://spec.pulsate.dev/project.html) をご覧ください．

## ActivityPub とは

> [!WARNING]
>
> Pulsate は ActivityPub に関する実装をまだ開始していません．

ActivityPub は，オープンソースで分散型の SNS プロトコルです．標準化されたモデルを提供し，アプリケーション同士がアクティビティを共有できるようにします．それにより，複数のサーバーにまたがって通信できます．

ActivityPub により，SNS のユーザーは互いにフォローしたり，投稿を共有したりできます．また，異なるソフトウェア実装を使う異なるサーバー間でもやり取りできます．分散型という性質によりユーザーはデータをより自分で管理・制御でき，情報が 1 つの集中型サーバーに置かれることもありません．代わりに各サーバーが自身のデータとポリシーを保持するため，独占や検閲に対抗できます．

## 貢献

Pulsate の開発に参加したい場合は，必ず[コントリビューションガイド](./CONTRIBUTING.md)をお読みください．

Pulsate に関する議論は，公式 Discord で行われています．[こちら](https://link.pulsate.dev/discord)から参加できます．

## セキュリティポリシー

セキュリティアドバイザリ，脆弱性の報告先，サポート状況については [セキュリティポリシー](./SECURITY.md) を確認してください．

## ライセンス

Copyright © 2023-2026 Sho Sakuma & Pulsate Project Team ([コントリビューター一覧](./AUTHORS.md))

Pulsate は [**Apache License 2.0**](./LICENSE) のもとで頒布されるオープンソースソフトウェアです．
