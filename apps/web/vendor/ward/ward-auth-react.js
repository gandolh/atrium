// ward-auth 1.4.0 — built from https://github.com/gandolh/ward-auth (shared-library/).
// MIT licensed; see LICENSE beside this file. Do not edit a vendored copy: copy a newer build in.
import { useState, useCallback, useSyncExternalStore, useEffect, useRef } from 'react';

/**
 * The one rule for a path the library sends a browser to: the configured
 * pages, `returnTo`, and since 0.7.0 the `ward_return_to` a refused sign-in
 * carries back. Framework-free, so the browser bundle checks a path from the
 * address bar with the same rule the server checked it with.
 */
/**
 * A path on the app's own origin: starts with one `/`, no `//` or `/\`
 * (which browsers read as another host), no control characters, short.
 * What `returnTo` and the configured pages must be — never an open redirect.
 */
function isLocalPath(value) {
    return (value.length > 0 &&
        value.length <= 512 &&
        value.startsWith("/") &&
        !value.startsWith("//") &&
        !value.startsWith("/\\") &&
        !value.includes("\\") &&
        // eslint-disable-next-line no-control-regex
        !/[\u0000-\u001f\u007f]/.test(value));
}

const NO_WARD = { enabled: false, linked: false };
/**
 * Read `?ward_error=` / `?ward=` / `?ward_return_to=` from a URL. Returns the
 * result and the URL without those parameters (or `undefined` when there was
 * nothing to remove). `ward_return_to` is believed only beside a `ward_error`
 * and only when it passes `isLocalPath`, the rule the server's `returnTo`
 * passed: the address bar is anyone's to write.
 */
