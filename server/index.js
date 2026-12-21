import express from 'express';
import { fileURLToPath } from 'node:url';
import * as swiggy from './swiggy.js';
import * as est from './estimator.js';
import { persona } from './seed.js';
import { targets, mid, dietOk, dayKey, weekly } from './logic.js';

const PORT = process.env.PORT || 8787;
const app = express();
app.use(express.json({ limit: '20kb' }));

// Local-only app holding a Swiggy session: refuse other Host headers (DNS rebinding).
// On Vercel it is a public demo: mock data only, no Swiggy session on the server.
const HOSTED = Boolean(process.env.VERCEL);
if (!HOSTED) app.use((req, res, next) => (['localhost', '127.0.0.1'].includes(req.hostname) ? next() : res.status(403).end()));

// Serverless calls can land on different instances, so each response carries its own MCP log lines.
app.use('/api', (req, res, next) => {
  const start = swiggy.log.length;
  const json = res.json.bind(res);
  res.json = (body) => json({ ...body, _log: swiggy.log.slice(start) });
  next();
});

const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
function profileFrom(src) {
  const p = {
    height: Number(src.height), weight: Number(src.weight), budget: Number(src.budget),
    goal: src.goal, diet: src.diet,
  };
  if (!(p.height >= 100 && p.height <= 250 && p.weight >= 30 && p.weight <= 250 && p.budget >= 50 && p.budget <= 10000)) throw bad('Height, weight or budget out of range');
  if (!['lean', 'maintain', 'bulk'].includes(p.goal) || !['veg', 'non-veg', 'egg'].includes(p.diet)) throw bad('Unknown goal or diet');
  return p;
}

async function location() {
  const { addresses, resolution } = await swiggy.callTool('get_addresses');
  const a = addresses.find((x) => x.id === resolution?.defaultAddressId) || addresses[0];
  if (!a) throw bad('No saved address on this Swiggy account');
  return { id: a.id, label: a.addressLine }; // phone number stays on the server
}

async function loadOrders(addressId) {
  const { orders = [] } = await swiggy.callTool('get_food_orders', { addressId, orderCount: 15 });
  return (await Promise.all(orders.map(async (o) => {
    const { order } = await swiggy.callTool('get_food_order_details', { orderId: String(o.orderId) });
    if (!order) return null;
    const restaurant = order.restaurant_name || o.restaurantName;
    const items = await Promise.all((order.order_items || []).map(async (i) => {
      const variant = (i.variants || []).map((v) => v.name).filter(Boolean).join(', ');
      return {
        id: String(i.item_id), name: i.name, variant, quantity: Number(i.quantity) || 1,
        estimate: await est.estimate({ dish: i.name, restaurant, variant }),
      };
    }));
    return {
      id: String(o.orderId), restaurant, restaurantId: String(order.restaurant_id || o.restaurantId),
      time: order.order_time || o.orderedTime, total: Number(order.order_total ?? o.orderTotal) || 0, items,
    };
  }))).filter(Boolean);
}

function today(orders, goal) {
  const mine = orders.filter((o) => dayKey(o.time) === dayKey(new Date()));
  const sum = (f) => Math.round(mine.flatMap((o) => o.items).reduce((s, i) => s + f(i.estimate) * i.quantity, 0));
  const protein = sum(mid);
  return {
    protein, proteinMin: sum((e) => e.protein_min_g), proteinMax: sum((e) => e.protein_max_g),
    calories: sum((e) => (e.calories_min + e.calories_max) / 2),
    spent: mine.reduce((s, o) => s + o.total, 0), gap: Math.max(0, goal.protein_g - protein),
  };
}

app.get('/api/status', (req, res) => res.json({ hosted: HOSTED, live: swiggy.isLive(), tools: swiggy.liveTools.map((t) => t.name), llmError: est.lastError, persona }));

app.post('/api/dashboard', async (req, res) => {
  const profile = profileFrom(req.body);
  const goal = targets(profile);
  const where = await location();
  const orders = await loadOrders(where.id);
  res.json({ goal, address: where.label, orders, today: today(orders, goal), week: weekly(orders, goal.protein_g), live: swiggy.isLive(), llmError: est.lastError });
});

const QUERIES = { veg: ['paneer', 'dal', 'soya', 'sprout', 'pesarattu'], egg: ['egg', 'paneer', 'soya', 'dal'], 'non-veg': ['chicken', 'egg', 'paneer', 'soya'] };

