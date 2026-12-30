import { FastifyPluginAsync } from "fastify";
import { db } from "../config/config.js";
import { validate } from "../middleware/validation.js";
import {
  GetUserRequestParams,
  GetUserRequestParamsSchema,
  UpdateUserRequestParams,
  UpdateUserRequestBody,
  UpdateUserRequestParamsSchema,
  UpdateUserRequestBodySchema,
} from "../schemas/users.js";
import { ForbiddenError, InternalServerError, TypedAuthedRequest, UserNotFoundError } from "../schemas/global.js";
import { InfoLvl, logger } from "../utils/logging.js";
import { err, ok, tryCatch } from "../utils/result.js";
import { userHasOneOfRoles } from "../utils/auth.js";
import { Role } from "../../prisma/client/enums.js";
import { RouteBuilder } from "./routeBuilder.js";
import { authenticate } from "../middleware/auth.js";
import { AsyncReturn } from "../utils/types.js";
import { addUserIdAsPathParam } from "../middleware/users.js";
import { Prisma, User } from "../../prisma/client/client.js";

import z from 'zod';
import { FinancialAccountNotFoundError } from "./financialAccounts.js";
import { transactionWithRollback } from "../utils/db.js";

// some useful definitions and types
const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  roles: true,
  active: true,
  defaultFinancialAccountId: true,
} as const;

const adminUserSelect = {
  ...publicUserSelect,
  createdAt: true,
  createdById: true,
  updatedAt: true,
  updatedById: true,
} as const;

type AdminOnlyKey = Exclude<keyof typeof adminUserSelect, keyof typeof publicUserSelect>;

// type-level only: returns the same object at runtime
const asPublic = <T extends object>(user: T) =>
  user as T & { [K in AdminOnlyKey]?: never };

// route definitions
const getUser = async (req: TypedAuthedRequest<{ params: GetUserRequestParams }>) => {
  const userIsAdminOrAbove = userHasOneOfRoles(req.user, [Role.SUPERADMIN, Role.ADMIN]);

  if (!userIsAdminOrAbove && req.params.userId !== req.user.id) {
    logger.log(InfoLvl.Debug, 'User tried to get info on another user they do not have access to', {
      reqId: req.id,
      userId: req.user.id,
      userRoles: req.user.roles,
      userTheyTriedToAccess: req.params.userId,
    });

    return err(new ForbiddenError(`User does not have access to user of id <${req.params.userId}>`));
  }

  // below is some *type magic* to make typescript calculate the sum type between
  // publicUser and adminUser correctly, that is, without collapsing it to
  // publicUser
  const user = await tryCatch((async () => {
    const where = { id: req.params.userId };

    if (userIsAdminOrAbove) {
      return await db.user.findUnique({ select: adminUserSelect, where });
    }

    const publicUser = await db.user.findUnique({ select: publicUserSelect, where });
    return publicUser && asPublic(publicUser);
  })());

  if (user._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to get user', {
      reqId: req.id,
      userId: req.user.id,
      userRoles: req.user.roles,
      userTheyTriedToAccess: req.params.userId,
      error: user.error,
    });

    return err(new InternalServerError('Unable to get user. Please try again later'));
  }

  if (!user.value) {
    logger.log(InfoLvl.Debug, 'Tried to get unexistent user', {
      reqId: req.id,
      userId: req.user.id,
      userRoles: req.user.roles,
      userTheyTriedToAccess: req.params.userId,
    });

    return err(new UserNotFoundError(`User with id <${req.params.userId}> not found`));
  }

  if (user.value.active === false && !userHasOneOfRoles(req.user, [Role.SUPERADMIN])) {
    logger.log(InfoLvl.Debug, 'Non superadmin user tried to get inactive user', {
      reqId: req.id,
      userId: req.user.id,
      userRoles: req.user.roles,
      userTheyTriedToAccess: req.params.userId,
    });

    return err(new UserNotFoundError(`User with id <${req.params.userId}> not found`));
  }

  return ok(user.value);
};

const getUserRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ params: GetUserRequestParamsSchema }))
    .build(getUser);

export type GetUserResponseBody = AsyncReturn<typeof getUserRoute>;

const getMeRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ params: z.object() }))
    .use(addUserIdAsPathParam)
    .build(getUser);

export type GetMeResponseBody = AsyncReturn<typeof getMeRoute>;

export class UserDoesNotHavePermissionsOnFinancialAccountError extends Error {
  readonly _tag = 'UserDoesNotHavePermissionsOnFinancialAccount'
  message: string
  
  constructor(message: string){
    super();
    this.message = message;
  }
}

