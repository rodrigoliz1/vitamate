import type { MetadataRoute } from "next";

const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://vitamate.mx";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/funciones", "/como-funciona", "/precios", "/descargar", "/profesionales", "/fuentes", "/nosotros", "/soporte", "/privacidad", "/terminos"].map((path) => ({ url: `${base}${path}` }));
}
