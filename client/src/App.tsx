import { useEffect, useRef, useState } from "react";
import {
  Package,
  MessageSquare,
  LayoutDashboard,
  Send,
  Mic,
  Download,
  Plus,
  BookOpen,
  Check,
  Copy,
  Search,
  RefreshCw,
  Phone,
  FileSpreadsheet,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, money, download } from "./lib/api";
import type {
  Message,
  Product,
  Reply,
  Settings,
  User,
  Quote,
} from "./lib/types";
const quotePdf = async (
  ...args: Parameters<typeof import("./lib/pdf").quotePdf>
) => (await import("./lib/pdf")).quotePdf(...args);
const transcriptPdf = async (
  ...args: Parameters<typeof import("./lib/pdf").transcriptPdf>
) => (await import("./lib/pdf")).transcriptPdf(...args);
import { csvExport, parseCsv, columns } from "./lib/csv";
const chips = [
  "Price for 15 packs of 150ml paper cups?",
  "Are 3-ply shipping boxes in stock?",
  "Quote for 6 packs of BOPP tape",
  "500 cups ka rate batao (150ml)",
  "Do you deliver outside the city?",
];
const defaults: Settings = {
  shop_name: "Prakash Packaging",
  city: "",
  address: "",
  whatsapp_number: "",
  business_hours: "Monday–Saturday, 10 AM–8 PM",
  price_note: "Sample catalog · Prices per pack",
  quote_validity_days: 7,
  widget_allowed_origins: [],
};
function readChat(): Message[] {
  try {
    return JSON.parse(sessionStorage.getItem("sqb-chat") || "[]");
  } catch {
    return [];
  }
}
export default function App() {
  const embed = location.pathname === "/embed";
  const [tab, setTab] = useState(
    location.hash === "#admin" && !embed ? "admin" : "chat",
  );
  const [settings, setSettings] = useState(defaults),
    [products, setProducts] = useState<Product[]>([]),
    [messages, setMessages] = useState<Message[]>(readChat),
    [input, setInput] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [online, setOnline] = useState(navigator.onLine),
    [search, setSearch] = useState(""),
    [drawer, setDrawer] = useState(false),
    [toast, setToast] = useState(""),
    [install, setInstall] = useState<Event | null>(null),
    [speechLang, setSpeechLang] = useState("en-IN");
  const request = useRef<AbortController | null>(null),
    bottom = useRef<HTMLDivElement>(null);
  const notify = (s: string) => {
    setToast(s);
    setTimeout(() => setToast(""), 4000);
  };
  async function refresh(signal?: AbortSignal) {
    const [s, p] = await Promise.all([
      api<Settings>("/settings", "GET", undefined, signal),
      api<Product[]>("/products", "GET", undefined, signal),
    ]);
    setSettings(s);
    setProducts(p);
  }
  useEffect(() => {
    const c = new AbortController();
    refresh(c.signal).catch((e) => {
      if (e.name !== "AbortError") setError(e.message);
    });
    const on = () => setOnline(navigator.onLine);
    const ins = (e: Event) => {
      e.preventDefault();
      setInstall(e);
    };
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    window.addEventListener("beforeinstallprompt", ins);
    return () => {
      c.abort();
      request.current?.abort();
      window.removeEventListener("online", on);
      window.removeEventListener("offline", on);
      window.removeEventListener("beforeinstallprompt", ins);
    };
  }, []);
  useEffect(() => {
    sessionStorage.setItem("sqb-chat", JSON.stringify(messages));
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);
  async function send(text = input) {
    if (!text.trim() || busy || !online) return;
    const history = messages
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    setMessages((m) => [
      ...m,
      { role: "user", content: text, at: new Date().toISOString() },
    ]);
    setInput("");
    setBusy(true);
    setError("");
    request.current = new AbortController();
    try {
      const result = await api<Reply>(
        "/chat",
        "POST",
        { message: text, history, channel: embed ? "widget" : "web" },
        request.current.signal,
      );
      setMessages((m) => [
        ...m,
        {
          role: "assistant",
          content: result.reply,
          result,
          at: new Date().toISOString(),
        },
      ]);
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setError((e as Error).message);
        setInput(text);
      }
    } finally {
      setBusy(false);
    }
  }
  function voice() {
    type Recognition = {
      lang: string;
      onresult: (e: { results: { 0: { 0: { transcript: string } } } }) => void;
      onerror: () => void;
      start: () => void;
    };
    const Speech =
      (
        window as unknown as {
          SpeechRecognition?: new () => Recognition;
          webkitSpeechRecognition?: new () => Recognition;
        }
      ).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => Recognition })
        .webkitSpeechRecognition;
    if (!Speech) {
      notify("Voice input is not supported in this browser.");
      return;
    }
    const r = new Speech();
    r.lang = speechLang;
    r.onresult = (e) => setInput(e.results[0][0].transcript);
    r.onerror = () =>
      notify("Voice input could not start. Check microphone permission.");
    r.start();
  }
  function changeTab(t: string) {
    setTab(t);
    location.hash = t;
    if (t === "chat") refresh().catch(() => {});
  }
  return (
    <div className={embed ? "app embedded" : "app"}>
      {!embed && (
        <header className="header">
          <a className="brand" href="#chat" onClick={() => changeTab("chat")}>
            <span className="brand-icon">
              <Package size={24} />
            </span>
            <span>
              Smart Quote<span className="brand-light"> Bot</span>
              <small>
                {settings.shop_name}
              </small>
            </span>
          </a>
          <div className="header-right">
            <span className="demo-tag">Sample shop</span>
            {install && (
              <button
                onClick={async () => {
                  await (
                    install as Event & { prompt: () => Promise<void> }
                  ).prompt();
                  setInstall(null);
                }}
              >
                Install app
              </button>
            )}
          </div>
        </header>
      )}
      {!embed && (
        <nav className="topnav">
          <button
            className={tab === "chat" ? "active" : ""}
            onClick={() => changeTab("chat")}
          >
            <MessageSquare size={17} />
            Customer Chat
          </button>
          <button
            className={tab === "admin" ? "active" : ""}
            onClick={() => changeTab("admin")}
          >
            <LayoutDashboard size={17} />
            Owner Workspace
          </button>
          <span className="nav-note">
            <Check size={15} /> Prices calculated from the catalog
          </span>
        </nav>
      )}
      {!online && (
        <div className="notice">
          You're offline. Cached catalog prices may be outdated. Chat needs
          internet.
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {tab === "admin" && !embed ? (
        <Admin
          settings={settings}
          products={products}
          refresh={refresh}
          notify={notify}
        />
      ) : (
        <main className="customer">
          <section className="intro">
            <div>
              <p className="eyebrow">YOUR PACKAGING DESK, ALWAYS READY</p>
              <h1>
                A clear quote.
                <br />
                <span>In a few words.</span>
              </h1>
              <p>
                Tell us what you need. We’ll find the right packs,
                <br className="desktop" /> apply wholesale rates, and do the
                maths.
              </p>
            </div>
            <div className="intro-detail">
              <span className="mini-icon">
                <Package size={28} />
              </span>
              <strong>Small orders. Big plans.</strong>
              <span>Cups, carry bags, tape & more.</span>
              <button
                className="text-button"
                onClick={() => setDrawer(!drawer)}
              >
                Browse price list <BookOpen size={16} />
              </button>
            </div>
          </section>
          <div className="chat-layout">
            <section className="chat-card">
              <div className="chat-heading">
                <span className="assistant-avatar">
                  <MessageSquare size={21} />
                </span>
                <div>
                  <strong>{settings.shop_name}</strong>
                  <small>Quotes & product questions</small>
                </div>
                <button
                  className="catalog-button"
                  onClick={() => setDrawer(!drawer)}
                >
                  Price list
                </button>
                <span className="status">Catalog connected</span>
              </div>
              <div className="chat-scroll">
                <article className="welcome">
                  <span className="eyebrow">NAMASTE</span>
                  <h2>What can we pack for you?</h2>
                  <p>
                    Ask for prices, quantities or stock.
                    {" You can ask about delivery and payment, too."}
                  </p>
                  <p className="muted">{settings.price_note}</p>
                  <div className="chips">
                    {chips
                      .slice(0, 5)
                      .map((c) => (
                        <button
                          key={c}
                          disabled={busy || !online}
                          onClick={() => send(c)}
                        >
                          {c}
                        </button>
                      ))}
                  </div>
                </article>
                {messages.map((m, i) => (
                  <article key={i} className={"message " + m.role}>
                    <div className="message-label">
                      {m.role === "user" ? "YOU" : "SMART QUOTE"}{" "}
                      <time>
                        {new Date(m.at).toLocaleTimeString("en-IN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    </div>
                    {m.result?.notice && (
                      <div className="basic-notice">{m.result.notice}</div>
                    )}
                    <div className="markdown">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          a: ({ href, children }) =>
                            href?.startsWith("https:") ? (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {children}
                              </a>
                            ) : (
                              <span>{children}</span>
                            ),
                        }}
                      >
                        {m.content}
                      </ReactMarkdown>
                    </div>
                    {m.result?.sources.map((s) => (
                      <details className="source" key={s.n}>
                        <summary>
                          <BookOpen size={14} /> {s.title} › {s.heading}
                        </summary>
                        <p>{s.snippet}</p>
                      </details>
                    ))}
                    {m.result && (
                      <div className="quote-actions">
                        <button
                          onClick={() =>
                            navigator.clipboard
                              .writeText(m.content)
                              .then(() => notify("Copied quote"))
                              .catch(() => notify("Copy unavailable"))
                          }
                        >
                          <Copy size={14} />
                          Copy
                        </button>
                        {!!m.result.quote?.lines.length && (
                          <button
                            onClick={() => quotePdf(m.result!.quote!, settings)}
                          >
                            <Download size={14} />
                            PDF quote
                          </button>
                        )}
                        {settings.whatsapp_number && (
                          <a
                            target="_blank"
                            rel="noopener noreferrer"
                            href={
                              "https://wa.me/" +
                              settings.whatsapp_number +
                              "?text=" +
                              encodeURIComponent(
                                (m.result.quote?.quote_code || "") +
                                  "\n" +
                                  m.content,
                              )
                            }
                          >
                            Send on WhatsApp
                          </a>
                        )}
                      </div>
                    )}
                    {!!m.result?.quote?.lines.length && !embed && (
                      <CallbackForm
                        code={m.result.quote.quote_code}
                        notify={notify}
                      />
                    )}
                  </article>
                ))}
                {busy && (
                  <p className="thinking" role="status">
                    Checking the catalog…
                  </p>
                )}
                <div ref={bottom} />
              </div>
              {error && (
                <div role="alert" className="error">
                  {error}{" "}
                  <button disabled={busy} onClick={() => send(input)}>
                    Retry
                  </button>
                </div>
              )}
              <form
                className="composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
              >
                <textarea
                  aria-label="Your quote request"
                  placeholder="Try ‘1000 cups 150ml aur 5 packs tape’"
                  value={input}
                  maxLength={1000}
                  disabled={busy || !online}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                />
                <div className="composer-bottom">
                  <span>{input.length}/1000 · English, Hinglish, Hindi</span>
                  <div>
                    <select
                      className="voice-language"
                      aria-label="Voice language"
                      value={speechLang}
                      onChange={(e) => setSpeechLang(e.target.value)}
                    >
                      <option value="en-IN">EN</option>
                      <option value="hi-IN">हिंदी</option>
                    </select>
                    <button
                      type="button"
                      className="icon-button"
                      title="Voice input uses your browser's speech service"
                      aria-label="Voice input"
                      onClick={voice}
                    >
                      <Mic size={19} />
                    </button>
                    <button
                      className="primary send"
                      disabled={busy || !online || !input.trim()}
                    >
                      <Send size={17} />
                      Get quote
                    </button>
                  </div>
                </div>
              </form>
            </section>
            <aside className="side">
              <div className="panel how">
                <p className="eyebrow">NO GUESSWORK</p>
                <h3>
                  The right rate.
                  <br />
                  Every time.
                </h3>
                <div>
                  <Check />
                  Prices from our catalog
                </div>
                <div>
                  <Check />
                  Wholesale slabs applied
                </div>
                <div>
                  <Check />
                  Pack quantities explained
                </div>
                <p>
                  Every total is calculated in code. Our assistant never sets
                  the price.
                </p>
              </div>
              <div className="panel">
                <p className="eyebrow">SHOP DETAILS</p>
                <h3>{settings.shop_name}</h3>
                <p>{settings.business_hours}</p>
                <p className="muted">{settings.city}</p>
                <small>
                  Catalog updated{" "}
                  {products[0]?.updated_at
                    ? new Date(products[0].updated_at).toLocaleDateString(
                        "en-IN",
                      )
                    : "today"}
                </small>
              </div>
              <div className="session-actions">
                <button
                  onClick={() =>
                    download(
                      "quote-chat.txt",
                      messages
                        .map((m) => m.role + ": " + m.content)
                        .join("\n\n"),
                    )
                  }
                >
                  Download chat (.txt)
                </button>
                <button onClick={() => transcriptPdf(messages)}>
                  Download chat (.pdf)
                </button>
                <button
                  onClick={() => {
                    if (confirm("Start a new chat?")) setMessages([]);
                  }}
                >
                  New chat
                </button>
              </div>
            </aside>
          </div>
          <div className="mobile-tools">
            <button
              onClick={() =>
                download(
                  "quote-chat.txt",
                  messages.map((m) => m.role + ": " + m.content).join("\n\n"),
                )
              }
            >
              Download chat
            </button>
            <button
              onClick={() => {
                if (confirm("Start a new chat?")) setMessages([]);
              }}
            >
              New chat
            </button>
          </div>
          {drawer && (
            <section className="panel price-list">
              <div className="row">
                <h2>Price list</h2>
                <button onClick={() => setDrawer(false)}>Close</button>
              </div>
              <label className="search">
                <Search size={18} />
                <input
                  placeholder="Search products or aliases"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <ProductTable
                products={products.filter((p) =>
                  (p.item_name + " " + p.aliases)
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )}
              />
            </section>
          )}
        </main>
      )}
      {!embed && (
        <footer>
          <Package size={16} /> Smart Quote Bot{" "}
          <span>The AI understands. The code calculates.</span>
        </footer>
      )}
    </div>
  );
}
function ProductTable({
  products,
  actions,
}: {
  products: Product[];
  actions?: (p: Product) => React.ReactNode;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Product / pack</th>
            <th>Retail</th>
            <th>Wholesale</th>
            <th>Stock</th>
            {actions && <th>Actions</th>}
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id}>
              <td>
                <strong>{p.item_name}</strong>
                <small>{p.pack_size}</small>
              </td>
              <td>₹{money(p.retail_price)}</td>
              <td>
                ₹{money(p.wholesale_price)}
                <small>from {p.min_wholesale_qty} packs</small>
              </td>
              <td>
                <span
                  className={
                    p.stock_status === "In Stock" ? "badge good" : "badge bad"
                  }
                >
                  {p.stock_status}
                </span>
              </td>
              {actions && <td>{actions(p)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
function Admin({
  settings,
  products,
  refresh,
  notify,
}: {
  settings: Settings;
  products: Product[];
  refresh: () => Promise<void>;
  notify: (s: string) => void;
}) {
  const [user, setUser] = useState<User | null>(null),
    [section, setSection] = useState("Catalog"),
    [register, setRegister] = useState(false),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<User>("/auth/me", "GET", undefined, c.signal)
      .then(setUser)
      .catch(() => {});
    const expired = () => setUser(null);
    window.addEventListener("session-expired", expired);
    return () => {
      c.abort();
      window.removeEventListener("session-expired", expired);
    };
  }, []);
  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (register) {
        await api("/auth/register", "POST", { email, password });
        setRegister(false);
        notify("Account request received. Sign in to continue.");
      } else
        setUser(await api<User>("/auth/login", "POST", { email, password }));
      setPassword("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const logout = async () => {
    try {
      await api("/auth/logout", "POST", {});
      setUser(null);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  if (!user)
    return (
      <main className="auth-page">
        <section className="panel auth-card">
          <span className="brand-icon">
            <Package />
          </span>
          <p className="eyebrow">OWNER WORKSPACE</p>
          <h1>{register ? "Set up your account" : "Welcome back."}</h1>
          <p>Manage your catalog and keep every quote current.</p>
          <form onSubmit={login}>
            <label>
              Email
              <input
                type="email"
                value={email}
                autoComplete="username"
                required
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                autoComplete={register ? "new-password" : "current-password"}
                required
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {register && (
              <small>
                At least 8 characters, one letter and one number. Avoid common
                passwords. The first registered account becomes the owner.
              </small>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button disabled={busy} className="primary">
              {busy ? "Please wait…" : register ? "Create account" : "Sign in"}
            </button>
          </form>
          {settings.allow_registration && (
            <button
              className="text-button"
              onClick={() => setRegister(!register)}
            >
              {register
                ? "Already have an account? Sign in"
                : "First time here? Create an account"}
            </button>
          )}
        </section>
      </main>
    );
  if (user.role !== "admin")
    return (
      <main className="panel">
        <h1>Owner access required</h1>
        <p>This account is not the shop owner.</p>
        <button onClick={logout}>Sign out</button>
      </main>
    );
  const tabs = ["Catalog", "Knowledge Base", "Demand Radar", "Activity", "Integrations", "Settings"];
  return (
    <main className="admin">
      <div className="admin-heading">
        <div>
          <p className="eyebrow">OWNER WORKSPACE</p>
          <h1>Your shop, up to date.</h1>
        </div>
        <button onClick={logout}>Sign out</button>
      </div>
      <nav className="subnav">
        {tabs.map((t) => (
          <button
            key={t}
            className={section === t ? "active" : ""}
            onClick={() => setSection(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      {error && <div className="error">{error}</div>}
      {section === "Catalog" ? (
        <Catalog products={products} refresh={refresh} notify={notify} />
      ) : section === "Settings" ? (
        <SettingsPanel settings={settings} refresh={refresh} notify={notify} />
      ) : (
        <ToolsPanel key={section} section={section} notify={notify} />
      )}
    </main>
  );
}
const empty: Omit<Product, "id"> = {
  item_name: "",
  pack_size: "",
  aliases: "",
  retail_price: 0,
  wholesale_price: 0,
  min_wholesale_qty: 10,
  stock_status: "In Stock",
};
function Catalog({
  products,
  refresh,
  notify,
}: {
  products: Product[];
  refresh: () => Promise<void>;
  notify: (s: string) => void;
}) {
  const [edit, setEdit] = useState<Product | Omit<Product, "id"> | null>(null),
    [preview, setPreview] = useState<ReturnType<typeof parseCsv> | null>(null),
    [mode, setMode] = useState("merge"),
    [backups, setBackups] = useState<string[]>([]),
    [filter, setFilter] = useState(""),
    [percent, setPercent] = useState(10),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const update = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      await refresh();
      setBackups(await api<string[]>("/admin/backups"));
      notify("Catalog updated");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    const c = new AbortController();
    api<string[]>("/admin/backups", "GET", undefined, c.signal)
      .then(setBackups)
      .catch(() => {});
    return () => c.abort();
  }, []);
  const fields = columns.filter((c) => c !== "stock_status");
  return (
    <>
      <div className="stats">
        <div>
          <small>CATALOG PRODUCTS</small>
          <strong>{products.length}</strong>
        </div>
        <div>
          <small>IN STOCK</small>
          <strong>
            {products.filter((p) => p.stock_status === "In Stock").length}
          </strong>
        </div>
        <div>
          <small>WHOLESALE READY</small>
          <strong>
            {products.filter((p) => p.wholesale_price < p.retail_price).length}
          </strong>
        </div>
      </div>
      <section className="panel">
        <div className="row">
          <div>
            <h2>Your catalog</h2>
            <p>Updates apply to the next customer quote.</p>
          </div>
          <button className="primary" onClick={() => setEdit({ ...empty })}>
            <Plus size={16} />
            Add product
          </button>
        </div>
        <div className="toolbar">
          <input
            aria-label="Search catalog"
            placeholder="Search catalog…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <button
            onClick={() =>
              download(
                "catalog.csv",
                csvExport(
                  products.map(({ id, created_at, updated_at, ...p }) => p),
                ),
                "text/csv",
              )
            }
          >
            Export CSV
          </button>
          <button
            onClick={() =>
              download(
                "catalog-template.csv",
                columns.join(",") +
                  "\n150ml Paper Cups,100 pcs/pack,60,48,10,In Stock,chai cup",
                "text/csv",
              )
            }
          >
            CSV template
          </button>
        </div>
        <ProductTable
          products={products.filter((p) =>
            p.item_name.toLowerCase().includes(filter.toLowerCase()),
          )}
          actions={(p) => (
            <div className="actions">
              <button onClick={() => setEdit(p)}>Edit</button>
              <button
                disabled={busy}
                onClick={() =>
                  update(() =>
                    api("/admin/products/" + p.id, "PATCH", {
                      stock_status:
                        p.stock_status === "In Stock"
                          ? "Out of Stock"
                          : "In Stock",
                    }),
                  )
                }
              >
                Toggle stock
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  if (
                    confirm(
                      "Delete " + p.item_name + "? A backup will be saved.",
                    )
                  )
                    update(() => api("/admin/products/" + p.id, "DELETE"));
                }}
              >
                Delete
              </button>
            </div>
          )}
        />
      </section>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {edit && (
        <section className="panel editor">
          <h2>{"id" in edit ? "Edit" : "Add"} product</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              update(async () => {
                const { id, created_at, updated_at, ...body } = edit as Product;
                await api(
                  "/admin/products" + (id ? "/" + id : ""),
                  id ? "PUT" : "POST",
                  body,
                );
                setEdit(null);
              });
            }}
          >
            <div className="form-grid">
              {fields.map((f) => (
                <label key={f}>
                  {f.replace(/_/g, " ")}
                  <input
                    required={f !== "aliases"}
                    type={
                      f.includes("price") || f.includes("qty")
                        ? "number"
                        : "text"
                    }
                    min="0"
                    step={f.includes("price") ? ".01" : "1"}
                    value={String(edit[f as keyof typeof edit] ?? "")}
                    onChange={(e) =>
                      setEdit({
                        ...edit,
                        [f]:
                          f.includes("price") || f.includes("qty")
                            ? Number(e.target.value)
                            : e.target.value,
                      })
                    }
                  />
                </label>
              ))}
              <label>
                Stock
                <select
                  value={edit.stock_status}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      stock_status: e.target.value as Product["stock_status"],
                    })
                  }
                >
                  <option>In Stock</option>
                  <option>Out of Stock</option>
                </select>
              </label>
            </div>
            <div className="actions">
              <button className="primary" disabled={busy}>
                Save product
              </button>
              <button type="button" onClick={() => setEdit(null)}>
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}
      <div className="two-col">
        <section className="panel">
          <h2>Import a price list</h2>
          <p>Preview and validate up to 1,000 rows before saving.</p>
          <input
            aria-label="Upload CSV"
            type="file"
            accept=".csv"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 2 * 1024 * 1024) {
                setError("CSV must be under 2 MB.");
                return;
              }
              setPreview(parseCsv(await f.text()));
            }}
          />
          {preview && (
            <>
              <p>
                {preview.rows.length} rows · {preview.errors.length} errors
              </p>
              {preview.errors.map((e, i) => (
                <p className="error" key={i}>
                  {e}
                </p>
              ))}
              <div className="table-wrap">
                <pre>{JSON.stringify(preview.rows.slice(0, 3), null, 2)}</pre>
              </div>
              <select
                aria-label="Import mode"
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="merge">Merge by name & pack</option>
                <option value="replace">Replace entire catalog</option>
              </select>
              <button
                disabled={
                  busy || !!preview.errors.length || !preview.rows.length
                }
                onClick={() => {
                  if (confirm(`${mode} ${preview.rows.length} products?`))
                    update(async () => {
                      await api("/admin/products/import", "POST", {
                        mode,
                        rows: preview.rows,
                      });
                      setPreview(null);
                    });
                }}
              >
                Import validated rows
              </button>
            </>
          )}
        </section>
        <section className="panel">
          <h2>Bulk prices & backups</h2>
          <label>
            Change both prices by (%)
            <input
              type="number"
              min="-50"
              max="100"
              value={percent}
              onChange={(e) => setPercent(Number(e.target.value))}
            />
          </label>
          <p>
            Example: ₹{products[0]?.retail_price} becomes ₹
            {money(
              Math.round(
                (products[0]?.retail_price || 0) * (1 + percent / 100) * 100,
              ) / 100,
            )}
            .
          </p>
          <button
            disabled={busy}
            onClick={() => {
              if (
                confirm(
                  `Change all retail and wholesale prices by ${percent}%?`,
                )
              )
                update(() =>
                  api("/admin/products/bulk-price", "POST", {
                    percent,
                    field: "both",
                  }),
                );
            }}
          >
            Apply price change
          </button>
          <h3>Recent backups</h3>
          {backups.length ? (
            backups.map((b) => (
              <div className="row" key={b}>
                <small>
                  {new Date(Number(b.match(/\d+/)?.[0])).toLocaleString(
                    "en-IN",
                  )}
                </small>
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Restore this catalog? Current products will be backed up.",
                      )
                    )
                      update(() =>
                        api("/admin/backups/" + b + "/restore", "POST", {}),
                      );
                  }}
                >
                  Restore
                </button>
              </div>
            ))
          ) : (
            <p className="muted">
              Backups appear after your first catalog change.
            </p>
          )}
        </section>
      </div>
    </>
  );
}
function CallbackForm({
  code,
  notify,
}: {
  code: string;
  notify: (s: string) => void;
}) {
  const [open, setOpen] = useState(false),
    [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [consent, setConsent] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false);
  if (done)
    return <p className="muted callback-done">Thanks! The shop will call you back.</p>;
  if (!open)
    return (
      <button className="callback-open" onClick={() => setOpen(true)}>
        <Phone size={14} /> Request a callback
      </button>
    );
  return (
    <form
      className="callback"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await api("/lead", "POST", { name, phone, quote_code: code, consent });
          setDone(true);
          notify("Callback requested");
        } catch (err) {
          setError(
            (err as Error).message
              .replace(/(^|; )\w+: /g, "$1")
              .replace(/; /g, " "),
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Your name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={60}
          autoComplete="name"
        />
      </label>
      <label>
        Phone number
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
          inputMode="tel"
          maxLength={20}
          autoComplete="tel"
        />
      </label>
      <label className="consent">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          required
        />
        The shop may call me about this quote
      </label>
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy}>
        {busy ? "Sending…" : "Request callback"}
      </button>
    </form>
  );
}
interface SheetState {
  configured: boolean;
  last_sync_at: string | null;
  last_sync_result: string | null;
  last_error: string | null;
}
function SheetStatus({ notify }: { notify: (s: string) => void }) {
  const [state, setState] = useState<SheetState | null>(null),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    api<SheetState>("/admin/sheets", "GET", undefined, c.signal)
      .then(setState)
      .catch(() => {});
    return () => c.abort();
  }, []);
  if (!state) return null;
  return (
    <div className="sheet-card">
      <h3>
        <FileSpreadsheet size={18} /> Google Sheet CRM
      </h3>
      {!state.configured ? (
        <p className="muted">
          Not connected. Follow SETUP.md “Google Sheet CRM” to log every quote
          and callback request in a Google Sheet and manage prices there.
        </p>
      ) : (
        <>
          <p>
            Connected. Quotes and callback requests are added to the Sheet, and
            price changes in its Products tab reach the bot within about a
            minute.
          </p>
          <p className="muted">
            Last sync:{" "}
            {state.last_sync_at
              ? new Date(state.last_sync_at).toLocaleString("en-IN") +
                " · " +
                (state.last_sync_result || "")
              : "not yet"}
          </p>
          {state.last_error && <p className="error">{state.last_error}</p>}
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                setState(await api<SheetState>("/admin/sheets/sync", "POST", {}));
                notify("Synced with Google Sheet");
              } catch (e) {
                notify((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <RefreshCw size={14} /> {busy ? "Syncing…" : "Sync prices now"}
          </button>
        </>
      )}
    </div>
  );
}
function SettingsPanel({
  settings,
  refresh,
  notify,
}: {
  settings: Settings;
  refresh: () => Promise<void>;
  notify: (s: string) => void;
}) {
  const [draft, setDraft] = useState(settings),
    [error, setError] = useState(""),
    [health, setHealth] = useState<unknown>(null);
  useEffect(() => {
    const c = new AbortController();
    api("/health", "GET", undefined, c.signal)
      .then(setHealth)
      .catch(() => {});
    return () => c.abort();
  }, []);
  return (
    <section className="panel">
      <h2>Shop settings</h2>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const { allow_registration, updated_at, ...body } = draft;
            await api("/settings", "PUT", body);
            await refresh();
            notify("Shop settings saved");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <div className="form-grid">
          {[
            "shop_name",
            "city",
            "address",
            "whatsapp_number",
            "business_hours",
            "price_note",
            "quote_validity_days",
          ].map((k) => (
            <label key={k}>
              {k.replace(/_/g, " ")}
              <input
                type={k === "quote_validity_days" ? "number" : "text"}
                value={String(draft[k as keyof Settings] ?? "")}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    [k]:
                      k === "quote_validity_days"
                        ? Number(e.target.value)
                        : e.target.value,
                  })
                }
              />
            </label>
          ))}
          <label>
            Allowed widget origins (one per line)
            <textarea
              value={draft.widget_allowed_origins.join("\n")}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  widget_allowed_origins: e.target.value
                    .split("\n")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
        </div>
        {error && <p className="error">{error}</p>}
        <button className="primary">Save settings</button>
      </form>
      <SheetStatus notify={notify} />
      <h3>AI & index status</h3>
      <pre>{JSON.stringify(health, null, 2)}</pre>
      <p className="muted">
        Configure provider credentials in server/.env and restart. Keys are
        never sent to this page.
      </p>
    </section>
  );
}
interface Doc {
  id: string;
  title: string;
  text: string;
  updated_at: string;
}
function ToolsPanel({
  section,
  notify,
}: {
  section: string;
  notify: (s: string) => void;
}) {
  const [data, setData] = useState<any>(null),
    [error, setError] = useState(""),
    [title, setTitle] = useState(""),
    [text, setText] = useState(""),
    [id, setId] = useState(""),
    [query, setQuery] = useState(""),
    [debug, setDebug] = useState<any>(null),
    [key, setKey] = useState(""),
    [days, setDays] = useState(7),
    [page, setPage] = useState(1),
    [scopes, setScopes] = useState<string[]>(["quote"]),
    [status, setStatus] = useState<any>(null);
  const path =
    section === "Knowledge Base"
      ? "/admin/kb"
      : section === "Demand Radar"
        ? "/admin/insights?days=" + days
        : section === "Activity"
          ? "/admin/audit?page=" + page
          : "/admin/api-keys";
  async function load(signal?: AbortSignal) {
    setData(await api(path, "GET", undefined, signal));
  }
  useEffect(() => {
    if (section === "Knowledge Base") {
      const c = new AbortController();
      api("/admin/rag/status", "GET", undefined, c.signal)
        .then(setStatus)
        .catch(() => {});
      return () => c.abort();
    }
  }, [section]);
  useEffect(() => {
    setData(null);
    setError("");
    const c = new AbortController();
    load(c.signal).catch((e) => {
      if (e.name !== "AbortError") setError(e.message);
    });
    return () => c.abort();
  }, [path]);
  async function run(fn: () => Promise<unknown>) {
    try {
      setError("");
      await fn();
      await load();
      notify("Saved");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {section === "Knowledge Base" ? (
        <>
          <section className="panel">
            <div className="row">
              <h2>Shop knowledge</h2>
              <button
                onClick={() => run(() => api("/admin/rag/reindex", "POST", {}))}
              >
                <RefreshCw size={15} />
                Re-index
              </button>
            </div>
            {status && (
              <div className="notice">
                {status.mode === "hybrid"
                  ? "Hybrid search"
                  : "Keyword-only mode"}{" "}
                · {status.total} documents · {status.embedded} embedded ·{" "}
                {status.pending} pending
                {status.last_error && <p>{status.last_error}</p>}
              </div>
            )}
            <p>
              These sample policies are illustrative. Edit them to match your
              shop before sharing.
            </p>
            {(data || []).map((d: Doc) => (
              <details key={d.id}>
                <summary>{d.title}</summary>
                <p className="preserve">{d.text}</p>
                <div className="actions">
                  <button
                    onClick={() => {
                      setId(d.id);
                      setTitle(d.title);
                      setText(d.text);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => {
                      if (confirm("Delete this document?"))
                        run(() => api("/admin/kb/" + d.id, "DELETE"));
                    }}
                  >
                    Delete
                  </button>
                </div>
              </details>
            ))}
            <h3>{id ? "Edit document" : "New document"}</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  await api(
                    "/admin/kb" + (id ? "/" + id : ""),
                    id ? "PUT" : "POST",
                    { title, text },
                  );
                  setTitle("");
                  setText("");
                  setId("");
                });
              }}
            >
              <label>
                Title
                <input
                  value={title}
                  required
                  maxLength={120}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <label>
                Markdown text
                <textarea
                  rows={8}
                  required
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              <button className="primary">Save document</button>
              {id && (
                <button
                  type="button"
                  onClick={() => {
                    setId("");
                    setTitle("");
                    setText("");
                  }}
                >
                  Cancel edit
                </button>
              )}
            </form>
            <h3>Upload TXT, Markdown or PDF (5 MB)</h3>
            <input
              aria-label="Upload knowledge document"
              type="file"
              accept=".txt,.md,.pdf"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const form = new FormData();
                  form.append("file", f);
                  run(() => api("/admin/kb/upload", "POST", form));
                }
              }}
            />
          </section>
          <section className="panel">
            <h2>Retrieval debugger</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  setDebug(await api("/admin/rag/debug", "POST", { query }));
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              <label>
                Search query
                <input
                  value={query}
                  required
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <button>Inspect retrieval</button>
            </form>
            {debug && (
              <>
                <p className="notice">
                  {debug.mode} ·{" "}
                  {debug.chunks.length
                    ? "Policy passages found; answer still requires grounding validation."
                    : "No policy passages found: would refuse policy question."}
                </p>
                {["products", "chunks"].map((kind) => (
                  <div key={kind} className="table-wrap">
                    <h3>
                      {kind === "products" ? "Products" : "Policy passages"}
                    </h3>
                    <table>
                      <thead>
                        <tr>
                          <th>Match</th>
                          <th>BM25 rank</th>
                          <th>Vector score</th>
                          <th>RRF score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {debug[kind].map((r: any) => (
                          <tr key={r.id}>
                            <td>
                              {r.product?.item_name || r.heading}
                              <small>{r.text}</small>
                            </td>
                            <td>{r.bm25Rank ?? "—"}</td>
                            <td>{r.vectorScore?.toFixed(4) ?? "—"}</td>
                            <td>{r.fusedScore.toFixed(4)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </>
            )}
          </section>
        </>
      ) : section === "Demand Radar" ? (
        <>
          <div className="toolbar">
            <h2>Demand Radar</h2>
            <select
              aria-label="Period"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              <option value={7}>Last 7 days</option>
              <option value={30}>Last 30 days</option>
            </select>
            <a className="button" href="/api/admin/insights/demand.csv">
              Export CSV
            </a>
            <button
              onClick={() => {
                if (confirm("Clear customer logs?"))
                  run(() => api("/admin/logs", "DELETE"));
              }}
            >
              Clear logs
            </button>
          </div>
          {data && (
            <>
              <div className="stats">
                <div>
                  <small>REQUESTS</small>
                  <strong>{data.quotes}</strong>
                </div>
                <div>
                  <small>QUOTED VALUE</small>
                  <strong>₹{money(data.total)}</strong>
                </div>
                <div>
                  <small>BASIC MODE / POLICY ANSWERS</small>
                  <strong>
                    {data.basic} / {data.kb}
                  </strong>
                </div>
              </div>
              <section className="panel">
                <h2>Customers asked for</h2>
                <p>Unmatched products and unanswered policy questions.</p>
                {data.demand.length ? (
                  data.demand.map((d: any) => (
                    <div className="row" key={d.text}>
                      <span>{d.text}</span>
                      <strong>{d.count} requests</strong>
                    </div>
                  ))
                ) : (
                  <p>No missed demand in this period.</p>
                )}
              </section>
              <section className="panel">
                <h2>Complaints and feedback</h2>
                <p>Unhappy messages from customers. Each one was offered a WhatsApp link to you.</p>
                {data.complaints?.length ? (
                  data.complaints.map((c: any) => (
                    <div className="log" key={c.id}>
                      <span>{c.text}</span>
                      <small>
                        {c.channel} · {new Date(c.at).toLocaleString("en-IN")}
                      </small>
                    </div>
                  ))
                ) : (
                  <p>No complaints in this period.</p>
                )}
              </section>
              <section className="panel">
                <h2>Callback requests</h2>
                <p>Customers who asked the shop to call them about a quote.</p>
                {data.leads?.length ? (
                  data.leads.map((l: any) => (
                    <div className="log" key={l.id}>
                      <span>
                        <strong>{l.name}</strong> · {l.phone} · ₹{money(l.total)}
                        {l.items ? " · " + l.items : ""}
                      </span>
                      <small>
                        {l.quote_code} · {new Date(l.at).toLocaleString("en-IN")}
                      </small>
                    </div>
                  ))
                ) : (
                  <p>No callback requests yet.</p>
                )}
              </section>
              <section className="panel">
                <h2>Recent conversations</h2>
                {data.logs.map((l: any) => (
                  <div className="log" key={l.id}>
                    <span>{l.message_masked}</span>
                    <small>
                      {l.channel} · {l.mode} ·{" "}
                      {new Date(l.created_at).toLocaleString("en-IN")}
                    </small>
                  </div>
                ))}
              </section>
            </>
          )}
        </>
      ) : section === "Activity" ? (
        <section className="panel">
          <h2>Activity</h2>
          {(data || []).map((a: any) => (
            <div className="log" key={a.id}>
              <strong>{a.action.replace(/_/g, " ")}</strong>
              <small>
                {a.target} · {new Date(a.at).toLocaleString("en-IN")}
              </small>
            </div>
          ))}
          <div className="actions">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span>Page {page}</span>
            <button
              disabled={!data || data.length < 50}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        </section>
      ) : (
        <>
          <section className="panel">
            <h2>Server API keys</h2>
            <p>Use only on your server. Never include a key in browser code.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  const r = await api<{ key: string }>(
                    "/admin/api-keys",
                    "POST",
                    { name: title, scopes },
                  );
                  setKey(r.key);
                  setTitle("");
                });
              }}
            >
              <label>
                Key name
                <input
                  value={title}
                  required
                  onChange={(e) => setTitle(e.target.value)}
                />
              </label>
              <fieldset>
                <legend>Key permissions</legend>
                {["quote", "ask", "catalog:read"].map((scope) => (
                  <label className="check-label" key={scope}>
                    <input
                      type="checkbox"
                      checked={scopes.includes(scope)}
                      onChange={(e) =>
                        setScopes(
                          e.target.checked
                            ? [...scopes, scope]
                            : scopes.filter((s) => s !== scope),
                        )
                      }
                    />
                    {scope}
                  </label>
                ))}
              </fieldset>
              <button disabled={!scopes.length}>Create API key</button>
            </form>
            {key && (
              <div className="notice">
                <strong>Copy now. This key is shown only once.</strong>
                <code>{key}</code>
                <button
                  onClick={() =>
                    navigator.clipboard
                      .writeText(key)
                      .then(() => notify("Key copied"))
                  }
                >
                  Copy key
                </button>
                <button onClick={() => setKey("")}>Hide</button>
              </div>
            )}
            {(data || []).map((k: any) => (
              <div className="row" key={k.id}>
                <span>
                  {k.name} · {k.prefix}… ·{" "}
                  {k.revoked ? "Revoked" : k.scopes.join(", ")}
                </span>
                {!k.revoked && (
                  <button
                    onClick={() => {
                      if (confirm("Revoke this API key?"))
                        run(() => api("/admin/api-keys/" + k.id, "DELETE"));
                    }}
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </section>
          <section className="panel">
            <h2>Website chat widget</h2>
            <p>
              Add the website’s origin in Settings, then place this script on
              that website.
            </p>
            <pre>{`<script src="${location.origin}/widget.js" async></script>`}</pre>
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(
                    `<script src="${location.origin}/widget.js" async></script>`,
                  )
                  .then(() => notify("Widget snippet copied"))
              }
            >
              Copy snippet
            </button>
            <p>
              <a href="/api/v1/openapi.yaml">OpenAPI specification</a>
            </p>
          </section>
        </>
      )}
    </>
  );
}
