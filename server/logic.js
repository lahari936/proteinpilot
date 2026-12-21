// Pure functions, tested in test/logic.test.js
const G_PER_KG = { lean: 1.8, maintain: 1.4, bulk: 1.8 };
const KCAL_ADJ = { lean: -350, maintain: 0, bulk: 300 };

export function targets({ height, weight, goal }) {
  // Mifflin-St Jeor with age 20 and a sex-neutral constant (neither is asked), light activity.
  const bmr = 10 * weight + 6.25 * height - 5 * 20 - 78;
  return { protein_g: Math.round(weight * G_PER_KG[goal]), calories: Math.round((bmr * 1.4 + KCAL_ADJ[goal]) / 10) * 10 };
}

export const mid = (e) => (e.protein_min_g + e.protein_max_g) / 2;

export function dietOk(item, diet) {
  if (diet === 'non-veg' || item.isVeg) return true;
  // Swiggy marks egg as non-veg and has no egg flag, so match on the name.
  return diet === 'egg' && /\begg|omelet/i.test(item.name) && !/chicken|mutton|fish|prawn|keema|beef|pork|ham\b|bacon|lamb|meat|seafood|crab/i.test(item.name);
}

export const dayKey = (d) => new Date(d).toLocaleDateString('en-CA'); // local YYYY-MM-DD

export function weekly(orders, goalG, now = new Date()) {
  const days = [...Array(7)].map((_, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (6 - i));
    const mine = orders.filter((o) => dayKey(o.time) === dayKey(d));
    const protein = Math.round(mine.flatMap((o) => o.items).reduce((s, it) => s + mid(it.estimate) * it.quantity, 0));
    const spent = mine.reduce((s, o) => s + o.total, 0);
    return { date: dayKey(d), protein, spent, hitRate: goalG ? protein / goalG : 0, rupeesPerG: protein ? +(spent / protein).toFixed(1) : null };
  });
  return days;
}
