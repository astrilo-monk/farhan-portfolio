import { useCallback, useEffect, useRef, useState } from "react";
import { autocompleteInput, runCommand } from "../lib/chatCommands";

const USER_MAX_CHARS = 500;
const MAX_CHAT_HISTORY = 6;
const QUICK_COMMANDS = ["projects", "skills", "contact"];
const SAFE_HTTP_URL = /^https?:\/\/[^\s<>'"]+$/i;
const SAFE_MAILTO_URL = /^mailto:[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

function isSafeHref(href, allowInternal = false) {
  if (typeof href !== "string") return false;
  if (allowInternal && href.startsWith("/") && !href.startsWith("//")) return true;
  return SAFE_HTTP_URL.test(href) || SAFE_MAILTO_URL.test(href);
}

// Renders plain text and bare http(s) URLs as safe links. No HTML, no images.
function SafeText({ text }) {
  if (!text) return null;
  const parts = [];
  const pattern = /https?:\/\/[^\s<>'"]+/gi;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    let url = match[0];
    let trailing = "";
    while (url.length > 0 && /[.,;:!?)\]]$/.test(url)) {
      trailing = url.slice(-1) + trailing;
      url = url.slice(0, -1);
    }

    if (SAFE_HTTP_URL.test(url)) {
      parts.push(
        <a key={`${match.index}-${url}`} href={url} target="_blank" rel="noreferrer noopener" className="cli-link">
          {url}
        </a>
      );
    } else {
      parts.push(url);
    }
    if (trailing) parts.push(trailing);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function makeIntroEntries() {
  return [
    {
      id: "intro",
      kind: "intro",
      text: "type 'help' for commands, or ask in plain English.",
      commands: QUICK_COMMANDS,
      note: "don't enter private info"
    }
  ];
}

export default function ChatTerminal() {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState(makeIntroEntries);
  const [input, setInput] = useState("");
  const [cmdHistory, setCmdHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [draft, setDraft] = useState("");
  const [chatHistory, setChatHistory] = useState([]); // real user/assistant chat turns only
  const [streaming, setStreaming] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [viewportStyle, setViewportStyle] = useState(null);

  const nextIdRef = useRef(1);
  const abortRef = useRef(null);
  const triggerRef = useRef(null);
  const inputRef = useRef(null);
  const bodyRef = useRef(null);
  const previousFocusRef = useRef(null);
  const activeStreamIdRef = useRef(null);

  const newId = () => {
    const id = `e-${nextIdRef.current}`;
    nextIdRef.current += 1;
    return id;
  };

  const scrollToBottom = useCallback(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    if (open) scrollToBottom();
  }, [entries, open, scrollToBottom]);

  const cancelStream = useCallback((markCancelled = false) => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    const streamId = activeStreamIdRef.current;
    activeStreamIdRef.current = null;
    setStreaming(false);

    if (markCancelled && streamId) {
      setEntries((prev) =>
        prev.map((entry) =>
          entry.id === streamId && entry.streaming
            ? { ...entry, streaming: false, cancelled: true, text: entry.text || "^C cancelled" }
            : entry
        )
      );
      setAnnouncement("Reply cancelled.");
    }
  }, []);

  const closeTerminal = useCallback(() => {
    cancelStream(false);
    setOpen(false);
  }, [cancelStream]);

  const openTerminal = useCallback(() => {
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, []);

  // Move focus into terminal on open and restore on close.
  useEffect(() => {
    if (open) {
      const id = requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
    const returnTarget =
      previousFocusRef.current && document.contains(previousFocusRef.current)
        ? previousFocusRef.current
        : triggerRef.current;
    if (returnTarget && document.contains(returnTarget)) {
      returnTarget.focus();
    }
    previousFocusRef.current = null;
    return undefined;
  }, [open]);

  // Global backtick shortcut to open/toggle terminal (not while typing in form fields).
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "`" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (isEditableTarget(event.target)) return;
        event.preventDefault();
        if (open) {
          inputRef.current?.focus();
        } else {
          openTerminal();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, openTerminal]);

  // Keep mobile terminal fitted above software keyboard using visualViewport.
  useEffect(() => {
    if (!open || !window.visualViewport) {
      setViewportStyle(null);
      return undefined;
    }

    const update = () => {
      if (window.innerWidth > 640) {
        setViewportStyle(null);
        return;
      }
      const vv = window.visualViewport;
      setViewportStyle({
        height: `${Math.round(vv.height)}px`,
        top: `${Math.round(vv.offsetTop)}px`
      });
    };

    update();
    window.visualViewport.addEventListener("resize", update);
    window.visualViewport.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      window.visualViewport.removeEventListener("resize", update);
      window.visualViewport.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [open]);

  // Cancel any in-flight stream on unmount.
  useEffect(() => () => abortRef.current?.abort(), []);

  const clearTerminal = useCallback(() => {
    cancelStream(false);
    setEntries(makeIntroEntries());
    setChatHistory([]);
    setAnnouncement("Terminal cleared.");
  }, [cancelStream]);

  const sendToAi = useCallback(
    async (question, historySnapshot, rawCommandText) => {
      const trimmed = question.trim();
      if (!trimmed) return;
      if (trimmed.length > USER_MAX_CHARS) {
        const msg = `Message too long (${trimmed.length}/${USER_MAX_CHARS} chars).`;
        setEntries((prev) => [...prev, { id: newId(), kind: "error", text: msg }]);
        setAnnouncement(msg);
        return;
      }

      cancelStream(false);

      const streamId = newId();
      activeStreamIdRef.current = streamId;
      const controller = new AbortController();
      abortRef.current = controller;
      setStreaming(true);

      setEntries((prev) => [
        ...prev,
        { id: streamId, kind: "reply", text: "", streaming: true }
      ]);

      const markError = (message, partialText = "") => {
        setEntries((prev) =>
          prev.map((entry) =>
            entry.id === streamId
              ? {
                  ...entry,
                  kind: "error",
                  streaming: false,
                  partial: partialText,
                  text: message,
                  retry: { question: trimmed, historySnapshot, rawCommandText }
                }
              : entry
          )
        );
        setAnnouncement(message);
      };

      let accumulated = "";
      let completed = false;
      let streamError = "";

      try {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            history: historySnapshot.slice(-MAX_CHAT_HISTORY)
          }),
          signal: controller.signal
        });

        if (!response.ok) {
          let errMsg = "Could not reach the AI. Try again.";
          try {
            const payload = await response.json();
            if (typeof payload?.error === "string" && payload.error.trim()) {
              errMsg = payload.error.trim();
            }
          } catch {
            // keep default error text
          }
          markError(errMsg);
          return;
        }

        if (!response.body) {
          markError("Empty response from server. Try again.");
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handleLine = (rawLine) => {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) return;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr) return;
          try {
            const event = JSON.parse(payloadStr);
            if (typeof event?.t === "string") {
              accumulated += event.t;
              const snapshot = accumulated;
              setEntries((prev) =>
                prev.map((entry) => (entry.id === streamId ? { ...entry, text: snapshot } : entry))
              );
            } else if (typeof event?.error === "string") {
              streamError = event.error;
            } else if (event?.done === true) {
              completed = true;
            }
          } catch {
            // ignore malformed event chunks
          }
        };

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const rawLine of lines) {
            handleLine(rawLine);
          }
        }
        if (buffer.trim()) handleLine(buffer);

        if (controller.signal.aborted) return;

        if (streamError) {
          markError(streamError, accumulated);
          return;
        }
        if (!completed || !accumulated.trim()) {
          markError("The reply was interrupted. Try again.", accumulated);
          return;
        }

        setEntries((prev) =>
          prev.map((entry) =>
            entry.id === streamId ? { ...entry, streaming: false, text: accumulated } : entry
          )
        );
        setChatHistory((prev) => [
          ...prev.slice(-(MAX_CHAT_HISTORY - 2)),
          { role: "user", content: trimmed },
          { role: "assistant", content: accumulated }
        ]);
        setAnnouncement(accumulated);
      } catch (error) {
        if (controller.signal.aborted) return;
        markError("Network error. Check your connection and retry.", accumulated);
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          activeStreamIdRef.current = null;
          setStreaming(false);
        }
      }
    },
    [cancelStream]
  );

  const executeInput = useCallback(
    (rawValue) => {
      const text = rawValue.trim();
      if (!text) return;

      setCmdHistory((prev) => (prev[prev.length - 1] === text ? prev : [...prev.slice(-49), text]));
      setHistoryIndex(-1);
      setDraft("");
      setInput("");

      const result = runCommand(text);
      if (result.action === "noop") return;

      if (result.action === "clear") {
        clearTerminal();
        return;
      }
      if (result.action === "exit") {
        closeTerminal();
        return;
      }

      setEntries((prev) => [...prev, { id: newId(), kind: "cmd", text }]);

      if (result.action === "local") {
        setEntries((prev) => [
          ...prev,
          {
            id: newId(),
            kind: result.tone === "error" ? "error" : "local",
            lines: result.lines,
            links: result.links,
            commands: result.commands
          }
        ]);
        if (result.announce) setAnnouncement(result.announce);
        return;
      }

      if (result.action === "chat") {
        sendToAi(result.question, chatHistory, text);
      }
    },
    [chatHistory, clearTerminal, closeTerminal, sendToAi]
  );

  const handleRetry = useCallback(
    (retryData) => {
      if (!retryData || streaming) return;
      sendToAi(retryData.question, retryData.historySnapshot, retryData.rawCommandText);
      inputRef.current?.focus();
    },
    [sendToAi, streaming]
  );

  const handleKeyDown = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeTerminal();
      return;
    }

    if (event.ctrlKey && !event.metaKey && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "l") {
        event.preventDefault();
        clearTerminal();
        return;
      }
      if (key === "c") {
        if (streaming) {
          event.preventDefault();
          cancelStream(true);
          return;
        }
        const selection = window.getSelection()?.toString();
        if (!selection && input) {
          event.preventDefault();
          setEntries((prev) => [...prev, { id: newId(), kind: "cmd", text: `${input}^C` }]);
          setInput("");
          setHistoryIndex(-1);
          setDraft("");
        }
        return;
      }
    }

    if (event.key === "ArrowUp") {
      if (cmdHistory.length === 0) return;
      event.preventDefault();
      if (historyIndex === -1) {
        setDraft(input);
        const nextIdx = cmdHistory.length - 1;
        setHistoryIndex(nextIdx);
        setInput(cmdHistory[nextIdx]);
      } else if (historyIndex > 0) {
        const nextIdx = historyIndex - 1;
        setHistoryIndex(nextIdx);
        setInput(cmdHistory[nextIdx]);
      }
      return;
    }

    if (event.key === "ArrowDown") {
      if (historyIndex === -1) return;
      event.preventDefault();
      if (historyIndex < cmdHistory.length - 1) {
        const nextIdx = historyIndex + 1;
        setHistoryIndex(nextIdx);
        setInput(cmdHistory[nextIdx]);
      } else {
        setHistoryIndex(-1);
        setInput(draft);
      }
      return;
    }

    if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      const completed = autocompleteInput(input);
      if (!completed) return; // let Tab move focus normally when nothing to complete
      event.preventDefault();
      if (completed.value !== undefined) {
        setInput(completed.value);
      } else if (completed.matches?.length) {
        setEntries((prev) => [
          ...prev,
          { id: newId(), kind: "local", lines: [completed.matches.join("  ")] }
        ]);
      }
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    executeInput(input);
  };

  const handleCommandClick = (cmd) => {
    executeInput(cmd);
    inputRef.current?.focus();
  };

  return (
    <>
      {!open && (
        <button
          ref={triggerRef}
          type="button"
          className="cli-trigger"
          onClick={openTerminal}
          aria-label="Open ask astrilo terminal"
          aria-expanded={open}
        >
          <span className="p">&gt;</span> ask astrilo
        </button>
      )}

      {open && (
        <section
          className="cli-panel"
          style={viewportStyle || undefined}
          role="dialog"
          aria-label="ask astrilo terminal"
        >
          <header className="cli-head">
            <span className="cli-title">
              <span className="p">&gt;</span> ask astrilo
            </span>
            <div className="cli-head-actions">
              {streaming && (
                <button type="button" className="cli-head-btn" onClick={() => cancelStream(true)}>
                  stop
                </button>
              )}
              <button
                type="button"
                className="cli-head-btn"
                onClick={closeTerminal}
                aria-label="Close terminal"
              >
                close [esc]
              </button>
            </div>
          </header>

          <div className="cli-body" ref={bodyRef} onClick={() => {
            if (!window.getSelection()?.toString()) inputRef.current?.focus();
          }}>
            {entries.map((entry) => {
              if (entry.kind === "intro") {
                return (
                  <div key={entry.id} className="cli-entry cli-intro">
                    <p>{entry.text}</p>
                    <div className="cli-chips">
                      {entry.commands.map((cmd) => (
                        <button key={cmd} type="button" className="cli-chip" onClick={() => handleCommandClick(cmd)}>
                          {cmd}
                        </button>
                      ))}
                    </div>
                    <p className="cli-note">{entry.note}</p>
                  </div>
                );
              }

              if (entry.kind === "cmd") {
                return (
                  <div key={entry.id} className="cli-entry cli-cmd">
                    <span className="cli-prompt-inline">visitor@astrilo:~$</span> {entry.text}
                  </div>
                );
              }

              if (entry.kind === "local") {
                return (
                  <div key={entry.id} className="cli-entry cli-local">
                    {entry.lines?.map((line, idx) => (
                      <p key={idx} className="cli-pre">
                        <SafeText text={line} />
                      </p>
                    ))}
                    {entry.links?.length > 0 && (
                      <div className="cli-links">
                        {entry.links
                          .filter((link) => isSafeHref(link.href, link.internal))
                          .map((link) => (
                            <a
                              key={link.href}
                              href={link.href}
                              target={link.href.startsWith("mailto:") ? undefined : "_blank"}
                              rel={link.href.startsWith("mailto:") ? undefined : "noreferrer noopener"}
                              className="cli-link"
                            >
                              {link.label}
                            </a>
                          ))}
                      </div>
                    )}
                    {entry.commands?.length > 0 && (
                      <div className="cli-chips">
                        {entry.commands.map((cmd) => (
                          <button key={cmd} type="button" className="cli-chip" onClick={() => handleCommandClick(cmd)}>
                            {cmd}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              if (entry.kind === "error") {
                return (
                  <div key={entry.id} className="cli-entry">
                    {entry.partial && (
                      <p className="cli-partial">
                        <SafeText text={entry.partial} /> <span className="cli-interrupted">[interrupted]</span>
                      </p>
                    )}
                    <p className="cli-error-line">
                      <span>{entry.text}</span>
                      {entry.retry && (
                        <button
                          type="button"
                          className="cli-retry"
                          onClick={() => handleRetry(entry.retry)}
                          disabled={streaming}
                        >
                          retry
                        </button>
                      )}
                    </p>
                  </div>
                );
              }

              return (
                <div key={entry.id} className={`cli-entry cli-reply${entry.cancelled ? " cancelled" : ""}`}>
                  <p className="cli-pre">
                    {entry.text ? (
                      <SafeText text={entry.text} />
                    ) : entry.streaming ? (
                      <span className="cli-thinking">thinking...</span>
                    ) : null}
                    {entry.streaming && <span className="cli-caret" aria-hidden="true" />}
                  </p>
                </div>
              );
            })}
          </div>

          <form className="cli-input-row" onSubmit={handleSubmit}>
            <label htmlFor="cli-input" className="cli-prompt">
              visitor@astrilo:~$
            </label>
            <input
              id="cli-input"
              ref={inputRef}
              type="text"
              className="cli-input"
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                if (historyIndex !== -1) setHistoryIndex(-1);
              }}
              onKeyDown={handleKeyDown}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-label="Terminal command or question"
              placeholder={streaming ? "Ctrl+C to cancel" : "type a command or ask"}
            />
          </form>

          <div className="sr-only" aria-live="polite" aria-atomic="true">
            {announcement}
          </div>
        </section>
      )}
    </>
  );
}
