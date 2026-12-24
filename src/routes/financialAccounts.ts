import { FastifyPluginAsync } from "fastify";
import { db } from "../config/config.js";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validation.js";
import { CreateFinancialAccountRequestBody, CreateFinancialAccountRequestBodySchema, DeleteFinancialAccountRequestParams, UpdateFinancialAccountRequestBody, UpdateFinancialAccountRequestBodySchema, UpdateFinancialAccountRequestParams, UpdateFinancialAccountRequestParamsSchema } from "../schemas/financialAccounts.js";
import { AuthedRequest, ForbiddenError, InternalServerError, TypedAuthedRequest } from "../schemas/global.js";
import { InfoLvl, logger } from "../utils/logging.js";
import { err, ok, tryCatch } from "../utils/result.js";
import { AsyncReturn } from "../utils/types.js";
import { RouteBuilder } from "./routeBuilder.js";
import { DeleteTransactionRequestParamsSchema } from "../schemas/transactions.js";

const listFinancialAccounts = async (req: AuthedRequest) => {
  // TODO: add support for sharing
  const financialAccounts = await tryCatch(db.financialAccount.findMany({
    where: {
      userId: req.user.id,
    },
  }));

  if (financialAccounts._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to list financial accounts for user', {
      reqId: req.id,
      userId: req.user.id,
      error: financialAccounts.error,
    });

    return err(new InternalServerError('Unable to list financial accounts. Please try again later'));
  }

  return ok(financialAccounts.value);
}

const listFinancialAccountsRoute =
  new RouteBuilder()
    .use(authenticate)
    .build(listFinancialAccounts);

export type ListFinancialAccountsResponseBody = AsyncReturn<typeof listFinancialAccountsRoute>;

const createFinancialAccount = async (req: TypedAuthedRequest<{ body: CreateFinancialAccountRequestBody }>) => {
  const financialAccount = await tryCatch(db.financialAccount.create({
    data: {
      ...req.body,
      userId: req.user.id,
      createdById: req.user.id,
      updatedById: req.user.id,
    },
  }));

  if (financialAccount._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to create financial account', {
      reqId: req.id,
      userId: req.user.id,
      name: req.body.name,
      description: req.body.description || '(no description)',
    });

    return err(new InternalServerError('Unable to create financial account. Please try again later'));
  }

  return ok(financialAccount.value);
}

const createFinancialAccountRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ body: CreateFinancialAccountRequestBodySchema }))
    .build(createFinancialAccount);

export type CreateFinancialAccountResponseBody = AsyncReturn<typeof createFinancialAccountRoute>;

export class FinancialAccountNotFoundError extends Error {
  readonly _tag = 'FinancialAccountNotFound'
  message: string

  constructor(message: string) {
    super();
    this.message = message;
  }
}

const updateFinancialAccount = async (req: TypedAuthedRequest<{
  params: UpdateFinancialAccountRequestParams,
  body: UpdateFinancialAccountRequestBody,
}>) => {
  const financialAccount = await tryCatch(db.financialAccount.findUnique({
    where: {
      id: req.params.id,
    },
  }));

  if (financialAccount._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to find financial account for updating', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.params.id,
      error: financialAccount.error,
    });

    return err(new InternalServerError('Unable to update financial account. Please try again later'));
  }

  if (!financialAccount.value) {
    logger.log(InfoLvl.Debug, 'User tried to update non existent financial account', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.params.id,
    });

    return err(new FinancialAccountNotFoundError(`Financial account of id ${req.params.id} not found`));
  }

  // TODO: add support for sharing and admin
  if (financialAccount.value.userId !== req.user.id) {
    logger.log(InfoLvl.Debug, 'User tried to update a financial account they do not have access to', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.params.id,
      financialAccountOwnerId: financialAccount.value.userId,
    });

    return err(new ForbiddenError('The user does not have access to this financial account'));
  }

  // if we get here, everything is alright and we can update the financial account
  const newFinancialAccount = await tryCatch(db.financialAccount.update({
    where: {
      id: req.params.id,
    },
    data: {
      ...req.body,
      updatedById: req.user.id,
    },
  }));

  if (newFinancialAccount._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to update financial account', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.params.id,
      error: newFinancialAccount.error,
    });

    return err(new InternalServerError('Unable to update financial account. Please try again later'));
  }

  return ok(newFinancialAccount.value);
};

const updateFinancialAccountRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({
      params: UpdateFinancialAccountRequestParamsSchema,
      body: UpdateFinancialAccountRequestBodySchema,
    }))
    .build(updateFinancialAccount);

export type UpdateFinancialAccountResponseBody = AsyncReturn<typeof updateFinancialAccountRoute>;

const deleteFinancialAccount = async (req: TypedAuthedRequest<{ params: DeleteFinancialAccountRequestParams }>) => {
  const financialAccount = await tryCatch(db.financialAccount.findUnique({
    where: {
      id: req.params.id,
    },
  }));

  if (financialAccount._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to find financial account for updating', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.params.id,
      error: financialAccount.error,
    });

    return err(new InternalServerError('Unable to delete financial account. Please try again later'));
  }

  if (!financialAccount.value) {
    logger.log(InfoLvl.Debug, 'User tried to delete non existent financial account', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.params.id,
    });

    return err(new FinancialAccountNotFoundError(`Financial account of id ${req.params.id} not found`));
  }

  // only owned can delete
  if (financialAccount.value.userId !== req.user.id) {
    logger.log(InfoLvl.Debug, 'User tried to delete a financial account they are not the owner of', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.params.id,
      financialAccountOwnerId: financialAccount.value.userId,
    });

    return err(new ForbiddenError('The user does not have access to this financial account'));
  }

  // if we get here, everything is alright and we can delete the financial account
  const transactionResult = await tryCatch(db.$transaction(async tx => {
    const outboxTransactionsDeletionResult = await tx.outboxTransaction.deleteMany({
      where: {
        financialAccountId: req.params.id,
      },
    });

    const transactionsDeletionResult = await tx.transaction.deleteMany({
      where: {
        financialAccountId: req.params.id,
      },
    });

    const financialAccount = await tx.financialAccount.delete({
      where: {
        id: req.params.id,
      },
    });

    return {
      outboxTransactionsDeletionResult,
      transactionsDeletionResult,
      financialAccount,
    };
  }));

  if (transactionResult._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to update financial account', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.params.id,
      error: transactionResult.error,
    });

    return err(new InternalServerError('Unable to delete financial account. Please try again later'));
  }

  return ok(transactionResult.value.financialAccount);
};

const deleteFinancialAccountRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ params: DeleteTransactionRequestParamsSchema }))
    .build(deleteFinancialAccount);

export type DeleteFinancialAccountResponseBody = AsyncReturn<typeof deleteFinancialAccountRoute>;

export const financialAccountRoutes: FastifyPluginAsync = async (app, opts) => {
  app.get('/', async (req, res) => {
    const response = await listFinancialAccountsRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'ParsingError':
          return res.code(400).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });


  app.post('/', async (req, res) => {
    const response = await createFinancialAccountRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });

  app.put('/:id', async (req, res) => {
    const response = await updateFinancialAccountRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'Forbidden':
          return res.code(403).send(response);
        case 'FinancialAccountNotFound':
          return res.code(404).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });

  app.delete('/:id', async (req, res) => {
    const response = await deleteFinancialAccountRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'Forbidden':
          return res.code(403).send(response);
        case 'FinancialAccountNotFound':
          return res.code(404).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });
}