function readWardResult(href) {
    let url;
    try {
        url = new URL(href);
    }
    catch {
        return { result: {} };
    }
    const error = url.searchParams.get("ward_error");
    const outcome = url.searchParams.get("ward");
    const returnTo = url.searchParams.get("ward_return_to");
    const result = {};
    if (error !== null && /^[a-z_]{1,64}$/.test(error))
        result.error = { code: error };
    if (outcome === "linked" || outcome === "reauthenticated")
        result.result = outcome;
    if (result.error !== undefined && returnTo !== null && isLocalPath(returnTo)) {
        result.returnTo = returnTo;
    }
    if (error === null && outcome === null && returnTo === null)
        return { result };
    url.searchParams.delete("ward_error");
    url.searchParams.delete("ward");
    url.searchParams.delete("ward_return_to");
    return { result, cleaned: url.href };
}
function browser() {
    const candidate = globalThis;
    return candidate.location !== undefined &&
        typeof candidate.location.assign === "function" &&
        candidate.history !== undefined
        ? candidate
        : undefined;
}
function browserLocation() {
    const page = browser();
    if (page === undefined)
        return undefined;
    return {
        href: page.location.href,
        replace: (url) => page.history.replaceState(page.history.state, "", url),
    };
}
function createAuthClient(options) {
    const basePath = options.basePath.replace(/\/+$/, "");
    const doFetch = options.fetch ?? ((input, init) => fetch(input, init));
    const listeners = new Set();
    const navigate = options.navigate ??
        ((url) => {
            const page = browser();
            if (page === undefined)
                throw new Error("ward-auth: no browser to navigate; pass navigate");
            page.location.assign(url);
        });
    let state = { status: "loading" };
    let loaded = false;
    let inflight;
    const location = options.location ?? browserLocation();
    let wardResult = {};
    if (location !== undefined) {
        const read = readWardResult(location.href);
        wardResult = read.result;
        if (read.cleaned !== undefined)
            location.replace(read.cleaned);
    }
    function setState(next) {
        state = next;
        loaded = true;
        for (const listener of listeners)
            listener();
    }
    function stateFromBody(body) {
        const ward = body.ward ?? NO_WARD;
        if (body.user !== null && body.session !== null) {
            return { status: "signed_in", user: body.user, session: body.session, ward };
        }
        return body.reason === undefined
            ? { status: "signed_out", ward }
            : { status: "signed_out", reason: body.reason, ward };
    }
    function signedOut() {
        const enabled = state.status === "signed_in" || state.status === "signed_out" ? state.ward.enabled : false;
        return { status: "signed_out", ward: { enabled, linked: false } };
    }
    async function request(method, path, body) {
        try {
            return await doFetch(`${basePath}${path}`, {
                method,
                credentials: "same-origin",
                headers: body === undefined
                    ? { accept: "application/json" }
                    : { accept: "application/json", "content-type": "application/json" },
                body: body === undefined ? undefined : JSON.stringify(body),
            });
        }
        catch {
            return { code: "network" };
        }
    }
    async function readObject(response) {
        try {
            const payload = await response.json();
            return typeof payload === "object" && payload !== null ? payload : undefined;
        }
        catch {
            return undefined;
        }
    }
    async function errorFrom(response) {
        const record = (await readObject(response)) ?? {};
        const error = {
            code: typeof record.error === "string" ? record.error : "unknown",
            status: response.status,
        };
        if (typeof record.retryAfterSeconds === "number")
            error.retryAfterSeconds = record.retryAfterSeconds;
        return error;
    }
    /** A success that carries no JSON object, such as a proxy's own page, is an error like any unreadable answer. */
    async function bodyFrom(response) {
        const body = await readObject(response);
        if (body === undefined)
            return { ok: false, error: { code: "unknown", status: response.status } };
        return { ok: true, body: body };
    }
    async function refresh() {
        inflight ??= (async () => {
            try {
                const response = await request("GET", "/session");
                if (!(response instanceof Response)) {
                    setState({ status: "error", error: response });
                }
                else if (!response.ok) {
                    setState({ status: "error", error: await errorFrom(response) });
                }
                else {
                    const read = await bodyFrom(response);
                    setState(read.ok ? stateFromBody(read.body) : { status: "error", error: read.error });
                }
                return state;
            }
            finally {
                inflight = undefined;
            }
        })();
        return inflight;
    }
    async function goToWard(path, body) {
        const response = await request("POST", path, body);
        if (!(response instanceof Response))
            return { ok: false, error: response };
        if (!response.ok) {
            const error = await errorFrom(response);
            if (response.status === 401 && error.code === "unauthorized")
                setState(signedOut());
            return { ok: false, error };
        }
        const read = await bodyFrom(response);
        if (!read.ok)
            return read;
        navigate(read.body.url);
        return { ok: true };
    }
    async function act(path, body) {
        const response = await request("POST", path, body);
        if (!(response instanceof Response))
            return { ok: false, error: response };
        if (!response.ok) {
            const error = await errorFrom(response);
            if (response.status === 401 && error.code === "unauthorized")
                setState(signedOut());
            return { ok: false, error };
        }
        return { ok: true, response };
    }
    async function signIn(path, body) {
        const response = await request("POST", path, body);
        if (!(response instanceof Response))
            return { ok: false, error: response };
        if (!response.ok)
            return { ok: false, error: await errorFrom(response) };
        const read = await bodyFrom(response);
        if (!read.ok)
            return read;
        setState(stateFromBody(read.body));
        return { ok: true };
    }
    return {
        basePath,
        getState: () => state,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        refresh,
        ensureLoaded() {
            if (!loaded && inflight === undefined)
                void refresh();
        },
        login: (username, password) => signIn("/login", { username, password }),
        register: (username, password) => signIn("/register", { username, password }),
        async logout() {
            const response = await request("POST", "/logout");
            if (!(response instanceof Response))
                return { ok: false, error: response };
            if (!response.ok)
                return { ok: false, error: await errorFrom(response) };
            setState(signedOut());
            return { ok: true };
        },
        async changePassword(currentPassword, newPassword) {
            const response = await request("POST", "/password", { currentPassword, newPassword });
            if (!(response instanceof Response))
                return { ok: false, error: response };
            if (!response.ok) {
                const error = await errorFrom(response);
                if (response.status === 401 && error.code === "unauthorized")
                    setState(signedOut());
                return { ok: false, error };
            }
            return { ok: true };
        },
        async renameUser(username) {
            const result = await act("/username", { username });
            if (!result.ok)
                return result;
            const read = await bodyFrom(result.response);
            if (!read.ok)
                return read;
            setState(stateFromBody(read.body));
            return { ok: true };
        },
        startWardSignIn: (startOptions = {}) => goToWard("/ward/start", startOptions.returnTo === undefined ? {} : { returnTo: startOptions.returnTo }),
        startWardLink: (currentPassword) => goToWard("/ward/link", { currentPassword }),
        startWardReauthentication: () => goToWard("/ward/reauthenticate"),
        async unlinkWard(currentPassword) {
            const result = await act("/ward/unlink", { currentPassword });
            if (!result.ok)
                return result;
            const read = await bodyFrom(result.response);
            if (!read.ok)
                return read;
            if (read.body.signedOut)
                setState(signedOut());
            else
                await refresh();
            return { ok: true };
        },
        async setLocalPassword(newPassword, currentPassword) {
            const result = await act("/ward/set-password", currentPassword === undefined ? { newPassword } : { newPassword, currentPassword });
            if (!result.ok)
                return result;
            await refresh();
            return { ok: true };
        },
        async signOutOfWard() {
            const result = await act("/ward/logout");
            if (!result.ok)
                return result;
            const read = await bodyFrom(result.response);
            if (!read.ok)
                return read;
            setState(signedOut());
            if (read.body.url !== null)
                navigate(read.body.url);
            return { ok: true };
        },
        getWardResult: () => wardResult,
        clearWardResult() {
            if (wardResult.error === undefined && wardResult.result === undefined)
                return;
            wardResult = wardResult.returnTo === undefined ? {} : { returnTo: wardResult.returnTo };
            for (const listener of listeners)
                listener();
        },
    };
}
let defaultClient;
/**
 * Point the hooks at the plugin's routes. Call once, at startup, before the
 * first render:
 *
 * ```ts
 * configureAuth({ basePath: "/atrium/api/auth" });
 * ```
 */
