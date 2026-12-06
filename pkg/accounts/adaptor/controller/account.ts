import type { z } from '@hono/zod-openapi';
import { Cat, Option, Result } from '@mikuroxina/mini-fn';

import type { Medium, MediumID } from '../../../drive/model/medium.ts';
import type { Principal } from '../../../internal/policy/principal.ts';
import type { AccountID, AccountName } from '../../model/account.ts';
import type { AccountFollow } from '../../model/follow.ts';
import type { AccountFollowCount } from '../../model/repository.ts';
import type { SessionID } from '../../model/session.ts';
import type { AuthenticateService } from '../../service/authenticate.ts';
import type {
  AuthenticationToken,
  AuthenticationTokenService,
} from '../../service/authenticationTokenService.ts';
import type { AccountAvatarService } from '../../service/avatar.ts';
import type { EditService } from '../../service/edit.ts';
import type { FetchService } from '../../service/fetch.ts';
import type { FetchFollowService } from '../../service/fetchFollow.ts';
import type { FollowService } from '../../service/follow.ts';
import type { FreezeService } from '../../service/freeze.ts';
import type { AccountHeaderService } from '../../service/header.ts';
import type { RegisterService } from '../../service/register.ts';
import type { FetchRelationshipService } from '../../service/relationships.ts';
import type { ResendVerifyTokenService } from '../../service/resendToken.ts';
import type { SessionService } from '../../service/session.ts';
import type { SilenceService } from '../../service/silence.ts';
import type { UnfollowService } from '../../service/unfollow.ts';
import type { VerifyAccountTokenService } from '../../service/verifyToken.ts';
import type {
  CreateAccountResponseSchema,
  GetAccountFollowerSchema,
  GetAccountFollowingSchema,
  GetAccountRelationshipsResponseSchema,
  GetAccountResponseSchema,
  LoginResponseSchema,
  RefreshResponseSchema,
  UpdateAccountResponseSchema,
} from '../validator/schema.ts';

export class AccountController {
  readonly #registerService: RegisterService;
  readonly #editService: EditService;
  readonly #fetchService: FetchService;
  readonly #freezeService: FreezeService;
  readonly #verifyAccountTokenService: VerifyAccountTokenService;
  readonly #authenticateService: AuthenticateService;
  readonly #silenceService: SilenceService;
  readonly #followService: FollowService;
  readonly #unFollowService: UnfollowService;
  readonly #fetchFollowService: FetchFollowService;
  readonly #resendTokenService: ResendVerifyTokenService;
  readonly #headerService: AccountHeaderService;
  readonly #avatarService: AccountAvatarService;
  readonly #authenticationTokenService: AuthenticationTokenService;
  readonly #fetchRelationshipService: FetchRelationshipService;
  readonly #sessionService: SessionService;

  constructor(args: {
    registerService: RegisterService;
    editService: EditService;
    fetchService: FetchService;
    freezeService: FreezeService;
    verifyAccountTokenService: VerifyAccountTokenService;
    authenticateService: AuthenticateService;
    silenceService: SilenceService;
    followService: FollowService;
    unFollowService: UnfollowService;
    fetchFollowService: FetchFollowService;
    resendTokenService: ResendVerifyTokenService;
    headerService: AccountHeaderService;
    avatarService: AccountAvatarService;
    authenticationTokenService: AuthenticationTokenService;
    fetchRelationshipService: FetchRelationshipService;
    sessionService: SessionService;
  }) {
    this.#registerService = args.registerService;
    this.#editService = args.editService;
    this.#fetchService = args.fetchService;
    this.#freezeService = args.freezeService;
    this.#verifyAccountTokenService = args.verifyAccountTokenService;
    this.#authenticateService = args.authenticateService;
    this.#silenceService = args.silenceService;
    this.#followService = args.followService;
    this.#unFollowService = args.unFollowService;
    this.#fetchFollowService = args.fetchFollowService;
    this.#resendTokenService = args.resendTokenService;
    this.#headerService = args.headerService;
    this.#avatarService = args.avatarService;
    this.#authenticationTokenService = args.authenticationTokenService;
    this.#fetchRelationshipService = args.fetchRelationshipService;
    this.#sessionService = args.sessionService;
  }

