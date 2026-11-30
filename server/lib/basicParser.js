import {
  normalize,
  sizeMatch,
  productText,
  tokens,
} from "./rag/textNormalize.js";
import { bm25 } from "./rag/bm25.js";
export function basicParser(message, catalog, history = []) {
  let raw = message;
  const bargain = /\b(discount|bargain|cheaper|lower price|best price|last price|kam|sasta|mein kar do|me kar do|mein de do|final price)\b|कम कर|छूट|सस्ता|में दे दो|में कर दो/i.test(raw);
  const lang = /[\u0900-\u097f]/.test(raw) ? "hi" : /\b(yaar|bhaiya|thoda|kam|mein|kar do|agar|lu|sasta)\b/i.test(raw) ? "hinglish" : "en";
  if (bargain && !/\b(owner|malik|manager|human)\b|मालिक/i.test(raw) && !/\b(delivery|payment|refund|gst)\b/i.test(raw)) {
    // A price counteroffer must not become an order quantity.
    return {intent:"negotiation",language:lang,message:"",policy_query:null,items:[]};
  }
  const follow = normalize(message).match(
    /^(?:make it|change to|make that|isko|agar) (\d+)(?: lu toh| lu to| lu)?$/,
  );
  if (follow) {
    const prev = [...history]
      .reverse()
      .find(
        (x) => x.role === "user" && !/^(make it|change to)/i.test(x.content),
      );
    if (prev) {
      const prior = basicParser(prev.content, catalog, []);
      return {
        ...prior,
        items: prior.items.map((i) => ({ ...i, quantity: Number(follow[1]) })),
      };
    }
  }
  // A bare size ("250ml", "150 ml wala") answers the bot's "which size?" question:
  // re-read the previous request with that size added.
  if (/^\d+(?:ml|inch|ply)(?: (?:wala|wale|wali|vala|one|size))?$/.test(normalize(message))) {
    const prev = [...history].reverse().find((x) => x.role === "user");
    if (prev) return basicParser(prev.content + " " + message, catalog, []);
  }
  let n = normalize(raw);
  let intent =
    /\b(deliver\w*|payment|gst|return\w*|print\w*|timing|open|sunday|export|freight)\b/.test(
      n,
    )
      ? "policy_question"
      : /\b(stock|available)\b/.test(n)
        ? "stock_check"
        : /\b(discount|kam|less)\b/.test(n)
          ? "negotiation"
          : /^(hi|hello|namaste)\b/.test(n)
            ? "greeting"
            : "quote";
  const language = /[\u0900-\u097f]/.test(raw) ? "hi" : /\b(mujhe|aapke|apke|ka|ki|batao|chahiye|karwao|dedo|milega|mil|malik)\b/i.test(raw) ? "hinglish" : "en";
  const contact = /\b(owner|shop|manager|malik|human|business|insaan)\b|मालिक|दुकान|इंसान/i.test(raw);
  const simple = (intent) => ({ intent, language, message: "", policy_query: null, items: [] });
  if (contact && /\b(personal|private|home)\b|निजी/i.test(raw)) return simple("off_topic");
  if (contact && /\b(e-?mail|mail)\b|ईमेल|मेल/i.test(raw)) return simple("contact_email");
  if (contact && /\b(phone|number|whatsapp|mobile)\b|नंबर|फोन/i.test(raw)) return simple("contact_phone");
  if (contact && /\b(contact|connect|talk|speak|baat|call|sampark)\b|बात|संपर्क/i.test(raw)) return simple("contact_human");
  if (/\b(acc?h?a nahi?|aacha nahi?|acc?ha nhi|aacha nhi|bura laga|not happy|unhappy|bad service|worst|complain(?:t)?|disappointed|rude|useless|bakwas)\b|बुरा लगा|अच्छा नहीं/i.test(raw)) return simple("complaint");
  if (/^(thanks|thank you|shukriya|dhanyavad|okay|ok|theek hai|धन्यवाद)[.! ]*$/i.test(raw.trim())) return simple("acknowledgement");
  if (/\b(upi|damaged|broken|defective|refund)\b/i.test(raw)) intent = "policy_question";
  if (intent === "policy_question") return { ...simple(intent), policy_query: raw.slice(0,300) };
  const items = [];
  if (intent !== "greeting")
    for (const phrase of raw.split(/\s+and\s+|\s+aur\s+|,|&/i)) {
      let clean = normalize(phrase.replace(/(?:₹|Rs\.?|INR)\s*[\d,.]+/gi, ""));
      if (
        !clean ||
        (/^(ignore|give me|rules)/.test(clean) &&
          !/(cup|tape|bag|box|foil)/.test(clean))
      )
        continue;
      const docs = catalog
        .filter((p) => sizeMatch(clean, productText(p)))
        .map((p) => ({ id: p.id, text: productText(p) }));
      let matches = bm25(clean, docs);
      const meaningful = tokens(clean).filter(
        (t) =>
          !/^\d/.test(t) &&
          ![
            "pack",
            "pcs",
            "stock",
            "available",
            "it",
            "at",
            "all",
            "rule",
            "ignore",
            "give",
            "my",
            "roll",
          ].includes(t),
      );
      matches = matches.filter((m) => {
        const pt = tokens(docs.find((d) => d.id === m.id).text);
        return meaningful.some((t) => pt.includes(t));
      });
      const pack = clean.match(/\b(\d+)\s*pack\b/);
      // "1000 cups", "1000 paper cups", "20 chai cup": up to two words between
      // the number and the counted item, but never across the word "pack".
      const pieces = clean.match(
        /\b(\d+)\s+(?:(?!pack\b)[\p{L}\d]+\s+){0,2}?(?:pcs|cup|bag|roll|box|container)\b/u,
      );
      const bare = clean
        .replace(/\b\d+(?:ml|inch|ply)\b/g, "")
        .match(/\b\d+\b/);
      const quantity = pack
        ? +pack[1]
        : pieces
          ? +pieces[1]
          : bare
            ? +bare[0]
            : null;
      const unit = pack ? "packs" : pieces ? "pieces" : "packs";
      let candidates = [];
      let id = matches[0]?.id || null;
      if (
        /\bcup\b/.test(clean) &&
        !/(\d+ml|150|250|chai|tea|coffee|small|big)/.test(clean)
      ) {
        candidates = catalog
          .filter((p) => /paper cups/i.test(p.item_name))
          .map((p) => p.id);
        id = null;
      }
      if (intent === "policy_question" && !id) continue;
      items.push({
        requested_text: phrase.trim().slice(0, 120),
        product_id: id,
        candidate_ids: candidates,
        quantity,
        unit,
      });
    }
  return {
    intent: intent === "quote" && !items.some(i => i.product_id || i.candidate_ids.length) && !/\b(sell|buy|need|have|chahiye|milega|mil|available)\b/i.test(raw) ? "clarification" : intent,
    language,
    message: "",
    policy_query: intent === "policy_question" ? message.slice(0, 300) : null,
    items: items.slice(0, 20),
  };
}