const updateUser = async (req: TypedAuthedRequest<{
  params: UpdateUserRequestParams,
  body: UpdateUserRequestBody,
}>) => {
  const userIsAdminOrAbove = userHasOneOfRoles(req.user, [Role.SUPERADMIN, Role.ADMIN]);

  if (!userIsAdminOrAbove && req.params.userId !== req.user.id) {
    logger.log(InfoLvl.Debug, 'User tried to update another user they do not have access to', {
      reqId: req.id,
      userId: req.user.id,
      userRoles: req.user.roles,
      userTheyTriedToAccess: req.params.userId,
    });

    return err(new ForbiddenError(`User does not have access to user of id <${req.params.userId}>`));
  }

  // now we do the update inside a transaction to avoid race conditions
  // and time-of-check-time-of-use kinds of bugs.
  // locking the financial account row with 'FOR SHARE' is essential
  // for this, and does not allow the financial account to change owner
  // as we set it as the default for the user.
  const transactionResult = await transactionWithRollback(db, async (tx, rollback) => {
    if (req.body.defaultFinancialAccountId) {
      const [account] = await tx.$queryRaw<{ userId: User['id'] }[]>`
        SELECT "userId" FROM "FinancialAccount"
        WHERE id = ${req.body.defaultFinancialAccountId}
        FOR SHARE
      `;

      if (!account) {
        logger.log(InfoLvl.Info, 'User tried to make a non existent financial account the default for a user', {
          reqId: req.id,
          userId: req.user.id,
          referencedUserId: req.params.userId,
          referencedFinancialAccountId: req.body.defaultFinancialAccountId,
        });

        return rollback(new FinancialAccountNotFoundError(`Financial account of id <${req.body.defaultFinancialAccountId}> not found`));
      }

      if (account.userId !== req.user.id) {
        logger.log(InfoLvl.Info, 'User tried to set a default financial account for a user that does not have permissions on the account', {
          reqId: req.id,
          userId: req.user.id,
          referencedUserId: req.params.userId,
          referencedFinancialAccountId: req.body.defaultFinancialAccountId,
          referencedFinancialAccountOwnerId: account.userId,
        });

        return rollback(new UserDoesNotHavePermissionsOnFinancialAccountError(
          `User of id <${req.params.userId}> does not have writing permissions on `
          + `financial account of id <${req.body.defaultFinancialAccountId}>`
        ));
      }
    }

    if (userIsAdminOrAbove) {
      return await tx.user.update({
        where: {
          id: req.params.userId,
        },
        data: {
          ...req.body,
          updatedById: req.user.id,
        },
        select: adminUserSelect,
      });
    } else {
      const publicUser = await tx.user.update({
        where: {
          id: req.params.userId,
        },
        data: {
          ...req.body,
          updatedById: req.user.id,
        },
        select: publicUserSelect,
      });

      return asPublic(publicUser);
    }
  });

  if (transactionResult._tag === 'err') {
    switch (transactionResult.error._tag) {
      case 'FinancialAccountNotFound':
      case 'UserDoesNotHavePermissionsOnFinancialAccount':
        return err(transactionResult.error);
      case 'UnexpectedDbError': {
        if (transactionResult.error.originalError instanceof Prisma.PrismaClientKnownRequestError) {
          switch (transactionResult.error.originalError.code) {
            case 'P2025': {
              logger.log(InfoLvl.Debug, 'Attempt to update non existent user', {
                reqId: req.id,
                userId: req.user.id,
                referencedUserId: req.params.userId,
                error: transactionResult.error.originalError,
              });

              return err(new UserNotFoundError(`User of id <${req.params.userId}> not found`));
            }
          }
        }

        return err(new InternalServerError('Unable to update user. Please try again later'));
      }
    }
  }

  return ok(transactionResult.value);
};

const updateUserRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ params: UpdateUserRequestParamsSchema, body: UpdateUserRequestBodySchema }))
    .build(updateUser);

export type UpdateUserResponseBody = AsyncReturn<typeof updateUserRoute>;

const updateMeRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ params: z.object(), body: UpdateUserRequestBodySchema }))
    .use(addUserIdAsPathParam)
    .build(updateUser);

export type UpdateMeResponseBody = AsyncReturn<typeof updateMeRoute>;

export const userRoutes: FastifyPluginAsync = async (app, opts) => {
  app.get('/me', async (req, res) => {
    const response = await getMeRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'Forbidden':
          return res.code(403).send(response);
        case 'UserNotFound':
          return res.code(404).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });

  app.get('/:userId', async (req, res) => {
    const response = await getUserRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'Forbidden':
          return res.code(403).send(response);
        case 'UserNotFound':
          return res.code(404).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });

  app.put('/me', async (req, res) => {
    const response = await updateMeRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'Forbidden':
        case 'UserDoesNotHavePermissionsOnFinancialAccount':
          return res.code(403).send(response);
        case 'UserNotFound':
        case 'FinancialAccountNotFound':
          return res.code(404).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });

  app.put('/:userId', async (req, res) => {
    const response = await updateUserRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'Forbidden':
        case 'UserDoesNotHavePermissionsOnFinancialAccount':
          return res.code(403).send(response);
        case 'UserNotFound':
        case 'FinancialAccountNotFound':
          return res.code(404).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });
}
