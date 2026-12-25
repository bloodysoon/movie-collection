import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LogSheet, ViewingSheet } from "@/timeline";
import { AuthProvider } from "@/contexts/auth-context";
import { Ambient } from "~/components/Ambient";
import { Editor } from "~/components/Editor";
import { Gate } from "~/components/Gate";
import { Confirm, MovieMenu, RecommendSheet, ShareSheet, Toasts } from "~/components/overlays";
import { Scroller } from "~/components/Scroller";
import { Sidebar } from "~/components/Sidebar";
import { Spotlight } from "~/components/Spotlight";
import { Titlebar } from "~/components/Titlebar";
import { Home } from "~/pages/Home";
import { Dashboard } from "~/pages/Dashboard";
import { Library } from "~/pages/Library";
import { MovieLayer } from "~/pages/Movie";
import { Settings } from "~/pages/Settings";
import { Activity, Friends, Profile, Recommendations, SignedOut } from "~/pages/Social";
import { Timeline } from "~/pages/Timeline";
import { back, forward, go, recall, remember, useNavigation, type Entry } from "~/state/nav";
import { useSocial } from "~/state/social";
import { confirmation, editor, openSpotlight, recommend, share, spotlight, toast } from "~/state/ui";

export function App() {
  return <AuthProvider><Gate><Shell /></Gate></AuthProvider>;
}

const dialogOpen = () =>
  spotlight.get().open || editor.get().open || document.querySelector("dialog[open]") !== null || share.get() || recommend.get() !== null || confirmation.get() !== null;

function Shell() {
  const { screen, movie } = useNavigation();
  // True once an open film fully hides the screen below it.
  const [covered, setCovered] = useState(false);
  const cover = useCallback((next: boolean) => setCovered(next), []);

  useEffect(() => {
    void window.desktop?.library.recovered().then((copy) => {
      if (copy) toast(copy === "none" ? "Your library file was damaged, so a new one was started. The old file was kept." : `Your library file was damaged. It was restored from the copy of ${copy}.`, "error");
    });
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (event.ctrlKey && !event.altKey && (key === "k" || key === "n") && !dialogOpen()) { event.preventDefault(); openSpotlight(); }
      if (event.ctrlKey && key === "," && !dialogOpen()) { event.preventDefault(); go({ page: "settings" }); }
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
      {screen.route.page === "timeline"
        ? <Timeline key={screen.key} covered={covered && movie !== null} inert={movie !== null} />
        : <Screen key={screen.key} entry={screen} covered={covered && movie !== null} inactive={movie !== null} />}
      <MovieLayer onCover={cover} />
      <Sidebar />
      <Titlebar />
      <Spotlight />
      <Editor />
      <LogSheet />
      <ViewingSheet />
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
  const { signedIn } = useSocial();
  const social = ["friends", "activity", "recommendations", "profile"].includes(route.page);

  useLayoutEffect(() => { scroller.current!.scrollTop = recall<number>(key, "scroll") ?? 0; }, [key]);

  return (
    <Scroller className="screen" viewport={scroller} covered={covered} inert={inactive}
      onScroll={(event) => remember(key, "scroll", event.currentTarget.scrollTop)}>
      {route.page === "home" && <Home entryKey={key} covered={inactive} />}

      {route.page === "dashboard" && <Dashboard entryKey={key} />}
      {route.page === "settings" && <Settings />}
      {route.page === "library" && <Library entryKey={key} filter={route.filter} search={route.search} genre={route.genre} />}
      {social && !signedIn && <SignedOut />}
      {signedIn && route.page === "friends" && <Friends entryKey={key} tab={route.tab} />}
      {signedIn && route.page === "activity" && <Activity />}
      {signedIn && route.page === "recommendations" && <Recommendations entryKey={key} />}
      {signedIn && route.page === "profile" && <Profile nickname={route.nickname} />}
    </Scroller>
  );
}