function configureAuth(options) {
    defaultClient = createAuthClient(options);
    return defaultClient;
}
/** The configured client. Throws if `configureAuth` has not run. */
function getAuthClient() {
    if (defaultClient === undefined) {
        throw new Error("ward-auth: call configureAuth({ basePath }) before using the hooks");
    }
    return defaultClient;
}

function useClient(options) {
    return options?.client ?? getAuthClient();
}
/** The session, loaded on first use, plus a way to ask again. */
function useSession(options) {
    const client = useClient(options);
    const state = useSyncExternalStore(client.subscribe, client.getState, client.getState);
    useEffect(() => {
        client.ensureLoaded();
    }, [client]);
    const refresh = useCallback(async () => {
        await client.refresh();
    }, [client]);
    return { ...state, refresh };
}
function useAction(run) {
    const [pending, setPending] = useState(false);
    const [error, setError] = useState(null);
    const perform = useCallback(async (...args) => {
        setPending(true);
        setError(null);
        try {
            const result = await run(...args);
            if (!result.ok)
                setError(result.error);
            return result.ok;
        }
        finally {
            setPending(false);
        }
    }, [run]);
    const reset = useCallback(() => setError(null), []);
    return { pending, error, reset, perform };
}
/**
 * `login(username, password)` resolves `true` on success, when the session
 * state is already signed in. On failure `error.code` is `invalid_credentials`,
 * `too_many_attempts` (with `retryAfterSeconds`), `invalid_request` or
 * `network`; the app writes the message.
 */
function useLogin(options) {
    const client = useClient(options);
    const run = useCallback((username, password) => client.login(username, password), [client]);
    const { perform, ...state } = useAction(run);
    return { ...state, login: perform };
}
/** `logout()` ends the session here; the state becomes signed out. */
function useLogout(options) {
    const client = useClient(options);
    const run = useCallback(() => client.logout(), [client]);
    const { perform, ...state } = useAction(run);
    return { ...state, logout: perform };
}
/**
 * `changePassword(current, next)`. On success every *other* session the user
 * holds has ended and `done` is true. Errors: `invalid_credentials` (wrong
 * current password), `password_too_short`, `password_too_long`,
 * `too_many_attempts`, `unauthorized`.
 */
function useChangePassword(options) {
    const client = useClient(options);
    const [done, setDone] = useState(false);
    const run = useCallback(async (currentPassword, newPassword) => {
        setDone(false);
        const result = await client.changePassword(currentPassword, newPassword);
        if (result.ok)
            setDone(true);
        return result;
    }, [client]);
    const { perform, ...state } = useAction(run);
    return { ...state, changePassword: perform, done };
}
/**
 * `renameUser(username)` (0.4.0). On success every `useSession` shows the new
 * name and no session ends. Errors: `invalid_username`, `username_taken`,
 * `too_many_attempts`, `unauthorized`.
 */
