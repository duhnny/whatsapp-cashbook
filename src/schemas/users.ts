import { IdSchema, StringIdSchema } from './global.js';

import z from 'zod';

export const GetUserRequestParamsSchema = z.object({
  userId: StringIdSchema,
});

export type GetUserRequestParams = z.infer<typeof GetUserRequestParamsSchema>;

export const UpdateUserRequestParamsSchema = z.object({
  userId: StringIdSchema,
});

export type UpdateUserRequestParams = z.infer<typeof UpdateUserRequestParamsSchema>;

export const UpdateUserRequestBodySchema = z.object({
  defaultFinancialAccountId: IdSchema.nullable().optional(),
});

export type UpdateUserRequestBody = z.infer<typeof UpdateUserRequestBodySchema>;
