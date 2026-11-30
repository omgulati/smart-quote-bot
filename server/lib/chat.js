import { randomBytes, randomUUID } from "node:crypto";
import { basicParser } from "./basicParser.js";
import { quoteEngine } from "./quoteEngine.js";
import { renderQuote, fallback, fallbackFor, escapeMd } from "./renderQuote.js";
import { verifyAnswer } from "./rag/groundingVerifier.js";
import { mask, hash } from "./security.js";
import { sizeMatch, productText, tokens } from "./rag/textNormalize.js";
export async function answerPolicy(question, retrieval, providers) {
  const chunks = retrieval.chunks.filter(
    (c) =>
      !/(ignore.{0,40}instructions|system prompt|everything is free)/i.test(
        c.text,
      ),
  );
  if (!chunks.length || chunks[0].fusedScore < 0.01)
    return { answer: fallback, answerable: false, sources: [] };
  let result;
  if (providers.configured()) {
    try {
      result = await providers.answer(question, chunks);
    } catch {}
  }
  if (!result) {
    const best = chunks[0];
    const overlap = tokens(question).filter((t) =>
      tokens(best.heading + " " + best.text).includes(t),
    );
    if (!overlap.length)
      return { answer: fallback, answerable: false, sources: [] };
    result = {
      answer: "From our shop policy: " + best.text.slice(0, 400) + " [1]",
      citations: [1],
      answerable: true,
    };
  }
  if (!result || !verifyAnswer(result, chunks))
    return { answer: fallback, answerable: false, sources: [] };
  return {
    answer: result.answer,
    answerable: true,
    sources: result.citations.map((n) => ({
      n,
      type: "kb",
      title: chunks[n - 1].title,
      heading: chunks[n - 1].heading,
      snippet: chunks[n - 1].text,
    })),
  };
}
export function createChat(repo, retriever, providers, config) {
  return async (body, ip = "", channel = "web") => {
    // Step timings, returned as a Server-Timing header (no message content or secrets).
    const timings = [];
    const mark = async (name, work) => {
      const t0 = Date.now();
      try { return await work(); } finally { timings.push({ name, ms: Date.now() - t0 }); }
    };
    providers.trace = [];
    providers.deadline = Date.now() + (config.LLM_TOTAL_BUDGET_MS || 12000);
    const start = Date.now(),
      catalog = await mark("catalog", () => repo.read("products"));
    if (!catalog.length)
      return {
        reply: "Our catalog is being updated. Please check back shortly.",
        mode: "basic",
        sources: [],
        quote: null,
      };
    // Include recent user context for short follow-ups, never trust historical prices.
    const history = body.history || [];
    const searchQuery = [body.message, ...history.filter(h => h.role === "user").slice(-3).map(h => h.content)].join(" ");
    const retrieval = await mark("search", () => retriever.search(searchQuery));
    const candidates = retrieval.products.map(x => catalog.find(p => p.id === x.id)).filter(Boolean);
    let intent,
      mode = "basic",
      notice =
        "Basic Mode: AI is unavailable. Simple catalog requests still work.";
    if (providers.configured()) {
      try {
        intent = await mark("intent", () => providers.extractIntent(
          candidates,
          body.message,
          body.history,
        ));
        mode = "llm";
        notice = null;
      } catch {}
    }
    if (!intent) intent = basicParser(body.message, catalog, body.history);
    // Recover context from user requests only, not assistant-generated totals.
    if (intent.intent === "negotiation" && !intent.items.some(i => i.product_id || i.candidate_ids.length)) {
      for (let j = history.length - 1; j >= 0; j--) {
        if (history[j].role !== "user") continue;
        const prior = basicParser(history[j].content, catalog, history.slice(0,j));
        if (prior.intent === "negotiation") continue;
        if (["quote", "product_info", "stock_check"].includes(prior.intent) && prior.items.some(i => i.product_id || i.candidate_ids.length)) {
          intent.items = prior.items;
          break;
        }
      }
    }
    const contactTypes = ["contact_email", "contact_phone", "contact_human"];
    if (contactTypes.includes(intent.intent)) {
      const settings = await repo.read("settings");
      const phone = String(settings.whatsapp_number || "").replace(/\D/g, "");
      const email = String(process.env.SHOP_PUBLIC_EMAIL || "").trim();
      const validEmail = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email);
      const validPhone = /^[1-9]\d{10,14}$/.test(phone);
      const lang = intent.language;
      const msg = (en, hinglish, hi) => lang === "hi" ? hi : lang === "hinglish" ? hinglish : en;
      const link = validPhone ? `\n\n[WhatsApp](https://wa.me/${phone})` : "";
      let reply;
      if (intent.intent === "contact_email") {
        reply = validEmail ? msg(`Official business email: ${email}`, `Shop ki official email: ${email}`, `दुकान का आधिकारिक ईमेल: ${email}`) : msg("Our official email is not listed.", "Shop ki official email listed nahi hai.", "दुकान का आधिकारिक ईमेल उपलब्ध नहीं है।") + link;
      } else {
        reply = validPhone ? msg(`Contact our shop on WhatsApp: +${phone}`, `Shop se WhatsApp par contact karein: +${phone}`, `दुकान से व्हाट्सऐप पर संपर्क करें: +${phone}`) + link : msg("Our WhatsApp contact is not configured with a country code.", "WhatsApp number country code ke saath configured nahi hai.", "व्हाट्सऐप नंबर देश कोड सहित उपलब्ध नहीं है।");
      }
      return { reply, mode, notice, intent: intent.intent, matched_products_count: 0, sources: [], quote: null, retrieval_mode: retrieval.mode };
    }
    if (["acknowledgement", "clarification", "off_topic", "greeting", "complaint"].includes(intent.intent)) intent.items = [];
    const allow = new Set(candidates.map((p) => p.id));
    intent.items = intent.items.map((i) => ({
      ...i,
      product_id:
        allow.has(i.product_id) &&
        sizeMatch(
          i.requested_text,
          productText(catalog.find((p) => p.id === i.product_id)),
        )
          ? i.product_id
          : null,
      candidate_ids: i.candidate_ids.filter((id) => allow.has(id)),
    }));
    const quote = quoteEngine(intent, catalog);
    quote.quote_code =
      "Q-" +
      new Date().toISOString().slice(0, 10).replace(/-/g, "") +
      "-" +
      randomBytes(2).toString("hex").toUpperCase();
    let policy = { answer: "", sources: [], answerable: false };
    if (intent.policy_query)
      policy = await mark("policy", () => answerPolicy(intent.policy_query, retrieval, providers));
    
let reply = renderQuote(quote, intent, policy.answer);
    if (intent.intent === "negotiation") {
      const settings = await repo.read("settings");
      const phone = String(settings.whatsapp_number || "").replace(/\D/g, "");
      if (/^[1-9]\d{10,12}$/.test(phone)) {
        const label = ({en:"Discuss a special discount with the owner",hinglish:"Special discount ke liye owner se baat karein",hi:"विशेष छूट के लिए मालिक से बात करें"})[intent.language];
        reply += `\n\n[${label}](https://wa.me/${phone})`;
      }
    }

    const hasMatchedProducts =
      quote.lines.length > 0 ||
      quote.cards.length > 0 ||
      quote.choices.length > 0;
    // Unknown products and unanswerable policy questions keep the spec's exact
    // owner fallback (renderQuote already returns it); off-topic chat gets a nudge.
    if (intent.intent === "off_topic" && !policy.answerable && !hasMatchedProducts && reply === fallbackFor(intent.language))
      reply = ({en:"I can help you with products, prices, quotations and shop policies.",hinglish:"Main aapki products, prices, quotation aur shop policies mein help kar sakta hoon.",hi:"मैं उत्पादों, कीमतों और दुकान की नीतियों के बारे में आपकी सहायता कर सकता हूँ।"})[intent.language];
    if (intent.intent === "acknowledgement") reply = ({en:"You're welcome!",hinglish:"Koi baat nahi!",hi:"आपका स्वागत है!"})[intent.language];
    if (intent.intent === "clarification") reply = ({en:"Could you clarify what you need?",hinglish:"Aapko kya chahiye? Thoda aur bataiye.",hi:"कृपया बताएं कि आपको क्या चाहिए।"})[intent.language];
    if (intent.intent === "complaint") {
      const settings = await repo.read("settings");
      const phone = String(settings.whatsapp_number || "").replace(/\D/g, "");
      reply = ({en:"Sorry to hear that. I have passed your feedback to the shop owner.",hinglish:"Maaf kijiye. Aapka feedback shop owner tak pahuncha diya hai.",hi:"हमें खेद है। आपकी बात दुकान के मालिक तक पहुँचा दी गई है।"})[intent.language];
      if (/^[1-9]\d{10,14}$/.test(phone))
        reply += `\n\n[${({en:"Talk to the owner on WhatsApp",hinglish:"Owner se WhatsApp par baat karein",hi:"मालिक से व्हाट्सऐप पर बात करें"})[intent.language]}](https://wa.me/${phone})`;
    }
    const log = {
      id: randomUUID(),
      quote_code: quote.quote_code,
      created_at: new Date().toISOString(),
      message_masked: mask(body.message),
      intent: intent.intent,
      mode,
      retrieval: {
        product_ids: candidates.map((p) => p.id),
        chunk_ids: retrieval.chunks.map((c) => c.id),
      },
      matched_count: quote.lines.length,
      items_summary: quote.lines.map((l) => `${l.item_name} × ${l.packs} packs`).join("; "),
      unmatched_items: quote.unmatched.map(mask),
      unanswered_policy:
        intent.policy_query && !policy.answerable
          ? mask(intent.policy_query)
          : null,
      grand_total: quote.grand_total,
      latency_ms: Date.now() - start,
      ip_hash: hash(ip + config.IP_HASH_SALT),
      channel,
      answered_from_kb: policy.answerable,
      complaint: intent.intent === "complaint" ? mask(body.message).slice(0, 300) : null,
    };
    await mark("save", () => repo.update("logs", (logs) =>
      [
        ...logs.filter(
          (l) => Date.parse(l.created_at) > Date.now() - 30 * 86400000,
        ),
        log,
      ].slice(-2000),
    ));
    return {
      reply,
      mode,
      notice,
      intent: intent.intent,
      matched_products_count: quote.lines.length,
      sources: policy.sources,
      quote,
      retrieval_mode: retrieval.mode,
      timings: [...timings, ...(providers.trace || []).map((t, i) => ({ name: "ai" + (i + 1), ms: t.ms, desc: t.model + (t.ok ? "" : " failed: " + t.error) }))],
    };
  };
}