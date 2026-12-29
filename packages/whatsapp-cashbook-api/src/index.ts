import type {
  IsUserWhatsappVerifiedResponseBody,
  RequestWhatsappVerificationRequestBody,
  RequestWhatsappVerificationResponseBody,
} from '../../../src/exports/auth.js';

import type {
  CreateFinancialAccountRequestBody,
  CreateFinancialAccountResponseBody,
  DeleteFinancialAccountRequestParams,
  DeleteFinancialAccountResponseBody,
  ListFinancialAccountsResponseBody,
  UpdateFinancialAccountRequestBody,
  UpdateFinancialAccountRequestParams,
  UpdateFinancialAccountResponseBody,
} from '../../../src/exports/financialAccounts.js';

import type {
  CheckHealthResponseBody,
} from '../../../src/exports/health.js';

import type {
  CreateTransactionRequestBody,
  CreateTransactionResponseBody,
  DeleteTransactionRequestParams,
  DeleteTransactionResponseBody,
  GetTransactionsSummaryRequestQuery,
  GetTransactionsSummaryResponseBody,
  ListTransactionsRequestQuery,
  ListTransactionsResponseBody,
  UpdateTransactionRequestBody,
  UpdateTransactionRequestParams,
  UpdateTransactionResponseBody,
} from '../../../src/exports/transactions.js';

import type {
  GetMeResponseBody,
  GetUserRequestParams,
  GetUserResponseBody,
  UpdateMeResponseBody,
  UpdateUserRequestBody,
  UpdateUserRequestParams,
  UpdateUserResponseBody,
} from '../../../src/exports/users.js';

export type * from '../../../src/exports/auth.js';
export type * from '../../../src/exports/financialAccounts.js';
export type * from '../../../src/exports/health.js';
export type * from '../../../src/exports/transactions.js';
export type * from '../../../src/exports/users.js';

export type ApiRoutes = {
  '/auth/whatsapp-verification': {
    GET: {
      response: IsUserWhatsappVerifiedResponseBody,
    },

    POST: {
      body: RequestWhatsappVerificationRequestBody,
      response: RequestWhatsappVerificationResponseBody,
    },
  },

  '/financialAccounts': {
    GET: {
      response: ListFinancialAccountsResponseBody,
    },

    POST: {
      body: CreateFinancialAccountRequestBody,
      response: CreateFinancialAccountResponseBody,
    },
  },

  '/financialAccounts/:id': {
    PUT: {
      params: UpdateFinancialAccountRequestParams,
      body: UpdateFinancialAccountRequestBody,
      response: UpdateFinancialAccountResponseBody,
    },

    DELETE: {
      params: DeleteFinancialAccountRequestParams,
      response: DeleteFinancialAccountResponseBody,
    },
  },

  '/health': {
    GET: {
      response: CheckHealthResponseBody,
    },
  },

  '/transactions': {
    GET: {
      query: ListTransactionsRequestQuery,
      response: ListTransactionsResponseBody,
    },

    POST: {
      body: CreateTransactionRequestBody,
      response: CreateTransactionResponseBody,
    },
  },

  '/transactions/summary': {
    GET: {
      query: GetTransactionsSummaryRequestQuery,
      response: GetTransactionsSummaryResponseBody,
    },
  },

  '/transactions/:id': {
    PUT: {
      params: UpdateTransactionRequestParams,
      body: UpdateTransactionRequestBody,
      response: UpdateTransactionResponseBody,
    },

    DELETE: {
      params: DeleteTransactionRequestParams,
      response: DeleteTransactionResponseBody,
    },
  },

  '/users/me': {
    GET: {
      response: GetMeResponseBody,
    },

    PUT: {
      body: UpdateUserRequestBody,
      response: UpdateMeResponseBody,
    },
  },

  '/users/:userId': {
    GET: {
      params: GetUserRequestParams,
      response: GetUserResponseBody,
    },

    PUT: {
      params: UpdateUserRequestParams,
      body: UpdateUserRequestBody,
      response: UpdateUserResponseBody,
    },
  },
}
