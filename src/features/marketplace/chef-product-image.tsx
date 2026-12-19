"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { apiFetch } from "@/shared/api/api-client";

const FALLBACK_IMAGE = "/product-image-fallback.svg";

export function ChefProductImage({
  imageUrl,
  hasUploadedImage,
  privateImagePath,
  alt,
  className = "",
}: {
  imageUrl: string | null;
  hasUploadedImage: boolean;
  privateImagePath: string;
  alt: string;
  className?: string;
}) {
  const [uploadedSrc, setUploadedSrc] = useState<{ path: string; src: string } | null>(null);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (!hasUploadedImage) return () => { active = false; };
    void apiFetch(privateImagePath)
      .then(async (response) => {
        if (!response.ok) throw new Error("Image could not be loaded.");
        return response.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUploadedSrc({ path: privateImagePath, src: objectUrl });
      })
      .catch(() => { if (active) setUploadedSrc({ path: privateImagePath, src: FALLBACK_IMAGE }); });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [hasUploadedImage, imageUrl, privateImagePath]);

  const src = hasUploadedImage
    ? uploadedSrc?.path === privateImagePath ? uploadedSrc.src : FALLBACK_IMAGE
    : imageUrl || FALLBACK_IMAGE;

  return <div className={`relative overflow-hidden bg-[#edf1e8] ${className}`}>
    <Image src={src} alt={alt} fill unoptimized sizes="(max-width: 640px) 50vw, 160px" className="object-cover"/>
  </div>;
}
