// Prazo da apresentação 3D no portal (arquivo separado porque a tela do admin,
// que roda no navegador, também usa — sem levar junto o acesso ao R2).
export const MESES_RETENCAO_3D = 6;

/** Data a partir da qual o 3D pode sair do portal (6 meses após a entrega do executivo). */
export function removerAPartirDe(dataEntrega?: string | null): Date | null {
  if (!dataEntrega) return null;
  const d = new Date(dataEntrega + (dataEntrega.length === 10 ? "T12:00:00" : ""));
  if (isNaN(d.getTime())) return null;
  d.setMonth(d.getMonth() + MESES_RETENCAO_3D);
  return d;
}
