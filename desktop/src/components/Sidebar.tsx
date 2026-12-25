import { useEffect, useState, type ReactNode } from "react";
import { Menu } from "@base-ui/react/menu";
import {
  BookmarkSimple, CaretUpDown, CheckCircle, Export, FilmStrip, Heart, House, MagnifyingGlass, PaperPlaneTilt,
  Pulse, SignOut, ThumbsDown, ThumbsUp, UserCircle, Users,
} from "@phosphor-icons/react";
import { useAuth } from "@/contexts/auth-context";
import { Avatar, Segmented } from "~/components/controls";
import { cx } from "~/lib/util";
import { clearLibraryCache, useLibrary } from "~/state/library";
import { go, resetNavigation, useNavigation, type Route } from "~/state/nav";
import { useSocial } from "~/state/social";
import { openSpotlight, share, toast } from "~/state/ui";

function NavItem({ route, active, icon, children, count, attention }: {
  route: Route; active: boolean; icon: (props: { weight: "fill" | "regular" }) => ReactNode;
  children: ReactNode; count?: number; attention?: boolean;
}) {
  return (
    <button type="button" className={cx("nav-item", active && "is-active")} aria-current={active ? "page" : undefined} onClick={() => go(route)}>
      {icon({ weight: active ? "fill" : "regular" })}
      <span>{children}</span>
      {!!count && <span className={cx("nav-count", attention && "is-attention")}>{count}</span>}
    </button>
  );
}

export function Sidebar() {
  const { user, signOut } = useAuth();
  const { movies } = useLibrary();
  const { profile, received, recommendations, userId } = useSocial();
  const { screen } = useNavigation();
  const [theme, setTheme] = useState<ThemeSource>("system");
  const route = screen.route;

  useEffect(() => { void window.desktop?.getTheme().then(setTheme); }, []);

  const library = (filter: Extract<Route, { page: "library" }>["filter"]) => ({
    route: { page: "library", filter } as Route,
    active: route.page === "library" && route.filter === filter,
  });
  const total = (test: (movie: (typeof movies)[number]) => boolean) => movies.filter(test).length;
  const unread = recommendations.filter((r) => r.to_user_id === userId && !r.is_read).length;

  const leave = async () => {
    try {
      await signOut();
      clearLibraryCache(userId);
      resetNavigation();
    } catch (error) {
      console.error("Sign out failed:", error);
      toast("Couldn’t sign out. Try again.", "error");
    }
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-drag" />
      <button type="button" className="sidebar-search" onClick={() => openSpotlight()}>
        <MagnifyingGlass weight="bold" /><span>Search or add</span><kbd>Ctrl K</kbd>
      </button>
      <nav aria-label="Main">
        <NavItem route={{ page: "home" }} active={route.page === "home"} icon={(p) => <House {...p} />}>Home</NavItem>

        <h2>Collection</h2>
        <NavItem {...library("all")} icon={(p) => <FilmStrip {...p} />} count={movies.length}>All Movies</NavItem>
        <NavItem {...library("watchlist")} icon={(p) => <BookmarkSimple {...p} />} count={total((m) => m.status === "watchlist")}>Watchlist</NavItem>
        <NavItem {...library("watched")} icon={(p) => <CheckCircle {...p} />} count={total((m) => m.status === "watched")}>Watched</NavItem>
        <NavItem {...library("favorites")} icon={(p) => <Heart {...p} />} count={total((m) => m.is_favorite)}>Favorites</NavItem>
        <NavItem {...library("liked")} icon={(p) => <ThumbsUp {...p} />} count={total((m) => m.liked === true)}>Liked</NavItem>
        <NavItem {...library("disliked")} icon={(p) => <ThumbsDown {...p} />} count={total((m) => m.liked === false)}>Disliked</NavItem>

        <h2>Friends</h2>
        <NavItem route={{ page: "friends" }} active={route.page === "friends" || route.page === "profile"} icon={(p) => <Users {...p} />} count={received.length} attention>People</NavItem>
        <NavItem route={{ page: "activity" }} active={route.page === "activity"} icon={(p) => <Pulse {...p} />}>Activity</NavItem>
        <NavItem route={{ page: "recommendations" }} active={route.page === "recommendations"} icon={(p) => <PaperPlaneTilt {...p} />} count={unread} attention>Recommendations</NavItem>
      </nav>

      <Menu.Root>
        <Menu.Trigger className="account">
          <Avatar name={profile?.nickname ?? user?.email} size={30} />
          <span className="account-name">{profile?.nickname ?? user?.email}</span>
          <CaretUpDown weight="bold" />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner className="popup-layer" side="top" align="start" sideOffset={8}>
            <Menu.Popup className="menu menu-account">
              <p className="menu-caption">{user?.email}</p>
              <Menu.Item className="menu-item" onClick={() => go({ page: "friends" })}><UserCircle />Your Profile</Menu.Item>
              <Menu.Item className="menu-item" onClick={() => share.set(true)}><Export />Share Collection…</Menu.Item>
              <Menu.Separator className="menu-separator" />
              <div className="menu-theme">
                <Segmented
                  label="Appearance"
                  value={theme}
                  options={[{ value: "system", label: "Auto" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]}
                  onChange={(next) => { setTheme(next); window.desktop?.setTheme(next); }}
                />
              </div>
              <Menu.Separator className="menu-separator" />
              <Menu.Item className="menu-item" onClick={() => void leave()}><SignOut />Sign Out</Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </aside>
  );
}
