import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { clearAdminToken } from "../../lib/adminAuth";

/** On 401/403: drop the session and bounce to login. Returns true if handled. */
export function useAuthGuard() {
  const navigate = useNavigate();
  return useCallback(
    (err) => {
      if (err && (err.status === 401 || err.status === 403)) {
        clearAdminToken();
        navigate("/admin/login");
        return true;
      }
      return false;
    },
    [navigate]
  );
}
