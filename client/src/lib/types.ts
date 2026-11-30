export type Product = {
  id: string;
  item_name: string;
  pack_size: string;
  aliases: string;
  retail_price: number;
  wholesale_price: number;
  min_wholesale_qty: number;
  stock_status: "In Stock" | "Out of Stock";
  created_at?: string;
  updated_at?: string;
};
export type Settings = {
  shop_name: string;
  city: string;
  address: string;
  whatsapp_number: string;
  business_hours: string;
  price_note: string;
  quote_validity_days: number;
  widget_allowed_origins: string[];
  updated_at?: string;
  edition?: string;
  allow_registration?: boolean;
};
export type Source = {
  n: number;
  title: string;
  heading: string;
  snippet: string;
};
export type Quote = {
  quote_code: string;
  lines: {
    item_name: string;
    pack_size: string;
    packs: number;
    unit_price: number;
    line_total: number;
    stock_status: string;
  }[];
  grand_total: number;
};
export type Reply = {
  reply: string;
  mode: string;
  notice: string | null;
  sources: Source[];
  quote: Quote | null;
};
export type Message = {
  role: "user" | "assistant";
  content: string;
  at: string;
  result?: Reply;
};
export type User = { id: string; email: string; role: string };
