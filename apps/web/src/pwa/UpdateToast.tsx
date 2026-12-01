import { useEffect, useRef } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

import { dismiss, notify } from "../components/ui/Toast";

export function UpdateToast() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  const toastId = useRef<string | null>(null);
  useEffect(() => {
    if (needRefresh && toastId.current === null) {
      toastId.current = notify({
        title: "A new version is available.",
        timeout: 0,
        action: { label: "Reload", onClick: () => void updateServiceWorker(true) },
        onClose: () => {
          toastId.current = null;
          setNeedRefresh(false);
        },
      });
    } else if (!needRefresh && toastId.current !== null) {
      const id = toastId.current;
      toastId.current = null;
      dismiss(id);
    }
  }, [needRefresh, setNeedRefresh, updateServiceWorker]);

  return null;
}