function useRenameUser(options) {
    const client = useClient(options);
    const [done, setDone] = useState(false);
    const run = useCallback(async (username) => {
        setDone(false);
        const result = await client.renameUser(username);
        if (result.ok)
            setDone(true);
        return result;
    }, [client]);
    const { perform, ...state } = useAction(run);
    return { ...state, renameUser: perform, done };
}
/**
 * `register(username, password)`, for the app that enables registration.
 * Signs the new user in on success. Errors: `username_taken`,
 * `invalid_username`, `password_too_short`, `password_too_long`,
 * `too_many_attempts`.
 */
function useRegister(options) {
    const client = useClient(options);
    const run = useCallback((username, password) => client.register(username, password), [client]);
    const { perform, ...state } = useAction(run);
    return { ...state, register: perform };
}
/**
 * The Ward result the page was loaded with (`?ward_error=` / `?ward=`), and a
 * way to dismiss it. `returnTo` survives `clear()`.
 */
function useWardResult(options) {
    const client = useClient(options);
    const result = useSyncExternalStore(client.subscribe, client.getWardResult, client.getWardResult);
    const clear = useCallback(() => client.clearWardResult(), [client]);
    return { ...result, clear };
}
/**
 * The login page's "Sign in with Ward" button. `signIn()` (optionally with a
 * `returnTo` path) sends the browser to Ward; it only resolves `false`, with
 * `error` set, when it could not get there — `ward_unavailable`,
 * `ward_misconfigured`, `network`.
 *
 * When Ward sends the person back with a failure, the page loads with
 * `?ward_error=<code>` and `error` starts as that: `access_denied` (no grant,
 * or a disabled account), `cancelled` (they pressed "Back to the app", 1.2.0),
 * `invalid_callback`, `ward_unavailable`, `sign_in_failed`. `reset()`
 * dismisses it. Show the button only when
 * `useSession().ward.enabled`.
 *
 * `returnTo` (0.7.0) is the `returnTo` that failed attempt was started with,
 * or `null`. `signIn({ returnTo })` with it tries again to the same place;
 * `signIn()` without one still goes to `afterSignInPath`. `reset()` keeps it.
 */
function useWardSignIn(options) {
    const client = useClient(options);
    const landed = useWardResult(options);
    const run = useCallback((signInOptions) => client.startWardSignIn(signInOptions), [client]);
    const { perform, error, reset, pending } = useAction(run);
    const { clear } = landed;
    const resetAll = useCallback(() => {
        reset();
        clear();
    }, [reset, clear]);
    return {
        pending,
        error: error ?? landed.error ?? null,
        reset: resetAll,
        signIn: perform,
        returnTo: landed.returnTo ?? null,
    };
}
/**
 * Settings: "Link Ward". `link(currentPassword)`, with the account's local
 * password (1.0.0), sends the browser to Ward. It resolves `false` without
 * leaving the page, `error` set to `invalid_credentials`,
 * `too_many_attempts` (with `retryAfterSeconds`), `already_linked` or
 * `no_local_password`, when the server refuses the start. After Ward the
 * settings page loads with `linked` true, or with `error` set to
 * `already_linked`, `ward_account_in_use`, `access_denied`, `cancelled`,
 * `invalid_callback`, `sign_in_failed` or `unauthorized` (the session that
 * started the link had ended). Show it, with a password field, when
 * `useSession().ward.enabled && !ward.linked`.
 */
function useWardLink(options) {
    const client = useClient(options);
    const landed = useWardResult(options);
    const run = useCallback((currentPassword) => client.startWardLink(currentPassword), [client]);
    const { perform, error, reset, pending } = useAction(run);
    const { clear } = landed;
    const resetAll = useCallback(() => {
        reset();
        clear();
    }, [reset, clear]);
    return {
        pending,
        error: error ?? landed.error ?? null,
        reset: resetAll,
        link: perform,
        linked: landed.result === "linked",
    };
}
/**
 * Settings: "Unlink Ward". `unlink(currentPassword)`, with the account's
 * local password (1.0.0). Refused with `no_local_password` while the user
 * has none (offer `useSetLocalPassword` first), `not_linked` when there is
 * nothing to unlink, `invalid_credentials` for a wrong password and
 * `too_many_attempts` (with `retryAfterSeconds`). If the current session
 * began with Ward it ends too, and the session state becomes signed out.
 */
