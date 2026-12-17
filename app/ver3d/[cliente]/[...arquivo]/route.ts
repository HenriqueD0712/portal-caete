import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/src/lib/supabase/server";
import { ADMIN_EMAIL } from "@/app/admin/config";
import { idValido, lerApresentacao, lerTexto, urlLeitura } from "@/src/lib/apresentacao3d";

// Entrega a apresentação 3D: /ver3d/<clienteId>/index.html e os arquivos ao lado dele.
// Só o próprio cliente (logado) ou o admin abrem. Cada arquivo vira um link
// temporário (1 h) direto do R2 — o portal não carrega os modelos pesados.
export async function GET(req: NextRequest, { params }: { params: Promise<{ cliente: string; arquivo: string[] }> }) {
  const { cliente, arquivo } = await params;
  const nome = (arquivo ?? []).map(decodeURIComponent).join("/");

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Entre no portal para ver a apresentação.", { status: 401 });
  if (!idValido(cliente) || (user.id !== cliente && user.email !== ADMIN_EMAIL)) {
    return new NextResponse("Não autorizado", { status: 403 });
  }

  const ap = await lerApresentacao(cliente);
  const arq = ap?.versao ? ap.arquivos[nome] : undefined;

  // Notas e roteiro são opcionais: o visualizador funciona sem eles.
  if (!arq) return new NextResponse("Não encontrado", { status: 404, headers: { "Cache-Control": "no-store" } });

  if (nome === "index.html") {
    let html = await lerTexto(arq.chave);
    // Marca que está no portal (desliga o editor) e não deixa o Google indexar.
    html = html.replace(/<head>/i, '<head><meta name="robots" content="noindex"><script>window.CAETE_PORTAL=1</script>');
    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Frame-Options": "SAMEORIGIN",
        "Referrer-Policy": "no-referrer",
      },
    });
  }

  // Demais arquivos: manda o navegador buscar direto no R2 com link temporário.
  // O navegador guarda esse redirecionamento por 30 min (não refaz a conta a cada clique).
  const url = await urlLeitura(arq.chave);
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "private, max-age=1800", "Referrer-Policy": "no-referrer" } });
}
