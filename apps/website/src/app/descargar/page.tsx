import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { PageShell } from "@/components/PageShell";
import { Phone } from "@/components/Phone";
import { APP_STORE_URL, WEB_APP_URL } from "@/lib";

export const metadata: Metadata = { title: "Descargar", description: "VITAMATE para iPhone llega pronto al App Store. En Android y computadora ya puedes usar la versión web." };

export default function DownloadPage() {
  return (
    <PageShell>
      <section className="subhero shell"><h1>{APP_STORE_URL ? "VITAMATE está en tu iPhone." : "Muy pronto en tu iPhone."}</h1><p>La experiencia completa vive en la app: avisos, llamadas, cámara, salud y tu Apple Watch. La versión web queda para Android y computadora.</p></section>
      <section className="shell bento ways">
        <div className="tile is-tall is-lime">
          <div><h2>iPhone</h2><p>Con widgets, entrenamiento en la pantalla bloqueada y Apple Watch.</p>
            {APP_STORE_URL ? <a className="button" href={APP_STORE_URL}>Descargar en App Store</a> : <span className="button is-waiting">Próximamente en App Store</span>}
          </div>
          <Phone shot="hoy" alt="Pantalla Hoy de VITAMATE en iPhone" priority />
        </div>
        <div className="tile"><div><h2>Android</h2><p>Entra desde Chrome. En el menú, elige «Agregar a la pantalla principal» y se abre como una app.</p></div><a className="more" href={WEB_APP_URL}>Abrir la versión web<Icon name="external" /></a></div>
        <div className="tile is-graphite"><div><h2>Computadora</h2><p>Tu misma cuenta, en pantalla grande y desde cualquier navegador.</p></div><a className="more" href={WEB_APP_URL}>Abrir la versión web<Icon name="external" /></a></div>
      </section>
      <section className="shell aside-line"><p>¿Atiendes a pacientes o clientes? Hay un portal para ti.</p><Link className="more" href="/profesionales">Ver VITAMATE PRO<Icon name="arrow" /></Link></section>
    </PageShell>
  );
}
