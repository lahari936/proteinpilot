# ProteinPilot

Protein tracking on top of your Swiggy food orders. Prototype for Swiggy Food for Thought 2.0.

## Run

Needs Node 22.9 or newer.

```powershell
npm install
npm start
```

Open http://localhost:8787. It runs with mock Swiggy data and a local nutrition table, so no credentials are needed.

`npm test` runs the logic checks.

## Credentials (both optional)

| What | How | Effect |
|---|---|---|
| Gemini | `GEMINI_API_KEY` in `.env` | Real LLM estimates instead of the table |
| Swiggy | Click "Connect Swiggy" and sign in with phone + OTP | Real Swiggy MCP calls |

Env vars (copy `.env.example` to `.env`): `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-2.5-flash`), `PORT` (default 8787), `SWIGGY_MCP_URL` (default `https://mcp.swiggy.com/food`). Keys and Swiggy tokens stay on the server.

## Swiggy MCP: what is real and what is mocked

Tool names and parameters come from the [Swiggy Food MCP reference](https://mcp.swiggy.com/builders/docs/reference/food/) (20 tools). The live path has **not** been run against a real account.

| Step | Real tools | Without a connection |
|---|---|---|
| 1 Onboarding | none needed | n/a |
| 2 Orders | `get_addresses`, `get_food_orders`, `get_food_order_details` | mock |
| 3 Macro estimate | **not possible with MCP**: Swiggy returns no nutrition data | LLM or local table |
| 4 Gap | none needed | n/a |
| 5 Suggestions | `search_restaurants`, `search_menu` | mock |
| 6 Cart and order | `update_food_cart`, `get_food_cart`, `place_food_order` | mock |
| 7 Weekly view | `get_food_orders` (15 orders at most) | mock |

Limits to know:

- **Live ordering is disabled on purpose.** Swiggy has no sandbox and no cancel tool, so live mode stops at the order summary.
- **Live "Order this" replaces your real Swiggy cart** if it holds items from another restaurant.
- The docs do not define the fields inside `cartItems`; this app sends `menu_item_id` and `quantity`. Check this first on a live account.
- Items that need a variant or add-on choice are skipped in suggestions; reordering such an item live may fail.
- Swiggy has no egg flag, so the egg diet matches dish names.
- Production access needs Swiggy's approval; see their developer pages.

## How estimates work

Gemini at temperature 0 with a JSON response schema, validated again in code, cached per dish, restaurant and variant in `server/cache.json`. If the call or validation fails, the local table is used and labelled "table estimate".

Protein target: 1.8 g/kg (lean or bulk), 1.4 g/kg (maintain). Calories: Mifflin-St Jeor assuming age 20, light activity. Estimates, not medical advice.

## Demo script (60 seconds)

| Time | Show | Say |
|---|---|---|
| 0-8s | Goal form | "Sravya is a BVRIT student: 55 kg, eats egg, ₹350 a day." |
| 8-18s | Ring and gap | "99 g protein goal. ProteinPilot reads today's Swiggy orders and says how short she is." |
| 18-28s | Recent orders, badges | "Every dish gets a range and a confidence level, not a fake exact number." |
| 28-40s | Close the gap, MCP panel | "It searches menus through Swiggy MCP and ranks by protein per rupee, inside the budget left." |
| 40-50s | Order this, confirm | "One tap builds the cart. Nothing is ordered until she confirms." |
| 50-60s | Week chart | "Weekly: how often she hits protein, and what each gram costs." |

Record in mock mode for a repeatable run, and say on camera that the data is a demo.
