import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAppDispatch, useTypedSelector } from "@/app/hook";
import { logout, setCredentials } from "@/features/auth/authSlice";
import { AUTH_ROUTES } from "@/routes/common/routePath";
import { useRefreshMutation } from "@/features/auth/authAPI";

const useAuthExpiration = () => {
  const { accessToken, expiresAt, user } = useTypedSelector(
    (state) => state.auth
  );
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const [refresh] = useRefreshMutation();

  useEffect(() => {
    if (!accessToken || !user) {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;

    const tokenExpiresAt =
      typeof expiresAt === "number" && Number.isFinite(expiresAt)
        ? expiresAt
        : Number.POSITIVE_INFINITY;
    const scheduleRefresh = () => {
      if (timer !== undefined) clearTimeout(timer);
      const refreshAt = tokenExpiresAt - 60 * 1000;
      const timeRemaining = refreshAt - Date.now();

      if (timeRemaining <= 0) {
        void refresh(undefined).unwrap()
          .then((data) => dispatch(setCredentials(data)))
          .catch(() => {
            dispatch(logout());
            navigate(AUTH_ROUTES.SIGN_IN, { replace: true });
          });
        return;
      }

      timer = setTimeout(scheduleRefresh, timeRemaining);
    };
    scheduleRefresh();

    return () => {
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [accessToken, dispatch, expiresAt, navigate, refresh, user]);
};

export default useAuthExpiration;
