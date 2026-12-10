"use client";

import { useState } from "react";

const welcome = "Hi. I can look at your proxy and service names, allowed hosts, switch status and recent request activity. I can suggest a name or the next click, but I cannot change anything or see your tokens and keys.";

export default function HelperPanel() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([{ role: "assistant", content: welcome }]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(value = draft) {
    const content = value.trim();
    if (!content || busy) return;
    const next = [...messages, { role: "user", content }];
    setMessages(next);
    setDraft("");
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/helper", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-8) }),
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The helper could not answer.");
      setMessages((current) => [...current, { role: "assistant", content: result.reply }]);
    } catch (err) {
      setError(err.message || "The helper could not answer. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="helper-root">
    {open ? <section className="helper-panel" aria-label="AI helper chat">
      <header className="helper-head">
        <div><strong>Workspace helper</strong><small>Suggestions only · read-only</small></div>
        <button type="button" className="helper-close" aria-label="Close helper" onClick={() => setOpen(false)}>×</button>
      </header>
      <div className="helper-messages" aria-live="polite" aria-relevant="additions">
        {messages.map((message, index) => <div className={`helper-message ${message.role}`} key={index}>
          <span>{message.role === "assistant" ? "Helper" : "You"}</span>
          <p>{message.content}</p>
        </div>)}
        {busy ? <div className="helper-typing" role="status"><span className="helper-thinking-text">Thinking</span><span className="helper-dots" aria-hidden="true"><i></i><i></i><i></i></span></div> : null}
        {error ? <div className="helper-error" role="alert">{error}</div> : null}
      </div>
      {messages.length === 1 ? <div className="helper-prompts">
        <button type="button" onClick={() => send("What should I do next?")}>What should I do next?</button>
        <button type="button" onClick={() => send("Suggest a clear name for my next service.")}>Suggest a service name</button>
      </div> : null}
      <form className="helper-compose" onSubmit={(event) => { event.preventDefault(); send(); }}>
        <label className="sr-only" htmlFor="helper-message">Message the workspace helper</label>
        <input id="helper-message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={1200} placeholder="Ask about your workspace…" disabled={busy}/>
        <button type="submit" disabled={busy || !draft.trim()}>Send</button>
      </form>
      <p className="helper-privacy">Workspace names, allowed hosts and recent request metadata are shared for suggestions. Secrets are never sent.</p>
    </section> : null}
    <button type="button" className="helper-launcher" aria-label={open ? "Close AI helper" : "Open AI helper"} aria-expanded={open} onClick={() => setOpen(!open)}>
      <span aria-hidden="true">✳</span><span className="helper-launcher-label">Helper</span>
    </button>
  </div>;
}
