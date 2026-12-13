import type { z } from '@hono/zod-openapi';
import { Cat, Option, Promise, Result } from '@mikuroxina/mini-fn';

import type { Medium, MediumID } from '../../../drive/model/medium.ts';
import type { Principal } from '../../../internal/policy/principal.ts';
import type { AccountID, AccountName } from '../../model/account.ts';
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
  AccountFollowParamsSchema,
  AccountIdentifierParamsSchema,
  AccountNameParamsSchema,
  AccountRelationshipsParamsSchema,
  CreateAccountRequestSchema,
  CreateAccountResponseSchema,
  GetAccountFollowerSchema,
  GetAccountFollowingSchema,
  GetAccountRelationshipsResponseSchema,
  GetAccountResponseSchema,
  LoginRequestSchema,
  LoginResponseSchema,
  RefreshResponseSchema,
  SessionIDParamsSchema,
  SetAccountAvatarRequestSchema,
  SetAccountHeaderRequestSchema,
  UpdateAccountRequestSchema,
  UpdateAccountResponseSchema,
  VerifyEmailRequestSchema,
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
    current: { accountID: AccountID; sessionID: SessionID },
    { sid }: z.infer<typeof SessionIDParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    return await this.#sessionService.revokeSingleSession(
      this.#principalOf(current.accountID),
      current.accountID,
      current.sessionID,
      sid as SessionID,
    );
  }

  async revokeAllSessions(current: {
    accountID: AccountID;
    sessionID: SessionID;
  }): Promise<Result.Result<Error, void>> {
    return await this.#sessionService.revokeAccountAllSessions(
      this.#principalOf(current.accountID),
      current.accountID,
      current.sessionID,
    );
  }

  #principalOf(accountID: AccountID): Principal<AccountID> {
    return { kind: 'account', accountId: accountID };
  }

  async createAccount({
    name,
    email,
    passphrase,
  }: z.infer<typeof CreateAccountRequestSchema>): Promise<
    Result.Result<Error, z.infer<typeof CreateAccountResponseSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'account',
        this.#registerService.handle(
          name as AccountName,
          email,
          passphrase,
          'normal',
        ),
      )
      .finish(({ account }) => ({
        id: account.getID(),
        name: account.getName(),
        email: account.getMail(),
      }));
  }

  async updateAccount(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
    body: z.infer<typeof UpdateAccountRequestSchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof UpdateAccountResponseSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .when(
        () => !!body.nickname,
        () =>
          monad.map(() => [])(
            this.#editService.editNickname(
              this.#principalOf(actorID),
              name as AccountName,
              body.nickname as string,
            ),
          ),
      )
      .when(
        () => !!body.passphrase,
        () =>
          monad.map(() => [])(
            this.#editService.editPassphrase(
              this.#principalOf(actorID),
              name as AccountName,
              body.passphrase as string,
            ),
          ),
      )
      .when(
        () => !!body.email,
        () =>
          monad.map(() => [])(
            this.#editService.editEmail(
              this.#principalOf(actorID),
              name as AccountName,
              body.email as string,
            ),
          ),
      )
      .runWith(() =>
        monad.map(() => [])(
          this.#editService.editBio(
            this.#principalOf(actorID),
            name as AccountName,
            body.bio,
          ),
        ),
      )
      .addMWith('account', () =>
        this.#fetchService.fetchAccount(name as AccountName),
      )
      .finish(({ account }) => ({
        id: account.getID(),
        email: account.getMail(),
        name: account.getName() as string,
        nickname: account.getNickname(),
        bio: account.getBio(),
      }));
  }

  async freezeAccount(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'result',
        this.#freezeService.setFreeze(
          this.#principalOf(actorID),
          name as AccountName,
        ),
      )
      .finish(() => undefined);
  }

  async unFreezeAccount(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'result',
        this.#freezeService.undoFreeze(
          this.#principalOf(actorID),
          name as AccountName,
        ),
      )
      .finish(() => undefined);
  }

  async verifyEmail(
    { name }: z.infer<typeof AccountNameParamsSchema>,
    { token }: z.infer<typeof VerifyEmailRequestSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'result',
        this.#verifyAccountTokenService.verify(name as AccountName, token),
      )
      .finish(() => undefined);
  }

  async getAccount({
    identifier,
  }: z.infer<typeof AccountIdentifierParamsSchema>): Promise<
    Result.Result<Error, z.infer<typeof GetAccountResponseSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'account',
        this.#fetchService.fetchAccountByID(identifier as AccountID),
      )
      .addMWith('avatar', ({ account }) =>
        this.#avatarService
          .fetchByAccountID(account.getID())
          .then(Result.map((image: Medium) => image.getUrl()))
          .then(Result.map(Option.unwrapOr('')))
          .then(Result.orElse<Error, string, Error>(() => Result.ok(''))),
      )
      .addMWith('header', ({ account }) =>
        this.#headerService
          .fetchByAccountID(account.getID())
          .then(Result.map((image: Medium) => image.getUrl()))
          .then(Result.map(Option.unwrapOr('')))
          .then(Result.orElse<Error, string, Error>(() => Result.ok(''))),
      )
      .addMWith('followCount', ({ account }) =>
        this.#fetchFollowService
          .fetchFollowCount(account.getID())
          .then(
            Result.orElse<
              Error,
              { followers: number; following: number },
              Error
            >(() => Result.ok({ followers: 0, following: 0 })),
          ),
      )
      .finish(({ account, avatar, header, followCount }) => ({
        id: account.getID(),
        email: account.getMail(),
        name: account.getName() as string,
        nickname: account.getNickname(),
        bio: account.getBio(),
        // ToDo: fill the following fields
        avatar,
        header,
        followed_count: followCount.followers,
        following_count: followCount.following,
        note_count: 0,
        created_at: account.getCreatedAt(),
        role: account.getRole(),
        frozen: account.isFrozen() ? ('frozen' as const) : ('normal' as const),
        status: account.isActivated()
          ? ('active' as const)
          : ('notActivated' as const),
        silenced: account.isSilenced()
          ? ('silenced' as const)
          : ('normal' as const),
      }));
  }

  async getAccountByName({
    identifier,
  }: z.infer<typeof AccountIdentifierParamsSchema>): Promise<
    Result.Result<Error, z.infer<typeof GetAccountResponseSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'account',
        this.#fetchService.fetchAccount(identifier as AccountName),
      )
      .addMWith('avatar', ({ account }) =>
        this.#avatarService
          .fetchByAccountID(account.getID())
          .then(Result.map((image: Medium) => image.getUrl()))
          .then(Result.map(Option.unwrapOr('')))
          .then(Result.orElse<Error, string, Error>(() => Result.ok(''))),
      )
      .addMWith('header', ({ account }) =>
        this.#headerService
          .fetchByAccountID(account.getID())
          .then(Result.map((image: Medium) => image.getUrl()))
          .then(Result.map(Option.unwrapOr('')))
          .then(Result.orElse<Error, string, Error>(() => Result.ok(''))),
      )
      .addMWith('followCount', ({ account }) =>
        this.#fetchFollowService
          .fetchFollowCount(account.getID())
          .then(
            Result.orElse<
              Error,
              { followers: number; following: number },
              Error
            >(() => Result.ok({ followers: 0, following: 0 })),
          ),
      )
      .finish(({ account, avatar, header, followCount }) => ({
        id: account.getID(),
        email: account.getMail(),
        name: account.getName() as string,
        nickname: account.getNickname(),
        bio: account.getBio(),
        avatar,
        header,
        followed_count: followCount.followers,
        following_count: followCount.following,
        // ToDo: fill the following fields
        note_count: 0,
        created_at: account.getCreatedAt(),
        role: account.getRole(),
        frozen: account.isFrozen() ? ('frozen' as const) : ('normal' as const),
        status: account.isActivated()
          ? ('active' as const)
          : ('notActivated' as const),
        silenced: account.isSilenced()
          ? ('silenced' as const)
          : ('normal' as const),
      }));
  }

  async login({
    email,
    passphrase,
  }: z.infer<typeof LoginRequestSchema>): Promise<
    Result.Result<Error, z.infer<typeof LoginResponseSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('token', this.#authenticateService.handle(email, passphrase))
      .finish(({ token }) => ({ authorization_token: token }));
  }

  async refresh(
    token: string,
  ): Promise<Result.Result<Error, z.infer<typeof RefreshResponseSchema>>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'inspected',
        this.#authenticationTokenService.inspect(token as AuthenticationToken),
      )
      .runWith(({ inspected: { accountID, sessionID } }) =>
        monad.map(() => [])(
          this.#sessionService.verify(
            accountID as AccountID,
            sessionID as SessionID,
          ),
        ),
      )
      .addMWith('authorizationToken', () =>
        this.#authenticationTokenService.renewAuthToken(
          token as AuthenticationToken,
        ),
      )
      .finish(({ authorizationToken }) => ({
        authorization_token: authorizationToken,
      }));
  }

  async silenceAccount(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'result',
        this.#silenceService.setSilence(
          this.#principalOf(actorID),
          name as AccountName,
        ),
      )
      .finish(() => undefined);
  }

  async unSilenceAccount(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'result',
        this.#silenceService.undoSilence(
          this.#principalOf(actorID),
          name as AccountName,
        ),
      )
      .finish(() => undefined);
  }

  async followAccount(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'result',
        this.#followService.handle(
          this.#principalOf(actorID),
          name as AccountName,
        ),
      )
      .finish(() => undefined);
  }

  async unFollowAccount(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const res = await this.#unFollowService.handle(
      this.#principalOf(actorID),
      name as AccountName,
    );

    if (Option.isSome(res)) {
      return Result.err(res[1]);
    }

    return Result.ok(undefined);
  }

  async resendVerificationEmail({
    name,
  }: z.infer<typeof AccountNameParamsSchema>): Promise<
    Result.Result<Error, void>
  > {
    const res = await this.#resendTokenService.handle(name as AccountName);
    if (Option.isSome(res)) {
      return Result.err(res[1]);
    }

    return Result.ok(undefined);
  }

  async fetchFollowing({
    id,
  }: z.infer<typeof AccountFollowParamsSchema>): Promise<
    Result.Result<Error, z.infer<typeof GetAccountFollowingSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'follows',
        this.#fetchFollowService.fetchFollowingsByID(id as AccountID),
      )
      .finishM(({ follows }) =>
        this.#fetchAccountResponses(follows.map((v) => v.getTargetID())),
      );
  }

  async fetchFollower({
    id,
  }: z.infer<typeof AccountFollowParamsSchema>): Promise<
    Result.Result<Error, z.infer<typeof GetAccountFollowerSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'follows',
        this.#fetchFollowService.fetchFollowersByID(id as AccountID),
      )
      .finishM(({ follows }) =>
        this.#fetchAccountResponses(follows.map((v) => v.getFromID())),
      );
  }

  async #fetchAccountResponses(
    ids: readonly AccountID[],
  ): Promise<Result.Result<Error, z.infer<typeof GetAccountResponseSchema>[]>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('accounts', this.#fetchService.fetchManyAccountsByID(ids))
      .addMWith('profileImages', ({ accounts }) =>
        this.#fetchProfileImages(accounts.map((v) => v.getID())),
      )
      .addMWith('followCounts', ({ accounts }) =>
        this.#fetchFollowService.fetchFollowCounts(
          accounts.map((v) => v.getID()),
        ),
      )
      .finish(({ accounts, profileImages, followCounts }) =>
        accounts.map((v) => {
          const [header, avatar] = profileImages.get(v.getID()) ?? ['', ''];
          const { following, followers } = followCounts.get(v.getID()) ?? {
            followers: 0,
            following: 0,
          };
          return {
            id: v.getID(),
            email: v.getMail(),
            name: v.getName() as string,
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
            frozen: v.isFrozen() ? ('frozen' as const) : ('normal' as const),
            status: v.isActivated()
              ? ('active' as const)
              : ('notActivated' as const),
            silenced: v.isSilenced()
              ? ('silenced' as const)
              : ('normal' as const),
          };
        }),
      );
  }

  /**
   * @returns Map of account ID to [header, avatar] URLs. Accounts without an image map to an empty string.
   */
  async #fetchProfileImages(
    ids: readonly AccountID[],
  ): Promise<Result.Result<Error, Map<AccountID, [string, string]>>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('avatars', this.#avatarService.fetchByAccountIDs(ids))
      .addM('headers', this.#headerService.fetchByAccountIDs(ids))
      .finish(({ avatars, headers }) => {
        const toURL = (medium: Medium | undefined): string =>
          medium ? Option.unwrapOr('')(medium.getUrl()) : '';
        return new Map(
          ids.map((id): [AccountID, [string, string]] => [
            id,
            [toURL(headers.get(id)), toURL(avatars.get(id))],
          ]),
        );
      });
  }

  async setAvatar(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
    { medium_id }: z.infer<typeof SetAccountAvatarRequestSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('account', this.#fetchService.fetchAccount(name as AccountName))
      .finishM(({ account }) =>
        this.#avatarService.create(
          this.#principalOf(actorID),
          account.getID(),
          medium_id as MediumID,
        ),
      );
  }

  async setHeader(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
    { medium_id }: z.infer<typeof SetAccountHeaderRequestSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('account', this.#fetchService.fetchAccount(name as AccountName))
      .finishM(({ account }) =>
        this.#headerService.create(
          this.#principalOf(actorID),
          account.getID(),
          medium_id as MediumID,
        ),
      );
  }

  async unsetAvatar(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('account', this.#fetchService.fetchAccount(name as AccountName))
      .finishM(({ account }) =>
        this.#avatarService.delete(this.#principalOf(actorID), account.getID()),
      );
  }

  async unsetHeader(
    actorID: AccountID,
    { name }: z.infer<typeof AccountNameParamsSchema>,
  ): Promise<Result.Result<Error, void>> {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM('account', this.#fetchService.fetchAccount(name as AccountName))
      .finishM(({ account }) =>
        this.#headerService.delete(this.#principalOf(actorID), account.getID()),
      );
  }

  async verifyAuthToken(token: string): Promise<Result.Result<Error, void>> {
    return this.#authenticationTokenService.verify(token);
  }

  async getAccountRelationships(
    actorID: AccountID,
    { id }: z.infer<typeof AccountRelationshipsParamsSchema>,
  ): Promise<
    Result.Result<Error, z.infer<typeof GetAccountRelationshipsResponseSchema>>
  > {
    const monad = Promise.resultMonad<Error>();

    return Cat.doT(monad)
      .addM(
        'relationships',
        this.#fetchRelationshipService.checkRelationships(
          this.#principalOf(actorID),
          id as AccountID,
        ),
      )
      .finish(({ relationships }) => ({
        id: relationships.id,
        is_followed: relationships.isFollowed,
        is_following: relationships.isFollowing,
        is_follow_requesting: relationships.isFollowRequesting,
      }));
  }
}
