import { useTypedSelector } from "@/app/hook";
import { Navigate, Outlet } from "react-router-dom";
import { AUTH_ROUTES } from "./common/routePath";
import Seo from "@/components/seo/Seo";

const ProtectedRoute = () => {
  const { accessToken, user } = useTypedSelector((state) => state.auth);

  if (accessToken && user) {
    return (
      <>
        <Seo
          title="MyFinance | Private Account"
          description="Private MyFinance account area."
          canonical={null}
          robots="noindex, nofollow"
          ogTitle="MyFinance | Private Account"
          ogDescription="Private MyFinance account area."
          ogUrl={`${window.location.origin}${window.location.pathname}`}
          twitterTitle="MyFinance | Private Account"
          twitterDescription="Private MyFinance account area."
          twitterUrl={`${window.location.origin}${window.location.pathname}`}
        />
        <Outlet />
      </>
    );
  }

  return (
    <>
      <Seo
        title="MyFinance | Private Account"
        description="Private MyFinance account area."
        canonical={null}
        robots="noindex, nofollow"
      />
      <Navigate to={AUTH_ROUTES.SIGN_IN} replace />
    </>
  );
};

export default ProtectedRoute;