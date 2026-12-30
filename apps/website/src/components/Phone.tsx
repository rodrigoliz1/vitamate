import Image from "next/image";

/** Captura real de la app dentro de un marco. Todas miden lo mismo (iPhone 17). */
export function Phone({ shot, alt, className = "", priority = false, sizes = "(max-width: 760px) 70vw, 320px" }: { shot: string; alt: string; className?: string; priority?: boolean; sizes?: string }) {
  return (
    <div className={`phone ${className}`}>
      <div className="phone-glass">
        <Image src={`/app/${shot}.webp`} alt={alt} width={804} height={1748} sizes={sizes} preload={priority} />
        <i aria-hidden="true" />
      </div>
    </div>
  );
}