function useWardUnlink(options) {
    const client = useClient(options);
    const [done, setDone] = useState(false);
    const run = useCallback(async (currentPassword) => {
        setDone(false);
        const result = await client.unlinkWard(currentPassword);
        if (result.ok)
            setDone(true);
        return result;
    }, [client]);
    const { perform, ...state } = useAction(run);
    return { ...state, unlink: perform, done };
}
/**
 * Settings: "Set a local password", so a user created from Ward can still
 * get in while Ward is down. For a user who has a password,
 * `setPassword(next, current)` (a password change). For one who has none,
 * `setPassword(next)` works only within ten minutes of `reauthenticate()`,
 * which sends the person through Ward (asking for their Ward password) and
 * back to settings with `reauthenticated` true. A Ward sign-in does not
 * count, however recent, so offer `reauthenticate()` first, or on
 * `reauthentication_required`. A failed reauthentication lands on settings
 * with `?ward_error=` (`invalid_callback`, `ward_account_mismatch`,
 * `access_denied`, `cancelled`, `sign_in_failed`), which `useWardResult` reads; this
 * hook's `error` does not. Other errors: `invalid_credentials`,
 * `password_too_short`, `password_too_long`, `too_many_attempts`.
 */
function useSetLocalPassword(options) {
    const client = useClient(options);
    const landed = useWardResult(options);
    const [done, setDone] = useState(false);
    const run = useCallback(async (newPassword, currentPassword) => {
        setDone(false);
        const result = await client.setLocalPassword(newPassword, currentPassword);
        if (result.ok)
            setDone(true);
        return result;
    }, [client]);
    const { perform, ...state } = useAction(run);
    const reauthenticateRun = useCallback(() => client.startWardReauthentication(), [client]);
    const reauth = useAction(reauthenticateRun);
    return {
        ...state,
        pending: state.pending || reauth.pending,
        error: state.error ?? reauth.error,
        setPassword: perform,
        reauthenticate: reauth.perform,
        reauthenticated: landed.result === "reauthenticated",
        done,
    };
}
/**
 * "Sign out of Ward too": ends the session here, then sends the browser to
 * Ward, which ends the Ward session this one began with and comes back to
 * the app's registered sign-out page. For a session that did not begin with
 * Ward it is a plain sign-out. Error: `ward_unavailable` (nothing was ended;
 * offer the ordinary `useLogout`).
 */
function useWardSignOut(options) {
    const client = useClient(options);
    const run = useCallback(() => client.signOutOfWard(), [client]);
    const { perform, ...state } = useAction(run);
    return { ...state, signOut: perform };
}

/**
 * The shared sign-in words for the app called `appName` (1.3.0). A code a
 * function does not list gets that function's own fallback, so a code a
 * later version adds still reads as something.
 */
