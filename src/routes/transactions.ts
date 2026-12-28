import { ForbiddenError, InternalServerError, TypedAuthedRequest } from "../schemas/global.js";
import {
  CreateTransactionRequestBody,
  CreateTransactionRequestBodySchema,
  DeleteTransactionRequestParams,
  DeleteTransactionRequestParamsSchema,
  GetTransactionsSummaryRequestQuery,
  GetTransactionsSummaryRequestQuerySchema,
  ListTransactionsRequestQuery,
  ListTransactionsRequestQuerySchema,
  UpdateTransactionRequestBody,
  UpdateTransactionRequestBodySchema,
  UpdateTransactionRequestParams,
  UpdateTransactionRequestParamsSchema,
} from "../schemas/transactions.js";
import { config, db } from "../config/config.js";
import { err, ok, tryCatch } from "../utils/result.js";
import { logger, InfoLvl } from "../utils/logging.js";
import { getEndOfMonth, getEndOfWeek, getStartOfMonth, getStartOfWeek } from "../utils/dates.js";
import { FinancialAccount, Prisma } from "../../prisma/client/client.js";
import { validate } from "../middleware/validation.js";
import { authenticate } from "../middleware/auth.js";
import { AsyncReturn } from "../utils/types.js";
import { RouteBuilder } from "./routeBuilder.js";
import { FinancialAccountNotFoundError } from "./financialAccounts.js";

import { FastifyPluginAsync } from "fastify";

const listTransactions = async (req: TypedAuthedRequest<{ query: ListTransactionsRequestQuery }>) => {
  let start: Date | undefined = undefined;
  let end: Date | undefined = undefined;

  const now = Temporal.Now.zonedDateTimeISO(config.TIMEZONE);

  if (req.query.dates) {
    switch (req.query.dates.kind) {
      case 'between': {
        start = req.query.dates.start;
        end = req.query.dates.end;
        break;
      }

      case 'relative': {
        switch (req.query.dates.when) {
          case 'this week': {
            start = new Date(getStartOfWeek(now).epochMilliseconds);
            end = new Date(getEndOfWeek(now).epochMilliseconds);
            break;
          }

          case 'this month': {
            start = new Date(getStartOfMonth(now).epochMilliseconds);
            end = new Date(getEndOfMonth(now).epochMilliseconds);
            break;
          }

          case 'past week': {
            start = new Date(getStartOfWeek(now.subtract({ days: 7 })).epochMilliseconds);
            end = new Date(getEndOfWeek(now.subtract({ days: 7 })).epochMilliseconds);
            break;
          }

          case 'past month': {
            start = new Date(getStartOfMonth(now.subtract({ days: now.day })).epochMilliseconds);
            end = new Date(getEndOfMonth(now.subtract({ days: now.day })).epochMilliseconds);
            break;
          }
        }
        break;
      }
    }
  }

  // If the request queries for specific financial accounts, we need
  // to check whether the user has access to those accounts.
  //
  // Otherwise, we need to get all financial accounts the user has
  // access to.
  let financialAccountIds: FinancialAccount['id'][] = [];

  const accountsUserHasAccessTo = await tryCatch(db.financialAccount.findMany({
    where: {
      userId: req.user.id,
    },
  }));

  if (accountsUserHasAccessTo._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to get financial accounts for user', {
      reqId: req.id,
      userId: req.user.id,
      error: accountsUserHasAccessTo.error,
    });

    return err(new InternalServerError('Unable list transactions. Try again in a few seconds'));
  }

  if (req.query.financialAccounts) {
    for (const accountId of req.query.financialAccounts) {
      if (!accountsUserHasAccessTo.value.some(account => account.id === accountId)) {
        logger.log(InfoLvl.Debug, 'User requested for transactions in a financial account they do not have access to', {
          reqId: req.id,
          userId: req.user.id,
          requestedFinancialAccounts: req.query.financialAccounts,
          forbiddenFinancialAccount: accountId,
        });

        return err(new ForbiddenError(`User does not have access to financial account of id <${accountId}>`));
      }
    }

    financialAccountIds = req.query.financialAccounts === 'none' ? [] : req.query.financialAccounts;
  } else {
    financialAccountIds = accountsUserHasAccessTo.value.map(account => account.id);
  }

  const transactions = await tryCatch(db.transaction.findMany({
    select: {
      id: true,
      financialAccountId: true,
      description: true,
      amount: true,
      category: true,
      createdAt: true,
    },
    where: {
      AND: [
        { financialAccountId: { in: financialAccountIds } },
        start ? { createdAt: { gte: start } } : {},
        end   ? { createdAt: { lte: end } }   : {},
        req.query.categories ? { category: { in: req.query.categories } } : {},
      ],
    },
  }));

  if (transactions._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to get transactions for user', {
      reqId: req.id,
      start,
      end,
      userId: req.user.id,
      error: transactions.error,
    });

    return err(new InternalServerError('Unable list transactions. Try again in a few seconds'));
  }

  return ok(transactions.value.map(transaction => {
    return {
      ...transaction,
      amount: transaction.amount.toNumber(),
    };
  }));
};

const listTransactionsRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ query: ListTransactionsRequestQuerySchema }))
    .build(listTransactions);

export type ListTransactionsResponseBody = AsyncReturn<typeof listTransactionsRoute>;

type SpendByMonth = {
  month: Date
  total: number
}

const getTransactionsSummary = async (req: TypedAuthedRequest<{ query: GetTransactionsSummaryRequestQuery }>) => {
  let start: Date | undefined = undefined;
  let end: Date | undefined = undefined;

  const now = Temporal.Now.zonedDateTimeISO(config.TIMEZONE);

  if (req.query.dates) {
    switch (req.query.dates.kind) {
      case 'between': {
        start = req.query.dates.start;
        end = req.query.dates.end;
        break;
      }

      case 'relative': {
        switch (req.query.dates.when) {
          case 'this week': {
            start = new Date(getStartOfWeek(now).epochMilliseconds);
            end = new Date(getEndOfWeek(now).epochMilliseconds);
            break;
          }

          case 'this month': {
            start = new Date(getStartOfMonth(now).epochMilliseconds);
            end = new Date(getEndOfMonth(now).epochMilliseconds);
            break;
          }

          case 'past week': {
            start = new Date(getStartOfWeek(now.subtract({ days: 7 })).epochMilliseconds);
            end = new Date(getEndOfWeek(now.subtract({ days: 7 })).epochMilliseconds);
            break;
          }

          case 'past month': {
            start = new Date(getStartOfMonth(now.subtract({ days: now.day })).epochMilliseconds);
            end = new Date(getEndOfMonth(now.subtract({ days: now.day })).epochMilliseconds);
            break;
          }
        }
        break;
      }
    }
  }

  // If the request queries for specific financial accounts, we need
  // to check whether the user has access to those accounts.
  //
  // Otherwise, we need to get all financial accounts the user has
  // access to.
  let financialAccountIds: FinancialAccount['id'][] = [];

  const accountsUserHasAccessTo = await tryCatch(db.financialAccount.findMany({
    where: {
      userId: req.user.id,
    },
  }));

  if (accountsUserHasAccessTo._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to get financial accounts for user', {
      reqId: req.id,
      userId: req.user.id,
      error: accountsUserHasAccessTo.error,
    });

    return err(new InternalServerError('Unable list transactions. Try again in a few seconds'));
  }

  if (req.query.financialAccounts) {
    for (const accountId of req.query.financialAccounts) {
      if (!accountsUserHasAccessTo.value.some(account => account.id === accountId)) {
        logger.log(InfoLvl.Debug, 'User requested for transactions in a financial account they do not have access to', {
          reqId: req.id,
          userId: req.user.id,
          requestedFinancialAccounts: req.query.financialAccounts,
          forbiddenFinancialAccount: accountId,
        });

        return err(new ForbiddenError(`User does not have access to financial account of id <${accountId}>`));
      }
    }

    financialAccountIds = req.query.financialAccounts === 'none' ? [] : req.query.financialAccounts;
  } else {
    financialAccountIds = accountsUserHasAccessTo.value.map(account => account.id);
  }

  const balance = await tryCatch(db.transaction.aggregate({
    _sum: {
      amount: true,
    },
    where: {
      financialAccountId: {
        in: financialAccountIds,
      },
    },
  }));

  if (balance._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to query database for user balance', {
      reqId: req.id,
      userId: req.user.id,
      error: balance.error,
    });

    return err(new InternalServerError('Unable to get balance. Try again in a few seconds'));
  }

  const spendByCategory = await tryCatch(db.transaction.groupBy({
    by: ['category'],
    _sum: {
      amount: true,
    },
    where: {
      AND: [
        { financialAccountId: { in: financialAccountIds } },
        { createdAt: { gte: start } },
        { createdAt: { lte: end } },
      ],
    },
  }));

  if (spendByCategory._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to get spend by category for user', {
      reqId: req.id,
      start,
      end,
      userId: req.user.id,
      error: spendByCategory.error,
    });

    return err(new InternalServerError('Unable to compute summary. Try again in a few seconds'));
  }

  // Prisma.join will fail on an empty array, so we do
  // 'FALSE' for a filter that will never match
  const financialAccountsSqlFilter =
    financialAccountIds.length
      ? Prisma.sql`"financialAccountId" IN (${Prisma.join(financialAccountIds)})`
      : 'FALSE';

  const categorySqlFilter =
    req.query.categories && req.query.categories.length > 0
      ? Prisma.sql`AND category::text IN (${Prisma.join(req.query.categories)})`
      : Prisma.empty;

  const spendByMonth = await tryCatch(db.$queryRaw<SpendByMonth[]>`
    SELECT
      "month",
      -SUM(net)::float AS total
    FROM (
      SELECT
        date_trunc('month', "createdAt" AT TIME ZONE ${config.TIMEZONE}) AS "month",
        SUM(amount) AS net
      FROM "Transaction"
      WHERE
        ${financialAccountsSqlFilter}
        ${categorySqlFilter}
      GROUP BY "month", category
      HAVING SUM(amount) < 0
    ) AS net_negative_category_months
    GROUP BY "month"
    ORDER BY "month" ASC;
  `);

  if (spendByMonth._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to get spend by month for user', {
      reqId: req.id,
      start,
      end,
      userId: req.user.id,
      error: spendByMonth.error,
    });

    return err(new InternalServerError('Unable to compute summary. Try again in a few seconds'));
  }

  return ok({
    balance: balance.value._sum.amount ? balance.value._sum.amount.toNumber() : 0,
    spendByCategory: spendByCategory.value
      .map((entry) => {
        return {
          category: entry.category,
          total: entry._sum.amount ? -entry._sum.amount.toNumber() : 0,
        };
      })
      .filter(entry => entry.total > 0), // only net-negative categories
    spendByMonth: spendByMonth.value,
  });
};

const getTransactionsSummaryRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ query: GetTransactionsSummaryRequestQuerySchema }))
    .build(getTransactionsSummary);

export type GetTransactionsSummaryResponseBody = AsyncReturn<typeof getTransactionsSummaryRoute>;

const createTransaction = async (req: TypedAuthedRequest<{ body: CreateTransactionRequestBody }>) => {
  // first, we get the financial account and check whether the
  // user has access to it.
  const financialAccount = await tryCatch(db.financialAccount.findUnique({
    where: {
      id: req.body.financialAccountId,
    },
  }));

  if (financialAccount._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to get financial account', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.body.financialAccountId,
      error: financialAccount.error,
    });

    return err(new InternalServerError('Unable to create transaction. Please try again in a few seconds'));
  }

  if (!financialAccount.value) {
    logger.log(InfoLvl.Debug, 'User tried to create transaction for non existent financial account', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.body.financialAccountId,
    });

    return err(new FinancialAccountNotFoundError('Referenced financial account was not found. Consider reloading the page'));
  }

  // TODO: add support for admin roles and, in the future, for sharing financial accounts
  if (financialAccount.value.userId !== req.user.id) {
    logger.log(InfoLvl.Debug, 'User tried to create a transaction for a financial account they do not have access to', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.body.financialAccountId,
      financialAccountOwnerId: financialAccount.value.userId,
    });

    return err(new ForbiddenError('User does not have access to this financial account'));
  }

  // if we get here, the financial account exists and the user has access
  // to it. Thus we can proceed
  const transaction = await tryCatch(db.transaction.create({
    select: {
      id: true,
      description: true,
      amount: true,
      category: true,
      createdAt: true,
    },
    data: {
      financialAccountId: req.body.financialAccountId,
      amount: req.body.amount,
      description: req.body.description,
      category: req.body.category,
      createdAt: req.body.timestamp,
      createdById: req.user.id,
      updatedAt: new Date(),
      updatedById: req.user.id,
    },
  }));

  if (transaction._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to create transaction', {
      reqId: req.id,
      amount: req.body.amount,
      description: req.body.description,
      category: req.body.category,
      userId: req.user.id,
      createdAt: req.body.timestamp,
      updatedAt: new Date(),
      updatedById: req.user.id,
      error: transaction.error,
    });

    return err(new InternalServerError('Unable to create transaction. Please try again in a few seconds'));
  }

  return ok({
    ...transaction.value,
    amount: transaction.value.amount.toNumber(),
  });
};

const createTransactionRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ body: CreateTransactionRequestBodySchema }))
    .build(createTransaction);

export type CreateTransactionResponseBody = AsyncReturn<typeof createTransactionRoute>;

export class TransactionNotFoundError extends Error {
  readonly _tag = 'TransactionNotFound'
  message: string

  constructor(message: string) {
    super();
    this.message = message;
  }
}

const updateTransaction = async (req: TypedAuthedRequest<{
  params: UpdateTransactionRequestParams,
  body: UpdateTransactionRequestBody,
}>) => {
  if (req.body.financialAccountId !== undefined) {
    // if the update is moving between financial accounts, we grab
    // the financial account in question to see if the user has access
    // to it
    logger.log(InfoLvl.Trace, 'Checking whether user has permissions to move transaction to financial account', {
      reqId: req.id,
      userId: req.user.id,
      transactionId: req.params.id,
      financialAccountId: req.body.financialAccountId,
    });

    const financialAccount = await tryCatch(db.financialAccount.findUnique({
      where: {
        id: req.body.financialAccountId,
      },
    }));

    if (financialAccount._tag === 'err') {
      logger.log(InfoLvl.Error, 'Unable to get financial account', {
        reqId: req.id,
        userId: req.user.id,
        financialAccountId: req.body.financialAccountId,
        error: financialAccount.error,
      });

      return err(new InternalServerError('Unable to update transaction. Please try again in a few seconds'));
    }

    if (!financialAccount.value) {
      logger.log(InfoLvl.Debug, 'User tried to move transaction to non existent financial account', {
        reqId: req.id,
        userId: req.user.id,
        financialAccountId: req.body.financialAccountId,
      });

      return err(new FinancialAccountNotFoundError('Referenced financial account was not found. Consider reloading the page'));
    }

    // TODO: add support for admin roles and, in the future, for sharing financial accounts
    if (financialAccount.value.userId !== req.user.id) {
      logger.log(InfoLvl.Debug, 'User tried to move a transaction for a financial account they do not have access to', {
        reqId: req.id,
        userId: req.user.id,
        financialAccountId: req.body.financialAccountId,
        financialAccountOwnerId: financialAccount.value.userId,
      });

      return err(new ForbiddenError('User does not have access to this financial account'));
    }

    logger.log(InfoLvl.Trace, 'Financial account does exist and user has access to it', {
      reqId: req.id,
      userId: req.user.id,
      financialAccountId: req.body.financialAccountId,
    });
  }

  // if we get here, the financial account exists and the user has access
  // to it. Thus we can proceed
  const transaction = await tryCatch(db.transaction.findUnique({
    select: {
      id: true,
      userId: true,
    },
    where: {
      id: req.params.id,
    },
  }));

  if (transaction._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to get transaction', {
      reqId: req.id,
      transactionId: req.params.id,
      error: transaction.error,
    });

    return err(new InternalServerError('Unable to update transaction. Please try again in a few seconds'));
  }

  if (!transaction.value) {
    logger.log(InfoLvl.Debug, 'Tried to update unexistent transaction', {
      reqId: req.id,
      userId: req.user.id,
      transactionId: req.params.id,
    });

    return err(new TransactionNotFoundError('Transaction with id provided not found'));
  }

  if (transaction.value.userId !== req.user.id) {
    logger.log(InfoLvl.Info, 'User tried to update transaction they do not have access to', {
      reqId: req.id,
      userId: req.user.id,
      transactionId: req.params.id,
      transactionOwnerId: transaction.value.userId,
    });

    return err(new ForbiddenError('User does not have access to this transaction'));
  }

  logger.log(InfoLvl.Trace, 'Transaction exists and user has access to it', {
    reqId: req.id,
    userId: req.user.id,
    transactionId: req.params.id,
  });

  const newTransaction = await tryCatch(db.transaction.update({
    select: {
      id: true,
      financialAccountId: true,
      description: true,
      amount: true,
      category: true,
      createdAt: true,
    },
    where: {
      id: req.params.id,
    },
    data: {
      financialAccountId: req.body.financialAccountId,
      amount: req.body.amount,
      description: req.body.description,
      category: req.body.category,
      createdAt: req.body.timestamp,
      updatedById: req.user.id,
    },
  }));

  if (newTransaction._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to update transaction', {
      reqId: req.id,
      transactionId: req.params.id,
      userId: req.user.id,
      amount: req.body.amount,
      description: req.body.description,
      category: req.body.category,
      createdAt: req.body.timestamp,
      updatedById: req.user.id,
      error: newTransaction.error,
    });

    return err(new InternalServerError('Unable to update transaction. Please try again in a few seconds'));
  }

  return ok({
    ...newTransaction.value,
    amount: newTransaction.value.amount.toNumber(),
  });
};

const updateTransactionRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({
      params: UpdateTransactionRequestParamsSchema,
      body: UpdateTransactionRequestBodySchema,
    }))
    .build(updateTransaction);

export type UpdateTransactionResponseBody = AsyncReturn<typeof updateTransactionRoute>;

const deleteTransaction = async (req: TypedAuthedRequest<{ params: DeleteTransactionRequestParams }>) => {
  const transaction = await tryCatch(db.transaction.findUnique({
    select: {
      id: true,
      userId: true,
    },
    where: {
      id: req.params.id,
    },
  }));

  if (transaction._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to get transaction', {
      reqId: req.id,
      transactionId: req.params.id,
      error: transaction.error,
    });

    return err(new InternalServerError('Unable to delete transaction. Please try again in a few seconds'));
  }

  if (!transaction.value) {
    logger.log(InfoLvl.Debug, 'Tried to delete unexistent transaction', {
      reqId: req.id,
      userId: req.user.id,
      transactionId: req.params.id,
    });

    return ok({
      success: true,
      message: 'Transaction does not exist' as const,
    });
  }

  if (transaction.value.userId !== req.user.id) {
    logger.log(InfoLvl.Info, 'User tried to delete transaction they do not have access to', {
      reqId: req.id,
      userId: req.user.id,
      transactionId: req.params.id,
      transactionOwnerId: transaction.value.userId,
    });

    return err(new ForbiddenError('User does not have access to this transaction'));
  }

  logger.log(InfoLvl.Trace, 'Transaction exists and user has access to it', {
    reqId: req.id,
    userId: req.user.id,
    transactionId: req.params.id,
  });

  const deletionResult = await tryCatch(db.transaction.delete({
    where: {
      id: req.params.id,
    },
  }));

  if (deletionResult._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to delete transaction', {
      reqId: req.id,
      userId: req.user.id,
      transactionId: req.params.id,
      error: deletionResult.error,
    });

    return err(new InternalServerError('Unable to delete transaction. Please try again in a few seconds'));
  }

  logger.log(InfoLvl.Debug, 'Transaction deleted successfully', {
    reqId: req.id,
    userId: req.user.id,
    transactionId: req.params.id,
  });

  return ok({
    success: true,
    message: 'Transaction deleted successfully!' as const,
  });
};

const deleteTransactionRoute =
  new RouteBuilder()
    .use(authenticate)
    .use(validate({ params: DeleteTransactionRequestParamsSchema }))
    .build(deleteTransaction);

export type DeleteTransactionResponseBody = AsyncReturn<typeof deleteTransactionRoute>;

export const transactionRoutes: FastifyPluginAsync = async (app, opts) => {
  app.get('/', async (req, res) => {
    const response = await listTransactionsRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'Forbidden':
          return res.code(403).send(response);
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });

  app.get('/summary', async (req, res) => {
    const response = await getTransactionsSummaryRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'Forbidden':
          return res.code(403).send(response);
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });

  app.post('/', async (req, res) => {
    const response = await createTransactionRoute(req);

    if (response._tag === 'err') {
      switch (response.error._tag) {
        case 'Unauthenticated':
        case 'MalformedJWT':
          return res.code(401).send(response);
        case 'Forbidden':
          return res.code(403).send(response);
        case 'ParsingError':
        case 'ValidationError':
          return res.code(400).send(response);
        case 'FinancialAccountNotFound':
          return res.code(404).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });

  app.put('/:id', async (req, res) => {
    const response = await updateTransactionRoute(req);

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
        case 'TransactionNotFound':
        case 'FinancialAccountNotFound':
          return res.code(404).send(response);
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });

  app.delete('/:id', async (req, res) => {
    const response = await deleteTransactionRoute(req);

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
        case 'InternalServerError':
          return res.code(500).send(response);
      }
    }

    return res.code(200).send(ok(response.value));
  });
}
