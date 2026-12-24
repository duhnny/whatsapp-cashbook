import z from 'zod';
import { StringIdSchema } from './global.js';

export const CreateFinancialAccountRequestBodySchema = z.object({
  name:        z.string().max(50),
  description: z.string().max(300).nullable().optional(),
});

export type CreateFinancialAccountRequestBody = z.infer<typeof CreateFinancialAccountRequestBodySchema>;

export const UpdateFinancialAccountRequestParamsSchema = z.object({
  id: StringIdSchema,
});

export type UpdateFinancialAccountRequestParams = z.infer<typeof UpdateFinancialAccountRequestParamsSchema>;

export const UpdateFinancialAccountRequestBodySchema = z.object({
  name:        z.string().max(50).optional(),
  description: z.string().max(300).nullable().optional(),
});

export type UpdateFinancialAccountRequestBody = z.infer<typeof UpdateFinancialAccountRequestBodySchema>;

export const DeleteFinancialAccountRequestParamsSchema = z.object({
  id: StringIdSchema,
});

export type DeleteFinancialAccountRequestParams = z.infer<typeof DeleteFinancialAccountRequestParamsSchema>;
