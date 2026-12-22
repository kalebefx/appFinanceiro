// O logo dos pauzinhos (docs/marca.md): quatro riscos e o quinto, verde, que fecha a conta. O nome é provisório.

export function Logo({ tamanho = 34 }: { tamanho?: number }) {
  return (
    <span className="marca">
      <SimboloDoLogo tamanho={tamanho} />
      appFinanceiro
    </span>
  );
}

/** Só o desenho, sem o nome. */
export function SimboloDoLogo({ tamanho }: { tamanho: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="11" fill="var(--card)" />
      <path d="M8.4 32.4C18 27.2 28.8 21.6 40 16.2" stroke="var(--ok-fita)" strokeWidth="8" />
      <path
        d="M13.2 13c.4 7-.4 14.6.2 22.2M19.6 13c.4 7-.4 14.6.2 22.2M26 13c.4 7-.4 14.6.2 22.2M32.4 13c.4 7-.4 14.6.2 22.2"
        stroke="var(--ink)"
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
