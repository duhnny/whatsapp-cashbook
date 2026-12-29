import { TypedAuthedRequest } from "../schemas/global.js";
import { extend } from "../utils/maps.js";
import { ok } from "../utils/result.js";

export const addUserIdAsPathParam = async <R extends TypedAuthedRequest<{ params: object }>>(req: R) => {
  return ok(extend(req, {
    params: {
      ...req.params,
      userId: req.user.id,
    },
  }));
};
