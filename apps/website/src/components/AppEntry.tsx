"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { Icon } from "./Icon";

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.vitamate.mx";

function shouldShowIosInstallGuide(): boolean {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

export function AppEntry({ children = "Ingresar", className = "button" }: { children?: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.classList.add("modal-open");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("modal-open");
    };
  }, [open]);

  function enterApp() {
    if (window.localStorage.getItem("vitamate-install-guide-seen") === "1" || !shouldShowIosInstallGuide()) {
      window.location.assign(appUrl);
      return;
    }
    setOpen(true);
  }

  function continueToApp() {
    window.localStorage.setItem("vitamate-install-guide-seen", "1");
    window.location.assign(appUrl);
  }

  return (
    <>
      <button type="button" className={className} onClick={enterApp}>{children}</button>
      {open && typeof document !== "undefined" && createPortal(
        <div className="install-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}>
          <section className="install-guide" role="dialog" aria-modal="true" aria-labelledby="install-title">
            <button className="install-close" type="button" onClick={() => setOpen(false)} aria-label="Cerrar"><Icon name="close" /></button>
            <Image src="/icon-512.png" alt="" width={64} height={64} />
            <h2 id="install-title">Ponla en tu pantalla de inicio</h2>
            <p>Mientras llega al App Store, Safari la instala en tres toques y se abre como cualquier app.</p>
            <ol>
              <li><strong>Abre vitamate.mx en Safari</strong><small>Si estás en otro navegador, copia el enlace.</small></li>
              <li><strong>Toca Compartir <Icon name="share" /></strong><small>Está en la barra de Safari.</small></li>
              <li><strong>Elige Agregar a inicio</strong><small>Confirma y listo.</small></li>
            </ol>
            <button className="button button-wide" type="button" onClick={continueToApp} autoFocus>Entrar a VITAMATE</button>
          </section>
        </div>
      , document.body)}
    </>
  );
}
