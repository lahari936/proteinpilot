// Every Swiggy call goes through callTool(): live MCP when connected, otherwise
// a clearly labelled mock. Both are written to the activity log.
import crypto from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { address, menu, restaurants, seedOrders } from './seed.js';

const URL_ = process.env.SWIGGY_MCP_URL || 'https://mcp.swiggy.com/food';
const PORT = process.env.PORT || 8787;

export const log = [];
let seq = 0;
function record(tool, mode, input, result, ok = true) {
  log.push({ id: ++seq, at: new Date().toISOString(), tool, mode, input, result, ok });
  if (log.length > 200) log.shift();
}

// ponytail: tokens live in memory, reconnect after a restart. Persist if that hurts.
const store = {};
let authUrl = null;
const authProvider = {
  redirectUrl: `http://localhost:${PORT}/auth/swiggy/callback`,
  get clientMetadata() {
    return {
      client_name: 'ProteinPilot', redirect_uris: [this.redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'],
      token_endpoint_auth_method: 'none', scope: 'mcp:tools',
    };
  },
  state: () => (store.state = crypto.randomUUID()),
  clientInformation: () => store.client,
  saveClientInformation: (c) => { store.client = c; },
  tokens: () => store.tokens,
  saveTokens: (t) => { store.tokens = t; },
  redirectToAuthorization: (u) => { authUrl = u.toString(); },
  saveCodeVerifier: (v) => { store.verifier = v; },
  codeVerifier: () => store.verifier,
};

let client = null;
let pending = null; // transport waiting for the OAuth code
export let liveTools = [];

const newTransport = () => new StreamableHTTPClientTransport(new URL(URL_), { authProvider });

async function open(transport) {
  const c = new Client({ name: 'ProteinPilot', version: '0.1.0' });
  await c.connect(transport);
  liveTools = (await c.listTools()).tools;
  client = c;
  record('tools/list', 'live', {}, `${liveTools.length} tools`);
}

/** Returns a Swiggy login URL, or null if already connected. */
export async function startLogin() {
  if (client) return null;
  authUrl = null;
  const t = newTransport();
  try {
    await open(t);
    return null;
  } catch (e) {
    if (!(e instanceof UnauthorizedError) || !authUrl) throw e;
    pending = t;
    return authUrl;
  }
}

export async function finishLogin(code, state) {
  if (!pending || state !== store.state) throw new Error('Login state mismatch, start again');
  await pending.finishAuth(code);
  pending = null;
  await open(newTransport());
}

export const isLive = () => Boolean(client);

// ---- mock ----
let cart = null;
const mocks = {
  get_addresses: () => ({ addresses: [address] }),
  get_food_orders: ({ orderCount = 5 }) => ({
    orders: seedOrders().slice(0, orderCount).map((o) => ({
      orderId: o.order_id, restaurantId: o.restaurant_id, restaurantName: o.restaurant_name,
      orderTotal: o.order_total, orderedTime: o.order_time,
    })),
  }),
  get_food_order_details: ({ orderId }) => ({ order: seedOrders().find((o) => o.order_id === orderId) }),
  search_restaurants: () => ({ restaurants }),
  search_menu: ({ query, vegFilter }) => {
    const q = query.toLowerCase();
    return { items: menu.filter((m) => m.name.toLowerCase().includes(q) && (!vegFilter || m.isVeg)) };
  },
  update_food_cart: ({ restaurantId, cartItems }) => {
    const items = cartItems.map((c) => {
      const m = menu.find((x) => x.menu_item_id === c.menu_item_id && x.restaurant_id === restaurantId);
      if (!m) throw new Error(`Item ${c.menu_item_id} not on this menu`);
      return { menu_item_id: m.menu_item_id, name: m.name, quantity: c.quantity, total: m.price * c.quantity };
    });
    const item_total = items.reduce((s, i) => s + i.total, 0);
    cart = {
      restaurant: restaurants.find((r) => r.id === restaurantId), items,
      pricing: { item_total, delivery_charge: 30, taxes_and_charges: Math.round(item_total * 0.05), to_pay: item_total + 30 + Math.round(item_total * 0.05) },
    };
    return cart;
  },
  get_food_cart: () => cart,
  place_food_order: () => {
    cart = null; // stateless: serverless requests may hit a fresh instance
    return { orderId: `MOCK-${Date.now()}`, status: 'CONFIRMED', estimatedDelivery: '30-35 min' };
  },
};

const clip = (v) => { const s = JSON.stringify(v); return s.length > 160 ? `${s.slice(0, 157)}...` : s; };
function summarize(data) {
  const list = data?.addresses || data?.orders || data?.items || data?.restaurants || data?.order?.order_items;
  if (list) return `${list.length} result(s)${list[0]?.name ? `: ${list.slice(0, 3).map((x) => x.name).join(', ')}` : ''}`;
  if (data?.pricing) return `cart: ${data.items?.length} item(s), to pay ₹${data.pricing.to_pay}`;
  if (data?.status) return `${data.status} ${data.orderId || ''}`;
  return 'ok';
}

export async function callTool(name, args = {}) {
  const mode = client ? 'live' : 'mock';
  try {
    let data;
    if (client) {
      const res = await client.callTool({ name, arguments: args });
      const body = res.structuredContent ?? JSON.parse(res.content?.[0]?.text ?? '{}');
      if (res.isError || body.success === false) throw new Error(body.error?.message || res.content?.[0]?.text || 'Swiggy tool error');
      data = body.data ?? body;
    } else {
      data = mocks[name](args);
    }
    record(name, mode, clip(args), summarize(data));
    return data;
  } catch (e) {
    record(name, mode, clip(args), e.message, false);
    throw e;
  }
}
