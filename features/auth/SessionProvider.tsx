"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  bindLearnerRequest,
  getCurrentSession,
  RequestError,
  type Account,
  type LearnerRequest,
} from "./api";
import { getBookmarks, type Bookmark } from "@/features/my-learning/api";

type Status =
  | "checking"
  | "disabled"
  | "anonymous"
  | "signed-in"
  | "expired"
  | "unavailable";
interface Session {
  publicMode?: boolean;
  status: Status;
  account: Account | null;
  privateRequest: LearnerRequest | null;
  bookmarks: Bookmark[];
  bookmarksAvailable: boolean;
  reloadBookmarks: (activity?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
}
const fallback: Session = {
  status: "disabled",
  account: null,
  privateRequest: null,
  bookmarks: [],
  bookmarksAvailable: false,
  reloadBookmarks: () => Promise.reject(new RequestError(401)),
  signOut: () => Promise.reject(new RequestError(401)),
};
const Context = createContext<Session>(fallback);

type UnboundStatus = Exclude<Status, "signed-in">;
type Binding =
  | { status: UnboundStatus; publicMode?: boolean }
  | {
      status: "signed-in";
      account: Account;
      privateRequest: LearnerRequest;
      signOut: () => Promise<void>;
    };

function maskPrivateContent(pending: boolean) {
  document.documentElement.toggleAttribute("data-session-pending", pending);
}

function watchSession(
  current: Awaited<ReturnType<typeof getCurrentSession>>,
  signal: AbortSignal,
  clear: (status: UnboundStatus) => void,
) {
  // Page lifecycle events can freeze the DOM before a React update is painted.
  let generation = 0;
  function suspend() {
    generation++;
    maskPrivateContent(true);
  }
  const stale = (pending: number) => signal.aborted || generation !== pending;
  async function recheck() {
    if (signal.aborted || document.hidden) return;
    const pending = ++generation;
    const timer = window.setTimeout(() => {
      if (!stale(pending)) clear("unavailable");
    }, 8000);
    try {
      const next = await getCurrentSession(signal);
      if (stale(pending)) return;
      if (
        next.sessionContext !== current.sessionContext ||
        next.account.id !== current.account.id
      ) {
        clear("expired");
      } else maskPrivateContent(false);
    } catch (error) {
      if (stale(pending)) return;
      clear(
        error instanceof RequestError && error.status === 401
          ? "expired"
          : "unavailable",
      );
    } finally {
      window.clearTimeout(timer);
    }
  }
  watchPage(signal, suspend, () => {
    void recheck();
  });
}

function watchPage(
  signal: AbortSignal,
  suspend: () => void,
  recheck: () => void,
) {
  let frozen = false;
  function verify() {
    if (!frozen) recheck();
  }
  if (document.hidden) suspend();
  window.addEventListener(
    "pagehide",
    () => {
      frozen = true;
      suspend();
    },
    { signal },
  );
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) suspend();
      else verify();
    },
    { signal },
  );
  if (typeof BroadcastChannel === "function") {
    const changes = new BroadcastChannel("hub-session");
    changes.onmessage = () => {
      suspend();
      verify();
    };
    signal.addEventListener(
      "abort",
      () => {
        changes.close();
      },
      { once: true },
    );
  }
  window.addEventListener("focus", verify, { signal });
  window.addEventListener(
    "pageshow",
    (event) => {
      if (event.persisted || frozen) {
        frozen = false;
        suspend();
        verify();
      }
    },
    { signal },
  );
}

async function accountConfig(signal: AbortSignal) {
  try {
    const config = await fetch("/api/account-config", {
      cache: "no-store",
      credentials: "same-origin",
      signal,
    });
    if (!config.ok) return null;
    const data: unknown = await config.json();
    if (
      data &&
      typeof data === "object" &&
      "enabled" in data &&
      typeof data.enabled === "boolean"
    )
      return data.enabled;
  } catch {
    return null;
  }
  return null;
}
function announceSignOut() {
  if (typeof BroadcastChannel !== "function") return;
  const changes = new BroadcastChannel("hub-session");
  changes.postMessage("recheck");
  changes.close();
}
function useBinding(clearBookmarks: () => void) {
  const [binding, setBinding] = useState<Binding>({ status: "checking" });
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    function clear(status: UnboundStatus, publicMode = false) {
      if (signal.aborted) return;
      controller.abort();
      clearBookmarks();
      setBinding({ status, publicMode });
    }
    async function init() {
      try {
        const enabled = await accountConfig(signal);
        signal.throwIfAborted();
        if (enabled !== true) {
          clear("disabled", enabled === false);
          return;
        }
        const current = await getCurrentSession(signal);
        signal.throwIfAborted();
        const privateRequest = bindLearnerRequest(
          current.sessionContext,
          signal,
          () => {
            clear("expired");
          },
        );
        const signOut = async () => {
          await privateRequest("/auth/logout", { method: "POST" });
          clear("anonymous");
          announceSignOut();
        };
        watchSession(current, signal, clear);
        setBinding({
          status: "signed-in",
          account: current.account,
          privateRequest,
          signOut,
        });
      } catch (error) {
        clear(
          error instanceof RequestError && error.status === 401
            ? "anonymous"
            : "unavailable",
        );
      }
    }
    void init();
    return () => {
      controller.abort();
      maskPrivateContent(false);
    };
  }, [clearBookmarks]);
  // Reveal the guest view only after React has removed the previous learner's DOM.
  useEffect(() => {
    if (binding.status !== "signed-in") maskPrivateContent(false);
  }, [binding.status]);
  return binding;
}

export function SessionProvider({
  children,
}: Readonly<{ children: ReactNode }>) {
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [bookmarksAvailable, setBookmarksAvailable] = useState(false);
  const generation = useRef(0);
  const clearBookmarks = useCallback(() => {
    generation.current++;
    setBookmarks([]);
    setBookmarksAvailable(false);
  }, []);
  const binding = useBinding(clearBookmarks);
  const privateRequest =
    binding.status === "signed-in" ? binding.privateRequest : null;
  const reloadBookmarks = useCallback(
    async (activity = false) => {
      if (!privateRequest) throw new RequestError(401);
      const started = ++generation.current;
      try {
        const result = await getBookmarks(privateRequest, activity);
        if (generation.current === started) {
          setBookmarks(result);
          setBookmarksAvailable(true);
        }
      } catch (error) {
        if (generation.current === started) setBookmarksAvailable(false);
        throw error;
      }
    },
    [privateRequest],
  );

  const value = useMemo(
    () => ({
      ...fallback,
      status: binding.status,
      publicMode: binding.status === "disabled" && binding.publicMode === true,
      ...(binding.status === "signed-in"
        ? { ...binding, bookmarks, bookmarksAvailable, reloadBookmarks }
        : {}),
    }),
    [binding, bookmarks, bookmarksAvailable, reloadBookmarks],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useSession() {
  return useContext(Context);
}
