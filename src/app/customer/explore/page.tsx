import ExploreFoodClient from "./explore-food-client";

export default async function ExploreFoodPage({ searchParams }: { searchParams: Promise<{ category?: string; sort?: string }> }) {
  const params = await searchParams;
  const sort = params.sort === "price_asc" || params.sort === "price_desc" ? params.sort : "newest";
  return <ExploreFoodClient initialCategory={params.category ?? ""} initialSort={sort} />;
}
