"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { DashboardShell } from "@/shared/layouts/dashboard-shell";
import { apiFetch, apiRequest } from "@/shared/api/api-client";
import { ChefProductImage } from "@/features/marketplace/chef-product-image";
import { VoiceFormControls } from "@/features/voice/voice-form-controls";
import { consumeVoiceConfirmation } from "@/features/voice/voice-confirmation";

type MenuItem = { id: string; name: string; category: string; price: number; status: "Published" | "Draft"; description: string; ingredients: string; allergens: string; imageUrl: string; hasUploadedImage: boolean; isAvailable: boolean; isFeatured: boolean };
type ApiMenuItem = Omit<MenuItem, "id" | "imageUrl" | "hasUploadedImage" | "isAvailable" | "isFeatured"> & { id: number; image_url: string; has_uploaded_image: boolean; is_available: boolean; is_featured: boolean };
const money = (amount: number) => `৳${amount.toFixed(2)}`;
const fromApi = (item: ApiMenuItem): MenuItem => ({ id: String(item.id), name: item.name, category: item.category, price: Number(item.price), status: item.status, description: item.description, ingredients: item.ingredients, allergens: item.allergens, imageUrl: item.image_url ?? "", hasUploadedImage: item.has_uploaded_image, isAvailable: item.is_available, isFeatured: item.is_featured });

