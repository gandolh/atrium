import { useNavigate } from "@tanstack/react-router";

import { useLogout, useSession } from "../../vendor/ward/ward-auth-react.js";
import { BUTTON } from "./button-styles";
import { PersonIcon } from "./ui/icons";
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuPopup, MenuTrigger } from "./ui/Menu";

const ITEM =
  "block w-full cursor-default px-3 py-2 text-left font-ui text-ui text-ink-variant outline-none data-highlighted:bg-paper-low data-highlighted:text-ink";

export function UserMenu() {
  const session = useSession();
  const navigate = useNavigate();
  const { logout } = useLogout();

  if (session.status !== "signed_in") return null;
  const username = session.user.username;

  return (
    <Menu modal={false}>
      <MenuTrigger aria-label={`Account menu for ${username}`} className={`${BUTTON} max-w-56 shrink-0`}>
        <PersonIcon />
        <span className="truncate max-[820px]:hidden">{username}</span>
      </MenuTrigger>
      <MenuPopup
        align="end"
        aria-label="Account"
        className="w-56 overflow-hidden rounded-card border border-line bg-paper-raised shadow-float"
      >
        <MenuGroup>
          <MenuGroupLabel className="border-b border-line px-3 py-2 font-ui text-micro font-semibold text-ink-variant">
            Signed in as <span className="wrap-anywhere text-ink">{username}</span>
          </MenuGroupLabel>
        </MenuGroup>
        <MenuItem onClick={() => void navigate({ to: "/settings" })} className={ITEM}>
          Settings
        </MenuItem>
        <MenuItem onClick={() => void logout()} className={ITEM}>
          Sign out
        </MenuItem>
      </MenuPopup>
    </Menu>
  );
}
