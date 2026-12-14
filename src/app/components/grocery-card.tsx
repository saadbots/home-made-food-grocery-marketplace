import Image from "next/image";
import Link from "next/link";
import type { GroceryProduct } from "./marketplace-api";

export function GroceryCard({ product, hrefPrefix = "/customer/grocery" }: { product: GroceryProduct; hrefPrefix?: string | null }) {
  const content = <>
    <div className="relative aspect-[1.55/1] bg-[#edf1e9]">
      <Image src={product.image_url || "/product-image-fallback.svg"} alt={product.name} fill unoptimized sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover"/>
      <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold text-[#52684d]">{product.category}</span>
    </div>
    <div className="p-4"><div className="flex items-start justify-between gap-3"><h2 className="font-bold text-[#29372d] group-hover:text-[#527647]">{product.name}</h2><p className="shrink-0 text-sm font-bold text-[#385338]">৳{product.price}<span className="font-medium text-[#7e887a]"> / {product.unit}</span></p></div>
      <p className="mt-2 text-xs font-semibold text-[#778174]">{product.source_label}</p><p className="mt-2 text-xs font-medium text-[#64725f]">{product.stock_quantity} available</p><p className="mt-2 text-[11px] text-[#91988f]">{product.rating === null ? "Not rated yet" : `★ ${product.rating.toFixed(1)} · ${product.review_count} review${product.review_count === 1 ? "" : "s"}`}</p></div>
  </>;
  const className = "group overflow-hidden rounded-2xl border border-[#e7ebe3] bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md";
  return hrefPrefix ? <Link data-voice-open data-voice-kind="listing" data-voice-context-id={String(product.id)} data-voice-label={product.name} href={`${hrefPrefix}/${product.id}`} className={className}>{content}</Link> : <article className={className}>{content}</article>;
}
