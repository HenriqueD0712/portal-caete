import { getCachedUser, getCachedAccessToken } from "@/src/lib/supabase/user";
import { getUserData } from "@/src/lib/cache";
import { CanvaEmbed } from "@/components/canva-embed";
import { createAdminClient } from "@/src/lib/supabase/server";

export default async function MidiasVisualPage() {
  const user = await getCachedUser();
  const token = await getCachedAccessToken();

  const arquivos = await getUserData(user!.id, token, "arquivos-visual_3d", async (sb) =>
    (await sb
      .from("arquivos")
      .select("id, nome, descricao, url")
      .eq("cliente_id", user!.id)
      .eq("categoria", "visual_3d")
      .order("created_at", { ascending: false })).data ?? []
  );

  // Apresentação 3D interativa (só existe para quem recebeu pelo app Caeté 3D).
  // As apresentações do Canva continuam aparecendo abaixo, como antes.
  const { data: ap3d } = await createAdminClient()
    .from("apresentacoes3d")
    .select("versao, projeto")
    .eq("cliente_id", user!.id)
    .maybeSingle();
  const tem3d = !!ap3d?.versao;
  const src3d = `/ver3d/${user!.id}/index.html?v=${ap3d?.versao ?? ""}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[var(--verde-escuro)]">Visual 3D</h1>
        <p className="text-sm text-[var(--muted-foreground)] mt-1">Renders e apresentações do seu projeto.</p>
      </div>

      {tem3d && (
        <div className="bg-white rounded-lg border border-[var(--border)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-3">
            <div>
              <p className="font-medium text-sm">{ap3d?.projeto || "Apresentação 3D"}</p>
              <p className="text-xs text-[var(--muted-foreground)]">Arraste para olhar em volta e toque nas cenas para passear pelo projeto.</p>
            </div>
            <a href={src3d} target="_blank" rel="noreferrer" className="text-xs font-medium text-[var(--verde-escuro)] hover:underline whitespace-nowrap">Abrir em tela cheia</a>
          </div>
          <iframe src={src3d} title="Apresentação 3D" allow="fullscreen; xr-spatial-tracking" allowFullScreen
            className="w-full block border-0" style={{ height: "min(80vh, 760px)" }} />
        </div>
      )}

      {!tem3d && (!arquivos || arquivos.length === 0) ? (
        <div className="bg-white rounded-lg border border-[var(--border)] p-12 text-center">
          <p className="text-sm text-[var(--muted-foreground)]">Nenhuma apresentação disponível ainda.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {arquivos.map((arq) => (
            <div key={arq.id} className="bg-white rounded-lg border border-[var(--border)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border)]">
                <p className="font-medium text-sm">{arq.nome}</p>
                {arq.descricao && <p className="text-xs text-[var(--muted-foreground)]">{arq.descricao}</p>}
              </div>
              <CanvaEmbed src={arq.url} title={arq.nome} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
