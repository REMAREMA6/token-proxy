"use client";

import { useEffect, useState } from "react";

const welcome = "Hi. I can look at your proxy and service names, allowed hosts, switch status and recent request activity. I can suggest a name or the next click, but I cannot change anything or see your tokens and keys.";

export default function HelperPanel() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([{ role: "assistant", content: welcome }]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [chatId, setChatId] = useState(null);
  const [chats, setChats] = useState([]);
  const [showList, setShowList] = useState(false);

  async function loadChats() {
    try {
      const response = await fetch("/api/helper/chats", { cache: "no-store" });
      if (!response.ok) return [];
      const { chats: list } = await response.json();
      setChats(list || []);
      return list || [];
    } catch { return []; }
  }

  async function openChat(id) {
    setError("");
    try {
      const response = await fetch(`/api/helper/chats/${id}`, { cache: "no-store" });
      if (!response.ok) throw new Error("That chat could not be opened.");
      const { messages: saved } = await response.json();
      setMessages([{ role: "assistant", content: welcome }, ...saved]);
      setChatId(id);
      setShowList(false);
    } catch (err) { setError(err.message); }
  }

  function newChat() {
    if (busy) return;
    setMessages([{ role: "assistant", content: welcome }]);
    setChatId(null);
    setDraft("");
    setError("");
    setShowList(false);
  }

  async function removeChat(id) {
    try {
      const response = await fetch(`/api/helper/chats/${id}`, { method: "DELETE" });
      if (!response.ok) return;
      setChats((current) => current.filter((chat) => chat.id !== id));
      if (id === chatId) newChat();
    } catch {}
  }

  // After a reload, bring back the most recent conversation.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = await loadChats();
      if (cancelled || !list.length) return;
      const response = await fetch(`/api/helper/chats/${list[0].id}`, { cache: "no-store" }).catch(() => null);
      if (cancelled || !response?.ok) return;
      const { messages: saved } = await response.json();
      setMessages((current) => (current.length === 1 ? [{ role: "assistant", content: welcome }, ...saved] : current));
      setChatId((current) => current ?? list[0].id);
    })();
    return () => { cancelled = true; };
  }, []);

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
        body: JSON.stringify(chatId ? { messages: next.slice(-8), chatId } : { messages: next.slice(-8) }),
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The helper could not answer.");
      setMessages((current) => [...current, { role: "assistant", content: result.reply }]);
      if (result.chatId) { setChatId(result.chatId); loadChats(); }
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
        <div className="helper-head-actions">
          <button type="button" className="helper-chip" onClick={newChat} disabled={busy}>New chat</button>
          <button type="button" className="helper-chip" aria-pressed={showList} onClick={() => { setShowList(!showList); if (!showList) loadChats(); }}>History</button>
          <button type="button" className="helper-close" aria-label="Close helper" onClick={() => setOpen(false)}>×</button>
        </div>
      </header>
      {showList ? <div className="helper-history" aria-label="Past chats">
        {chats.length ? chats.map((chat) => <div className={`helper-history-row${chat.id === chatId ? " current" : ""}`} key={chat.id}>
          <button type="button" className="helper-history-open" onClick={() => openChat(chat.id)}>
            <strong>{chat.title}</strong>
            <small>{new Date(chat.updated_at).toLocaleString()}</small>
          </button>
          <button type="button" className="helper-history-delete" aria-label={`Delete chat ${chat.title}`} onClick={() => removeChat(chat.id)}>×</button>
        </div>) : <p className="helper-history-empty">No saved chats yet.</p>}
      </div> : <div className="helper-messages" aria-live="polite" aria-relevant="additions">
        {messages.map((message, index) => <div className={`helper-message ${message.role}`} key={index}>
          <span>{message.role === "assistant" ? "Helper" : "You"}</span>
          <p>{message.content}</p>
        </div>)}
        {busy ? <div className="helper-typing" role="status"><span className="helper-thinking-text">Thinking</span><span className="helper-dots" aria-hidden="true"><i></i><i></i><i></i></span></div> : null}
        {error ? <div className="helper-error" role="alert">{error}</div> : null}
      </div>}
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
