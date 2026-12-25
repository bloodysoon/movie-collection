import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/contexts/auth-context";
import { NotificationsProvider } from "@/contexts/notifications-context";
import { Spinner } from "~/components/controls";
import { keepInStep, onPulled } from "~/lib/sync";
import { Login } from "~/pages/Login";
import { account, findAccount, forgetOldCopy, moveIn, open, signingIn } from "~/state/account";
import { LibraryProvider } from "~/state/library";
import { SocialProvider } from "~/state/social";
import { TimelineProvider } from "~/state/timeline";

/** The library on this computer opens at once; an account is only needed for friends and the website. */
export function Gate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const current = account.use(), asking = signingIn.use();
  const id = user?.id, email = user?.email ?? null;
  const entering = current !== undefined && id !== undefined && current?.id !== id;

  useEffect(() => { void findAccount(); }, []);
  useEffect(() => {
    if (!id || current === undefined) return;
    signingIn.set(false);
    if (current?.id !== id || current.email !== email) void open({ id, email });
  }, [id, email, current]);

  if (current === undefined || entering) return <div className="titlebar" />;
  if (!current && loading) return <div className="titlebar" />;
  if (!current || (asking && !user)) return <Login />;
  return <Opened key={current.id} profile={current}>{children}</Opened>;
}

function Opened({ profile, children }: { profile: LibraryProfile; children: ReactNode }) {
  const { id } = profile;
  const [ready, setReady] = useState(false);
  // Everything is read again if the account answered only after the library had opened.
  const [arrival, setArrival] = useState(0);

  useEffect(() => {
    let gone = false, stop: (() => void) | undefined, shown = false;
    const off = onPulled((first) => { if (first) { forgetOldCopy(id); if (shown) setArrival((n) => n + 1); } });
    void moveIn({ id, email: null }).then(() => {
      if (gone) return;
      shown = true;
      setReady(true);
      stop = keepInStep(id);
    });
    return () => { gone = true; off(); stop?.(); };
  }, [id]);

  if (!ready) return <Moving />;
  return (
    <NotificationsProvider key={arrival}>
      <LibraryProvider userId={id}>
        <TimelineProvider userId={id}>
          <SocialProvider userId={id}>{children}</SocialProvider>
        </TimelineProvider>
      </LibraryProvider>
    </NotificationsProvider>
  );
}

/** Says something only if it takes long enough to notice. */
function Moving() {
  return (
    <>
      <div className="titlebar" />
      <div className="moving" role="status"><Spinner /><p>Moving your library to this computer…</p></div>
    </>
  );
}
