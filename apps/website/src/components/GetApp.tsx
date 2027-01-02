import Link from "next/link";
import { APP_STORE_URL } from "@/lib";

/** La puerta a la app: al App Store cuando exista el enlace y, mientras tanto, a la página que explica cómo empezar. */
export function GetApp({ children, className = "button" }: { children?: string; className?: string }) {
  return APP_STORE_URL
    ? <a className={className} href={APP_STORE_URL}>{children ?? "Descargar en App Store"}</a>
    : <Link className={className} href="/descargar">{children ?? "Conseguir VITAMATE"}</Link>;
}