  async revokeSession(
    accountID: AccountID,
    currentSessionID: SessionID,
    targetSessionID: SessionID,
  ): Promise<Result.Result<Error, void>> {
    return await this.#sessionService.revokeSingleSession(
      this.#principalOf(accountID),
      accountID,
      currentSessionID,
      targetSessionID,
    );
  }

  async revokeAllSessions(
    accountID: AccountID,
    currentSessionID: SessionID,
  ): Promise<Result.Result<Error, void>> {
    return await this.#sessionService.revokeAccountAllSessions(
      this.#principalOf(accountID),
      accountID,
      currentSessionID,
    );
  }

  #principalOf(accountID: AccountID): Principal<AccountID> {
    return { kind: 'account', accountId: accountID };
  }

  async createAccount(
    name: string,
    email: string,
    passphrase: string,
  ): Promise<
    Result.Result<Error, z.infer<typeof CreateAccountResponseSchema>>
  > {
    const res = await this.#registerService.handle(
      name as AccountName,
      email,
      passphrase,
      'normal',
    );

    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok({
      id: res[1].getID(),
      name: res[1].getName(),
      email: res[1].getMail(),
    });
  }

  async updateAccount(
    target: string,
    args: {
      nickname?: string;
      email?: string;
      passphrase?: string;
      bio: string;
    },
    actorName: string,
  ): Promise<
    Result.Result<Error, z.infer<typeof UpdateAccountResponseSchema>>
  > {
    if (args.nickname) {
      const res = await this.#editService.editNickname(
        target as AccountName,
        args.nickname,
        actorName as AccountName,
      );
      if (Result.isErr(res)) {
        return res;
      }
    }
    if (args.passphrase) {
      const res = await this.#editService.editPassphrase(
        target as AccountName,
        args.passphrase,
        actorName as AccountName,
      );
      if (Result.isErr(res)) {
        return res;
      }
    }
    if (args.email) {
      const res = await this.#editService.editEmail(
        target as AccountName,
        args.email,
        actorName as AccountName,
      );
      if (Result.isErr(res)) {
        return res;
      }
    }

    const editedBioResp = await this.#editService.editBio(
      target as AccountName,
      args.bio,
      actorName as AccountName,
    );
    if (Result.isErr(editedBioResp)) {
      return Result.err(editedBioResp[1]);
    }

    const res = await this.#fetchService.fetchAccount(target as AccountName);
    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok({
      id: res[1].getID(),
      email: res[1].getMail(),
      name: res[1].getName() as string,
      nickname: res[1].getNickname(),
      bio: res[1].getBio(),
    });
  }

  async freezeAccount(
    target: string,
    actor: string,
  ): Promise<Result.Result<Error, void>> {
    const res = await this.#freezeService.setFreeze(
      target as AccountName,
      actor as AccountName,
    );
    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok(undefined);
  }

  async unFreezeAccount(
    name: string,
    actor: string,
  ): Promise<Result.Result<Error, void>> {
    const res = await this.#freezeService.undoFreeze(
      name as AccountName,
      actor as AccountName,
    );
    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok(undefined);
  }

  async verifyEmail(
    name: string,
    token: string,
  ): Promise<Result.Result<Error, void>> {
    const res = await this.#verifyAccountTokenService.verify(
      name as AccountName,
      token,
    );
    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok(undefined);
  }

  async getAccount(
    id: string,
  ): Promise<Result.Result<Error, z.infer<typeof GetAccountResponseSchema>>> {
    const res = await this.#fetchService.fetchAccountByID(id as AccountID);
    if (Result.isErr(res)) {
      return res;
    }
    const account = Result.unwrap(res);

    const avatarRes = await this.#avatarService.fetchByAccountID(
      account.getID(),
    );
    const headerRes = await this.#headerService.fetchByAccountID(
      account.getID(),
    );
    const avatar = Cat.cat(avatarRes)
      .feed(Result.optionOk)
      .feed(Option.andThen((avatarImage: Medium) => avatarImage.getUrl()))
      .feed(Option.unwrapOr('')).value;
    const header = Cat.cat(headerRes)
      .feed(Result.optionOk)
      .feed(Option.andThen((headerImage: Medium) => headerImage.getUrl()))
      .feed(Option.unwrapOr('')).value;
    const followCountRes = await this.#fetchFollowService.fetchFollowCount(
      account.getID(),
    );
    const followingCount = Result.mapOr(0)(
      (v: AccountFollowCount) => v.following,
    )(followCountRes);
    const followersCount = Result.mapOr(0)(
      (v: AccountFollowCount) => v.followers,
    )(followCountRes);

    return Result.ok({
      id: account.getID(),
      email: account.getMail(),
      name: account.getName() as string,
      nickname: account.getNickname(),
      bio: account.getBio(),
      // ToDo: fill the following fields
      avatar,
      header,
      followed_count: followersCount,
      following_count: followingCount,
      note_count: 0,
      created_at: account.getCreatedAt(),
      role: account.getRole(),
      frozen: account.isFrozen() ? 'frozen' : 'normal',
      status: account.isActivated() ? 'active' : 'notActivated',
      silenced: account.isSilenced() ? 'silenced' : 'normal',
    });
  }

  async getAccountByName(
    name: string,
  ): Promise<Result.Result<Error, z.infer<typeof GetAccountResponseSchema>>> {
    const res = await this.#fetchService.fetchAccount(name as AccountName);
    if (Result.isErr(res)) {
      return res;
    }
    const account = Result.unwrap(res);

    const avatarRes = await this.#avatarService.fetchByAccountID(
      account.getID(),
    );
    const headerRes = await this.#headerService.fetchByAccountID(
      account.getID(),
    );
    const avatar = Cat.cat(avatarRes)
      .feed(Result.optionOk)
      .feed(Option.andThen((avatarImage: Medium) => avatarImage.getUrl()))
      .feed(Option.unwrapOr('')).value;
    const header = Cat.cat(headerRes)
      .feed(Result.optionOk)
      .feed(Option.andThen((headerImage: Medium) => headerImage.getUrl()))
      .feed(Option.unwrapOr('')).value;
    const followCountRes = await this.#fetchFollowService.fetchFollowCount(
      account.getID(),
    );
    const followingCount = Result.mapOr(0)(
      (v: AccountFollowCount) => v.following,
    )(followCountRes);
    const followersCount = Result.mapOr(0)(
      (v: AccountFollowCount) => v.followers,
    )(followCountRes);

    return Result.ok({
      id: account.getID(),
      email: account.getMail(),
      name: account.getName() as string,
      nickname: account.getNickname(),
      bio: account.getBio(),
      avatar,
      header,
      followed_count: followersCount,
      following_count: followingCount,
      // ToDo: fill the following fields
      note_count: 0,
      created_at: account.getCreatedAt(),
      role: account.getRole(),
      frozen: account.isFrozen() ? 'frozen' : 'normal',
      status: account.isActivated() ? 'active' : 'notActivated',
      silenced: account.isSilenced() ? 'silenced' : 'normal',
    });
  }

  async login(
    email: string,
    passphrase: string,
  ): Promise<Result.Result<Error, z.infer<typeof LoginResponseSchema>>> {
    const res = await this.#authenticateService.handle(email, passphrase);
    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok({
      authorization_token: Result.unwrap(res),
    });
  }

  async refresh(
    token: string,
  ): Promise<Result.Result<Error, z.infer<typeof RefreshResponseSchema>>> {
    const inspected = await this.#authenticationTokenService.inspect(
      token as AuthenticationToken,
    );
    if (Result.isErr(inspected)) {
      return inspected;
    }
    const { accountID, sessionID } = Result.unwrap(inspected);

    const verified = await this.#sessionService.verify(
      accountID as AccountID,
      sessionID as SessionID,
    );
    if (Result.isErr(verified)) {
      return verified;
    }

    const res = await this.#authenticationTokenService.renewAuthToken(
      token as AuthenticationToken,
    );
    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok({
      authorization_token: Result.unwrap(res),
    });
  }

  async silenceAccount(
    targetName: string,
    actorName: string,
  ): Promise<Result.Result<Error, void>> {
    const res = await this.#silenceService.setSilence(
      targetName as AccountName,
      actorName as AccountName,
    );
    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok(undefined);
  }

  async unSilenceAccount(
    targetName: string,
    actorName: string,
  ): Promise<Result.Result<Error, void>> {
    // ToDo: check user's permission
    const res = await this.#silenceService.undoSilence(
      targetName as AccountName,
      actorName as AccountName,
    );
    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok(undefined);
  }

  async followAccount(
    fromName: string,
    targetName: string,
  ): Promise<Result.Result<Error, void>> {
    const res = await this.#followService.handle(
      fromName as AccountName,
      targetName as AccountName,
    );
    if (Result.isErr(res)) {
      return res;
    }

    return Result.ok(undefined);
  }

  async unFollowAccount(
    fromName: string,
    targetName: string,
  ): Promise<Result.Result<Error, void>> {
    const res = await this.#unFollowService.handle(
      fromName as AccountName,
      targetName as AccountName,
    );

    if (Option.isSome(res)) {
      return Result.err(res[1]);
    }

    return Result.ok(undefined);
  }

  async resendVerificationEmail(
    name: string,
  ): Promise<Result.Result<Error, void>> {
    const res = await this.#resendTokenService.handle(name as AccountName);
    if (Option.isSome(res)) {
      return Result.err(res[1]);
    }

    return Result.ok(undefined);
  }

  async fetchFollowing(
    id: string,
  ): Promise<Result.Result<Error, z.infer<typeof GetAccountFollowingSchema>>> {
    const followings = Result.map((v: AccountFollow[]) =>
      v.map((v) => v.getTargetID()),
    )(await this.#fetchFollowService.fetchFollowingsByID(id as AccountID));

    if (Result.isErr(followings)) {
      return followings;
    }

    const accountsRes = await this.#fetchService.fetchManyAccountsByID(
      Result.unwrap(followings),
    );
    if (Result.isErr(accountsRes)) {
      return accountsRes;
    }
    const accounts = Result.unwrap(accountsRes);

    // Note: remove duplicated accounts
    const accountIDs = new Set(accounts.map((v) => v.getID()));
    const headerAvatarRes = await this.#fetchHeaderAvatarImages([
      ...accountIDs,
    ]);
    if (Result.isErr(headerAvatarRes)) {
      return headerAvatarRes;
    }
    const headerAvatarImages = Result.unwrap(headerAvatarRes);
    const followCounts = new Map<AccountID, AccountFollowCount>();

    for (const id of accountIDs) {
      const followCountRes =
        await this.#fetchFollowService.fetchFollowCount(id);
      const followingCount = Result.mapOr(0)(
        (v: AccountFollowCount) => v.following,
      )(followCountRes);
      const followersCount = Result.mapOr(0)(
        (v: AccountFollowCount) => v.followers,
      )(followCountRes);

      followCounts.set(id, {
        followers: followersCount,
        following: followingCount,
      });
    }

    return Result.ok(
      accounts.map((v) => {
        const [header, avatar] = headerAvatarImages.get(v.getID()) ?? ['', ''];
        const { following, followers } = followCounts.get(v.getID()) ?? {
          followers: 0,
          following: 0,
        };
        return {
          id: v.getID(),
          email: v.getMail(),
          name: v.getName(),
          nickname: v.getNickname(),
          bio: v.getBio(),
          avatar,
          header,
          followed_count: followers,
          following_count: following,
          // ToDo: fill note_count
          note_count: 0,
          created_at: v.getCreatedAt(),
          role: v.getRole(),
          frozen: v.isFrozen() ? 'frozen' : 'normal',
          status: v.isActivated() ? 'active' : 'notActivated',
          silenced: v.isSilenced() ? 'silenced' : 'normal',
        };
      }),
    );
  }

  async fetchFollower(
    id: string,
  ): Promise<Result.Result<Error, z.infer<typeof GetAccountFollowerSchema>>> {
    const followers = Result.map((v: AccountFollow[]) =>
      v.map((v) => v.getFromID()),
    )(await this.#fetchFollowService.fetchFollowersByID(id as AccountID));

    if (Result.isErr(followers)) {
      return followers;
    }

    const accountsRes = await this.#fetchService.fetchManyAccountsByID(
      Result.unwrap(followers),
    );
    if (Result.isErr(accountsRes)) {
      return accountsRes;
    }
    const accounts = Result.unwrap(accountsRes);
    // Note: remove duplicated accounts
    const accountIDs = new Set(accounts.map((v) => v.getID()));
    const headerAvatarRes = await this.#fetchHeaderAvatarImages([
      ...accountIDs,
    ]);
    if (Result.isErr(headerAvatarRes)) {
      return headerAvatarRes;
    }
    const headerAvatarImages = Result.unwrap(headerAvatarRes);
    const followCounts = new Map<AccountID, AccountFollowCount>();

    for (const id of accountIDs) {
      const followCountRes =
        await this.#fetchFollowService.fetchFollowCount(id);
      const followingCount = Result.mapOr(0)(
        (v: AccountFollowCount) => v.following,
      )(followCountRes);
      const followersCount = Result.mapOr(0)(
        (v: AccountFollowCount) => v.followers,
      )(followCountRes);

      followCounts.set(id, {
        followers: followersCount,
        following: followingCount,
      });
    }

    return Result.ok(
      accounts.map((v) => {
        const [header, avatar] = headerAvatarImages.get(v.getID()) ?? ['', ''];
        const { following, followers } = followCounts.get(v.getID()) ?? {
          followers: 0,
          following: 0,
        };
        return {
          id: v.getID(),
          email: v.getMail(),
          name: v.getName(),
          nickname: v.getNickname(),
          bio: v.getBio(),
          avatar,
          header,
          followed_count: followers,
          following_count: following,
          // ToDo: fill note_count
          note_count: 0,
          created_at: v.getCreatedAt(),
          role: v.getRole(),
          frozen: v.isFrozen() ? 'frozen' : 'normal',
          status: v.isActivated() ? 'active' : 'notActivated',
          silenced: v.isSilenced() ? 'silenced' : 'normal',
        };
      }),
    );
  }

  /**
   * @returns Map of account ID to [header, avatar] URLs. Accounts without an image map to an empty string.
   */
  async #fetchHeaderAvatarImages(
    ids: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, [string, string]>>> {
    const avatarRes = await this.#avatarService.fetchByAccountIDs(ids);
    if (Result.isErr(avatarRes)) {
      return avatarRes;
    }
    const headerRes = await this.#headerService.fetchByAccountIDs(ids);
    if (Result.isErr(headerRes)) {
      return headerRes;
    }

    const avatars = new Map(
      Result.unwrap(avatarRes).map((v) => [
        v.getAuthorId(),
        Option.unwrapOr('')(v.getUrl()),
      ]),
    );
    const headers = new Map(
      Result.unwrap(headerRes).map((v) => [
        v.getAuthorId(),
        Option.unwrapOr('')(v.getUrl()),
      ]),
    );
    return Result.ok(
      new Map(
        ids.map((id): [AccountID, [string, string]] => [
          id,
          [headers.get(id) ?? '', avatars.get(id) ?? ''],
        ]),
      ),
    );
  }

  async setAvatar(
    targetAccountName: string,
    actorID: string,
    medium: string,
  ): Promise<Result.Result<Error, void>> {
    const accountRes = await this.#fetchService.fetchAccount(
      targetAccountName as AccountName,
    );
    if (Result.isErr(accountRes)) {
      return accountRes;
    }
    const account = Result.unwrap(accountRes);

    return await this.#avatarService.create(
      account.getID(),
      medium as MediumID,
      actorID as AccountID,
    );
  }

  async setHeader(
    targetAccountName: string,
    actorID: string,
    medium: string,
  ): Promise<Result.Result<Error, void>> {
    const accountRes = await this.#fetchService.fetchAccount(
      targetAccountName as AccountName,
    );
    if (Result.isErr(accountRes)) {
      return accountRes;
    }
    const account = Result.unwrap(accountRes);

    return await this.#headerService.create(
      account.getID(),
      medium as MediumID,
      actorID as AccountID,
    );
  }

  async unsetAvatar(
    targetAccountName: string,
    actorID: string,
  ): Promise<Result.Result<Error, void>> {
    const accountRes = await this.#fetchService.fetchAccount(
      targetAccountName as AccountName,
    );
    if (Result.isErr(accountRes)) {
      return accountRes;
    }
    const account = Result.unwrap(accountRes);

    return await this.#avatarService.delete(
      account.getID(),
      actorID as AccountID,
    );
  }

  async unsetHeader(
    targetAccountName: string,
    actorID: string,
  ): Promise<Result.Result<Error, void>> {
    const accountRes = await this.#fetchService.fetchAccount(
      targetAccountName as AccountID,
    );
    if (Result.isErr(accountRes)) {
      return accountRes;
    }
    const account = Result.unwrap(accountRes);

    return await this.#headerService.delete(
      account.getID(),
      actorID as AccountID,
    );
  }

  async verifyAuthToken(token: string): Promise<Result.Result<Error, void>> {
    return this.#authenticationTokenService.verify(token);
  }

  async getAccountRelationships(
    targetAccountID: string,
    fromAccountID: string,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetAccountRelationshipsResponseSchema>>
  > {
    const relationships =
      await this.#fetchRelationshipService.checkRelationships(
        targetAccountID as AccountID,
        fromAccountID as AccountID,
      );

    if (Result.isErr(relationships)) {
      return relationships;
    }

    const relationshipsData = Result.unwrap(relationships);
    return Result.ok({
      id: relationshipsData.id,
      is_followed: relationshipsData.isFollowed,
      is_following: relationshipsData.isFollowing,
      is_follow_requesting: relationshipsData.isFollowRequesting,
    });
  }
}
