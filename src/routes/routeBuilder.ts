/*
  Each middleware is a (generic) function that receives
  the request and returns the NEW REQUEST (not a patch), e.g.
    authenticate: <In extends BasicRequest>(req: In) => Result<Omit<In,'user'> & { user }, ...>
  The builder keeps ONE composed middleware: BasicRequest -> Result<InnerReq, E>.
*/

import { preprocess } from "../middleware/global.js";
import { BasicRequest, InternalServerError, ParsingError } from "../schemas/global.js";
import { type Err, type Ok, type Result } from "../utils/result.js";
 
type OkValue<R> = R extends Ok<infer O> ? O : never;
type ErrValue<R> = R extends Err<infer E> ? E : never;
 
export class RouteBuilder<InnerReq = BasicRequest, E = InternalServerError | ParsingError > {
  // Default = identity, so `new RouteBuilder()` works.
  constructor(
    readonly middleware: (req: BasicRequest) => Promise<Result<InnerReq, E>> =
      preprocess as any,
  ) {}
 
  // Same fix as before: infer the WHOLE return type R and extract Ok/Err with
  // distributive conditionals, instead of fitting several Err<X> into one Err<E>.
  use<R extends Result<any, any>>(
    next: (req: InnerReq) => Promise<R>,
  ): RouteBuilder<OkValue<R>, E | ErrValue<R>> {
    const previous = this.middleware;
 
    return new RouteBuilder<OkValue<R>, E | ErrValue<R>>(async (req) => {
      const processed = await previous(req);
 
      if (processed._tag === 'err') {
        return processed;
      }
 
      return (await next(processed.value)) as unknown as Result<OkValue<R>, ErrValue<R>>;
    });
  }
 
  build<R extends Result<any, any>>(
    route: (req: InnerReq) => Promise<R>,
  ): (req: BasicRequest) => Promise<R | ([E] extends [never] ? never : Err<E>)> {
    const middleware = this.middleware;
 
    return async (req) => {
      const processed = await middleware(req);
 
      if (processed._tag === 'err') {
        return processed as never;
      }
 
      return route(processed.value);
    };
  }
}
