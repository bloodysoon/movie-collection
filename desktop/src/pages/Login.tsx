import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { Spinner } from "~/components/controls";
import picture from "~/assets/login.jpg";

export function Login() {
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");
    if (creating && password !== again) { setError("The passwords don’t match."); return; }
    setBusy(true);
    try {
      const credentials = { email: email.trim(), password };
      if (creating) {
        const { data, error: failure } = await supabase.auth.signUp(credentials);
        if (failure) throw failure;
        if (!data.session) setNotice("Check your email to confirm your account, then sign in.");
      } else {
        const { error: failure } = await supabase.auth.signInWithPassword(credentials);
        if (failure) throw failure;
      }
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "";
      setError(/fetch/i.test(message) ? "Couldn’t connect. Check your internet connection." : message || "Couldn’t sign in. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const flip = () => { setCreating(!creating); setError(""); setNotice(""); setPassword(""); setAgain(""); };

  return (
    <main className="login">
      <img className="login-picture" src={picture} alt="" />
      <div className="login-shade" />
      <div className="titlebar login-titlebar" />
      <form className="login-card" onSubmit={(e) => void submit(e)}>
        <h1>{creating ? "Create your account" : "Welcome back"}</h1>
        <p>{creating ? "Every film you’ve seen, and every one you will." : "Your collection is right where you left it."}</p>
        <div className="login-fields">
          <input type="email" required autoFocus autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" required minLength={creating ? 6 : undefined} autoComplete={creating ? "new-password" : "current-password"} placeholder="Password" aria-label="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="login-again" data-open={creating || undefined} inert={!creating}>
            <input type="password" required={creating} autoComplete="new-password" placeholder="Confirm password" aria-label="Confirm password" value={again} onChange={(e) => setAgain(e.target.value)} />
          </div>
        </div>
        {error && <p className="login-message is-error" role="alert">{error}</p>}
        {notice && <p className="login-message" role="status">{notice}</p>}
        <button type="submit" className="button button-primary button-large button-wide" disabled={busy}>{busy && <Spinner />}{creating ? "Create Account" : "Sign In"}</button>
        <button type="button" className="login-switch" onClick={flip} disabled={busy}>{creating ? "I already have an account" : "Create an account"}</button>
      </form>
    </main>
  );
}