function authMessages(appName) {
    const unreachable = `${appName} can't be reached. Check your connection and try again.`;
    function waitText(seconds) {
        if (seconds < 90) {
            const whole = Math.max(1, Math.ceil(seconds));
            return `${whole} ${whole === 1 ? "second" : "seconds"}`;
        }
        return `${Math.ceil(seconds / 60)} minutes`;
    }
    function tooManyTries(error) {
        return error.retryAfterSeconds === undefined
            ? "Too many tries. Wait a few minutes, then try again."
            : `Too many tries. Wait ${waitText(error.retryAfterSeconds)}, then try again.`;
    }
    function loginMessage(error) {
        switch (error.code) {
            case "invalid_credentials":
                return "Wrong username or password.";
            case "too_many_attempts":
                return tooManyTries(error);
            case "cross_site":
                return `Open ${appName} from its own address to sign in.`;
            case "network":
                return unreachable;
            default:
                return "Couldn't sign in. Try again.";
        }
    }
    function wardSignInMessage(error) {
        switch (error.code) {
            case "access_denied":
                return `Ward didn't let you in to ${appName}. Sign in with your password, or ask the owner to allow ${appName} for your account in Ward.`;
            case "cancelled":
                return "Sign-in cancelled.";
            case "ward_unavailable":
                return "Ward isn't answering. Sign in with your password instead.";
            case "ward_misconfigured":
                return "Sign in with Ward isn't set up right on this server. Sign in with your password.";
            case "invalid_callback":
                return "That Ward sign-in expired. Try again.";
            case "network":
                return unreachable;
            default:
                return "Couldn't sign in with Ward. Try again, or sign in with your password.";
        }
    }
    function sessionReasonMessage(reason) {
        switch (reason) {
            case "ward_unavailable":
                return "Ward is unreachable right now, so your Ward sign-in has paused. Sign in with your password.";
            case "ward_session_ended":
                return "Your Ward session ended. Sign in again.";
            case "ward_misconfigured":
                return "Sign in with Ward isn't set up right on this server. Sign in with your password.";
            default:
                return null;
        }
    }
    function accountMessage(error) {
        switch (error.code) {
            case "invalid_credentials":
                return "That isn't your current password.";
            case "username_taken":
                return "That username is taken, or looks too much like one that is. Pick another.";
            case "invalid_username":
                return "Use 1 to 256 characters for a username.";
            case "invalid_request":
                return "Enter your current password.";
            case "password_too_short":
                return "Use at least 8 characters.";
            case "password_too_long":
                return "That password is too long. Use at most 1,024 characters.";
            case "too_many_attempts":
                return tooManyTries(error);
            case "already_linked":
                return "A Ward account is already linked.";
            case "ward_account_in_use":
                return `That Ward account is linked to another ${appName} user.`;
            case "ward_account_mismatch":
                return "That was a different Ward account. Use the one you linked.";
            case "access_denied":
                return `Ward didn't let you in to ${appName}. Allow ${appName} for your account in Ward, then try again.`;
            case "cancelled":
                return "Sign-in cancelled.";
            case "invalid_callback":
                return "That Ward sign-in expired. Try again.";
            case "ward_unavailable":
                return "Ward isn't answering right now. Try again later.";
            case "ward_misconfigured":
                return "Ward isn't set up right on this server. Check the WARD_OIDC settings.";
            case "no_local_password":
                return `Set your ${appName} password first (Change password), so you can still sign in without Ward.`;
            case "not_linked":
                return "No Ward account is linked.";
            case "reauthentication_required":
                return "Confirm it's you with Ward first, then set the password.";
            case "unauthorized":
                return "Your session ended. Sign in again.";
            case "network":
                return unreachable;
            default:
                return "That didn't work. Try again.";
        }
    }
    return { waitText, loginMessage, wardSignInMessage, sessionReasonMessage, accountMessage };
}

/**
 * The library is typed without the DOM, where React's `HTMLInputElement` is
 * an empty interface; in an app it is the browser's input, which has `focus()`.
 */
function focus(ref) {
    ref.current?.focus();
}
/** The sign-in form's state and its submit (1.3.0). See `SignInForm`. */
function useSignInForm({ pending, login, onSignedIn }) {
    const [username, setUsernameState] = useState("");
    const [password, setPasswordState] = useState("");
    const [missing, setMissing] = useState(null);
    const usernameRef = useRef(null);
    const passwordRef = useRef(null);
    const setUsername = useCallback((value) => {
        setUsernameState(value);
        setMissing((current) => (current === "username" ? null : current));
    }, []);
    const setPassword = useCallback((value) => {
        setPasswordState(value);
        setMissing((current) => (current === "password" ? null : current));
    }, []);
    const submit = (event) => {
        event.preventDefault();
        if (pending)
            return;
        const name = username.trim();
        const empty = name === "" ? "username" : password === "" ? "password" : null;
        setMissing(empty);
        if (empty !== null) {
            focus(empty === "username" ? usernameRef : passwordRef);
            return;
        }
        if (login === undefined)
            return;
        void login(name, password).then((signedIn) => {
            if (signedIn) {
                onSignedIn?.();
                return;
            }
            setPasswordState("");
            focus(passwordRef);
        });
    };
    return { username, password, setUsername, setPassword, missing, usernameRef, passwordRef, submit };
}

export { authMessages, configureAuth, createAuthClient, getAuthClient, useChangePassword, useLogin, useLogout, useRegister, useRenameUser, useSession, useSetLocalPassword, useSignInForm, useWardLink, useWardResult, useWardSignIn, useWardSignOut, useWardUnlink };
