import { BasicRequest, InternalServerError, ParsingError } from "../schemas/global.js";
import { Err, Ok, ok } from "../utils/result.js";

/*
 * this adds errors that can appear in the Fastify processing of requests.
 * in order for the types to be accurate in frontend, we need to take into
 * account those return types.
 */
export const preprocess:
  <R extends BasicRequest>(req: R) => Promise<Ok<R> | Err<ParsingError | InternalServerError>>
= async <R extends BasicRequest>(req: R) => {
  return ok(req)
};
