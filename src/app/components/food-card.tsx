import Link from "next/link";
import Image from "next/image";
import type { MarketplaceFood } from "./marketplace-api";

export function FoodCard({ food }: { food: MarketplaceFood }) {
  return <article className="group overflow-hidden rounded-2xl border border-[#e8ebe3] bg-white shadow-[0_4px_18px_rgba(35,51,39,0.04)] transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(35,51,39,0.10)]">
    <Link href={`/customer/food/${food.id}`} className="block">
      <div className="relative aspect-[1.55/1] overflow-hidden bg-[#edf1e8]">
        {food.image_url ? <Image src={food.image_url} alt={food.name} width={900} height={580} unoptimized referrerPolicy="no-referrer" className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" /> : <div className="flex h-full flex-col items-center justify-center text-[#809176]"><span aria-hidden="true" className="text-4xl">✿</span><span className="mt-1 text-xs font-medium">Chef-made food</span></div>}
        {food.is_featured && <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-[#4c6c40] shadow-sm">Featured</span>}
      </div>
      <div className="p-4 sm:p-5"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#75866e]">{food.category}</p><h3 className="mt-1.5 line-clamp-1 text-base font-bold text-[#28352a]">{food.name}</h3></div><p className="shrink-0 text-base font-bold text-[#45653e]">৳{Number(food.price).toFixed(2)}</p></div>
        <p className="mt-3 flex items-center justify-between text-xs text-[#7d867b]"><span>By {food.chef_name}</span><span className="font-semibold text-[#587447]">Available</span></p>
        <p className="mt-3 text-[11px] text-[#91988f]">{food.rating === null ? "Not rated yet" : `★ ${food.rating.toFixed(1)}`}</p>
      </div>
    </Link>
  </article>;
}
