import { useEffect, useRef } from "react";
import { Popover } from "@base-ui/react/popover";
import { Bell, CaretLeft, CaretRight, FilmSlate, Plus, UserCheck, UserPlus } from "@phosphor-icons/react";
import { useNotifications } from "@/contexts/notifications-context";
import type { Notification as Notice } from "@/types/social";
import { Empty } from "~/components/controls";
import { cx, relativeTime } from "~/lib/util";
import { back, forward, go, useNavigation } from "~/state/nav";
import { openSpotlight } from "~/state/ui";

const describe = (notice: Notice) => {
  const name = notice.from_nickname ?? "Someone";
  if (notice.type === "friend_request") return `${name} sent you a friend request`;
  if (notice.type === "friend_accepted") return `${name} accepted your friend request`;
  return `${name} recommended a movie`;
};

const visit = (notice: Notice) =>
  go(notice.type === "movie_recommendation" ? { page: "recommendations" }
    : { page: "friends", tab: notice.type === "friend_request" ? "requests" : "friends" });

const ICONS = { friend_request: UserPlus, friend_accepted: UserCheck, movie_recommendation: FilmSlate };

export function Titlebar() {
  const { canGoBack, canGoForward } = useNavigation();
  return (
    <header className="titlebar">
      <div className="titlebar-group">
        <button type="button" className="round-button" aria-label="Back" title="Back (Alt+←)" disabled={!canGoBack} onClick={back}><CaretLeft weight="bold" /></button>
        <button type="button" className="round-button" aria-label="Forward" title="Forward (Alt+→)" disabled={!canGoForward} onClick={forward}><CaretRight weight="bold" /></button>
      </div>
      <div className="titlebar-group titlebar-end">
        <button type="button" className="round-button" aria-label="Add a movie" title="Add a movie (Ctrl+N)" onClick={() => openSpotlight()}><Plus weight="bold" /></button>
        <Notices />
      </div>
    </header>
  );
}

function Notices() {
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const seen = useRef<number | null>(null);

  // Tell Windows about anything that arrives while the app is running.
  useEffect(() => {
    const newest = Math.max(0, ...notifications.map((n) => n.id));
    if (seen.current === null) {
      if (notifications.length) seen.current = newest;
      return;
    }
    for (const notice of notifications.filter((n) => n.id > seen.current! && !n.is_read)) {
      if (document.hasFocus()) continue;
      const popup = new window.Notification("Movie Collection", { body: describe(notice), silent: true });
      popup.onclick = () => { window.desktop?.focus(); void markAsRead(notice.id); visit(notice); };
    }
    seen.current = Math.max(seen.current, newest);
  }, [notifications, markAsRead]);

  return (
    <Popover.Root>
      <Popover.Trigger className="round-button" aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : "Notifications"}>
        <Bell weight="bold" />
        {unreadCount > 0 && <span className="bell-dot" />}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner className="popup-layer" side="bottom" align="end" sideOffset={8}>
          <Popover.Popup className="menu notices">
            <header>
              <Popover.Title>Notifications</Popover.Title>
              {unreadCount > 0 && <button type="button" className="link" onClick={() => void markAllAsRead()}>Mark All as Read</button>}
            </header>
            {notifications.length === 0 ? (
              <Empty icon={<Bell />} title="You’re all caught up">Friend requests and recommendations show up here.</Empty>
            ) : (
              <div className="notices-list">
                {notifications.map((notice) => {
                  const Icon = ICONS[notice.type] ?? FilmSlate;
                  return (
                    <Popover.Close key={notice.id} className={cx("row", !notice.is_read && "is-unread")}
                      onClick={() => { void markAsRead(notice.id); visit(notice); }}>
                      <span className="row-glyph"><Icon weight="fill" /></span>
                      <span className="row-main"><b>{describe(notice)}</b><small>{relativeTime(notice.created_at)}</small></span>
                      {!notice.is_read && <span className="unread-dot" aria-label="Unread" />}
                    </Popover.Close>
                  );
                })}
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
