import { useRef, useState } from "react";
import { GoogleLogin } from "@react-oauth/google";
import axios from "axios";
import { useDispatch } from "react-redux";
import { setCredentials } from "../../../features/auth/authSlice";
import { toast } from "sonner";
import { Loader } from "lucide-react";

interface GoogleAuthButtonProps {
  /** Callback fired after successful login */
  onSuccess?: (data: any) => void;
}

export const GoogleAuthButton = ({ onSuccess }: GoogleAuthButtonProps) => {
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  const submittedRef = useRef(false);

  const handleClick = () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
  };

  const handleSuccess = async (credentialResponse: any) => {
    if (submittedRef.current) return;
    submittedRef.current = true;

    setLoading(true);

    try {
      const id_token = credentialResponse?.credential;
      if (!id_token) {
        toast.error("No ID token received from Google");
        loadingRef.current = false;
        submittedRef.current = false;
        setLoading(false);
        return;
      }

      const res = await axios.post(
        `${import.meta.env.VITE_API_URL}/auth/google`,
        { id_token },
        { withCredentials: true }
      );

      const data = res.data;

      dispatch(
        setCredentials({
          accessToken: data.token,
          expiresAt: data.expiresAt,
          user: {
            id: data.user._id,
            name: data.user.name,
            email: data.user.email,
            profilePicture: data.user.profilePicture,
          },
          reportSetting: null,
        })
      );

      toast.success("Google login successful!");
      onSuccess?.(data);
    } catch (error: any) {
      console.error("Google login error:", error);
      toast.error(error.response?.data?.message || "Failed to sign in with Google");
    } finally {
      loadingRef.current = false;
      submittedRef.current = false;
      setLoading(false);
    }
  };

  const handleError = () => {
    loadingRef.current = false;
    submittedRef.current = false;
    setLoading(false);
    toast.error("Google login failed");
  };

  return (
    <div className="relative w-full flex justify-center">
      <GoogleLogin
        onSuccess={handleSuccess}
        onError={handleError}
        click_listener={handleClick}
        useOneTap={false}
        text="continue_with"
        shape="rectangular"
        size="large"
        theme="outline"
        width="100%"
      />
      {loading && (
        <div
          className="absolute inset-0 z-10 flex min-h-10 items-center justify-center gap-2 rounded-md bg-background text-sm text-muted-foreground"
          role="status"
          aria-live="polite"
        >
          <Loader className="h-4 w-4 animate-spin" />
          Connecting to Google...
        </div>
      )}
    </div>
  );
};
