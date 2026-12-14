import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAppDispatch, useTypedSelector } from "@/app/hook";
import { logout } from "@/features/auth/authSlice";
import { AUTH_ROUTES } from "@/routes/common/routePath";

const INACTIVITY_TIMEOUT = 30 * 60 * 1000;
const LAST_ACTIVITY_KEY = "finance-ai:last-activity";

const useAuthExpiration = () => {
  const { accessToken, expiresAt, user } = useTypedSelector(
    (state) => state.auth
  );
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    if (!accessToken || !user) {
      sessionStorage.removeItem(LAST_ACTIVITY_KEY);
      return;
    }

    const now = Date.now();
    const storedActivity = Number(sessionStorage.getItem(LAST_ACTIVITY_KEY));
    let lastActivityAt =
      Number.isFinite(storedActivity) && storedActivity > 0 && storedActivity <= now
        ? storedActivity
        : now;
    let lastPersistedActivityAt = lastActivityAt;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let hasLoggedOut = false;

    const tokenExpiresAt =
      typeof expiresAt === "number" && Number.isFinite(expiresAt)
        ? expiresAt
        : Number.POSITIVE_INFINITY;
    const getDeadline = () =>
      Math.min(lastActivityAt + INACTIVITY_TIMEOUT, tokenExpiresAt);

    const handleLogout = () => {
      if (hasLoggedOut) return;
      hasLoggedOut = true;
      sessionStorage.removeItem(LAST_ACTIVITY_KEY);
      dispatch(logout());
      navigate(AUTH_ROUTES.SIGN_IN, { replace: true });
    };

    const scheduleLogout = () => {
      if (timer !== undefined) clearTimeout(timer);
      const timeRemaining = getDeadline() - Date.now();

      if (timeRemaining <= 0) {
        handleLogout();
        return;
      }

      timer = setTimeout(scheduleLogout, timeRemaining);
    };

    const persistActivity = (force = false) => {
      if (force || lastActivityAt - lastPersistedActivityAt >= 1000) {
        sessionStorage.setItem(LAST_ACTIVITY_KEY, String(lastActivityAt));
        lastPersistedActivityAt = lastActivityAt;
      }
    };

    const handleActivity = () => {
      if (document.hidden) return;
      if (Date.now() >= getDeadline()) {
        handleLogout();
        return;
      }

      lastActivityAt = Date.now();
      persistActivity();
      scheduleLogout();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        persistActivity(true);
        return;
      }

      scheduleLogout();
    };
    const handlePageHide = () => persistActivity(true);

    const activityEvents = [
      "mousemove",
      "click",
      "keydown",
      "scroll",
      "touchstart",
      "touchmove",
    ] as const;

    sessionStorage.setItem(LAST_ACTIVITY_KEY, String(lastActivityAt));

    if (getDeadline() <= Date.now()) {
      handleLogout();
      return;
    }

    activityEvents.forEach((eventName) => {
      document.addEventListener(eventName, handleActivity, {
        capture: true,
        passive: true,
      });
    });
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    scheduleLogout();

    return () => {
      if (timer !== undefined) clearTimeout(timer);
      activityEvents.forEach((eventName) => {
        document.removeEventListener(eventName, handleActivity, true);
      });
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [accessToken, dispatch, expiresAt, navigate, user]);
};

export default useAuthExpiration;
