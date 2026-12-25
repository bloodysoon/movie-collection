import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AuthProvider, useAuth } from "@/contexts/auth-context";
import { NotificationsProvider } from "@/contexts/notifications-context";
import { Ambient } from "~/components/Ambient";
import { Editor } from "~/components/Editor";
import { Confirm, MovieMenu, RecommendSheet, ShareSheet, Toasts } from "~/components/overlays";
import { Scroller } from "~/components/Scroller";
import { Sidebar } from "~/components/Sidebar";
import { Spotlight } from "~/components/Spotlight";
import { Titlebar } from "~/components/Titlebar";
import { Home } from "~/pages/Home";
import { Library } from "~/pages/Library";
import { Login } from "~/pages/Login";
import { MovieLayer } from "~/pages/Movie";
import { Activity, Friends, Profile, Recommendations } from "~/pages/Social";
import { LibraryProvider } from "~/state/library";
import { back, forward, recall, remember, useNavigation, type Entry } from "~/state/nav";
import { SocialProvider } from "~/state/social";
import { confirmation, editor, openSpotlight, recommend, share, spotlight } from "~/state/ui";

export function App() {
  return <AuthProvider><Gate /></AuthProvider>;
}

function Gate() {
  const { user, loading } = useAuth();
  if (loading) return <div className="titlebar" />;
  if (!user) return <Login />;
  return (
    <NotificationsProvider key={user.id}>
      <LibraryProvider userId={user.id}>
        <SocialProvider userId={user.id}>
          <Shell />
        </SocialProvider>
      </LibraryProvider>
    </NotificationsProvider>
  );
}

const dialogOpen = () =>
  spotlight.get().open || editor.get().open || share.get() || recommend.get() !== null || confirmation.get() !== null;

function Shell() {
  const { screen, movie } = useNavigation();
  // True once an open film fully hides the screen below it.
  const [covered, setCovered] = useState(false);
  const cover = useCallback((next: boolean) => setCovered(next), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (event.ctrlKey && !event.altKey && (key === "k" || key === "n") && !dialogOpen()) { event.preventDefault(); openSpotlight(); }
      if (event.altKey && key === "arrowleft") { event.preventDefault(); back(); }
      if (event.altKey && key === "arrowright") { event.preventDefault(); forward(); }
      if (key === "escape" && !event.defaultPrevented && !dialogOpen() && !document.querySelector(".popup-layer[data-open]")) {
        const field = document.activeElement;
        if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) field.blur();
        else if (document.querySelector(".movie:not([data-closing])")) back();
      }
    };
    window.addEventListener("keydown", onKey);
    const off = window.desktop?.onNavigate((direction) => (direction === "back" ? back() : forward()));
    return () => { window.removeEventListener("keydown", onKey); off?.(); };
  }, []);

  return (
    <>
      <Ambient />
      <Screen key={screen.key} entry={screen} covered={covered && movie !== null} inactive={movie !== null} />
      <MovieLayer onCover={cover} />
      <Sidebar />
      <Titlebar />
      <Spotlight />
      <Editor />
      <ShareSheet />
      <RecommendSheet />
      <MovieMenu />
      <Confirm />
      <Toasts />
    </>
  );
}

function Screen({ entry, covered, inactive }: { entry: Entry; covered: boolean; inactive: boolean }) {
  const scroller = useRef<HTMLDivElement>(null);
  const { key, route } = entry;

  useLayoutEffect(() => { scroller.current!.scrollTop = recall<number>(key, "scroll") ?? 0; }, [key]);

  return (
    <Scroller className="screen" viewport={scroller} covered={covered} inert={inactive}
      onScroll={(event) => remember(key, "scroll", event.currentTarget.scrollTop)}>
      {route.page === "home" && <Home entryKey={key} covered={inactive} />}
      {route.page === "library" && <Library entryKey={key} filter={route.filter} search={route.search} genre={route.genre} />}
      {route.page === "friends" && <Friends entryKey={key} tab={route.tab} />}
      {route.page === "activity" && <Activity />}
      {route.page === "recommendations" && <Recommendations entryKey={key} />}
      {route.page === "profile" && <Profile nickname={route.nickname} />}
    </Scroller>
  );
}
