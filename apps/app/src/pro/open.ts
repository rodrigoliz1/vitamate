/** VITAMATE PRO se muestra cuando su portal ya está publicado. Mientras tanto la app no ofrece algo que nadie puede usar. */
export const PRO_OPEN = Boolean((import.meta.env.VITE_PRO_URL as string | undefined)?.trim());
