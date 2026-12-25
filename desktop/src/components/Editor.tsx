import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Movie, MovieFormData } from "@/types/movie";
import { Field, Segmented, Sheet, Spinner } from "~/components/controls";
import { Poster } from "~/components/Poster";
import { useLibrary } from "~/state/library";
import { editor } from "~/state/ui";

const blank: MovieFormData = { title: "", status: "watchlist", is_favorite: false };

const EDITABLE = [
  "title", "year", "genre", "rating", "actors", "director", "plot", "poster",
  "runtime", "language", "country", "awards",
] as const;

/** Adds a film by hand, or edits one that is already in the library. */
export function Editor() {
  const { open, movie, title } = editor.use();
  const { add, update } = useLibrary();
  const [form, setForm] = useState<MovieFormData>(blank);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const editing = useRef(false);

  useEffect(() => {
    if (!open) return;
    editing.current = Boolean(movie);
    setError("");
    setForm(movie ? { ...movie } : { ...blank, title: title ?? "" });
  }, [open, movie, title]);

  const close = () => editor.set({ open: false });
  const set = <K extends keyof MovieFormData>(key: K, value: MovieFormData[K]) => setForm((f) => ({ ...f, [key]: value }));
  const text = (key: "genre" | "director" | "actors" | "poster" | "runtime" | "language" | "country" | "awards", placeholder?: string) => (id: string) =>
    <input id={id} className="input" value={form[key] ?? ""} placeholder={placeholder} onChange={(e) => set(key, e.target.value)} />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!form.title.trim()) { setError("Enter a title."); return; }
    setSaving(true);
    setError("");
    if (movie) {
      const changes: Partial<Movie> = {};
      for (const key of EDITABLE) {
        const raw = form[key];
        const value = typeof raw === "string" ? raw.trim() || undefined : raw;
        if ((value ?? null) !== (movie[key] ?? null)) Object.assign(changes, { [key]: value });
      }
      const ok = Object.keys(changes).length === 0 || (await update(movie.id, changes));
      if (ok) close();
      else setError("Couldn’t save your changes. Try again.");
    } else {
      const result = await add(form);
      if (result.error) setError(result.error);
      else close();
    }
    setSaving(false);
  };

  return (
    <Sheet
      open={open}
      onClose={() => !saving && close()}
      title={editing.current || movie ? "Edit Details" : "Add Manually"}
      width={640}
      footer={
        <>
          {error && <p className="field-error" role="alert">{error}</p>}
          <button type="button" className="button button-quiet" onClick={close} disabled={saving}>Cancel</button>
          <button type="submit" form="movie-editor" className="button button-primary" disabled={saving}>
            {saving && <Spinner />}{editing.current || movie ? "Save" : "Add Movie"}
          </button>
        </>
      }
    >
      <form id="movie-editor" className="editor" onSubmit={(e) => void submit(e)}>
        <div className="editor-poster">
          <Poster src={form.poster} title={form.title} width={150} eager />
        </div>
        <div className="editor-fields">
          <Field label="Title">{(id) => <input id={id} className="input" value={form.title} autoFocus onChange={(e) => set("title", e.target.value)} />}</Field>
          <div className="editor-pair">
            <Field label="Year">{(id) => (
              <input id={id} className="input" type="number" min={1888} max={2100} value={form.year ?? ""}
                onChange={(e) => set("year", e.target.value ? Number(e.target.value) : undefined)} />
            )}</Field>
            <Field label="Your rating, 0–10">{(id) => (
              <input id={id} className="input" type="number" min={0} max={10} step={0.1} value={form.rating ?? ""}
                onChange={(e) => set("rating", e.target.value ? Number(e.target.value) : undefined)} />
            )}</Field>
          </div>
          {!movie && <Segmented
            label="List"
            value={form.status}
            options={[{ value: "watchlist", label: "Watchlist" }, { value: "watched", label: "Watched" }]}
            onChange={(status) => set("status", status)}
          />}
          <Field label="Genres">{text("genre", "Drama, Mystery")}</Field>
          <Field label="Director">{text("director")}</Field>
          <Field label="Cast">{text("actors", "Names separated by commas")}</Field>
          <Field label="Plot">{(id) => <textarea id={id} className="input" rows={3} value={form.plot ?? ""} onChange={(e) => set("plot", e.target.value)} />}</Field>
          <Field label="Poster link">{text("poster", "https://")}</Field>
          <div className="editor-pair">
            <Field label="Runtime">{text("runtime", "120 min")}</Field>
            <Field label="Language">{text("language")}</Field>
          </div>
          <div className="editor-pair">
            <Field label="Country">{text("country")}</Field>
            <Field label="Awards">{text("awards")}</Field>
          </div>
        </div>
      </form>
    </Sheet>
  );
}