export default function FoodMenusPage() {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [search, setSearch] = useState("");
  const [formItem, setFormItem] = useState<MenuItem | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [localImagePreview, setLocalImagePreview] = useState<string | null>(null);
  const [removeUploadedImage, setRemoveUploadedImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const visibleItems = useMemo(() => { const query = search.trim().toLowerCase(); return items.filter((item) => `${item.name} ${item.category} ${item.ingredients}`.toLowerCase().includes(query)); }, [items, search]);
  const publishedCount = items.filter((item) => item.status === "Published").length;

  useEffect(() => {
    let active = true;
    void apiRequest<ApiMenuItem[]>("/foods/").then((remote) => {
      if (!active) return;
      if (remote === null) setError("Could not load your menu from the server.");
      else setItems(remote.map(fromApi));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => () => { if (localImagePreview) URL.revokeObjectURL(localImagePreview); }, [localImagePreview]);

  function clearImageSelection() {
    setSelectedImage(null);
    setLocalImagePreview(null);
    if (imageInputRef.current) imageInputRef.current.value = "";
  }

  function openCreate() {
    setFormItem(null); setError(""); clearImageSelection(); setRemoveUploadedImage(false); setIsCreating(true);
  }

  function openEdit(item: MenuItem) {
    setError(""); clearImageSelection(); setRemoveUploadedImage(false); setFormItem(item); setIsCreating(false);
  }

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const voiceConfirmed = consumeVoiceConfirmation(event.currentTarget);
    if (selectedImage && !voiceConfirmed && !window.confirm("Upload this image with the food listing?")) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      name: String(form.get("name") ?? "").trim(),
      category: String(form.get("category") ?? "").trim(),
      price: Number(form.get("price")),
      status: form.get("status") === "Draft" ? "Draft" : "Published",
      description: String(form.get("description") ?? "").trim(),
      ingredients: String(form.get("ingredients") ?? "").trim(),
      allergens: String(form.get("allergens") ?? "").trim(),
      image_url: String(form.get("image_url") ?? "").trim(),
      is_available: form.get("is_available") === "on",
      is_featured: form.get("is_featured") === "on",
    };
    if (!payload.name || !payload.category || !Number.isFinite(payload.price) || payload.price < 0) return;
    const body = new FormData();
    Object.entries(payload).forEach(([key, value]) => body.set(key, String(value)));
    if (selectedImage) body.set("image", selectedImage);
    if (removeUploadedImage) body.set("remove_image", "true");
    setSaving(true); setError("");
    try {
      const response = await apiFetch(formItem ? `/foods/${formItem.id}/` : "/foods/", { method: formItem ? "PATCH" : "POST", body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(Object.values(result).flat().join(" ") || "The server could not save this dish.");
      const next = fromApi(result as ApiMenuItem);
      setItems((current) => formItem ? current.map((item) => item.id === next.id ? next : item) : [next, ...current]);
      setFormItem(null); setIsCreating(false); clearImageSelection(); setRemoveUploadedImage(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The server could not save this dish.");
    } finally { setSaving(false); }
  }

  async function changeItem(item: MenuItem, changes: Partial<MenuItem>) {
    const next = { ...item, ...changes };
    const saved = await apiRequest<ApiMenuItem>(`/foods/${item.id}/`, { method: "PATCH", body: JSON.stringify({
      name: next.name, category: next.category, price: next.price, status: next.status,
      description: next.description, ingredients: next.ingredients, allergens: next.allergens,
      image_url: next.imageUrl, is_available: next.isAvailable, is_featured: next.isFeatured,
    }) });
    if (saved) setItems((current) => current.map((row) => row.id === item.id ? fromApi(saved) : row));
    else setError("The server could not update this dish.");
  }

  return <DashboardShell active="food" searchPlaceholder="Search food & menus..." searchValue={search} onSearch={setSearch} actionLabel="Add food" onAction={openCreate}>
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h1 className="text-[34px] font-bold leading-tight tracking-tight text-[#252923]">Food &amp; menus</h1><p className="mt-1 text-[14px] text-[#858981]">Manage the PostgreSQL menu customers can browse.</p></div><p className="pt-1 text-[13px] text-[#858981]">Changes save to your Chef account.</p></div>
    {error && <p role="alert" className="mt-5 rounded-xl border border-[#edd8d1] bg-[#fff8f5] p-4 text-sm text-[#955444]">{error}</p>}
    <section className="mt-8 rounded-[18px] border border-[#e3e6df] bg-white p-5 md:p-7">
      <div className="mb-5 flex flex-wrap items-center gap-3"><span className="rounded-full bg-[#edf2e8] px-3 py-2 text-[12px] font-semibold text-[#45633e]">{publishedCount} published</span><span className="rounded-full bg-[#f1f1ed] px-3 py-2 text-[12px] font-semibold text-[#64675f]">{items.length} total</span><button type="button" onClick={openCreate} className="ml-auto rounded-xl bg-[#587c48] px-5 py-3.5 text-[14px] font-semibold text-white hover:bg-[#486a3d]">＋ Add food</button></div>
      <div className="overflow-x-auto"><div className="min-w-[800px]"><div className="grid grid-cols-[2fr_1fr_.7fr_.8fr_1.2fr] rounded-lg bg-[#f4f5f1] px-4 py-4 text-[10px] font-semibold uppercase tracking-wide text-[#81857c]"><span>Dish</span><span>Category</span><span>Price</span><span>Publish</span><span>Availability &amp; actions</span></div>
        {loading && <div className="py-12 text-center text-sm text-[#858981]">Loading menu from the server…</div>}
        {!loading && visibleItems.map((item) => <div data-voice-kind="listing" data-voice-context-id={item.id} data-voice-label={item.name} key={item.id} className="grid min-h-[100px] grid-cols-[2fr_1fr_.7fr_.8fr_1.2fr] items-center border-b border-[#e8eae5] px-4 py-4 text-[13px] last:border-b-0"><div className="flex items-center gap-3 pr-4"><ChefProductImage imageUrl={item.imageUrl} hasUploadedImage={item.hasUploadedImage} privateImagePath={`/foods/${item.id}/image/`} alt={item.name} className="h-12 w-12 shrink-0 rounded-lg"/><div className="min-w-0"><p className="font-semibold text-[#292e27]">{item.name}{item.isFeatured && <span className="ml-2 rounded-full bg-[#fbf2db] px-2 py-1 text-[9px] text-[#90743c]">Featured</span>}</p><p className="mt-1 line-clamp-1 text-[11px] text-[#858981]">{item.ingredients || "Ingredients not provided"}</p></div></div><span className="text-[#4f544d]">{item.category}</span><span className="font-semibold">{money(item.price)}</span><span className="text-xs">{item.status}</span><div className="flex flex-wrap items-center gap-x-3 gap-y-2"><button type="button" onClick={() => void changeItem(item, { isAvailable: !item.isAvailable })} className="text-[11px] font-semibold text-[#526f45] hover:underline">{item.isAvailable ? "Available" : "Unavailable"}</button><button data-voice-action="edit-listing" data-voice-context-id={item.id} type="button" onClick={() => openEdit(item)} className="text-[12px] font-semibold text-[#526f45] hover:underline">Edit</button><button data-voice-action={item.status === "Published" ? "pause-listing" : "publish-listing"} data-voice-context-id={item.id} type="button" onClick={() => void changeItem(item, { status: item.status === "Published" ? "Draft" : "Published" })} className="text-[12px] font-semibold text-[#526f45] hover:underline">{item.status === "Published" ? "Pause" : "Publish"}</button></div></div>)}
        {!loading && !visibleItems.length && <div className="py-14 text-center text-sm text-[#858981]">{items.length ? "No dishes match your search." : "Your server menu is empty. Add a food to get started."}</div>}</div></div>
    </section>
    {(isCreating || formItem) && <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16251c]/45 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) { setIsCreating(false); setFormItem(null); clearImageSelection(); setRemoveUploadedImage(false); } }}><form ref={formRef} onSubmit={saveItem} className="max-h-[92vh] w-full max-w-[600px] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl md:p-8"><VoiceFormControls formRef={formRef} onRequestFilePicker={() => imageInputRef.current?.click()}/><div className="flex items-start justify-between gap-4"><div><h2 className="text-2xl font-bold">{formItem ? "Edit dish" : "Add a dish"}</h2><p className="mt-1 text-sm text-[#858981]">Dish details customers can browse.</p></div><button type="button" aria-label="Close" onClick={() => { setIsCreating(false); setFormItem(null); clearImageSelection(); setRemoveUploadedImage(false); }} className="text-2xl leading-none text-[#858981]">×</button></div><div className="mt-6 grid gap-4 sm:grid-cols-2">
      <label className="text-sm font-medium sm:col-span-2">Dish name<input name="name" required defaultValue={formItem?.name} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Category<input name="category" required defaultValue={formItem?.category} placeholder="Curries" className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Price (BDT)<input name="price" type="number" min="0" step="0.01" required defaultValue={formItem?.price} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium sm:col-span-2">Description<textarea name="description" rows={2} defaultValue={formItem?.description} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Ingredients<input name="ingredients" defaultValue={formItem?.ingredients} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Allergens<input name="allergens" defaultValue={formItem?.allergens} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label>
      <div className="sm:col-span-2"><p className="text-sm font-medium">Product image</p><ChefProductImage imageUrl={localImagePreview || formItem?.imageUrl || null} hasUploadedImage={Boolean(formItem?.hasUploadedImage && !localImagePreview && !removeUploadedImage)} privateImagePath={formItem ? `/foods/${formItem.id}/image/` : ""} alt={formItem?.name || "Dish preview"} className="mt-2 aspect-[16/8] w-full rounded-xl"/><div className="mt-3 flex flex-wrap items-center gap-3"><input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={(event) => { const file = event.currentTarget.files?.[0]; if (!file) return; if (file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Choose a JPEG, PNG, or WebP image no larger than 5 MB."); event.currentTarget.value = ""; return; } setError(""); setSelectedImage(file); setLocalImagePreview(URL.createObjectURL(file)); setRemoveUploadedImage(false); }} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#edf2e8] file:px-3 file:py-2 file:font-semibold"/><button type="button" onClick={() => { clearImageSelection(); setRemoveUploadedImage(Boolean(formItem?.hasUploadedImage)); }} className="rounded-lg border px-3 py-2 text-xs font-semibold">Remove selected/uploaded image</button></div><p className="mt-2 text-xs text-[#73796f]">JPEG, PNG, or WebP up to 5 MB. Existing image URLs are retained unless you edit the URL field.</p></div>
      <label className="text-sm font-medium sm:col-span-2">Existing image URL (optional)<input name="image_url" type="url" defaultValue={formItem?.imageUrl} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] px-3 py-2.5"/></label><label className="text-sm font-medium">Publish<select name="status" defaultValue={formItem?.status ?? "Published"} className="mt-1.5 w-full rounded-lg border border-[#dfe3dc] bg-white px-3 py-2.5"><option>Published</option><option>Draft</option></select></label><div className="flex flex-col justify-center gap-3 text-sm"><label className="flex items-center gap-2"><input name="is_available" type="checkbox" defaultChecked={formItem?.isAvailable ?? true}/>Available for customers</label><label className="flex items-center gap-2"><input name="is_featured" type="checkbox" defaultChecked={formItem?.isFeatured ?? false}/>Feature on Customer home</label></div></div><div className="mt-7 flex justify-end gap-3"><button type="button" disabled={saving} onClick={() => { setIsCreating(false); setFormItem(null); clearImageSelection(); setRemoveUploadedImage(false); }} className="rounded-lg border border-[#dfe3dc] px-4 py-2.5 text-sm font-semibold">Cancel</button><button data-voice-action="save-form" disabled={saving} type="submit" className="rounded-lg bg-[#587c48] px-5 py-2.5 text-sm font-semibold text-white">{saving ? "Saving…" : "Save dish"}</button></div></form></div>}
  </DashboardShell>;
}
