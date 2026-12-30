import type { MetadataRoute } from "next";

const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://vitamate.mx";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/funciones", "/como-funciona", "/precios", "/fuentes", "/nosotros", "/soporte", "/privacidad", "/terminos"].map((path) => ({ url: `${base}${path}` }));
}
