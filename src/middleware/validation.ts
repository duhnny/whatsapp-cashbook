import z from 'zod';
import { BasicRequest } from '../schemas/global.js';
import { Err, Ok, err, ok } from '../utils/result.js';
import { ValidationError } from '../schemas/global.js';
import { extend } from '../utils/maps.js';

type ExtractValidationError<
  Where extends 'params' | 'body' | 'query', 
  Schema extends z.ZodType | undefined
> = Schema extends z.ZodType 
  ? Err<ValidationError<Where, z.ZodError<z.infer<Schema>>>>
  : never;

type Schemas = { params?: z.ZodType, query?: z.ZodType, body?: z.ZodType };

type ValidatedRequest<In extends BasicRequest, P, Q, B> = Omit<In, 'params' | 'query' | 'body'> & {
  params: P extends z.ZodType ? z.infer<P> : In['params'];
  query: Q extends z.ZodType ? z.infer<Q> : In['query'];
  body: B extends z.ZodType ? z.infer<B> : In['body'];
};

export interface ValidatedRouteMiddleware {
  <
    P extends z.ZodType | undefined = undefined,
    Q extends z.ZodType | undefined = undefined,
    B extends z.ZodType | undefined = undefined,
  >(
    schema: { params?: P, query?: Q; body?: B },
  ): <R extends BasicRequest>(req: R) => Promise<
    Ok<ValidatedRequest<R, P, Q, B>>
    | ExtractValidationError<'params', P>
    | ExtractValidationError<'query', Q>
    | ExtractValidationError<'body', B>
  >;
}

export const validate: ValidatedRouteMiddleware = (
  schema: { params?: z.ZodType, query?: z.ZodType; body?: z.ZodType },
): any => {
  return async <R extends BasicRequest>(req: R) => {
    // validate input
    let parsedParams = req.params;
    if (schema.params) {
      const result = schema.params.safeParse(req.params);

      if (!result.success) {
        return err(new ValidationError('params', result.error))
      }
      
      parsedParams = result.data
    }

    let parsedQuery = req.query;
    if (schema.query) {
      const result = schema.query.safeParse(req.query);

      if (!result.success) {
        return err(new ValidationError('query', result.error))
      }
      
      parsedQuery = result.data
    }
    
    let parsedBody = req.body;
    if (schema.body) {
      const result = schema.body.safeParse(req.body);
      
      if (!result.success) {
        return err(new ValidationError('body', result.error))
      }
      
      parsedBody = result.data
    }

    // run next in line
    return ok(extend(req, {
      params: parsedParams,
      query: parsedQuery,
      body: parsedBody,
    }));
  }
}
