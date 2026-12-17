import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { createAdminClient } from "@/src/lib/supabase/server";
import { adminPeloToken, idValido, nomeValido, lerApresentacao, urlEnvio, PREFIXO_3D, type Arquivo3D } from "@/src/lib/apresentacao3d";

type Pedido = { nome: string; tamanho: number; tipo: string; gzip: boolean; sha256: string };
const TIPOS = new Set(["model/gltf-binary", "image/webp", "image/jpeg", "image/png", "application/json", "text/html"]);
const LIMITE_ARQUIVO = 200 * 1024 * 1024;   // 200 MB por arquivo
const LIMITE_TOTAL = 600 * 1024 * 1024;     // 600 MB por apresentação

// O app manda a lista de arquivos; o portal devolve links de envio direto para o R2
// (só dos arquivos que mudaram desde a última publicação).
export async function POST(req: NextRequest) {
  if (!(await adminPeloToken(req))) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const clienteId = String(body.clienteId ?? "");
  const lista: Pedido[] = Array.isArray(body.arquivos) ? body.arquivos : [];
  if (!idValido(clienteId)) return NextResponse.json({ error: "Cliente inválido." }, { status: 400 });
  if (!lista.length) return NextResponse.json({ error: "Nenhum arquivo." }, { status: 400 });

  const admin = createAdminClient();
  const { data: perfil } = await admin.from("profiles").select("id").eq("id", clienteId).maybeSingle();
  if (!perfil) return NextResponse.json({ error: "Cliente não encontrado no portal." }, { status: 404 });

  let total = 0;
  for (const a of lista) {
    if (!nomeValido(a.nome)) return NextResponse.json({ error: `Nome de arquivo não aceito: ${a.nome}` }, { status: 400 });
    if (!TIPOS.has(a.tipo)) return NextResponse.json({ error: `Tipo não aceito: ${a.nome}` }, { status: 400 });
    if (!/^[0-9a-f]{64}$/.test(String(a.sha256))) return NextResponse.json({ error: `Arquivo sem assinatura: ${a.nome}` }, { status: 400 });
    const t = Number(a.tamanho);
    if (!(t > 0 && t <= LIMITE_ARQUIVO)) return NextResponse.json({ error: `Arquivo grande demais: ${a.nome}` }, { status: 400 });
    total += t;
  }
  if (total > LIMITE_TOTAL) return NextResponse.json({ error: "A apresentação passou de 600 MB." }, { status: 400 });
  if (!lista.some((a) => a.nome === "cena.json") || !lista.some((a) => a.nome === "index.html")) {
    return NextResponse.json({ error: "Faltam cena.json ou o visualizador (index.html). Atualize o app." }, { status: 400 });
  }

  const atual = await lerApresentacao(clienteId);
  const publicados = atual?.arquivos ?? {};
  const versao = `${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, "")}-${randomBytes(3).toString("hex")}`;

  const novos: Record<string, Arquivo3D> = {};
  const uploads: { nome: string; url: string; headers: Record<string, string> }[] = [];
  for (const a of lista) {
    const antigo = publicados[a.nome];
    if (antigo && antigo.sha256 === a.sha256 && antigo.gzip === !!a.gzip) {
      novos[a.nome] = antigo;           // igual ao que já está no portal: não envia de novo
      continue;
    }
    const chave = `${PREFIXO_3D}${clienteId}/${versao}/${a.nome}`;
    novos[a.nome] = { chave, sha256: a.sha256, tamanho: Number(a.tamanho), tipo: a.tipo, gzip: !!a.gzip };
    const headers: Record<string, string> = { "Content-Type": a.tipo };
    if (a.gzip) headers["Content-Encoding"] = "gzip";
    uploads.push({ nome: a.nome, url: await urlEnvio(chave, a.tipo, !!a.gzip), headers });
  }

  const linha = { cliente_id: clienteId, projeto: typeof body.projeto === "string" ? body.projeto.slice(0, 200) : null,
    pendente_versao: versao, pendente_arquivos: novos, pendente_em: new Date().toISOString() };
  const { error } = atual
    ? await admin.from("apresentacoes3d").update(linha).eq("cliente_id", clienteId)
    : await admin.from("apresentacoes3d").insert(linha);
  if (error) return NextResponse.json({ error: `Banco: ${error.message}. Rodou o supabase-apresentacao3d.sql?` }, { status: 500 });

  return NextResponse.json({ versao, uploads });
}
