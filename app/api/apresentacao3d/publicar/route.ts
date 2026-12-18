import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/src/lib/supabase/server";
import { revalidateTag } from "next/cache";
import { userCacheTag } from "@/src/lib/cache";
import { adminPeloToken, idValido, lerApresentacao, existe, apagar3D } from "@/src/lib/apresentacao3d";

// Depois do envio: confere se todos os arquivos chegaram, troca a versão que o
// cliente vê e apaga as versões antigas DESTE cliente (só da pasta apresentacao3d/).
export async function POST(req: NextRequest) {
  if (!(await adminPeloToken(req))) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const clienteId = String(body.clienteId ?? "");
  const versao = String(body.versao ?? "");
  if (!idValido(clienteId)) return NextResponse.json({ error: "Cliente inválido." }, { status: 400 });

  const atual = await lerApresentacao(clienteId);
  if (!atual || atual.pendente_versao !== versao || !atual.pendente_arquivos) {
    return NextResponse.json({ error: "Esse envio não é o mais recente. Envie de novo." }, { status: 409 });
  }
  const arquivos = atual.pendente_arquivos;
  const daVersao = Object.entries(arquivos).filter(([, a]) => a.chave.includes(`/${versao}/`));
  const faltando: string[] = [];
  await Promise.all(daVersao.map(async ([nome, a]) => { if (!(await existe(a.chave))) faltando.push(nome); }));
  if (faltando.length) {
    return NextResponse.json({ error: `Não chegaram ao portal: ${faltando.slice(0, 5).join(", ")}. Envie de novo.` }, { status: 400 });
  }

  const tamanho = Object.values(arquivos).reduce((s, a) => s + (a.tamanho || 0), 0);
  const { error } = await createAdminClient().from("apresentacoes3d").update({
    versao, arquivos, tamanho_bytes: tamanho, publicado_em: new Date().toISOString(),
    pendente_versao: null, pendente_arquivos: null, pendente_em: null,
  }).eq("cliente_id", clienteId);
  if (error) return NextResponse.json({ error: `Banco: ${error.message}` }, { status: 500 });

  await apagar3D(clienteId, new Set(Object.values(arquivos).map((a) => a.chave)));
  // Em rotas de API o Next só aceita revalidateTag (updateTag é só para Server Actions).
  revalidateTag(userCacheTag(clienteId), { expire: 0 });

  return NextResponse.json({ ok: true, url: `${req.nextUrl.origin}/dashboard/midias/visual` });
}
