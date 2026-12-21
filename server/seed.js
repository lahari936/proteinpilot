// Demo data. Restaurants and prices are fictional. Response shapes mirror the
// documented Swiggy Food MCP tools so mock and live share one code path.
export const persona = {
  name: 'Sravya', college: 'BVRIT student', height: 162, weight: 55,
  goal: 'lean', diet: 'egg', budget: 350,
};

export const address = { id: 'mock-addr-1', addressLine: 'Girls Hostel, near BVRIT campus, Hyderabad' };

const R = {
  r1: 'Campus Tiffins', r2: 'Hyderabad Biryani Point', r3: 'Green Bowl Kitchen',
  r4: 'Egg Story', r5: 'Punjabi Rasoi',
};

// [itemId, restaurantId, name, price, isVeg]
const M = [
  ['m1', 'r1', 'Idli (4 pcs)', 60, true],
  ['m2', 'r1', 'Masala Dosa', 90, true],
  ['m3', 'r1', 'Pesarattu Upma', 100, true],
  ['m4', 'r2', 'Chicken Dum Biryani', 229, false],
  ['m5', 'r2', 'Veg Biryani', 169, true],
  ['m6', 'r2', 'Chicken 65', 210, false],
  ['m7', 'r3', 'Paneer Protein Bowl', 219, true],
  ['m8', 'r3', 'Grilled Chicken Salad', 239, false],
  ['m9', 'r3', 'Sprouts Chaat', 99, true],
  ['m10', 'r4', 'Egg Bhurji with 2 Pav', 110, false],
  ['m11', 'r4', 'Boiled Eggs (4 pcs)', 70, false],
  ['m12', 'r4', 'Double Egg Roll', 120, false],
  ['m13', 'r5', 'Dal Tadka with 3 Roti', 160, true],
  ['m14', 'r5', 'Paneer Butter Masala', 220, true],
  ['m15', 'r5', 'Curd Rice', 110, true],
  ['m16', 'r5', 'Soya Chaap Tikka', 180, true],
];

export const menu = M.map(([menu_item_id, restaurant_id, name, price, isVeg]) => ({
  menu_item_id, restaurant_id, restaurant_name: R[restaurant_id], name, price, isVeg, inStock: true,
}));

export const restaurants = Object.entries(R).map(([id, name]) => ({ id, name, availabilityStatus: 'OPEN' }));

// [orderId, daysAgo, hour, [itemId, qty]...]
const O = [
  ['o1', 0, 9, ['m1', 1]],
  ['o2', 0, 13, ['m5', 1]],
  ['o3', 1, 20, ['m4', 1]],
  ['o4', 2, 13, ['m13', 1], ['m15', 1]],
  ['o5', 3, 19, ['m12', 1], ['m9', 1]],
  ['o6', 5, 21, ['m14', 1], ['m2', 1]],
];

export function seedOrders(now = new Date()) {
  return O.map(([orderId, daysAgo, hour, ...lines]) => {
    const t = new Date(now);
    t.setDate(t.getDate() - daysAgo);
    t.setHours(hour, 15, 0, 0);
    if (t > now) t.setTime(now.getTime()); // early-morning demo: keep today's orders today
    const order_items = lines.map(([id, quantity]) => {
      const m = menu.find((x) => x.menu_item_id === id);
      return { item_id: id, name: m.name, is_veg: m.isVeg, quantity, total: m.price * quantity };
    });
    const restaurant_id = menu.find((x) => x.menu_item_id === lines[0][0]).restaurant_id;
    return {
      order_id: orderId, restaurant_id, restaurant_name: R[restaurant_id], order_items,
      order_total: order_items.reduce((s, i) => s + i.total, 0),
      order_time: t.toISOString(),
    };
  });
}
