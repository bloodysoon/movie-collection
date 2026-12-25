import { useEffect, useState, type ReactNode } from "react";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import { useWatchLog } from "@/timeline";
import icon from "../../build/icon.svg";
import { Segmented, Spinner } from "~/components/controls";
import { motion, setMotion, windowsMotionOff } from "~/lib/motion";
import { syncState } from "~/lib/sync";
import { plural, relativeTime } from "~/lib/util";
import { account, signingIn } from "~/state/account";
import { useLibrary } from "~/state/library";
import { useSocial } from "~/state/social";
import { ambient, confirm, toast } from "~/state/ui";
import { useUpdate } from "~/state/update";


export function Settings() {
  useEffect(() => { ambient.set(null); }, []);
  return (
    <div className="page settings">
      <header className="page-header"><h1>Settings</h1></header>
      <Updates />
      <Look />
      <Storage />
    </div>
  );
}

function Setting({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return <div className="setting"><div><b>{title}</b>{hint && <p>{hint}</p>}</div>{children}</div>;
}

function Updates() {
  const update = useUpdate();
  const { status, version, error, progress = 0 } = update;
  const busy = status === "downloading" || status === "installing";
  const lines = (update.notes ?? "").split("\n").map((line) => line.replace(/^[-*•]\s*/, "").trim()).filter(Boolean);

  const headline = {
    off: "Updates arrive in the installed app",
    idle: "Movie Collection",
    checking: "Checking for updates…",
    latest: "You’re up to date",
    available: `Version ${version} is ready`,
    downloading: `Downloading ${version}…`,
    installing: "Restarting to finish…",
  }[status];
  const detail = error === "check" ? "Couldn’t reach the update server. Check your connection and try again."
    : error === "none" ? "No version has been published for updates yet."
    : error === "download" ? "The download didn’t finish. Try again."
    : status === "available" ? "It takes about a minute. The app closes and opens again by itself."
    : status === "installing" ? "The app closes for about half a minute, then opens by itself."
    : busy ? "You can keep using the app until it restarts."
    : `Version ${update.current}${update.checkedAt ? `, checked ${relativeTime(update.checkedAt).toLowerCase()}` : ""}`;

  return (
    <section className="group update" data-ready={status === "available" || busy || undefined}>
      <img src={icon} alt="" width={76} height={76} />
      <div className="update-text">
        <h2>{status === "latest" && <CheckCircle weight="fill" className="tone-watched" />}{headline}</h2>
        <p role="status">{error && <WarningCircle weight="fill" />}{detail}</p>
        {busy && <div className="update-bar" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><span style={{ transform: `scaleX(${status === "installing" ? 1 : progress / 100})` }} /></div>}
      </div>
      {status === "available"
        ? <button type="button" className="button button-primary button-large" onClick={() => window.desktop?.installUpdate()}>Update Now</button>
        : !busy && status !== "off" && (
          <button type="button" className="button button-quiet" disabled={status === "checking"} onClick={() => window.desktop?.checkForUpdate()}>
            {status === "checking" && <Spinner />}Check for Updates
          </button>
        )}
      {lines.length > 0 && (status === "available" || busy) && (
        <div className="update-notes"><h3>What’s new</h3><ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul></div>
      )}
    </section>
  );
}

function Look() {
  const [theme, setTheme] = useState<ThemeSource>("system");
  const choice = motion.use();
  const windowsOff = windowsMotionOff.use();
  useEffect(() => { void window.desktop?.getTheme().then(setTheme); }, []);
  return (
    <section className="group">
      <Setting title="Appearance">
        <Segmented label="Appearance" value={theme} options={[{ value: "system", label: "Auto" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]}
          onChange={(next) => { setTheme(next); window.desktop?.setTheme(next); }} />
      </Setting>
      <Setting title="Animations" hint={
        choice === "auto" ? (windowsOff ? "Windows has animations turned off, so they’re off here too. Choose On to see them in this app." : "Follows the setting in Windows.")
          : choice === "on" ? "Always on in this app, whatever Windows says." : "Everything appears at once, without movement."}>
        <Segmented label="Animations" value={choice} options={[{ value: "auto", label: "Auto" }, { value: "on", label: "On" }, { value: "off", label: "Off" }]} onChange={setMotion} />
      </Setting>
    </section>
  );
}

function Storage() {
  const { movies } = useLibrary();
  const { viewings } = useWatchLog();
  const { signedIn } = useSocial();
  const { status, at } = syncState.use();
  const email = account.use()?.email;
  const [backup, setBackup] = useState<string | null>(null);
  useEffect(() => { void window.desktop?.library.summary().then((s) => setBackup(s.backup)); }, []);

  const save = async () => {
    const result = await window.desktop!.library.saveCopy();
    if (result === "saved") toast("Copy saved");
    if (result === "failed") toast("Couldn’t save the copy. Choose another place and try again.", "error");
  };
  const restore = async () => {
    const result = await window.desktop!.library.restore();
    if (result === "restored") window.location.reload();
    if (result === "wrong") toast("That file isn’t a Movie Collection library.", "error");
    if (result === "failed") toast("Couldn’t restore the library. Nothing was changed.", "error");
  };

  return (
    <section className="group">
      <Setting title="Your library is on this computer" hint={<>
        {plural(movies.length, "title")} and {plural(viewings.filter((v) => v.entryId !== undefined).length, "viewing")}. A backup is made every day you use the app{backup && <>, last on {new Date(`${backup}T12:00`).toLocaleDateString("en", { day: "numeric", month: "long" })}</>}.
      </>}>
        <button type="button" className="button button-quiet" onClick={() => window.desktop?.library.show()}>Show File</button>
      </Setting>
      <Setting title="Copies" hint="Save a copy to another disk, or bring your library back from one.">
        <span className="setting-actions">
          <button type="button" className="button button-quiet" onClick={() => void confirm({ title: "Restore from a copy?", body: "Everything in the app is replaced with what the copy holds. What you have now is kept in the backups folder.", action: "Choose File…" }).then((ok) => { if (ok) void restore(); })}>Restore…</button>
          <button type="button" className="button button-quiet" onClick={() => void save()}>Save a Copy…</button>
        </span>
      </Setting>
      {signedIn ? (
        <Setting title="Account" hint={status === "failed" ? "Couldn’t reach your account. Your changes are saved here and will be sent later."
          : <>Films you add or change also go to {email ?? "your account"}, for the website and your friends. The timeline stays on this computer.{at && ` Synced ${relativeTime(at).toLowerCase()}.`}</>}>
          {status === "busy" ? <Spinner /> : status === "failed" ? <WarningCircle weight="fill" /> : <CheckCircle weight="fill" className="setting-ok tone-watched" />}
        </Setting>
      ) : (
        <Setting title="Account" hint="Not signed in. An account is only needed for friends and for seeing your films on the website.">
          <button type="button" className="button button-quiet" onClick={() => signingIn.set(true)}>Sign In…</button>
        </Setting>
      )}
    </section>
  );
}
