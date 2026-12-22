import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import fp from "fastify-plugin";

import { getDefaultProfile, getProfile, type ProfileRow } from "../../db/profiles-store.js";
import { getSelectedProfileId } from "../../db/profile-selection-store.js";
import { ensureDefaultProfile } from "../../db/bootstrap.js";
import { API_PREFIX, APP_PREFIX, PUBLIC_ORIGIN } from "../../config.js";
import { sameOrigin, wardAuth, type Accounts, type WardClient } from "../../../vendor/ward/ward-auth.js";

declare module "fastify" {
  interface FastifyRequest {
    authProfile?: ProfileRow;
    jukeboxOnly: boolean;
  }
}

export const JUKEBOX_ROLE = "jukebox";

export const MEMBER_ROLE = "member";

export const SESSION_COOKIE = "atrium_session";

const AUTH_ROUTE_PREFIX = "/auth";

export function roleForWardRole(wardRole: string): string {
  return wardRole === JUKEBOX_ROLE ? JUKEBOX_ROLE : MEMBER_ROLE;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const CROSS_SITE_REFUSAL = {
  statusCode: 403,
  error: "Forbidden",
  message: "Atrium only accepts changes from its own pages.",
} as const;

const JUKEBOX_LIBRARY_ROUTES = new Set(["/library/:id/file", "/library/:id/cover"]);

function jukeboxMayReach(request: FastifyRequest): boolean {
  const pattern = request.routeOptions.url;
  if (pattern === undefined) return request.url.startsWith("/jukebox/");
  if (pattern.startsWith("/jukebox/")) return true;
  if (pattern.startsWith(`${AUTH_ROUTE_PREFIX}/`)) return true;
  return request.method === "GET" && JUKEBOX_LIBRARY_ROUTES.has(pattern);
}

export interface AuthGuardOptions {
  accounts: Accounts;
  wardClient?: WardClient;
}

async function authGuardPlugin(app: FastifyInstance, options: AuthGuardOptions): Promise<void> {
  await app.register(wardAuth, {
    accounts: options.accounts,
    cookieName: SESSION_COOKIE,
    cookiePath: API_PREFIX,
    publicOrigin: PUBLIC_ORIGIN,
    routePrefix: AUTH_ROUTE_PREFIX,
    publicRoutes: ["GET /health"],
    ...(options.wardClient && {
      ward: {
        client: options.wardClient,
        loginPath: `${APP_PREFIX}/login`,
        settingsPath: `${APP_PREFIX}/settings`,
        afterSignInPath: `${APP_PREFIX}/`,
        roleFor: roleForWardRole,
      },
    }),
  });

  app.addHook("onRequest", async (request: FastifyRequest, reply: FastifyReply) => {
    const onAuthRoute = request.routeOptions.url?.startsWith(`${AUTH_ROUTE_PREFIX}/`) ?? false;
    if (SAFE_METHODS.has(request.method) || onAuthRoute || sameOrigin(request, PUBLIC_ORIGIN)) return;
    request.log.warn({ method: request.method, url: request.url }, "refused a write from another origin");
    return reply.status(403).send(CROSS_SITE_REFUSAL);
  });

  app.decorateRequest("jukeboxOnly", false);

  app.addHook("onRequest", async (request: FastifyRequest, reply: FastifyReply) => {
    const auth = request.auth;
    if (!auth) return;

    const jukeboxOnly = auth.user.role === JUKEBOX_ROLE;
    if (jukeboxOnly && !jukeboxMayReach(request)) {
      return reply.status(403).send({ error: "JUKEBOX_ROLE_FORBIDDEN" });
    }

    const accountId = auth.user.id;
    await ensureDefaultProfile(accountId);

    const selected = await getSelectedProfileId(accountId, auth.session.idHash);
    const active = selected ? await getProfile(selected) : undefined;
    const profile = active && active.subject === accountId ? active : await getDefaultProfile(accountId);

    if (!profile) {
      request.log.error({ userId: accountId }, "account has no profile");
      return reply.status(500).send({ error: "NO_PROFILE" });
    }

    request.authProfile = profile;
    request.jukeboxOnly = jukeboxOnly;
  });
}

export const authGuard = fp(authGuardPlugin, { name: "auth-guard" });
