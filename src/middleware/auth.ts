import { InfoLvl, logger } from '../utils/logging.js';
import { config, db } from '../config/config.js';
import { CredentialsProvider, Role } from '../../prisma/client/enums.js';
import { err, ok, tryCatch } from '../utils/result.js';
import { AuthedRequest, BasicRequest, ForbiddenError, InternalServerError, RoleRequiredError, UnauthenticatedError } from '../schemas/global.js';
import { HyperlinkSchema } from '../utils/strings.js';
import { extend } from '../utils/maps.js';

import z from 'zod';
import jwt from 'jsonwebtoken';
import { verifyWebhook } from "@clerk/fastify/webhooks";

const DecodedTokenSchema = z.object({
  // expiration
  exp: z.int(),

  // not before: when it starts being valid
  nbf: z.int(),

  // authorized party: frontend url
  azp: HyperlinkSchema.optional(),

  // session id
  sid: z.string(),

  // subject: userId
  sub: z.string(),
})

export class MalformedJWTError extends Error {
  readonly _tag = 'MalformedJWT'
  message: string

  constructor(message: string) {
    super();
    this.message = message;
  }
}

export const authenticate = async <R extends BasicRequest>(req: R) => {
  // Your public key should be set as an environment variable
  const publicKey = config.CLERK_JWT_KEY;

  // Retrieve session token from either `__session` cookie for a same-origin request
  // or from the `Authorization` header for cross-origin requests
  const tokenSameOrigin = req.cookies['__session'];
  let tokenCrossOrigin: string | undefined = undefined;

  if (req.headers.authorization && req.headers.authorization.includes('Bearer ')) {
    tokenCrossOrigin = req.headers.authorization.split('Bearer ')[1];
  }

  if (!tokenSameOrigin && !tokenCrossOrigin) {
    logger.log(InfoLvl.Info, 'Unauthenticated call', {
      reqId: req.id,
      ip: req.ip,
    });
    return err(new UnauthenticatedError('Please authenticate'));
  }

  let decoded;
  const options: { algorithms: jwt.Algorithm[] } = { algorithms: ['RS256'] }; // The algorithm used to sign the token.
  const permittedOrigins = config.ALLOWED_ORIGINS; // Replace with your permitted origins

  try {
    if (tokenSameOrigin) {
      decoded = jwt.verify(tokenSameOrigin, publicKey, options);
    } else {
      decoded = jwt.verify(tokenCrossOrigin!, publicKey, options);
    }
  } catch (error) {
    logger.log(InfoLvl.Warning, 'Recieved invalid JWT token for auth', {
      reqId: req.id,
      ip: req.ip,
      token: tokenSameOrigin || tokenCrossOrigin,
    });
    return err(new UnauthenticatedError('Invalid auth token'));
  }

  if (typeof decoded === 'string') {
    logger.log(InfoLvl.Warning, 'Received malformed JWT token for auth', {
      reqId: req.id,
      ip: req.ip,
      token: tokenSameOrigin || tokenCrossOrigin,
    });
    return err(new MalformedJWTError('JWT could not be parsed'));
  }

  const parsed = DecodedTokenSchema.safeParse(decoded);

  if (!parsed.success) {
    logger.log(InfoLvl.Warning, 'Received malformed JWT token for auth', {
      reqId: req.id,
      ip: req.ip,
      token: tokenSameOrigin || tokenCrossOrigin,
    });
    return err(new MalformedJWTError('JWT could not be parsed'));
  }

  // Validate the token's expiration (exp) and not before (nbf) claims
  const currentTime = Math.floor(Date.now() / 1000);
  if (parsed.data.exp < currentTime || parsed.data.nbf > currentTime) {
    logger.log(InfoLvl.Debug, 'Received expired JWT token for auth', {
      reqId: req.id,
      ip: req.ip,
      expiration: parsed.data.exp,
      token: tokenSameOrigin || tokenCrossOrigin,
    });
    return err(new UnauthenticatedError('Auth token is now invalid'));
  }

  // Validate the token's authorized party (azp) claim
  if (parsed.data.azp && !permittedOrigins.includes(parsed.data.azp)) {
    logger.log(InfoLvl.Debug, 'JWT token\'s azp claim does not match allowed origins', {
      reqId: req.id,
      ip: req.ip,
      azp: parsed.data.azp,
      token: tokenSameOrigin || tokenCrossOrigin,
    });
    return err(new UnauthenticatedError('Invalid \'azp\' claim'));
  }

  // get user id in auth provider
  const authId = parsed.data.sub;

  // find user in database
  const query = {
    credentialsProvider: CredentialsProvider.CLERK,
    credentialsProviderId: authId,
  };

  const user = await tryCatch(db.user.findUnique({
    where: query,
    select: {
      id: true,
      email: true,
      phone: true,
      roles: true
    },
  }));

  if (user._tag === 'err') {
    logger.log(InfoLvl.Error, 'Unable to query database for user during auth validation', {
      authId,
      reqId: req.id,
    });
    return err(new InternalServerError('Unable to authenticate user. Try again later'));
  }

  if (!user.value) {
    logger.log(InfoLvl.Trace, 'User not found', query);
    return err(new UnauthenticatedError('User not found. Please register'));
  }

  // add user data to request object
  return ok(extend(req, {
    user: user.value
  }));
}

/**
 * Middleware para verificar role do usuário
 */
export const requireRoles = (
  allowedRoles: Role[],
) => {
  return async <R extends AuthedRequest>(req: R) => {
    // check if list of allowed roles includes at least one user role
    if (!req.user.roles.some(role => allowedRoles.includes(role))) {
      return err(new RoleRequiredError(req.user.roles, allowedRoles));
    }

    // run next in line
    return ok(req);
  }
}

export const verifyClerkWebhook = async <R extends BasicRequest>(req: R) => {
  const event = await tryCatch(verifyWebhook(req, { signingSecret: config.CLERK_WEBHOOK_SIGNING_KEY }));

  if (event._tag === 'err') {
    logger.log(InfoLvl.Debug, 'Recieved webhook call in the Clerk endpoint uncorrectly signed', {
      reqId: req.id,
      error: event.error,
    });

    return err(new ForbiddenError('Webhook incorrectly signed'));
  }

  // run next in line
  return ok(req);
}
