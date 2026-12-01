import type { CSSProperties } from "react";
import { Outlet } from "@tanstack/react-router";

import { AuthGate } from "../auth/AuthGate";
import { PlaybackHost } from "../player/PlaybackHost";
import { DOCK_HEIGHT_PX } from "../player/PlayerDock";
import { AppShell } from "../components/AppShell";
import { useShellChrome } from "../components/shell-context";
import { ToastHost } from "../components/ui/Toast";
import { UpdateToast } from "../pwa/UpdateToast";
import { usePlaybackStore } from "../store/playback-store";

export function RootLayout() {
  const dockVisible = usePlaybackStore((s) => s.item !== null);
  const chrome = useShellChrome();
  const shellStyle = {
    "--dock-height": dockVisible ? `${DOCK_HEIGHT_PX}px` : "0px",
    paddingBottom: "var(--dock-height)",
  } as CSSProperties;

  return (
    <ToastHost>
      <div className="min-h-screen bg-reader-bg text-reader-fg" style={shellStyle} data-shell={chrome}>
        <AuthGate>
          <AppShell>
            <Outlet />
          </AppShell>
          <PlaybackHost />
        </AuthGate>
        <UpdateToast />
      </div>
    </ToastHost>
  );
}