app.post('/api/suggest', async (req, res) => {
  const profile = profileFrom(req.body);
  const spent = Number(req.body.spent) || 0;
  const budget = Math.max(0, profile.budget - spent);
  const { id: addressId } = await location();
  const { restaurants = [] } = await swiggy.callTool('search_restaurants', { query: 'protein', addressId });
  const closed = new Set(restaurants.filter((r) => r.availabilityStatus && r.availabilityStatus !== 'OPEN').map((r) => String(r.id)));

  const found = new Map();
  for (const query of QUERIES[profile.diet]) {
    const { items = [] } = await swiggy.callTool('search_menu', { query, addressId, ...(profile.diet === 'veg' && { vegFilter: 1 }) });
    for (const i of items) {
      // ponytail: skip items needing variant/add-on choices; add a picker if live menus come up empty.
      if (i.price > 0 && i.price <= budget && i.inStock !== false && !i.hasVariants && !i.hasAddons
        && !closed.has(String(i.restaurant_id)) && dietOk(i, profile.diet)) found.set(`${i.restaurant_id}:${i.menu_item_id}`, i);
    }
  }
  // Cheap table pre-sort so the estimator cap drops the weakest candidates, not the last searched.
  const proxy = (i) => mid(est.lookup(i.name)) / i.price;
  const shortlist = [...found.values()].sort((a, b) => proxy(b) - proxy(a)).slice(0, 16);
  const ranked = (await Promise.all(shortlist.map(async (i) => {
    const e = await est.estimate({ dish: i.name, restaurant: i.restaurant_name });
    return { id: String(i.menu_item_id), restaurantId: String(i.restaurant_id), restaurant: i.restaurant_name, name: i.name, price: i.price, estimate: e, perRupee: mid(e) / i.price };
  }))).sort((a, b) => b.perRupee - a.perRupee);

  const top = ranked.slice(0, 3).map((s) => ({
    ...s,
    reason: `About ${Math.round(mid(s.estimate))}g protein for ₹${s.price} (${(s.perRupee * 100).toFixed(0)}g per ₹100). ${s.estimate.reasoning}`,
  }));
  res.json({ budget, suggestions: top, llmError: est.lastError });
});

// Step 6a: build the cart. Nothing is ordered here.
app.post('/api/cart', async (req, res) => {
  const { restaurantId, restaurant, items } = req.body;
  if (typeof restaurantId !== 'string' || !Array.isArray(items) || !items.length) throw bad('restaurantId and items required');
  const { id: addressId, label } = await location();
  const cartItems = items.map((i) => ({ menu_item_id: String(i.id), quantity: Math.min(5, Math.max(1, Number(i.quantity) || 1)) }));
  await swiggy.callTool('update_food_cart', { restaurantId, restaurantName: restaurant, addressId, cartItems });
  const cart = await swiggy.callTool('get_food_cart', { addressId, restaurantName: restaurant });
  if (!cart?.items?.length || !cart.pricing) throw new Error('Swiggy returned an incomplete cart, check it in the Swiggy app');
  res.json({ cart, address: label, live: swiggy.isLive() });
});

// Step 6b: place the order. Mock only. Swiggy has no sandbox, so a live order
// is real money and cannot be cancelled by API; live stops at the summary.
app.post('/api/order', async (req, res) => {
  if (req.body.confirm !== true) throw bad('User confirmation required');
  if (swiggy.isLive()) return res.status(403).json({ error: 'Live ordering is disabled. Finish checkout in the Swiggy app.' });
  const { id: addressId } = await location();
  res.json(await swiggy.callTool('place_food_order', { addressId, paymentMethod: 'Cash' }));
});

app.use('/auth', (req, res, next) => (HOSTED ? res.status(403).send('Swiggy login is disabled on the hosted demo. Run locally.') : next()));
app.get('/auth/swiggy/login', async (req, res) => res.redirect((await swiggy.startLogin()) || '/'));
app.get('/auth/swiggy/callback', async (req, res) => {
  await swiggy.finishLogin(String(req.query.code || ''), String(req.query.state || ''));
  res.redirect('/');
});

app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))));
app.use((err, req, res, next) => res.status(err.status || 502).json({ error: err.message }));

if (!HOSTED) app.listen(PORT, '127.0.0.1', () => console.log(`ProteinPilot on http://localhost:${PORT}`));

export default app;
