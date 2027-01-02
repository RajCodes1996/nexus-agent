"use client";
import { useEffect, useState } from "react";
import Markdown from "react-markdown";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const STAGES = { plan: "Plan", search: "Search", synthesize: "Synthesize", verify: "Verify" };
const IDEAS = [
  "Small language models on edge devices",
  "RAG compared with long-context LLMs",
  "Multi-agent orchestration frameworks",
];
const safe = (url) => (/^https?:\/\//i.test(url) ? url : undefined);

function Typed({ text, children }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    const timer = setInterval(() => setN((x) => (x >= text.length ? x : x + 3)), 16);
    return () => clearInterval(timer);
  }, [text]);
  return children(text.slice(0, n));
}

export default function Home() {
  const [topic, setTopic] = useState("");
  const [provider, setProvider] = useState("gemini");
  const [quota, setQuota] = useState(null);
  const [stage, setStage] = useState("");
  const [report, setReport] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [focus, setFocus] = useState(0);
  const [panel, setPanel] = useState(false);
  const [theme, setTheme] = useState("dark");

  const loadQuota = () =>
    fetch(API + "/limits").then((r) => r.json()).then(setQuota, () => setQuota(false));

  useEffect(() => {
    loadQuota();
    try {
      setHistory(JSON.parse(localStorage.getItem("nexus-history")) || []);
      applyTheme(localStorage.getItem("nexus-theme") || "dark");
    } catch {}
  }, []);

  function applyTheme(next) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("nexus-theme", next); } catch {}
  }

  function remember(list) {
    setHistory(list);
    try { localStorage.setItem("nexus-history", JSON.stringify(list)); } catch {}
  }

  function open(item, message = "") {
    setReport(item); setNotice(message); setError(""); setFocus(0); setPanel(false);
  }

  function cite(n) {
    setFocus(n); setPanel(true);
    setTimeout(() => document.getElementById(`s-${n}`)?.scrollIntoView({ block: "nearest" }), 50);
  }

  async function run(text) {
    const q = text.trim();
    if (q.length < 3 || stage) return;
    const old = history.find((h) => h.topic.toLowerCase() === q.toLowerCase());
    if (old) return open(old, "Already researched. Showing your saved report, so no run was used.");
    setStage("plan"); setReport(null); setError(""); setNotice("");
    try {
      const res = await fetch(API + "/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic: q, provider: quota?.providers?.includes(provider) ? provider : "gemini" }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(typeof data.detail === "string" ? data.detail : "Request failed.");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "", done = false;
      while (!done) {
        const chunk = await reader.read();
        done = chunk.done;
        buffer += decoder.decode(chunk.value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          const event = JSON.parse(line);
          if (event.stage) setStage(event.stage);
          if (event.error) throw new Error(event.error);
          if (event.result) {
            open(event.result);
            remember([event.result, ...history].slice(0, 3));
          }
        }
      }
    } catch (e) {
      setError(e.message === "Failed to fetch" ? "Cannot reach the server. It may be waking up." : e.message);
    }
    setStage("");
    loadQuota();
  }

  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([report.markdown], { type: "text/markdown" }));
    link.download = "nexus-report.md";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const active = Object.keys(STAGES).indexOf(stage);

  return (
    <div className="shell">
      <header>
        <button className="brand" disabled={!!stage} onClick={() => { open(null); setTopic(""); }}>⚡ NEXUS</button>
        <span className={quota ? "status on" : "status"}>{quota ? "Online" : quota === false ? "Offline" : "Connecting"}</span>
        <button className="ghost" onClick={() => applyTheme(theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? "☀️ Light" : "🌙 Dark"}
        </button>
      </header>

      {history.length > 0 && (
        <div className="bar">
          {history.map((h) => (
            <button key={h.topic} className={h.topic === report?.topic ? "ghost current" : "ghost"} disabled={!!stage} onClick={() => open(h)}>{h.topic}</button>
          ))}
          <button className="ghost danger" disabled={!!stage} onClick={() => { if (confirm("Clear all saved reports?")) { remember([]); open(null); } }}>Clear history</button>
        </div>
      )}

      <div className={report ? "body split" : "body"}>
        <main>
          {!report && !stage && (
            <div className="hero">
              <i>⚡</i>
              <h1>NEXUS Research</h1>
              <p>Ask a question. Watch the agent plan, search the web and cite its sources.</p>
              <p className="byline">Developed by <b>Rajarshi Yadav</b></p>
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); run(topic); }}>
            <input aria-label="Research question" maxLength={300} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="What should I research?" />
            {quota?.providers?.length > 1 && (
              <select aria-label="Model" value={provider} onChange={(e) => setProvider(e.target.value)}>
                <option value="gemini">Gemini</option>
                <option value="ollama">Ollama</option>
              </select>
            )}
            <button className="go" disabled={!!stage || topic.trim().length < 3}>Research</button>
          </form>

          {quota && <p className="quota">Free demo: {quota.left} of {quota.max} research runs left today</p>}
          {!report && !stage && (
            <div className="chips">
              {IDEAS.map((idea) => <button key={idea} className="ghost" onClick={() => setTopic(idea)}>{idea}</button>)}
            </div>
          )}

          {stage && (
            <ol className="steps" role="status">
              {Object.entries(STAGES).map(([key, label], i) => (
                <li key={key} className={i < active ? "done" : i === active ? "live" : ""}><span>{i < active ? "✓" : i + 1}</span>{label}</li>
              ))}
            </ol>
          )}

          {notice && <p className="notice">{notice}</p>}
          {error && <p className="notice danger" role="alert">{error}</p>}

          {report && (
            <article>
              <h2>{report.topic}</h2>
              <Typed text={report.analysis}>
                {(text) => (
                  <Markdown components={{ a: ({ href, children }) => href?.startsWith("#s-")
                    ? <button className="cite" onClick={() => cite(Number(href.slice(3)))}>{children}</button>
                    : <a href={href} target="_blank" rel="noreferrer">{children}</a> }}>
                    {text.replace(/\[(\d+)\]/g, "[$1](#s-$1)")}
                  </Markdown>
                )}
              </Typed>
              {report.invalid.length > 0 && <p className="notice danger">Unverified citations: {report.invalid.join(", ")}</p>}
              <h3>Research plan</h3>
              <ul>{report.questions.map((q) => <li key={q}>{q}</li>)}</ul>
              <div className="chips">
                {Object.entries(report.timings).map(([k, v]) => <small key={k}>{k.replaceAll("_", " ")} {v}s</small>)}
              </div>
              <div className="chips">
                <button className="go" onClick={download}>Download report</button>
                <button className="ghost" onClick={() => setPanel(true)}>{report.sources.length} sources</button>
              </div>
            </article>
          )}
        </main>

        {report && (
          <aside className={panel ? "open" : ""}>
            <button className="ghost close" onClick={() => setPanel(false)}>Close</button>
            <h3>Sources</h3>
            {report.sources.map((s, i) => (
              <div key={i} id={`s-${i + 1}`} className={focus === i + 1 ? "card current" : "card"}>
                <b>{i + 1}</b>
                <a href={safe(s.url)} target="_blank" rel="noreferrer">{s.title || s.url}</a>
                <p>{s.content?.slice(0, 220)}</p>
              </div>
            ))}
          </aside>
        )}
      </div>
    </div>
  );
}
