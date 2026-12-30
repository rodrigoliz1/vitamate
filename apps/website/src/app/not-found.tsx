import Link from "next/link";
import { PageShell } from "@/components/PageShell";

export default function NotFound() {
  return <PageShell><section className="subhero shell"><h1>Esta página ya no está.</h1><p>Puede que el enlace haya cambiado.</p><Link className="button" href="/">Volver al inicio</Link></section></PageShell>;
}
