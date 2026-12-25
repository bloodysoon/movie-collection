import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { Spinner } from "~/components/controls";
import { account, lastAccount, openWithoutAccount, signingIn } from "~/state/account";
import picture from "~/assets/login.jpg";

type Field = "email" | "password" | "again";

export function Login() {
  const form = useRef<HTMLFormElement>(null);
  const inside = account.use(), last = lastAccount.use();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; field?: Field; notice?: boolean } | null>(null);
  // Stays rendered while the message area folds away.
  const [lastMessage, setLastMessage] = useState(message);
  if (message && message !== lastMessage) setLastMessage(message);

  useEffect(() => {
    window.desktop?.setOverPicture(true);
    return () => window.desktop?.setOverPicture(false);
  }, []);

  const reject = (text: string, field: Field) => {
    setMessage({ text, field });
    form.current?.querySelector<HTMLInputElement>(`[name=${field}]`)?.focus();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const address = form.current?.querySelector<HTMLInputElement>("[name=email]");
    if (!email.trim()) return reject("Enter your email.", "email");
    if (address && !address.validity.valid) return reject("That email doesn’t look right.", "email");
    if (!password) return reject(creating ? "Choose a password." : "Enter your password.", "password");
    if (creating && password.length < 6) return reject("Use at least 6 characters.", "password");
    if (creating && password !== again) return reject("The passwords don’t match.", "again");
    setMessage(null);
    setBusy(true);
    try {
      const credentials = { email: email.trim(), password };
      if (creating) {
        const { data, error: failure } = await supabase.auth.signUp(credentials);
        if (failure) throw failure;
        if (!data.session) {
          setMessage({ text: "Check your email to confirm your account, then sign in.", notice: true });
          setBusy(false);
        }
      } else {
        const { error: failure } = await supabase.auth.signInWithPassword(credentials);
        if (failure) throw failure;
      }
    } catch (failure) {
      const reason = failure instanceof Error ? failure.message : "";
      setMessage({ text: /fetch/i.test(reason) ? "Couldn’t connect. Check your internet connection." : reason || "Couldn’t sign in. Try again." });
      setBusy(false);
    }
  };

  const flip = () => { setCreating(!creating); setMessage(null); setPassword(""); setAgain(""); };

  return (
    <main className="login">
      <img className="login-picture" src={picture} alt="" />
      <div className="login-shade" />
      <div className="titlebar login-titlebar" />
      <form ref={form} className="login-card" noValidate onInput={() => { if (message?.field) setMessage(null); }} onSubmit={(e) => void submit(e)}>
        <h1>{creating ? "Create your account" : "Welcome back"}</h1>
        <p>{creating ? "Every film you’ve seen, and every one you will." : "Your collection is right where you left it."}</p>
        <div className="login-fields">
          <input name="email" type="email" required autoFocus aria-invalid={message?.field === "email"} autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input name="password" type="password" required aria-invalid={message?.field === "password"} autoComplete={creating ? "new-password" : "current-password"} placeholder="Password" aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="login-again" data-open={creating || undefined} inert={!creating}>
            <input name="again" type="password" required={creating} aria-invalid={message?.field === "again"} autoComplete="new-password" placeholder="Confirm password" aria-label="Confirm password" value={again} onChange={(e) => setAgain(e.target.value)} />
          </div>
        </div>
        <div className="login-message" data-open={message ? true : undefined} data-notice={lastMessage?.notice || undefined} role="alert">
          <p>{lastMessage?.text}</p>
        </div>
        <button type="submit" className="button button-primary button-large button-wide" disabled={busy}>{busy && <Spinner />}{creating ? "Create Account" : "Sign In"}</button>
        <button type="button" className="login-switch" onClick={flip} disabled={busy}>{creating ? "I already have an account" : "Create an account"}</button>
        <button type="button" className="login-switch login-skip" disabled={busy} onClick={() => { signingIn.set(false); if (!inside) void openWithoutAccount(); }}>
          {inside ? "Back to my library" : last ? "Open my library without signing in" : "Continue without an account"}
        </button>
      </form>
    </main>
  );
}
