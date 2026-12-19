"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { DashboardShell } from "@/shared/layouts/dashboard-shell";
import { apiFetch } from "@/shared/api/api-client";
import { ChefProductImage } from "@/features/marketplace/chef-product-image";
import { VoiceFormControls } from "@/features/voice/voice-form-controls";
import { consumeVoiceConfirmation } from "@/features/voice/voice-confirmation";

type Listing = { id: number; name: string; description: string; category: string; price: string; unit: string; image_url: string; has_uploaded_image: boolean; stock_quantity: number; is_available: boolean; status: "Published" | "Draft"; is_featured: boolean };
const blank: Omit<Listing, "id" | "has_uploaded_image"> = { name: "", description: "", category: "", price: "", unit: "kg", image_url: "", stock_quantity: 0, is_available: true, status: "Draft", is_featured: false };

export default function GroceryManagementPage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [form, setForm] = useState<Omit<Listing, "id" | "has_uploaded_image">>(blank);
  const [editing, setEditing] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [localImagePreview, setLocalImagePreview] = useState<string | null>(null);
  const [removeUploadedImage, setRemoveUploadedImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const load = useCallback(async () => {
    try { const response = await apiFetch("/grocery-products/"); const data = await response.json().catch(() => []); if (!response.ok) throw new Error(data.detail ?? "Could not load your grocery listings."); setListings(data as Listing[]); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load your grocery listings."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => () => { if (localImagePreview) URL.revokeObjectURL(localImagePreview); }, [localImagePreview]);
  const clearImageSelection = () => { setSelectedImage(null); setLocalImagePreview(null); if (imageInputRef.current) imageInputRef.current.value = ""; };
  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try { const response = await apiFetch("/grocery-products/"); const data = await response.json().catch(() => []); if (!response.ok) throw new Error(data.detail ?? "Could not load your grocery listings."); if (active) setListings(data as Listing[]); }
      catch (cause) { if (active) setError(cause instanceof Error ? cause.message : "Could not load your grocery listings."); }
      finally { if (active) setLoading(false); }
    };
    void loadInitial();
    return () => { active = false; };
  }, []);
  const reset = () => { setEditing(null); setForm(blank); clearImageSelection(); setRemoveUploadedImage(false); };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const voiceConfirmed = consumeVoiceConfirmation(event.currentTarget); if (selectedImage && !voiceConfirmed && !window.confirm("Upload this image with the grocery listing?")) return; setSaving(true); setError(""); setNotice("");
    try { const body = new FormData(); Object.entries({ ...form, price: form.price, stock_quantity: Number(form.stock_quantity) }).forEach(([key, value]) => body.set(key, String(value))); if (selectedImage) body.set("image", selectedImage); if (removeUploadedImage) body.set("remove_image", "true"); const response = await apiFetch(editing === null ? "/grocery-products/" : `/grocery-products/${editing}/`, { method: editing === null ? "POST" : "PATCH", body }); const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(Object.values(data).flat().join(" ") || "Could not save listing."); const readyForCustomers = form.status === "Published" && form.is_available && Number(form.stock_quantity) > 0; setNotice(readyForCustomers ? "Published and available. Customers will see it in Grocery Marketplace." : form.status !== "Published" ? "Saved as a draft. Set Publication to Published to list it for Customers." : "Saved, but not customer-visible yet. Check Available and set stock above zero."); reset(); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save listing."); }
    finally { setSaving(false); }
  };
  const edit = (item: Listing) => { clearImageSelection(); setRemoveUploadedImage(false); setEditing(item.id); setForm({ name: item.name, description: item.description, category: item.category, price: item.price, unit: item.unit, image_url: item.image_url, stock_quantity: item.stock_quantity, is_available: item.is_available, status: item.status, is_featured: item.is_featured }); setNotice(""); };
  const remove = async (id: number, target: HTMLButtonElement) => { if (!consumeVoiceConfirmation(target) && !window.confirm("Delete this grocery listing?")) return; try { const response = await apiFetch(`/grocery-products/${id}/`, { method: "DELETE" }); if (!response.ok) throw new Error("Could not delete listing."); setNotice("Grocery listing deleted."); if (editing === id) reset(); await load(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not delete listing."); } };
  const visible = listings.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));
  const editingListing = listings.find((item) => item.id === editing);
  return <DashboardShell active="grocery" searchPlaceholder="Search your grocery listings" searchValue={search} onSearch={setSearch} actionLabel="New listing" onAction={() => { reset(); document.getElementById("grocery-form")?.scrollIntoView({ behavior: "smooth" }); }}>
    <div><p className="text-xs font-bold uppercase tracking-wider text-[#809076]">Chef tools</p><h1 className="mt-1 text-3xl font-bold">My Grocery Listings</h1><p className="mt-2 text-sm text-[#7a8377]">Manage grocery items attached to your approved Chef account. New items start as drafts; set them to Published, keep Available checked, and set stock above zero to show them to Customers.</p></div>
    {notice && <p role="status" className="mt-5 rounded-xl bg-[#edf4e9] p-3 text-sm text-[#42613a]">{notice}</p>}{error && <p role="alert" className="mt-5 rounded-xl bg-[#fff1ed] p-3 text-sm text-[#955444]">{error}</p>}
    <section className="mt-6 rounded-2xl border border-[#e7ebe3] bg-white p-5"><h2 className="text-lg font-bold">{editing === null ? "Create a listing" : `Edit ${form.name}`}</h2><form ref={formRef} id="grocery-form" onSubmit={submit} className="mt-4 grid gap-3 md:grid-cols-2"><div className="md:col-span-2"><VoiceFormControls formRef={formRef} onRequestFilePicker={() => imageInputRef.current?.click()}/></div>
      <label className="text-xs font-semibold">Name<input required maxLength={150} value={form.name} onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))} className="mt-1 block h-10 w-full rounded-lg border px-3 text-sm"/></label>
      <label className="text-xs font-semibold">Category<input required maxLength={80} value={form.category} onChange={(e) => setForm((current) => ({ ...current, category: e.target.value }))} className="mt-1 block h-10 w-full rounded-lg border px-3 text-sm"/></label>
      <label className="text-xs font-semibold">Price (৳)<input required type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm((current) => ({ ...current, price: e.target.value }))} className="mt-1 block h-10 w-full rounded-lg border px-3 text-sm"/></label>
      <label className="text-xs font-semibold">Unit<select value={form.unit} onChange={(e) => setForm((current) => ({ ...current, unit: e.target.value }))} className="mt-1 block h-10 w-full rounded-lg border bg-white px-3 text-sm">{["kg", "gram", "litre", "ml", "piece", "packet", "dozen"].map((unit) => <option key={unit}>{unit}</option>)}</select></label>
      <label className="text-xs font-semibold">Stock quantity<input required type="number" min="0" step="1" value={form.stock_quantity} onChange={(e) => setForm((current) => ({ ...current, stock_quantity: Number(e.target.value) }))} className="mt-1 block h-10 w-full rounded-lg border px-3 text-sm"/></label>
      <div className="md:col-span-2"><p className="text-xs font-semibold">Product image</p><ChefProductImage imageUrl={localImagePreview || form.image_url || null} hasUploadedImage={Boolean(editingListing?.has_uploaded_image && !localImagePreview && !removeUploadedImage)} privateImagePath={editing !== null ? `/grocery-products/${editing}/image/` : ""} alt={form.name || "Grocery listing preview"} className="mt-2 aspect-[16/8] w-full rounded-xl"/><div className="mt-3 flex flex-wrap items-center gap-3"><input ref={imageInputRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={(event) => { const file = event.currentTarget.files?.[0]; if (!file) return; if (file.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Choose a JPEG, PNG, or WebP image no larger than 5 MB."); event.currentTarget.value = ""; return; } setError(""); setSelectedImage(file); setLocalImagePreview(URL.createObjectURL(file)); setRemoveUploadedImage(false); }} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#edf2e8] file:px-3 file:py-2 file:font-semibold"/><button type="button" onClick={() => { clearImageSelection(); setRemoveUploadedImage(Boolean(editingListing?.has_uploaded_image)); }} className="rounded-lg border px-3 py-2 text-xs font-semibold">Remove selected/uploaded image</button></div><p className="mt-2 text-xs text-[#73796f]">JPEG, PNG, or WebP up to 5 MB. Existing image URLs remain available as a fallback.</p></div>
      <label className="text-xs font-semibold md:col-span-2">Existing image URL (optional)<input type="url" value={form.image_url} onChange={(e) => setForm((current) => ({ ...current, image_url: e.target.value }))} className="mt-1 block h-10 w-full rounded-lg border px-3 text-sm"/></label>
      <label className="text-xs font-semibold md:col-span-2">Description<textarea rows={3} value={form.description} onChange={(e) => setForm((current) => ({ ...current, description: e.target.value }))} className="mt-1 block w-full rounded-lg border p-3 text-sm"/></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_available} onChange={(e) => setForm((current) => ({ ...current, is_available: e.target.checked }))}/>Available</label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.is_featured} onChange={(e) => setForm((current) => ({ ...current, is_featured: e.target.checked }))}/>Featured</label>
      <label className="text-xs font-semibold">Publication<select value={form.status} onChange={(e) => setForm((current) => ({ ...current, status: e.target.value as Listing["status"] }))} className="mt-1 block h-10 w-full rounded-lg border bg-white px-3 text-sm"><option>Draft</option><option>Published</option></select></label>
      <div className="flex items-end gap-2"><button data-voice-action="save-form" disabled={saving} className="rounded-lg bg-[#587c48] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : editing === null ? "Create listing" : "Save changes"}</button>{editing !== null && <button type="button" onClick={reset} className="rounded-lg border px-4 py-2.5 text-sm">Cancel</button>}</div>
    </form></section>
    <section className="mt-8"><div className="flex items-center justify-between"><h2 className="text-xl font-bold">Your listings</h2><button onClick={() => { setLoading(true); void load(); }} className="text-sm font-semibold text-[#527647]">Refresh</button></div>{loading ? <p className="mt-4 text-sm text-[#778174]">Loading listings…</p> : visible.length ? <div className="mt-4 grid gap-3">{visible.map((item) => <article data-voice-kind="listing" data-voice-context-id={String(item.id)} data-voice-label={item.name} key={item.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e7ebe3] bg-white p-4"><div className="flex items-center gap-3"><ChefProductImage imageUrl={item.image_url} hasUploadedImage={item.has_uploaded_image} privateImagePath={`/grocery-products/${item.id}/image/`} alt={item.name} className="h-14 w-14 shrink-0 rounded-lg"/><div><h3 className="font-bold">{item.name}</h3><p className="mt-1 text-xs text-[#778174]">{item.category} · ৳{item.price}/{item.unit} · stock {item.stock_quantity} · {item.status}{item.is_available ? " · available" : " · paused"}</p></div></div><div className="flex gap-2"><button data-voice-action="edit-listing" data-voice-context-id={String(item.id)} onClick={() => edit(item)} className="rounded-lg border px-3 py-2 text-sm font-semibold">Edit</button><button data-voice-action="delete-listing" data-voice-context-id={String(item.id)} onClick={(event) => void remove(item.id, event.currentTarget)} className="rounded-lg border border-[#edd8d1] px-3 py-2 text-sm font-semibold text-[#955444]">Delete</button></div></article>)}</div> : <div className="mt-4 rounded-xl border border-dashed bg-white p-8 text-center text-sm text-[#778174]">No grocery listings yet.</div>}</section>
  </DashboardShell>;
}
