"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { NoelState } from "@/lib/noel";
import Avatar from "../../components/Avatar";
import ConfirmDialog from "../../components/ConfirmDialog";
import { useToast } from "../../components/Toast";
import styles from "./noel.module.css";

// Valeurs reprises de src/lib/noel.ts (fichier serveur)
const TEXT_MAX = 1000;
const PER_PERSON_CHOICES = [1, 2, 3, 4, 5];

const defis = (n: number) => `${n} défi${n > 1 ? "s" : ""}`;

type Action = "draw" | "reveal" | "hide" | "reset";

const ACTIONS: Record<Action, { title: string; label: string; danger?: boolean; method: string; body?: object }> = {
  draw: { title: "Lancer le tirage maintenant ?", label: "Tirer au sort", method: "POST" },
  reveal: { title: "Révéler tous les défis ?", label: "Révéler", method: "PATCH", body: { reveal: true } },
  hide: { title: "Cacher à nouveau les défis ?", label: "Cacher", method: "PATCH", body: { reveal: false } },
  reset: { title: "Annuler le tirage ?", label: "Annuler le tirage", danger: true, method: "DELETE" },
};

export default function NoelView({
  state,
  meId,
  isMember,
  canManage,
}: {
  state: NoelState;
  meId: number;
  isMember: boolean;
  canManage: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingCount, setSavingCount] = useState(false);
  const PER_PERSON = state.perPerson;

  async function changePerPerson(n: number) {
    if (n === PER_PERSON || savingCount) return;
    setSavingCount(true);
    const res = await fetch("/api/noel/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ perPerson: n }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setSavingCount(false);
    if (!res?.ok) return toast(data?.error ?? "Pas de connexion, réessaie");
    toast(data?.drawn ? "🎲 Tout le monde a fini : tirage fait !" : `C'est noté : ${defis(n)} par personne`);
    router.refresh();
  }

  const drawn = state.drawnAt !== null;
  const participants = state.progress.filter((p) => p.count > 0);
  const done = state.progress.filter((p) => p.count >= PER_PERSON).length;
  const unfinished = participants.filter((p) => p.count < PER_PERSON);
  const absent = state.progress.filter((p) => p.count === 0);
  const canDraw = participants.length >= 2 && unfinished.length === 0;

  async function runAction() {
    if (!action) return;
    const a = ACTIONS[action];
    setBusy(true);
    const res = await fetch("/api/noel/draw", {
      method: a.method,
      headers: { "Content-Type": "application/json" },
      body: a.body ? JSON.stringify(a.body) : undefined,
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    setAction(null);
    if (!res?.ok) return toast(data?.error ?? "Pas de connexion, réessaie");
    toast(action === "draw" ? "🎲 Tirage fait !" : action === "reset" ? "Tirage annulé" : "C'est fait ✓");
    router.refresh();
  }

  const confirmText =
    action === "draw"
      ? absent.length
        ? `${absent.map((p) => p.user.pseudo).join(", ")} n'${absent.length > 1 ? "ont" : "a"} rien proposé et ne participer${absent.length > 1 ? "ont" : "a"} pas.`
        : "Tout le monde a proposé ses défis."
      : action === "reveal"
        ? "Tout le monde verra qui avait quels défis. À faire après le repas !"
        : action === "reset"
          ? "Les défis attribués sont effacés. Les idées restent, et il faudra refaire un tirage."
          : "";

  return (
    <main className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">🎄 Défis de Noël</h1>
          <p className="page-subtitle">{defis(PER_PERSON)} secrets chacun, à réaliser pendant le repas.</p>
        </div>
      </header>

      {!drawn && (
        <section className={`card ${styles.hero}`}>
          <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
            <span className={styles.heroEmoji} aria-hidden>🤫</span>
            <ol className="steps" style={{ marginTop: 0 }}>
              <li>Chacun propose {defis(PER_PERSON)} : un geste, une phrase, un truc bizarre à faire en douce pendant le repas.</li>
              <li>Les idées restent secrètes. Si quelqu'un a déjà eu la même, on te le dit.</li>
              <li>Quand tout le monde a fini, tirage au sort : tu reçois {defis(PER_PERSON)} des autres, jamais les tiens.</li>
            </ol>
          </div>
        </section>
      )}

      {drawn && (
        <section className="section" style={{ marginTop: 0 }}>
          {state.myChallenges.length > 0 ? (
            <>
              <h2 className="section-title">🎁 Tes défis secrets</h2>
              {state.myChallenges.map((c, i) => (
                <SecretCard key={c.id} index={i + 1} challenge={c} locked={state.revealedAt !== null} onChange={() => router.refresh()} />
              ))}
              <p className="hint" style={{ textAlign: "center", marginTop: 10 }}>
                Ne les montre à personne ! Touche un défi pour le cacher ou le voir.
                <br />
                Réussi sans te faire griller ? Valide-le : le score sera dévoilé à la fin.
              </p>
            </>
          ) : (
            <div className="card empty">
              <div className="empty-emoji">🎅</div>
              <div className="empty-title">Le tirage est fait</div>
              <div className="empty-text">Tu n'avais pas proposé de défis, tu ne participes pas cette fois.</div>
            </div>
          )}
        </section>
      )}

      {state.revealedAt && state.reveal.length > 0 && (
        <section className="section">
          <h2 className="section-title">🎉 Qui avait quoi ?</h2>
          <div className="card list-card">
            {state.reveal.map((r) => (
              <div key={r.user.id} className="list-item" style={{ alignItems: "flex-start" }}>
                <Avatar user={r.user} size={36} />
                <div className={`grow ${styles.revealItem}`}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span style={{ fontWeight: 750 }}>{r.user.id === meId ? "Toi" : r.user.pseudo}</span>
                    <span className={`badge ${r.done > 0 ? "badge-yes" : "badge-neutral"}`}>
                      {r.done > 0 && r.done === state.reveal[0].done ? "🏆 " : ""}
                      {r.done}/{r.challenges.length} réussi{r.done > 1 ? "s" : ""}
                    </span>
                  </div>
                  {r.challenges.map((c, i) => (
                    <div key={i} className={styles.revealLine}>
                      {c.done ? "✅" : "❌"} {c.text} <span className={styles.revealBy}>(idée de {c.author})</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!drawn && isMember && <MyIdeas ideas={state.myIdeas} perPerson={PER_PERSON} onChange={() => router.refresh()} />}

      {!drawn && (
        <section className="section">
          <h2 className="section-title">
            👀 Où en sont les autres{" "}
            <span className="small muted" style={{ fontWeight: 600 }}>
              {done}/{state.progress.length} prêts
            </span>
          </h2>
          <div className="card list-card">
            {state.progress.map((p) => (
              <div key={p.user.id} className={`list-item ${styles.member}`}>
                <Avatar user={p.user} size={32} />
                <span className="grow ellipsis" style={{ fontWeight: 650 }}>
                  {p.user.id === meId ? "Toi" : p.user.pseudo}
                </span>
                <span className={styles.dots} aria-label={`${p.count} défi${p.count > 1 ? "s" : ""} sur ${PER_PERSON}`}>
                  {Array.from({ length: PER_PERSON }, (_, i) => (
                    <span key={i} className={styles.dot} data-on={i < p.count} />
                  ))}
                </span>
              </div>
            ))}
          </div>
          <p className="hint" style={{ textAlign: "center", marginTop: 8 }}>
            Le tirage se lance tout seul quand tout le monde a proposé ses {defis(PER_PERSON)}.
          </p>
        </section>
      )}

      {canManage && (
        <section className="section">
          <h2 className="section-title">🛠️ Admin du groupe</h2>
          <div className="card stack">
            {!drawn ? (
              <>
                <div className="field">
                  <span className="label">Nombre de défis par personne</span>
                  <div className="chips" role="group" aria-label="Nombre de défis par personne">
                    {PER_PERSON_CHOICES.map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="chip"
                        aria-pressed={n === PER_PERSON}
                        disabled={savingCount}
                        onClick={() => changePerPerson(n)}
                        style={{ minWidth: 48, justifyContent: "center" }}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <span className="hint">Chacun en propose autant… et en reçoit autant au tirage.</span>
                </div>
                <p className="card-text">
                  Certains ne viennent pas au repas ? Lance le tirage sans eux : seuls ceux qui ont proposé des défis participent.
                </p>
                {unfinished.length > 0 && (
                  <div className="alert alert-info">
                    En attente de {unfinished.map((p) => p.user.pseudo).join(", ")} (pas encore {defis(PER_PERSON)}).
                  </div>
                )}
                <button type="button" className="btn btn-primary btn-block" disabled={!canDraw} onClick={() => setAction("draw")}>
                  🎲 Lancer le tirage ({participants.length} participant{participants.length > 1 ? "s" : ""})
                </button>
              </>
            ) : (
              <>
                {state.revealedAt ? (
                  <button type="button" className="btn btn-outline btn-block" onClick={() => setAction("hide")}>
                    🙈 Cacher à nouveau les défis
                  </button>
                ) : (
                  <button type="button" className="btn btn-secondary btn-block" onClick={() => setAction("reveal")}>
                    🎉 Après le repas : révéler qui avait quoi
                  </button>
                )}
                <button type="button" className="btn btn-danger btn-block" onClick={() => setAction("reset")}>
                  Annuler le tirage
                </button>
              </>
            )}
          </div>
        </section>
      )}

      <ConfirmDialog
        open={action !== null}
        title={action ? ACTIONS[action].title : ""}
        text={confirmText}
        confirmLabel={action ? ACTIONS[action].label : ""}
        danger={action ? ACTIONS[action].danger : false}
        loading={busy}
        onConfirm={runAction}
        onCancel={() => setAction(null)}
      />
    </main>
  );
}

function SecretCard({
  index,
  challenge,
  locked,
  onChange,
}: {
  index: number;
  challenge: NoelState["myChallenges"][number];
  locked: boolean;
  onChange: () => void;
}) {
  const toast = useToast();
  // Caché par défaut : les voisins de table ne doivent pas lire l'écran
  const [hidden, setHidden] = useState(true);
  const [done, setDone] = useState(challenge.done);
  const [saving, setSaving] = useState(false);

  async function toggleDone() {
    const next = !done;
    setDone(next);
    setSaving(true);
    const res = await fetch(`/api/noel/ideas/${challenge.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ done: next }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      setDone(!next);
      return toast(data?.error ?? "Pas de connexion, réessaie");
    }
    if (next) {
      toast("🏆 Bien joué, défi réussi !");
      if ("vibrate" in navigator) navigator.vibrate?.([10, 40, 10]);
    }
    onChange();
  }

  return (
    <div className={styles.secretWrap}>
      <button
        type="button"
        className={`${styles.secret} ${hidden ? styles.hidden : ""}`}
        data-done={done}
        onClick={() => setHidden((h) => !h)}
        aria-label={hidden ? `Défi ${index} caché, touche pour le voir` : undefined}
      >
        <span className={styles.secretLabel}>{done ? `Défi ${index} · réussi ✓` : `Défi ${index}`}</span>
        <span className={styles.secretText} aria-hidden={hidden}>
          {challenge.text}
        </span>
        {hidden && <span className={styles.tapHint}>👆 Touche pour voir</span>}
      </button>
      {!locked &&
        (done ? (
          <button type="button" className="btn btn-ghost btn-sm btn-block" disabled={saving} onClick={toggleDone}>
            Annuler la validation
          </button>
        ) : (
          <button type="button" className="btn btn-secondary btn-sm btn-block" disabled={saving} onClick={toggleDone}>
            ✅ Réussi sans me faire griller
          </button>
        ))}
    </div>
  );
}

function MyIdeas({
  ideas,
  perPerson: PER_PERSON,
  onChange,
}: {
  ideas: NoelState["myIdeas"];
  perPerson: number;
  onChange: () => void;
}) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<number | null>(null);
  const full = ideas.length >= PER_PERSON;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/noel/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(data?.error ?? "Pas de connexion, réessaie");
    setText("");
    toast(data?.drawn ? "🎲 Tout le monde a fini : tirage fait !" : "Défi ajouté ✓");
    onChange();
  }

  async function remove(id: number) {
    setRemoving(id);
    const res = await fetch(`/api/noel/ideas/${id}`, { method: "DELETE" }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setRemoving(null);
    if (!res?.ok) return toast(data?.error ?? "Impossible de supprimer");
    onChange();
  }

  return (
    <section className="section">
      <h2 className="section-title">
        ✍️ Mes idées{" "}
        <span className="small muted" style={{ fontWeight: 600 }}>
          {ideas.length}/{PER_PERSON}
        </span>
      </h2>

      {ideas.length > 0 && (
        <div className="card list-card" style={{ marginBottom: 12 }}>
          {ideas.map((idea, i) => (
            <div key={idea.id} className={`list-item ${styles.idea}`}>
              <span className={styles.ideaNum}>{i + 1}</span>
              <span className={styles.ideaText}>{idea.text}</span>
              <button
                type="button"
                className="btn btn-icon"
                aria-label="Supprimer ce défi"
                style={{ background: "var(--surface-2)" }}
                disabled={removing === idea.id}
                onClick={() => remove(idea.id)}
              >
                {removing === idea.id ? <span className="spinner" /> : "🗑️"}
              </button>
            </div>
          ))}
        </div>
      )}

      {full ? (
        <div className="alert alert-success">C'est bon, {PER_PERSON > 1 ? `tes ${PER_PERSON} défis sont proposés` : "ton défi est proposé"} ! Tu peux en supprimer un pour le changer.</div>
      ) : (
        <form onSubmit={submit} className="card stack" style={{ gap: 10 }}>
          <label className="label" htmlFor="noel-idea">
            Défi n°{ideas.length + 1}
          </label>
          <textarea
            id="noel-idea"
            className="textarea"
            placeholder="Décris ton défi : ce que la personne devra faire pendant le repas"
            value={text}
            maxLength={TEXT_MAX}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            disabled={busy}
          />
          <div className={styles.counter}>
            {text.length}/{TEXT_MAX}
          </div>
          {error && <div className="alert alert-error">{error}</div>}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || text.trim().length < 4}>
            {busy ? (
              <>
                <span className="spinner" /> On vérifie que personne n'a eu la même idée…
              </>
            ) : (
              "Proposer ce défi"
            )}
          </button>
        </form>
      )}
    </section>
  );
}
