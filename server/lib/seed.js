export const products = [
  [
    "cups-150",
    "150ml Paper Cups",
    "100 pcs/pack",
    60,
    48,
    10,
    "In Stock",
    "chai cup, tea cup, paper glass 150, small cup",
  ],
  [
    "cups-250",
    "250ml Paper Cups",
    "100 pcs/pack",
    85,
    70,
    10,
    "In Stock",
    "coffee cup, paper glass 250, big cup",
  ],
  [
    "bags",
    "Kraft Carry Bags Medium",
    "50 pcs/pack",
    120,
    95,
    10,
    "In Stock",
    "brown bag, paper bag, carry bag",
  ],
  [
    "boxes",
    "3-Ply Shipping Boxes",
    "25 pcs/pack",
    250,
    210,
    10,
    "Out of Stock",
    "corrugated box, carton, courier box",
  ],
  [
    "tape",
    "BOPP Packaging Tape 2 inch",
    "6 rolls/pack",
    180,
    150,
    5,
    "In Stock",
    "cello tape, brown tape, packing tape",
  ],
  [
    "foil",
    "Aluminum Foil Containers 450ml",
    "50 pcs/pack",
    140,
    115,
    10,
    "In Stock",
    "silver container, foil box, parcel container",
  ],
].map(
  ([
    id,
    item_name,
    pack_size,
    retail_price,
    wholesale_price,
    min_wholesale_qty,
    stock_status,
    aliases,
  ]) => ({
    id,
    item_name,
    pack_size,
    retail_price,
    wholesale_price,
    min_wholesale_qty,
    stock_status,
    aliases,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }),
);
export const settings = {
  shop_name: "Prakash Packaging",
  city: "Your city",
  address: "Update your shop address in Settings",
  whatsapp_number: "",
  business_hours: "Monday–Saturday, 10 AM–8 PM",
  price_note:
    "Sample catalog. Prices per pack; taxes and freight confirmed by the owner.",
  quote_validity_days: 7,
  widget_allowed_origins: [],
  updated_at: new Date().toISOString(),
};
export const policy = `# Shop Policies (sample: edit for your shop)
## Delivery
Free delivery within the city on orders above ₹2,000; ₹100 delivery charge below that. Outside the city we ship by transport and freight is paid by the customer. Orders confirmed before 5 PM are dispatched the same day.
## Payment
We accept UPI, cash and bank transfer. 15-day credit is only for regular customers approved by the owner.
## GST
A GST invoice is provided with every order. Send your GSTIN when ordering.
## Returns
Unopened packs may be returned within 7 days with the bill. No returns on custom-printed items.
## Custom printing
Logo printing on cups and bags requires a minimum of 50 packs and takes 7–10 working days.
## Business hours
Open Monday–Saturday, 10 AM–8 PM. Closed Sunday.`;
