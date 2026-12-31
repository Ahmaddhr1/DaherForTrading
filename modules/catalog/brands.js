// Brands: names kept in the "brands" option list; each product and style
// stores its brand's name in extra.catalog.brand. Brands typed on products
// but missing from the list are shown too, so none is ever lost.
import Product from "@/core/products/models/Products";
import ProductGroup from "@/modules/variants/models/ProductGroup";
import { ServiceError } from "@/core/shared/serviceError";
import { getList } from "@/modules/lists/service";

const FIELD = "extra.catalog.brand";
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

function clean(input) {
  const name = String(input ?? "").trim();
  if (!name) throw new ServiceError(400, { error: "Brand name is required." });
  if (name.length > 60) throw new ServiceError(400, { error: "Brand name can't be longer than 60 characters." });
  return name;
}

async function allBrands() {
  const [list, used] = await Promise.all([
    getList("brands"),
    Product.aggregate([{ $match: { [FIELD]: { $type: "string", $ne: "" } } }, { $group: { _id: `$${FIELD}`, count: { $sum: 1 } } }]),
  ]);
  const counts = new Map(used.map((u) => [u._id, u.count]));
  const brands = list.values.map((v) => ({ name: v.value, hidden: !!v.hidden, count: counts.get(v.value) || 0 }));
  const known = new Set(brands.map((b) => b.name));
  for (const [name, count] of counts) if (!known.has(name)) brands.push({ name, hidden: false, count });
  return { list, brands };
}

export async function listBrands({ search = "", page = 1, limit = 12 } = {}) {
  const q = search.trim().toLowerCase();
  const brands = (await allBrands()).brands.filter((b) => b.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name));
  const start = (page - 1) * limit;
  return { brands: brands.slice(start, start + limit), total: brands.length, page, totalPages: Math.max(1, Math.ceil(brands.length / limit)) };
}

async function findBrand(name) {
  const { list, brands } = await allBrands();
  const brand = brands.find((b) => b.name === name);
  if (!brand) throw new ServiceError(404, { error: "Brand not found" });
  return { list, brands, brand };
}

export async function getBrand(name, { page = 1, limit = 20 } = {}) {
  const { brand } = await findBrand(name);
  const products = await Product.find({ [FIELD]: name })
    .select("name price quantity category")
    .populate({ path: "category", select: "name" })
    .sort({ name: 1, _id: 1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();
  return { ...brand, products, page, totalPages: Math.max(1, Math.ceil(brand.count / limit)) };
}

export async function createBrand(input) {
  const name = clean(input);
  const { list, brands } = await allBrands();
  if (brands.some((b) => same(b.name, name))) throw new ServiceError(409, { error: "Brand already exists." });
  list.values.push({ value: name });
  await list.save();
  return { name, count: 0 };
}

// The new name goes to the list, every product and every style.
export async function renameBrand(name, input) {
  const next = clean(input);
  const { list, brands, brand } = await findBrand(name);
  if (next === name) return { name, count: brand.count, changed: false };
  if (brands.some((b) => b.name !== name && same(b.name, next))) throw new ServiceError(409, { error: "Brand already exists." });
  const item = list.values.find((v) => v.value === name);
  if (item) item.value = next;
  else list.values.push({ value: next });
  list.markModified("values");
  await list.save();
  await Promise.all([Product, ProductGroup].map((M) => M.updateMany({ [FIELD]: name }, { $set: { [FIELD]: next } })));
  return { name: next, count: brand.count, changed: true };
}

// The products stay; they just have no brand any more.
export async function deleteBrand(name) {
  const { list } = await findBrand(name);
  const products = await Product.find({ [FIELD]: name }).select("name").lean();
  await Promise.all([Product, ProductGroup].map((M) => M.updateMany({ [FIELD]: name }, { $unset: { [FIELD]: 1 } })));
  list.values = list.values.filter((v) => v.value !== name);
  await list.save();
  return products;
}
