import type { ReactNode } from "react";
import { PageShell } from "./PageShell";

type Section = readonly [string, ReactNode];
const anchor = (heading: string) => `s${heading.split(".")[0]}`;

export function LegalPage({ title, updated, sections, notice }: { title: string; updated: string; sections: readonly Section[]; notice?: ReactNode }) {
  return (
    <PageShell>
      <section className="subhero shell"><h1>{title}</h1><p>{updated}</p></section>
      <div className="legal shell">
        <nav aria-label="Contenido">{sections.map(([heading]) => <a key={heading} href={`#${anchor(heading)}`}>{heading}</a>)}</nav>
        <article>
          {notice && <aside>{notice}</aside>}
          {sections.map(([heading, content]) => <section key={heading} id={anchor(heading)}><h2>{heading}</h2>{content}</section>)}
        </article>
      </div>
    </PageShell>
  );
}
